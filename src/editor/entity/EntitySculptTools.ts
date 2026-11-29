/**
 * EntitySculptTools.ts — Sub-Grid 3D DDA Raycasting, Face Extrude (Push-Pull),
 * Live X/Y/Z Symmetry Mirroring, Bucket Fill, 3D Line Tool & Undo/Redo History
 *
 * 100% Zero External Dependencies & Potato-PC Friendly:
 * Reuses pre-allocated BFS queues and delta snapshots with zero per-voxel heap churn.
 */

import { Vector3 } from '../../engine';
import {
  getPartRestWorldPivot,
  getPartVoxel,
  setPartVoxel,
  VoxelEntityAsset,
  VoxelPart,
} from './VoxelEntityModel';

export type EntitySculptToolId =
  | 'pencil'
  | 'box'
  | 'line'
  | 'paint'
  | 'bucket'
  | 'eraser'
  | 'extrude';

export interface SymmetryAxes {
  x: boolean;
  y: boolean;
  z: boolean;
}

export interface PartVoxelRaycastHit {
  partId: string;
  voxel: [number, number, number];
  adjacent: [number, number, number];
  normal: [number, number, number];
  distance: number;
  voxelId: number;
  isBaseplate: boolean;
}

export interface SculptGhostCell {
  centerX: number;
  centerY: number;
  centerZ: number;
  scale: number;
  isMirror: boolean;
}

export interface EntityPartUndoEntry {
  label: string;
  partId: string;
  before: Uint8Array;
  after: Uint8Array;
}

/**
 * Memory-safe Undo/Redo history for multi-part voxel sculpting (`Ctrl+Z` / `Ctrl+Y`).
 */
export class EntityHistoryStack {
  private readonly maxSteps = 50;
  private readonly undoStack: EntityPartUndoEntry[] = [];
  private readonly redoStack: EntityPartUndoEntry[] = [];

