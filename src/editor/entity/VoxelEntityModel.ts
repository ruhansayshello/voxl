/**
 * VoxelEntityModel.ts — Multi-Part Voxel Grid & Joint Data Structure (100% Pure Voxels)
 *
 * Strictly NO external 3D meshes (.fbx, .obj, .gltf), NO UVs, NO skeletal weight-painting.
 * Every entity (vehicle, character, turret, destructible prop) is a tree of `VoxelPart` nodes,
 * each owning a tight local 1-byte `Uint8Array` voxel grid, snapped Pivot Point, and simple
 * mechanical Joint (`Fixed`, `WheelAxle`, `Hinge`, `BallPivot`, `Slider`) with angle limits.
 */

import { BufferAttribute, BufferGeometry } from '../../engine';
import {
  MODEL_VOXEL_PALETTE,
  ModelVoxelColorEntry,
  VoxelModel,
} from '../../engine/maker/VoxelModel';

export type VoxelGridScale = 0.1 | 0.25 | 1.0;

export type JointType = 'Fixed' | 'WheelAxle' | 'Hinge' | 'BallPivot' | 'Slider';

export type JointAxis = 'X' | 'Y' | 'Z';

export interface EntityMaterialSpec {
  id: number;
  name: string;
  hex: string;
  rgb: readonly [number, number, number];
  /** Density in g/cm^3 used for O(N) center-of-mass calculation */
  density: number;
  destructible: boolean;
  emissive?: boolean;
}

/**
 * 32 high-contrast character, industrial & stylized entity colors (1-byte IDs 1..32).
 * IDs 1..16 preserve original presets verbatim; IDs 17..32 expand skin, cloth & vivid tones for Paint tool.
 */
export const ENTITY_VOXEL_PALETTE: readonly EntityMaterialSpec[] = [
  { id: 1, name: 'Desert Ochre', hex: '#d99b38', rgb: [0.85, 0.61, 0.22], density: 2.6, destructible: true },
  { id: 2, name: 'Gunmetal Grey', hex: '#3b4252', rgb: [0.23, 0.26, 0.32], density: 4.8, destructible: true },
  { id: 3, name: 'Charcoal Tire', hex: '#1f242c', rgb: [0.12, 0.14, 0.17], density: 1.4, destructible: true },
  { id: 4, name: 'Steel Silver', hex: '#cbd5e1', rgb: [0.8, 0.84, 0.88], density: 5.5, destructible: true },
  { id: 5, name: 'Sky Glass', hex: '#38bdf8', rgb: [0.22, 0.74, 0.97], density: 2.2, destructible: true },
  { id: 6, name: 'Signal Crimson', hex: '#ef4444', rgb: [0.94, 0.27, 0.27], density: 1.5, destructible: true, emissive: true },
  { id: 7, name: 'Industrial Amber', hex: '#f59e0b', rgb: [0.96, 0.62, 0.04], density: 1.5, destructible: true, emissive: true },
  { id: 8, name: 'Tactical Olive', hex: '#598a45', rgb: [0.35, 0.54, 0.27], density: 2.4, destructible: true },
  { id: 9, name: 'Oak Timber', hex: '#9b6a3e', rgb: [0.61, 0.42, 0.24], density: 0.85, destructible: true },
  { id: 10, name: 'Aether Cyan', hex: '#06b6d4', rgb: [0.02, 0.71, 0.83], density: 1.8, destructible: true, emissive: true },
  { id: 11, name: 'Cobalt Blue', hex: '#3b82f6', rgb: [0.23, 0.51, 0.96], density: 2.3, destructible: true },
  { id: 12, name: 'Ceramic White', hex: '#e2e8f0', rgb: [0.89, 0.91, 0.94], density: 2.9, destructible: true },
  { id: 13, name: 'Leather Brown', hex: '#7c4a2d', rgb: [0.49, 0.29, 0.18], density: 1.1, destructible: true },
  { id: 14, name: 'Caution Gold', hex: '#facc15', rgb: [0.98, 0.8, 0.08], density: 2.5, destructible: true },
  { id: 15, name: 'Obsidian Black', hex: '#14171d', rgb: [0.08, 0.09, 0.11], density: 6.2, destructible: false },
  { id: 16, name: 'Plasma Orange', hex: '#fb923c', rgb: [0.98, 0.57, 0.24], density: 1.6, destructible: true, emissive: true },
  // Character Skin, Cloth & Expressive Colors (17..32)
  { id: 17, name: 'Skin Fair', hex: '#f7d3ba', rgb: [0.97, 0.83, 0.73], density: 1.1, destructible: true },
  { id: 18, name: 'Skin Warm', hex: '#e0a97c', rgb: [0.88, 0.66, 0.49], density: 1.1, destructible: true },
  { id: 19, name: 'Skin Deep', hex: '#8d5534', rgb: [0.55, 0.33, 0.2], density: 1.1, destructible: true },
  { id: 20, name: 'Ruby Red', hex: '#be123c', rgb: [0.75, 0.07, 0.24], density: 1.8, destructible: true },
  { id: 21, name: 'Coral Rose', hex: '#fb7185', rgb: [0.98, 0.44, 0.52], density: 1.4, destructible: true },
  { id: 22, name: 'Royal Magenta', hex: '#d946ef', rgb: [0.85, 0.27, 0.94], density: 1.6, destructible: true },
  { id: 23, name: 'Violet Armor', hex: '#8b5cf6', rgb: [0.55, 0.36, 0.96], density: 2.2, destructible: true },
  { id: 24, name: 'Deep Indigo', hex: '#3730a3', rgb: [0.22, 0.19, 0.64], density: 2.5, destructible: true },
  { id: 25, name: 'Emerald Green', hex: '#10b981', rgb: [0.06, 0.73, 0.51], density: 1.9, destructible: true },
  { id: 26, name: 'Neon Lime', hex: '#84cc16', rgb: [0.52, 0.8, 0.09], density: 1.6, destructible: true, emissive: true },
  { id: 27, name: 'Mint Frost', hex: '#5eead4', rgb: [0.37, 0.92, 0.83], density: 1.5, destructible: true },
  { id: 28, name: 'Forest Moss', hex: '#166534', rgb: [0.09, 0.4, 0.2], density: 2.0, destructible: true },
  { id: 29, name: 'Sandstone Tan', hex: '#d6c3a5', rgb: [0.84, 0.76, 0.65], density: 1.9, destructible: true },
  { id: 30, name: 'Slate Mist', hex: '#64748b', rgb: [0.39, 0.45, 0.55], density: 3.1, destructible: true },
  { id: 31, name: 'Pure Snow', hex: '#f8fafc', rgb: [0.97, 0.98, 0.99], density: 1.2, destructible: true },
  { id: 32, name: 'Sunburst Yellow', hex: '#fde047', rgb: [0.99, 0.88, 0.28], density: 1.5, destructible: true },
] as const;

const PALETTE_LUT: Array<EntityMaterialSpec | undefined> = new Array(256);
for (let i = 0; i < ENTITY_VOXEL_PALETTE.length; i++) {
  PALETTE_LUT[ENTITY_VOXEL_PALETTE[i].id] = ENTITY_VOXEL_PALETTE[i];
}

export function getEntityMaterial(id: number): EntityMaterialSpec {
  return PALETTE_LUT[id & 0xff] || ENTITY_VOXEL_PALETTE[0];
}

export interface VoxelPart {
  id: string;
  name: string;
  parentId: string | null;
  /** Local voxel grid dimensions (tightly packed Uint8Array of length sizeX * sizeY * sizeZ) */
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  /** Compact 1-byte voxel material grid (0 = air, 1..255 = material ID) */
  voxels: Uint8Array;
  /** Voxel physical scale in meters: 0.1m (10cm), 0.25m, or 1.0m */
  voxelScale: VoxelGridScale;
  /** Position of this part's Pivot Point in parent-local meters */
  offset: [number, number, number];
  /** Pivot point snapped in local voxel coordinates (e.g. half-voxel or corner: [sizeX/2, sizeY/2, sizeZ/2]) */
  pivot: [number, number, number];
  /** Rest euler rotation (radians) around pivot */
  restRotation: [number, number, number];
  /** Mechanical joint connecting this part to its parent */
  jointType: JointType;
  jointAxis: JointAxis;
  /** Joint angle/slide limits (degrees for rotation joints, meters for Slider) */
  minLimit: number;
  maxLimit: number;
  /** True if this part is visible in the editor */
  visible: boolean;
  /** Dirty flag for zero-overhead remeshing */
  dirty: boolean;
}

export interface EntityKeyframeTransform {
  /** Rotation delta in radians [rx, ry, rz] */
  rot: [number, number, number];
  /** Position delta in meters [px, py, pz] */
  pos: [number, number, number];
}

export interface EntityAnimationKeyframe {
  /** Frame index (0 .. totalFrames) */
  frame: number;
  /** Per-part transform overrides keyed by partId */
  parts: Record<string, EntityKeyframeTransform>;
}

export interface EntityAnimationClip {
  id: string;
  name: string;
  fps: number;
  totalFrames: number;
  loop: boolean;
  /** Flipbook interpolation style: smooth auto-tween (default) or stepped stop-motion */
  transition?: 'smooth' | 'stepped';
  keyframes: EntityAnimationKeyframe[];
}

export type EntityBehaviorTypeId =
  | 'character_controller'
  | 'wheel_suspension_4x4'
  | 'buoyancy_float'
  | 'destructible_split'
  | 'thruster'
  | 'animation_player'
  | 'follow_camera';

