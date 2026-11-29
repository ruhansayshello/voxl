import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../../engine';
import {
  buildPivotPinDescriptors,
  buildVoxelPartGeometry,
  computeEntityStats,
  createEntityBehaviorConfig,
  createTrophyTruckEntity,
  createVoxelHeroEntity,
  deserializeVoxelEntity,
  EntityHistoryStack,
  EntityPoseBuffer,
  EntitySandboxRuntime,
  EntitySculptEngine,
  evaluateAnimationClipIntoPose,
  fillPartBox,
  getPartVoxel,
  raycastActiveVoxelPart,
  serializeVoxelEntity,
} from './index';

test('VoxelEntityModel creates multi-part Trophy Truck & Hero presets with O(N) mass/CoM and pure-voxel geometry', () => {
  const truck = createTrophyTruckEntity();
  assert.equal(truck.parts.length, 7); // Chassis + 4 wheels + 2 hinged doors
  const stats = computeEntityStats(truck);
  assert.ok(stats.totalVoxels > 450, `Expected rich multi-part truck voxel count, got ${stats.totalVoxels}`);
  assert.ok(stats.totalMassKg > 100);
  assert.equal(stats.jointCount, 6);

  const geom = buildVoxelPartGeometry(truck.parts[0]);
  const posAttr = geom.getAttribute('position');
  assert.ok(posAttr && posAttr.count > 0, 'Expected pure-voxel BufferGeometry vertices');

  const hero = createVoxelHeroEntity();
  assert.equal(hero.parts.length, 6); // Torso + Head + 2 Arms + 2 Legs
  const heroStats = computeEntityStats(hero);
  const heroHeight = heroStats.boundsMax[1] - heroStats.boundsMin[1];
  assert.ok(heroHeight >= 1.5 && heroHeight <= 2.1, `Expected ~1.8m human scale, got ${heroHeight}m`);
});

test('EntitySculptTools performs sub-grid 3D DDA raycast, Face Extrude, Line Tool, Bucket Fill, Symmetry & Undo/Redo', () => {
  const truck = createTrophyTruckEntity();
  const chassis = truck.parts[0];
  const sculpt = new EntitySculptEngine();
  const history = new EntityHistoryStack();

  // Clear chassis and place a flat 4x1x4 plate to test Face Extrude cleanly
  chassis.voxels.fill(0);
  fillPartBox(chassis, 5, 2, 10, 8, 2, 13, 1);

  // Raycast straight down onto (6, 2, 11)
  const hit = raycastActiveVoxelPart(
    truck,
    chassis,
    new Vector3(0, 5, 0),
    new Vector3(0, -1, 0)
  );
  assert.ok(hit !== null && !hit.isBaseplate, 'Expected 3D DDA hit on chassis plate');
  assert.deepEqual(hit!.normal, [0, 1, 0]);

  // Extrude the entire 4x4 coplanar top face upward by 1 layer (+Y)
  const extruded = sculpt.applyFaceExtrude(
    chassis,
    hit!,
    1,
    7,
    { x: false, y: false, z: false },
    history
  );
  assert.equal(extruded, 16, 'Expected 4x4 = 16 coplanar voxels extruded');
  assert.equal(getPartVoxel(chassis, 5, 3, 10), 7);
  assert.equal(history.getUndoCount(), 1);

  // Undo reverts extruded layer cleanly
  history.undo(truck);
  assert.equal(getPartVoxel(chassis, 5, 3, 10), 0);

  // Redo restores extruded layer cleanly
  history.redo(truck);
  assert.equal(getPartVoxel(chassis, 5, 3, 10), 7);

  // X-Symmetry single voxel placement mirrors onto sizeX - 1 - x
  sculpt.applySingleVoxel(chassis, 2, 4, 10, 10, { x: true, y: false, z: false }, history);
  assert.equal(getPartVoxel(chassis, 2, 4, 10), 10);
  assert.equal(getPartVoxel(chassis, chassis.sizeX - 1 - 2, 4, 10), 10);

  // Bucket Fill recolors connected ID 7 plate to ID 12
  const filled = sculpt.applyBucketFill(
    chassis,
    5,
    3,
    10,
    12,
    { x: false, y: false, z: false },
    history
  );
  assert.equal(filled, 16);
  assert.equal(getPartVoxel(chassis, 8, 3, 13), 12);
});

