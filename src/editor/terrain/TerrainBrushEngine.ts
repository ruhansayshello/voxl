/**
 * TerrainBrushEngine.ts — High-Speed 3D DDA Voxel Sculpting, Continuous Drag-Stroke Interpolation,
 * Cellular Smooth/Erode Filter, Basin Flood-Fill, Ramp Builder & Structural Collapse
 *
 * 100% Zero External Dependencies & Zero Per-Voxel GC Allocations:
 * Uses pre-allocated `Uint8Array` and `Int32Array` scratch buffers for all neighborhood kernels
 * and flood-fill passes.
 */

import {
  raycastVoxels,
  Vector3,
  VoxelDDARaycastHit,
  VoxelWorld,
} from '../../engine';
import { getTerrainMaterial } from './TerrainGenerator';
import { TerrainHistory } from './TerrainHistory';

export type TerrainToolId =
  | 'sphere'
  | 'flatten'
  | 'line_ramp'
  | 'smooth'
  | 'water_fill'
  | 'eyedropper';

export type BrushShapeId = 'sphere' | 'cube' | 'cylinder';

export type BrushModeId = 'add' | 'carve' | 'paint_surface' | 'replace_id';

export interface TerrainBrushSettings {
  tool: TerrainToolId;
  /** Brush radius in voxels (1..64) */
  radius: number;
  shape: BrushShapeId;
  mode: BrushModeId;
  /** Selected 1-byte voxel material ID (1..255) */
  materialId: number;
  /** Target material ID to replace when mode === 'replace_id' (1..255) */
  replaceTargetId: number;
  /** Interpolation spacing along continuous mouse drag strokes (0.25 .. 1.0 of radius) */
  strokeSpacing: number;
  /** Locked target Y altitude for Flatten tool (-1 = lock on pointerdown) */
  flattenTargetY: number;
  /** True = run DynamicTerrainEntity flood-fill collapse after carve strokes */
  structuralCollapse: boolean;
}

export interface BrushCursorWireframeInfo {
  visible: boolean;
  centerX: number;
  centerY: number;
  centerZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  /** Hex color: Amber (0xf59e0b) for Add/Ramp/Flatten, Red (0xef4444) for Carve, Cyan (0x06b6d4) for Paint/Smooth/Water */
  colorHex: number;
  /** Optional ramp start anchor when dragging a Voxel Line / Ramp */
  hasLineStart: boolean;
  lineStartX: number;
  lineStartY: number;
  lineStartZ: number;
  hitVoxelId: number;
}

export function createDefaultBrushSettings(): TerrainBrushSettings {
  return {
    tool: 'sphere',
    radius: 3,
    shape: 'sphere',
    mode: 'add',
    materialId: 1, // Emerald Meadow Grass
    replaceTargetId: 3, // Granite Cliff Rock
    strokeSpacing: 0.45,
    flattenTargetY: -1,
    structuralCollapse: true,
  };
}

/** Max local bounding edge for smooth/erode scratch kernel (33x33x33 = 35,937 bytes) */
const SMOOTH_MAX_DIM = 33;
/** Max flood-fill queue capacity for Water/Hazard Volume Fill & Structural Collapse */
const FLOOD_QUEUE_CAPACITY = 32768;

export class TerrainBrushEngine {
  /** Pre-allocated scratch snapshot for 3x3x3 cellular Smooth/Erode kernel */
  private readonly smoothSnapshotScratch = new Uint8Array(
    SMOOTH_MAX_DIM * SMOOTH_MAX_DIM * SMOOTH_MAX_DIM
  );
  /** Pre-allocated 256-entry frequency histogram for neighborhood majority material vote */
  private readonly neighborHistScratch = new Uint16Array(256);

  /** Pre-allocated BFS ring queues for Water Volume Fill and Structural Collapse */
  private readonly bfsQueueX = new Int16Array(FLOOD_QUEUE_CAPACITY);
  private readonly bfsQueueY = new Int16Array(FLOOD_QUEUE_CAPACITY);
  private readonly bfsQueueZ = new Int16Array(FLOOD_QUEUE_CAPACITY);
  private visitedBitmap = new Uint8Array(64 * 32 * 64);
  private visitedStrideX = 64;
  private visitedStrideY = 32;

  // Continuous stroke tracking state
  private isStrokeActive = false;
  private lastStrokeWasCarve = false;
  private lastStampX = 0;
  private lastStampY = 0;
  private lastStampZ = 0;
  private lockedFlattenY = 10;