export interface EntityBehaviorConfig {
  id: string;
  type: EntityBehaviorTypeId;
  enabled: boolean;
  /** Target part ID ('root' or specific VoxelPart.id) */
  targetPartId: string;
  /** Optional linked wheel/thruster child part IDs */
  linkedPartIds: string[];
  params: Record<string, number | boolean | string>;
}

export interface EntityComputedStats {
  totalVoxels: number;
  totalMassKg: number;
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
  centerOfMass: [number, number, number];
  partCount: number;
  jointCount: number;
}

export interface VoxelEntityAsset {
  id: string;
  name: string;
  category: 'vehicle' | 'character' | 'prop';
  gridScale: VoxelGridScale;
  parts: VoxelPart[];
  animations: EntityAnimationClip[];
  behaviors: EntityBehaviorConfig[];
}

/**
 * Computes flat index inside a `VoxelPart.voxels` typed array (X-fastest, then Z, then Y).
 */
export function getPartVoxelIndex(part: VoxelPart, x: number, y: number, z: number): number {
  return x + z * part.sizeX + y * part.sizeX * part.sizeZ;
}

export function getPartVoxel(part: VoxelPart, x: number, y: number, z: number): number {
  if (x < 0 || x >= part.sizeX || y < 0 || y >= part.sizeY || z < 0 || z >= part.sizeZ) {
    return 0;
  }
  return part.voxels[x + z * part.sizeX + y * part.sizeX * part.sizeZ];
}

export function setPartVoxel(
  part: VoxelPart,
  x: number,
  y: number,
  z: number,
  matId: number
): boolean {
  if (x < 0 || x >= part.sizeX || y < 0 || y >= part.sizeY || z < 0 || z >= part.sizeZ) {
    return false;
  }
  const idx = x + z * part.sizeX + y * part.sizeX * part.sizeZ;
  const clamped = matId & 0xff;
  if (part.voxels[idx] === clamped) return false;
  part.voxels[idx] = clamped;
  part.dirty = true;
  return true;
}

export interface VoxelPartSnapshot {
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  pivot: [number, number, number];
  voxels: Uint8Array;
}

export function clonePartSnapshot(part: VoxelPart): VoxelPartSnapshot {
  return {
    sizeX: part.sizeX,
    sizeY: part.sizeY,
    sizeZ: part.sizeZ,
    pivot: [part.pivot[0], part.pivot[1], part.pivot[2]],
    voxels: new Uint8Array(part.voxels),
  };
}

/**
 * Seamlessly expands a `VoxelPart`'s local grid in all 6 directions (+/-X, +/-Y, +/-Z) whenever
 * a creator sculpts past its current edges, shifting `part.pivot` by the negative-side growth so
 * all existing voxels stay locked at their exact 3D world positions with zero jump.
 */
export function expandPartBoundsToInclude(
  part: VoxelPart,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxAxisLimit = 64
): { shiftX: number; shiftY: number; shiftZ: number } {
  const shiftX = minX < 0 ? -minX : 0;
  const shiftY = minY < 0 ? -minY : 0;
  const shiftZ = minZ < 0 ? -minZ : 0;

  const targetSX = Math.min(maxAxisLimit, Math.max(part.sizeX + shiftX, maxX + shiftX + 1));
  const targetSY = Math.min(maxAxisLimit, Math.max(part.sizeY + shiftY, maxY + shiftY + 1));
  const targetSZ = Math.min(maxAxisLimit, Math.max(part.sizeZ + shiftZ, maxZ + shiftZ + 1));

  const actualShiftX = Math.min(shiftX, Math.max(0, targetSX - part.sizeX));
  const actualShiftY = Math.min(shiftY, Math.max(0, targetSY - part.sizeY));
  const actualShiftZ = Math.min(shiftZ, Math.max(0, targetSZ - part.sizeZ));

  if (
    targetSX === part.sizeX &&
    targetSY === part.sizeY &&
    targetSZ === part.sizeZ &&
    actualShiftX === 0 &&
    actualShiftY === 0 &&
    actualShiftZ === 0
  ) {
    return { shiftX: 0, shiftY: 0, shiftZ: 0 };
  }

  const nextVoxels = new Uint8Array(targetSX * targetSY * targetSZ);
  const oldSX = part.sizeX;
  const oldSY = part.sizeY;
  const oldSZ = part.sizeZ;

  for (let y = 0; y < oldSY; y++) {
    const ny = y + actualShiftY;
    if (ny < 0 || ny >= targetSY) continue;
    const oldYOff = y * oldSX * oldSZ;
    const newYOff = ny * targetSX * targetSZ;
    for (let z = 0; z < oldSZ; z++) {
      const nz = z + actualShiftZ;
      if (nz < 0 || nz >= targetSZ) continue;
      const oldZOff = oldYOff + z * oldSX;
      const newZOff = newYOff + nz * targetSX;
      for (let x = 0; x < oldSX; x++) {
        const nx = x + actualShiftX;
        if (nx < 0 || nx >= targetSX) continue;
        nextVoxels[newZOff + nx] = part.voxels[oldZOff + x];
      }
    }
  }

  part.sizeX = targetSX;
  part.sizeY = targetSY;
  part.sizeZ = targetSZ;
  part.voxels = nextVoxels;
  part.pivot[0] += actualShiftX;
  part.pivot[1] += actualShiftY;
  part.pivot[2] += actualShiftZ;
  part.dirty = true;

  return { shiftX: actualShiftX, shiftY: actualShiftY, shiftZ: actualShiftZ };
}

export function fillPartBox(
  part: VoxelPart,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  matId: number
): void {
  const minX = Math.max(0, Math.min(x0, x1));
  const maxX = Math.min(part.sizeX - 1, Math.max(x0, x1));
  const minY = Math.max(0, Math.min(y0, y1));
  const maxY = Math.min(part.sizeY - 1, Math.max(y0, y1));
  const minZ = Math.max(0, Math.min(z0, z1));
  const maxZ = Math.min(part.sizeZ - 1, Math.max(z0, z1));
  const v = matId & 0xff;

  for (let y = minY; y <= maxY; y++) {
    const yOff = y * part.sizeX * part.sizeZ;
    for (let z = minZ; z <= maxZ; z++) {
      const zOff = yOff + z * part.sizeX;
      for (let x = minX; x <= maxX; x++) {
        part.voxels[zOff + x] = v;
      }
    }
  }
  part.dirty = true;
}

export function createEmptyVoxelPart(
  id: string,
  name: string,
  parentId: string | null,
  sizeX: number,
  sizeY: number,
  sizeZ: number,
  voxelScale: VoxelGridScale = 0.1,
  jointType: JointType = 'Fixed'
): VoxelPart {
  return {
    id,
    name,
    parentId,
    sizeX,
    sizeY,
    sizeZ,
    voxels: new Uint8Array(sizeX * sizeY * sizeZ),
    voxelScale,
    offset: [0, 0, 0],
    pivot: [sizeX * 0.5, sizeY * 0.5, sizeZ * 0.5],
    restRotation: [0, 0, 0],
    jointType,
    jointAxis: jointType === 'WheelAxle' ? 'X' : 'Y',
    minLimit: jointType === 'WheelAxle' ? -360 : -60,
    maxLimit: jointType === 'WheelAxle' ? 360 : 60,
    visible: true,
    dirty: true,
  };
}

/**
 * Computes world-space pivot origin of a part by walking up its parent chain (rest pose).
 */
export function getPartRestWorldPivot(
  entity: VoxelEntityAsset,
  partId: string,
  out: [number, number, number] = [0, 0, 0]
): [number, number, number] {
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  let curr = entity.parts.find((p) => p.id === partId);
  let guard = 0;
  while (curr && guard < 16) {
    out[0] += curr.offset[0];
    out[1] += curr.offset[1];
    out[2] += curr.offset[2];
    curr = curr.parentId ? entity.parts.find((p) => p.id === curr!.parentId) : undefined;
    guard++;
  }
  return out;
}

/**
 * Computes total voxel count, world bounding box, total mass, and exact Center-of-Mass
 * directly from 1-byte material densities in O(N) typed-array scans (zero per-voxel allocations).
 */
