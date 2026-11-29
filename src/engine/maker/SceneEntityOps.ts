import { VoxelWorld } from '../world/VoxelWorld';
import { BehaviorInstance } from './Behaviors';
import { ScratchBlockStack } from './ScratchBlocks';
import { VoxlGameEntity, VoxlGameProject } from './SceneRuntime';

export type Vec3Tuple = [number, number, number];

/**
 * Ray-sphere intersection against active scene entities for direct 3D picking
 * in both Orbit/Select and Move Entity tools.
 */
export function raycastSceneEntities(
  entities: readonly VoxlGameEntity[],
  origin: readonly [number, number, number],
  direction: readonly [number, number, number],
): VoxlGameEntity | null {
  let closest: VoxlGameEntity | null = null;
  let closestDist = Infinity;

  const ox = origin[0];
  const oy = origin[1];
  const oz = origin[2];
  const dx = direction[0];
  const dy = direction[1];
  const dz = direction[2];

  for (let i = 0; i < entities.length; i++) {
    const ent = entities[i];
    if (!ent.active) continue;

    const cx = ent.position[0];
    const cy = ent.position[1] + 1.15;
    const cz = ent.position[2];

    const tx = cx - ox;
    const ty = cy - oy;
    const tz = cz - oz;

    const proj = tx * dx + ty * dy + tz * dz;
    if (proj <= 0) continue;

    const lenSq = tx * tx + ty * ty + tz * tz;
    const perpSq = lenSq - proj * proj;
    const hitRadius = Math.max(1.5, ent.collisionRadius * 1.15);

    if (perpSq <= hitRadius * hitRadius && proj < closestDist) {
      closestDist = proj;
      closest = ent;
    }
  }

  return closest;
}

/**
 * Finds the top solid (non-air, non-water) voxel surface Y at world column (wx, wz).
 * Returns `y + 1` so an entity stands flush on top of the voxel, or `fallbackY` if the column is empty.
 */
export function findTerrainSurfaceY(
  world: VoxelWorld,
  wx: number,
  wz: number,
  fallbackY = 0,
  maxSearchY = 31,
): number {
  const ix = Math.floor(wx);
  const iz = Math.floor(wz);
  for (let y = Math.min(31, Math.floor(maxSearchY)); y >= 0; y--) {
    const v = world.getVoxel(ix, y, iz);
    if (v > 0 && v !== 7) {
      return y + 1;
    }
  }
  return fallbackY;
}

export interface MoveEntityTerrainOptions {
  fallbackY?: number;
  snapToHalfGrid?: boolean;
  explicitY?: number;
}

/**
 * Smoothly repositions an entity across terrain voxels or the studio baseplate,
 * keeping `position` and `spawnPosition` synchronized and resetting residual velocity.
 */
export function moveEntityOnTerrain(
  entity: VoxlGameEntity,
  wx: number,
  wz: number,
  world: VoxelWorld,
  options: MoveEntityTerrainOptions = {},
): Vec3Tuple {
  const { fallbackY = 0, snapToHalfGrid = false, explicitY } = options;
  const nx = snapToHalfGrid ? Math.round(wx * 2) / 2 : Number(wx.toFixed(2));
  const nz = snapToHalfGrid ? Math.round(wz * 2) / 2 : Number(wz.toFixed(2));
  const ny =
    explicitY !== undefined
      ? Number(explicitY.toFixed(2))
      : findTerrainSurfaceY(world, nx, nz, fallbackY);

  entity.position[0] = nx;
  entity.position[1] = ny;
  entity.position[2] = nz;
  entity.spawnPosition[0] = nx;
  entity.spawnPosition[1] = ny;
  entity.spawnPosition[2] = nz;
  entity.velocity[0] = 0;
  entity.velocity[1] = 0;
  entity.velocity[2] = 0;
  entity.grounded = true;

  return [nx, ny, nz];
}

/**
 * Directly sets an entity's world position (unlimited X/Y/Z) and optional Y rotation (radians).
 */
export function setEntityTransform(
  entity: VoxlGameEntity,
  x: number,
  y: number,
  z: number,
  rotationY?: number,
): void {
  const safeX = Number.isFinite(x) ? x : entity.position[0];
  const safeY = Number.isFinite(y) ? y : entity.position[1];
  const safeZ = Number.isFinite(z) ? z : entity.position[2];

  entity.position[0] = safeX;
  entity.position[1] = safeY;
  entity.position[2] = safeZ;
  entity.spawnPosition[0] = safeX;
  entity.spawnPosition[1] = safeY;
  entity.spawnPosition[2] = safeZ;
  entity.velocity[0] = 0;
  entity.velocity[1] = 0;
  entity.velocity[2] = 0;

  if (rotationY !== undefined && Number.isFinite(rotationY)) {
    entity.rotationY = normalizeRadians(rotationY);
  }
}

/**
 * Drops or raises the entity straight onto the nearest solid terrain surface underneath (or `fallbackY`).
 */
export function snapEntityToGround(
  entity: VoxlGameEntity,
  world: VoxelWorld,
  fallbackY = 0,
): number {
  const surfaceY = findTerrainSurfaceY(world, entity.position[0], entity.position[2], fallbackY);
  entity.position[1] = surfaceY;
  entity.spawnPosition[1] = surfaceY;
  entity.velocity[1] = 0;
  entity.grounded = true;
  return surfaceY;
}