  // Voxel Line / Ramp start anchor
  private hasRampAnchor = false;
  private rampStartX = 0;
  private rampStartY = 0;
  private rampStartZ = 0;

  // World bounds clamp (defaults to 64x32x64 for 4x4 chunks, auto-expands with world)
  public worldMaxX = 63;
  public worldMaxY = 31;
  public worldMaxZ = 63;

  /**
   * Performs a 3D DDA raycast against `world` from `(origin, direction)` and returns the exact
   * surface voxel hit.
   */
  public raycastTerrain(
    world: VoxelWorld,
    origin: Vector3,
    direction: Vector3,
    includeWater = false,
    maxDistance = 160
  ): VoxelDDARaycastHit | null {
    return raycastVoxels(
      origin,
      direction,
      maxDistance,
      (wx, wy, wz) => world.getVoxel(wx, wy, wz),
      (id) => (includeWater ? id !== 0 : id !== 0 && id !== 7)
    );
  }

  /**
   * Computes the 3D wireframe cursor box and semantic color (Amber = Add, Red = Carve, Cyan = Paint/Smooth)
   * for a given DDA raycast hit and active modifier keys (`altCarve`, `shiftSmooth`).
   */
  public computeCursorWireframe(
    world: VoxelWorld,
    hit: VoxelDDARaycastHit | null,
    settings: TerrainBrushSettings,
    altCarveHeld = false,
    shiftSmoothHeld = false
  ): BrushCursorWireframeInfo {
    if (!hit) {
      return {
        visible: false,
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        sizeX: 1,
        sizeY: 1,
        sizeZ: 1,
        colorHex: 0xf59e0b,
        hasLineStart: this.hasRampAnchor,
        lineStartX: this.rampStartX,
        lineStartY: this.rampStartY,
        lineStartZ: this.rampStartZ,
        hitVoxelId: 0,
      };
    }

    const effectiveTool: TerrainToolId = shiftSmoothHeld ? 'smooth' : settings.tool;
    const effectiveMode: BrushModeId = altCarveHeld ? 'carve' : settings.mode;

    const placeOffset =
      effectiveTool === 'sphere' && effectiveMode === 'add' && settings.radius <= 1 ? 1 : 0;
    const cx = hit.wx + hit.normalX * placeOffset;
    const cy = hit.wy + hit.normalY * placeOffset;
    const cz = hit.wz + hit.normalZ * placeOffset;

    const r =
      effectiveTool === 'eyedropper'
        ? 0
        : Math.max(0, Math.min(32, Math.round(settings.radius) - 1));
    const span = r * 2 + 1;
    const sizeY = effectiveTool === 'flatten' ? 2 : span;

    // Color semantics: Amber (#f59e0b) for Add/Flatten/Ramp, Red (#ef4444) for Carve, Cyan (#06b6d4) for Paint/Smooth/Water/Eyedropper
    let colorHex = 0xf59e0b;
    if (effectiveTool === 'sphere' && effectiveMode === 'carve') {
      colorHex = 0xef4444;
    } else if (
      effectiveTool === 'smooth' ||
      effectiveTool === 'water_fill' ||
      effectiveTool === 'eyedropper' ||
      effectiveMode === 'paint_surface' ||
      effectiveMode === 'replace_id'
    ) {
      colorHex = 0x06b6d4;
    }

    return {
      visible: true,
      centerX: cx + 0.5,
      centerY: cy + 0.5,
      centerZ: cz + 0.5,
      sizeX: span,
      sizeY,
      sizeZ: span,
      colorHex,
      hasLineStart: this.hasRampAnchor,
      lineStartX: this.rampStartX + 0.5,
      lineStartY: this.rampStartY + 0.5,
      lineStartZ: this.rampStartZ + 0.5,
      hitVoxelId: world.getVoxel(hit.wx, hit.wy, hit.wz),
    };
  }