export function computeEntityStats(entity: VoxelEntityAsset): EntityComputedStats {
  let totalVoxels = 0;
  let totalMassKg = 0;
  let comX = 0;
  let comY = 0;
  let comZ = 0;

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  let jointCount = 0;
  const pivotScratch: [number, number, number] = [0, 0, 0];

  for (let pIdx = 0; pIdx < entity.parts.length; pIdx++) {
    const part = entity.parts[pIdx];
    if (part.parentId !== null) jointCount++;

    getPartRestWorldPivot(entity, part.id, pivotScratch);
    const scale = part.voxelScale;
    const voxelVolLiters = scale * scale * scale * 1000; // 1 m^3 = 1000 L; density g/cm^3 == kg/L
    const originX = pivotScratch[0] - part.pivot[0] * scale;
    const originY = pivotScratch[1] - part.pivot[1] * scale;
    const originZ = pivotScratch[2] - part.pivot[2] * scale;

    const sx = part.sizeX;
    const sy = part.sizeY;
    const sz = part.sizeZ;
    const data = part.voxels;

    for (let y = 0; y < sy; y++) {
      const yOff = y * sx * sz;
      const wy = originY + (y + 0.5) * scale;
      for (let z = 0; z < sz; z++) {
        const zOff = yOff + z * sx;
        const wz = originZ + (z + 0.5) * scale;
        for (let x = 0; x < sx; x++) {
          const matId = data[zOff + x];
          if (matId === 0) continue;

          totalVoxels++;
          const wx = originX + (x + 0.5) * scale;
          const half = scale * 0.5;
          if (wx - half < minX) minX = wx - half;
          if (wy - half < minY) minY = wy - half;
          if (wz - half < minZ) minZ = wz - half;
          if (wx + half > maxX) maxX = wx + half;
          if (wy + half > maxY) maxY = wy + half;
          if (wz + half > maxZ) maxZ = wz + half;

          const spec = PALETTE_LUT[matId];
          const mass = (spec ? spec.density : 2.0) * voxelVolLiters;
          totalMassKg += mass;
          comX += wx * mass;
          comY += wy * mass;
          comZ += wz * mass;
        }
      }
    }
  }

  if (totalVoxels === 0) {
    return {
      totalVoxels: 0,
      totalMassKg: 0,
      boundsMin: [0, 0, 0],
      boundsMax: [0, 0, 0],
      centerOfMass: [0, 0, 0],
      partCount: entity.parts.length,
      jointCount,
    };
  }

  const invMass = totalMassKg > 1e-6 ? 1 / totalMassKg : 0;
  return {
    totalVoxels,
    totalMassKg: Math.round(totalMassKg * 10) / 10,
    boundsMin: [minX, minY, minZ],
    boundsMax: [maxX, maxY, maxZ],
    centerOfMass: [comX * invMass, comY * invMass, comZ * invMass],
    partCount: entity.parts.length,
    jointCount,
  };
}

// ============================================================================
// PURE VOXEL PART MESHER (Culled Faces + Directional Shading, Pivoted at Origin)
// ============================================================================

const FACE_DIRS: ReadonlyArray<{
  dx: number;
  dy: number;
  dz: number;
  shade: number;
  verts: ReadonlyArray<readonly [number, number, number]>;
}> = [
  {
    dx: 1,
    dy: 0,
    dz: 0,
    shade: 0.86,
    verts: [
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
      [1, 0, 1],
    ],
  },
  {
    dx: -1,
    dy: 0,
    dz: 0,
    shade: 0.78,
    verts: [
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
      [0, 0, 0],
    ],
  },
  {
    dx: 0,
    dy: 1,
    dz: 0,
    shade: 1.0,
    verts: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  },
  {
    dx: 0,
    dy: -1,
    dz: 0,
    shade: 0.56,
    verts: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  },
  {
    dx: 0,
    dy: 0,
    dz: 1,
    shade: 0.92,
    verts: [
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
      [0, 0, 1],
    ],
  },
  {
    dx: 0,
    dy: 0,
    dz: -1,
    shade: 0.72,
    verts: [
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
      [1, 0, 0],
    ],
  },
];

/**
 * Builds an indexed culled-face pure-voxel `BufferGeometry` centered around the part's `pivot`
 * so rotating the part's 3D `Group` rotates smoothly around the exact snapped voxel pivot!
 */
export function buildVoxelPartGeometry(part: VoxelPart, dimFactor = 1.0): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const scale = part.voxelScale;
  const pivX = part.pivot[0];
  const pivY = part.pivot[1];
  const pivZ = part.pivot[2];
  let vertCount = 0;

  for (let y = 0; y < part.sizeY; y++) {
    for (let z = 0; z < part.sizeZ; z++) {
      for (let x = 0; x < part.sizeX; x++) {
        const matId = getPartVoxel(part, x, y, z);
        if (matId === 0) continue;

        const mat = getEntityMaterial(matId);
        const emissiveBoost = mat.emissive ? 1.45 : 0.85;
        // Convert sRGB palette RGB to linear space for the WebGL Lambert + sRGB colorspace output pipeline
        const linR = Math.pow(mat.rgb[0], 2.2);
        const linG = Math.pow(mat.rgb[1], 2.2);
        const linB = Math.pow(mat.rgb[2], 2.2);

        for (let f = 0; f < FACE_DIRS.length; f++) {
          const face = FACE_DIRS[f];
          if (getPartVoxel(part, x + face.dx, y + face.dy, z + face.dz) !== 0) {
            continue;
          }

          const s = face.shade * dimFactor * emissiveBoost;
          const r = Math.min(1, linR * s);
          const g = Math.min(1, linG * s);
          const b = Math.min(1, linB * s);

          for (let v = 0; v < 4; v++) {
            const corner = face.verts[v];
            positions.push(
              (x + corner[0] - pivX) * scale,
              (y + corner[1] - pivY) * scale,
              (z + corner[2] - pivZ) * scale
            );
            normals.push(face.dx, face.dy, face.dz);
            colors.push(r, g, b);
          }

          indices.push(
            vertCount,
            vertCount + 1,
            vertCount + 2,
            vertCount,
            vertCount + 2,
            vertCount + 3
          );
          vertCount += 4;
        }
      }
    }
  }

  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geom.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geom.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

// ============================================================================
// BUILT-IN MULTI-PART VOXEL ENTITY PRESETS (TROPHY TRUCK, VOXEL HERO, TURRET)
// ============================================================================

function buildWheelPart(
  id: string,
  name: string,
  offset: [number, number, number],
  scale: VoxelGridScale
): VoxelPart {
  const w = createEmptyVoxelPart(id, name, 'chassis', 4, 7, 7, scale, 'WheelAxle');
  w.offset = offset;
  w.pivot = [2, 3.5, 3.5];
  w.jointAxis = 'X';
  w.minLimit = -360;
  w.maxLimit = 360;

  // Octagonal voxel tire tread (ID 3) + Gunmetal rim (ID 2) + Amber hubcap (ID 7)
  for (let y = 0; y < 7; y++) {
    for (let z = 0; z < 7; z++) {
      const dy = y - 3;
      const dz = z - 3;
      const distSq = dy * dy + dz * dz;
      if (distSq <= 11.2) {
        for (let x = 0; x < 4; x++) {
          let mat = 3; // Vulcanized tire
          if (distSq <= 3.2 && (x === 0 || x === 3)) {
            mat = distSq <= 1.1 ? 7 : 4; // Amber center lug + Steel rim
          } else if (distSq <= 4.5 && (x === 0 || x === 3)) {
            mat = 2; // Gunmetal inner wheel dish
          }
          setPartVoxel(w, x, y, z, mat);
        }
      }
    }
  }
  return w;
}

/**
 * Preset 1: ~700-block 4x4 Desert Trophy Truck with articulated suspension wheels & hinged doors.
 */
