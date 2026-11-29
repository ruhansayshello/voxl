import { VoxelWorld } from '../world/VoxelWorld';
import { VoxlGameEntity, VoxlGameProject } from './SceneRuntime';
import { VoxelModel } from './VoxelModel';

export const VOXL_SAVES_STORAGE_KEY = 'voxl_studio_saved_games_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SerializedVoxelModel {
  id: string;
  name: string;
  width: number;
  height: number;
  depth: number;
  voxelSize: number;
  fps: number;
  framesRle: number[][];
  clips?: VoxelModel['clips'];
}

export interface SavedVoxlGameSnapshot {
  version: 1;
  id: string;
  name: string;
  savedAt: string;
  showBaseplateGrid: boolean;
  worldSizeX: number;
  worldSizeY: number;
  worldSizeZ: number;
  worldRle: number[];
  variables: VoxlGameProject['variables'];
  models: Record<string, SerializedVoxelModel>;
  entities: VoxlGameEntity[];
  /** Optional serialized Scratch SVG block graphs keyed by entity ID */
  blockGraphs?: Record<string, unknown>;
  /** Summary metadata for instant Save/Load list display */
  meta: {
    entityCount: number;
    modelCount: number;
    solidVoxelCount: number;
  };
}

export interface SavedGameSummary {
  id: string;
  name: string;
  savedAt: string;
  entityCount: number;
  modelCount: number;
  solidVoxelCount: number;
}

/**
 * Compact run-length encoding for Uint8Array voxel buffers -> flat [val, count, val, count, ...].
 */
export function encodeUint8RLE(data: Uint8Array): number[] {
  const out: number[] = [];
  if (data.length === 0) return out;
  let current = data[0];
  let count = 1;
  for (let i = 1; i < data.length; i++) {
    const v = data[i];
    if (v === current) {
      count++;
    } else {
      out.push(current, count);
      current = v;
      count = 1;
    }
  }
  out.push(current, count);
  return out;
}

export function decodeUint8RLE(rle: readonly number[], expectedLength: number): Uint8Array {
  const out = new Uint8Array(expectedLength);
  let cursor = 0;
  for (let i = 0; i + 1 < rle.length && cursor < expectedLength; i += 2) {
    const val = rle[i] & 0xff;
    const count = Math.max(0, rle[i + 1] | 0);
    const end = Math.min(expectedLength, cursor + count);
    out.fill(val, cursor, end);
    cursor = end;
  }
  return out;
}

/**
 * RLE-encodes the entire 64x32x64 world voxel volume (including Invisible Barriers).
 */
export function encodeVoxelWorldRLE(
  world: VoxelWorld,
  sizeX = 64,
  sizeY = 32,
  sizeZ = 64
): { rle: number[]; solidCount: number } {
  const total = sizeX * sizeY * sizeZ;
  const flat = new Uint8Array(total);
  let idx = 0;
  let solidCount = 0;
  for (let y = 0; y < sizeY; y++) {
    for (let z = 0; z < sizeZ; z++) {
      for (let x = 0; x < sizeX; x++) {
        const v = world.getVoxel(x, y, z);
        flat[idx++] = v;
        if (v !== 0) solidCount++;
      }
    }
  }
  return { rle: encodeUint8RLE(flat), solidCount };
}

/**
 * Restores an RLE-encoded voxel volume into VoxelWorld and marks all chunks dirty.
 */
export function decodeVoxelWorldRLE(
  world: VoxelWorld,
  rle: readonly number[],
  sizeX = 64,
  sizeY = 32,
  sizeZ = 64
): void {
  const flat = decodeUint8RLE(rle, sizeX * sizeY * sizeZ);
  let idx = 0;
  for (let y = 0; y < sizeY; y++) {
    for (let z = 0; z < sizeZ; z++) {
      for (let x = 0; x < sizeX; x++) {
        world.setVoxel(x, y, z, flat[idx++]);
      }
    }
  }
  for (let slot = 0; slot < world.maxChunks; slot++) {
    if (world.chunkIds[slot] !== -1) {
      world.markChunkDirty(slot);
    }
  }
}

export function serializeVoxelModel(model: VoxelModel): SerializedVoxelModel {
  return {
    id: model.id,
    name: model.name,
    width: model.width,
    height: model.height,
    depth: model.depth,
    voxelSize: model.voxelSize,
    fps: model.fps ?? 8,
    framesRle: model.frames.map((f) => encodeUint8RLE(f)),
    ...(model.clips ? { clips: JSON.parse(JSON.stringify(model.clips)) } : {}),
  };
}

export function deserializeVoxelModel(raw: SerializedVoxelModel): VoxelModel {
  const frameLen = raw.width * raw.height * raw.depth;
  return {
    id: raw.id,
    name: raw.name,
    width: raw.width,
    height: raw.height,
    depth: raw.depth,
    voxelSize: raw.voxelSize,
    fps: raw.fps ?? 8,
    frames: raw.framesRle.map((rle) => decodeUint8RLE(rle, frameLen)),
    ...(raw.clips ? { clips: JSON.parse(JSON.stringify(raw.clips)) } : {}),
  };
}