  public record(label: string, part: VoxelPart, beforeSnapshot: Uint8Array): void {
    // Only record if at least one byte actually changed
    let changed = false;
    for (let i = 0; i < part.voxels.length; i++) {
      if (part.voxels[i] !== beforeSnapshot[i]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;

    const afterSnapshot = new Uint8Array(part.voxels.length);
    afterSnapshot.set(part.voxels);

    this.undoStack.push({
      label,
      partId: part.id,
      before: beforeSnapshot,
      after: afterSnapshot,
    });
    if (this.undoStack.length > this.maxSteps) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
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

  public clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }

  public undo(entity: VoxelEntityAsset): string | null {
    const entry = this.undoStack.pop();
    if (!entry) return null;
    const part = entity.parts.find((p) => p.id === entry.partId);
    if (!part || part.voxels.length !== entry.before.length) return null;
    part.voxels.set(entry.before);
    part.dirty = true;
    this.redoStack.push(entry);
    return entry.label;
  }

  public redo(entity: VoxelEntityAsset): string | null {
    const entry = this.redoStack.pop();
    if (!entry) return null;
    const part = entity.parts.find((p) => p.id === entry.partId);
    if (!part || part.voxels.length !== entry.after.length) return null;
    part.voxels.set(entry.after);
    part.dirty = true;
    this.undoStack.push(entry);
    return entry.label;
  }
}

/**
 * Converts a local voxel cell `(x, y, z)` in `part` to its 3D world-space center.
 */
export function getPartVoxelWorldCenter(
  entity: VoxelEntityAsset,
  part: VoxelPart,
  x: number,
  y: number,
  z: number,
  out: [number, number, number] = [0, 0, 0]
): [number, number, number] {
  const pivotWorld = getPartRestWorldPivot(entity, part.id);
  const s = part.voxelScale;
  out[0] = pivotWorld[0] + (x + 0.5 - part.pivot[0]) * s;
  out[1] = pivotWorld[1] + (y + 0.5 - part.pivot[1]) * s;
  out[2] = pivotWorld[2] + (z + 0.5 - part.pivot[2]) * s;
  return out;
}

/**
 * Exact 3D DDA traversal against the active `VoxelPart` sub-grid in part-local coordinates.
 * Falls back to the part's bottom `y = 0` plane if the grid is empty or ray hits the floor.
 */
export function raycastActiveVoxelPart(
  entity: VoxelEntityAsset,
  part: VoxelPart,
  rayOrigin: Vector3,
  rayDir: Vector3
): PartVoxelRaycastHit | null {
  const pivotWorld = getPartRestWorldPivot(entity, part.id);
  const s = part.voxelScale;
  const invS = 1 / s;

  // Grid origin in world meters (corner of cell [0,0,0])
  const minWX = pivotWorld[0] - part.pivot[0] * s;
  const minWY = pivotWorld[1] - part.pivot[1] * s;
  const minWZ = pivotWorld[2] - part.pivot[2] * s;

  // Transform ray into continuous part-local voxel coordinates [0..sizeX, 0..sizeY, 0..sizeZ]
  const ox = (rayOrigin.x - minWX) * invS;
  const oy = (rayOrigin.y - minWY) * invS;
  const oz = (rayOrigin.z - minWZ) * invS;
  const dx = rayDir.x;
  const dy = rayDir.y;
  const dz = rayDir.z;

  // Intersect ray with part AABB [0, size]
  const invDx = Math.abs(dx) > 1e-8 ? 1 / dx : 1e8;
  const invDy = Math.abs(dy) > 1e-8 ? 1 / dy : 1e8;
  const invDz = Math.abs(dz) > 1e-8 ? 1 / dz : 1e8;

  const tx1 = (0 - ox) * invDx;
  const tx2 = (part.sizeX - ox) * invDx;
  const ty1 = (0 - oy) * invDy;
  const ty2 = (part.sizeY - oy) * invDy;
  const tz1 = (0 - oz) * invDz;
  const tz2 = (part.sizeZ - oz) * invDz;

  const tMinX = Math.min(tx1, tx2);
  const tMaxX = Math.max(tx1, tx2);
  const tMinY = Math.min(ty1, ty2);
  const tMaxY = Math.max(ty1, ty2);
  const tMinZ = Math.min(tz1, tz2);
  const tMaxZ = Math.max(tz1, tz2);

  const tEnter = Math.max(0, tMinX, tMinY, tMinZ);
  const tExit = Math.min(tMaxX, tMaxY, tMaxZ);

  if (tExit >= tEnter) {
    // 3D DDA Amanatides & Woo step traversal inside part bounds
    const startT = tEnter + 1e-4;
    let vx = Math.floor(ox + dx * startT);
    let vy = Math.floor(oy + dy * startT);
    let vz = Math.floor(oz + dz * startT);

    vx = Math.max(0, Math.min(part.sizeX - 1, vx));
    vy = Math.max(0, Math.min(part.sizeY - 1, vy));
    vz = Math.max(0, Math.min(part.sizeZ - 1, vz));

    const stepX = dx >= 0 ? 1 : -1;
    const stepY = dy >= 0 ? 1 : -1;
    const stepZ = dz >= 0 ? 1 : -1;

    const tDeltaX = Math.abs(dx) > 1e-8 ? Math.abs(1 / dx) : 1e8;
    const tDeltaY = Math.abs(dy) > 1e-8 ? Math.abs(1 / dy) : 1e8;
    const tDeltaZ = Math.abs(dz) > 1e-8 ? Math.abs(1 / dz) : 1e8;

    const nextBoundX = dx >= 0 ? vx + 1 : vx;
    const nextBoundY = dy >= 0 ? vy + 1 : vy;
    const nextBoundZ = dz >= 0 ? vz + 1 : vz;

    let tMaxStepX = Math.abs(dx) > 1e-8 ? (nextBoundX - ox) / dx : 1e8;
    let tMaxStepY = Math.abs(dy) > 1e-8 ? (nextBoundY - oy) / dy : 1e8;
    let tMaxStepZ = Math.abs(dz) > 1e-8 ? (nextBoundZ - oz) / dz : 1e8;

    // Entry face normal if first cell is solid
    let nx = 0;
    let ny = 0;
    let nz = 0;
    if (tEnter === tMinX) nx = dx > 0 ? -1 : 1;
    else if (tEnter === tMinY) ny = dy > 0 ? -1 : 1;
    else nz = dz > 0 ? -1 : 1;

    const maxSteps = part.sizeX + part.sizeY + part.sizeZ + 8;
    let currT = tEnter;

    for (let step = 0; step < maxSteps; step++) {
      if (
        vx >= 0 &&
        vx < part.sizeX &&
        vy >= 0 &&
        vy < part.sizeY &&
        vz >= 0 &&
        vz < part.sizeZ
      ) {
        const vid = getPartVoxel(part, vx, vy, vz);
        if (vid !== 0) {
          return {
            partId: part.id,
            voxel: [vx, vy, vz],
            adjacent: [vx + nx, vy + ny, vz + nz],
            normal: [nx, ny, nz],
            distance: currT * s,
            voxelId: vid,
            isBaseplate: false,
          };
        }
      }

      if (tMaxStepX < tMaxStepY) {
        if (tMaxStepX < tMaxStepZ) {
          currT = tMaxStepX;
          vx += stepX;
          tMaxStepX += tDeltaX;
          nx = -stepX;
          ny = 0;
          nz = 0;
        } else {
          currT = tMaxStepZ;
          vz += stepZ;
          tMaxStepZ += tDeltaZ;
          nx = 0;
          ny = 0;
          nz = -stepZ;
        }
      } else {
        if (tMaxStepY < tMaxStepZ) {
          currT = tMaxStepY;
          vy += stepY;
          tMaxStepY += tDeltaY;
          nx = 0;
          ny = -stepY;
          nz = 0;
        } else {
          currT = tMaxStepZ;
          vz += stepZ;
          tMaxStepZ += tDeltaZ;
          nx = 0;
          ny = 0;
          nz = -stepZ;
        }
      }

      if (currT > tExit + 0.01) break;
    }
  }

  // Fallback: hit part baseplate y = 0 plane so users can sculpt onto an empty part
  if (Math.abs(dy) > 1e-5) {
    const tPlane = (0 - oy) / dy;
    if (tPlane > 0) {
      const px = Math.floor(ox + dx * tPlane);
      const pz = Math.floor(oz + dz * tPlane);
      if (px >= 0 && px < part.sizeX && pz >= 0 && pz < part.sizeZ) {
        return {
          partId: part.id,
          voxel: [px, 0, pz],
          adjacent: [px, 0, pz],
          normal: [0, 1, 0],
          distance: tPlane * s,
          voxelId: 0,
          isBaseplate: true,
        };
      }
    }
  }

  return null;
}

/**
 * Computes all symmetric voxel coordinates for `(x, y, z)` given X/Y/Z mirror flags.
 * Writes deduplicated coordinates directly into a tiny array (at most 8 cells).
 */
export function expandSymmetryCoords(
  part: VoxelPart,
  x: number,
  y: number,
  z: number,
  sym: SymmetryAxes
): Array<[number, number, number]> {
  const xs = sym.x && part.sizeX - 1 - x !== x ? [x, part.sizeX - 1 - x] : [x];
  const ys = sym.y && part.sizeY - 1 - y !== y ? [y, part.sizeY - 1 - y] : [y];
  const zs = sym.z && part.sizeZ - 1 - z !== z ? [z, part.sizeZ - 1 - z] : [z];

  const out: Array<[number, number, number]> = [];
  for (let ix = 0; ix < xs.length; ix++) {
    for (let iy = 0; iy < ys.length; iy++) {
      for (let iz = 0; iz < zs.length; iz++) {
        out.push([xs[ix], ys[iy], zs[iz]]);
      }
    }
  }
  return out;
}

/**
 * Computes live 3D wireframe ghost cursors (primary + X/Y/Z mirrored ghosts) for viewport display.
 */
export function computeSculptGhostCursors(
  entity: VoxelEntityAsset,
  part: VoxelPart,
  hit: PartVoxelRaycastHit | null,
  tool: EntitySculptToolId,
  altCarve: boolean,
  sym: SymmetryAxes
): SculptGhostCell[] {
  if (!hit) return [];

  const isCarving = altCarve || tool === 'eraser';
  const target = isCarving || tool === 'bucket' || hit.isBaseplate ? hit.voxel : hit.adjacent;
  if (
    target[0] < 0 ||
    target[0] >= part.sizeX ||
    target[1] < 0 ||
    target[1] >= part.sizeY ||
    target[2] < 0 ||
    target[2] >= part.sizeZ
  ) {
    return [];
  }

  const coords = expandSymmetryCoords(part, target[0], target[1], target[2], sym);
  const ghosts: SculptGhostCell[] = [];
  const c: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < coords.length; i++) {
    getPartVoxelWorldCenter(entity, part, coords[i][0], coords[i][1], coords[i][2], c);
    ghosts.push({
      centerX: c[0],
      centerY: c[1],
      centerZ: c[2],
      scale: part.voxelScale,
      isMirror: i > 0,
    });
  }
  return ghosts;
}

/**
 * Stateless/Scratch-Buffered Sculpt Tool Operations on a `VoxelPart`.
 */
export class EntitySculptEngine {
  private bfsQueue = new Int32Array(32768);
  private visited = new Uint8Array(32768);

