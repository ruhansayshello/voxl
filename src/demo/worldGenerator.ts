import {
  VoxelWorld,
  encodeChunkId,
  VOXEL_MAT_DEFAULT,
  VOXEL_MAT_DIRT,
  VOXEL_MAT_GLASS,
  VOXEL_MAT_GRASS,
  VOXEL_MAT_METAL,
  VOXEL_MAT_STONE,
  VOXEL_MAT_WOOD,
  type VoxelMesherPaletteEntry,
} from '../engine';

export type WorldPresetId = 'archipelago' | 'canyon' | 'spire';
export type ViewportTool = 'orbit' | 'place' | 'carve' | 'blast';
export type RenderShaderMode = 'potato' | 'lambert' | 'wireframe';

export const DEMO_CHUNK_X = 16;
export const DEMO_CHUNK_Y = 32;
export const DEMO_CHUNK_Z = 16;
export const DEMO_GRID_CHUNKS = 4; // 4x4 chunks = 64x32x64 voxels

export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  WOOD: 4,
  METAL: 5,
  GLASS: 6,
  WATER: 7,
  SAND: 8,
  BARRIER: 9,
} as const;

export type VoxelBlockId = (typeof BLOCK)[keyof typeof BLOCK];

export interface BlockCatalogEntry {
  id: VoxelBlockId;
  name: string;
  swatch: string;
  shaderMatId: number;
}

export const BLOCK_CATALOG: readonly BlockCatalogEntry[] = [
  { id: BLOCK.GRASS, name: 'Grass', swatch: '#59a645', shaderMatId: VOXEL_MAT_GRASS },
  { id: BLOCK.DIRT, name: 'Dirt', swatch: '#8b6243', shaderMatId: VOXEL_MAT_DIRT },
  { id: BLOCK.STONE, name: 'Stone', swatch: '#7e8894', shaderMatId: VOXEL_MAT_STONE },
  { id: BLOCK.SAND, name: 'Sand', swatch: '#d6be86', shaderMatId: VOXEL_MAT_DEFAULT },
  { id: BLOCK.WOOD, name: 'Timber', swatch: '#9b6a3e', shaderMatId: VOXEL_MAT_WOOD },
  { id: BLOCK.METAL, name: 'Steel', swatch: '#aebdcc', shaderMatId: VOXEL_MAT_METAL },
  { id: BLOCK.GLASS, name: 'Crystal', swatch: '#6dd5fa', shaderMatId: VOXEL_MAT_GLASS },
  { id: BLOCK.BARRIER, name: 'Invisible', swatch: '#d946ef', shaderMatId: VOXEL_MAT_GLASS },
];

export const VOXL_DEMO_PALETTE: Record<number, VoxelMesherPaletteEntry> = {
  [BLOCK.GRASS]: {
    color: 0x62aa4a,
    topColor: 0x6fbe52,
    bottomColor: 0x7e5a3b,
    shaderMatId: VOXEL_MAT_GRASS,
  },
  [BLOCK.DIRT]: {
    color: 0x8b6243,
    shaderMatId: VOXEL_MAT_DIRT,
  },
  [BLOCK.STONE]: {
    color: 0x86909c,
    topColor: 0x959faa,
    shaderMatId: VOXEL_MAT_STONE,
  },
  [BLOCK.WOOD]: {
    color: 0xa17044,
    topColor: 0xb18052,
    shaderMatId: VOXEL_MAT_WOOD,
  },
  [BLOCK.METAL]: {
    color: 0xb8c6d6,
    topColor: 0xcbd7e4,
    shaderMatId: VOXEL_MAT_METAL,
  },
  [BLOCK.GLASS]: {
    color: 0x7fd8ff,
    shaderMatId: VOXEL_MAT_GLASS,
    transparent: true,
    emissiveBoost: 1.15,
  },
  [BLOCK.WATER]: {
    color: 0x2f88c8,
    topColor: 0x3b9ce0,
    shaderMatId: VOXEL_MAT_GLASS,
    transparent: true,
    emissiveBoost: 1.05,
  },
  [BLOCK.SAND]: {
    color: 0xd9c28a,
    topColor: 0xe3ce99,
    shaderMatId: VOXEL_MAT_DEFAULT,
  },
  [BLOCK.BARRIER]: {
    color: 0xd946ef,
    topColor: 0xf0abfc,
    shaderMatId: VOXEL_MAT_GLASS,
    transparent: true,
    emissiveBoost: 1.25,
  },
};