  /**
   * Starts a sculpting stroke at the given 3D DDA hit.
   * Returns `{ modifiedVoxels, pickedMaterialId }` so Eyedropper can update the active palette selection.
   */
  public beginPointerStroke(
    world: VoxelWorld,
    hit: VoxelDDARaycastHit,
    settings: TerrainBrushSettings,
    history: TerrainHistory,
    altCarveHeld = false,
    shiftSmoothHeld = false
  ): { modifiedVoxels: number; pickedMaterialId: number | null } {
    this.syncWorldBounds(world);

    const effectiveTool: TerrainToolId = shiftSmoothHeld ? 'smooth' : settings.tool;
    const effectiveMode: BrushModeId = altCarveHeld ? 'carve' : settings.mode;

    // 1. Eyedropper tool: sample voxel material ID directly from terrain
    if (effectiveTool === 'eyedropper') {
      const matId = world.getVoxel(hit.wx, hit.wy, hit.wz);
      return {
        modifiedVoxels: 0,
        pickedMaterialId: matId > 0 ? matId : null,
      };
    }

    // 2. Voxel Line / Ramp Builder: click start -> drag end -> release to build
    if (effectiveTool === 'line_ramp') {
      this.hasRampAnchor = true;
      this.rampStartX = hit.wx + hit.normalX;
      this.rampStartY = hit.wy + hit.normalY;
      this.rampStartZ = hit.wz + hit.normalZ;
      this.isStrokeActive = true;
      return { modifiedVoxels: 0, pickedMaterialId: null };
    }

    // 3. Lock target Y for Flatten tool
    this.lockedFlattenY =
      settings.flattenTargetY >= 1 ? settings.flattenTargetY : hit.wy;

    this.isStrokeActive = true;
    this.lastStrokeWasCarve = effectiveMode === 'carve';
    history.beginStroke(`Sculpt (${effectiveTool})`);

    const stampCenter = this.resolveStampCenter(hit, effectiveTool, effectiveMode, settings.radius);
    this.lastStampX = stampCenter[0];
    this.lastStampY = stampCenter[1];
    this.lastStampZ = stampCenter[2];

    const modified = this.applySingleStamp(
      world,
      stampCenter[0],
      stampCenter[1],
      stampCenter[2],
      effectiveTool,
      effectiveMode,
      settings,
      history
    );

    return { modifiedVoxels: modified, pickedMaterialId: null };
  }

  /**
   * Continues a drag-stroke to a new 3D DDA hit, interpolating stamps along the 3D segment
   * so fast mouse movements never leave gaps.
   */
  public continuePointerStroke(
    world: VoxelWorld,
    hit: VoxelDDARaycastHit,
    settings: TerrainBrushSettings,
    history: TerrainHistory,
    altCarveHeld = false,
    shiftSmoothHeld = false
  ): number {
    if (!this.isStrokeActive) return 0;

    const effectiveTool: TerrainToolId = shiftSmoothHeld ? 'smooth' : settings.tool;
    const effectiveMode: BrushModeId = altCarveHeld ? 'carve' : settings.mode;
    if (effectiveMode === 'carve') {
      this.lastStrokeWasCarve = true;
    }

    if (
      effectiveTool === 'eyedropper' ||
      effectiveTool === 'line_ramp' ||
      effectiveTool === 'water_fill'
    ) {
      return 0;
    }

    const target = this.resolveStampCenter(hit, effectiveTool, effectiveMode, settings.radius);
    const dx = target[0] - this.lastStampX;
    const dy = target[1] - this.lastStampY;
    const dz = target[2] - this.lastStampZ;
    const dist = Math.hypot(dx, dy, dz);

    const stepDist = Math.max(
      1.0,
      Math.max(1, settings.radius) * Math.max(0.2, settings.strokeSpacing)
    );
    if (dist < stepDist) return 0;

    const steps = Math.min(32, Math.ceil(dist / stepDist));
    let totalModified = 0;

    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const sx = Math.round(this.lastStampX + dx * t);
      const sy = Math.round(this.lastStampY + dy * t);
      const sz = Math.round(this.lastStampZ + dz * t);
      totalModified += this.applySingleStamp(
        world,
        sx,
        sy,
        sz,
        effectiveTool,
        effectiveMode,
        settings,
        history
      );
    }