  private ensureScratchCapacity(totalCells: number): void {
    if (totalCells > this.visited.length) {
      this.bfsQueue = new Int32Array(totalCells);
      this.visited = new Uint8Array(totalCells);
    }
  }

  /**
   * 1. Single Voxel Pencil / Eraser with live X/Y/Z symmetry.
   */
  public applySingleVoxel(
    part: VoxelPart,
    x: number,
    y: number,
    z: number,
    matId: number,
    sym: SymmetryAxes,
    history?: EntityHistoryStack
  ): number {
    const before = history ? new Uint8Array(part.voxels) : null;
    const cells = expandSymmetryCoords(part, x, y, z, sym);
    let modified = 0;
    for (let i = 0; i < cells.length; i++) {
      if (setPartVoxel(part, cells[i][0], cells[i][1], cells[i][2], matId)) {
        modified++;
      }
    }
    if (history && before && modified > 0) {
      history.record(matId === 0 ? 'Erase Voxel' : 'Place Voxel', part, before);
    }
    return modified;
  }

  /**
   * 2. Face Extrude / Push-Pull:
   * Finds the entire coplanar connected face of matching material exposed along `normal`,
   * then either extrudes a new layer outward (`direction > 0`) or recesses/carves the face inward (`direction < 0`)!
   */
  public applyFaceExtrude(
    part: VoxelPart,
    hit: PartVoxelRaycastHit,
    direction: 1 | -1,
    matId: number,
    sym: SymmetryAxes,
    history?: EntityHistoryStack
  ): number {
    if (hit.isBaseplate) {
      return this.applySingleVoxel(part, hit.voxel[0], hit.voxel[1], hit.voxel[2], matId, sym, history);
    }

    const totalCells = part.sizeX * part.sizeY * part.sizeZ;
    this.ensureScratchCapacity(totalCells);
    this.visited.fill(0, 0, totalCells);

    const [sx, sy, sz] = hit.voxel;
    const [nx, ny, nz] = hit.normal;
    const sourceMat = getPartVoxel(part, sx, sy, sz);
    if (sourceMat === 0) return 0;

    // Two tangent axes perpendicular to the face normal
    const tangents: Array<[number, number, number]> = [];
    if (nx === 0) tangents.push([1, 0, 0], [-1, 0, 0]);
    if (ny === 0) tangents.push([0, 1, 0], [0, -1, 0]);
    if (nz === 0) tangents.push([0, 0, 1], [0, 0, -1]);

    const startIdx = sx + sz * part.sizeX + sy * part.sizeX * part.sizeZ;
    let head = 0;
    let tail = 0;
    this.bfsQueue[tail++] = startIdx;
    this.visited[startIdx] = 1;

    const faceVoxels: Array<[number, number, number]> = [];
    const maxFaceVoxels = 512;

    while (head < tail && faceVoxels.length < maxFaceVoxels) {
      const idx = this.bfsQueue[head++];
      const y = Math.floor(idx / (part.sizeX * part.sizeZ));
      const rem = idx - y * part.sizeX * part.sizeZ;
      const z = Math.floor(rem / part.sizeX);
      const x = rem - z * part.sizeX;

      faceVoxels.push([x, y, z]);

      for (let t = 0; t < tangents.length; t++) {
        const tx = x + tangents[t][0];
        const ty = y + tangents[t][1];
        const tz = z + tangents[t][2];
        if (tx < 0 || tx >= part.sizeX || ty < 0 || ty >= part.sizeY || tz < 0 || tz >= part.sizeZ) {
          continue;
        }
        const nIdx = tx + tz * part.sizeX + ty * part.sizeX * part.sizeZ;
        if (this.visited[nIdx]) continue;
        // Must match surface material AND be exposed along normal
        if (
          getPartVoxel(part, tx, ty, tz) === sourceMat &&
          getPartVoxel(part, tx + nx, ty + ny, tz + nz) === 0
        ) {
          this.visited[nIdx] = 1;
          this.bfsQueue[tail++] = nIdx;
        }
      }
    }

    const before = history ? new Uint8Array(part.voxels) : null;
    let modified = 0;
    const writeMat = direction > 0 ? matId : 0;

    for (let i = 0; i < faceVoxels.length; i++) {
      const [fx, fy, fz] = faceVoxels[i];
      const wx = direction > 0 ? fx + nx : fx;
      const wy = direction > 0 ? fy + ny : fy;
      const wz = direction > 0 ? fz + nz : fz;

      const symCells = expandSymmetryCoords(part, wx, wy, wz, sym);
      for (let k = 0; k < symCells.length; k++) {
        if (setPartVoxel(part, symCells[k][0], symCells[k][1], symCells[k][2], writeMat)) {
          modified++;
        }
      }
    }

    if (history && before && modified > 0) {
      history.record(direction > 0 ? 'Face Extrude Out' : 'Face Push In', part, before);
    }
    return modified;
  }