export interface DemoChunkCoord {
  cx: number;
  cz: number;
  originX: number;
  originY: number;
  originZ: number;
  chunkId: number;
  slotIndex: number;
}

export interface WorldPresetMeta {
  id: WorldPresetId;
  label: string;
  description: string;
  defaultBlastCenter: readonly [number, number, number];
}

export const WORLD_PRESETS: readonly WorldPresetMeta[] = [
  {
    id: 'archipelago',
    label: 'Archipelago',
    description: 'Terraced coastal island with watchtower, timber pier, and lagoon.',
    defaultBlastCenter: [32, 13, 30],
  },
  {
    id: 'canyon',
    label: 'Canyon',
    description: 'Stratified sandstone gorge spanned by a suspended steel bridge.',
    defaultBlastCenter: [32, 14, 32],
  },
  {
    id: 'spire',
    label: 'Citadel Spire',
    description: 'Stepped stone observatory crowned with a metallic crystal mast.',
    defaultBlastCenter: [32, 15, 32],
  },
];

function smoothNoise2D(x: number, z: number): number {
  const s1 = Math.sin(x * 0.14 + 0.5) * Math.cos(z * 0.14 - 0.3);
  const s2 = Math.sin(x * 0.29 - z * 0.21 + 1.2) * 0.5;
  const s3 = Math.cos((x + z) * 0.08) * 0.7;
  return (s1 + s2 + s3) / 2.2;
}

export function createDemoVoxelWorld(): VoxelWorld {
  return new VoxelWorld({
    maxChunks: 64,
    maxBodies: 16,
    maxDebris: 600,
    chunkX: DEMO_CHUNK_X,
    chunkY: DEMO_CHUNK_Y,
    chunkZ: DEMO_CHUNK_Z,
  });
}

export function initDemoChunks(world: VoxelWorld): DemoChunkCoord[] {
  const coords: DemoChunkCoord[] = [];
  for (let cz = 0; cz < DEMO_GRID_CHUNKS; cz++) {
    for (let cx = 0; cx < DEMO_GRID_CHUNKS; cx++) {
      const originX = cx * DEMO_CHUNK_X;
      const originY = 0;
      const originZ = cz * DEMO_CHUNK_Z;
      const chunkId = encodeChunkId(cx, cz);
      const existing = world.getChunkSlotById(chunkId);
      if (existing >= 0) {
        world.releaseChunkSlot(existing);
      }
      const slotIndex = world.acquireChunkSlot(chunkId, originX, originY, originZ, {
        allocateDamage: true,
      });
      world.setChunkVisible(slotIndex, true);
      coords.push({ cx, cz, originX, originY, originZ, chunkId, slotIndex });
    }
  }
  return coords;
}

function setBox(
  world: VoxelWorld,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  blockId: number,
): void {
  const minX = Math.max(0, Math.min(x0, x1));
  const maxX = Math.min(DEMO_CHUNK_X * DEMO_GRID_CHUNKS - 1, Math.max(x0, x1));
  const minY = Math.max(0, Math.min(y0, y1));
  const maxY = Math.min(DEMO_CHUNK_Y - 1, Math.max(y0, y1));
  const minZ = Math.max(0, Math.min(z0, z1));
  const maxZ = Math.min(DEMO_CHUNK_Z * DEMO_GRID_CHUNKS - 1, Math.max(z0, z1));

  for (let y = minY; y <= maxY; y++) {
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        world.setVoxel(x, y, z, blockId);
      }
    }
  }
}