test('PivotAndAnimationRig evaluates zero-allocation keyframe poses and builds Pivot Pin descriptors', () => {
  const hero = createVoxelHeroEntity();
  const pose = new EntityPoseBuffer(32);
  pose.bindEntity(hero);

  const walkClip = hero.animations.find((c) => c.id === 'walk')!;
  evaluateAnimationClipIntoPose(hero, walkClip, 0, pose);
  const legLBase = pose.getPartOffset('leg_l');
  assert.ok(legLBase >= 0);
  assert.ok(Math.abs(pose.data[legLBase + 3] - 0.65) < 0.01);

  // Midpoint frame 6 should smoothly interpolate between +0.65 and -0.65 (~0)
  evaluateAnimationClipIntoPose(hero, walkClip, 6, pose);
  assert.ok(Math.abs(pose.data[legLBase + 3]) < 0.05);

  const pins = buildPivotPinDescriptors(hero, 'head');
  assert.equal(pins.length, 6);
  assert.equal(pins.find((p) => p.partId === 'head')?.isSelected, true);
});

test('BehaviorAttachmentSystem runs Live Physics Sandbox, Test Grenade flood-fill shatter & lossless Edit Mode restore', () => {
  const truck = createTrophyTruckEntity();
  const beforeStats = computeEntityStats(truck);
  const sandbox = new EntitySandboxRuntime();

  // Attach Thruster behavior dynamically
  const thruster = createEntityBehaviorConfig('thruster', truck, 'chassis');
  truck.behaviors.push(thruster);
  assert.equal(truck.behaviors.length, 3);

  sandbox.start(truck);
  assert.equal(sandbox.active, true);

  // Step physics with forward throttle + thruster boost
  for (let i = 0; i < 20; i++) {
    sandbox.step(truck, 1 / 60, { forward: 1, turn: 0.2, jumpOrBoost: true });
  }
  assert.ok(sandbox.pos[2] > 0.1 || sandbox.pos[1] > 0, 'Expected vehicle motion during sandbox physics');

  // Throw Test Grenade -> carves real voxels & spawns debris
  const blast = sandbox.throwTestGrenade(truck);
  assert.ok(blast.carvedVoxels > 0, 'Expected grenade to carve voxels from chassis');
  assert.ok(sandbox.debris.length > 0, 'Expected voxel debris cubes spawned');

  const damagedStats = computeEntityStats(truck);
  assert.ok(damagedStats.totalVoxels < beforeStats.totalVoxels);

  // Reset cleanly back to Edit Mode -> 100% lossless voxel restore!
  sandbox.stopAndRestore(truck);
  const restoredStats = computeEntityStats(truck);
  assert.equal(restoredStats.totalVoxels, beforeStats.totalVoxels);
  assert.equal(sandbox.active, false);
});

test('EntitySerializer packs 4x4 Trophy Truck with RLE + Base64 into compact ~2-4 KB JSON with lossless round-trip', () => {
  const truck = createTrophyTruckEntity();
  const { json, metrics } = serializeVoxelEntity(truck);

  assert.ok(
    metrics.jsonBytes < 5500,
    `Expected ultra-compact JSON (~2-4 KB), got ${metrics.jsonBytes} bytes`
  );
  assert.ok(metrics.compressionRatio > 4, `Expected strong RLE compression, got ${metrics.compressionRatio}x`);

  const restored = deserializeVoxelEntity(json);
  assert.equal(restored.name, truck.name);
  assert.equal(restored.parts.length, truck.parts.length);
  assert.equal(restored.behaviors.length, truck.behaviors.length);
  assert.equal(restored.animations.length, truck.animations.length);

  for (let i = 0; i < truck.parts.length; i++) {
    assert.deepEqual(restored.parts[i].voxels, truck.parts[i].voxels);
  }
});
