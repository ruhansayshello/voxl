import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, buildVoxelChunkGeometry, raycastVoxels } from '../engine';
import {
  BLOCK,
  DEMO_CHUNK_X,
  DEMO_CHUNK_Y,
  DEMO_CHUNK_Z,
  VOXL_DEMO_PALETTE,
  applyVoxelBlast,
  carveVoxelAt,
  countSolidVoxels,
  createDemoVoxelWorld,
  placeVoxelAt,
  populatePresetWorld,
  stepDemoDebrisPhysics,
  type WorldPresetId,
} from './worldGenerator';

test('populatePresetWorld builds deterministic multi-chunk worlds for all 3 presets', () => {
  const presets: WorldPresetId[] = ['archipelago', 'canyon', 'spire'];
  for (const preset of presets) {
    const worldA = createDemoVoxelWorld();
    const worldB = createDemoVoxelWorld();
    const chunksA = populatePresetWorld(worldA, preset);
    const chunksB = populatePresetWorld(worldB, preset);

    assert.equal(chunksA.length, 16);
    assert.equal(chunksB.length, 16);

    const countA = countSolidVoxels(worldA);
    const countB = countSolidVoxels(worldB);
    assert.ok(countA > 15000, `${preset} should contain rich voxel geometry (got ${countA})`);
    assert.equal(countA, countB, `${preset} generation must be deterministic`);
  }
});

test('buildVoxelChunkGeometry meshes populated VoxelWorld chunks with AO and attributes', () => {
  const world = createDemoVoxelWorld();
  const chunks = populatePresetWorld(world, 'archipelago');
  const centerChunk = chunks.find((c) => c.cx === 1 && c.cz === 1);
  assert.ok(centerChunk, 'center chunk should exist');

  const geo = buildVoxelChunkGeometry({
    getVoxel: (wx, wy, wz) => world.getVoxel(wx, wy, wz),
    originX: centerChunk.originX,
    originY: centerChunk.originY,
    originZ: centerChunk.originZ,
    sizeX: DEMO_CHUNK_X,
    sizeY: DEMO_CHUNK_Y,
    sizeZ: DEMO_CHUNK_Z,
    palette: VOXL_DEMO_PALETTE,
    bakeAO: true,
    transparentPass: false,
  });

  const pos = geo.attributes.position;
  const matAttr = geo.attributes.voxelMaterial;
  const idx = geo.index;
  assert.ok(pos && pos.count > 100, 'center chunk should emit surface vertices');
  assert.ok(matAttr && matAttr.count === pos.count, 'voxelMaterial attribute must match vertex count');
  assert.ok(idx && idx.count > 0 && idx.count % 6 === 0, 'indices must form quads');
  geo.dispose();
});

test('raycastVoxels, placeVoxelAt, carveVoxelAt, applyVoxelBlast & debris physics work end-to-end', () => {
  const world = createDemoVoxelWorld();
  populatePresetWorld(world, 'spire');

  // Raycast straight down onto the central spire at (32, 31, 32)
  const hit = raycastVoxels(
    new Vector3(32.5, 31.8, 32.5),
    new Vector3(0, -1, 0),
    32,
    (wx, wy, wz) => world.getVoxel(wx, wy, wz),
  );
  assert.ok(hit !== null, 'DDA raycast should hit central spire');
  assert.equal(hit.wx, 32);
  assert.equal(hit.wz, 32);
  assert.equal(hit.normalY, 1);

  // Place a metal block directly above hit
  const placed = placeVoxelAt(world, hit.wx, hit.wy + 1, hit.wz, BLOCK.METAL);
  assert.equal(placed, true);
  assert.equal(world.getVoxel(hit.wx, hit.wy + 1, hit.wz), BLOCK.METAL);

  // Carve it back and verify debris spawned
  const carvedMat = carveVoxelAt(world, hit.wx, hit.wy + 1, hit.wz);
  assert.equal(carvedMat, BLOCK.METAL);
  assert.equal(world.getVoxel(hit.wx, hit.wy + 1, hit.wz), BLOCK.AIR);
  assert.equal(world.activeDebrisCount, 1);

  // Trigger blast on citadel terrace and verify crater + debris physics integration
  const beforeCount = countSolidVoxels(world);
  const blast = applyVoxelBlast(world, 32, 16, 32, 4.0);
  assert.ok(blast.carvedCount > 20, 'blast should carve voxels');
  assert.ok(blast.spawnedDebris > 10, 'blast should spawn SoA debris');
  assert.equal(countSolidVoxels(world), beforeCount - blast.carvedCount);

  // Step debris physics forward and verify particles move and remain finite
  const activeAfterStep = stepDemoDebrisPhysics(world, 1 / 60);
  assert.ok(activeAfterStep > 0);
  for (let i = 0; i < world.maxDebris; i++) {
    if (world.debrisActive[i]) {
      assert.ok(Number.isFinite(world.debrisPositions[i * 3 + 1]));
    }
  }
});