function buildArchipelago(world: VoxelWorld): void {
  const size = DEMO_CHUNK_X * DEMO_GRID_CHUNKS;
  const centerX = size * 0.5;
  const centerZ = size * 0.5;
  const waterLevel = 5;

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - centerX) / 24;
      const dz = (z - centerZ) / 24;
      const dist = Math.sqrt(dx * dx + dz * dz);

      // Secondary islet to the southwest
      const dx2 = (x - 16) / 11;
      const dz2 = (z - 46) / 11;
      const dist2 = Math.sqrt(dx2 * dx2 + dz2 * dz2);

      const n = smoothNoise2D(x, z);
      const mainH = Math.max(0, 1 - dist * dist) * 11 + n * 2.4;
      const isletH = Math.max(0, 1 - dist2 * dist2) * 7.5 + n * 1.4;
      const height = Math.floor(Math.max(2, Math.max(mainH, isletH) + 2.5));

      for (let y = 0; y <= Math.max(height, waterLevel); y++) {
        if (y <= height) {
          if (y === 0 || y < height - 3) {
            world.setVoxel(x, y, z, BLOCK.STONE);
          } else if (y < height) {
            world.setVoxel(x, y, z, height <= waterLevel + 1 ? BLOCK.SAND : BLOCK.DIRT);
          } else {
            world.setVoxel(x, y, z, height <= waterLevel + 1 ? BLOCK.SAND : BLOCK.GRASS);
          }
        } else if (y <= waterLevel) {
          world.setVoxel(x, y, z, BLOCK.WATER);
        }
      }
    }
  }

  // Iconic Watchtower landmark on central summit
  const tx = 30;
  const tz = 28;
  const baseY = 12;
  // Stone foundation & tower walls
  setBox(world, tx, baseY, tz, tx + 5, baseY + 8, tz + 5, BLOCK.STONE);
  setBox(world, tx + 1, baseY + 1, tz + 1, tx + 4, baseY + 7, tz + 4, BLOCK.AIR);
  // Arched doorway & windows
  setBox(world, tx + 2, baseY + 1, tz + 5, tx + 3, baseY + 3, tz + 5, BLOCK.AIR);
  setBox(world, tx + 2, baseY + 5, tz, tx + 3, baseY + 6, tz, BLOCK.GLASS);
  setBox(world, tx + 2, baseY + 5, tz + 5, tx + 3, baseY + 6, tz + 5, BLOCK.GLASS);
  setBox(world, tx, baseY + 5, tz + 2, tx, baseY + 6, tz + 3, BLOCK.GLASS);
  setBox(world, tx + 5, baseY + 5, tz + 2, tx + 5, baseY + 6, tz + 3, BLOCK.GLASS);
  // Timber lookout deck & roof struts
  setBox(world, tx - 1, baseY + 9, tz - 1, tx + 6, baseY + 9, tz + 6, BLOCK.WOOD);
  setBox(world, tx, baseY + 10, tz, tx, baseY + 12, tz, BLOCK.WOOD);
  setBox(world, tx + 5, baseY + 10, tz, tx + 5, baseY + 12, tz, BLOCK.WOOD);
  setBox(world, tx, baseY + 10, tz + 5, tx, baseY + 12, tz + 5, BLOCK.WOOD);
  setBox(world, tx + 5, baseY + 10, tz + 5, tx + 5, baseY + 12, tz + 5, BLOCK.WOOD);
  // Crystal beacon core & metal roof cap
  setBox(world, tx + 2, baseY + 10, tz + 2, tx + 3, baseY + 11, tz + 3, BLOCK.GLASS);
  setBox(world, tx, baseY + 13, tz, tx + 5, baseY + 13, tz + 5, BLOCK.METAL);
  setBox(world, tx + 1, baseY + 14, tz + 1, tx + 4, baseY + 14, tz + 4, BLOCK.METAL);
  setBox(world, tx + 2, baseY + 15, tz + 2, tx + 3, baseY + 16, tz + 3, BLOCK.METAL);

  // Timber pier extending into eastern lagoon
  for (let px = 46; px <= 57; px++) {
    setBox(world, px, 6, 31, px, 6, 33, BLOCK.WOOD);
    if (px % 4 === 0) {
      setBox(world, px, 2, 31, px, 5, 31, BLOCK.WOOD);
      setBox(world, px, 2, 33, px, 5, 33, BLOCK.WOOD);
    }
  }

  // Stylized voxel pine trees
  const treeCoords: Array<[number, number]> = [
    [22, 24],
    [24, 38],
    [40, 22],
    [41, 39],
    [16, 46],
  ];
  for (const [bx, bz] of treeCoords) {
    let groundY = 1;
    for (let y = DEMO_CHUNK_Y - 1; y >= 1; y--) {
      const m = world.getVoxel(bx, y, bz);
      if (m === BLOCK.GRASS || m === BLOCK.SAND) {
        groundY = y;
        break;
      }
    }
    if (groundY <= waterLevel) continue;
    setBox(world, bx, groundY + 1, bz, bx, groundY + 4, bz, BLOCK.WOOD);
    setBox(world, bx - 2, groundY + 4, bz - 2, bx + 2, groundY + 5, bz + 2, BLOCK.GRASS);
    setBox(world, bx - 1, groundY + 6, bz - 1, bx + 1, groundY + 7, bz + 1, BLOCK.GRASS);
    world.setVoxel(bx, groundY + 8, bz, BLOCK.GRASS);
  }
}