export function createGameSaveSnapshot(params: {
  id?: string;
  name: string;
  project: VoxlGameProject;
  world: VoxelWorld;
  showBaseplateGrid: boolean;
  blockGraphs?: Record<string, unknown>;
  sizeX?: number;
  sizeY?: number;
  sizeZ?: number;
}): SavedVoxlGameSnapshot {
  const sizeX = params.sizeX ?? 64;
  const sizeY = params.sizeY ?? 32;
  const sizeZ = params.sizeZ ?? 64;
  const { rle, solidCount } = encodeVoxelWorldRLE(params.world, sizeX, sizeY, sizeZ);

  const models: Record<string, SerializedVoxelModel> = {};
  for (const [mid, m] of Object.entries(params.project.models)) {
    models[mid] = serializeVoxelModel(m);
  }

  const entities: VoxlGameEntity[] = JSON.parse(JSON.stringify(params.project.entities));
  const cleanName = params.name.trim() || params.project.name || 'Untitled Save';

  return {
    version: 1,
    id: params.id || `save_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`,
    name: cleanName,
    savedAt: new Date().toISOString(),
    showBaseplateGrid: params.showBaseplateGrid,
    worldSizeX: sizeX,
    worldSizeY: sizeY,
    worldSizeZ: sizeZ,
    worldRle: rle,
    variables: { ...params.project.variables },
    models,
    entities,
    ...(params.blockGraphs ? { blockGraphs: JSON.parse(JSON.stringify(params.blockGraphs)) } : {}),
    meta: {
      entityCount: entities.length,
      modelCount: Object.keys(models).length,
      solidVoxelCount: solidCount,
    },
  };
}

export function restoreProjectFromSnapshot(
  snapshot: SavedVoxlGameSnapshot,
  world: VoxelWorld
): {
  project: VoxlGameProject;
  showBaseplateGrid: boolean;
  blockGraphs: Record<string, unknown>;
} {
  decodeVoxelWorldRLE(
    world,
    snapshot.worldRle,
    snapshot.worldSizeX || 64,
    snapshot.worldSizeY || 32,
    snapshot.worldSizeZ || 64
  );

  const models: Record<string, VoxelModel> = {};
  for (const [mid, rawModel] of Object.entries(snapshot.models || {})) {
    models[mid] = deserializeVoxelModel(rawModel);
  }

  const entities: VoxlGameEntity[] = JSON.parse(JSON.stringify(snapshot.entities || []));
  for (let i = 0; i < entities.length; i++) {
    entities[i].velocity = [0, 0, 0];
    entities[i].lastCollisionByEntityId = {};
  }

  return {
    project: {
      name: snapshot.name,
      models,
      entities,
      variables: {
        score: snapshot.variables?.score ?? 0,
        crystals: snapshot.variables?.crystals ?? 0,
        energy: snapshot.variables?.energy ?? 100,
      },
    },
    showBaseplateGrid: Boolean(snapshot.showBaseplateGrid),
    blockGraphs: snapshot.blockGraphs ? JSON.parse(JSON.stringify(snapshot.blockGraphs)) : {},
  };
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted storage access
  }
  return null;
}

function readAllSlots(storage: StorageLike | null): SavedVoxlGameSnapshot[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(VOXL_SAVES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is SavedVoxlGameSnapshot => Boolean(s && typeof s.id === 'string' && Array.isArray(s.worldRle)));
  } catch {
    return [];
  }
}

function writeAllSlots(storage: StorageLike | null, slots: SavedVoxlGameSnapshot[]): boolean {
  if (!storage) return false;
  try {
    storage.setItem(VOXL_SAVES_STORAGE_KEY, JSON.stringify(slots));
    return true;
  } catch {
    return false;
  }
}

export function listSavedGames(storage: StorageLike | null = getDefaultStorage()): SavedGameSummary[] {
  return readAllSlots(storage)
    .sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''))
    .map((s) => ({
      id: s.id,
      name: s.name,
      savedAt: s.savedAt,
      entityCount: s.meta?.entityCount ?? s.entities?.length ?? 0,
      modelCount: s.meta?.modelCount ?? Object.keys(s.models || {}).length,
      solidVoxelCount: s.meta?.solidVoxelCount ?? 0,
    }));
}

export function saveGameSlot(
  snapshot: SavedVoxlGameSnapshot,
  storage: StorageLike | null = getDefaultStorage()
): { ok: boolean; saveId: string; totalSaves: number } {
  const slots = readAllSlots(storage);
  const existingIdx = slots.findIndex((s) => s.id === snapshot.id);
  if (existingIdx >= 0) {
    slots[existingIdx] = snapshot;
  } else {
    slots.unshift(snapshot);
  }
  const ok = writeAllSlots(storage, slots);
  return { ok, saveId: snapshot.id, totalSaves: slots.length };
}

export function loadGameSlot(
  saveId: string,
  storage: StorageLike | null = getDefaultStorage()
): SavedVoxlGameSnapshot | null {
  const slots = readAllSlots(storage);
  return slots.find((s) => s.id === saveId) ?? null;
}

export function deleteSavedGame(
  saveId: string,
  storage: StorageLike | null = getDefaultStorage()
): { deleted: boolean; remaining: number } {
  const slots = readAllSlots(storage);
  const next = slots.filter((s) => s.id !== saveId);
  if (next.length === slots.length) {
    return { deleted: false, remaining: slots.length };
  }
  writeAllSlots(storage, next);
  return { deleted: true, remaining: next.length };
}
