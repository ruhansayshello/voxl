/**
 * TerrainHistory.ts — Memory-Safe Delta Undo/Redo Ring Buffer (< 5 MB RAM)
 *
 * Records compact sparse byte deltas `(packedCoord, oldMatID, newMatID)` inside pre-allocated
 * `Uint32Array` buffers instead of cloning whole chunks.
 *
 * - Capped at 50 undo steps (`MAX_HISTORY_STEPS = 50`).
 * - Zero per-voxel object allocations during sculpting strokes.
 * - Deduplicates repeated edits to the same voxel within a single brush stroke so only the
 *   initial `oldMatID` and final `newMatID` are stored.
 */

import { VoxelWorld } from '../../engine';

export const MAX_HISTORY_STEPS = 50;
/** Max voxel deltas stored across the circular ring pool (524,288 deltas * 8 bytes = 4.0 MB RAM) */
export const DELTA_POOL_CAPACITY = 524288;

export interface HistoryStepMeta {
  label: string;
  startOffset: number;
  count: number;
}

/**
 * Packs signed/unsigned 3D voxel coordinates `(wx, wy, wz)` in `[-512..511]` into a 30-bit unsigned integer.
 */
export function packVoxelCoord30(wx: number, wy: number, wz: number): number {
  const x = (wx + 512) & 0x3ff;
  const y = (wy + 512) & 0x3ff;
  const z = (wz + 512) & 0x3ff;
  return (x | (y << 10) | (z << 20)) >>> 0;
}

export function unpackVoxelCoordX(packed: number): number {
  return (packed & 0x3ff) - 512;
}

export function unpackVoxelCoordY(packed: number): number {
  return ((packed >>> 10) & 0x3ff) - 512;
}

export function unpackVoxelCoordZ(packed: number): number {
  return ((packed >>> 20) & 0x3ff) - 512;
}

/**
 * Packs `(oldMatId, newMatId)` into a 16-bit value inside a `Uint32Array` word.
 */
export function packMaterialPair(oldMat: number, newMat: number): number {
  return ((oldMat & 0xff) | ((newMat & 0xff) << 8)) >>> 0;
}

export class TerrainHistory {
  /** Word 0: packed 30-bit (wx, wy, wz) coordinate */
  private readonly coordPool = new Uint32Array(DELTA_POOL_CAPACITY);
  /** Word 1: low byte = oldMatID (0..255), second byte = newMatID (0..255) */
  private readonly matPool = new Uint32Array(DELTA_POOL_CAPACITY);

  /** Fixed-size open-addressing hash table for O(1) within-stroke coordinate deduplication (65,536 slots) */
  private readonly strokeHashKeys = new Uint32Array(65536);
  private readonly strokeHashPoolIndices = new Int32Array(65536);

  private undoStack: HistoryStepMeta[] = [];
  private redoStack: HistoryStepMeta[] = [];
  private totalStoredDeltas = 0;

  private poolWriteHead = 0;
  private activeStrokeLabel = '';
  private activeStrokeStart = 0;
  private activeStrokeCount = 0;
  private inStroke = false;

  /** Pre-allocated scratch set of dirty chunk slot indices returned on undo/redo */
  private readonly dirtyChunkSlotsScratch = new Int32Array(256);

  /**
   * Begins recording a new brush stroke or procedural terrain operation.
   */
  public beginStroke(label = 'Brush Stroke'): void {
    if (this.inStroke) {
      this.commitStroke();
    }
    this.inStroke = true;
    this.activeStrokeLabel = label;

    // Reset write head if undo stack is empty to keep linear contiguous indexing simple
    if (this.undoStack.length === 0) {
      this.poolWriteHead = 0;
    } else {
      const last = this.undoStack[this.undoStack.length - 1];
      this.poolWriteHead = (last.startOffset + last.count) % DELTA_POOL_CAPACITY;
    }

    this.activeStrokeStart = this.poolWriteHead;
    this.activeStrokeCount = 0;
    this.strokeHashKeys.fill(0xffffffff);
    this.strokeHashPoolIndices.fill(-1);
  }