function buildCanyon(world: VoxelWorld): void {
  const size = DEMO_CHUNK_X * DEMO_GRID_CHUNKS;
  const waterLevel = 4;

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      // Winding river canyon cut along Z
      const riverCenter = size * 0.5 + Math.sin(z * 0.11) * 7;
      const distFromRiver = Math.abs(x - riverCenter);
      const n = smoothNoise2D(x, z);

      let height: number;
      if (distFromRiver < 6.5) {
        height = 2 + Math.floor((distFromRiver / 6.5) * 2);
      } else if (distFromRiver < 13) {
        const t = (distFromRiver - 6.5) / 6.5;
        height = Math.floor(4 + t * t * 12 + n * 1.6);
      } else {
        height = Math.floor(16 + n * 2.5);
      }

      for (let y = 0; y <= Math.max(height, waterLevel); y++) {
        if (y <= height) {
          if (y < 5) {
            world.setVoxel(x, y, z, BLOCK.STONE);
          } else if (y % 4 === 0) {
            world.setVoxel(x, y, z, BLOCK.SAND);
          } else if (y === height && height >= 14) {
            world.setVoxel(x, y, z, BLOCK.DIRT);
          } else {
            world.setVoxel(x, y, z, y < 11 ? BLOCK.STONE : BLOCK.DIRT);
          }
        } else if (y <= waterLevel) {
          world.setVoxel(x, y, z, BLOCK.WATER);
        }
      }
    }
  }

  // Suspended steel & timber bridge spanning the canyon at z = 30..34
  const bridgeY = 14;
  for (let x = 18; x <= 46; x++) {
    setBox(world, x, bridgeY, 30, x, bridgeY, 34, BLOCK.WOOD);
    world.setVoxel(x, bridgeY + 1, 30, BLOCK.METAL);
    world.setVoxel(x, bridgeY + 1, 34, BLOCK.METAL);
    // Arch ribs underneath
    const archSpan = Math.abs(x - 32) / 14;
    const archY = Math.floor(bridgeY - (1 - archSpan * archSpan) * 4);
    if (archY >= 5) {
      world.setVoxel(x, archY, 30, BLOCK.METAL);
      world.setVoxel(x, archY, 34, BLOCK.METAL);
    }
  }
  // Twin steel pylons
  for (const px of [21, 43]) {
    setBox(world, px, 6, 30, px, bridgeY + 6, 30, BLOCK.METAL);
    setBox(world, px, 6, 34, px, bridgeY + 6, 34, BLOCK.METAL);
    setBox(world, px, bridgeY + 6, 30, px, bridgeY + 6, 34, BLOCK.METAL);
    world.setVoxel(px, bridgeY + 7, 32, BLOCK.GLASS);
  }
}