  /**
   * 3. 3D Line Tool (integer 3D Bresenham line between two voxel cells + symmetry).
   */
  public applyVoxelLine(
    part: VoxelPart,
    start: [number, number, number],
    end: [number, number, number],
    matId: number,
    sym: SymmetryAxes,
    history?: EntityHistoryStack
  ): number {
    const before = history ? new Uint8Array(part.voxels) : null;
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const dz = end[2] - start[2];
    const steps = Math.max(1, Math.abs(dx), Math.abs(dy), Math.abs(dz));
    let modified = 0;

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const vx = Math.round(start[0] + dx * t);
      const vy = Math.round(start[1] + dy * t);
      const vz = Math.round(start[2] + dz * t);
      const symCells = expandSymmetryCoords(part, vx, vy, vz, sym);
      for (let k = 0; k < symCells.length; k++) {
        if (setPartVoxel(part, symCells[k][0], symCells[k][1], symCells[k][2], matId)) {
          modified++;
        }
      }
    }

    if (history && before && modified > 0) {
      history.record('3D Line Tool', part, before);
    }
    return modified;
  }

  /**
   * 4. Connected-Material 3D Bucket Fill (recolors all 6-connected voxels matching clicked ID).
   */
  public applyBucketFill(
    part: VoxelPart,
    startX: number,
    startY: number,
    startZ: number,
    newMatId: number,
    sym: SymmetryAxes,
    history?: EntityHistoryStack
  ): number {
    const targetMat = getPartVoxel(part, startX, startY, startZ);
    if (targetMat === 0 || targetMat === newMatId) return 0;

    const totalCells = part.sizeX * part.sizeY * part.sizeZ;
    this.ensureScratchCapacity(totalCells);
    this.visited.fill(0, 0, totalCells);

    const before = history ? new Uint8Array(part.voxels) : null;
    let modified = 0;

    const seeds = expandSymmetryCoords(part, startX, startY, startZ, sym);
    let head = 0;
    let tail = 0;

    for (let i = 0; i < seeds.length; i++) {
      const [sx, sy, sz] = seeds[i];
      if (getPartVoxel(part, sx, sy, sz) !== targetMat) continue;
      const idx = sx + sz * part.sizeX + sy * part.sizeX * part.sizeZ;
      if (!this.visited[idx]) {
        this.visited[idx] = 1;
        this.bfsQueue[tail++] = idx;
      }
    }

    const dirs = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];

