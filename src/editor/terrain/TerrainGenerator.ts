/**
 * TerrainGenerator.ts — Pure-Math Seeded 2D/3D Simplex Noise, 255-Entry 1-Byte Material Registry,
 * Direct SoA Uint8Array Chunk Generation & Time-Sliced (4ms Budget) Chunk Streamer
 *
 * 100% Zero External Dependencies — Pure TypeScript math writing directly into `VoxelWorld`.
 */

import {
  VOXEL_MAT_DEFAULT,
  VOXEL_MAT_DIRT,
  VOXEL_MAT_GLASS,
  VOXEL_MAT_GRASS,
  VOXEL_MAT_METAL,
  VOXEL_MAT_STONE,
  VOXEL_MAT_WOOD,
  VoxelMesherPaletteEntry,
  VoxelWorld,
} from '../../engine';
import { TerrainHistory } from './TerrainHistory';

export type TerrainMaterialCategoryId =
  | 'grass'
  | 'dirt'
  | 'rock'
  | 'sand'
  | 'asphalt'
  | 'concrete'
  | 'water'
  | 'lava_neon';

export interface TerrainMaterialCategoryMeta {
  id: TerrainMaterialCategoryId;
  label: string;
  shortLabel: string;
  accentHex: string;
}

export const TERRAIN_MATERIAL_CATEGORIES: readonly TerrainMaterialCategoryMeta[] = [
  { id: 'grass', label: 'Grass & Flora', shortLabel: 'Grass', accentHex: '#59a645' },
  { id: 'dirt', label: 'Dirt & Loam', shortLabel: 'Dirt', accentHex: '#8b6243' },
  { id: 'rock', label: 'Cliff Rock', shortLabel: 'Rock', accentHex: '#7e8894' },
  { id: 'sand', label: 'Wet Sand', shortLabel: 'Sand', accentHex: '#d6be86' },
  { id: 'asphalt', label: 'Asphalt & Road', shortLabel: 'Asphalt', accentHex: '#4b5563' },
  { id: 'concrete', label: 'Destructible Concrete', shortLabel: 'Concrete', accentHex: '#9ca3af' },
  { id: 'water', label: 'Water & Fluids', shortLabel: 'Water', accentHex: '#2f88c8' },
  { id: 'lava_neon', label: 'Glowing Lava / Neon', shortLabel: 'Lava/Neon', accentHex: '#f97316' },
] as const;

export interface TerrainVoxelMaterial {
  /** 1-byte voxel material ID (1..255; 0 is AIR) */
  id: number;
  name: string;
  category: TerrainMaterialCategoryId;
  hex: string;
  color: number;
  topColor: number;
  shaderMatId: number;
  destructible: boolean;
  /** Surface friction coefficient (0.05 slippery ice/wet -> 0.95 rough asphalt) */
  friction: number;
  /** Physical density in g/cm^3 (0.6 timber -> 7.8 steel/bedrock) */
  density: number;
  transparent: boolean;
  emissiveBoost: number;
}

function rgbToHexNumber(r: number, g: number, b: number): number {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return (cr << 16) | (cg << 8) | cb;
}

