export type EngineModuleCategory =
  | 'all'
  | 'voxel'
  | 'render'
  | 'scene'
  | 'ui'
  | 'math'
  | 'perf';

export interface EngineModuleDoc {
  id: string;
  name: string;
  path: string;
  category: Exclude<EngineModuleCategory, 'all'>;
  summary: string;
  exports: string[];
  snippet: string;
}

export const ENGINE_API_MODULES: readonly EngineModuleDoc[] = [
  {
    id: 'voxel-world',
    name: 'VoxelWorld (SoA)',
    path: 'src/engine/world/VoxelWorld.ts',
    category: 'voxel',
    summary:
      'Structure-of-Arrays flat TypedArray tables for chunks, voxel damage, rigid bodies, instanced debris, and event queues with optional SharedArrayBuffer surface slabs.',
    exports: [
      'VoxelWorld',
      'encodeChunkId',
      'getActiveVoxelWorld',
      'setActiveVoxelWorld',
    ],
    snippet: `import { VoxelWorld, encodeChunkId } from './engine';

const world = new VoxelWorld({ chunkX: 16, chunkY: 32, chunkZ: 16, maxDebris: 1000 });
const slot = world.acquireChunkSlot(encodeChunkId(0, 0), 0, 0, 0);
world.setVoxel(4, 8, 4, 3);
world.damageVoxel(4, 8, 4, 120, 'explosion');`,
  },
  {
    id: 'voxel-mesher',
    name: 'VoxelMesher & DDA Raycaster',
    path: 'src/engine/voxel/VoxelMesher.ts',
    category: 'voxel',
    summary:
      'Face-culled voxel chunk mesher with 4-sample smooth vertex ambient occlusion, anisotropic quad diagonal flipping, LOD stamping, and 3D DDA voxel picking.',
    exports: ['buildVoxelChunkGeometry', 'raycastVoxels'],
    snippet: `import { buildVoxelChunkGeometry, raycastVoxels, Vector3 } from './engine';

const geo = buildVoxelChunkGeometry({
  getVoxel: (x, y, z) => world.getVoxel(x, y, z),
  originX: 0, originY: 0, originZ: 0,
  sizeX: 16, sizeY: 32, sizeZ: 16,
  palette, bakeAO: true,
});

const hit = raycastVoxels(cameraPos, rayDir, 64, (x, y, z) => world.getVoxel(x, y, z));`,
  },
  {
    id: 'chunk-batch-renderer',
    name: 'ChunkBatchRenderer',
    path: 'src/engine/voxel/ChunkBatchRenderer.ts',
    category: 'voxel',
    summary:
      'Frustum-culls chunks and merges visible chunk geometry into pre-allocated dynamic GPU buffers with tight bufferSubData ranges, rendering terrain in one draw call.',
    exports: ['ChunkBatchRenderer'],
    snippet: `import { ChunkBatchRenderer, createVoxelPotatoMaterial } from './engine';

const batcher = new ChunkBatchRenderer({
  maxVertexCount: 262144,
  material: createVoxelPotatoMaterial({ fogEnabled: true }),
});
batcher.addChunk({ id: '0,0', geometry, position: { x: 0, y: 0, z: 0 } });
batcher.update(null, camera, renderer, scene);`,
  },
  {
    id: 'voxel-potato-shader',
    name: 'VoxelPotatoShader',
    path: 'src/engine/voxel/VoxelPotatoShader.ts',
    category: 'voxel',
    summary:
      'Single-pass stylized voxel shader featuring a 7-material uniform palette, 3-band cel shading, hemisphere AO, cubic Fresnel rim highlights, distance fog, and GPU LOD.',
    exports: [
      'createVoxelPotatoMaterial',
      'createDefaultVoxelMaterialPalette',
      'setVoxelMaterialPaletteEntry',
    ],
    snippet: `import { createVoxelPotatoMaterial, setVoxelMaterialPaletteEntry, VOXEL_MAT_METAL } from './engine';

const material = createVoxelPotatoMaterial({
  fogEnabled: true,
  fogColor: 0x162230,
  fogNear: 45,
  fogFar: 145,
});
setVoxelMaterialPaletteEntry(material, VOXEL_MAT_METAL, 0xcbd7e4, 0.95, 0.85, 1.65);`,
  },
  {
    id: 'voxl-native-ui',
    name: 'VoxlUI & InGameHud (Zero-React UI Engine)',
    path: 'src/engine/ui/index.ts',
    category: 'ui',
    summary:
      'Zero-dependency O(1) reactive Signal system, retained-mode DOM builder, and 3D-to-2D camera-projected InGameHud synchronized directly with the WebGLRenderer loop.',
    exports: [
      'Signal',
      'createSignal',
      'createComputed',
      'el',
      'UILifecycleScope',
      'InGameHud',
      'projectWorldToScreen',
    ],
    snippet: `import { createSignal, el, InGameHud, Vector3 } from './engine';

const fpsSignal = createSignal('60 FPS');
const badge = el('span', { className: 'hud-fps' }, fpsSignal);
const hud = new InGameHud();
hud.setMarker({ id: 'tower', label: 'Watchtower', worldPosition: new Vector3(32, 26, 30) });
hud.syncWithCamera(camera, width, height);`,
  },
  {
    id: 'gpu-horizon-cullers',
    name: 'GPUChunkCuller & HorizonOcclusionCuller',
    path: 'src/engine/voxel/GPUChunkCuller.ts',
    category: 'voxel',
    summary:
      'WebGL2 Transform Feedback hardware frustum culler with automatic CPU fallback, paired with a horizon occlusion culler that skips low chunks hidden behind ridges.',
    exports: ['GPUChunkCuller', 'HorizonOcclusionCuller'],
    snippet: `import { GPUChunkCuller, HorizonOcclusionCuller } from './engine';

const gpuCuller = new GPUChunkCuller(renderer.context);
const horizonCuller = new HorizonOcclusionCuller({ minCullDistance: 32 });`,
  },
  {
    id: 'webgl-renderer',
    name: 'WebGLRenderer (WebGL2 Backend)',
    path: 'src/engine/renderers/WebGLRenderer.ts',
    category: 'render',
    summary:
      'State-mirrored WebGL2 backend with VAO caching, per-material program caches, Early-Z front-to-back terrain sorting, scale-space multi-pass RTE, and depth pre-pass.',
    exports: ['WebGLRenderer', 'WebGLRenderTarget'],
    snippet: `import { WebGLRenderer, ACESFilmicToneMapping } from './engine';

const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = ACESFilmicToneMapping;
renderer.render(scene, camera);`,
  },
  {
    id: 'webgpu-renderer',
    name: 'WebGPURenderer & WebGPUCompute',
    path: 'src/engine/renderers/webgpu/WebGPURenderer.ts',
    category: 'render',
    summary:
      'Next-generation WGSL surface renderer and compute pipeline for GPU frustum culling and DDA raymarching, with createBestRenderer automatic capability detection.',
    exports: ['WebGPURenderer', 'WebGPUCompute', 'createBestRenderer'],
    snippet: `import { createBestRenderer } from './engine';

const { renderer, backend } = await createBestRenderer({ canvas });
console.log('Initialized backend:', backend); // 'webgpu' | 'webgl2'`,
  },
  {
    id: 'postprocessing',
    name: 'EffectComposer Post-Processing',
    path: 'src/engine/postprocessing/EffectComposer.ts',
    category: 'render',
    summary:
      'Zero-per-frame-allocation ping-pong framebuffer pipeline supporting RenderPass, custom ShaderPass filters, OutputPass, disabled-pass skipping, and blitFramebuffer.',
    exports: ['EffectComposer', 'RenderPass', 'ShaderPass', 'OutputPass', 'CopyShader'],
    snippet: `import { EffectComposer, RenderPass, ShaderPass, OutputPass } from './engine';

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new ShaderPass(customVignetteShader));
composer.addPass(new OutputPass());
composer.render();`,
  },
  {
    id: 'scene-graph-objects',
    name: 'Scene Graph, Instancing & Lights',
    path: 'src/engine/core/Object3D.ts',
    category: 'scene',
    summary:
      'Complete hierarchical Object3D/Group/Mesh/Scene graph with Fog, Perspective/Orthographic cameras, Directional/Hemisphere/Point lights, and FIFO-recycled InstancedMesh.',
    exports: [
      'Scene',
      'Object3D',
      'Group',
      'Mesh',
      'InstancedMesh',
      'PerspectiveCamera',
      'DirectionalLight',
      'HemisphereLight',
      'Fog',
    ],
    snippet: `import { Scene, PerspectiveCamera, InstancedMesh, BoxGeometry, MeshLambertMaterial } from './engine';

const scene = new Scene();
const debrisMesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), 512);
debrisMesh.setMaxCount(512);
scene.add(debrisMesh);`,
  },
  {
    id: 'materials-textures',
    name: 'Materials & Textures',
    path: 'src/engine/materials/index.ts',
    category: 'scene',
    summary:
      'Built-in MeshBasic, MeshLambert, MeshStandard, MeshPhysical, LineBasic, Points, Sprite, and custom GLSL ShaderMaterial with Texture, CanvasTexture, DataTexture, and DepthTexture.',
    exports: [
      'MeshLambertMaterial',
      'MeshStandardMaterial',
      'ShaderMaterial',
      'LineBasicMaterial',
      'CanvasTexture',
      'DataTexture',
    ],
    snippet: `import { MeshLambertMaterial, LineSegments, EdgesGeometry, BoxGeometry, LineBasicMaterial } from './engine';

const wire = new LineSegments(
  new EdgesGeometry(new BoxGeometry(1.02, 1.02, 1.02)),
  new LineBasicMaterial({ color: 0x38bdf8 }),
);`,
  },
  {
    id: 'math-spatial',
    name: 'Math & Spatial Primitives',
    path: 'src/engine/math/index.ts',
    category: 'math',
    summary:
      'Zero-dependency 3D math library including Vector2/3/4 (with int32 voxel packing), Matrix3/4, Quaternion, Euler, Color, Box3, Sphere, Plane, Ray, and bulk Frustum culling.',
    exports: [
      'Vector3',
      'Matrix4',
      'Quaternion',
      'Color',
      'Frustum',
      'Box3',
      'Sphere',
      'Ray',
      'MathUtils',
    ],
    snippet: `import { Frustum, Matrix4, Vector3 } from './engine';

const frustum = new Frustum();
const projScreen = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
frustum.setFromProjectionMatrix(projScreen);
const visibleIndices = frustum.cullChunkArray(chunkRecords);`,
  },
  {
    id: 'perf-profiler',
    name: 'PerfProfiler & DynamicResolutionScaler',
    path: 'src/engine/perf/PerfProfiler.ts',
    category: 'perf',
    summary:
      'Zero-allocation rolling frame-time, draw-call, triangle, physics, and meshing profiler alongside an automatic GPU frame-time dynamic resolution scaler.',
    exports: ['PerfProfiler', 'perfProfiler', 'DynamicResolutionScaler'],
    snippet: `import { perfProfiler, DynamicResolutionScaler } from './engine';

perfProfiler.beginFrame();
// ... step simulation & render ...
perfProfiler.endFrame({ frameDeltaMs, renderMs, visibleChunks, ... });
const snap = perfProfiler.getSnapshot();`,
  },
];