function buildSpire(world: VoxelWorld): void {
  const size = DEMO_CHUNK_X * DEMO_GRID_CHUNKS;
  const cx = 32;
  const cz = 32;

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dz = z - cz;
      const dist = Math.sqrt(dx * dx + dz * dz);
      const n = smoothNoise2D(x * 1.2, z * 1.2);
      const baseH = Math.max(2, Math.floor(7 - dist * 0.14 + n * 1.4));

      for (let y = 0; y <= baseH; y++) {
        if (y === baseH && dist > 16) {
          world.setVoxel(x, y, z, BLOCK.GRASS);
        } else if (y >= baseH - 1 && dist > 16) {
          world.setVoxel(x, y, z, BLOCK.DIRT);
        } else {
          world.setVoxel(x, y, z, BLOCK.STONE);
        }
      }
    }
  }

  // Stepped circular stone terraces + water moat ring
  for (let z = 12; z <= 52; z++) {
    for (let x = 12; x <= 52; x++) {
      const dist = Math.sqrt((x - cx) * (x - cx) + (z - cz) * (z - cz));
      if (dist >= 14.5 && dist <= 18.5) {
        setBox(world, x, 4, z, x, 9, z, BLOCK.AIR);
        world.setVoxel(x, 4, z, BLOCK.STONE);
        world.setVoxel(x, 5, z, BLOCK.WATER);
      } else if (dist < 14.5) {
        const tier = dist < 6 ? 14 : dist < 10 ? 11 : 8;
        setBox(world, x, 4, z, x, tier, z, BLOCK.STONE);
        if (Math.abs(dist - 10) < 0.8 || Math.abs(dist - 6) < 0.8) {
          world.setVoxel(x, tier + 1, z, BLOCK.METAL);
        }
      }
    }
  }

  // Four stone causeways crossing the moat
  setBox(world, cx - 1, 6, 12, cx + 1, 6, 52, BLOCK.STONE);
  setBox(world, 12, 6, cz - 1, 52, 6, cz + 1, BLOCK.STONE);

  // Central crystal & steel spire
  setBox(world, cx - 3, 15, cz - 3, cx + 3, 18, cz + 3, BLOCK.STONE);
  setBox(world, cx - 2, 16, cz - 2, cx + 2, 18, cz + 2, BLOCK.GLASS);
  setBox(world, cx - 2, 19, cz - 2, cx + 2, 22, cz + 2, BLOCK.METAL);
  setBox(world, cx - 1, 20, cz - 1, cx + 1, 22, cz + 1, BLOCK.GLASS);
  setBox(world, cx - 1, 23, cz - 1, cx + 1, 26, cz + 1, BLOCK.METAL);
  setBox(world, cx, 27, cz, cx, 30, cz, BLOCK.GLASS);
}

export function populatePresetWorld(
  world: VoxelWorld,
  preset: WorldPresetId,
): DemoChunkCoord[] {
  const chunks = initDemoChunks(world);

  // Clear active debris on world rebuild
  for (let i = 0; i < world.maxDebris; i++) {
    if (world.debrisActive[i]) {
      world.releaseDebris(i);
    }
  }

  if (preset === 'archipelago') {
    buildArchipelago(world);
  } else if (preset === 'canyon') {
    buildCanyon(world);
  } else {
    buildSpire(world);
  }

  for (const c of chunks) {
    world.markChunkDirty(c.slotIndex);
  }
  return chunks;
}

export const BASEPLATE_MIN_XZ = 16;
export const BASEPLATE_MAX_XZ = 47;
export const BASEPLATE_TOP_Y = 1;

export type EmptyWorldFloorMode = boolean | 'baseplate';

export function clearWorldToEmpty(
  world: VoxelWorld,
  floorMode: EmptyWorldFloorMode = false,
): DemoChunkCoord[] {
  const chunks = initDemoChunks(world);

  for (let i = 0; i < world.maxDebris; i++) {
    if (world.debrisActive[i]) {
      world.releaseDebris(i);
    }
  }

  for (const c of chunks) {
    world.chunkVoxels[c.slotIndex].fill(BLOCK.AIR);
  }

  if (floorMode === true) {
    const size = DEMO_CHUNK_X * DEMO_GRID_CHUNKS;
    setBox(world, 0, 0, 0, size - 1, 0, size - 1, BLOCK.STONE);
    setBox(world, 0, 1, 0, size - 1, 1, size - 1, BLOCK.GRASS);
  } else if (floorMode === 'baseplate') {
    // Centered 32x32 studio baseplate at y = 0 (surface at y = 1) with metal perimeter trim & origin marker
    setBox(
      world,
      BASEPLATE_MIN_XZ,
      0,
      BASEPLATE_MIN_XZ,
      BASEPLATE_MAX_XZ,
      0,
      BASEPLATE_MAX_XZ,
      BLOCK.STONE,
    );
    // Crisp dark-metal perimeter border so the baseplate edges read clearly in 3D
    setBox(world, BASEPLATE_MIN_XZ, 0, BASEPLATE_MIN_XZ, BASEPLATE_MAX_XZ, 0, BASEPLATE_MIN_XZ, BLOCK.METAL);
    setBox(world, BASEPLATE_MIN_XZ, 0, BASEPLATE_MAX_XZ, BASEPLATE_MAX_XZ, 0, BASEPLATE_MAX_XZ, BLOCK.METAL);
    setBox(world, BASEPLATE_MIN_XZ, 0, BASEPLATE_MIN_XZ, BASEPLATE_MIN_XZ, 0, BASEPLATE_MAX_XZ, BLOCK.METAL);
    setBox(world, BASEPLATE_MAX_XZ, 0, BASEPLATE_MIN_XZ, BASEPLATE_MAX_XZ, 0, BASEPLATE_MAX_XZ, BLOCK.METAL);
    // Subtle 2x2 center build-origin marker at (31..32, 0, 31..32)
    setBox(world, 31, 0, 31, 32, 0, 32, BLOCK.METAL);
  }

  for (const c of chunks) {
    world.markChunkDirty(c.slotIndex);
  }
  return chunks;
}

