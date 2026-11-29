/**
 * exporter.test.ts — Deterministic Unit Tests for Smart Dependency-Pruning Exporter
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { VoxelWorld } from '../../engine/world/VoxelWorld';
import { createDefaultGameProject } from '../../engine/maker/SceneRuntime';
import { createBehaviorInstance } from '../../engine/maker/Behaviors';
import { createTrophyTruckEntity } from '../entity/VoxelEntityModel';
import { decodeVoxelsRLE, encodeVoxelsRLE } from '../entity/EntitySerializer';
import {
  FeatureFlag,
  RenderExportSettings,
  scanProjectDependencies,
  CompiledScratchExportUnit,
} from './FeatureDependencyScanner';
import {
  packGameAssetsBinary,
  unpackGameAssetsBinary,
} from './BinaryAssetPacker';
import {
  RuntimeSliceManifest,
  resolveRequiredSlices,
} from './ModularRuntimeManifest';
import {
  assembleStandaloneHtml,
  buildShareableUrlHash,
  decodeShareableUrlHash,
  sliceIdsFromBitmask,
} from './SmartHtmlAssembler';

const BASE_RENDER_SETTINGS: RenderExportSettings = {
  webgpuEnabled: false,
  gpuComputeParticles: false,
  potatoAutoFps: false,
  cameraProjection: 'perspective',
  activeShaders: [],
  lightTypes: ['ambient', 'directional'],
  terrainFloodFillCollapse: false,
  debrisParticlesEnabled: false,
};

function makeSeededWorld(): VoxelWorld {
  const world = new VoxelWorld({ maxChunks: 4, chunkX: 32, chunkY: 32, chunkZ: 32 });
  world.acquireChunkSlot(0, 0, 0, 0);
  for (let x = 0; x < 12; x++) {
    for (let z = 0; z < 12; z++) {
      world.setVoxel(x, 0, z, 1);
      world.setVoxel(x, 1, z, 2);
    }
  }
  return world;
}

test('FeatureDependencyScanner strictly strips unused WebGPU, Post-FX shaders, OrthoCamera, DDA Raycast, and unused Behaviors', () => {
  const world = makeSeededWorld();
  const minimalProject = createDefaultGameProject(world);
  for (const ent of minimalProject.entities) {
    ent.behaviors = [];
    ent.blockStacks = [];
    ent.tag = 'prop';
  }

  const req = scanProjectDependencies({
    projectName: 'Minimal Test',
    gameProject: minimalProject,
    entityAssets: [],
    compiledScratch: [],
    renderSettings: { ...BASE_RENDER_SETTINGS },
  });

  // Always includes core WebGL2 kernel
  assert.equal(req.slices.includes('core-math-webgl'), true);
  assert.equal((req.bitmask & FeatureFlag.CORE_WEBGL) !== 0, true);

  // Strictly pruned when unused
  assert.equal(req.slices.includes('webgpu-backend'), false);
  assert.equal(req.slices.includes('ortho-camera'), false);
  assert.equal(req.slices.includes('potato-shader'), false);
  assert.equal(req.slices.includes('postfx-composer'), false);
  assert.equal(req.slices.includes('postfx-comic'), false);
  assert.equal(req.slices.includes('dda-raycast'), false);
  assert.equal(req.slices.includes('terrain-floodfill'), false);
  assert.equal(req.slices.includes('instanced-debris'), false);
  assert.equal(req.slices.includes('behavior-vehicle'), false);
  assert.equal(req.slices.includes('scratch-jit-runtime'), false);
});

test('FeatureDependencyScanner detects Scratch-referenced shaders, DDA raycasts, craters, and attached Entity Maker behaviors', () => {
  const world = makeSeededWorld();
  const proj = createDefaultGameProject(world);
  const truck = createTrophyTruckEntity();

  const compiledScratch: CompiledScratchExportUnit[] = [
    {
      entityId: 'entity_hero',
      onStartCode: ['ctx.setShaderPreset("comic");'],
      onTickCode: ['if (ctx.raycastHitsVoxel(12)) { ctx.carveVoxelSphere(4); }'],
      onKeyCode: {},
      onCollideCode: {},
    },
  ];

  const req = scanProjectDependencies({
    projectName: 'Full Feature Test',
    gameProject: proj,
    entityAssets: [truck],
    compiledScratch,
    renderSettings: {
      ...BASE_RENDER_SETTINGS,
      webgpuEnabled: true,
      potatoAutoFps: true,
      cameraProjection: 'ortho',
      activeShaders: ['bloom'],
      terrainFloodFillCollapse: true,
      debrisParticlesEnabled: true,
    },
  });

  assert.equal(req.slices.includes('webgpu-backend'), true);
  assert.equal(req.slices.includes('ortho-camera'), true);
  assert.equal(req.slices.includes('potato-shader'), true);
  assert.equal(req.slices.includes('postfx-composer'), true);
  assert.equal(req.slices.includes('postfx-bloom'), true);
  assert.equal(req.slices.includes('postfx-comic'), true);
  assert.equal(req.slices.includes('postfx-crt'), false, 'Unused shaders must stay pruned');
  assert.equal(req.slices.includes('dda-raycast'), true);
  assert.equal(req.slices.includes('terrain-floodfill'), true);
  assert.equal(req.slices.includes('instanced-debris'), true);
  assert.equal(req.slices.includes('behavior-vehicle'), true);
  assert.equal(req.slices.includes('scratch-jit-runtime'), true);
});

test('BinaryAssetPacker RLE + native CompressionStream deflate-raw round-trips chunks losslessly and strips Scratch SVG/AST metadata', async () => {
  // 1. Direct RLE unit round-trip
  const raw = new Uint8Array(16 * 16 * 16);
  raw[0] = 1;
  raw[1] = 1;
  raw[2] = 1;
  raw[500] = 7;
  raw[4095] = 3;
  const rle = encodeVoxelsRLE(raw);
  assert.ok(rle.byteLength < 64, `Sparse chunk RLE should be tiny, got ${rle.byteLength}B`);
  const decoded = decodeVoxelsRLE(rle, raw.length);
  assert.deepEqual(decoded, raw);

  // 2. Full VXPK binary pack + deflate-raw compression + unpack
  const world = makeSeededWorld();
  const project = createDefaultGameProject(world);
  const truck = createTrophyTruckEntity();

  const packed = await packGameAssetsBinary({
    title: 'Canyon Rally Test',
    featureBitmask: FeatureFlag.CORE_WEBGL | FeatureFlag.SCRATCH_JIT_RUNTIME,
    shaders: ['comic'],
    renderSettings: { ...BASE_RENDER_SETTINGS },
    world,
    palette: { 1: 0x59a645, 2: 0x8b6243 },
    entities: project.entities,
    entityAssets: [truck],
    compiledScratch: [
      {
        entityId: 'entity_hero',
        onStartCode: ['ctx.applyUpwardImpulse(5);'],
        onTickCode: [],
        onKeyCode: {},
        onCollideCode: {},
      },
    ],
  });

  assert.equal(packed.chunkCount, 1);
  assert.equal(packed.solidVoxelCount, 288);
  assert.ok(packed.compressedBytes.byteLength < packed.rawUncompressedBytes);

  const unpacked = await unpackGameAssetsBinary(packed.compressedBytes);
  assert.equal(unpacked.payload.title, 'Canyon Rally Test');
  assert.equal(unpacked.decodedChunks.length, 1);
  assert.equal(unpacked.decodedChunks[0].voxels[0], 1);
  assert.equal(unpacked.payload.scripts.length, 1);
  assert.equal(unpacked.payload.scripts[0].onStartCode[0], 'ctx.applyUpwardImpulse(5);');

  // Ensure ZERO Scratch UI SVG/AST node layout fields exist in serialized payload
  const jsonStr = JSON.stringify(unpacked.payload);
  assert.equal(jsonStr.includes('svgPath'), false);
  assert.equal(jsonStr.includes('inputValues'), false);
  assert.equal(jsonStr.includes('reporterChildren'), false);
});

test('SmartHtmlAssembler builds minimal standalone HTML from compiled runtime-slices manifest with >70% savings and zero unused slices', async () => {
  const manifestPath = path.resolve(process.cwd(), 'public/runtime-slices/manifest.json');
  assert.equal(fs.existsSync(manifestPath), true, 'public/runtime-slices/manifest.json must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as RuntimeSliceManifest;

  const world = makeSeededWorld();
  const project = createDefaultGameProject(world);
  for (const ent of project.entities) {
    ent.behaviors = [createBehaviorInstance('topDown', { moveSpeed: 10, turnSmoothing: 12 })];
    ent.blockStacks = [];
    ent.tag = 'player';
  }

  const featureSet = scanProjectDependencies({
    projectName: 'Tiny Rally',
    gameProject: project,
    entityAssets: [],
    compiledScratch: [],
    renderSettings: { ...BASE_RENDER_SETTINGS },
  });

  const resolvedSlices = resolveRequiredSlices(featureSet, manifest);
  assert.equal(resolvedSlices[0].id, 'core-math-webgl');

  const bundle = await packGameAssetsBinary({
    title: 'Tiny Rally',
    featureBitmask: featureSet.bitmask,
    shaders: featureSet.shaders,
    renderSettings: { ...BASE_RENDER_SETTINGS },
    world,
    palette: { 1: 0x59a645, 2: 0x8b6243 },
    entities: project.entities,
    entityAssets: [],
    compiledScratch: [],
  });

  const htmlRes = assembleStandaloneHtml({
    title: 'Tiny Rally',
    featureSet,
    manifest,
    bundle,
  });

  assert.equal(htmlRes.fileName, 'tiny-rally.html');
  assert.ok(htmlRes.html.includes('<!doctype html>'));
  assert.ok(htmlRes.html.includes('DecompressionStream'));
  assert.ok(htmlRes.html.includes('__VOXL_KERNEL__'));
  // Pruned features must NOT appear in standalone HTML
  assert.equal(htmlRes.html.includes('postfx-comic'), false);
  assert.equal(htmlRes.html.includes('webgpu-backend'), false);
  assert.equal(htmlRes.html.includes('ortho-camera'), false);
  // Significant size reduction vs unpruned studio engine baseline
  assert.ok(
    htmlRes.breakdown.savedPercent >= 70,
    `Expected >= 70% savings vs unpruned baseline, got ${htmlRes.breakdown.savedPercent}%`
  );
  assert.ok(htmlRes.breakdown.totalHtmlBytes < 30 * 1024, 'Minimal standalone HTML should be under 30 KB');

  // Mode B: Serverless #play=... URL hash round-trip
  const hashRes = buildShareableUrlHash(featureSet.bitmask, bundle, 'https://voxl.studio/');
  assert.equal(hashRes.eligible, true);
  assert.ok(hashRes.urlHash.startsWith('#play='));

  const decodedHash = decodeShareableUrlHash(hashRes.urlHash);
  assert.ok(decodedHash !== null);
  assert.equal(decodedHash.featureBitmask, featureSet.bitmask);
  assert.deepEqual(decodedHash.compressedBytes, bundle.compressedBytes);

  const reconstructedSlices = sliceIdsFromBitmask(decodedHash.featureBitmask, []);
  assert.equal(reconstructedSlices.includes('core-math-webgl'), true);
  assert.equal(reconstructedSlices.includes('behavior-vehicle'), true);
  assert.equal(reconstructedSlices.includes('webgpu-backend'), false);
});