    this.lastStampX = target[0];
    this.lastStampY = target[1];
    this.lastStampZ = target[2];
    return totalModified;
  }

  /**
   * Finalizes a sculpting stroke on `pointerup`. If `line_ramp` was active, constructs the 3D
   * voxel ramp/bridge from `(rampStartX, rampStartY, rampStartZ)` to the release hit point.
   */
  public endPointerStroke(
    world: VoxelWorld,
    releaseHit: VoxelDDARaycastHit | null,
    settings: TerrainBrushSettings,
    history: TerrainHistory
  ): { modifiedVoxels: number; collapsedDebrisCount: number } {
    if (!this.isStrokeActive) {
      this.hasRampAnchor = false;
      return { modifiedVoxels: 0, collapsedDebrisCount: 0 };
    }
    this.isStrokeActive = false;

    let modifiedVoxels = 0;
    if (settings.tool === 'line_ramp' && this.hasRampAnchor && releaseHit) {
      const endX = releaseHit.wx + releaseHit.normalX;
      const endY = releaseHit.wy + releaseHit.normalY;
      const endZ = releaseHit.wz + releaseHit.normalZ;
      history.beginStroke('Build Voxel Ramp');
      modifiedVoxels = this.buildVoxelLineRamp(
        world,
        this.rampStartX,
        this.rampStartY,
        this.rampStartZ,
        endX,
        endY,
        endZ,
        Math.max(1, Math.min(12, Math.round(settings.radius))),
        settings.materialId,
        history
      );
      history.commitStroke();
      this.hasRampAnchor = false;
      return { modifiedVoxels, collapsedDebrisCount: 0 };
    }

    this.hasRampAnchor = false;
    const wasCarveStroke = settings.mode === 'carve' || this.lastStrokeWasCarve;
    this.lastStrokeWasCarve = false;

    let collapsedDebrisCount = 0;
    if (settings.structuralCollapse && wasCarveStroke) {
      collapsedDebrisCount = this.runStructuralCollapseFloodFill(
        world,
        this.lastStampX,
        this.lastStampY,
        this.lastStampZ,
        Math.min(16, Math.round(settings.radius) + 4),
        history
      );
    }

    history.commitStroke();
    return { modifiedVoxels, collapsedDebrisCount };
  }

  private resolveStampCenter(
    hit: VoxelDDARaycastHit,
    tool: TerrainToolId,
    mode: BrushModeId,
    radius: number
  ): [number, number, number] {
    if (tool === 'sphere' && mode === 'add') {
      const offset = radius <= 1 ? 1 : Math.max(1, Math.floor(radius * 0.45));
      return [
        hit.wx + hit.normalX * offset,
        hit.wy + hit.normalY * offset,
        hit.wz + hit.normalZ * offset,
      ];
    }
    if (tool === 'water_fill') {
      return [hit.wx + hit.normalX, hit.wy + hit.normalY, hit.wz + hit.normalZ];
    }
    return [hit.wx, hit.wy, hit.wz];
  }

  /**
   * Executes a single brush stamp at `(cx, cy, cz)` directly on `VoxelWorld` SoA buffers.
   */
  public applySingleStamp(
    world: VoxelWorld,
    cx: number,
    cy: number,
    cz: number,
    tool: TerrainToolId,
    mode: BrushModeId,
    settings: TerrainBrushSettings,
    history?: TerrainHistory
  ): number {
    this.syncWorldBounds(world);

    if (tool === 'smooth') {
      return this.applySmoothErodeKernel(
        world,
        cx,
        cy,
        cz,
        Math.max(1, Math.min(12, Math.round(settings.radius))),
        history
      );
    }

    if (tool === 'water_fill') {
      return this.applyBasinVolumeFloodFill(
        world,
        cx,
        cy,
        cz,
        settings.materialId === 1 ? 7 : settings.materialId, // Default to Water (7) if still on Grass (1), else use selected fluid/lava material
        Math.max(1, Math.min(48, Math.round(settings.radius) * 4)),
        history
      );
    }

    if (tool === 'flatten') {
      return this.applyBoxFlattenLeveler(
        world,
        cx,
        this.lockedFlattenY,
        cz,
        Math.max(1, Math.min(32, Math.round(settings.radius))),
        settings.materialId,
        history
      );
    }

    // Standard Sphere / Cube / Cylinder Brush (Add, Carve, Paint Surface Only, Replace Specific ID)
    const r = Math.max(0, Math.min(64, Math.round(settings.radius) - 1));
    const rSq = (r + 0.35) * (r + 0.35);

    const minX = Math.max(0, cx - r);
    const maxX = Math.min(this.worldMaxX, cx + r);
    const minY = Math.max(1, cy - r);
    const maxY = Math.min(this.worldMaxY, cy + r);
    const minZ = Math.max(0, cz - r);
    const maxZ = Math.min(this.worldMaxZ, cz + r);

    let modifiedCount = 0;
    const matId = settings.materialId & 0xff;
    const replaceId = settings.replaceTargetId & 0xff;
    const shape = settings.shape;

    for (let wy = minY; wy <= maxY; wy++) {
      const dy = wy - cy;
      for (let wz = minZ; wz <= maxZ; wz++) {
        const dz = wz - cz;
        for (let wx = minX; wx <= maxX; wx++) {
          const dx = wx - cx;

          if (shape === 'sphere') {
            if (dx * dx + dy * dy + dz * dz > rSq) continue;
          } else if (shape === 'cylinder') {
            if (dx * dx + dz * dz > rSq) continue;
          }

          const currentMat = world.getVoxel(wx, wy, wz);

          if (mode === 'add') {
            if (currentMat === 0 || currentMat === 7) {
              this.writeVoxelWithHistory(world, wx, wy, wz, currentMat, matId, history);
              modifiedCount++;
            }
          } else if (mode === 'carve') {
            if (currentMat !== 0) {
              const matSpec = getTerrainMaterial(currentMat);
              if (matSpec.destructible && wy > 0) {
                this.writeVoxelWithHistory(world, wx, wy, wz, currentMat, 0, history);
                modifiedCount++;
              }
            }
          } else if (mode === 'paint_surface') {
            if (currentMat !== 0 && currentMat !== matId && this.isSurfaceVoxel(world, wx, wy, wz)) {
              this.writeVoxelWithHistory(world, wx, wy, wz, currentMat, matId, history);
              modifiedCount++;
            }
          } else if (mode === 'replace_id') {
            if (currentMat === replaceId && currentMat !== matId) {
              this.writeVoxelWithHistory(world, wx, wy, wz, currentMat, matId, history);
              modifiedCount++;
            }
          }
        }
      }
    }

    return modifiedCount;
  }

  /**
   * Box / Flatten Leveler: locks to `targetY` height, filling air/water up to `targetY` with `materialId`
   * and carving solid overhangs above `targetY` within the brush column to form instant roads and plateaus.
   */
  public applyBoxFlattenLeveler(
    world: VoxelWorld,
    cx: number,
    targetY: number,
    cz: number,
    radius: number,
    materialId: number,
    history?: TerrainHistory
  ): number {
    this.syncWorldBounds(world);
    const r = Math.max(1, Math.min(32, Math.round(radius)));
    const clampedY = Math.max(1, Math.min(this.worldMaxY - 1, Math.round(targetY)));

    const minX = Math.max(0, cx - r);
    const maxX = Math.min(this.worldMaxX, cx + r);
    const minZ = Math.max(0, cz - r);
    const maxZ = Math.min(this.worldMaxZ, cz + r);
    const minY = Math.max(1, clampedY - r);
    const maxY = Math.min(this.worldMaxY, clampedY + r + 2);

    let modified = 0;
    for (let wz = minZ; wz <= maxZ; wz++) {
      for (let wx = minX; wx <= maxX; wx++) {
        for (let wy = minY; wy <= maxY; wy++) {
          const curr = world.getVoxel(wx, wy, wz);
          if (wy === clampedY) {
            if (curr !== materialId) {
              this.writeVoxelWithHistory(world, wx, wy, wz, curr, materialId, history);
              modified++;
            }
          } else if (wy < clampedY) {
            if (curr === 0 || curr === 7) {
              this.writeVoxelWithHistory(world, wx, wy, wz, curr, materialId, history);
              modified++;
            }
          } else {
            if (curr !== 0) {
              this.writeVoxelWithHistory(world, wx, wy, wz, curr, 0, history);
              modified++;
            }
          }
        }
      }
    }
    return modified;
  }

  /**
   * Voxel Line / Ramp Builder: interpolates a 3D sloped ramp/bridge from `(x0, y0, z0)` to `(x1, y1, z1)`
   * with width `halfWidth`.
   */
  public buildVoxelLineRamp(
    world: VoxelWorld,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    halfWidth: number,
    materialId: number,
    history?: TerrainHistory
  ): number {
    this.syncWorldBounds(world);
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) * 1.5));
    const hw = Math.max(0, Math.min(10, Math.round(halfWidth) - 1));

    let modified = 0;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(x0 + dx * t);
      const cy = Math.round(y0 + dy * t);
      const cz = Math.round(z0 + dz * t);

      for (let oz = -hw; oz <= hw; oz++) {
        const wz = cz + oz;
        if (wz < 0 || wz > this.worldMaxZ) continue;
        for (let ox = -hw; ox <= hw; ox++) {
          const wx = cx + ox;
          if (wx < 0 || wx > this.worldMaxX) continue;
          // 2-voxel thick deck for solid ramp driving
          for (let oy = -1; oy <= 0; oy++) {
            const wy = cy + oy;
            if (wy < 1 || wy > this.worldMaxY) continue;
            const prev = world.getVoxel(wx, wy, wz);
            if (prev !== materialId) {
              this.writeVoxelWithHistory(world, wx, wy, wz, prev, materialId, history);
              modified++;
            }
          }
        }
      }
    }
    return modified;
  }

  /**
   * Smooth / Erode Brush: 3x3x3 cellular neighborhood majority filter using pre-allocated
   * `smoothSnapshotScratch` and `neighborHistScratch` buffers (zero allocations).
   * - Voxels with < 11 solid 3x3x3 neighbors erode to AIR (0).
   * - Air voxels with >= 16 solid 3x3x3 neighbors fill with the neighborhood's majority material ID.
   */
  public applySmoothErodeKernel(
    world: VoxelWorld,
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    history?: TerrainHistory
  ): number {
    this.syncWorldBounds(world);
    const r = Math.max(1, Math.min(12, Math.round(radius)));
    const minX = Math.max(1, cx - r);
    const maxX = Math.min(this.worldMaxX - 1, cx + r);
    const minY = Math.max(1, cy - r);
    const maxY = Math.min(this.worldMaxY - 1, cy + r);
    const minZ = Math.max(1, cz - r);
    const maxZ = Math.min(this.worldMaxZ - 1, cz + r);

    const spanX = maxX - minX + 3;
    const spanY = maxY - minY + 3;
    const spanZ = maxZ - minZ + 3;
    if (
      spanX <= 2 ||
      spanY <= 2 ||
      spanZ <= 2 ||
      spanX > SMOOTH_MAX_DIM ||
      spanY > SMOOTH_MAX_DIM ||
      spanZ > SMOOTH_MAX_DIM
    ) {
      return 0;
    }

    // Pass 1: Snapshot the (spanX x spanY x spanZ) neighborhood into pre-allocated scratch buffer
    const snap = this.smoothSnapshotScratch;
    const baseWX = minX - 1;
    const baseWY = minY - 1;
    const baseWZ = minZ - 1;

    for (let sz = 0; sz < spanZ; sz++) {
      for (let sy = 0; sy < spanY; sy++) {
        for (let sx = 0; sx < spanX; sx++) {
          const sIdx = sx + spanX * (sy + spanY * sz);
          snap[sIdx] = world.getVoxel(baseWX + sx, baseWY + sy, baseWZ + sz);
        }
      }
    }

    // Pass 2: Evaluate 3x3x3 cellular majority vote
    const rSq = (r + 0.35) * (r + 0.35);
    let modified = 0;

    for (let wz = minZ; wz <= maxZ; wz++) {
      const dz = wz - cz;
      const szCenter = wz - baseWZ;
      for (let wy = minY; wy <= maxY; wy++) {
        const dy = wy - cy;
        const syCenter = wy - baseWY;
        for (let wx = minX; wx <= maxX; wx++) {
          const dx = wx - cx;
          if (dx * dx + dy * dy + dz * dz > rSq) continue;

          const sxCenter = wx - baseWX;
          const centerMat = snap[sxCenter + spanX * (syCenter + spanY * szCenter)];

          let solidNeighbors = 0;
          let bestMat = centerMat > 0 ? centerMat : 1;
          let bestMatCount = 0;

          // Clear only used entries or scan 3x3x3
          for (let nz = -1; nz <= 1; nz++) {
            for (let ny = -1; ny <= 1; ny++) {
              for (let nx = -1; nx <= 1; nx++) {
                const nMat =
                  snap[
                    sxCenter + nx + spanX * (syCenter + ny + spanY * (szCenter + nz))
                  ];
                if (nMat !== 0 && nMat !== 7) {
                  solidNeighbors++;
                  const c = (this.neighborHistScratch[nMat] =
                    this.neighborHistScratch[nMat] + 1);
                  if (c > bestMatCount) {
                    bestMatCount = c;
                    bestMat = nMat;
                  }
                }
              }
            }
          }

          // Reset histogram entries touched in 3x3x3
          for (let nz = -1; nz <= 1; nz++) {
            for (let ny = -1; ny <= 1; ny++) {
              for (let nx = -1; nx <= 1; nx++) {
                const nMat =
                  snap[
                    sxCenter + nx + spanX * (syCenter + ny + spanY * (szCenter + nz))
                  ];
                this.neighborHistScratch[nMat] = 0;
              }
            }
          }

          if (centerMat !== 0 && centerMat !== 7 && solidNeighbors < 11) {
            // Erode sharp jutting peak
            this.writeVoxelWithHistory(world, wx, wy, wz, centerMat, 0, history);
            modified++;
          } else if ((centerMat === 0 || centerMat === 7) && solidNeighbors >= 16) {
            // Fill jagged crevice with majority neighbor material
            this.writeVoxelWithHistory(world, wx, wy, wz, centerMat, bestMat, history);
            modified++;
          }
        }
      }
    }

    return modified;
  }

  /**
   * Water / Hazard Volume Fill: bounded 3D BFS flood-fill using pre-allocated `Int16Array` ring buffers.
   * Fills connected air basins at or below `waterLevelY = cy` within `maxHorizontalRadius`.
   */
  public applyBasinVolumeFloodFill(
    world: VoxelWorld,
    seedX: number,
    waterLevelY: number,
    seedZ: number,
    fluidMaterialId: number,
    maxHorizontalRadius = 20,
    history?: TerrainHistory
  ): number {
    this.syncWorldBounds(world);
    const sx = Math.max(0, Math.min(this.worldMaxX, Math.round(seedX)));
    const sy = Math.max(1, Math.min(this.worldMaxY, Math.round(waterLevelY)));
    const sz = Math.max(0, Math.min(this.worldMaxZ, Math.round(seedZ)));

    if (world.getVoxel(sx, sy, sz) !== 0) return 0;

    this.visitedBitmap.fill(0);
    let head = 0;
    let tail = 0;

    const enqueue = (x: number, y: number, z: number) => {
      if (tail >= FLOOD_QUEUE_CAPACITY) return;
      if (x < 0 || y < 0 || z < 0 || x >= this.visitedStrideX || y >= this.visitedStrideY) return;
      const bIdx = x + this.visitedStrideX * (y + this.visitedStrideY * z);
      if (bIdx < 0 || bIdx >= this.visitedBitmap.length) return;
      if (this.visitedBitmap[bIdx] !== 0) return;
      this.visitedBitmap[bIdx] = 1;
      this.bfsQueueX[tail] = x;
      this.bfsQueueY[tail] = y;
      this.bfsQueueZ[tail] = z;
      tail++;
    };

    enqueue(sx, sy, sz);
    let filledCount = 0;
    const maxR = Math.max(2, Math.min(32, maxHorizontalRadius));

    while (head < tail && filledCount < 4096) {
      const wx = this.bfsQueueX[head];
      const wy = this.bfsQueueY[head];
      const wz = this.bfsQueueZ[head];
      head++;

      const curr = world.getVoxel(wx, wy, wz);
      if (curr !== 0) continue;

      this.writeVoxelWithHistory(world, wx, wy, wz, 0, fluidMaterialId, history);
      filledCount++;

      // Propagate laterally and downward (never above waterLevelY!)
      if (wx + 1 <= this.worldMaxX && Math.abs(wx + 1 - sx) <= maxR) enqueue(wx + 1, wy, wz);
      if (wx - 1 >= 0 && Math.abs(wx - 1 - sx) <= maxR) enqueue(wx - 1, wy, wz);
      if (wz + 1 <= this.worldMaxZ && Math.abs(wz + 1 - sz) <= maxR) enqueue(wx, wy, wz + 1);
      if (wz - 1 >= 0 && Math.abs(wz - 1 - sz) <= maxR) enqueue(wx, wy, wz - 1);
      if (wy - 1 >= 1) enqueue(wx, wy - 1, wz);
    }

    return filledCount;
  }

  /**
   * Structural Collapse (`DynamicTerrainEntity` flood-fill):
   * Detects unsupported floating voxel clusters inside a local AABB around `(cx, cy, cz)`
   * after a carve operation, converts them to AIR, and spawns physical falling debris cubes in `VoxelWorld`.
   */
  public runStructuralCollapseFloodFill(
    world: VoxelWorld,
    cx: number,
    cy: number,
    cz: number,
    checkRadius: number,
    history?: TerrainHistory
  ): number {
    this.syncWorldBounds(world);
    const r = Math.max(2, Math.min(12, Math.round(checkRadius)));
    const minX = Math.max(1, cx - r);
    const maxX = Math.min(this.worldMaxX - 1, cx + r);
    const minY = Math.max(2, cy - r);
    const maxY = Math.min(this.worldMaxY - 1, cy + r);
    const minZ = Math.max(1, cz - r);
    const maxZ = Math.min(this.worldMaxZ - 1, cz + r);

    let collapsedCount = 0;

    // Scan top-down or bottom-up for isolated overhang voxels that have no solid neighbor on any of their 6 faces
    // or no downward support chain within 2 steps
    for (let wy = minY; wy <= maxY; wy++) {
      for (let wz = minZ; wz <= maxZ; wz++) {
        for (let wx = minX; wx <= maxX; wx++) {
          const mat = world.getVoxel(wx, wy, wz);
          if (mat === 0 || mat === 7) continue;

          const below = world.getVoxel(wx, wy - 1, wz);
          if (below !== 0 && below !== 7) continue;

          // Check if anchored to at least 2 adjacent solid neighbors
          let anchors = 0;
          if (world.getVoxel(wx + 1, wy, wz) > 0) anchors++;
          if (world.getVoxel(wx - 1, wy, wz) > 0) anchors++;
          if (world.getVoxel(wx, wy, wz + 1) > 0) anchors++;
          if (world.getVoxel(wx, wy, wz - 1) > 0) anchors++;
          if (world.getVoxel(wx, wy + 1, wz) > 0) anchors++;

          if (anchors <= 1) {
            const matInfo = getTerrainMaterial(mat);
            this.writeVoxelWithHistory(world, wx, wy, wz, mat, 0, history);
            world.spawnDebris(
              wx + 0.5,
              wy + 0.5,
              wz + 0.5,
              (Math.random() - 0.5) * 3.2,
              1.5 + Math.random() * 2.5,
              (Math.random() - 0.5) * 3.2,
              matInfo.color,
              0.42,
              2.5
            );
            collapsedCount++;
          }
        }
      }
    }

    return collapsedCount;
  }

  private isSurfaceVoxel(world: VoxelWorld, wx: number, wy: number, wz: number): boolean {
    return (
      world.getVoxel(wx, wy + 1, wz) === 0 ||
      world.getVoxel(wx + 1, wy, wz) === 0 ||
      world.getVoxel(wx - 1, wy, wz) === 0 ||
      world.getVoxel(wx, wy, wz + 1) === 0 ||
      world.getVoxel(wx, wy, wz - 1) === 0 ||
      world.getVoxel(wx, wy - 1, wz) === 0
    );
  }

  private writeVoxelWithHistory(
    world: VoxelWorld,
    wx: number,
    wy: number,
    wz: number,
    oldMat: number,
    newMat: number,
    history?: TerrainHistory
  ): void {
    if (oldMat === newMat) return;
    world.setVoxel(wx, wy, wz, newMat);
    if (history) {
      history.recordVoxelDelta(wx, wy, wz, oldMat, newMat);
    }
  }

  private syncWorldBounds(world: VoxelWorld): void {
    let maxX = 63;
    let maxY = world.chunkY - 1;
    let maxZ = 63;
    for (let i = 0; i < world.maxChunks; i++) {
      if (world.chunkIds[i] !== -1) {
        const cxEnd = world.chunkWorldX[i] + world.chunkX - 1;
        const cyEnd = world.chunkWorldY[i] + world.chunkY - 1;
        const czEnd = world.chunkWorldZ[i] + world.chunkZ - 1;
        if (cxEnd > maxX) maxX = cxEnd;
        if (cyEnd > maxY) maxY = cyEnd;
        if (czEnd > maxZ) maxZ = czEnd;
      }
    }
    this.worldMaxX = maxX;
    this.worldMaxY = maxY;
    this.worldMaxZ = maxZ;

    const strideX = maxX + 1;
    const strideY = maxY + 1;
    const strideZ = maxZ + 1;
    const needed = strideX * strideY * strideZ;
    this.visitedStrideX = strideX;
    this.visitedStrideY = strideY;
    if (needed > this.visitedBitmap.length && needed <= 4 * 1024 * 1024) {
      this.visitedBitmap = new Uint8Array(needed);
    }
  }
}