export function markNeighborChunksDirty(
  world: VoxelWorld,
  wx: number,
  wy: number,
  wz: number,
): void {
  const offsets: Array<[number, number, number]> = [
    [0, 0, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  for (const [dx, dy, dz] of offsets) {
    const slot = world.getChunkSlotByWorld(wx + dx, wy + dy, wz + dz);
    if (slot >= 0) {
      world.markChunkDirty(slot);
    }
  }
}

export function placeVoxelAt(
  world: VoxelWorld,
  wx: number,
  wy: number,
  wz: number,
  blockId: number,
): boolean {
  const maxXZ = DEMO_CHUNK_X * DEMO_GRID_CHUNKS;
  if (wx < 0 || wx >= maxXZ || wy < 0 || wy >= DEMO_CHUNK_Y || wz < 0 || wz >= maxXZ) {
    return false;
  }
  if (world.getVoxel(wx, wy, wz) === blockId) return false;
  world.setVoxel(wx, wy, wz, blockId);
  markNeighborChunksDirty(world, wx, wy, wz);
  return true;
}

export function carveVoxelAt(
  world: VoxelWorld,
  wx: number,
  wy: number,
  wz: number,
): number {
  const prev = world.getVoxel(wx, wy, wz);
  if (prev === 0) return 0;
  world.setVoxel(wx, wy, wz, 0);
  markNeighborChunksDirty(world, wx, wy, wz);

  const colorHex = VOXL_DEMO_PALETTE[prev]?.color ?? 0x9aa4b2;
  const slot = world.spawnDebris(
    wx + 0.5,
    wy + 0.5,
    wz + 0.5,
    ((wx * 37) % 11 - 5) * 0.6,
    4.5,
    ((wz * 29) % 11 - 5) * 0.6,
    colorHex,
    0.42,
    5.0,
  );
  world.debrisLifetimes[slot] = 0;
  world.debrisAngularVelocities[slot * 3] = 3.0;
  world.debrisAngularVelocities[slot * 3 + 1] = -2.4;
  world.debrisAngularVelocities[slot * 3 + 2] = 1.8;
  return prev;
}

export interface BlastResult {
  carvedCount: number;
  spawnedDebris: number;
}

export function applyVoxelBlast(
  world: VoxelWorld,
  cx: number,
  cy: number,
  cz: number,
  radius = 4.2,
): BlastResult {
  const rCeil = Math.ceil(radius);
  const r2 = radius * radius;
  let carvedCount = 0;
  let spawnedDebris = 0;
  const maxSpawn = 72;

  for (let dy = -rCeil; dy <= rCeil; dy++) {
    const wy = Math.floor(cy + dy);
    if (wy <= 0 || wy >= DEMO_CHUNK_Y) continue;
    for (let dz = -rCeil; dz <= rCeil; dz++) {
      const wz = Math.floor(cz + dz);
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const wx = Math.floor(cx + dx);
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2) continue;

        const mat = world.getVoxel(wx, wy, wz);
        if (mat === 0 || mat === BLOCK.WATER) continue;

        world.setVoxel(wx, wy, wz, 0);
        markNeighborChunksDirty(world, wx, wy, wz);
        carvedCount++;

        if (spawnedDebris < maxSpawn && (carvedCount % 2 === 1 || d2 < r2 * 0.4)) {
          const dist = Math.max(0.5, Math.sqrt(d2));
          const impulse = (1 - dist / (radius + 1)) * 12 + 4;
          const colorHex = VOXL_DEMO_PALETTE[mat]?.color ?? 0x9aa4b2;
          const slot = world.spawnDebris(
            wx + 0.5,
            yOrCenter(wy),
            wz + 0.5,
            (dx / dist) * impulse + Math.sin(wx * 1.7 + wz) * 1.5,
            Math.max(2.5, (dy / dist) * impulse + 6.5),
            (dz / dist) * impulse + Math.cos(wz * 1.3 - wx) * 1.5,
            colorHex,
            0.46,
            6.5,
          );
          world.debrisLifetimes[slot] = 0;
          world.debrisAngularVelocities[slot * 3] = Math.sin(wx + wy) * 6;
          world.debrisAngularVelocities[slot * 3 + 1] = Math.cos(wy + wz) * 6;
          world.debrisAngularVelocities[slot * 3 + 2] = Math.sin(wx - wz) * 6;
          spawnedDebris++;
        }
      }
    }
  }

  world.queueExplosion(cx, cy, cz, radius, 18, 1, rCeil);

  return { carvedCount, spawnedDebris };
}