export function createTrophyTruckEntity(): VoxelEntityAsset {
  const scale: VoxelGridScale = 0.1; // 10cm precision voxel mode
  const chassis = createEmptyVoxelPart('chassis', 'Chassis', null, 14, 12, 26, scale, 'Fixed');
  chassis.offset = [0, 0.95, 0];
  chassis.pivot = [7, 5, 13];

  // Heavy obsidian skidplate & underframe
  fillPartBox(chassis, 2, 0, 1, 11, 1, 24, 15);
  // Front & rear steel bumpers
  fillPartBox(chassis, 1, 1, 24, 12, 2, 25, 2);
  fillPartBox(chassis, 1, 1, 0, 12, 2, 1, 2);
  // Desert Ochre main body lower shell
  fillPartBox(chassis, 1, 2, 1, 12, 5, 24, 1);
  // Carve wheel wells so the articulated WheelAxle parts sit cleanly in fenders
  fillPartBox(chassis, 0, 1, 17, 2, 4, 23, 0);
  fillPartBox(chassis, 11, 1, 17, 13, 4, 23, 0);
  fillPartBox(chassis, 0, 1, 3, 2, 4, 9, 0);
  fillPartBox(chassis, 11, 1, 3, 13, 4, 9, 0);
  // Sculpt hood taper & intake scoop
  fillPartBox(chassis, 2, 5, 17, 11, 6, 23, 1);
  fillPartBox(chassis, 5, 6, 18, 8, 6, 21, 2);
  // Headlamps (Amber) & Tail Lamps (Crimson)
  fillPartBox(chassis, 2, 3, 24, 3, 4, 24, 7);
  fillPartBox(chassis, 10, 3, 24, 11, 4, 24, 7);
  fillPartBox(chassis, 2, 3, 1, 3, 4, 1, 6);
  fillPartBox(chassis, 10, 3, 1, 11, 4, 1, 6);
  // Cab roof, pillars & tinted windshield
  fillPartBox(chassis, 2, 6, 10, 11, 10, 16, 1);
  fillPartBox(chassis, 3, 7, 11, 10, 9, 15, 0); // Hollow cab interior
  fillPartBox(chassis, 3, 7, 16, 10, 9, 16, 5); // Windshield glass
  fillPartBox(chassis, 3, 7, 10, 10, 9, 10, 5); // Rear window
  fillPartBox(chassis, 2, 10, 10, 11, 10, 16, 1); // Roof
  // Roof lightbar
  fillPartBox(chassis, 4, 11, 15, 9, 11, 15, 14);
  // Open rear truck bed with spare tire & rollcage bars
  fillPartBox(chassis, 2, 3, 2, 11, 5, 9, 0);
  fillPartBox(chassis, 2, 2, 2, 11, 2, 9, 2); // Bed liner
  fillPartBox(chassis, 2, 6, 3, 2, 9, 9, 4); // Rollcage L
  fillPartBox(chassis, 11, 6, 3, 11, 9, 9, 4); // Rollcage R
  fillPartBox(chassis, 3, 9, 4, 10, 9, 4, 4); // Rollcage crossbar
  fillPartBox(chassis, 5, 3, 3, 8, 5, 6, 3); // Bed spare tire

  // Articulated 4x4 Wheels
  const wheelFL = buildWheelPart('wheel_fl', 'Wheel_FL', [-0.75, -0.35, 0.7], scale);
  const wheelFR = buildWheelPart('wheel_fr', 'Wheel_FR', [0.75, -0.35, 0.7], scale);
  const wheelRL = buildWheelPart('wheel_rl', 'Wheel_RL', [-0.75, -0.35, -0.7], scale);
  const wheelRR = buildWheelPart('wheel_rr', 'Wheel_RR', [0.75, -0.35, -0.7], scale);

  // Articulated Hinged Left & Right Cab Doors
  const doorL = createEmptyVoxelPart('door_l', 'Door_L', 'chassis', 2, 6, 6, scale, 'Hinge');
  doorL.offset = [-0.62, 0.05, 0.3];
  doorL.pivot = [1, 3, 6]; // Hinged at front edge
  doorL.jointAxis = 'Y';
  doorL.minLimit = 0;
  doorL.maxLimit = 72;
  fillPartBox(doorL, 0, 0, 0, 1, 2, 5, 1);
  fillPartBox(doorL, 0, 3, 1, 0, 5, 4, 5);
  fillPartBox(doorL, 0, 5, 0, 1, 5, 5, 1);

  const doorR = createEmptyVoxelPart('door_r', 'Door_R', 'chassis', 2, 6, 6, scale, 'Hinge');
  doorR.offset = [0.62, 0.05, 0.3];
  doorR.pivot = [1, 3, 6];
  doorR.jointAxis = 'Y';
  doorR.minLimit = -72;
  doorR.maxLimit = 0;
  fillPartBox(doorR, 0, 0, 0, 1, 2, 5, 1);
  fillPartBox(doorR, 1, 3, 1, 1, 5, 4, 5);
  fillPartBox(doorR, 0, 5, 0, 1, 5, 5, 1);

  const wheelIds = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];

  return {
    id: 'entity_trophy_truck',
    name: '4x4 Desert Trophy Truck',
    category: 'vehicle',
    gridScale: scale,
    parts: [chassis, wheelFL, wheelFR, wheelRL, wheelRR, doorL, doorR],
    animations: [
      {
        id: 'idle',
        name: 'Idle',
        fps: 24,
        totalFrames: 24,
        loop: true,
        keyframes: [
          { frame: 0, parts: { chassis: { rot: [0, 0, 0], pos: [0, 0, 0] } } },
          { frame: 12, parts: { chassis: { rot: [0.015, 0, 0], pos: [0, 0.04, 0] } } },
          { frame: 24, parts: { chassis: { rot: [0, 0, 0], pos: [0, 0, 0] } } },
        ],
      },
      {
        id: 'walk',
        name: 'Drive Cycle',
        fps: 24,
        totalFrames: 24,
        loop: true,
        keyframes: [
          {
            frame: 0,
            parts: {
              chassis: { rot: [0.02, 0, 0], pos: [0, 0.02, 0] },
              wheel_fl: { rot: [0, 0, 0], pos: [0, 0, 0] },
              wheel_fr: { rot: [0, 0, 0], pos: [0, 0, 0] },
              wheel_rl: { rot: [0, 0, 0], pos: [0, 0, 0] },
              wheel_rr: { rot: [0, 0, 0], pos: [0, 0, 0] },
            },
          },
          {
            frame: 12,
            parts: {
              chassis: { rot: [-0.03, 0, 0.02], pos: [0, 0.08, 0] },
              wheel_fl: { rot: [Math.PI, 0, 0], pos: [0, -0.04, 0] },
              wheel_fr: { rot: [Math.PI, 0, 0], pos: [0, -0.02, 0] },
              wheel_rl: { rot: [Math.PI, 0, 0], pos: [0, -0.03, 0] },
              wheel_rr: { rot: [Math.PI, 0, 0], pos: [0, -0.04, 0] },
            },
          },
          {
            frame: 24,
            parts: {
              chassis: { rot: [0.02, 0, 0], pos: [0, 0.02, 0] },
              wheel_fl: { rot: [Math.PI * 2, 0, 0], pos: [0, 0, 0] },
              wheel_fr: { rot: [Math.PI * 2, 0, 0], pos: [0, 0, 0] },
              wheel_rl: { rot: [Math.PI * 2, 0, 0], pos: [0, 0, 0] },
              wheel_rr: { rot: [Math.PI * 2, 0, 0], pos: [0, 0, 0] },
            },
          },
        ],
      },
      {
        id: 'jump',
        name: 'Suspension Jump',
        fps: 24,
        totalFrames: 24,
        loop: true,
        keyframes: [
          {
            frame: 0,
            parts: {
              chassis: { rot: [0, 0, 0], pos: [0, 0, 0] },
              wheel_fl: { rot: [0, 0, 0], pos: [0, 0, 0] },
              wheel_fr: { rot: [0, 0, 0], pos: [0, 0, 0] },
            },
          },
          {
            frame: 8,
            parts: {
              chassis: { rot: [-0.14, 0, 0], pos: [0, 0.42, 0] },
              wheel_fl: { rot: [1.5, 0, 0], pos: [0, -0.18, 0] },
              wheel_fr: { rot: [1.5, 0, 0], pos: [0, -0.18, 0] },
              wheel_rl: { rot: [1.5, 0, 0], pos: [0, -0.16, 0] },
              wheel_rr: { rot: [1.5, 0, 0], pos: [0, -0.16, 0] },
            },
          },
          {
            frame: 18,
            parts: {
              chassis: { rot: [0.06, 0, 0], pos: [0, -0.08, 0] },
              wheel_fl: { rot: [3.1, 0, 0], pos: [0, 0.08, 0] },
              wheel_fr: { rot: [3.1, 0, 0], pos: [0, 0.08, 0] },
            },
          },
          {
            frame: 24,
            parts: {
              chassis: { rot: [0, 0, 0], pos: [0, 0, 0] },
              wheel_fl: { rot: [4.2, 0, 0], pos: [0, 0, 0] },
              wheel_fr: { rot: [4.2, 0, 0], pos: [0, 0, 0] },
            },
          },
        ],
      },
      {
        id: 'attack',
        name: 'Doors Swing',
        fps: 24,
        totalFrames: 24,
        loop: true,
        keyframes: [
          {
            frame: 0,
            parts: {
              door_l: { rot: [0, 0, 0], pos: [0, 0, 0] },
              door_r: { rot: [0, 0, 0], pos: [0, 0, 0] },
            },
          },
          {
            frame: 12,
            parts: {
              door_l: { rot: [0, 1.05, 0], pos: [0, 0, 0] },
              door_r: { rot: [0, -1.05, 0], pos: [0, 0, 0] },
            },
          },
          {
            frame: 24,
            parts: {
              door_l: { rot: [0, 0, 0], pos: [0, 0, 0] },
              door_r: { rot: [0, 0, 0], pos: [0, 0, 0] },
            },
          },
        ],
      },
    ],
    behaviors: [
      {
        id: 'beh_susp_4x4',
        type: 'wheel_suspension_4x4',
        enabled: true,
        targetPartId: 'chassis',
        linkedPartIds: wheelIds,
        params: {
          maxSpeed: 18,
          springStiffness: 42,
          damping: 0.72,
          wheelGrip: 0.88,
          rideHeight: 0.65,
        },
      },
      {
        id: 'beh_destruct_truck',
        type: 'destructible_split',
        enabled: true,
        targetPartId: 'chassis',
        linkedPartIds: [],
        params: {
          health: 120,
          blastResistance: 0.35,
          floodFillSplit: true,
          debrisMass: 1.4,
        },
      },
    ],
  };
}

/**
 * Preset 2: 1.8m Articulated Voxel Character (`Torso` -> `Head`, `Arm_L`, `Arm_R`, `Leg_L`, `Leg_R`).
 */