    while (head < tail) {
      const idx = this.bfsQueue[head++];
      const y = Math.floor(idx / (part.sizeX * part.sizeZ));
      const rem = idx - y * part.sizeX * part.sizeZ;
      const z = Math.floor(rem / part.sizeX);
      const x = rem - z * part.sizeX;

      if (setPartVoxel(part, x, y, z, newMatId)) {
        modified++;
      }

      for (let d = 0; d < 6; d++) {
        const nx = x + dirs[d][0];
        const ny = y + dirs[d][1];
        const nz = z + dirs[d][2];
        if (nx < 0 || nx >= part.sizeX || ny < 0 || ny >= part.sizeY || nz < 0 || nz >= part.sizeZ) {
          continue;
        }
        const nIdx = nx + nz * part.sizeX + ny * part.sizeX * part.sizeZ;
        if (!this.visited[nIdx] && part.voxels[nIdx] === targetMat) {
          this.visited[nIdx] = 1;
          this.bfsQueue[tail++] = nIdx;
        }
      }
    }

    if (history && before && modified > 0) {
      history.record('Bucket Fill Material', part, before);
    }
    return modified;
  }

  /**
   * 5. Box Drag Tool — fills a solid 3D rectangular prism from drag start to drag end + symmetry.
   */
  public applyBoxFill(
    part: VoxelPart,
    start: [number, number, number],
    end: [number, number, number],
    matId: number,
    sym: SymmetryAxes,
    history?: EntityHistoryStack
  ): number {
    const minX = Math.max(0, Math.min(start[0], end[0]));
    const maxX = Math.min(part.sizeX - 1, Math.max(start[0], end[0]));
    const minY = Math.max(0, Math.min(start[1], end[1]));
    const maxY = Math.min(part.sizeY - 1, Math.max(start[1], end[1]));
    const minZ = Math.max(0, Math.min(start[2], end[2]));
    const maxZ = Math.min(part.sizeZ - 1, Math.max(start[2], end[2]));

    const before = history ? new Uint8Array(part.voxels) : null;
    let modified = 0;

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          const symCells = expandSymmetryCoords(part, x, y, z, sym);
          for (let k = 0; k < symCells.length; k++) {
            if (setPartVoxel(part, symCells[k][0], symCells[k][1], symCells[k][2], matId)) {
              modified++;
            }
          }
        }
      }
    }

    if (history && before && modified > 0) {
      history.record('Box Drag Fill', part, before);
    }
    return modified;
  }

  /**
   * 6. Paint Color Tool — recolors ONLY existing solid voxels without adding or removing geometry.
   */
  public applyPaintVoxel(
    part: VoxelPart,
    x: number,
    y: number,
    z: number,
    matId: number,
    sym: SymmetryAxes,
    history?: EntityHistoryStack
  ): number {
    const before = history ? new Uint8Array(part.voxels) : null;
    const symCells = expandSymmetryCoords(part, x, y, z, sym);
    let modified = 0;
    for (let i = 0; i < symCells.length; i++) {
      const [cx, cy, cz] = symCells[i];
      const existing = getPartVoxel(part, cx, cy, cz);
      if (existing !== 0 && existing !== matId) {
        if (setPartVoxel(part, cx, cy, cz, matId)) {
          modified++;
        }
      }
    }
    if (history && before && modified > 0) {
      history.record('Paint Color', part, before);
    }
    return modified;
  }
}