function yOrCenter(wy: number): number {
  return wy + 0.5;
}

export function stepDemoDebrisPhysics(world: VoxelWorld, dt: number): number {
  const safeDt = Math.min(0.05, Math.max(0, dt));
  if (safeDt <= 0) return world.activeDebrisCount;

  const gravity = -22.0;
  const max = world.maxDebris;
  const active = world.debrisActive;
  const resting = world.debrisResting;
  const pos = world.debrisPositions;
  const vel = world.debrisVelocities;
  const quat = world.debrisQuaternions;
  const angVel = world.debrisAngularVelocities;
  const life = world.debrisLifetimes;
  const maxLife = world.debrisMaxLifetimes;

  for (let i = 0; i < max; i++) {
    if (active[i] === 0) continue;

    life[i] += safeDt;
    if (life[i] >= maxLife[i]) {
      world.releaseDebris(i);
      continue;
    }

    if (resting[i] === 1) continue;

    const o3 = i * 3;
    const o4 = i * 4;

    vel[o3 + 1] += gravity * safeDt;
    const nx = pos[o3] + vel[o3] * safeDt;
    const ny = pos[o3 + 1] + vel[o3 + 1] * safeDt;
    const nz = pos[o3 + 2] + vel[o3 + 2] * safeDt;

    const hitVoxel = world.getVoxel(Math.floor(nx), Math.floor(ny - 0.22), Math.floor(nz));
    if (ny <= 0.25 || (hitVoxel !== 0 && hitVoxel !== BLOCK.WATER)) {
      pos[o3] = nx;
      pos[o3 + 1] = Math.max(pos[o3 + 1], Math.floor(ny) + 0.24);
      pos[o3 + 2] = nz;
      vel[o3] *= 0.62;
      vel[o3 + 1] = Math.abs(vel[o3 + 1]) > 2.2 ? -vel[o3 + 1] * 0.34 : 0;
      vel[o3 + 2] *= 0.62;
      angVel[o3] *= 0.55;
      angVel[o3 + 1] *= 0.55;
      angVel[o3 + 2] *= 0.55;

      const speedSq =
        vel[o3] * vel[o3] + vel[o3 + 1] * vel[o3 + 1] + vel[o3 + 2] * vel[o3 + 2];
      if (speedSq < 0.08) {
        resting[i] = 1;
      }
    } else {
      pos[o3] = nx;
      pos[o3 + 1] = ny;
      pos[o3 + 2] = nz;
    }

    // Integrate spin quaternion
    const wx = angVel[o3] * 0.5 * safeDt;
    const wy = angVel[o3 + 1] * 0.5 * safeDt;
    const wz = angVel[o3 + 2] * 0.5 * safeDt;
    const qx = quat[o4];
    const qy = quat[o4 + 1];
    const qz = quat[o4 + 2];
    const qw = quat[o4 + 3];

    const nqx = qx + (qw * wx + qy * wz - qz * wy);
    const nqy = qy + (qw * wy + qz * wx - qx * wz);
    const nqz = qz + (qw * wz + qx * wy - qy * wx);
    const nqw = qw + (-qx * wx - qy * wy - qz * wz);
    const invLen = 1 / Math.max(1e-6, Math.hypot(nqx, nqy, nqz, nqw));
    quat[o4] = nqx * invLen;
    quat[o4 + 1] = nqy * invLen;
    quat[o4 + 2] = nqz * invLen;
    quat[o4 + 3] = nqw * invLen;
  }

  return world.activeDebrisCount;
}

export function countSolidVoxels(world: VoxelWorld): number {
  let total = 0;
  for (let slot = 0; slot < world.maxChunks; slot++) {
    if (world.chunkIds[slot] === -1) continue;
    const vox = world.chunkVoxels[slot];
    for (let i = 0; i < vox.length; i++) {
      if (vox[i] !== 0) total++;
    }
  }
  return total;
}
