import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASEPLATE_MAX_XZ,
  BASEPLATE_MIN_XZ,
  BASEPLATE_TOP_Y,
  BLOCK,
  clearWorldToEmpty,
  countSolidVoxels,
  createDemoVoxelWorld,
} from '../../demo/worldGenerator';
import {
  createDefaultGameProject,
  deleteProjectModel,
  deleteSceneEntity,
  duplicateSceneEntity,
  findTerrainSurfaceY,
  moveEntityOnTerrain,
  raycastSceneEntities,
  rotateEntityYaw,
  setEntityTransform,
  snapEntityToGround,
} from './index';

describe('Studio Baseplate & SceneEntityOps', () => {
  it('clearWorldToEmpty(world, "baseplate") builds a centered 32x32 buildable pad at y=0 with metal border', () => {
    const world = createDemoVoxelWorld();
    clearWorldToEmpty(world, 'baseplate');

    // Exact 32x32 = 1024 solid voxels on y = 0
    assert.equal(countSolidVoxels(world), 32 * 32);
    // Border is METAL
    assert.equal(world.getVoxel(BASEPLATE_MIN_XZ, 0, BASEPLATE_MIN_XZ), BLOCK.METAL);
    assert.equal(world.getVoxel(BASEPLATE_MAX_XZ, 0, BASEPLATE_MAX_XZ), BLOCK.METAL);
    // Interior is STONE
    assert.equal(world.getVoxel(20, 0, 20), BLOCK.STONE);
    // Center origin marker is METAL
    assert.equal(world.getVoxel(32, 0, 32), BLOCK.METAL);
    // Outside baseplate is AIR
    assert.equal(world.getVoxel(5, 0, 5), BLOCK.AIR);
    // Above baseplate is AIR
    assert.equal(world.getVoxel(32, 1, 32), BLOCK.AIR);
    // Surface height on baseplate is 1, outside baseplate falls back to 0
    assert.equal(findTerrainSurfaceY(world, 32, 32, 0), BASEPLATE_TOP_Y);
    assert.equal(findTerrainSurfaceY(world, 5, 5, 0), 0);
  });

  it('raycastSceneEntities picks the closest active entity along a 3D ray', () => {
    const world = createDemoVoxelWorld();
    clearWorldToEmpty(world, 'baseplate');
    const project = createDefaultGameProject(world);
    const [first, second] = project.entities;
    setEntityTransform(first, 20, 1, 20);
    setEntityTransform(second, 20, 1, 30);

    const hitNear = raycastSceneEntities(project.entities, [20, 2.1, 10], [0, 0, 1]);
    assert.equal(hitNear?.id, first.id);

    first.active = false;
    const hitThroughInactive = raycastSceneEntities(project.entities, [20, 2.1, 10], [0, 0, 1]);
    assert.equal(hitThroughInactive?.id, second.id);
  });

  it('moveEntityOnTerrain and snapEntityToGround adapt cleanly to hills and baseplate edges', () => {
    const world = createDemoVoxelWorld();
    clearWorldToEmpty(world, 'baseplate');
    // Build a 4-block hill on the baseplate at (25, 1..4, 25)
    for (let y = 1; y <= 4; y++) {
      world.setVoxel(25, y, 25, BLOCK.STONE);
    }

    const project = createDefaultGameProject(world);
    const ent = project.entities[0];

    // Drag onto the hill -> stands on y = 5
    const hillPos = moveEntityOnTerrain(ent, 25.4, 25.6, world, { fallbackY: 0 });
    assert.equal(hillPos[1], 5);
    assert.equal(ent.spawnPosition[1], 5);

    // Drag onto flat baseplate -> stands on y = 1
    const padPos = moveEntityOnTerrain(ent, 30.2, 30.8, world, { fallbackY: 0 });
    assert.equal(padPos[1], 1);

    // Drag outside baseplate onto empty grid -> rests at fallbackY = 0
    const offPadPos = moveEntityOnTerrain(ent, 4.5, 4.5, world, { fallbackY: 0 });
    assert.equal(offPadPos[1], 0);

    // Move freely up into air (unlimited) then snap back to ground over the hill
    setEntityTransform(ent, 25.2, 42.5, 25.2);
    assert.equal(ent.position[1], 42.5);
    const snappedY = snapEntityToGround(ent, world, 0);
    assert.equal(snappedY, 5);
    assert.equal(ent.position[1], 5);
    assert.equal(ent.spawnPosition[1], 5);
  });

  it('rotateEntityYaw wraps cleanly around [-PI, PI]', () => {
    const world = createDemoVoxelWorld();
    const project = createDefaultGameProject(world);
    const ent = project.entities[0];
    ent.rotationY = 0;

    rotateEntityYaw(ent, Math.PI / 2);
    assert.ok(Math.abs(ent.rotationY - Math.PI / 2) < 1e-6);

    rotateEntityYaw(ent, Math.PI);
    assert.ok(Math.abs(ent.rotationY + Math.PI / 2) < 1e-6);
  });

  it('duplicateSceneEntity clones behaviors & blockStacks with spatial offset and unique ID', () => {
    const world = createDemoVoxelWorld();
    clearWorldToEmpty(world, 'baseplate');
    const project = createDefaultGameProject(world);
    const beforeCount = project.entities.length;
    const src = project.entities[0];
    setEntityTransform(src, 30, 1, 30);

    const clone = duplicateSceneEntity(project, src.id, world);
    assert.ok(clone);
    assert.equal(project.entities.length, beforeCount + 1);
    assert.notEqual(clone.id, src.id);
    assert.notEqual(clone.name, src.name);
    assert.equal(clone.modelId, src.modelId);
    assert.equal(clone.behaviors.length, src.behaviors.length);
    assert.equal(clone.blockStacks.length, src.blockStacks.length);
    assert.ok(clone.position[0] > src.position[0]);
    assert.equal(clone.position[1], 1);
    // Mutating clone behavior params does not mutate source
    if (clone.behaviors[0] && src.behaviors[0]) {
      clone.behaviors[0].params.moveSpeed = 999;
      assert.notEqual(src.behaviors[0].params.moveSpeed, 999);
    }
  });

  it('deleteSceneEntity removes entities cleanly down to 0 and selects next valid entity', () => {
    const world = createDemoVoxelWorld();
    const project = createDefaultGameProject(world);
    const initialCount = project.entities.length;
    const firstId = project.entities[0].id;

    const r1 = deleteSceneEntity(project, firstId);
    assert.equal(r1.removed?.id, firstId);
    assert.equal(project.entities.length, initialCount - 1);
    assert.ok(r1.nextSelectedId.length > 0);

    // Delete all remaining entities cleanly
    while (project.entities.length > 0) {
      deleteSceneEntity(project, project.entities[0].id);
    }
    const emptyRes = deleteSceneEntity(project, 'nonexistent');
    assert.equal(emptyRes.removed, null);
    assert.equal(emptyRes.nextSelectedId, '');
  });

  it('deleteProjectModel removes the model and any scene entities referencing it', () => {
    const world = createDemoVoxelWorld();
    const project = createDefaultGameProject(world);
    const targetModelId = 'sky_crystal';
    const expectedRemoved = project.entities.filter((e) => e.modelId === targetModelId).length;
    assert.ok(expectedRemoved > 0);

    const res = deleteProjectModel(project, targetModelId);
    assert.equal(res.deleted, true);
    assert.equal(res.removedEntityIds.length, expectedRemoved);
    assert.equal(project.models[targetModelId], undefined);
    assert.equal(
      project.entities.filter((e) => e.modelId === targetModelId).length,
      0,
    );
    assert.ok(res.nextSelectedModelId.length > 0);
  });
});