export function normalizeRadians(rad: number): number {
  let r = rad % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Rotates an entity around the vertical Y axis by `deltaRadians` (e.g., Math.PI / 2 for 90 deg).
 */
export function rotateEntityYaw(entity: VoxlGameEntity, deltaRadians: number): number {
  entity.rotationY = normalizeRadians(entity.rotationY + deltaRadians);
  return entity.rotationY;
}

function cloneBehaviors(behaviors: readonly BehaviorInstance[]): BehaviorInstance[] {
  return behaviors.map((b, idx) => ({
    id: `${b.type}_copy_${Date.now().toString(36)}_${idx}_${Math.floor(Math.random() * 999)}`,
    type: b.type,
    enabled: b.enabled,
    params: { ...b.params },
    ...(b.clipId !== undefined ? { clipId: b.clipId } : {}),
  }));
}

function cloneBlockStacks(stacks: readonly ScratchBlockStack[]): ScratchBlockStack[] {
  return stacks.map((s, idx) => ({
    id: `${s.id}_copy_${idx}_${Math.floor(Math.random() * 999)}`,
    title: s.title,
    enabled: s.enabled,
    event: { ...s.event },
    condition: { ...s.condition },
    actions: s.actions.map((a, aIdx) => ({
      ...a,
      id: `${a.id}_c_${aIdx}_${Math.floor(Math.random() * 999)}`,
    })),
    executionCount: 0,
    lastTriggeredAt: 0,
  }));
}

function generateCopyName(baseName: string, existingNames: ReadonlySet<string>): string {
  const stripped = baseName.replace(/\s+\d+$/, '').trim() || 'Entity';
  let n = 2;
  while (existingNames.has(`${stripped} ${n}`)) {
    n++;
  }
  return `${stripped} ${n}`;
}

/**
 * Duplicates a scene entity with a slight spatial offset, copying its behaviors and block stacks.
 * Returns the newly appended entity or null if source wasn't found.
 */
export function duplicateSceneEntity(
  project: VoxlGameProject,
  entityId: string,
  world: VoxelWorld,
): VoxlGameEntity | null {
  const source = project.entities.find((e) => e.id === entityId);
  if (!source) return null;

  const existingNames = new Set(project.entities.map((e) => e.name));
  const copyName = generateCopyName(source.name, existingNames);

  const nx = Number((source.position[0] + 2.5).toFixed(2));
  const nz = Number((source.position[2] + 1.5).toFixed(2));
  const ny = findTerrainSurfaceY(world, nx, nz, source.position[1]);

  const clone: VoxlGameEntity = {
    id: `ent_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`,
    name: copyName,
    tag: source.tag === 'player' ? 'prop' : source.tag,
    modelId: source.modelId,
    position: [nx, ny, nz],
    spawnPosition: [nx, ny, nz],
    velocity: [0, 0, 0],
    rotationY: source.rotationY,
    grounded: true,
    hp: source.maxHp,
    maxHp: source.maxHp,
    active: true,
    animTime: 0,
    currentFrame: 0,
    collisionRadius: source.collisionRadius,
    behaviors: cloneBehaviors(source.behaviors),
    blockStacks: cloneBlockStacks(source.blockStacks),
    lastCollisionByEntityId: {},
  };

  project.entities.push(clone);
  return clone;
}

export interface DeleteEntityResult {
  removed: VoxlGameEntity | null;
  nextSelectedId: string;
}

/**
 * Removes an entity from the project cleanly and determines the next valid selection id.
 */
export function deleteSceneEntity(
  project: VoxlGameProject,
  entityId: string,
): DeleteEntityResult {
  const idx = project.entities.findIndex((e) => e.id === entityId);
  if (idx < 0) {
    return {
      removed: null,
      nextSelectedId: project.entities[0]?.id ?? '',
    };
  }
  const [removed] = project.entities.splice(idx, 1);
  const nextEnt = project.entities[Math.min(idx, project.entities.length - 1)] ?? null;
  return {
    removed,
    nextSelectedId: nextEnt ? nextEnt.id : '',
  };
}

export interface DeleteModelResult {
  deleted: boolean;
  removedEntityIds: string[];
  nextSelectedEntityId: string;
  nextSelectedModelId: string;
}

/**
 * Deletes a voxel model from the project library and cleans up any scene entities referencing it.
 */
export function deleteProjectModel(
  project: VoxlGameProject,
  modelId: string,
): DeleteModelResult {
  if (!project.models[modelId]) {
    const fallbackModelId = Object.keys(project.models)[0] ?? '';
    return {
      deleted: false,
      removedEntityIds: [],
      nextSelectedEntityId: project.entities[0]?.id ?? '',
      nextSelectedModelId: fallbackModelId,
    };
  }

  delete project.models[modelId];

  const removedEntityIds: string[] = [];
  const remainingEntities: VoxlGameEntity[] = [];
  for (let i = 0; i < project.entities.length; i++) {
    const ent = project.entities[i];
    if (ent.modelId === modelId) {
      removedEntityIds.push(ent.id);
    } else {
      remainingEntities.push(ent);
    }
  }
  project.entities = remainingEntities;

  const nextSelectedEntityId = project.entities[0]?.id ?? '';
  const nextSelectedModelId =
    (nextSelectedEntityId && project.entities[0]?.modelId) ||
    Object.keys(project.models)[0] ||
    '';

  return {
    deleted: true,
    removedEntityIds,
    nextSelectedEntityId,
    nextSelectedModelId,
  };
}
