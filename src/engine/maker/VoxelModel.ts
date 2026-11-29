import { BufferAttribute } from '../core/BufferAttribute';
import { BufferGeometry } from '../core/BufferGeometry';

export interface ModelVoxelColorEntry {
  id: number;
  name: string;
  hex: string;
  rgb: [number, number, number];
}

export const MODEL_VOXEL_PALETTE: Record<number, ModelVoxelColorEntry> = {
  1: { id: 1, name: 'Meadow Grass', hex: '#59A645', rgb: [0.35, 0.65, 0.27] },
  2: { id: 2, name: 'Earth Dirt', hex: '#8B6243', rgb: [0.55, 0.38, 0.26] },
  3: { id: 3, name: 'Basalt Tire', hex: '#2B303A', rgb: [0.17, 0.19, 0.23] },
  4: { id: 4, name: 'Desert Amber', hex: '#D99B38', rgb: [0.85, 0.61, 0.22] },
  5: { id: 5, name: 'Tail Lamp Red', hex: '#E11D48', rgb: [0.88, 0.11, 0.28] },
  6: { id: 6, name: 'Timber Trim', hex: '#9B6A3E', rgb: [0.61, 0.42, 0.24] },
  7: { id: 7, name: 'Rollcage Steel', hex: '#CBD5E1', rgb: [0.8, 0.84, 0.88] },
  8: { id: 8, name: 'Cab Glass', hex: '#38BDF8', rgb: [0.22, 0.74, 0.97] },
  9: { id: 9, name: 'Obsidian Frame', hex: '#181B22', rgb: [0.1, 0.11, 0.14] },
  10: { id: 10, name: 'Hazard Gold', hex: '#F5B027', rgb: [0.96, 0.69, 0.15] },
  11: { id: 11, name: 'Aether Teal', hex: '#14B8A6', rgb: [0.08, 0.72, 0.65] },
  12: { id: 12, name: 'Signal White', hex: '#F8FAFC', rgb: [0.97, 0.98, 0.99] },
};

export interface VoxelModelClipRange {
  id: string;
  name: string;
  startFrame: number;
  frameCount: number;
  fps: number;
  loop: boolean;
}

export interface VoxelModel {
  id: string;
  name: string;
  width: number;
  height: number;
  depth: number;
  voxelSize: number;
  frames: Uint8Array[];
  fps: number;
  /** Optional custom material color LUT (e.g. baked from ENTITY_VOXEL_PALETTE) */
  paletteOverride?: Record<number, ModelVoxelColorEntry>;
  /** Optional named animation clip ranges baked from Entity Maker flipbook clips */
  clips?: Record<string, VoxelModelClipRange>;
}

export interface ModelVoxelRaycastHit {
  voxel: [number, number, number];
  adjacent: [number, number, number];
  normal: [number, number, number];
  distance: number;
  voxelId: number;
  isBaseplate: boolean;
}

export function createEmptyVoxelModel(
  id: string,
  name: string,
  width = 8,
  height = 10,
  depth = 8,
  voxelSize = 0.22
): VoxelModel {
  return {
    id,
    name,
    width,
    height,
    depth,
    voxelSize,
    frames: [new Uint8Array(width * height * depth)],
    fps: 4,
  };
}

export function getModelVoxelIndex(model: VoxelModel, x: number, y: number, z: number): number {
  return x + z * model.width + y * model.width * model.depth;
}

export function getModelVoxel(
  model: VoxelModel,
  frameIndex: number,
  x: number,
  y: number,
  z: number
): number {
  if (x < 0 || x >= model.width || y < 0 || y >= model.height || z < 0 || z >= model.depth) {
    return 0;
  }
  const frame = model.frames[Math.max(0, Math.min(model.frames.length - 1, frameIndex))];
  return frame[getModelVoxelIndex(model, x, y, z)] ?? 0;
}

