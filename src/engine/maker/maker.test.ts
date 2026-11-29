import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoVoxelWorld, populatePresetWorld } from '../../demo/worldGenerator';
import {
  buildVoxelModelGeometry,
  countFilledModelVoxels,
  createDefaultGameProject,
  createPresetVoxelModels,
  duplicateModelFrame,
  getModelVoxel,
  getModelVoxelWorldCenter,
  raycastVoxelModel,
  setModelVoxel,
  setModelVoxelSymmetric,
  stepGameProjectRuntime,
  triggerSingleStackNow,
} from './index';

test('VoxelModel creates animated preset models, 3D raycasts solid faces & baseplate, mirrors X symmetry, and builds BufferGeometry', () => {
  const models = createPresetVoxelModels();
  const hero = models.hero_knight;
  assert.ok(hero, 'hero_knight preset exists');
  assert.equal(hero.frames.length, 3, 'Hero has 3 animation frames');

  const initialCount = countFilledModelVoxels(hero, 0);
  assert.ok(initialCount > 20, 'Hero frame 0 has filled voxels');

  setModelVoxel(hero, 0, 0, 8, 0, 8);
  assert.equal(countFilledModelVoxels(hero, 0), initialCount + 1, 'Setting empty voxel increments count');

  // Test X-Symmetry 3D voxel sculpting on (0, 8, 2) -> mirrors to (7, 8, 2)
  setModelVoxelSymmetric(hero, 0, 0, 8, 2, 10, true);
  assert.equal(getModelVoxel(hero, 0, 0, 8, 2), 10, 'Primary voxel set');
  assert.equal(getModelVoxel(hero, 0, 7, 8, 2), 10, 'Mirrored X-symmetry voxel set at width-1-x');

  // Test 3D Raycast against the just-placed voxel at (0, 8, 2) from above (+Y downward ray)
  const origin: [number, number, number] = [32, 14, 40];
  const cellCenter = getModelVoxelWorldCenter(hero, origin, 0, 8, 2);
  const hit = raycastVoxelModel(
    hero,
    0,
    origin,
    [cellCenter[0], cellCenter[1] + 5.0, cellCenter[2]],
    [0, -1, 0]
  );
  assert.ok(hit, '3D model raycast hits solid voxel from above');
  assert.deepEqual(hit.voxel, [0, 8, 2], 'Raycast hit exact 3D voxel (0, 8, 2)');
  assert.deepEqual(hit.normal, [0, 1, 0], 'Top face normal is +Y');
  assert.deepEqual(hit.adjacent, [0, 9, 2], 'Adjacent extrude coordinate is (0, 9, 2)');

  const newFrameIdx = duplicateModelFrame(hero, 0);
  assert.equal(newFrameIdx, 3, 'Duplicating frame appends frame index 3');

  const geom = buildVoxelModelGeometry(hero, 0);
  const posAttr = geom.getAttribute('position');
  assert.ok(posAttr && posAttr.count > 0, 'Generated BufferGeometry has vertices');
});

test('SceneRuntime steps GDevelop-style platformer behaviors and executes Scratch block stacks on collision and key press', () => {
  const world = createDemoVoxelWorld();
  populatePresetWorld(world, 'archipelago');

  const project = createDefaultGameProject(world);
  const hero = project.entities.find((e) => e.tag === 'player')!;
  const crystal = project.entities.find((e) => e.tag === 'collectible')!;
  assert.ok(hero && crystal, 'Default game project contains player and collectible entities');

  // Place hero right next to crystal to test collision trigger
  hero.position[0] = crystal.position[0];
  hero.position[1] = crystal.position[1];
  hero.position[2] = crystal.position[2];

  const effects = stepGameProjectRuntime(
    project,
    world,
    0.05,
    1.0,
    1000,
    true,
    {
      moveX: 0,
      moveZ: 0,
      jumpPressed: false,
      actionPressed: false,
      keysDown: new Set(),
    },
    []
  );

  assert.equal(project.variables.score, 100, 'Collision with collectible increments score by 100 via Scratch stack');
  assert.equal(project.variables.crystals, 1, 'Collision increments crystals variable by 1');
  assert.ok(effects.debrisBursts.length > 0, 'Collision triggers voxel shatter debris burst');

  // Test pressing E key to fire the Nova Blast Scratch stack
  const keyEffects = stepGameProjectRuntime(
    project,
    world,
    0.05,
    1.1,
    2000,
    true,
    {
      moveX: 0,
      moveZ: 0,
      jumpPressed: false,
      actionPressed: true,
      keysDown: new Set(['e']),
    },
    ['E']
  );

  assert.equal(project.variables.score, 150, 'Key E Scratch stack adds +50 score');
  assert.ok(keyEffects.voxelBlasts.length === 1, 'Key E Scratch stack queues a VoxelWorld explosion crater');

  // Test manual stack trigger from the Scratch Block Editor
  const manualFx = triggerSingleStackNow(project, hero, hero.blockStacks[0].id, 3000);
  assert.ok(manualFx.triggeredStackIds.includes(hero.blockStacks[0].id));
});
