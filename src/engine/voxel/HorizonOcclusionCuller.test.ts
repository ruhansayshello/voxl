import test from 'node:test';
import assert from 'node:assert/strict';
import { HorizonOcclusionCuller } from './HorizonOcclusionCuller';

test('HorizonOcclusionCuller culls low chunks behind a close tall mountain ridge', () => {
  const culler = new HorizonOcclusionCuller({
    numBins: 256,
    minCullDistance: 32,
    safetyMarginY: 1.5,
  });

  // Camera at origin, height 10m
  culler.beginFrame(0, 10, 0);

  // Wide foreground mountain wall at z = [20..36], x = [-32..32], solid ridge height = 45m
  const wallVisible = culler.testAndInsert(-32, 45, 50, 20, 32, 36);
  assert.equal(wallVisible, true);

  // Distant low valley chunk directly behind the mountain at z = [80..96], x = [-8..8], max height = 20m
  const hiddenValleyVisible = culler.testAndInsert(-8, 12, 20, 80, 8, 96);
  assert.equal(hiddenValleyVisible, false);
  assert.equal(culler.culledCount, 1);

  // Distant towering skyscraper/peak behind the mountain at z = [80..96], max height = 180m -> MUST stay visible!
  const tallPeakVisible = culler.testAndInsert(-8, 120, 180, 80, 8, 96);
  assert.equal(tallPeakVisible, true);

  // Distant chunk off to the side (outside mountain azimuth) -> MUST stay visible!
  const sideChunkVisible = culler.testAndInsert(100, 10, 16, 0, 116, 16);
  assert.equal(sideChunkVisible, true);
});

test('HorizonOcclusionCuller never culls chunks inside minCullDistance or resets between frames', () => {
  const culler = new HorizonOcclusionCuller({
    numBins: 256,
    minCullDistance: 48,
    safetyMarginY: 1.5,
  });

  culler.beginFrame(0, 10, 0);
  culler.insertOccluder(-40, 60, 10, 40, 26);

  // Chunk at z = 30..46 is within minCullDistance (48m) -> must never be culled
  assert.equal(culler.isOccluded(-8, 15, 30, 8, 46), false);

  // New frame clears horizon buffer completely
  culler.beginFrame(0, 10, 0);
  assert.equal(culler.isOccluded(-8, 15, 90, 8, 106), false);
  assert.equal(culler.culledCount, 0);
});