export function setModelVoxel(
  model: VoxelModel,
  frameIndex: number,
  x: number,
  y: number,
  z: number,
  voxelId: number
): boolean {
  if (x < 0 || x >= model.width || y < 0 || y >= model.height || z < 0 || z >= model.depth) {
    return false;
  }
  const frame = model.frames[Math.max(0, Math.min(model.frames.length - 1, frameIndex))];
  if (!frame) return false;
  frame[getModelVoxelIndex(model, x, y, z)] = voxelId & 0xff;
  return true;
}

/**
 * Sets a voxel in 3D model space and optionally mirrors across the X symmetry axis (`width - 1 - x`).
 */
export function setModelVoxelSymmetric(
  model: VoxelModel,
  frameIndex: number,
  x: number,
  y: number,
  z: number,
  voxelId: number,
  mirrorX = false
): boolean {
  const changedPrimary = setModelVoxel(model, frameIndex, x, y, z, voxelId);
  if (mirrorX) {
    const mx = model.width - 1 - x;
    if (mx !== x) {
      setModelVoxel(model, frameIndex, mx, y, z, voxelId);
    }
  }
  return changedPrimary;
}

export function cloneModelFrameData(model: VoxelModel, frameIndex: number): Uint8Array {
  const src = model.frames[Math.max(0, Math.min(model.frames.length - 1, frameIndex))];
  const copy = new Uint8Array(src.length);
  copy.set(src);
  return copy;
}

export function duplicateModelFrame(model: VoxelModel, sourceFrameIndex: number): number {
  const copy = cloneModelFrameData(model, sourceFrameIndex);
  model.frames.push(copy);
  return model.frames.length - 1;
}

export function countFilledModelVoxels(model: VoxelModel, frameIndex = 0): number {
  const frame = model.frames[Math.max(0, Math.min(model.frames.length - 1, frameIndex))];
  if (!frame) return 0;
  let count = 0;
  for (let i = 0; i < frame.length; i++) {
    if (frame[i] !== 0) count++;
  }
  return count;
}

/**
 * Returns the 3D world-space center of a model cell `(x, y, z)` when the model is placed at `modelOrigin`.
 */
export function getModelVoxelWorldCenter(
  model: VoxelModel,
  modelOrigin: [number, number, number],
  x: number,
  y: number,
  z: number
): [number, number, number] {
  const scale = model.voxelSize;
  const halfW = model.width * scale * 0.5;
  const halfD = model.depth * scale * 0.5;
  return [
    modelOrigin[0] + (x + 0.5) * scale - halfW,
    modelOrigin[1] + (y + 0.5) * scale,
    modelOrigin[2] + (z + 0.5) * scale - halfD,
  ];
}

/**
 * Performs exact 3D ray-AABB intersection against all solid voxels in `model` at `frameIndex`
 * placed at `modelOrigin`, returning the hit 3D voxel, the hit face normal, and the adjacent
 * 3D cell (`voxel + normal`) for real-time 3D voxel extrusion/sculpting.
 * Falls back to the model's `y = 0` 3D floor baseplate if no solid voxel is hit.
 */
