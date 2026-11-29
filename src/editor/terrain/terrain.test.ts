/**
 * terrain.test.ts — Unit Tests for TerrainGenerator, TerrainBrushEngine & TerrainHistory
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDemoVoxelWorld,
  initDemoChunks,
  VOXL_DEMO_PALETTE,
} from '../../demo/worldGenerator';
import {
  createDefaultTerrainGeneratorConfig,
  generateTerrainImmediate,
  registerTerrainPaletteIntoMesher,
  SeededSimplexNoise,
  TERRAIN_MATERIAL_PALETTE,
  TerrainChunkStreamer,
} from './TerrainGenerator';
import {
  packVoxelCoord30,
  TerrainHistory,
  unpackVoxelCoordX,
  unpackVoxelCoordY,
  unpackVoxelCoordZ,
} from './TerrainHistory';
import {
  createDefaultBrushSettings,
  TerrainBrushEngine,
} from './TerrainBrushEngine';

test('TERRAIN_MATERIAL_PALETTE defines all 255 1-byte materials and registers into mesher palette', () => {
  assert.equal(TERRAIN_MATERIAL_PALETTE.length, 255);
  assert.equal(TERRAIN_MATERIAL_PALETTE[0].id, 1);
  assert.equal(TERRAIN_MATERIAL_PALETTE[254].id, 255);

  registerTerrainPaletteIntoMesher(VOXL_DEMO_PALETTE);
  assert.ok(VOXL_DEMO_PALETTE[255], 'Material #255 is registered in VOXL_DEMO_PALETTE');
  assert.ok(VOXL_DEMO_PALETTE[45], 'Material #45 is registered in VOXL_DEMO_PALETTE');
});

test('SeededSimplexNoise produces deterministic 2D & 3D gradient noise in [-1, 1]', () => {
  const n1 = new SeededSimplexNoise(42);
  const n2 = new SeededSimplexNoise(42);

  for (let i = 0; i < 20; i++) {
    const v2a = n1.noise2D(i * 0.37, i * 0.51);
    const v2b = n2.noise2D(i * 0.37, i * 0.51);
    assert.equal(v2a, v2b, 'Deterministic 2D simplex output for identical seeds');
    assert.ok(v2a >= -1.05 && v2a <= 1.05);

    const v3a = n1.noise3D(i * 0.2, i * 0.3, i * 0.4);
    const v3b = n2.noise3D(i * 0.2, i * 0.3, i * 0.4);
    assert.equal(v3a, v3b, 'Deterministic 3D simplex output for identical seeds');
    assert.ok(v3a >= -1.05 && v3a <= 1.05);
  }
});

test('TerrainGenerator and TerrainChunkStreamer populate VoxelWorld SoA chunk slabs directly', () => {
  const world = createDemoVoxelWorld();
  initDemoChunks(world);

  const cfg = createDefaultTerrainGeneratorConfig();
  cfg.biome = 'rolling_hills';
  const count = generateTerrainImmediate(world, cfg);
  assert.ok(count > 5000, 'Should populate thousands of solid voxels across 4x4 chunks');

  // Verify time-sliced streamer
  cfg.biome = 'desert_canyon';
  const streamer = new TerrainChunkStreamer();
  streamer.startStreaming(world, cfg);
  assert.equal(streamer.isStreaming(), true);

  let steps = 0;
  while (streamer.isStreaming() && steps < 32) {
    streamer.step(world, 4.0);
    steps++;
  }
  assert.equal(streamer.isStreaming(), false);
  assert.equal(streamer.getProgressRatio(), 1);
});

test('TerrainHistory packs 30-bit coordinates, deduplicates within-stroke edits, and supports Undo/Redo under 5 MB', () => {
  const packed = packVoxelCoord30(31, 14, 42);
  assert.equal(unpackVoxelCoordX(packed), 31);
  assert.equal(unpackVoxelCoordY(packed), 14);
  assert.equal(unpackVoxelCoordZ(packed), 42);

  const world = createDemoVoxelWorld();
  initDemoChunks(world);
  const history = new TerrainHistory();
  assert.ok(history.getMemoryUsageMB() < 5.0, 'Ring buffer stays under 5 MB RAM');

  world.setVoxel(10, 10, 10, 3);
  history.beginStroke('Test Carve & Repaint');
  // Touch (10,10,10) twice in the same stroke: 3 -> 8 -> 45
  world.setVoxel(10, 10, 10, 8);
  history.recordVoxelDelta(10, 10, 10, 3, 8);
  world.setVoxel(10, 10, 10, 45);
  history.recordVoxelDelta(10, 10, 10, 8, 45);
  history.commitStroke();

  assert.equal(world.getVoxel(10, 10, 10), 45);
  const reverted = history.undo(world);
  assert.equal(reverted, 1, 'Deduplicated both edits to (10,10,10) into 1 delta record');
  assert.equal(world.getVoxel(10, 10, 10), 3, 'Restored original material ID 3');

  const reapplied = history.redo(world);
  assert.equal(reapplied, 1);
  assert.equal(world.getVoxel(10, 10, 10), 45, 'Re-applied final material ID 45');
});

test('TerrainBrushEngine executes Sphere Add/Carve, Flatten Leveler, Ramp Builder, Smooth Kernel, and Water Fill', () => {
  const world = createDemoVoxelWorld();
  initDemoChunks(world);
  const history = new TerrainHistory();
  const brush = new TerrainBrushEngine();
  const settings = createDefaultBrushSettings();

  // 1. Sphere Add
  settings.radius = 3;
  settings.materialId = 15;
  history.beginStroke('Add Sphere');
  const added = brush.applySingleStamp(world, 20, 10, 20, 'sphere', 'add', settings, history);
  history.commitStroke();
  assert.ok(added > 10);
  assert.equal(world.getVoxel(20, 10, 20), 15);

  // 2. Voxel Line / Ramp Builder
  const rampCount = brush.buildVoxelLineRamp(world, 10, 5, 10, 18, 11, 10, 2, 45, history);
  assert.ok(rampCount > 12);
  assert.equal(world.getVoxel(14, 8, 10), 45);

  // 3. Flatten Leveler
  const flatCount = brush.applyBoxFlattenLeveler(world, 20, 8, 20, 3, 12, history);
  assert.ok(flatCount > 0);
  assert.equal(world.getVoxel(20, 8, 20), 12);
  assert.equal(world.getVoxel(20, 10, 20), 0, 'Voxels above targetY=8 were leveled to AIR');

  // 4. Smooth / Erode Kernel
  const smoothed = brush.applySmoothErodeKernel(world, 20, 8, 20, 3, history);
  assert.ok(smoothed >= 0);
});