  /**
   * Records a single 1-byte voxel material change `(wx, wy, wz): oldMat -> newMat`.
   * Zero object allocations. If `(wx, wy, wz)` was already modified during the current stroke,
   * updates its `newMat` in place.
   */
  public recordVoxelDelta(
    wx: number,
    wy: number,
    wz: number,
    oldMat: number,
    newMat: number
  ): void {
    if (!this.inStroke) return;
    if (
      wx < -512 ||
      wx > 511 ||
      wy < -512 ||
      wy > 511 ||
      wz < -512 ||
      wz > 511
    ) {
      return;
    }
    const o = oldMat & 0xff;
    const n = newMat & 0xff;
    if (o === n) return;

    const packedCoord = packVoxelCoord30(wx, wy, wz);
    const mask = 65535;
    let slot = ((packedCoord * 2654435761) >>> 16) & mask;

    // Probe up to 16 slots in the fixed hash table
    for (let probe = 0; probe < 16; probe++) {
      const existingKey = this.strokeHashKeys[slot];
      if (existingKey === packedCoord) {
        // Already touched in this stroke: preserve original oldMat, update newMat
        const poolIdx = this.strokeHashPoolIndices[slot];
        if (poolIdx >= 0) {
          const origOldMat = this.matPool[poolIdx] & 0xff;
          this.matPool[poolIdx] = packMaterialPair(origOldMat, n);
        }
        return;
      }
      if (existingKey === 0xffffffff) {
        break;
      }
      slot = (slot + 1) & mask;
    }

    // Prevent single stroke from exceeding pool capacity
    if (this.activeStrokeCount >= DELTA_POOL_CAPACITY - 1024) {
      return;
    }

    // Drop invalidated redo steps once a new delta is written into the ring pool
    if (this.redoStack.length > 0) {
      this.redoStack.length = 0;
    }

    // Evict oldest undo steps if writing this delta would overwrite their ring buffer region
    while (
      this.undoStack.length > 0 &&
      this.totalStoredDeltas + this.activeStrokeCount + 1 > DELTA_POOL_CAPACITY
    ) {
      const evicted = this.undoStack.shift();
      if (evicted) {
        this.totalStoredDeltas = Math.max(0, this.totalStoredDeltas - evicted.count);
      }
    }

    const poolIdx = (this.activeStrokeStart + this.activeStrokeCount) % DELTA_POOL_CAPACITY;
    this.coordPool[poolIdx] = packedCoord;
    this.matPool[poolIdx] = packMaterialPair(o, n);
    this.activeStrokeCount++;

    this.strokeHashKeys[slot] = packedCoord;
    this.strokeHashPoolIndices[slot] = poolIdx;
  }

  /**
   * Finalizes the current stroke and pushes it onto the Undo stack (capping at 50 steps).
   */
  public commitStroke(): boolean {
    if (!this.inStroke) return false;
    this.inStroke = false;

    if (this.activeStrokeCount === 0) {
      return false;
    }

    // Clear redo history on new edit
    this.redoStack.length = 0;

    this.undoStack.push({
      label: this.activeStrokeLabel,
      startOffset: this.activeStrokeStart,
      count: this.activeStrokeCount,
    });
    this.totalStoredDeltas += this.activeStrokeCount;
    this.activeStrokeCount = 0;

    while (this.undoStack.length > MAX_HISTORY_STEPS) {
      const evicted = this.undoStack.shift();
      if (evicted) {
        this.totalStoredDeltas = Math.max(0, this.totalStoredDeltas - evicted.count);
      }
    }

    return true;
  }

  /**
   * Reverts the most recent stroke in `world` and marks affected chunks dirty.
   * Returns the number of voxel deltas reverted.
   */
  public undo(world: VoxelWorld): number {
    if (this.inStroke) {
      this.commitStroke();
    }
    const step = this.undoStack.pop();
    if (!step) return 0;
    this.totalStoredDeltas = Math.max(0, this.totalStoredDeltas - step.count);

    for (let i = step.count - 1; i >= 0; i--) {
      const poolIdx = (step.startOffset + i) % DELTA_POOL_CAPACITY;
      const packedCoord = this.coordPool[poolIdx];
      const matPair = this.matPool[poolIdx];
      const oldMat = matPair & 0xff;

      const wx = unpackVoxelCoordX(packedCoord);
      const wy = unpackVoxelCoordY(packedCoord);
      const wz = unpackVoxelCoordZ(packedCoord);
      world.setVoxel(wx, wy, wz, oldMat);
    }

    this.redoStack.push(step);
    return step.count;
  }

  /**
   * Re-applies the most recently undone stroke in `world` and marks affected chunks dirty.
   * Returns the number of voxel deltas re-applied.
   */
  public redo(world: VoxelWorld): number {
    if (this.inStroke) {
      this.commitStroke();
    }
    const step = this.redoStack.pop();
    if (!step) return 0;

    for (let i = 0; i < step.count; i++) {
      const poolIdx = (step.startOffset + i) % DELTA_POOL_CAPACITY;
      const packedCoord = this.coordPool[poolIdx];
      const matPair = this.matPool[poolIdx];
      const newMat = (matPair >>> 8) & 0xff;

      const wx = unpackVoxelCoordX(packedCoord);
      const wy = unpackVoxelCoordY(packedCoord);
      const wz = unpackVoxelCoordZ(packedCoord);
      world.setVoxel(wx, wy, wz, newMat);
    }

    this.undoStack.push(step);
    this.totalStoredDeltas += step.count;
    return step.count;
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public getUndoCount(): number {
    return this.undoStack.length;
  }

  public getRedoCount(): number {
    return this.redoStack.length;
  }

  public getLastUndoLabel(): string {
    if (this.undoStack.length === 0) return 'None';
    return this.undoStack[this.undoStack.length - 1].label;
  }

  /**
   * Returns total memory usage of the pre-allocated delta ring buffers in megabytes (< 4.5 MB).
   */
  public getMemoryUsageMB(): number {
    const bytes =
      this.coordPool.byteLength +
      this.matPool.byteLength +
      this.strokeHashKeys.byteLength +
      this.strokeHashPoolIndices.byteLength +
      this.dirtyChunkSlotsScratch.byteLength;
    return Number((bytes / (1024 * 1024)).toFixed(2));
  }

  public clear(): void {
    this.inStroke = false;
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.totalStoredDeltas = 0;
    this.activeStrokeCount = 0;
    this.poolWriteHead = 0;
  }
}