export function raycastVoxelModel(
  model: VoxelModel,
  frameIndex: number,
  modelOrigin: [number, number, number],
  rayOrigin: [number, number, number],
  rayDir: [number, number, number]
): ModelVoxelRaycastHit | null {
  const scale = model.voxelSize;
  const halfW = model.width * scale * 0.5;
  const halfD = model.depth * scale * 0.5;

  let bestT = Infinity;
  let bestVoxel: [number, number, number] | null = null;
  let bestNormal: [number, number, number] = [0, 1, 0];
  let bestId = 0;

  const [ox, oy, oz] = rayOrigin;
  const [dx, dy, dz] = rayDir;
  const invDx = Math.abs(dx) > 1e-8 ? 1 / dx : 1e8;
  const invDy = Math.abs(dy) > 1e-8 ? 1 / dy : 1e8;
  const invDz = Math.abs(dz) > 1e-8 ? 1 / dz : 1e8;

  for (let y = 0; y < model.height; y++) {
    for (let z = 0; z < model.depth; z++) {
      for (let x = 0; x < model.width; x++) {
        const vid = getModelVoxel(model, frameIndex, x, y, z);
        if (vid === 0) continue;

        const minX = modelOrigin[0] + x * scale - halfW;
        const maxX = minX + scale;
        const minY = modelOrigin[1] + y * scale;
        const maxY = minY + scale;
        const minZ = modelOrigin[2] + z * scale - halfD;
        const maxZ = minZ + scale;

        const tx1 = (minX - ox) * invDx;
        const tx2 = (maxX - ox) * invDx;
        const tminX = Math.min(tx1, tx2);
        const tmaxX = Math.max(tx1, tx2);

        const ty1 = (minY - oy) * invDy;
        const ty2 = (maxY - oy) * invDy;
        const tminY = Math.min(ty1, ty2);
        const tmaxY = Math.max(ty1, ty2);

        const tz1 = (minZ - oz) * invDz;
        const tz2 = (maxZ - oz) * invDz;
        const tminZ = Math.min(tz1, tz2);
        const tmaxZ = Math.max(tz1, tz2);

        const tNear = Math.max(tminX, tminY, tminZ);
        const tFar = Math.min(tmaxX, tmaxY, tmaxZ);

        if (tFar >= Math.max(0, tNear) && tNear < bestT) {
          bestT = tNear;
          bestVoxel = [x, y, z];
          bestId = vid;
          if (tNear === tminX) {
            bestNormal = [dx > 0 ? -1 : 1, 0, 0];
          } else if (tNear === tminY) {
            bestNormal = [0, dy > 0 ? -1 : 1, 0];
          } else {
            bestNormal = [0, 0, dz > 0 ? -1 : 1];
          }
        }
      }
    }
  }

  if (bestVoxel) {
    return {
      voxel: bestVoxel,
      adjacent: [
        bestVoxel[0] + bestNormal[0],
        bestVoxel[1] + bestNormal[1],
        bestVoxel[2] + bestNormal[2],
      ],
      normal: bestNormal,
      distance: bestT,
      voxelId: bestId,
      isBaseplate: false,
    };
  }

  // Fallback: intersect with the model's y = modelOrigin[1] floor baseplate grid
  if (Math.abs(dy) > 1e-5) {
    const tFloor = (modelOrigin[1] - oy) / dy;
    if (tFloor > 0) {
      const hitX = ox + dx * tFloor;
      const hitZ = oz + dz * tFloor;
      const gx = Math.floor((hitX - (modelOrigin[0] - halfW)) / scale);
      const gz = Math.floor((hitZ - (modelOrigin[2] - halfD)) / scale);
      if (gx >= 0 && gx < model.width && gz >= 0 && gz < model.depth) {
        return {
          voxel: [gx, 0, gz],
          adjacent: [gx, 0, gz],
          normal: [0, 1, 0],
          distance: tFloor,
          voxelId: 0,
          isBaseplate: true,
        };
      }
    }
  }

  return null;
}

export function fillModelBox(
  model: VoxelModel,
  frameIdx: number,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  voxelId: number
): void {
  const minX = Math.max(0, Math.min(x0, x1));
  const maxX = Math.min(model.width - 1, Math.max(x0, x1));
  const minY = Math.max(0, Math.min(y0, y1));
  const maxY = Math.min(model.height - 1, Math.max(y0, y1));
  const minZ = Math.max(0, Math.min(z0, z1));
  const maxZ = Math.min(model.depth - 1, Math.max(z0, z1));

  for (let y = minY; y <= maxY; y++) {
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        setModelVoxel(model, frameIdx, x, y, z, voxelId);
      }
    }
  }
}