export function createVoxelHeroEntity(): VoxelEntityAsset {
  const scale: VoxelGridScale = 0.1; // 18 voxels tall == 1.8m human scale!
  const torso = createEmptyVoxelPart('torso', 'Torso', null, 6, 7, 4, scale, 'Fixed');
  torso.offset = [0, 1.0, 0];
  torso.pivot = [3, 3, 2];
  fillPartBox(torso, 0, 0, 0, 5, 6, 3, 8); // Tactical olive vest
  fillPartBox(torso, 1, 2, 3, 4, 5, 3, 12); // Chest ceramic plate
  fillPartBox(torso, 2, 4, 3, 3, 4, 3, 10); // Core cyan badge
  fillPartBox(torso, 0, 0, 0, 5, 1, 3, 13); // Utility belt

  const head = createEmptyVoxelPart('head', 'Head', 'torso', 5, 5, 5, scale, 'BallPivot');
  head.offset = [0, 0.42, 0];
  head.pivot = [2.5, 0, 2.5];
  head.jointAxis = 'Y';
  head.minLimit = -70;
  head.maxLimit = 70;
  fillPartBox(head, 0, 0, 0, 4, 4, 4, 12); // Helmet shell
  fillPartBox(head, 0, 2, 4, 4, 3, 4, 11); // Cobalt visor
  fillPartBox(head, 1, 4, 1, 3, 4, 3, 7); // Crest amber light

  const armL = createEmptyVoxelPart('arm_l', 'Arm_L', 'torso', 3, 7, 3, scale, 'BallPivot');
  armL.offset = [-0.45, 0.32, 0];
  armL.pivot = [1.5, 6.5, 1.5];
  armL.jointAxis = 'X';
  armL.minLimit = -120;
  armL.maxLimit = 120;
  fillPartBox(armL, 0, 0, 0, 2, 6, 2, 2);
  fillPartBox(armL, 0, 5, 0, 2, 6, 2, 1);

  const armR = createEmptyVoxelPart('arm_r', 'Arm_R', 'torso', 3, 7, 3, scale, 'BallPivot');
  armR.offset = [0.45, 0.32, 0];
  armR.pivot = [1.5, 6.5, 1.5];
  armR.jointAxis = 'X';
  armR.minLimit = -120;
  armR.maxLimit = 120;
  fillPartBox(armR, 0, 0, 0, 2, 6, 2, 2);
  fillPartBox(armR, 0, 5, 0, 2, 6, 2, 1);

  const legL = createEmptyVoxelPart('leg_l', 'Leg_L', 'torso', 3, 7, 3, scale, 'Hinge');
  legL.offset = [-0.16, -0.32, 0];
  legL.pivot = [1.5, 7, 1.5];
  legL.jointAxis = 'X';
  legL.minLimit = -75;
  legL.maxLimit = 75;
  fillPartBox(legL, 0, 2, 0, 2, 6, 2, 2);
  fillPartBox(legL, 0, 0, 0, 2, 1, 2, 3); // Heavy boot

  const legR = createEmptyVoxelPart('leg_r', 'Leg_R', 'torso', 3, 7, 3, scale, 'Hinge');
  legR.offset = [0.16, -0.32, 0];
  legR.pivot = [1.5, 7, 1.5];
  legR.jointAxis = 'X';
  legR.minLimit = -75;
  legR.maxLimit = 75;
  fillPartBox(legR, 0, 2, 0, 2, 6, 2, 2);
  fillPartBox(legR, 0, 0, 0, 2, 1, 2, 3);

  return {
    id: 'entity_voxel_hero',
    name: 'Scout Voxel Character (1.8m)',
    category: 'character',
    gridScale: scale,
    parts: [torso, head, armL, armR, legL, legR],
    animations: [
      {
        id: 'idle',
        name: 'Idle',
        fps: 24,
        totalFrames: 24,
        loop: true,
        keyframes: [
          {
            frame: 0,
            parts: {
              torso: { rot: [0, 0, 0], pos: [0, 0, 0] },
              head: { rot: [0, 0, 0], pos: [0, 0, 0] },
            },
          },
          {
            frame: 12,
            parts: {
              torso: { rot: [0, 0, 0], pos: [0, 0.04, 0] },
              head: { rot: [0.05, 0.12, 0], pos: [0, 0, 0] },
            },
          },
          {
            frame: 24,
            parts: {
              torso: { rot: [0, 0, 0], pos: [0, 0, 0] },
              head: { rot: [0, 0, 0], pos: [0, 0, 0] },
            },
          },
        ],
      },
      {
        id: 'walk',
        name: 'Walk',
        fps: 24,
        totalFrames: 24,
        loop: true,
        keyframes: [
          {
            frame: 0,
            parts: {
              leg_l: { rot: [0.65, 0, 0], pos: [0, 0, 0] },
              leg_r: { rot: [-0.65, 0, 0], pos: [0, 0, 0] },
              arm_l: { rot: [-0.55, 0, 0], pos: [0, 0, 0] },
              arm_r: { rot: [0.55, 0, 0], pos: [0, 0, 0] },
              torso: { rot: [0.06, 0, 0], pos: [0, 0.04, 0] },
            },
          },
          {
            frame: 12,
            parts: {
              leg_l: { rot: [-0.65, 0, 0], pos: [0, 0, 0] },
              leg_r: { rot: [0.65, 0, 0], pos: [0, 0, 0] },
              arm_l: { rot: [0.55, 0, 0], pos: [0, 0, 0] },
              arm_r: { rot: [-0.55, 0, 0], pos: [0, 0, 0] },
              torso: { rot: [0.06, 0, 0], pos: [0, 0.04, 0] },
            },
          },
          {
            frame: 24,
            parts: {
              leg_l: { rot: [0.65, 0, 0], pos: [0, 0, 0] },
              leg_r: { rot: [-0.65, 0, 0], pos: [0, 0, 0] },
              arm_l: { rot: [-0.55, 0, 0], pos: [0, 0, 0] },
              arm_r: { rot: [0.55, 0, 0], pos: [0, 0, 0] },
              torso: { rot: [0.06, 0, 0], pos: [0, 0.04, 0] },
            },
          },
        ],
      },
      {
        id: 'jump',
        name: 'Jump',
        fps: 24,
        totalFrames: 24,
        loop: true,
        keyframes: [
          {
            frame: 0,
            parts: {
              torso: { rot: [0, 0, 0], pos: [0, 0, 0] },
              arm_l: { rot: [0, 0, 0], pos: [0, 0, 0] },
              arm_r: { rot: [0, 0, 0], pos: [0, 0, 0] },
            },
          },
          {
            frame: 10,
            parts: {
              torso: { rot: [-0.1, 0, 0], pos: [0, 0.45, 0] },
              arm_l: { rot: [-2.1, 0, 0.25], pos: [0, 0, 0] },
              arm_r: { rot: [-2.1, 0, -0.25], pos: [0, 0, 0] },
              leg_l: { rot: [-0.5, 0, 0], pos: [0, 0, 0] },
              leg_r: { rot: [0.45, 0, 0], pos: [0, 0, 0] },
            },
          },
          {
            frame: 24,
            parts: {
              torso: { rot: [0, 0, 0], pos: [0, 0, 0] },
              arm_l: { rot: [0, 0, 0], pos: [0, 0, 0] },
              arm_r: { rot: [0, 0, 0], pos: [0, 0, 0] },
              leg_l: { rot: [0, 0, 0], pos: [0, 0, 0] },
              leg_r: { rot: [0, 0, 0], pos: [0, 0, 0] },
            },
          },
        ],
      },
      {
        id: 'attack',
        name: 'Attack',
        fps: 24,
        totalFrames: 24,
        loop: true,
        keyframes: [
          {
            frame: 0,
            parts: {
              arm_r: { rot: [0, 0, 0], pos: [0, 0, 0] },
              torso: { rot: [0, 0, 0], pos: [0, 0, 0] },
            },
          },
          {
            frame: 8,
            parts: {
              arm_r: { rot: [-1.85, 0, 0], pos: [0, 0, 0] },
              torso: { rot: [0, -0.35, 0], pos: [0, 0, 0] },
            },
          },
          {
            frame: 16,
            parts: {
              arm_r: { rot: [0.85, 0, 0], pos: [0, 0, 0] },
              torso: { rot: [0.12, 0.4, 0], pos: [0, 0, 0.08] },
            },
          },
          {
            frame: 24,
            parts: {
              arm_r: { rot: [0, 0, 0], pos: [0, 0, 0] },
              torso: { rot: [0, 0, 0], pos: [0, 0, 0] },
            },
          },
        ],
      },
    ],
    behaviors: [
      {
        id: 'beh_char_ctrl',
        type: 'character_controller',
        enabled: true,
        targetPartId: 'torso',
        linkedPartIds: ['leg_l', 'leg_r'],
        params: {
          moveSpeed: 7.5,
          jumpImpulse: 10.5,
          stepHeight: 0.4,
          mass: 75,
        },
      },
      {
        id: 'beh_destruct_hero',
        type: 'destructible_split',
        enabled: true,
        targetPartId: 'torso',
        linkedPartIds: [],
        params: {
          health: 100,
          blastResistance: 0.2,
          floodFillSplit: true,
          debrisMass: 1.0,
        },
      },
    ],
  };
}

/**
 * Creates a clean blank custom voxel model ready for sculpting from scratch.
 * Starts with a subtle 4x1x4 foundation pad at the center bottom so creators can
 * immediately sculpt/extrude upward or erase and build freely.
 */