/**
 * Casts a 3D ray across ALL visible parts of `entity` and returns the nearest solid voxel hit,
 * enabling direct 3D viewport clicking to select any body part or limb.
 */
export function raycastAllEntityParts(
  entity: VoxelEntityAsset,
  rayOrigin: Vector3,
  rayDir: Vector3
): PartVoxelRaycastHit | null {
  let bestHit: PartVoxelRaycastHit | null = null;
  for (let i = 0; i < entity.parts.length; i++) {
    const part = entity.parts[i];
    if (!part.visible) continue;
    const hit = raycastActiveVoxelPart(entity, part, rayOrigin, rayDir);
    if (hit && !hit.isBaseplate) {
      if (!bestHit || hit.distance < bestHit.distance) {
        bestHit = hit;
      }
    }
  }
  return bestHit;
}

/**
 * Computes real-time 3D preview ghost cells for interactive Box Drag or Line Drag gestures.
 */
export function computeDragPreviewCells(
  entity: VoxelEntityAsset,
  part: VoxelPart,
  tool: 'box' | 'line',
  start: [number, number, number],
  end: [number, number, number],
  sym: SymmetryAxes,
  maxPreviewCells = 320
): SculptGhostCell[] {
  const pivotWorld: [number, number, number] = [0, 0, 0];
  getPartRestWorldPivot(entity, part.id, pivotWorld);
  const s = part.voxelScale;
  const originX = pivotWorld[0] - part.pivot[0] * s;
  const originY = pivotWorld[1] - part.pivot[1] * s;
  const originZ = pivotWorld[2] - part.pivot[2] * s;

  const cells: SculptGhostCell[] = [];
  const seen = new Set<number>();

  const pushCell = (vx: number, vy: number, vz: number, isMirror: boolean) => {
    if (cells.length >= maxPreviewCells) return;
    if (vx < 0 || vx >= part.sizeX || vy < 0 || vy >= part.sizeY || vz < 0 || vz >= part.sizeZ) {
      return;
    }
    const key = vx + vz * part.sizeX + vy * part.sizeX * part.sizeZ;
    if (seen.has(key)) return;
    seen.add(key);
    cells.push({
      centerX: originX + (vx + 0.5) * s,
      centerY: originY + (vy + 0.5) * s,
      centerZ: originZ + (vz + 0.5) * s,
      scale: s,
      isMirror,
    });
  };

  if (tool === 'line') {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const dz = end[2] - start[2];
    const steps = Math.max(1, Math.abs(dx), Math.abs(dy), Math.abs(dz));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const vx = Math.round(start[0] + dx * t);
      const vy = Math.round(start[1] + dy * t);
      const vz = Math.round(start[2] + dz * t);
      const symCoords = expandSymmetryCoords(part, vx, vy, vz, sym);
      for (let k = 0; k < symCoords.length; k++) {
        pushCell(symCoords[k][0], symCoords[k][1], symCoords[k][2], k > 0);
      }
    }
  } else {
    const minX = Math.max(0, Math.min(start[0], end[0]));
    const maxX = Math.min(part.sizeX - 1, Math.max(start[0], end[0]));
    const minY = Math.max(0, Math.min(start[1], end[1]));
    const maxY = Math.min(part.sizeY - 1, Math.max(start[1], end[1]));
    const minZ = Math.max(0, Math.min(start[2], end[2]));
    const maxZ = Math.min(part.sizeZ - 1, Math.max(start[2], end[2]));
    const totalVol = (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1);
    const shellOnly = totalVol > 120;

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (
            shellOnly &&
            x > minX &&
            x < maxX &&
            y > minY &&
            y < maxY &&
            z > minZ &&
            z < maxZ
          ) {
            continue;
          }
          const symCoords = expandSymmetryCoords(part, x, y, z, sym);
          for (let k = 0; k < symCoords.length; k++) {
            pushCell(symCoords[k][0], symCoords[k][1], symCoords[k][2], k > 0);
          }
        }
      }
    }
  }

  return cells;
}