function buildTruckRigFrame(rig: VoxelModel, frameIdx: number, suspensionOffsetY: number): void {
  // 4 Rugged Off-Road Wheels (Basalt Tire = 3, Hub = 6)
  fillModelBox(rig, frameIdx, 0, 0, 8, 1, 2, 10, 3);
  fillModelBox(rig, frameIdx, 6, 0, 8, 7, 2, 10, 3);
  fillModelBox(rig, frameIdx, 0, 0, 1, 1, 2, 3, 3);
  fillModelBox(rig, frameIdx, 6, 0, 1, 7, 2, 3, 3);
  // Wheel hubs
  setModelVoxel(rig, frameIdx, 0, 1, 9, 6);
  setModelVoxel(rig, frameIdx, 7, 1, 9, 6);
  setModelVoxel(rig, frameIdx, 0, 1, 2, 6);
  setModelVoxel(rig, frameIdx, 7, 1, 2, 6);

  // Axles & Suspension Struts
  fillModelBox(rig, frameIdx, 2, 1, 9, 5, 2, 9, 3);
  fillModelBox(rig, frameIdx, 2, 1, 2, 5, 2, 2, 3);

  const by = 2 + suspensionOffsetY;
  // Chassis Frame
  fillModelBox(rig, frameIdx, 1, by, 1, 6, by, 10, 3);
  // Front Bullbar & Grille
  fillModelBox(rig, frameIdx, 1, by, 11, 6, by + 2, 11, 3);
  setModelVoxel(rig, frameIdx, 1, by + 2, 11, 7);
  setModelVoxel(rig, frameIdx, 6, by + 2, 11, 7);
  // Desert Amber Hood & Fenders (z = 8..10)
  fillModelBox(rig, frameIdx, 1, by + 1, 8, 6, by + 2, 10, 4);
  // Cab Body (z = 5..7)
  fillModelBox(rig, frameIdx, 1, by + 1, 5, 6, by + 4, 7, 4);
  // Cab Windshield & Side Windows
  fillModelBox(rig, frameIdx, 2, by + 3, 7, 5, by + 3, 7, 8);
  fillModelBox(rig, frameIdx, 1, by + 3, 5, 1, by + 3, 6, 8);
  fillModelBox(rig, frameIdx, 6, by + 3, 5, 6, by + 3, 6, 8);
  // Truck Bed & Spare Tire (z = 1..4)
  fillModelBox(rig, frameIdx, 1, by + 1, 1, 6, by + 2, 4, 4);
  fillModelBox(rig, frameIdx, 2, by + 2, 2, 5, by + 2, 4, 3);
  // Rollcage Bars behind cab
  fillModelBox(rig, frameIdx, 1, by + 3, 4, 1, by + 4, 4, 3);
  fillModelBox(rig, frameIdx, 6, by + 3, 4, 6, by + 4, 4, 3);
  fillModelBox(rig, frameIdx, 1, by + 4, 4, 6, by + 4, 4, 3);
  // Tail lamps
  setModelVoxel(rig, frameIdx, 1, by + 2, 1, 5);
  setModelVoxel(rig, frameIdx, 6, by + 2, 1, 5);
}

/**
 * Creates the preset animated Voxel Models for VOXL STUDIO:
 * - hero_knight: 4x4 Off-Road Player Rig (3-frame suspension bounce & drive cycle)
 * - sky_crystal: Voxel Crate / Crystal Target (2-frame pulsing crystal)
 * - patrol_drone: Cliff Hazard Charge (2-frame pulsing hazard)
 * - bounce_pad: Launch Ramp Pad (2-frame boost pad)
 */