export function createBlankEntityAsset(
  name = 'Custom Voxel Model',
  category: 'vehicle' | 'character' | 'prop' = 'prop',
  scale: VoxelGridScale = 0.1
): VoxelEntityAsset {
  const uniqueId = `custom_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
  const body = createEmptyVoxelPart('body', 'Body', null, 14, 14, 14, scale, 'Fixed');
  body.offset = [0, 0.7, 0];
  body.pivot = [7, 7, 7];
  // Starter 4x1x4 base pad at bottom center so the user has an immediate sculpt surface
  fillPartBox(body, 5, 0, 5, 8, 0, 8, 1);

  return {
    id: uniqueId,
    name,
    category,
    gridScale: scale,
    parts: [body],
    animations: [
      {
        id: 'idle',
        name: 'Idle',
        fps: 24,
        totalFrames: 24,
        loop: true,
        keyframes: [
          { frame: 0, parts: { body: { rot: [0, 0, 0], pos: [0, 0, 0] } } },
          { frame: 12, parts: { body: { rot: [0, 0, 0], pos: [0, 0.04, 0] } } },
          { frame: 24, parts: { body: { rot: [0, 0, 0], pos: [0, 0, 0] } } },
        ],
      },
    ],
    behaviors: [],
  };
}

/**
 * Builds the `ModelVoxelColorEntry` palette map matching `ENTITY_VOXEL_PALETTE`
 * so baked models preserve exact colors inside World Editor & Play Mode.
 */
export function buildEntityPaletteOverride(): Record<number, ModelVoxelColorEntry> {
  const map: Record<number, ModelVoxelColorEntry> = {};
  for (let i = 0; i < ENTITY_VOXEL_PALETTE.length; i++) {
    const spec = ENTITY_VOXEL_PALETTE[i];
    map[spec.id] = {
      id: spec.id,
      name: spec.name,
      hex: spec.hex,
      rgb: [spec.rgb[0], spec.rgb[1], spec.rgb[2]],
    };
  }
  return map;
}

export type EntityQuickPartPreset =
  | 'head'
  | 'arm_l'
  | 'arm_r'
  | 'leg_l'
  | 'leg_r'
  | 'wheel'
  | 'prop';

/**
 * Creates a ready-to-use body/vehicle part with sensible default size, voxels, pivot, and joint
 * positioned relative to the entity's root part so creators never fight manual offset math.
 */
export function createQuickPresetPart(
  entity: VoxelEntityAsset,
  preset: EntityQuickPartPreset
): VoxelPart {
  const root = entity.parts.find((p) => p.parentId === null) || entity.parts[0];
  const scale: VoxelGridScale = (root ? root.voxelScale : entity.gridScale) || 0.1;
  const suffix = entity.parts.length + 1;
  const rootW = (root ? root.sizeX : 6) * scale;
  const rootH = (root ? root.sizeY : 6) * scale;
  const rootD = (root ? root.sizeZ : 6) * scale;
  const rootParentId = root ? root.id : null;

  let part: VoxelPart;
  if (preset === 'head') {
    part = createEmptyVoxelPart(`head_${suffix}`, 'Head', rootParentId, 5, 5, 5, scale, 'BallPivot');
    part.offset = [0, rootH * 0.52, 0];
    part.pivot = [2.5, 0.5, 2.5];
    part.jointAxis = 'Y';
    part.minLimit = -65;
    part.maxLimit = 65;
    fillPartBox(part, 0, 0, 0, 4, 4, 4, 18);
    setPartVoxel(part, 1, 2, 4, 15);
    setPartVoxel(part, 3, 2, 4, 15);
  } else if (preset === 'arm_l' || preset === 'arm_r') {
    const side = preset === 'arm_l' ? -1 : 1;
    part = createEmptyVoxelPart(
      `${preset}_${suffix}`,
      preset === 'arm_l' ? 'Arm L' : 'Arm R',
      rootParentId,
      3,
      7,
      3,
      scale,
      'BallPivot'
    );
    part.offset = [side * (rootW * 0.5 + 1.6 * scale), rootH * 0.35, 0];
    part.pivot = [1.5, 6.2, 1.5];
    part.jointAxis = 'X';
    part.minLimit = -140;
    part.maxLimit = 140;
    fillPartBox(part, 0, 2, 0, 2, 6, 2, 11);
    fillPartBox(part, 0, 0, 0, 2, 1, 2, 18);
  } else if (preset === 'leg_l' || preset === 'leg_r') {
    const side = preset === 'leg_l' ? -1 : 1;
    part = createEmptyVoxelPart(
      `${preset}_${suffix}`,
      preset === 'leg_l' ? 'Leg L' : 'Leg R',
      rootParentId,
      3,
      7,
      3,
      scale,
      'Hinge'
    );
    part.offset = [side * Math.max(scale * 1.6, rootW * 0.24), -rootH * 0.45, 0];
    part.pivot = [1.5, 6.5, 1.5];
    part.jointAxis = 'X';
    part.minLimit = -95;
    part.maxLimit = 95;
    fillPartBox(part, 0, 2, 0, 2, 6, 2, 2);
    fillPartBox(part, 0, 0, 0, 2, 1, 2, 13);
  } else if (preset === 'wheel') {
    const wheelIndex = entity.parts.filter((p) => p.jointType === 'WheelAxle').length;
    const side = wheelIndex % 2 === 0 ? -1 : 1;
    const front = wheelIndex < 2 ? 1 : -1;
    part = createEmptyVoxelPart(
      `wheel_${suffix}`,
      `Wheel ${wheelIndex + 1}`,
      rootParentId,
      3,
      5,
      5,
      scale,
      'WheelAxle'
    );
    part.offset = [
      side * (rootW * 0.5 + 1.5 * scale),
      -rootH * 0.3,
      front * Math.max(scale * 2.5, rootD * 0.3),
    ];
    part.pivot = [1.5, 2.5, 2.5];
    part.jointAxis = 'X';
    part.minLimit = -360;
    part.maxLimit = 360;
    fillPartBox(part, 0, 1, 0, 2, 3, 4, 3);
    fillPartBox(part, 0, 0, 1, 2, 4, 2, 3);
    setPartVoxel(part, side < 0 ? 0 : 2, 2, 2, 4);
  } else {
    part = createEmptyVoxelPart(`prop_${suffix}`, `Prop ${suffix}`, rootParentId, 4, 4, 4, scale, 'Hinge');
    part.offset = [rootW * 0.5 + 2.2 * scale, 0.1, 0];
    part.pivot = [2, 2, 2];
    part.jointAxis = 'X';
    part.minLimit = -90;
    part.maxLimit = 90;
    fillPartBox(part, 1, 0, 1, 2, 3, 2, 7);
  }

  return part;
}

export type EntityCustomPartShape = 'cube' | 'limb' | 'plate' | 'blade' | 'empty';
export type EntityCustomPartPlacement = 'top' | 'bottom' | 'left' | 'right' | 'front' | 'back';

export interface EntityCustomPartOptions {
  name: string;
  parentId: string | null;
  shape: EntityCustomPartShape;
  placement: EntityCustomPartPlacement;
  materialId?: number;
}

/**
 * Creates any custom named body part (Tail, Wing, Sword, Ear, Turret, etc.) attached to any
 * chosen parent part, with smart edge-aligned pivot and generous sculptable voxel bounds.
 */
export function createCustomVoxelPart(
  entity: VoxelEntityAsset,
  opts: EntityCustomPartOptions
): VoxelPart {
  const parent =
    (opts.parentId ? entity.parts.find((p) => p.id === opts.parentId) : null) ||
    entity.parts.find((p) => p.parentId === null) ||
    entity.parts[0];
  const scale: VoxelGridScale = (parent ? parent.voxelScale : entity.gridScale) || 0.1;
  const mat = opts.materialId && opts.materialId > 0 ? opts.materialId : 11;
  const cleanName = opts.name.trim() || `Part ${entity.parts.length + 1}`;
  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const id = `${slug || 'part'}_${entity.parts.length + 1}`;

  // Give generous sculpting canvas so creators can expand with Box Drag / Line Drag right away
  const sx = 9;
  const sy = 9;
  const sz = 9;
  const jointType: JointType = opts.shape === 'empty' ? 'BallPivot' : 'BallPivot';
  const part = createEmptyVoxelPart(id, cleanName, parent ? parent.id : null, sx, sy, sz, scale, jointType);

  // Fill starter geometry centered nicely around the 9x9x9 grid, and place pivot at the attachment side
  if (opts.shape === 'cube') {
    fillPartBox(part, 2, 2, 2, 6, 6, 6, mat);
  } else if (opts.shape === 'limb') {
    if (opts.placement === 'left' || opts.placement === 'right') {
      fillPartBox(part, 1, 3, 3, 7, 5, 5, mat);
    } else if (opts.placement === 'front' || opts.placement === 'back') {
      fillPartBox(part, 3, 3, 1, 5, 5, 7, mat);
    } else {
      fillPartBox(part, 3, 1, 3, 5, 7, 5, mat);
    }
  } else if (opts.shape === 'plate') {
    // Flat wing / fin / shield plate
    if (opts.placement === 'left' || opts.placement === 'right') {
      fillPartBox(part, 1, 2, 4, 7, 6, 4, mat);
    } else if (opts.placement === 'front' || opts.placement === 'back') {
      fillPartBox(part, 2, 2, 4, 6, 6, 4, mat);
    } else {
      fillPartBox(part, 2, 4, 2, 6, 4, 6, mat);
    }
  } else if (opts.shape === 'blade') {
    fillPartBox(part, 4, 1, 3, 4, 7, 5, mat);
    fillPartBox(part, 3, 1, 3, 5, 2, 5, 13);
  } else {
    // 'empty' still seeds a 2x2x2 anchor seed block so the part is immediately clickable/sculptable in 3D
    fillPartBox(part, 3, 3, 3, 5, 5, 5, mat);
  }

  // Compute parent solid bounds so the new part spawns right on the chosen face instead of buried inside
  const pW = (parent ? parent.sizeX : 6) * scale;
  const pH = (parent ? parent.sizeY : 6) * scale;
  const pD = (parent ? parent.sizeZ : 6) * scale;
  const pad = 0.8 * scale;

  if (opts.placement === 'top') {
    part.offset = [0, pH * 0.5 + pad, 0];
    part.pivot = [4.5, 1.5, 4.5];
    part.jointAxis = 'Y';
  } else if (opts.placement === 'bottom') {
    part.offset = [0, -(pH * 0.5 + pad), 0];
    part.pivot = [4.5, 7.5, 4.5];
    part.jointAxis = 'X';
  } else if (opts.placement === 'left') {
    part.offset = [-(pW * 0.5 + pad), 0.1 * pH, 0];
    part.pivot = [7.5, 4.5, 4.5];
    part.jointAxis = 'Z';
  } else if (opts.placement === 'right') {
    part.offset = [pW * 0.5 + pad, 0.1 * pH, 0];
    part.pivot = [1.5, 4.5, 4.5];
    part.jointAxis = 'Z';
  } else if (opts.placement === 'front') {
    part.offset = [0, 0, pD * 0.5 + pad];
    part.pivot = [4.5, 4.5, 1.5];
    part.jointAxis = 'X';
  } else {
    // 'back' (great for tails, capes, jetpacks!)
    part.offset = [0, 0, -(pD * 0.5 + pad)];
    part.pivot = [4.5, 4.5, 7.5];
    part.jointAxis = 'X';
  }

  part.minLimit = -140;
  part.maxLimit = 140;
  return part;
}

/**
 * Duplicates an existing body part (optionally mirroring its X offset, pivot, and voxels across X
 * so you can build one wing, horn, ear, or leg and create the opposite side in 1 click).
 */
export function duplicateVoxelPart(
  entity: VoxelEntityAsset,
  sourcePartId: string,
  mirrorX = false
): VoxelPart | null {
  const src = entity.parts.find((p) => p.id === sourcePartId);
  if (!src) return null;

  const suffix = entity.parts.length + 1;
  let nextName = `${src.name} Copy`;
  if (mirrorX) {
    if (/\bL\b/i.test(src.name)) nextName = src.name.replace(/\bL\b/i, 'R');
    else if (/\bR\b/i.test(src.name)) nextName = src.name.replace(/\bR\b/i, 'L');
    else if (/_L$/i.test(src.name)) nextName = src.name.replace(/_L$/i, '_R');
    else if (/_R$/i.test(src.name)) nextName = src.name.replace(/_R$/i, '_L');
    else if (/Left/i.test(src.name)) nextName = src.name.replace(/Left/i, 'Right');
    else if (/Right/i.test(src.name)) nextName = src.name.replace(/Right/i, 'Left');
    else nextName = `${src.name} Mirror`;
  }

  const rootId = entity.parts.find((p) => p.parentId === null)?.id || src.id;
  const parentId = src.parentId ?? rootId;
  const copy = createEmptyVoxelPart(
    `${src.id}_${mirrorX ? 'mir' : 'copy'}_${suffix}`,
    nextName,
    parentId,
    src.sizeX,
    src.sizeY,
    src.sizeZ,
    src.voxelScale,
    src.jointType
  );

  copy.jointAxis = src.jointAxis;
  copy.minLimit = src.minLimit;
  copy.maxLimit = src.maxLimit;
  copy.restRotation = [src.restRotation[0], src.restRotation[1], src.restRotation[2]];

  if (mirrorX) {
    const mirroredOffsetX =
      Math.abs(src.offset[0]) > 0.01 ? -src.offset[0] : src.sizeX * src.voxelScale * 0.8;
    copy.offset = [mirroredOffsetX, src.offset[1], src.offset[2]];
    copy.pivot = [src.sizeX - src.pivot[0], src.pivot[1], src.pivot[2]];
    for (let z = 0; z < src.sizeZ; z++) {
      for (let y = 0; y < src.sizeY; y++) {
        for (let x = 0; x < src.sizeX; x++) {
          const v = getPartVoxel(src, x, y, z);
          if (v !== 0) {
            setPartVoxel(copy, src.sizeX - 1 - x, y, z, v);
          }
        }
      }
    }
  } else {
    copy.offset = [
      src.offset[0] + Math.max(0.25, src.sizeX * src.voxelScale * 0.5),
      src.offset[1],
      src.offset[2],
    ];
    copy.pivot = [src.pivot[0], src.pivot[1], src.pivot[2]];
    copy.voxels.set(src.voxels);
  }

  copy.dirty = true;
  return copy;
}

function rotateEulerXYZ(
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number
): [number, number, number] {
  let px = x;
  let py = y;
  let pz = z;
  if (rx !== 0) {
    const cx = Math.cos(rx);
    const sx = Math.sin(rx);
    const ny = py * cx - pz * sx;
    const nz = py * sx + pz * cx;
    py = ny;
    pz = nz;
  }
  if (ry !== 0) {
    const cy = Math.cos(ry);
    const sy = Math.sin(ry);
    const nx = px * cy + pz * sy;
    const nz = -px * sy + pz * cy;
    px = nx;
    pz = nz;
  }
  if (rz !== 0) {
    const cz = Math.cos(rz);
    const sz = Math.sin(rz);
    const nx = px * cz - py * sz;
    const ny = px * sz + py * cz;
    px = nx;
    py = ny;
  }
  return [px, py, pz];
}

function sampleClipTransform(
  clip: EntityAnimationClip,
  partId: string,
  frame: number
): { rot: [number, number, number]; pos: [number, number, number] } {
  const kfs = clip.keyframes;
  if (!kfs || kfs.length === 0) {
    return { rot: [0, 0, 0], pos: [0, 0, 0] };
  }
  const total = Math.max(1, clip.totalFrames);
  const f = clip.loop ? ((frame % total) + total) % total : Math.max(0, Math.min(total, frame));

  let prev = kfs[0];
  let next = kfs[kfs.length - 1];
  let alpha = 0;

  if (kfs.length === 1) {
    prev = kfs[0];
    next = kfs[0];
    alpha = 0;
  } else if (f >= kfs[kfs.length - 1].frame) {
    prev = kfs[kfs.length - 1];
    if (clip.loop && total > prev.frame) {
      next = kfs[0];
      alpha = (f - prev.frame) / Math.max(0.0001, total - prev.frame);
    } else {
      next = prev;
      alpha = 0;
    }
  } else if (f <= kfs[0].frame) {
    prev = kfs[0];
    next = kfs[0];
    alpha = 0;
  } else {
    for (let i = 0; i < kfs.length - 1; i++) {
      if (f >= kfs[i].frame && f <= kfs[i + 1].frame) {
        prev = kfs[i];
        next = kfs[i + 1];
        const span = Math.max(0.0001, next.frame - prev.frame);
        alpha = (f - prev.frame) / span;
        break;
      }
    }
  }

  const smooth = clip.transition === 'stepped' ? 0 : alpha * alpha * (3 - 2 * alpha);
  const a = prev.parts[partId];
  const b = next.parts[partId];
  const ax = a ? a.rot[0] : 0;
  const ay = a ? a.rot[1] : 0;
  const az = a ? a.rot[2] : 0;
  const bx = b ? b.rot[0] : 0;
  const by = b ? b.rot[1] : 0;
  const bz = b ? b.rot[2] : 0;
  const apx = a ? a.pos[0] : 0;
  const apy = a ? a.pos[1] : 0;
  const apz = a ? a.pos[2] : 0;
  const bpx = b ? b.pos[0] : 0;
  const bpy = b ? b.pos[1] : 0;
  const bpz = b ? b.pos[2] : 0;

  return {
    rot: [
      ax + (bx - ax) * smooth,
      ay + (by - ay) * smooth,
      az + (bz - az) * smooth,
    ],
    pos: [
      apx + (bpx - apx) * smooth,
      apy + (bpy - apy) * smooth,
      apz + (bpz - apz) * smooth,
    ],
  };
}

/**
 * Bakes a multi-part `VoxelEntityAsset` into a runtime `VoxelModel`
 * (grounded at y=0, horizontally centered) with real posed multi-clip animation frames
 * so `[ WORLD ]`, `[ PLAY LEVEL ]`, and `[ EXPORT GAME ]` play every flipbook clip faithfully.
 */
export function bakeEntityAssetToVoxelModel(
  entity: VoxelEntityAsset,
  targetModelId?: string
): VoxelModel {
  const modelId = targetModelId || entity.id;
  const baseScale = entity.gridScale || 0.1;
  const paletteOverride = buildEntityPaletteOverride();
  const partMap = new Map<string, VoxelPart>();
  for (let i = 0; i < entity.parts.length; i++) {
    partMap.set(entity.parts[i].id, entity.parts[i]);
  }

  const samplePosedVoxels = (
    clip: EntityAnimationClip | null,
    sampleFrame: number
  ): Array<{ wx: number; wy: number; wz: number; matId: number }> => {
    const posedPos = new Map<string, [number, number, number]>();
    const posedRot = new Map<string, [number, number, number]>();

    const resolvePart = (part: VoxelPart): { pos: [number, number, number]; rot: [number, number, number] } => {
      const cp = posedPos.get(part.id);
      const cr = posedRot.get(part.id);
      if (cp && cr) return { pos: cp, rot: cr };

      const delta = clip
        ? sampleClipTransform(clip, part.id, sampleFrame)
        : { rot: [0, 0, 0] as [number, number, number], pos: [0, 0, 0] as [number, number, number] };
      const localRot: [number, number, number] = [
        part.restRotation[0] + delta.rot[0],
        part.restRotation[1] + delta.rot[1],
        part.restRotation[2] + delta.rot[2],
      ];
      const localOff: [number, number, number] = [
        part.offset[0] + delta.pos[0],
        part.offset[1] + delta.pos[1],
        part.offset[2] + delta.pos[2],
      ];

      if (part.parentId && partMap.has(part.parentId)) {
        const parent = resolvePart(partMap.get(part.parentId)!);
        const rotOff = rotateEulerXYZ(
          localOff[0],
          localOff[1],
          localOff[2],
          parent.rot[0],
          parent.rot[1],
          parent.rot[2]
        );
        const worldPos: [number, number, number] = [
          parent.pos[0] + rotOff[0],
          parent.pos[1] + rotOff[1],
          parent.pos[2] + rotOff[2],
        ];
        const worldRot: [number, number, number] = [
          parent.rot[0] + localRot[0],
          parent.rot[1] + localRot[1],
          parent.rot[2] + localRot[2],
        ];
        posedPos.set(part.id, worldPos);
        posedRot.set(part.id, worldRot);
        return { pos: worldPos, rot: worldRot };
      }

      posedPos.set(part.id, localOff);
      posedRot.set(part.id, localRot);
      return { pos: localOff, rot: localRot };
    };

    const pts: Array<{ wx: number; wy: number; wz: number; matId: number }> = [];
    for (let p = 0; p < entity.parts.length; p++) {
      const part = entity.parts[p];
      if (!part.visible) continue;
      const pose = resolvePart(part);
      const sc = part.voxelScale || baseScale;
      const rx = pose.rot[0];
      const ry = pose.rot[1];
      const rz = pose.rot[2];

      for (let y = 0; y < part.sizeY; y++) {
        const yOff = y * part.sizeX * part.sizeZ;
        for (let z = 0; z < part.sizeZ; z++) {
          const zOff = yOff + z * part.sizeX;
          for (let x = 0; x < part.sizeX; x++) {
            const matId = part.voxels[zOff + x];
            if (matId === 0) continue;
            const lx = (x + 0.5 - part.pivot[0]) * sc;
            const ly = (y + 0.5 - part.pivot[1]) * sc;
            const lz = (z + 0.5 - part.pivot[2]) * sc;
            const [rX, rY, rZ] = rotateEulerXYZ(lx, ly, lz, rx, ry, rz);
            pts.push({
              wx: pose.pos[0] + rX,
              wy: pose.pos[1] + rY,
              wz: pose.pos[2] + rZ,
              matId,
            });
          }
        }
      }
    }
    return pts;
  };

  interface FrameSampleSpec {
    clip: EntityAnimationClip | null;
    frame: number;
  }
  const sampleSpecs: FrameSampleSpec[] = [];
  const clipsMap: Record<
    string,
    { id: string; name: string; startFrame: number; frameCount: number; fps: number; loop: boolean }
  > = {};

  if (entity.animations.length > 0) {
    for (let c = 0; c < entity.animations.length; c++) {
      const clip = entity.animations[c];
      const kfCount = Math.max(1, clip.keyframes.length);
      const bakedCount =
        kfCount <= 1
          ? 1
          : clip.transition === 'stepped'
            ? Math.min(12, kfCount)
            : Math.min(10, Math.max(4, kfCount * 2));
      const startFrame = sampleSpecs.length;
      const total = Math.max(1, clip.totalFrames);
      for (let f = 0; f < bakedCount; f++) {
        const sampleF =
          bakedCount === 1
            ? 0
            : clip.loop
              ? (f / bakedCount) * total
              : (f / (bakedCount - 1)) * total;
        sampleSpecs.push({ clip, frame: sampleF });
      }
      const durationSec = Math.max(0.25, total / Math.max(1, clip.fps || 12));
      clipsMap[clip.id] = {
        id: clip.id,
        name: clip.name,
        startFrame,
        frameCount: bakedCount,
        fps: Math.max(2, Math.min(18, Math.round(bakedCount / durationSec))),
        loop: clip.loop,
      };
    }
  } else {
    sampleSpecs.push({ clip: null, frame: 0 });
  }

  const sampledFrames = sampleSpecs.map((spec) => samplePosedVoxels(spec.clip, spec.frame));
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let voxelCount = 0;

  for (let fi = 0; fi < sampledFrames.length; fi++) {
    const pts = sampledFrames[fi];
    voxelCount += pts.length;
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      if (pt.wx - baseScale * 0.5 < minX) minX = pt.wx - baseScale * 0.5;
      if (pt.wy - baseScale * 0.5 < minY) minY = pt.wy - baseScale * 0.5;
      if (pt.wz - baseScale * 0.5 < minZ) minZ = pt.wz - baseScale * 0.5;
      if (pt.wx + baseScale * 0.5 > maxX) maxX = pt.wx + baseScale * 0.5;
      if (pt.wy + baseScale * 0.5 > maxY) maxY = pt.wy + baseScale * 0.5;
      if (pt.wz + baseScale * 0.5 > maxZ) maxZ = pt.wz + baseScale * 0.5;
    }
  }

  if (voxelCount === 0) {
    const empty = new Uint8Array(8 * 8 * 8);
    empty[3 + 3 * 8 + 0 * 64] = 1;
    return {
      id: modelId,
      name: entity.name || 'Custom Model',
      width: 8,
      height: 8,
      depth: 8,
      voxelSize: Math.max(0.12, baseScale),
      frames: [empty],
      fps: 4,
      paletteOverride,
    };
  }

  const spanX = Math.max(baseScale, maxX - minX);
  const spanY = Math.max(baseScale, maxY - minY);
  const spanZ = Math.max(baseScale, maxZ - minZ);
  const MAX_DIM = 36;
  let cellScale = baseScale;
  const maxCellsRaw = Math.max(
    Math.ceil(spanX / cellScale),
    Math.ceil(spanY / cellScale),
    Math.ceil(spanZ / cellScale)
  );
  if (maxCellsRaw > MAX_DIM) {
    cellScale = Math.max(spanX, spanY, spanZ) / MAX_DIM;
  }

  const width = Math.max(1, Math.min(MAX_DIM, Math.ceil(spanX / cellScale)));
  const height = Math.max(1, Math.min(MAX_DIM, Math.ceil(spanY / cellScale)));
  const depth = Math.max(1, Math.min(MAX_DIM, Math.ceil(spanZ / cellScale)));

  const frames: Uint8Array[] = [];
  for (let fi = 0; fi < sampledFrames.length; fi++) {
    const target = new Uint8Array(width * height * depth);
    const pts = sampledFrames[fi];
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const gx = Math.max(0, Math.min(width - 1, Math.floor((pt.wx - minX) / cellScale)));
      const gy = Math.max(0, Math.min(height - 1, Math.floor((pt.wy - minY) / cellScale)));
      const gz = Math.max(0, Math.min(depth - 1, Math.floor((pt.wz - minZ) / cellScale)));
      target[gx + gz * width + gy * width * depth] = pt.matId;
    }
    frames.push(target);
  }

  const firstClip = entity.animations[0] ? clipsMap[entity.animations[0].id] : undefined;

  return {
    id: modelId,
    name: entity.name || 'Custom Model',
    width,
    height,
    depth,
    voxelSize: cellScale,
    frames,
    fps: firstClip ? firstClip.fps : 6,
    paletteOverride,
    clips: Object.keys(clipsMap).length > 0 ? clipsMap : undefined,
  };
}

/**
 * Converts a single-grid World `VoxelModel` into an editable `VoxelEntityAsset`
 * so creators can open any existing scene model in `[ ENTITY MAKER ]`, sculpt it,
 * and save changes straight back into the game.
 */
export function createEntityAssetFromVoxelModel(model: VoxelModel): VoxelEntityAsset {
  const nearestScale: VoxelGridScale =
    model.voxelSize >= 0.6 ? 1.0 : model.voxelSize >= 0.18 ? 0.25 : 0.1;

  // Map MODEL_VOXEL_PALETTE IDs to nearest ENTITY_VOXEL_PALETTE IDs if no paletteOverride
  const mapColorId = (srcId: number): number => {
    if (srcId === 0) return 0;
    if (model.paletteOverride && srcId >= 1 && srcId <= ENTITY_VOXEL_PALETTE.length) {
      return srcId;
    }
    const src = MODEL_VOXEL_PALETTE[srcId];
    if (!src) return 1;
    let bestId = 1;
    let bestDist = Infinity;
    for (let i = 0; i < ENTITY_VOXEL_PALETTE.length; i++) {
      const e = ENTITY_VOXEL_PALETTE[i];
      const dr = e.rgb[0] - src.rgb[0];
      const dg = e.rgb[1] - src.rgb[1];
      const db = e.rgb[2] - src.rgb[2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bestDist) {
        bestDist = d;
        bestId = e.id;
      }
    }
    return bestId;
  };

  const sx = Math.max(4, Math.min(32, model.width));
  const sy = Math.max(4, Math.min(32, model.height));
  const sz = Math.max(4, Math.min(32, model.depth));
  const rootPart = createEmptyVoxelPart('body', 'Body', null, sx, sy, sz, nearestScale, 'Fixed');
  rootPart.offset = [0, (sy * nearestScale) * 0.5, 0];
  rootPart.pivot = [sx * 0.5, sy * 0.5, sz * 0.5];

  const srcFrame = model.frames[0];
  if (srcFrame) {
    for (let y = 0; y < sy; y++) {
      for (let z = 0; z < sz; z++) {
        for (let x = 0; x < sx; x++) {
          const val = srcFrame[x + z * model.width + y * model.width * model.depth] ?? 0;
          if (val !== 0) {
            setPartVoxel(rootPart, x, y, z, mapColorId(val));
          }
        }
      }
    }
  }

  return {
    id: model.id,
    name: model.name,
    category: model.id === 'hero_knight' ? 'vehicle' : 'prop',
    gridScale: nearestScale,
    parts: [rootPart],
    animations: [
      {
        id: 'idle',
        name: 'Idle',
        fps: 24,
        totalFrames: 24,
        loop: true,
        keyframes: [
          { frame: 0, parts: { body: { rot: [0, 0, 0], pos: [0, 0, 0] } } },
          { frame: 12, parts: { body: { rot: [0, 0, 0], pos: [0, 0.04, 0] } } },
          { frame: 24, parts: { body: { rot: [0, 0, 0], pos: [0, 0, 0] } } },
        ],
      },
    ],
    behaviors: [],
  };
}