function hexNumberToCss(c: number): string {
  return `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;
}

function brightenHex(c: number, delta: number): number {
  const r = ((c >> 16) & 0xff) + delta;
  const g = ((c >> 8) & 0xff) + delta;
  const b = (c & 0xff) + delta;
  return rgbToHexNumber(r, g, b);
}

/**
 * Builds the complete 255-entry 1-byte voxel material catalog (`IDs 1..255`).
 * IDs 1..8 preserve exact compatibility with `BLOCK.GRASS..BLOCK.SAND`, while IDs 9..255
 * populate all 8 physical material families with graduated color, friction, density, and destructibility.
 */
function build255MaterialCatalog(): TerrainVoxelMaterial[] {
  const list: TerrainVoxelMaterial[] = [];

  // Core IDs 1..8 (compatible with existing BLOCK constants)
  const core8: TerrainVoxelMaterial[] = [
    {
      id: 1,
      name: 'Emerald Meadow Grass',
      category: 'grass',
      hex: '#62aa4a',
      color: 0x62aa4a,
      topColor: 0x6fbe52,
      shaderMatId: VOXEL_MAT_GRASS,
      destructible: true,
      friction: 0.78,
      density: 1.35,
      transparent: false,
      emissiveBoost: 1.0,
    },
    {
      id: 2,
      name: 'Topsoil Loam Dirt',
      category: 'dirt',
      hex: '#8b6243',
      color: 0x8b6243,
      topColor: 0x966b4b,
      shaderMatId: VOXEL_MAT_DIRT,
      destructible: true,
      friction: 0.74,
      density: 1.55,
      transparent: false,
      emissiveBoost: 1.0,
    },
    {
      id: 3,
      name: 'Granite Cliff Rock',
      category: 'rock',
      hex: '#86909c',
      color: 0x86909c,
      topColor: 0x959faa,
      shaderMatId: VOXEL_MAT_STONE,
      destructible: true,
      friction: 0.82,
      density: 2.65,
      transparent: false,
      emissiveBoost: 1.0,
    },
    {
      id: 4,
      name: 'Structural Timber Beam',
      category: 'concrete',
      hex: '#a17044',
      color: 0xa17044,
      topColor: 0xb18052,
      shaderMatId: VOXEL_MAT_WOOD,
      destructible: true,
      friction: 0.68,
      density: 0.75,
      transparent: false,
      emissiveBoost: 1.0,
    },
    {
      id: 5,
      name: 'Reinforced Armor Steel',
      category: 'concrete',
      hex: '#b8c6d6',
      color: 0xb8c6d6,
      topColor: 0xcbd7e4,
      shaderMatId: VOXEL_MAT_METAL,
      destructible: false,
      friction: 0.62,
      density: 7.8,
      transparent: false,
      emissiveBoost: 1.0,
    },
    {
      id: 6,
      name: 'Aether Neon Crystal',
      category: 'lava_neon',
      hex: '#7fd8ff',
      color: 0x7fd8ff,
      topColor: 0xa5e6ff,
      shaderMatId: VOXEL_MAT_GLASS,
      destructible: true,
      friction: 0.45,
      density: 2.2,
      transparent: true,
      emissiveBoost: 1.25,
    },
    {
      id: 7,
      name: 'Coastal Lagoon Water',
      category: 'water',
      hex: '#2f88c8',
      color: 0x2f88c8,
      topColor: 0x3b9ce0,
      shaderMatId: VOXEL_MAT_GLASS,
      destructible: false,
      friction: 0.12,
      density: 1.0,
      transparent: true,
      emissiveBoost: 1.05,
    },
    {
      id: 8,
      name: 'Tidal Wet Sand',
      category: 'sand',
      hex: '#d9c28a',
      color: 0xd9c28a,
      topColor: 0xe3ce99,
      shaderMatId: VOXEL_MAT_DEFAULT,
      destructible: true,
      friction: 0.66,
      density: 1.85,
      transparent: false,
      emissiveBoost: 1.0,
    },
  ];

  list.push(...core8);

  // Family procedural definitions for IDs 9..255 (247 materials across the 8 categories)
  const familySpecs: Array<{
    cat: TerrainMaterialCategoryId;
    prefixes: string[];
    baseRgb: [number, number, number];
    endRgb: [number, number, number];
    shaderMatId: number;
    destructible: boolean;
    baseFriction: number;
    baseDensity: number;
    transparent: boolean;
    emissiveBoost: number;
  }> = [
    {
      cat: 'grass',
      prefixes: ['Alpine Turf', 'Steppe Moss', 'Jungle Canopy', 'Clover Sod', 'Highland Fern', 'Bog Lichen', 'Orchard Grass', 'Tundra Tuft'],
      baseRgb: [58, 138, 48],
      endRgb: [132, 188, 72],
      shaderMatId: VOXEL_MAT_GRASS,
      destructible: true,
      baseFriction: 0.76,
      baseDensity: 1.3,
      transparent: false,
      emissiveBoost: 1.0,
    },
    {
      cat: 'dirt',
      prefixes: ['Subsoil Clay', 'River Silt', 'Peat Humus', 'Red Laterite', 'Ochre Loam', 'Permafrost', 'Canyon Mud', 'Forest Mulch'],
      baseRgb: [104, 72, 48],
      endRgb: [168, 114, 76],
      shaderMatId: VOXEL_MAT_DIRT,
      destructible: true,
      baseFriction: 0.72,
      baseDensity: 1.6,
      transparent: false,
      emissiveBoost: 1.0,
    },
    {
      cat: 'rock',
      prefixes: ['Basalt Column', 'Slate Shale', 'Limestone Crag', 'Obsidian Shelf', 'Dolomite Ridge', 'Quartzite Seam', 'Gabbro Bedrock', 'Schist Outcrop'],
      baseRgb: [74, 82, 94],
      endRgb: [164, 172, 184],
      shaderMatId: VOXEL_MAT_STONE,
      destructible: true,
      baseFriction: 0.84,
      baseDensity: 2.75,
      transparent: false,
      emissiveBoost: 1.0,
    },
    {
      cat: 'sand',
      prefixes: ['Golden Dune', 'Wet Estuary Sand', 'Coral Shoal', 'Alkali Salt Flat', 'Amber Sandstone', 'Silica Beach', 'Arid Caliche', 'Ripple Silt'],
      baseRgb: [188, 158, 102],
      endRgb: [238, 214, 158],
      shaderMatId: VOXEL_MAT_DEFAULT,
      destructible: true,
      baseFriction: 0.64,
      baseDensity: 1.8,
      transparent: false,
      emissiveBoost: 1.0,
    },
    {
      cat: 'asphalt',
      prefixes: ['Highway Asphalt', 'Tarmac Grade', 'Bitumen Seal', 'Runway Macadam', 'Cobble Paver', 'Track Ballast', 'Hazard Yellow Line', 'Curb Basalt'],
      baseRgb: [42, 47, 56],
      endRgb: [98, 106, 118],
      shaderMatId: VOXEL_MAT_STONE,
      destructible: true,
      baseFriction: 0.94,
      baseDensity: 2.35,
      transparent: false,
      emissiveBoost: 1.0,
    },
    {
      cat: 'concrete',
      prefixes: ['Bunker Concrete', 'Brittle Plaster', 'Cinderblock Wall', 'Precast Slab', 'Rebar Pillar', 'Mortar Brick', 'Stucco Facade', 'Blast Wall'],
      baseRgb: [122, 128, 138],
      endRgb: [204, 210, 218],
      shaderMatId: VOXEL_MAT_STONE,
      destructible: true,
      baseFriction: 0.86,
      baseDensity: 2.4,
      transparent: false,
      emissiveBoost: 1.0,
    },
    {
      cat: 'water',
      prefixes: ['Abyssal Ocean', 'Tropical Reef', 'Glacial Melt', 'Estuary Brine', 'Thermal Spring', 'Cavern Pool', 'Tidal Surge', 'Misty Fjord'],
      baseRgb: [24, 96, 168],
      endRgb: [72, 178, 232],
      shaderMatId: VOXEL_MAT_GLASS,
      destructible: false,
      baseFriction: 0.1,
      baseDensity: 1.02,
      transparent: true,
      emissiveBoost: 1.08,
    },
    {
      cat: 'lava_neon',
      prefixes: ['Molten Magma', 'Solar Amber Core', 'Crimson Plasma', 'Cyber Cyan Neon', 'Volt Lime Pulse', 'Violet Aether', 'Ember Basalt', 'Hyperion Glow'],
      baseRgb: [235, 88, 22],
      endRgb: [255, 196, 46],
      shaderMatId: VOXEL_MAT_GLASS,
      destructible: true,
      baseFriction: 0.52,
      baseDensity: 2.85,
      transparent: false,
      emissiveBoost: 1.45,
    },
  ];

  let nextId = 9;
  while (nextId <= 255) {
    const famIdx = (nextId - 9) % familySpecs.length;
    const rankInFam = Math.floor((nextId - 9) / familySpecs.length);
    const fam = familySpecs[famIdx];
    const t = Math.min(1, rankInFam / 31);

    // Variate hue slightly for lava_neon & asphalt stripes
    let r = fam.baseRgb[0] + (fam.endRgb[0] - fam.baseRgb[0]) * t;
    let g = fam.baseRgb[1] + (fam.endRgb[1] - fam.baseRgb[1]) * t;
    let b = fam.baseRgb[2] + (fam.endRgb[2] - fam.baseRgb[2]) * t;

    if (fam.cat === 'lava_neon' && rankInFam % 3 === 1) {
      r = 36 + t * 40;
      g = 195 + t * 55;
      b = 245;
    } else if (fam.cat === 'asphalt' && rankInFam % 7 === 6) {
      r = 235;
      g = 178;
      b = 34;
    }

    const col = rgbToHexNumber(r, g, b);
    const topCol = brightenHex(col, 14);
    const prefix = fam.prefixes[rankInFam % fam.prefixes.length];
    const tierNum = Math.floor(rankInFam / fam.prefixes.length) + 1;
    const isBedrock = fam.cat === 'rock' && prefix.includes('Bedrock');

    list.push({
      id: nextId,
      name: `${prefix} Mk.${tierNum}`,
      category: fam.cat,
      hex: hexNumberToCss(col),
      color: col,
      topColor: topCol,
      shaderMatId: fam.shaderMatId,
      destructible: isBedrock ? false : fam.destructible,
      friction: Number((fam.baseFriction + (rankInFam % 5) * 0.015).toFixed(2)),
      density: Number((fam.baseDensity + (rankInFam % 6) * 0.12).toFixed(2)),
      transparent: fam.transparent,
      emissiveBoost: fam.emissiveBoost,
    });
    nextId++;
  }

  return list;
}

export const TERRAIN_MATERIAL_PALETTE: readonly TerrainVoxelMaterial[] =
  build255MaterialCatalog();

export const TERRAIN_MATERIAL_BY_ID: ReadonlyMap<number, TerrainVoxelMaterial> = new Map(
  TERRAIN_MATERIAL_PALETTE.map((m) => [m.id, m])
);

export function getTerrainMaterial(id: number): TerrainVoxelMaterial {
  return TERRAIN_MATERIAL_BY_ID.get(id & 0xff) || TERRAIN_MATERIAL_PALETTE[0];
}

/**
 * Registers all 255 1-byte terrain materials into the engine's `VoxelMesherPaletteEntry` lookup
 * so `buildVoxelChunkGeometry` renders every material ID `1..255` with accurate top/side colors,
 * ambient occlusion, transparency, and emissive boost.
 */
export function registerTerrainPaletteIntoMesher(
  targetPalette: Record<number, VoxelMesherPaletteEntry>
): void {
  for (let i = 0; i < TERRAIN_MATERIAL_PALETTE.length; i++) {
    const mat = TERRAIN_MATERIAL_PALETTE[i];
    if (!targetPalette[mat.id]) {
      targetPalette[mat.id] = {
        color: mat.color,
        topColor: mat.topColor,
        shaderMatId: mat.shaderMatId,
        transparent: mat.transparent,
        emissiveBoost: mat.emissiveBoost,
      };
    }
  }
}

// ============================================================================
// PURE-MATH SEEDED 2D & 3D SIMPLEX / GRADIENT NOISE (Zero External Libraries)
// ============================================================================

const GRAD3 = new Float32Array([
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
  1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
  0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1,
]);

const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;
const F3 = 1.0 / 3.0;
const G3 = 1.0 / 6.0;

export class SeededSimplexNoise {
  private readonly perm = new Uint8Array(512);
  private readonly permMod12 = new Uint8Array(512);
  private currentSeed = 1337;

  constructor(seed = 1337) {
    this.reseed(seed);
  }

  public getSeed(): number {
    return this.currentSeed;
  }

  /**
   * Populates the 512-entry permutation table deterministically from an integer seed.
   * Zero heap allocations.
   */
  public reseed(seed: number): void {
    this.currentSeed = seed | 0;
    let s = (seed ^ 0x6d2b79f5) >>> 0;
    if (s === 0) s = 0x9e3779b9;

    for (let i = 0; i < 256; i++) {
      this.perm[i] = i;
    }

    // Fisher-Yates shuffle with xorshift32
    for (let i = 255; i > 0; i--) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const j = (s >>> 0) % (i + 1);
      const tmp = this.perm[i];
      this.perm[i] = this.perm[j];
      this.perm[j] = tmp;
    }

    for (let i = 0; i < 512; i++) {
      const v = this.perm[i & 255];
      this.perm[i] = v;
      this.permMod12[i] = v % 12;
    }
  }

  /**
   * Evaluates 2D Simplex noise in `[-1.0, 1.0]` with zero allocations.
   */
  public noise2D(xin: number, yin: number): number {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const X0 = i - t;
    const Y0 = j - t;
    const x0 = xin - X0;
    const y0 = yin - Y0;

    let i1 = 0;
    let j1 = 1;
    if (x0 > y0) {
      i1 = 1;
      j1 = 0;
    }

    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1.0 + 2.0 * G2;
    const y2 = y0 - 1.0 + 2.0 * G2;

    const ii = i & 255;
    const jj = j & 255;
    const gi0 = this.permMod12[ii + this.perm[jj]] * 3;
    const gi1 = this.permMod12[ii + i1 + this.perm[jj + j1]] * 3;
    const gi2 = this.permMod12[ii + 1 + this.perm[jj + 1]] * 3;

    let n0 = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) {
      t0 *= t0;
      n0 = t0 * t0 * (GRAD3[gi0] * x0 + GRAD3[gi0 + 1] * y0);
    }

    let n1 = 0;
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) {
      t1 *= t1;
      n1 = t1 * t1 * (GRAD3[gi1] * x1 + GRAD3[gi1 + 1] * y1);
    }

    let n2 = 0;
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) {
      t2 *= t2;
      n2 = t2 * t2 * (GRAD3[gi2] * x2 + GRAD3[gi2 + 1] * y2);
    }

    return 70.0 * (n0 + n1 + n2);
  }

  /**
   * Evaluates 3D Simplex noise in `[-1.0, 1.0]` for overhangs, caves, and 3D density volumes.
   */
  public noise3D(xin: number, yin: number, zin: number): number {
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const k = Math.floor(zin + s);
    const t = (i + j + k) * G3;
    const X0 = i - t;
    const Y0 = j - t;
    const Z0 = k - t;
    const x0 = xin - X0;
    const y0 = yin - Y0;
    const z0 = zin - Z0;

    let i1 = 0, j1 = 0, k1 = 0;
    let i2 = 0, j2 = 0, k2 = 0;

    if (x0 >= y0) {
      if (y0 >= z0) {
        i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0;
      } else if (x0 >= z0) {
        i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1;
      } else {
        i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1;
      }
    } else {
      if (y0 < z0) {
        i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1;
      } else if (x0 < z0) {
        i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1;
      } else {
        i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0;
      }
    }

    const x1 = x0 - i1 + G3;
    const y1 = y0 - j1 + G3;
    const z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2.0 * G3;
    const y2 = y0 - j2 + 2.0 * G3;
    const z2 = z0 - k2 + 2.0 * G3;
    const x3 = x0 - 1.0 + 3.0 * G3;
    const y3 = y0 - 1.0 + 3.0 * G3;
    const z3 = z0 - 1.0 + 3.0 * G3;

    const ii = i & 255;
    const jj = j & 255;
    const kk = k & 255;
    const gi0 = this.permMod12[ii + this.perm[jj + this.perm[kk]]] * 3;
    const gi1 = this.permMod12[ii + i1 + this.perm[jj + j1 + this.perm[kk + k1]]] * 3;
    const gi2 = this.permMod12[ii + i2 + this.perm[jj + j2 + this.perm[kk + k2]]] * 3;
    const gi3 = this.permMod12[ii + 1 + this.perm[jj + 1 + this.perm[kk + 1]]] * 3;

    let n0 = 0;
    let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    if (t0 >= 0) {
      t0 *= t0;
      n0 = t0 * t0 * (GRAD3[gi0] * x0 + GRAD3[gi0 + 1] * y0 + GRAD3[gi0 + 2] * z0);
    }

    let n1 = 0;
    let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (t1 >= 0) {
      t1 *= t1;
      n1 = t1 * t1 * (GRAD3[gi1] * x1 + GRAD3[gi1 + 1] * y1 + GRAD3[gi1 + 2] * z1);
    }

    let n2 = 0;
    let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    if (t2 >= 0) {
      t2 *= t2;
      n2 = t2 * t2 * (GRAD3[gi2] * x2 + GRAD3[gi2 + 1] * y2 + GRAD3[gi2 + 2] * z2);
    }

    let n3 = 0;
    let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (t3 >= 0) {
      t3 *= t3;
      n3 = t3 * t3 * (GRAD3[gi3] * x3 + GRAD3[gi3 + 1] * y3 + GRAD3[gi3 + 2] * z3);
    }

    return 32.0 * (n0 + n1 + n2 + n3);
  }

  /**
   * Evaluates Fractal Brownian Motion (fBm) 2D layered noise in `[-1.0, 1.0]`.
   */
  public fbm2D(
    x: number,
    z: number,
    octaves = 4,
    persistence = 0.5,
    lacunarity = 2.0
  ): number {
    let total = 0;
    let frequency = 1.0;
    let amplitude = 1.0;
    let maxValue = 0;
    const oct = Math.max(1, Math.min(8, octaves | 0));

    for (let i = 0; i < oct; i++) {
      total += this.noise2D(x * frequency, z * frequency) * amplitude;
      maxValue += amplitude;
      amplitude *= persistence;
      frequency *= lacunarity;
    }

    return maxValue > 0 ? total / maxValue : 0;
  }
}

// ============================================================================
// BIOME PRESETS & DIRECT SoA CHUNK GENERATOR
// ============================================================================

export type TerrainBiomeId =
  | 'rolling_hills'
  | 'coastal_cliffs'
  | 'desert_canyon'
  | 'proving_ground';

export interface TerrainGeneratorConfig {
  seed: number;
  biome: TerrainBiomeId;
  /** Base noise frequency scale (e.g. 0.015 .. 0.08) */
  frequency: number;
  /** Number of fractal noise octaves (1..6) */
  octaves: number;
  /** Vertical terrain relief in voxels (2..26) */
  amplitude: number;
  /** 3D overhang & cave density intensity (0.0 .. 1.0) */
  caveIntensity: number;
  /** Water sea level Y coordinate (0..20) */
  seaLevel: number;
  /** DynamicTerrainEntity flood-fill collapse enabled */
  structuralCollapse: boolean;
  /** True = show infinite Cosmic Horizon / Endless Ocean; False = show hard World Bounds cage */
  cosmicHorizon: boolean;
}

export function createDefaultTerrainGeneratorConfig(): TerrainGeneratorConfig {
  return {
    seed: 4096,
    biome: 'coastal_cliffs',
    frequency: 0.032,
    octaves: 4,
    amplitude: 14,
    caveIntensity: 0.22,
    seaLevel: 5,
    structuralCollapse: true,
    cosmicHorizon: true,
  };
}

/**
 * Generates a single chunk slot's voxels directly into `world.chunkVoxels[slotIndex]` (`Uint8Array`),
 * optionally recording sparse byte deltas into `history`.
 */
export function generateChunkSlotVoxels(
  world: VoxelWorld,
  slotIndex: number,
  config: TerrainGeneratorConfig,
  noise: SeededSimplexNoise,
  history?: TerrainHistory
): number {
  if (slotIndex < 0 || slotIndex >= world.maxChunks || world.chunkIds[slotIndex] === -1) {
    return 0;
  }

  const voxels = world.chunkVoxels[slotIndex];
  const chunkX = world.chunkX;
  const chunkY = world.chunkY;
  const chunkZ = world.chunkZ;
  const originX = world.chunkWorldX[slotIndex];
  const originY = world.chunkWorldY[slotIndex];
  const originZ = world.chunkWorldZ[slotIndex];

  const seaLevel = Math.max(0, Math.min(chunkY - 4, Math.round(config.seaLevel)));
  const freq = Math.max(0.005, config.frequency);
  const amp = Math.max(1, config.amplitude);
  const oct = Math.max(1, Math.min(6, config.octaves));
  const caveThresh = 0.72 - config.caveIntensity * 0.42;

  let writtenSolidCount = 0;

  for (let lz = 0; lz < chunkZ; lz++) {
    const wz = originZ + lz;
    for (let lx = 0; lx < chunkX; lx++) {
      const wx = originX + lx;

      // Compute biome surface height in world Y
      let surfaceY = 8;
      const n2 = noise.fbm2D(wx * freq, wz * freq, oct, 0.52, 2.05);

      if (config.biome === 'proving_ground') {
        surfaceY = Math.max(2, seaLevel + 2);
      } else if (config.biome === 'rolling_hills') {
        surfaceY = Math.round(seaLevel + 4 + (n2 * 0.5 + 0.5) * amp);
      } else if (config.biome === 'coastal_cliffs') {
        // Island mask + steep terraced coastal cliffs
        const cx = (wx - 32) / 28;
        const cz = (wz - 32) / 28;
        const radial = Math.max(-0.4, 1.0 - (cx * cx + cz * cz) * 0.85);
        const rawH = radial * amp + n2 * (amp * 0.55);
        // Quantize slightly for dramatic cliff terraces
        const terraced = Math.round(rawH * 0.75) / 0.75;
        surfaceY = Math.round(seaLevel + terraced);
      } else if (config.biome === 'desert_canyon') {
        // Stratified mesa plateau with deep winding river gorge
        const ridge = Math.abs(n2);
        const mesa = ridge > 0.28 ? amp * 0.88 + ridge * 4 : ridge * amp * 1.1;
        surfaceY = Math.round(3 + mesa);
      }

      surfaceY = Math.max(1, Math.min(chunkY - 3, surfaceY));

      for (let ly = 0; ly < chunkY; ly++) {
        const wy = originY + ly;
        const idx = lx + chunkX * (ly + chunkY * lz);
        const prevMat = voxels[idx];
        let nextMat = 0;

        if (wy === 0) {
          // Bedrock foundation
          nextMat = 3; // Stone/Bedrock
        } else if (wy <= surfaceY) {
          // Check 3D Simplex cave/overhang carving
          let isCave = false;
          if (config.caveIntensity > 0.02 && wy > 2 && wy < surfaceY - 1) {
            const n3 = noise.noise3D(wx * freq * 1.9, wy * freq * 2.2, wz * freq * 1.9);
            if (n3 > caveThresh) {
              isCave = true;
            }
          }

          if (!isCave) {
            if (config.biome === 'proving_ground') {
              // Checkerboard asphalt & concrete proving ground with hazard border
              const onBorder = wx === 0 || wz === 0 || wx === 63 || wz === 63;
              if (wy < surfaceY) {
                nextMat = 3;
              } else if (onBorder) {
                nextMat = 45; // Hazard Yellow Line
              } else {
                nextMat = ((wx >> 2) + (wz >> 2)) % 2 === 0 ? 13 : 14; // Asphalt / Concrete
              }
            } else if (config.biome === 'desert_canyon') {
              // Stratified sandstone & red ochre layers
              if (wy < surfaceY - 4) {
                nextMat = 3; // Cliff Rock
              } else if (wy === surfaceY) {
                nextMat = wy <= seaLevel + 1 ? 8 : 12; // Wet Sand / Golden Dune
              } else {
                nextMat = wy % 3 === 0 ? 10 : 8; // Ochre Loam / Sandstone strata
              }
            } else {
              // Rolling Hills & Coastal Cliffs layering: bedrock -> stone -> dirt -> grass / wet sand
              if (wy < surfaceY - 3) {
                nextMat = 3; // Cliff Rock
              } else if (wy < surfaceY) {
                nextMat = surfaceY <= seaLevel + 1 ? 8 : 2; // Wet Sand near shore, else Dirt
              } else {
                nextMat = surfaceY <= seaLevel + 1 ? 8 : 1; // Wet Sand beach, else Grass
              }
            }
          }
        } else if (wy <= seaLevel && config.biome !== 'proving_ground') {
          nextMat = 7; // Water volume up to seaLevel
        }

        if (prevMat !== nextMat) {
          voxels[idx] = nextMat;
          if (history) {
            history.recordVoxelDelta(wx, wy, wz, prevMat, nextMat);
          }
        }
        if (nextMat !== 0) {
          writtenSolidCount++;
        }
      }
    }
  }

  world.chunkDirty[slotIndex] = 1;
  world.chunkPhysicsVersion[slotIndex]++;
  return writtenSolidCount;
}

/**
 * Generates terrain synchronously across all active chunks in `world`.
 */
export function generateTerrainImmediate(
  world: VoxelWorld,
  config: TerrainGeneratorConfig,
  history?: TerrainHistory
): number {
  const noise = new SeededSimplexNoise(config.seed);
  if (history) {
    history.beginStroke(`Generate ${config.biome}`);
  }

  let totalVoxels = 0;
  for (let slot = 0; slot < world.maxChunks; slot++) {
    if (world.chunkIds[slot] !== -1) {
      totalVoxels += generateChunkSlotVoxels(world, slot, config, noise, history);
    }
  }

  if (history) {
    history.commitStroke();
  }
  return totalVoxels;
}

/**
 * Time-sliced chunk streamer that generates terrain across chunks within a strict `4ms` per-frame budget
 * so generating huge worlds never stalls the 60 FPS main loop.
 */
export class TerrainChunkStreamer {
  private readonly noise = new SeededSimplexNoise(4096);
  private readonly pendingSlots = new Int32Array(512);
  private pendingCount = 0;
  private cursor = 0;
  private activeConfig: TerrainGeneratorConfig = createDefaultTerrainGeneratorConfig();
  private streaming = false;

  public startStreaming(world: VoxelWorld, config: TerrainGeneratorConfig): void {
    this.activeConfig = { ...config };
    this.noise.reseed(config.seed);
    this.pendingCount = 0;
    this.cursor = 0;

    for (let slot = 0; slot < world.maxChunks; slot++) {
      if (world.chunkIds[slot] !== -1 && this.pendingCount < this.pendingSlots.length) {
        this.pendingSlots[this.pendingCount++] = slot;
      }
    }
    this.streaming = this.pendingCount > 0;
  }

  public isStreaming(): boolean {
    return this.streaming;
  }

  public getProgressRatio(): number {
    if (!this.streaming || this.pendingCount === 0) return 1;
    return this.cursor / this.pendingCount;
  }

  /**
   * Processes queued chunk slots until `maxBudgetMs` (default 4.0ms) has elapsed.
   * Returns the number of chunks generated during this slice.
   */
  public step(
    world: VoxelWorld,
    maxBudgetMs = 4.0,
    history?: TerrainHistory
  ): number {
    if (!this.streaming) return 0;

    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let chunksProcessed = 0;

    while (this.cursor < this.pendingCount) {
      const slot = this.pendingSlots[this.cursor++];
      generateChunkSlotVoxels(world, slot, this.activeConfig, this.noise, history);
      chunksProcessed++;

      const elapsed =
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
      if (elapsed >= maxBudgetMs) {
        break;
      }
    }

    if (this.cursor >= this.pendingCount) {
      this.streaming = false;
    }

    return chunksProcessed;
  }
}