export function createPresetVoxelModels(): Record<string, VoxelModel> {
  const rig = createEmptyVoxelModel('hero_knight', 'Player Rig (4x4 Truck)', 8, 9, 12, 0.34);
  rig.fps = 5;
  buildTruckRigFrame(rig, 0, 1);
  duplicateModelFrame(rig, 0);
  rig.frames[1].fill(0);
  buildTruckRigFrame(rig, 1, 0);
  duplicateModelFrame(rig, 0);
  rig.frames[2].fill(0);
  buildTruckRigFrame(rig, 2, 2);

  const crystal = createEmptyVoxelModel('sky_crystal', 'Voxel Crate / Crystal', 8, 8, 8, 0.24);
  crystal.fps = 4;
  fillModelBox(crystal, 0, 2, 1, 2, 5, 6, 5, 4);
  fillModelBox(crystal, 0, 3, 2, 1, 4, 5, 6, 8);
  fillModelBox(crystal, 0, 1, 2, 3, 6, 5, 4, 8);
  duplicateModelFrame(crystal, 0);
  fillModelBox(crystal, 1, 2, 2, 2, 5, 5, 5, 7);

  const drone = createEmptyVoxelModel('patrol_drone', 'Cliff Hazard Charge', 8, 8, 8, 0.26);
  drone.fps = 5;
  fillModelBox(drone, 0, 2, 1, 2, 5, 5, 5, 3);
  fillModelBox(drone, 0, 1, 2, 1, 6, 4, 6, 5);
  fillModelBox(drone, 0, 3, 3, 6, 4, 4, 6, 4);
  duplicateModelFrame(drone, 0);
  fillModelBox(drone, 1, 3, 5, 3, 4, 6, 4, 4);

  const pad = createEmptyVoxelModel('bounce_pad', 'Launch Ramp Pad', 8, 6, 8, 0.3);
  pad.fps = 3;
  fillModelBox(pad, 0, 0, 0, 0, 7, 1, 7, 3);
  fillModelBox(pad, 0, 1, 2, 2, 6, 2, 7, 4);
  fillModelBox(pad, 0, 1, 3, 5, 6, 3, 7, 4);
  duplicateModelFrame(pad, 0);
  fillModelBox(pad, 1, 2, 3, 3, 5, 3, 6, 8);

  return {
    [rig.id]: rig,
    [crystal.id]: crystal,
    [drone.id]: drone,
    [pad.id]: pad,
  };
}

const MODEL_FACES = [
  {
    dir: [1, 0, 0],
    normal: [1, 0, 0],
    shade: 0.88,
    corners: [
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
      [1, 0, 1],
    ],
  },
  {
    dir: [-1, 0, 0],
    normal: [-1, 0, 0],
    shade: 0.82,
    corners: [
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
      [0, 0, 0],
    ],
  },
  {
    dir: [0, 1, 0],
    normal: [0, 1, 0],
    shade: 1.0,
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  },
  {
    dir: [0, -1, 0],
    normal: [0, -1, 0],
    shade: 0.65,
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  },
  {
    dir: [0, 0, 1],
    normal: [0, 0, 1],
    shade: 0.94,
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
  },
  {
    dir: [0, 0, -1],
    normal: [0, 0, -1],
    shade: 0.78,
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  },
] as const;

/**
 * Meshes a single frame of a VoxelModel into a centered BufferGeometry
 * (bottom-centered at y=0, horizontally centered at x=0, z=0).
 */
export function buildVoxelModelGeometry(model: VoxelModel, frameIndex = 0): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vertexCount = 0;

  const scale = model.voxelSize;
  const halfW = model.width * scale * 0.5;
  const halfD = model.depth * scale * 0.5;

  for (let y = 0; y < model.height; y++) {
    for (let z = 0; z < model.depth; z++) {
      for (let x = 0; x < model.width; x++) {
        const voxelId = getModelVoxel(model, frameIndex, x, y, z);
        if (voxelId === 0) continue;

        const mat =
          (model.paletteOverride && model.paletteOverride[voxelId]) ||
          MODEL_VOXEL_PALETTE[voxelId] ||
          MODEL_VOXEL_PALETTE[3];
        const [baseR, baseG, baseB] = mat.rgb;

        for (let f = 0; f < MODEL_FACES.length; f++) {
          const face = MODEL_FACES[f];
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];

          if (getModelVoxel(model, frameIndex, nx, ny, nz) !== 0) {
            continue;
          }

          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            positions.push(
              (x + corner[0]) * scale - halfW,
              (y + corner[1]) * scale,
              (z + corner[2]) * scale - halfD
            );
            normals.push(face.normal[0], face.normal[1], face.normal[2]);
            colors.push(
              Math.min(1, baseR * face.shade),
              Math.min(1, baseG * face.shade),
              Math.min(1, baseB * face.shade)
            );
          }

          indices.push(
            vertexCount,
            vertexCount + 1,
            vertexCount + 2,
            vertexCount,
            vertexCount + 2,
            vertexCount + 3
          );
          vertexCount += 4;
        }
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
  geometry.computeBoundingSphere();
  return geometry;
}
