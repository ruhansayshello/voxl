import {
  ACTION_BLOCK_LABELS,
  ActionType,
  AmbientLight,
  BatchableChunk,
  BEHAVIOR_CATALOG,
  BehaviorType,
  BlockExecutionEffects,
  BoxGeometry,
  BufferGeometry,
  buildVoxelChunkGeometry,
  buildVoxelModelGeometry,
  ChunkBatchRenderer,
  cloneModelFrameData,
  Color,
  ConditionType,
  countFilledModelVoxels,
  createBehaviorInstance,
  createComputed,
  createDefaultGameProject,
  createEmptyVoxelModel,
  createSignal,
  createVoxelPotatoMaterial,
  DirectionalLight,
  duplicateModelFrame,
  EffectComposer,
  el,
  evaluateEntityBlockStacks,
  EventTriggerType,
  fillModelBox,
  formatActionBlockSummary,
  formatEventBlockSummary,
  FrontSide,
  getModelVoxel,
  getModelVoxelWorldCenter,
  Group,
  InGameHud,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MODEL_VOXEL_PALETTE,
  ModelVoxelRaycastHit,
  OutputPass,
  PerfProfiler,
  PerspectiveCamera,
  raycastVoxelModel,
  raycastVoxels,
  RenderPass,
  resetProjectPlayState,
  sampleTerrainGroundHeight,
  Scene,
  SCRATCH_PALETTE_CATEGORIES,
  SCRATCH_PALETTE_CATALOG,
  ScratchActionBlock,
  ScratchBlockStack,
  ScratchPaletteCategory,
  ScratchPaletteItem,
  setModelVoxelSymmetric,
  ShaderMaterial,
  ShaderPass,
  stepGameProjectRuntime,
  triggerSingleStackNow,
  UILifecycleScope,
  Vector3,
  VoxlGameEntity,
  WebGLRenderer,
} from '../engine';
import {
  applyVoxelBlast,
  BLOCK,
  BLOCK_CATALOG,
  carveVoxelAt,
  countSolidVoxels,
  createDemoVoxelWorld,
  DEMO_CHUNK_X,
  DEMO_CHUNK_Y,
  DEMO_CHUNK_Z,
  DemoChunkCoord,
  placeVoxelAt,
  populatePresetWorld,
  stepDemoDebrisPhysics,
  VOXL_DEMO_PALETTE,
  WorldPresetId,
} from '../demo/worldGenerator';
import { ENGINE_API_MODULES } from '../demo/engineApiCatalog';
import {
  BlockWorkspace,
  BlockWorkspaceGraph,
  CompiledWorkspaceProgram,
  compileWorkspaceToJIT,
  createDefaultEntityWorkspaceGraph,
  EntitySelectorOption,
  VoxlBlockHost,
} from '../editor/blocks';
import {
  BrushCursorWireframeInfo,
  registerTerrainPaletteIntoMesher,
  TerrainMakerUI,
} from '../editor/terrain';
import {
  bakeEntityAssetToVoxelModel,
  createEntityAssetFromVoxelModel,
  EntityMakerUI,
  EntitySyncAction,
  VoxelEntityAsset,
} from '../editor/entity';
import { ExportModalUI } from '../editor/exporter';
import { mountThemeShowcase } from '../editor/theme';

type ViewportTool = 'orbit' | 'place' | 'carve' | 'blast' | 'moveEntity';
type Builder3DTool = 'add' | 'carve' | 'paint' | 'orbit';
type ShaderMode = 'potato' | 'lambert' | 'wireframe';
type StudioWorkspaceMode = 'scene' | 'terrain' | 'builder' | 'scratch' | 'behaviors' | 'animator';
type CameraProjectionMode = 'perspective' | 'ortho';

const VIGNETTE_POST_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.24 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec2 centered = vUv - vec2(0.5);
      float dist = dot(centered, centered);
      float vig = clamp(1.0 - dist * uVignette * 1.65, 0.0, 1.0);
      vec3 graded = pow(tex.rgb * vig, vec3(0.97));
      gl_FragColor = vec4(graded, tex.a);
    }
  `,
};

/**
 * Pure vector SVG icon helper — zero emojis anywhere in VOXL STUDIO.
 */
function createSvgIcon(
  kind:
    | 'cube'
    | 'code'
    | 'sliders'
    | 'folder'
    | 'play'
    | 'stop'
    | 'chevronRight'
    | 'chevronDown'
    | 'pin'
    | 'diamond'
    | 'triad'
    | 'truck'
    | 'terrain',
  size = 15
): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const addPath = (d: string, fill = 'none', stroke = 'currentColor') => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', fill);
    p.setAttribute('stroke', stroke);
    svg.appendChild(p);
  };

  switch (kind) {
    case 'cube':
      addPath('M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z');
      addPath('M3.27 6.96 12 12.01l8.73-5.05');
      addPath('M12 22.08V12');
      break;
    case 'code':
      addPath('m16 18 6-6-6-6');
      addPath('m8 6-6 6 6 6');
      addPath('m14.5 4-5 16');
      break;
    case 'sliders':
      addPath('M4 21v-7');
      addPath('M4 10V3');
      addPath('M12 21v-9');
      addPath('M12 8V3');
      addPath('M20 21v-5');
      addPath('M20 12V3');
      addPath('M2 14h4');
      addPath('M10 8h4');
      addPath('M18 16h4');
      break;
    case 'folder':
      addPath('M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z');
      break;
    case 'play':
      addPath('m7 4 12 8-12 8V4z', 'currentColor', 'currentColor');
      break;
    case 'stop':
      addPath('M6 6h12v12H6z', 'currentColor', 'currentColor');
      break;
    case 'chevronRight':
      addPath('m9 18 6-6-6-6');
      break;
    case 'chevronDown':
      addPath('m6 9 6 6 6-6');
      break;
    case 'pin':
      addPath('M12 17v5');
      addPath('M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 1 1 0 0 0 1-1V4a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1 1 1 0 0 1 1 1z');
      break;
    case 'diamond':
      addPath('M12 2 22 12 12 22 2 12 12 2z', 'currentColor', 'currentColor');
      break;
    case 'triad':
      addPath('M12 12V3', 'none', '#22c55e');
      addPath('M12 12l8 4', 'none', '#ef4444');
      addPath('M12 12l-8 4', 'none', '#3b82f6');
      break;
    case 'truck':
      addPath('M3 15V9a2 2 0 0 1 2-2h9l4 4h3v4H3Z', '#f5b027', '#f5b027');
      addPath('M7 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', '#1e293b', '#e2e8f0');
      addPath('M17 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', '#1e293b', '#e2e8f0');
      break;
    case 'terrain':
      addPath('m3 17 6-6 4 4 8-8v10H3Z', '#4d943b', '#4d943b');
      break;
  }

  return svg;
}

export function mountVoxlWorkbench(rootElement: HTMLElement): () => void {
  const scope = new UILifecycleScope();

  // --- Reactive Studio Signals ---
  const workspaceMode = createSignal<StudioWorkspaceMode>('scene');
  const isPlaying = createSignal<boolean>(false);
  const preset = createSignal<WorldPresetId>('archipelago');
  const toolMode = createSignal<ViewportTool>('orbit');
  const selectedMaterial = createSignal<number>(BLOCK.SAND);
  const shaderMode = createSignal<ShaderMode>('potato');
  const cameraProjectionMode = createSignal<CameraProjectionMode>('perspective');
  const enableAO = createSignal<boolean>(true);
  const enableFog = createSignal<boolean>(true);
  const enableVignette = createSignal<boolean>(true);
  const enableWorldHud = createSignal<boolean>(true);
  const sunElevation = createSignal<number>(48);
  const sunAzimuth = createSignal<number>(36);
  const showApiDrawer = createSignal<boolean>(false);
  const apiSearch = createSignal<string>('');

  // Hover-to-Expand + Optional Pin State for Peripheral Docks in World Editor
  const leftPinned = createSignal<boolean>(false);
  const rightPinned = createSignal<boolean>(false);
  const bottomPinned = createSignal<boolean>(false);

  // Animator Dope Sheet Signals
  const timelinePlayheadPct = createSignal<number>(28);
  const timelinePlaying = createSignal<boolean>(true);

  // 3D Entity Builder Signals (Real-Time 3D Voxel Sculptor — No 2D Slices)
  const builderTool = createSignal<Builder3DTool>('add');
  const builderMirrorX = createSignal<boolean>(true);
  const builderHoveredCell = createSignal<string>('Point at 3D Voxel Face');
  const modelUndoStack: Array<{ modelId: string; frameIdx: number; data: Uint8Array }> = [];
  const modelRedoStack: Array<{ modelId: string; frameIdx: number; data: Uint8Array }> = [];

  // Full-Screen Scratch Logic Signals
  const scratchCategoryFilter = createSignal<ScratchPaletteCategory | 'all'>('all');
  const scratchExecutionLogs = createSignal<string[]>([
    '[Engine Ready] Scratch Visual Scripting Runtime initialized (0 dependencies)',
  ]);

  // Live Engine Telemetry Signals
  const fpsSignal = createSignal<number>(60);
  const frameMsSignal = createSignal<string>('16.6');
  const drawCallsSignal = createSignal<number>(14);
  const trianglesSignal = createSignal<number>(0);
  const visibleChunksSignal = createSignal<number>(16);
  const activeVoxelsSignal = createSignal<number>(0);
  const activeDebrisSignal = createSignal<number>(0);
  const soaMemoryMbSignal = createSignal<number>(42);
  const hoveredVoxelSignal = createSignal<string>('None');

  const scoreSignal = createSignal<number>(0);
  const crystalsSignal = createSignal<number>(0);
  const energySignal = createSignal<number>(100);
  const heroHpSignal = createSignal<number>(100);
  const activeScratchStackIdx = createSignal<number>(0);
  const eventBannerSignal = createSignal<string>(
    'VOXL STUDIO Ready — Switch full-screen tabs above or hover peripheral rails in World Editor'
  );

  const appendScratchLog = (msg: string) => {
    const prev = scratchExecutionLogs.get();
    scratchExecutionLogs.set([msg, ...prev.slice(0, 14)]);
  };

  // --- Engine + Game Project Initialization ---
  registerTerrainPaletteIntoMesher(VOXL_DEMO_PALETTE);
  const world = createDemoVoxelWorld();
  let chunkCoords: DemoChunkCoord[] = populatePresetWorld(world, preset.get());
  const gameProject = createDefaultGameProject(world);

  const selectedEntityId = createSignal<string>(gameProject.entities[0].id);
  const selectedModelId = createSignal<string>('hero_knight');
  const selectedFrameIdx = createSignal<number>(0);
  const selectedModelColor = createSignal<number>(4); // Desert Amber
  const logicRefreshTick = createSignal<number>(0);

  // --- Mount Containers ---
  const canvasMount = el('div', { className: 'voxl-canvas-mount' });
  const hudOverlayMount = el('div', { className: 'voxl-hud-markers-layer' });
  const hud = new InGameHud();
  hud.mount(hudOverlayMount);

  const scene = new Scene();
  scene.background = new Color(0x1b2330);

  const camera = new PerspectiveCamera(46, 16 / 9, 0.1, 320);
  const renderer = new WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x1b2330, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  canvasMount.appendChild(renderer.domElement);

  const ambientLight = new AmbientLight(0xdbeafe, 0.65);
  scene.add(ambientLight);
  const sunLight = new DirectionalLight(0xfffbeb, 1.2);
  sunLight.position.set(48, 72, 42);
  scene.add(sunLight);

  const potatoMaterial = createVoxelPotatoMaterial();
  const lambertMaterial = new MeshLambertMaterial({
    color: 0xffffff,
    vertexColors: true,
    side: FrontSide,
  });
  const waterMaterial = new MeshBasicMaterial({
    color: 0x0ea5e9,
    transparent: true,
    opacity: 0.56,
    vertexColors: true,
  });
  const entityMaterial = new MeshLambertMaterial({
    color: 0xffffff,
    vertexColors: true,
    side: FrontSide,
  });

  const chunkBatcher = new ChunkBatchRenderer({
    material: potatoMaterial,
  });
  scene.add(chunkBatcher.mesh);

  const waterGroup = new Group();
  scene.add(waterGroup);

  const entitiesGroup = new Group();
  scene.add(entitiesGroup);

  const debrisGroup = new Group();
  scene.add(debrisGroup);
  const debrisCubeGeom = new BoxGeometry(0.42, 0.42, 0.42);
  const debrisMeshes: Mesh[] = [];

  // World Editor & Terrain Maker Hover Wireframe Cursor Box
  const cursorGeom = new BoxGeometry(1.03, 1.03, 1.03);
  const cursorMat = new MeshBasicMaterial({
    color: 0xf5b027,
    wireframe: true,
  });
  const cursorMesh = new Mesh(cursorGeom, cursorMat);
  cursorMesh.visible = false;
  scene.add(cursorMesh);

  // Terrain Maker Hard World Bounds Wireframe Cage (visible when Cosmic Horizon is toggled OFF)
  const worldBoundsMesh = new Mesh(
    new BoxGeometry(64.1, 32.1, 64.1),
    new MeshBasicMaterial({ color: 0xf59e0b, wireframe: true })
  );
  worldBoundsMesh.position.set(32, 16, 32);
  worldBoundsMesh.visible = false;
  scene.add(worldBoundsMesh);

  // 3D RGB Transform Gizmo + Bounding Box on Selected Entity in World Editor
  const gizmoGroup = new Group();
  const selBoxMesh = new Mesh(
    new BoxGeometry(2.8, 2.6, 3.8),
    new MeshBasicMaterial({ color: 0xf5b027, wireframe: true })
  );
  selBoxMesh.position.set(0, 1.3, 0);
  gizmoGroup.add(selBoxMesh);

  const axisXMesh = new Mesh(
    new BoxGeometry(2.8, 0.14, 0.14),
    new MeshBasicMaterial({ color: 0xef4444 })
  );
  axisXMesh.position.set(1.4, 1.5, 0);
  gizmoGroup.add(axisXMesh);

  const axisYMesh = new Mesh(
    new BoxGeometry(0.14, 3.2, 0.14),
    new MeshBasicMaterial({ color: 0x22c55e })
  );
  axisYMesh.position.set(0, 2.9, 0);
  gizmoGroup.add(axisYMesh);

  const axisZMesh = new Mesh(
    new BoxGeometry(0.14, 0.14, 2.8),
    new MeshBasicMaterial({ color: 0x3b82f6 })
  );
  axisZMesh.position.set(0, 1.5, 1.4);
  gizmoGroup.add(axisZMesh);

  scene.add(gizmoGroup);

  // ============================================================================
  // DEDICATED 3D ENTITY BUILDER STAGE (REAL-TIME 3D VOXEL TURNTABLE & GHOST CUBE)
  // ============================================================================
  const builderStageGroup = new Group();
  builderStageGroup.visible = false;
  scene.add(builderStageGroup);

  // Dedicated 3D Stage for the Zero-Dependency Voxel Entity, Vehicle & Character Maker
  const entityMakerStageGroup = new Group();
  entityMakerStageGroup.visible = false;
  scene.add(entityMakerStageGroup);

  // 3D Turntable Pedestal Plate
  const builderPedestalMesh = new Mesh(
    new BoxGeometry(5.2, 0.12, 5.2),
    new MeshLambertMaterial({ color: 0x1e2532 })
  );
  builderPedestalMesh.position.set(0, -0.07, 0);
  builderStageGroup.add(builderPedestalMesh);

  // 3D Turntable Grid Cage Wireframe
  const builderCageMesh = new Mesh(
    new BoxGeometry(2.72, 3.06, 4.08),
    new MeshBasicMaterial({ color: 0x475569, wireframe: true })
  );
  builderCageMesh.position.set(0, 1.53, 0);
  builderStageGroup.add(builderCageMesh);

  // X-Symmetry Mirror Plane Indicator
  const builderSymmetryPlane = new Mesh(
    new BoxGeometry(0.02, 3.1, 4.2),
    new MeshBasicMaterial({
      color: 0xf5b027,
      transparent: true,
      opacity: 0.18,
    })
  );
  builderSymmetryPlane.position.set(0, 1.55, 0);
  builderStageGroup.add(builderSymmetryPlane);

  // Live 3D Sculpted Entity Mesh on Turntable
  const builderModelMesh = new Mesh(new BoxGeometry(1, 1, 1), entityMaterial);
  builderStageGroup.add(builderModelMesh);

  // 3D Face-Normal Ghost Preview Cube (shows exact 3D voxel cell that will be added/carved)
  const builderGhostMat = new MeshBasicMaterial({
    color: 0xf5b027,
    wireframe: true,
  });
  const builderGhostMesh = new Mesh(new BoxGeometry(0.35, 0.35, 0.35), builderGhostMat);
  builderGhostMesh.visible = false;
  builderStageGroup.add(builderGhostMesh);

  // Mirrored X-Symmetry 3D Ghost Preview Cube
  const builderMirrorGhostMesh = new Mesh(
    new BoxGeometry(0.35, 0.35, 0.35),
    new MeshBasicMaterial({ color: 0x38bdf8, wireframe: true })
  );
  builderMirrorGhostMesh.visible = false;
  builderStageGroup.add(builderMirrorGhostMesh);

  // Post-processing composer
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const vignetteMaterial = new ShaderMaterial({
    uniforms: VIGNETTE_POST_SHADER.uniforms,
    vertexShader: VIGNETTE_POST_SHADER.vertexShader,
    fragmentShader: VIGNETTE_POST_SHADER.fragmentShader,
  });
  const vignettePass = new ShaderPass(vignetteMaterial);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(vignettePass);
  composer.addPass(outputPass);

  const profiler = new PerfProfiler();

  // --- Entity 3D Mesh & VoxelModel Geometry Cache ---
  const modelGeometryCache = new Map<string, BufferGeometry>();
  const entityMeshMap = new Map<string, Mesh>();
  const entityMeshFrameKey = new Map<string, string>();

  const getOrBuildModelFrameGeometry = (modelId: string, frameIndex: number): BufferGeometry => {
    const model = gameProject.models[modelId];
    if (!model) return new BoxGeometry(1, 1, 1);
    const safeFrame = Math.max(0, Math.min(model.frames.length - 1, frameIndex));
    const cacheKey = `${modelId}:${safeFrame}`;
    const existing = modelGeometryCache.get(cacheKey);
    if (existing) return existing;
    const geom = buildVoxelModelGeometry(model, safeFrame);
    modelGeometryCache.set(cacheKey, geom);
    return geom;
  };

  const syncBuilderStageMesh = () => {
    const model = gameProject.models[selectedModelId.get()] || gameProject.models.hero_knight;
    if (!model) return;
    const safeFrame = Math.max(0, Math.min(model.frames.length - 1, selectedFrameIdx.get()));
    builderModelMesh.geometry = getOrBuildModelFrameGeometry(model.id, safeFrame);

    const w = model.width * model.voxelSize;
    const h = model.height * model.voxelSize;
    const d = model.depth * model.voxelSize;
    (builderCageMesh.geometry as BufferGeometry).dispose();
    builderCageMesh.geometry = new BoxGeometry(w, h, d);
    builderCageMesh.position.set(0, h * 0.5, 0);

    builderSymmetryPlane.visible = builderMirrorX.get();
    builderSymmetryPlane.position.set(0, h * 0.5, 0);

    const s = model.voxelSize * 1.03;
    (builderGhostMesh.geometry as BufferGeometry).dispose();
    builderGhostMesh.geometry = new BoxGeometry(s, s, s);
    (builderMirrorGhostMesh.geometry as BufferGeometry).dispose();
    builderMirrorGhostMesh.geometry = new BoxGeometry(s, s, s);
  };

  const invalidateModelCache = (modelId: string) => {
    for (const [k, geom] of modelGeometryCache.entries()) {
      if (k.startsWith(`${modelId}:`)) {
        geom.dispose();
        modelGeometryCache.delete(k);
      }
    }
    entityMeshFrameKey.clear();
    syncBuilderStageMesh();
  };

  const syncEntityMeshesAndHud = () => {
    const mode = workspaceMode.get();
    const inEntityMaker = mode === 'builder';
    const inAnimator = mode === 'animator';
    const inBuilderOrAnimator = inEntityMaker || inAnimator;
    const inTerrainMaker = mode === 'terrain';
    chunkBatcher.mesh.visible = !inBuilderOrAnimator;
    waterGroup.visible = !inBuilderOrAnimator;
    entitiesGroup.visible = !inBuilderOrAnimator && !inTerrainMaker;
    entityMakerStageGroup.visible = inEntityMaker;
    builderStageGroup.visible = inAnimator;

    if (inBuilderOrAnimator) {
      gizmoGroup.visible = false;
      cursorMesh.visible = false;
      for (let i = 0; i < gameProject.entities.length; i++) {
        const ent = gameProject.entities[i];
        hud.setMarker({
          id: ent.id,
          label: ent.name,
          sublabel: '',
          worldPosition: new Vector3(0, 0, 0),
          visible: false,
        });
      }
      if (inAnimator) {
        syncBuilderStageMesh();
      }
      return;
    }

    if (inTerrainMaker) {
      gizmoGroup.visible = false;
      for (let i = 0; i < gameProject.entities.length; i++) {
        const ent = gameProject.entities[i];
        hud.setMarker({
          id: ent.id,
          label: ent.name,
          sublabel: '',
          worldPosition: new Vector3(0, 0, 0),
          visible: false,
        });
      }
      return;
    }

    const hudVisible = enableWorldHud.get();
    for (let i = 0; i < gameProject.entities.length; i++) {
      const ent = gameProject.entities[i];
      let mesh = entityMeshMap.get(ent.id);
      if (!mesh) {
        const geom = getOrBuildModelFrameGeometry(ent.modelId, ent.currentFrame);
        mesh = new Mesh(geom, entityMaterial);
        entitiesGroup.add(mesh);
        entityMeshMap.set(ent.id, mesh);
      }

      const desiredKey = `${ent.modelId}:${ent.currentFrame}`;
      if (entityMeshFrameKey.get(ent.id) !== desiredKey) {
        mesh.geometry = getOrBuildModelFrameGeometry(ent.modelId, ent.currentFrame);
        entityMeshFrameKey.set(ent.id, desiredKey);
      }

      mesh.visible = ent.active;
      mesh.position.set(ent.position[0], ent.position[1], ent.position[2]);
      mesh.rotation.y = ent.rotationY;

      let sublabel = 'RAMP +18.5 m/s';
      if (ent.tag === 'player') {
        sublabel = `4x4 RIG · (${Math.round(ent.position[0])}, ${Math.round(ent.position[1])}, ${Math.round(ent.position[2])})`;
      } else if (ent.tag === 'collectible') {
        sublabel = 'BEACON +100 PTS';
      } else if (ent.tag === 'enemy') {
        sublabel = 'HAZARD · CRATER';
      }

      const isSelectedEntity = ent.id === selectedEntityId.get();
      hud.setMarker({
        id: ent.id,
        label: ent.name,
        sublabel,
        worldPosition: new Vector3(ent.position[0], ent.position[1] + 3.2, ent.position[2]),
        visible: hudVisible && ent.active && (isSelectedEntity || isPlaying.get()),
      });
    }

    const sel = gameProject.entities.find((e) => e.id === selectedEntityId.get());
    if (sel) {
      gizmoGroup.visible = !isPlaying.get();
      gizmoGroup.position.set(sel.position[0], sel.position[1], sel.position[2]);
    } else {
      gizmoGroup.visible = false;
    }
  };

  // --- Camera Orbit & Third-Person Follow State ---
  const cameraState = {
    yaw: 0.68,
    pitch: 0.42,
    distance: 32,
    target: new Vector3(32, 13.5, 36.5),
    savedWorldYaw: 0.68,
    savedWorldPitch: 0.42,
    savedWorldDistance: 32,
    savedWorldTarget: new Vector3(32, 13.5, 36.5),
    isDragging: false,
    isPanning: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    pointerMoved: false,
    hoveredVoxel: null as {
      voxel: [number, number, number];
      adjacent: [number, number, number];
    } | null,
    hoveredModelHit: null as ModelVoxelRaycastHit | null,
  };

  let terrainMakerUI: TerrainMakerUI | null = null;
  let terrainSculptingActive = false;
  let entitySculptingActive = false;
  let entityMakerUI: EntityMakerUI | null = null;

  const switchWorkspaceTab = (nextMode: StudioWorkspaceMode) => {
    const prevMode = workspaceMode.get();
    const wasTurntable = prevMode === 'builder' || prevMode === 'animator';
    const nextTurntable = nextMode === 'builder' || nextMode === 'animator';

    if (!wasTurntable && nextTurntable) {
      cameraState.savedWorldYaw = cameraState.yaw;
      cameraState.savedWorldPitch = cameraState.pitch;
      cameraState.savedWorldDistance = cameraState.distance;
      cameraState.savedWorldTarget.copy(cameraState.target);
    }

    if (nextMode === 'builder') {
      cameraState.yaw = 0.72;
      cameraState.pitch = 0.36;
      cameraState.distance = 5.4;
      cameraState.target.set(0, 0.95, 0);
    } else if (nextMode === 'animator') {
      cameraState.yaw = 0.65;
      cameraState.pitch = 0.38;
      cameraState.distance = 7.4;
      cameraState.target.set(0, 1.35, 0);
    } else if (wasTurntable && !nextTurntable) {
      cameraState.yaw = cameraState.savedWorldYaw;
      cameraState.pitch = cameraState.savedWorldPitch;
      cameraState.distance = cameraState.savedWorldDistance;
      cameraState.target.copy(cameraState.savedWorldTarget);
    }

    showApiDrawer.set(false);
    workspaceMode.set(nextMode);
    if (terrainMakerUI) {
      terrainMakerUI.setActive(nextMode === 'terrain');
    }
    if (entityMakerUI) {
      entityMakerUI.setActive(nextMode === 'builder');
    }
    if (nextMode !== 'terrain') {
      cursorMesh.scale.set(1, 1, 1);
      cursorMat.color.setHex(0xf5b027);
      worldBoundsMesh.visible = false;
    } else if (terrainMakerUI) {
      worldBoundsMesh.visible = !terrainMakerUI.generatorConfig.cosmicHorizon;
    }
    if (nextMode === 'builder') {
      scene.background = new Color(0x121417);
      renderer.setClearColor(0x121417, 1);
    }
    syncEntityMeshesAndHud();
    renderScratchFullWorkspace();
    renderBehaviorsFullWorkspace();
    renderBuilder3DOverlays();
    renderBottomScratchPane();
    renderBottomAnimatorPane();
    requestAnimationFrame(() => handleResize());
  };

  // --- Keyboard Input Tracking ---
  const keysDown = new Set<string>();
  const justPressedQueue: string[] = [];

  const onWindowKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const keyLower = e.key.toLowerCase();
    const keyUpper = e.key === ' ' ? 'SPACE' : e.key.toUpperCase();
    if (!keysDown.has(keyLower)) {
      justPressedQueue.push(keyUpper);
    }
    keysDown.add(keyLower);
    if (e.key === ' ' && isPlaying.get()) {
      e.preventDefault();
    }
  };

  const onWindowKeyUp = (e: KeyboardEvent) => {
    keysDown.delete(e.key.toLowerCase());
  };

  window.addEventListener('keydown', onWindowKeyDown);
  window.addEventListener('keyup', onWindowKeyUp);
  scope.addCleanup(() => {
    window.removeEventListener('keydown', onWindowKeyDown);
    window.removeEventListener('keyup', onWindowKeyUp);
  });

  // --- Chunk Mesh Caching & Rebuilding ---
  const batchRecordMap = new Map<number, BatchableChunk>();
  const waterMeshMap = new Map<number, Mesh>();

  const rebuildDirtyChunks = (forceAll = false) => {
    const aoEnabled = enableAO.get();
    const useLambertColors = shaderMode.get() !== 'potato';
    const getVoxelFn = (wx: number, wy: number, wz: number) => world.getVoxel(wx, wy, wz);

    if (forceAll) {
      for (const record of batchRecordMap.values()) {
        record.geometry.dispose();
      }
      batchRecordMap.clear();
      chunkBatcher.clearChunks();

      for (const wm of waterMeshMap.values()) {
        (wm.geometry as BufferGeometry).dispose();
        waterGroup.remove(wm);
      }
      waterMeshMap.clear();
    }

    for (let i = 0; i < chunkCoords.length; i++) {
      const c = chunkCoords[i];
      const isDirty = world.chunkDirty[c.slotIndex] === 1;
      if (!forceAll && !isDirty) continue;

      const opaqueGeom = buildVoxelChunkGeometry({
        getVoxel: getVoxelFn,
        originX: c.originX,
        originY: c.originY,
        originZ: c.originZ,
        sizeX: DEMO_CHUNK_X,
        sizeY: DEMO_CHUNK_Y,
        sizeZ: DEMO_CHUNK_Z,
        bakeAO: aoEnabled,
        palette: VOXL_DEMO_PALETTE,
        transparentPass: false,
        encodeColorInVertices: useLambertColors,
      });

      const existingRecord = batchRecordMap.get(c.slotIndex);
      if (existingRecord) {
        existingRecord.geometry.dispose();
        existingRecord.geometry = opaqueGeom;
        existingRecord.boundingSphere = opaqueGeom.boundingSphere;
        existingRecord.position = { x: c.originX, y: c.originY, z: c.originZ };
        chunkBatcher.markDirty();
      } else {
        const record: BatchableChunk = {
          id: c.chunkId,
          geometry: opaqueGeom,
          boundingSphere: opaqueGeom.boundingSphere,
          position: { x: c.originX, y: c.originY, z: c.originZ },
        };
        batchRecordMap.set(c.slotIndex, record);
        chunkBatcher.addChunk(record);
      }

      const waterGeom = buildVoxelChunkGeometry({
        getVoxel: getVoxelFn,
        originX: c.originX,
        originY: c.originY,
        originZ: c.originZ,
        sizeX: DEMO_CHUNK_X,
        sizeY: DEMO_CHUNK_Y,
        sizeZ: DEMO_CHUNK_Z,
        bakeAO: false,
        palette: VOXL_DEMO_PALETTE,
        transparentPass: true,
        encodeColorInVertices: true,
      });

      const existingWater = waterMeshMap.get(c.slotIndex);
      if (existingWater) {
        (existingWater.geometry as BufferGeometry).dispose();
        waterGroup.remove(existingWater);
        waterMeshMap.delete(c.slotIndex);
      }

      const posAttr = waterGeom.getAttribute('position');
      if (posAttr && posAttr.count > 0) {
        const waterMesh = new Mesh(waterGeom, waterMaterial);
        waterMesh.position.set(c.originX, c.originY, c.originZ);
        waterGroup.add(waterMesh);
        waterMeshMap.set(c.slotIndex, waterMesh);
      } else {
        waterGeom.dispose();
      }

      world.chunkDirty[c.slotIndex] = 0;
    }

    activeVoxelsSignal.set(countSolidVoxels(world));
  };

  const spawnVoxelDebrisBurst = (
    wx: number,
    wy: number,
    wz: number,
    count = 16,
    colorHex = 0xf5b027
  ) => {
    const paletteColors = [colorHex, 0x59a645, 0x8b6243, 0x7e8894, 0xd99b38];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 3.5 + Math.random() * 6.5;
      const vx = Math.cos(angle) * speed;
      const vy = 5.5 + Math.random() * 7.5;
      const vz = Math.sin(angle) * speed;
      const cHex = paletteColors[i % paletteColors.length];
      const slot = world.spawnDebris(
        wx + (Math.random() - 0.5) * 1.4,
        wy + 0.7,
        wz + (Math.random() - 0.5) * 1.4,
        vx,
        vy,
        vz,
        cHex,
        0.42,
        2.4
      );
      if (slot >= 0) {
        world.debrisLifetimes[slot] = 0;
        world.debrisMaxLifetimes[slot] = 2.4;
      }
    }
  };

  const applyBlockEffectsToWorld = (fx: BlockExecutionEffects) => {
    let chunksChanged = false;
    for (let i = 0; i < fx.voxelBlasts.length; i++) {
      const b = fx.voxelBlasts[i];
      applyVoxelBlast(world, Math.floor(b.x), Math.floor(b.y), Math.floor(b.z), b.radius);
      chunksChanged = true;
    }
    for (let i = 0; i < fx.voxelPillars.length; i++) {
      const p = fx.voxelPillars[i];
      const r = Math.round(p.radius);
      const bx = Math.floor(p.x);
      const by = Math.max(2, Math.floor(p.y));
      const bz = Math.floor(p.z);
      for (let dy = 0; dy < p.height; dy++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            placeVoxelAt(world, bx + dx, by + dy, bz + dz, BLOCK.SAND);
          }
        }
      }
      chunksChanged = true;
    }
    if (chunksChanged) {
      rebuildDirtyChunks(false);
    }
    for (let i = 0; i < fx.debrisBursts.length; i++) {
      const d = fx.debrisBursts[i];
      spawnVoxelDebrisBurst(d.x, d.y, d.z, d.count, d.colorHex);
    }
    if (fx.shaderOverride) {
      shaderMode.set(fx.shaderOverride);
    }
    if (fx.bannerMessage) {
      eventBannerSignal.set(fx.bannerMessage);
    }
    scoreSignal.set(gameProject.variables.score);
    crystalsSignal.set(gameProject.variables.crystals);
    energySignal.set(gameProject.variables.energy);
    const hero = gameProject.entities.find((e) => e.tag === 'player');
    if (hero) {
      heroHpSignal.set(Math.round(hero.hp));
    }
    if (fx.triggeredStackIds.length > 0) {
      appendScratchLog(
        `[Executed] ${fx.triggeredStackIds.join(', ')} -> Score: ${gameProject.variables.score}, Crystals: ${gameProject.variables.crystals}`
      );
      logicRefreshTick.set(logicRefreshTick.get() + 1);
    }
  };

  const syncLightingAndShaderState = () => {
    const elevRad = (sunElevation.get() * Math.PI) / 180;
    const azimRad = (sunAzimuth.get() * Math.PI) / 180;
    const dirX = Math.cos(elevRad) * Math.cos(azimRad);
    const dirY = Math.sin(elevRad);
    const dirZ = Math.cos(elevRad) * Math.sin(azimRad);
    const sunDir = new Vector3(dirX, dirY, dirZ).normalize();

    sunLight.position.set(dirX * 80, dirY * 80, dirZ * 80);
    if (potatoMaterial.uniforms.uSunDirection) {
      (potatoMaterial.uniforms.uSunDirection.value as Vector3).copy(sunDir);
    }
    if (potatoMaterial.uniforms.uFogDensity) {
      potatoMaterial.uniforms.uFogDensity.value = enableFog.get() ? 0.0045 : 0.0;
    }

    const mode = shaderMode.get();
    potatoMaterial.wireframe = mode === 'wireframe';
    lambertMaterial.wireframe = mode === 'wireframe';
    const activeMat = mode === 'lambert' ? lambertMaterial : potatoMaterial;
    chunkBatcher.mergedMaterial = activeMat;
    chunkBatcher.mesh.material = activeMat;
  };

  const applyWorldPreset = (presetId: WorldPresetId) => {
    preset.set(presetId);
    chunkCoords = populatePresetWorld(world, presetId);
    resetProjectPlayState(gameProject, world);
    rebuildDirtyChunks(true);
    syncEntityMeshesAndHud();
    scoreSignal.set(gameProject.variables.score);
    crystalsSignal.set(gameProject.variables.crystals);
    energySignal.set(gameProject.variables.energy);
  };

  const togglePlayMode = () => {
    const next = !isPlaying.get();
    if (next && (workspaceMode.get() === 'scratch' || workspaceMode.get() === 'behaviors')) {
      switchWorkspaceTab('scene');
    }
    isPlaying.set(next);
    timelinePlaying.set(next);
    if (next) {
      resetProjectPlayState(gameProject, world);
      for (let i = 0; i < gameProject.entities.length; i++) {
        const ent = gameProject.entities[i];
        const prog = entityCompiledPrograms.get(ent.id);
        if (prog && prog.allHandlers.length > 0) {
          const host = getOrCreateEntityBlockHost(ent);
          host.dt = 1 / 60;
          host.elapsedTime = 0;
          for (let s = 0; s < prog.onStartHandlers.length; s++) {
            prog.onStartHandlers[s].fn(host);
          }
        } else {
          const fx = evaluateEntityBlockStacks(
            ent.blockStacks,
            'onGameStart',
            '',
            ent,
            null,
            gameProject.variables,
            performance.now()
          );
          applyBlockEffectsToWorld(fx);
        }
      }
      eventBannerSignal.set(
        'PLAY LEVEL ACTIVE — WASD / Arrows to Drive Rig, SPACE for Suspension Jump, E for Crater Blast'
      );
    } else {
      resetProjectPlayState(gameProject, world);
      syncEntityMeshesAndHud();
      scoreSignal.set(0);
      crystalsSignal.set(0);
      energySignal.set(100);
      heroHpSignal.set(100);
      eventBannerSignal.set('Editor Mode Restored — Entities reset to level spawn transforms');
    }
    document.documentElement.dataset.playing = isPlaying.get() ? 'true' : 'false';
  };

  const triggerTestCliffImpact = () => {
    if (workspaceMode.get() !== 'scene') {
      switchWorkspaceTab('scene');
    }
    if (!isPlaying.get()) {
      togglePlayMode();
    }
    const hero = gameProject.entities.find((e) => e.tag === 'player');
    const crystal = gameProject.entities.find((e) => e.tag === 'collectible' && e.active);
    if (hero && crystal) {
      hero.position[0] = crystal.position[0];
      hero.position[1] = crystal.position[1];
      hero.position[2] = crystal.position[2];
    }
    justPressedQueue.push('E');
  };

  // Initial build
  rebuildDirtyChunks(true);
  syncLightingAndShaderState();
  syncEntityMeshesAndHud();

  scope.subscribe(enableAO, () => rebuildDirtyChunks(true));
  scope.subscribe(shaderMode, () => {
    syncLightingAndShaderState();
    rebuildDirtyChunks(true);
  });
  scope.subscribe(enableFog, syncLightingAndShaderState);
  scope.subscribe(enableWorldHud, () => syncEntityMeshesAndHud());

  // --- Viewport Resize & 3D Raycast Pointer Interaction (Both World & 3D Entity Builder) ---
  const applyCameraProjection = () => {
    const aspect = Math.max(0.1, camera.aspect);
    if (cameraProjectionMode.get() === 'ortho') {
      const halfH = Math.max(3, cameraState.distance * 0.42);
      const halfW = halfH * aspect;
      camera.projectionMatrix.makeOrthographic(-halfW, halfW, halfH, -halfH, 0.1, 420);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    } else {
      camera.fov = 46;
      camera.updateProjectionMatrix();
    }
  };

  const handleResize = () => {
    const rect = canvasMount.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    camera.aspect = width / height;
    applyCameraProjection();
    renderer.setSize(width, height);
    composer.setSize(width, height);
  };
  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(canvasMount);
  scope.addCleanup(() => resizeObserver.disconnect());
  scope.subscribe(cameraProjectionMode, handleResize);

  const computeMouseRay = (clientX: number, clientY: number) => {
    const rect = renderer.domElement.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    const invProj = camera.projectionMatrix.clone().invert();
    const invView = camera.matrixWorld.clone();
    const nearPoint = new Vector3(ndcX, ndcY, -1).applyMatrix4(invProj).applyMatrix4(invView);
    const farPoint = new Vector3(ndcX, ndcY, 1).applyMatrix4(invProj).applyMatrix4(invView);
    const direction = farPoint.sub(nearPoint).normalize();
    const origin =
      cameraProjectionMode.get() === 'ortho' ? nearPoint : camera.position.clone();
    return { origin, direction };
  };

  const onPointerDown = (e: PointerEvent) => {
    if (workspaceMode.get() === 'terrain' && terrainMakerUI) {
      const consumed = terrainMakerUI.handleViewportPointerDown(e);
      if (consumed) {
        terrainSculptingActive = true;
        cameraState.isDragging = false;
        return;
      }
    }
    if (workspaceMode.get() === 'builder' && entityMakerUI) {
      const consumed = entityMakerUI.handleViewportPointerDown(e);
      if (consumed) {
        entitySculptingActive = true;
        cameraState.isDragging = false;
        return;
      }
    }
    terrainSculptingActive = false;
    entitySculptingActive = false;
    cameraState.isDragging = true;
    cameraState.isPanning = e.button === 2 || e.shiftKey;
    cameraState.downX = e.clientX;
    cameraState.downY = e.clientY;
    cameraState.lastX = e.clientX;
    cameraState.lastY = e.clientY;
    cameraState.pointerMoved = false;
  };

  const onPointerMove = (e: PointerEvent) => {
    const dx = e.clientX - cameraState.lastX;
    const dy = e.clientY - cameraState.lastY;
    if (Math.hypot(e.clientX - cameraState.downX, e.clientY - cameraState.downY) > 4) {
      cameraState.pointerMoved = true;
    }

    if (workspaceMode.get() === 'builder' && entityMakerUI && entitySculptingActive) {
      entityMakerUI.handleViewportPointerMove(e);
      return;
    }

    if (cameraState.isDragging) {
      cameraState.lastX = e.clientX;
      cameraState.lastY = e.clientY;
      const inTurntable = workspaceMode.get() === 'builder' || workspaceMode.get() === 'animator';
      if (cameraState.isPanning) {
        const panScale = inTurntable ? 0.012 : 0.045;
        const right = new Vector3(Math.cos(cameraState.yaw), 0, -Math.sin(cameraState.yaw));
        cameraState.target.addScaledVector(right, -dx * panScale);
        cameraState.target.y = Math.max(-1, Math.min(28, cameraState.target.y + dy * panScale));
      } else {
        cameraState.yaw -= dx * 0.0075;
        cameraState.pitch = Math.max(0.12, Math.min(1.45, cameraState.pitch + dy * 0.0065));
      }
      return;
    }

    if (workspaceMode.get() === 'terrain' && terrainMakerUI) {
      terrainMakerUI.handleViewportPointerMove(e);
      return;
    }

    if (workspaceMode.get() === 'builder' && entityMakerUI) {
      entityMakerUI.handleViewportPointerMove(e);
      return;
    }

    const { origin, direction } = computeMouseRay(e.clientX, e.clientY);

    // 1. REAL-TIME 3D ANIMATOR STAGE RAYCASTING
    if (workspaceMode.get() === 'animator') {
      const model = gameProject.models[selectedModelId.get()] || gameProject.models.hero_knight;
      const frameIdx = Math.max(0, Math.min(model.frames.length - 1, selectedFrameIdx.get()));
      const hit = raycastVoxelModel(
        model,
        frameIdx,
        [0, 0, 0],
        [origin.x, origin.y, origin.z],
        [direction.x, direction.y, direction.z]
      );

      cameraState.hoveredModelHit = hit;
      const bTool = builderTool.get();
      if (hit && bTool !== 'orbit') {
        const targetCell = bTool === 'add' && !hit.isBaseplate ? hit.adjacent : hit.voxel;
        const inBounds =
          targetCell[0] >= 0 &&
          targetCell[0] < model.width &&
          targetCell[1] >= 0 &&
          targetCell[1] < model.height &&
          targetCell[2] >= 0 &&
          targetCell[2] < model.depth;

        if (inBounds) {
          const center = getModelVoxelWorldCenter(
            model,
            [0, 0, 0],
            targetCell[0],
            targetCell[1],
            targetCell[2]
          );
          builderGhostMesh.visible = true;
          builderGhostMesh.position.set(center[0], center[1], center[2]);
          builderGhostMat.color.setHex(
            bTool === 'carve'
              ? 0xef4444
              : parseInt(
                  (MODEL_VOXEL_PALETTE[selectedModelColor.get()]?.hex || '#f5b027').slice(1),
                  16
                )
          );

          if (builderMirrorX.get()) {
            const mx = model.width - 1 - targetCell[0];
            if (mx !== targetCell[0]) {
              const mCenter = getModelVoxelWorldCenter(
                model,
                [0, 0, 0],
                mx,
                targetCell[1],
                targetCell[2]
              );
              builderMirrorGhostMesh.visible = true;
              builderMirrorGhostMesh.position.set(mCenter[0], mCenter[1], mCenter[2]);
            } else {
              builderMirrorGhostMesh.visible = false;
            }
          } else {
            builderMirrorGhostMesh.visible = false;
          }

          builderHoveredCell.set(
            `3D Cell (${targetCell[0]}, ${targetCell[1]}, ${targetCell[2]}) · Normal (${hit.normal[0]}, ${hit.normal[1]}, ${hit.normal[2]})`
          );
        } else {
          builderGhostMesh.visible = false;
          builderMirrorGhostMesh.visible = false;
          builderHoveredCell.set('Out of 3D Cage Bounds');
        }
      } else {
        builderGhostMesh.visible = false;
        builderMirrorGhostMesh.visible = false;
        builderHoveredCell.set('Point at 3D Voxel Face');
      }
      return;
    }

    // 2. REAL-TIME 3D WORLD EDITOR RAYCASTING
    const hit = raycastVoxels(
      origin,
      direction,
      115,
      (wx, wy, wz) => world.getVoxel(wx, wy, wz),
      (id) => id !== 0 && id !== BLOCK.WATER
    );

    if (hit) {
      const voxelPos: [number, number, number] = [hit.wx, hit.wy, hit.wz];
      const adjacentPos: [number, number, number] = [
        hit.wx + hit.normalX,
        hit.wy + hit.normalY,
        hit.wz + hit.normalZ,
      ];
      cameraState.hoveredVoxel = {
        voxel: voxelPos,
        adjacent: adjacentPos,
      };
      cursorMesh.visible = true;
      const mode = toolMode.get();
      const targetPos = mode === 'place' || mode === 'moveEntity' ? adjacentPos : voxelPos;
      cursorMesh.position.set(targetPos[0] + 0.5, targetPos[1] + 0.5, targetPos[2] + 0.5);
      hoveredVoxelSignal.set(`(${voxelPos[0]}, ${voxelPos[1]}, ${voxelPos[2]})`);
    } else {
      cameraState.hoveredVoxel = null;
      cursorMesh.visible = false;
      hoveredVoxelSignal.set('None');
    }
  };

  const pushModelUndoSnapshot = (modelId: string, frameIdx: number) => {
    const model = gameProject.models[modelId];
    if (!model) return;
    modelUndoStack.push({
      modelId,
      frameIdx,
      data: cloneModelFrameData(model, frameIdx),
    });
    if (modelUndoStack.length > 40) modelUndoStack.shift();
    modelRedoStack.length = 0;
  };

  const performModelUndo = () => {
    const entry = modelUndoStack.pop();
    if (!entry) return;
    const model = gameProject.models[entry.modelId];
    if (!model) return;
    modelRedoStack.push({
      modelId: entry.modelId,
      frameIdx: entry.frameIdx,
      data: cloneModelFrameData(model, entry.frameIdx),
    });
    model.frames[entry.frameIdx].set(entry.data);
    invalidateModelCache(model.id);
    renderBuilder3DOverlays();
  };

  const performModelRedo = () => {
    const entry = modelRedoStack.pop();
    if (!entry) return;
    const model = gameProject.models[entry.modelId];
    if (!model) return;
    modelUndoStack.push({
      modelId: entry.modelId,
      frameIdx: entry.frameIdx,
      data: cloneModelFrameData(model, entry.frameIdx),
    });
    model.frames[entry.frameIdx].set(entry.data);
    invalidateModelCache(model.id);
    renderBuilder3DOverlays();
  };

  const onPointerUp = (e: PointerEvent) => {
    if (workspaceMode.get() === 'terrain' && terrainMakerUI && terrainSculptingActive) {
      terrainSculptingActive = false;
      terrainMakerUI.handleViewportPointerUp(e);
      return;
    }
    if (workspaceMode.get() === 'builder' && entityMakerUI && entitySculptingActive) {
      entitySculptingActive = false;
      entityMakerUI.handleViewportPointerUp(e);
      return;
    }
    const wasClick = !cameraState.pointerMoved && (e.button === 0 || e.button === 2);
    cameraState.isDragging = false;
    if (!wasClick) return;

    // 1. ZERO-DEPENDENCY VOXEL ENTITY MAKER RIGHT-CLICK QUICK ERASE
    if (workspaceMode.get() === 'builder' && entityMakerUI) {
      entityMakerUI.handleViewportClick(e);
      return;
    }

    // 2. REAL-TIME 3D ANIMATOR CLICK
    if (workspaceMode.get() === 'animator') {
      const bTool = builderTool.get();
      if (bTool === 'orbit') return;

      const model = gameProject.models[selectedModelId.get()] || gameProject.models.hero_knight;
      const frameIdx = Math.max(0, Math.min(model.frames.length - 1, selectedFrameIdx.get()));
      const { origin, direction } = computeMouseRay(e.clientX, e.clientY);
      const hit =
        raycastVoxelModel(
          model,
          frameIdx,
          [0, 0, 0],
          [origin.x, origin.y, origin.z],
          [direction.x, direction.y, direction.z]
        ) || cameraState.hoveredModelHit;
      if (!hit) return;

      const isRightOrCarve = e.button === 2 || e.shiftKey || bTool === 'carve';

      if (isRightOrCarve) {
        if (!hit.isBaseplate) {
          pushModelUndoSnapshot(model.id, frameIdx);
          setModelVoxelSymmetric(
            model,
            frameIdx,
            hit.voxel[0],
            hit.voxel[1],
            hit.voxel[2],
            0,
            builderMirrorX.get()
          );
          invalidateModelCache(model.id);
          renderBuilder3DOverlays();
        }
      } else if (bTool === 'paint') {
        if (!hit.isBaseplate) {
          pushModelUndoSnapshot(model.id, frameIdx);
          setModelVoxelSymmetric(
            model,
            frameIdx,
            hit.voxel[0],
            hit.voxel[1],
            hit.voxel[2],
            selectedModelColor.get(),
            builderMirrorX.get()
          );
          invalidateModelCache(model.id);
          renderBuilder3DOverlays();
        }
      } else if (bTool === 'add') {
        const target = hit.isBaseplate ? hit.voxel : hit.adjacent;
        if (
          target[0] >= 0 &&
          target[0] < model.width &&
          target[1] >= 0 &&
          target[1] < model.height &&
          target[2] >= 0 &&
          target[2] < model.depth
        ) {
          pushModelUndoSnapshot(model.id, frameIdx);
          setModelVoxelSymmetric(
            model,
            frameIdx,
            target[0],
            target[1],
            target[2],
            selectedModelColor.get(),
            builderMirrorX.get()
          );
          invalidateModelCache(model.id);
          renderBuilder3DOverlays();
        }
      }
      return;
    }

    // 2. REAL-TIME 3D WORLD EDITOR CLICK -> SELECT ENTITY OR SCULPT 3D TERRAIN
    if (e.button !== 0) return;

    const { origin, direction } = computeMouseRay(e.clientX, e.clientY);
    const mode = toolMode.get();

    // Check if user clicked on a 3D entity in Orbit mode to select it directly in 3D space
    if (mode === 'orbit') {
      let closestEnt: VoxlGameEntity | null = null;
      let closestDist = Infinity;
      for (let i = 0; i < gameProject.entities.length; i++) {
        const ent = gameProject.entities[i];
        if (!ent.active) continue;
        const center = new Vector3(ent.position[0], ent.position[1] + 1.1, ent.position[2]);
        const toEnt = center.clone().sub(origin);
        const proj = toEnt.dot(direction);
        if (proj > 0) {
          const perpSq = toEnt.lengthSq() - proj * proj;
          if (perpSq <= 2.4 && proj < closestDist) {
            closestDist = proj;
            closestEnt = ent;
          }
        }
      }
      if (closestEnt) {
        selectedEntityId.set(closestEnt.id);
        selectedModelId.set(closestEnt.modelId);
        activeScratchStackIdx.set(0);
        syncEntityMeshesAndHud();
        renderHierarchyTree();
        renderRightInspector();
        renderBottomScratchPane();
        eventBannerSignal.set(`Selected 3D Entity: ${closestEnt.name}`);
        return;
      }
    }

    if (mode === 'orbit') return;

    if (!cameraState.hoveredVoxel) {
      const worldHit = raycastVoxels(
        origin,
        direction,
        115,
        (wx, wy, wz) => world.getVoxel(wx, wy, wz),
        (id) => id !== 0 && id !== BLOCK.WATER
      );
      if (worldHit) {
        cameraState.hoveredVoxel = {
          voxel: [worldHit.wx, worldHit.wy, worldHit.wz],
          adjacent: [
            worldHit.wx + worldHit.normalX,
            worldHit.wy + worldHit.normalY,
            worldHit.wz + worldHit.normalZ,
          ],
        };
      }
    }
    if (!cameraState.hoveredVoxel) return;

    const { voxel, adjacent } = cameraState.hoveredVoxel;
    if (mode === 'place') {
      placeVoxelAt(world, adjacent[0], adjacent[1], adjacent[2], selectedMaterial.get());
      spawnVoxelDebrisBurst(adjacent[0] + 0.5, adjacent[1] + 0.5, adjacent[2] + 0.5, 5, 0xf5b027);
      rebuildDirtyChunks(false);
    } else if (mode === 'carve') {
      carveVoxelAt(world, voxel[0], voxel[1], voxel[2]);
      rebuildDirtyChunks(false);
    } else if (mode === 'blast') {
      applyVoxelBlast(world, voxel[0], voxel[1], voxel[2], 3.5);
      spawnVoxelDebrisBurst(voxel[0] + 0.5, voxel[1] + 0.5, voxel[2] + 0.5, 22, 0xf43f5e);
      rebuildDirtyChunks(false);
    } else if (mode === 'moveEntity') {
      const sel = gameProject.entities.find((ent) => ent.id === selectedEntityId.get());
      if (sel) {
        sel.position[0] = adjacent[0] + 0.5;
        sel.position[1] = adjacent[1];
        sel.position[2] = adjacent[2] + 0.5;
        sel.spawnPosition[0] = sel.position[0];
        sel.spawnPosition[1] = sel.position[1];
        sel.spawnPosition[2] = sel.position[2];
        syncEntityMeshesAndHud();
        eventBannerSignal.set(
          `Moved ${sel.name} to 3D World (${Math.round(sel.position[0])}, ${Math.round(sel.position[1])}, ${Math.round(sel.position[2])})`
        );
      }
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const inTurntable = workspaceMode.get() === 'builder' || workspaceMode.get() === 'animator';
    const minDist = inTurntable ? 3.2 : 12;
    const maxDist = inTurntable ? 18 : 95;
    const step = inTurntable ? 0.008 : 0.035;
    cameraState.distance = Math.max(minDist, Math.min(maxDist, cameraState.distance + e.deltaY * step));
  };

  const onContextMenu = (e: MouseEvent) => e.preventDefault();

  const domCanvas = renderer.domElement;
  domCanvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  domCanvas.addEventListener('wheel', onWheel, { passive: false });
  domCanvas.addEventListener('contextmenu', onContextMenu);

  scope.addCleanup(() => {
    domCanvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    domCanvas.removeEventListener('wheel', onWheel);
    domCanvas.removeEventListener('contextmenu', onContextMenu);
  });

  // ============================================================================
  // DYNAMIC UI MOUNTS
  // ============================================================================
  const hierarchyTreeMount = el('div', { className: 'voxl-tree-list' });
  const assetLibraryMount = el('div', { className: 'voxl-asset-section' });
  const rightInspectorMount = el('div', { className: 'voxl-inspector-scroll' });
  const bottomScratchMount = el('div', { className: 'voxl-bottom-pane' });
  const bottomAnimatorMount = el('div', { className: 'voxl-bottom-pane' });

  // Full-Screen Dedicated Workspace Mounts
  const builderLeftOverlayMount = el('div', {
    className: 'voxl-builder-overlay-left',
  });
  const builderRightOverlayMount = el('div', {
    className: 'voxl-builder-overlay-right',
  });

  // Zero-Dependency Voxel Entity, Vehicle & Character Maker Overlay Mount
  const entityMakerMount = el('div', {
    className: createComputed(
      () =>
        workspaceMode.get() === 'builder'
          ? 'voxl-entity-maker-mount active'
          : 'voxl-entity-maker-mount',
      [workspaceMode]
    ),
  });

  const scratchFullscreenMount = el('div', {
    className: createComputed(
      () =>
        workspaceMode.get() === 'scratch'
          ? 'voxl-fullscreen-workspace active'
          : 'voxl-fullscreen-workspace',
      [workspaceMode]
    ),
  });

  const behaviorsFullscreenMount = el('div', {
    className: createComputed(
      () =>
        workspaceMode.get() === 'behaviors'
          ? 'voxl-fullscreen-workspace active'
          : 'voxl-fullscreen-workspace',
      [workspaceMode]
    ),
  });

  // Zero-Dependency Voxel Terrain & World Maker Overlay Mount (100% Maximized 3D Viewport)
  const terrainMakerMount = el('div', {
    className: createComputed(
      () =>
        workspaceMode.get() === 'terrain'
          ? 'voxl-terrain-maker-mount active'
          : 'voxl-terrain-maker-mount',
      [workspaceMode]
    ),
  });

  terrainMakerUI = new TerrainMakerUI(terrainMakerMount, {
    world,
    remeshDirtyChunks: (forceAll = false) => {
      rebuildDirtyChunks(forceAll);
    },
    computeCameraRay: (clientX: number, clientY: number) => computeMouseRay(clientX, clientY),
    updateBrushWireframeCursor: (info: BrushCursorWireframeInfo) => {
      if (workspaceMode.get() !== 'terrain') return;
      cursorMesh.visible = info.visible;
      if (info.visible) {
        cursorMesh.position.set(info.centerX, info.centerY, info.centerZ);
        cursorMesh.scale.set(
          Math.max(1, info.sizeX),
          Math.max(1, info.sizeY),
          Math.max(1, info.sizeZ)
        );
        cursorMat.color.setHex(info.colorHex);
      }
    },
    setCosmicHorizonMode: (cosmicHorizon: boolean) => {
      worldBoundsMesh.visible = workspaceMode.get() === 'terrain' && !cosmicHorizon;
      enableFog.set(cosmicHorizon);
      const bgHex = cosmicHorizon ? 0x162030 : 0x121417;
      scene.background = new Color(bgHex);
      renderer.setClearColor(bgHex, 1);
    },
    onStatusMessage: (msg: string) => {
      eventBannerSignal.set(msg);
    },
  });
  scope.addCleanup(() => {
    terrainMakerUI?.destroy();
  });

  // Stores lossless multi-part VoxelEntityAssets keyed by project modelId
  const entityAssetsByModelId = new Map<string, VoxelEntityAsset>();

  const cloneEntityAssetSnapshot = (asset: VoxelEntityAsset): VoxelEntityAsset => ({
    ...asset,
    parts: asset.parts.map((p) => {
      const voxels = new Uint8Array(p.voxels.length);
      voxels.set(p.voxels);
      return {
        ...p,
        voxels,
        offset: [p.offset[0], p.offset[1], p.offset[2]],
        pivot: [p.pivot[0], p.pivot[1], p.pivot[2]],
        restRotation: [p.restRotation[0], p.restRotation[1], p.restRotation[2]],
      };
    }),
    animations: asset.animations.map((a) => ({
      ...a,
      keyframes: a.keyframes.map((kf) => ({
        frame: kf.frame,
        parts: Object.fromEntries(
          Object.entries(kf.parts).map(([k, v]) => [
            k,
            { rot: [v.rot[0], v.rot[1], v.rot[2]], pos: [v.pos[0], v.pos[1], v.pos[2]] },
          ])
        ),
      })),
    })),
    behaviors: asset.behaviors.map((b) => ({
      ...b,
      linkedPartIds: [...b.linkedPartIds],
      params: { ...b.params },
    })),
  });

  const openModelInEntityMaker = (modelId: string) => {
    if (!entityMakerUI) return;
    const existingAsset = entityAssetsByModelId.get(modelId);
    if (existingAsset) {
      entityMakerUI.loadEntityAsset(
        cloneEntityAssetSnapshot(existingAsset),
        `Editing "${existingAsset.name}" from Project Library`
      );
    } else {
      const worldModel = gameProject.models[modelId];
      if (worldModel) {
        const converted = createEntityAssetFromVoxelModel(worldModel);
        entityAssetsByModelId.set(modelId, cloneEntityAssetSnapshot(converted));
        entityMakerUI.loadEntityAsset(
          converted,
          `Opened "${worldModel.name}" in Entity Maker — sculpt & click Apply/Save!`
        );
      }
    }
    switchWorkspaceTab('builder');
  };

  const spawnEntityFromModel = (modelId: string, customName?: string, sourceAsset?: VoxelEntityAsset) => {
    const mod = gameProject.models[modelId];
    if (!mod) return;
    const hero = gameProject.entities.find((e) => e.tag === 'player') || gameProject.entities[0];
    const existingCustomCount = gameProject.entities.length;
    const angle = existingCustomCount * 1.15;
    const spawnX = Math.max(
      4,
      Math.min(58, (hero ? hero.position[0] : 31.5) + Math.cos(angle) * 4.5)
    );
    const spawnZ = Math.max(
      4,
      Math.min(58, (hero ? hero.position[2] : 37.5) + Math.sin(angle) * 4.5)
    );
    const groundY = sampleTerrainGroundHeight(world, spawnX, spawnZ, 28);

    const behaviors = [];
    if (sourceAsset) {
      for (let i = 0; i < sourceAsset.behaviors.length; i++) {
        const eb = sourceAsset.behaviors[i];
        if (!eb.enabled) continue;
        if (eb.type === 'character_controller') {
          const b = createBehaviorInstance('platformer');
          b.params.moveSpeed = Number(eb.params.moveSpeed ?? 8);
          b.params.jumpImpulse = Number(eb.params.jumpImpulse ?? 11);
          behaviors.push(b);
        } else if (eb.type === 'wheel_suspension_4x4') {
          const b = createBehaviorInstance('topDown');
          b.params.moveSpeed = Number(eb.params.maxSpeed ?? 12);
          behaviors.push(b);
        } else if (eb.type === 'buoyancy_float') {
          behaviors.push(createBehaviorInstance('hover'));
        } else if (eb.type === 'destructible_split') {
          behaviors.push(createBehaviorInstance('debrisOnDestroy'));
        } else if (eb.type === 'animation_player') {
          const b = createBehaviorInstance('animationPlayer');
          b.clipId = String(eb.params.clipId || sourceAsset.animations[0]?.id || '');
          b.params.speed = Number(eb.params.speed ?? 1.0);
          const trig = String(eb.params.trigger || 'always');
          b.params.triggerMode = trig === 'moving' ? 1 : trig === 'jump' ? 2 : trig === 'key_e' ? 3 : 0;
          behaviors.push(b);
        }
      }
    }
    if (behaviors.length === 0) {
      if (mod.clips && Object.keys(mod.clips).length > 0) {
        const animBeh = createBehaviorInstance('animationPlayer');
        animBeh.clipId = Object.keys(mod.clips)[0];
        behaviors.push(animBeh);
      }
      behaviors.push(createBehaviorInstance('debrisOnDestroy'));
    }

    const newEnt: VoxlGameEntity = {
      id: `ent_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`,
      name: customName || mod.name,
      tag: sourceAsset?.category === 'character' ? 'enemy' : 'prop',
      modelId: mod.id,
      position: [spawnX, groundY, spawnZ],
      spawnPosition: [spawnX, groundY, spawnZ],
      velocity: [0, 0, 0],
      rotationY: 0,
      hp: 100,
      maxHp: 100,
      grounded: true,
      active: true,
      collisionRadius: Math.max(0.85, Math.min(2.2, Math.max(mod.width, mod.depth) * mod.voxelSize * 0.5)),
      currentFrame: 0,
      animTime: 0,
      behaviors,
      blockStacks: [],
      lastCollisionByEntityId: {},
    };

    gameProject.entities.push(newEnt);
    getOrCreateEntityBlockGraph(newEnt);
    selectedEntityId.set(newEnt.id);
    selectedModelId.set(mod.id);
    activeScratchStackIdx.set(0);
    syncEntityMeshesAndHud();
    renderHierarchyTree();
    renderAssetLibrary();
    renderRightInspector();
    renderBottomScratchPane();
    renderScratchFullWorkspace();
    renderBehaviorsFullWorkspace();
    renderBuilder3DOverlays();
    switchWorkspaceTab('scene');
    cameraState.target.set(spawnX, groundY + 1.2, spawnZ);
    eventBannerSignal.set(`Spawned "${newEnt.name}" into World at (${spawnX.toFixed(1)}, ${groundY.toFixed(1)}, ${spawnZ.toFixed(1)})!`);
  };

  const syncEntityAssetIntoProject = (asset: VoxelEntityAsset, action: EntitySyncAction) => {
    const modelId = asset.id;
    const snapshot = cloneEntityAssetSnapshot(asset);
    entityAssetsByModelId.set(modelId, snapshot);

    const baked = bakeEntityAssetToVoxelModel(snapshot, modelId);
    gameProject.models[modelId] = baked;
    invalidateModelCache(modelId);
    selectedModelId.set(modelId);

    if (action === 'spawn_new') {
      spawnEntityFromModel(modelId, snapshot.name, snapshot);
      return;
    }

    if (action === 'apply_selected') {
      const targetEnt = getSelectedEntity();
      targetEnt.modelId = modelId;
      // Refresh meshes immediately & switch to World so user sees the updated 3D model live!
      syncEntityMeshesAndHud();
      renderHierarchyTree();
      renderAssetLibrary();
      renderRightInspector();
      renderBuilder3DOverlays();
      switchWorkspaceTab('scene');
      eventBannerSignal.set(`Applied "${snapshot.name}" onto "${targetEnt.name}" in World!`);
      return;
    }

    // 'save': save to Asset Library & refresh any entities already using this modelId
    syncEntityMeshesAndHud();
    renderAssetLibrary();
    renderRightInspector();
    renderBuilder3DOverlays();
    eventBannerSignal.set(`Saved "${snapshot.name}" to Project Asset Library!`);
  };

  const getSelectedEntity = (): VoxlGameEntity => {
    return (
      gameProject.entities.find((e) => e.id === selectedEntityId.get()) || gameProject.entities[0]
    );
  };

  entityMakerUI = new EntityMakerUI(entityMakerMount, {
    stageGroup: entityMakerStageGroup,
    world,
    computeCameraRay: (clientX: number, clientY: number) => computeMouseRay(clientX, clientY),
    getKeysDown: () => keysDown,
    onStatusMessage: (msg: string) => {
      eventBannerSignal.set(msg);
    },
    onEntitySyncedToWorld: (asset: VoxelEntityAsset, action: EntitySyncAction) => {
      syncEntityAssetIntoProject(asset, action);
    },
    getSelectedWorldEntityName: () => {
      const sel = getSelectedEntity();
      return sel ? sel.name : 'Selected Entity';
    },
  });
  scope.addCleanup(() => {
    entityMakerUI?.destroy();
  });

  const exportModalUI = new ExportModalUI({
    getProjectName: () => gameProject.name || 'Voxl Canyon Rally',
    getWorld: () => world,
    getPalette: () => {
      const pal: Record<number, number> = {};
      for (const [k, entry] of Object.entries(VOXL_DEMO_PALETTE)) {
        pal[Number(k)] = entry.color;
      }
      return pal;
    },
    getGameProject: () => gameProject,
    getEntityAssets: () => {
      const byId = new Map<string, VoxelEntityAsset>();
      for (const [k, v] of entityAssetsByModelId.entries()) {
        byId.set(k, v);
      }
      if (entityMakerUI) {
        byId.set(entityMakerUI.entity.id, entityMakerUI.entity);
      }
      return Array.from(byId.values());
    },
    getScratchGraphs: () => {
      const out: Record<string, BlockWorkspaceGraph> = {};
      for (const ent of gameProject.entities) {
        const g = entityBlockGraphs.get(ent.id);
        if (g && Object.keys(g.blocks).length > 0) {
          out[ent.id] = g;
        }
      }
      return out;
    },
    getDefaultRenderSettings: () => ({
      webgpuEnabled: false,
      gpuComputeParticles: false,
      potatoAutoFps: shaderMode.get() === 'potato',
      cameraProjection: cameraProjectionMode.get() === 'ortho' ? 'ortho' : 'perspective',
      activeShaders: [],
      lightTypes: ['ambient', 'directional'],
      terrainFloodFillCollapse: gameProject.entities.some((e) =>
        e.behaviors.some((b) => b.enabled && b.type === 'debrisOnDestroy')
      ),
      debrisParticlesEnabled: true,
    }),
    onStatusMessage: (msg: string) => {
      eventBannerSignal.set(msg);
    },
  });
  scope.addCleanup(() => {
    exportModalUI.destroy();
  });

  // Standalone Theme Showcase Overlay (accessible anytime via [ THEME KIT ])
  let themeShowcaseCleanup: (() => void) | null = null;
  let themeShowcaseHost: HTMLDivElement | null = null;
  const closeThemeShowcase = () => {
    if (themeShowcaseCleanup) {
      themeShowcaseCleanup();
      themeShowcaseCleanup = null;
    }
    if (themeShowcaseHost) {
      themeShowcaseHost.remove();
      themeShowcaseHost = null;
    }
  };
  const openThemeShowcase = () => {
    if (themeShowcaseHost) {
      closeThemeShowcase();
      return;
    }
    themeShowcaseHost = document.createElement('div');
    themeShowcaseHost.style.position = 'fixed';
    themeShowcaseHost.style.inset = '0';
    themeShowcaseHost.style.zIndex = '240';
    themeShowcaseHost.style.overflow = 'auto';
    themeShowcaseHost.style.backgroundColor = 'var(--vx-bg-canvas)';
    document.body.appendChild(themeShowcaseHost);
    themeShowcaseCleanup = mountThemeShowcase(themeShowcaseHost, {
      onBackToStudio: closeThemeShowcase,
    });
  };
  scope.addCleanup(closeThemeShowcase);

  // --- 1. Left Sidebar: Hierarchy Tree + Asset Manager / Library ---
  const renderHierarchyTree = () => {
    hierarchyTreeMount.replaceChildren();

    for (let i = 0; i < gameProject.entities.length; i++) {
      const ent = gameProject.entities[i];
      const isSelected = ent.id === selectedEntityId.get();

      const item = el(
        'div',
        {
          className: isSelected ? 'voxl-tree-item active' : 'voxl-tree-item',
          onClick: () => {
            selectedEntityId.set(ent.id);
            selectedModelId.set(ent.modelId);
            activeScratchStackIdx.set(0);
            syncEntityMeshesAndHud();
            renderHierarchyTree();
            renderRightInspector();
            renderBottomScratchPane();
            renderScratchFullWorkspace();
            renderBehaviorsFullWorkspace();
            renderBuilder3DOverlays();
          },
        },
        [
          el('div', { className: 'voxl-tree-item-left' }, [
            createSvgIcon(isSelected ? 'chevronDown' : 'chevronRight', 12),
            createSvgIcon('cube', 13),
            el('span', { className: 'truncate' }, ent.name),
          ]),
          el('span', { className: 'voxl-muted-sm font-mono-num' }, `${ent.behaviors.length}B`),
        ]
      );
      hierarchyTreeMount.appendChild(item);

      if (isSelected) {
        const subNodes =
          ent.tag === 'player'
            ? ['Suspension (4x4)', 'Cliff Collider', 'Water Volume Sensor']
            : ent.behaviors.map((b) => BEHAVIOR_CATALOG[b.type].title);
        for (let s = 0; s < subNodes.length; s++) {
          hierarchyTreeMount.appendChild(
            el('div', { className: 'voxl-tree-subitem' }, [
              createSvgIcon('sliders', 11),
              el('span', { className: 'truncate' }, subNodes[s]),
            ])
          );
        }
      }
    }
  };

  const renderAssetLibrary = () => {
    assetLibraryMount.replaceChildren();

    assetLibraryMount.appendChild(
      el('div', { className: 'voxl-row-gap', style: { marginBottom: '0.45rem' } }, [
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: () => {
              entityMakerUI?.loadEntityPreset('blank');
              switchWorkspaceTab('builder');
            },
          },
          '+ New Model'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: () => openModelInEntityMaker(selectedModelId.get()),
          },
          'Edit Active'
        ),
      ])
    );

    const grid = el('div', { className: 'voxl-asset-grid' });
    const modelsList = Object.values(gameProject.models);
    for (let m = 0; m < modelsList.length; m++) {
      const mod = modelsList[m];
      const isActive = selectedModelId.get() === mod.id;
      const isVehicle = mod.id === 'hero_knight' || mod.id.includes('truck');

      grid.appendChild(
        el(
          'div',
          {
            className: isActive ? 'voxl-asset-card active' : 'voxl-asset-card',
            onClick: () => {
              selectedModelId.set(mod.id);
              selectedFrameIdx.set(0);
              const ent = getSelectedEntity();
              ent.modelId = mod.id;
              syncEntityMeshesAndHud();
              renderAssetLibrary();
              renderRightInspector();
              renderBuilder3DOverlays();
              eventBannerSignal.set(`Swapped "${ent.name}" model to "${mod.name}"`);
            },
          },
          [
            el('div', { className: 'voxl-asset-thumb' }, [
              createSvgIcon(isVehicle ? 'truck' : 'cube', 22),
            ]),
            el('div', { className: 'voxl-asset-name truncate' }, mod.name),
            el('div', { className: 'voxl-asset-card-actions' }, [
              el(
                'button',
                {
                  type: 'button',
                  className: 'voxl-asset-mini-btn amber',
                  title: `Spawn new ${mod.name} entity in World`,
                  onClick: (e) => {
                    e.stopPropagation();
                    spawnEntityFromModel(mod.id, mod.name, entityAssetsByModelId.get(mod.id));
                  },
                },
                'Spawn'
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: 'voxl-asset-mini-btn',
                  title: `Edit ${mod.name} in Entity Maker`,
                  onClick: (e) => {
                    e.stopPropagation();
                    openModelInEntityMaker(mod.id);
                  },
                },
                'Edit'
              ),
            ]),
          ]
        )
      );
    }

    assetLibraryMount.appendChild(grid);
  };

  // --- 2. Right Sidebar in World Editor: Quick Inspector ---
  const renderRightInspector = () => {
    rightInspectorMount.replaceChildren();
    const ent = getSelectedEntity();

    const entitySelect = el(
      'select',
      {
        className: 'voxl-select',
        ariaLabel: 'Inspect Scene Entity',
        onChange: (e) => {
          const nextId = (e.target as HTMLSelectElement).value;
          selectedEntityId.set(nextId);
          const nextEnt = getSelectedEntity();
          selectedModelId.set(nextEnt.modelId);
          activeScratchStackIdx.set(0);
          syncEntityMeshesAndHud();
          renderHierarchyTree();
          renderRightInspector();
          renderBottomScratchPane();
        },
      },
      gameProject.entities.map((item) =>
        el(
          'option',
          { value: item.id, selected: item.id === ent.id },
          `${item.name} (${item.tag.toUpperCase()})`
        )
      )
    );

    rightInspectorMount.appendChild(
      el('div', { className: 'voxl-entity-selector-bar' }, [
        createSvgIcon('cube', 15),
        entitySelect,
      ])
    );

    // Direct Model Picker for the selected entity (swap any custom or preset voxel model)
    const modelSelect = el(
      'select',
      {
        className: 'voxl-select',
        ariaLabel: 'Assigned Voxel Model',
        onChange: (e) => {
          const nextModelId = (e.target as HTMLSelectElement).value;
          ent.modelId = nextModelId;
          selectedModelId.set(nextModelId);
          syncEntityMeshesAndHud();
          renderAssetLibrary();
          renderBuilder3DOverlays();
          eventBannerSignal.set(`Assigned model "${gameProject.models[nextModelId]?.name || nextModelId}" to "${ent.name}"`);
        },
      },
      Object.values(gameProject.models).map((m) =>
        el('option', { value: m.id, selected: m.id === ent.modelId }, m.name)
      )
    );

    rightInspectorMount.appendChild(
      el('div', { className: 'voxl-entity-selector-bar', style: { marginBottom: '0.45rem' } }, [
        el('span', { className: 'voxl-muted-sm' }, 'Model'),
        modelSelect,
      ])
    );

    // Quick Action Buttons to jump straight to full-screen dedicated workspaces
    rightInspectorMount.appendChild(
      el('div', { className: 'voxl-row-gap', style: { marginBottom: '0.6rem' } }, [
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: () => openModelInEntityMaker(ent.modelId),
          },
          'Edit Model in Entity Maker'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: () => switchWorkspaceTab('behaviors'),
          },
          'Full Behaviors Tab'
        ),
      ])
    );

    // Render attached Behavior Cards
    for (let b = 0; b < ent.behaviors.length; b++) {
      const beh = ent.behaviors[b];
      const meta = BEHAVIOR_CATALOG[beh.type];
      const paramEntries = Object.entries(meta.paramLabels);

      const paramRows = paramEntries.map(([paramKey, def]) => {
        const defaultVal = meta.defaultParams[paramKey] ?? def.min;
        const currentVal = beh.params[paramKey] ?? defaultVal;
        const valDisplay = el(
          'span',
          { className: 'voxl-stepper-val' },
          `${Number(currentVal.toFixed(2))}`
        );

        const updateParam = (nextVal: number) => {
          const clamped = Math.max(def.min, Math.min(def.max, nextVal));
          beh.params[paramKey] = clamped;
          valDisplay.textContent = `${Number(clamped.toFixed(2))}`;
          sliderInput.value = String(clamped);
        };

        const sliderInput = el('input', {
          type: 'range',
          className: 'voxl-amber-slider',
          min: def.min,
          max: def.max,
          step: def.step,
          value: currentVal,
          ariaLabel: `${meta.title} ${def.label}`,
          onInput: (e) => {
            updateParam(Number((e.target as HTMLInputElement).value));
          },
        }) as HTMLInputElement;

        return el('div', {}, [
          el('div', { className: 'voxl-param-row' }, [
            el('span', { className: 'voxl-param-label' }, def.label),
            el('div', { className: 'voxl-stepper' }, [
              el(
                'button',
                {
                  type: 'button',
                  className: 'voxl-stepper-btn',
                  ariaLabel: `Decrease ${def.label}`,
                  onClick: () => updateParam((beh.params[paramKey] ?? defaultVal) - def.step),
                },
                '-'
              ),
              valDisplay,
              el(
                'button',
                {
                  type: 'button',
                  className: 'voxl-stepper-btn',
                  ariaLabel: `Increase ${def.label}`,
                  onClick: () => updateParam((beh.params[paramKey] ?? defaultVal) + def.step),
                },
                '+'
              ),
            ]),
          ]),
          sliderInput,
        ]);
      });

      const extraAnimRows: HTMLElement[] = [];
      if (beh.type === 'animationPlayer') {
        const entModel = gameProject.models[ent.modelId];
        const clips = entModel?.clips ? Object.values(entModel.clips) : [];
        const selectedClip = beh.clipId || clips[0]?.id || '';
        extraAnimRows.push(
          el('div', { className: 'voxl-param-row' }, [
            el('span', { className: 'voxl-param-label' }, 'Animation Clip'),
            el(
              'select',
              {
                className: 'voxl-select',
                style: { maxWidth: '148px' },
                onChange: (e) => {
                  beh.clipId = (e.target as HTMLSelectElement).value;
                  ent.animTime = 0;
                  renderBehaviorsFullWorkspace();
                },
              },
              clips.length > 0
                ? clips.map((c) =>
                    el('option', { value: c.id, selected: c.id === selectedClip }, c.name)
                  )
                : [el('option', { value: '' }, 'Default Loop')]
            ),
          ]),
          el('div', { className: 'voxl-param-row' }, [
            el('span', { className: 'voxl-param-label' }, 'Play When'),
            el(
              'select',
              {
                className: 'voxl-select',
                style: { maxWidth: '148px' },
                onChange: (e) => {
                  beh.params.triggerMode = Number((e.target as HTMLSelectElement).value);
                  renderBehaviorsFullWorkspace();
                },
              },
              [
                { v: 0, l: 'Always Loop' },
                { v: 1, l: 'While Moving' },
                { v: 2, l: 'While Jumping' },
                { v: 3, l: 'On Action Key (E)' },
              ].map((opt) =>
                el(
                  'option',
                  { value: opt.v, selected: Math.round(beh.params.triggerMode ?? 0) === opt.v },
                  opt.l
                )
              )
            ),
          ])
        );
      }

      const card = el('div', { className: 'voxl-behavior-card' }, [
        el('div', { className: 'voxl-behavior-card-head' }, [
          el('span', { className: 'voxl-behavior-title' }, meta.title),
          el('div', { className: 'voxl-row-gap' }, [
            el('label', { className: 'voxl-amber-switch', title: `Toggle ${meta.title}` }, [
              el('input', {
                type: 'checkbox',
                checked: beh.enabled,
                ariaLabel: `Enable ${meta.title}`,
                onChange: (e) => {
                  beh.enabled = (e.target as HTMLInputElement).checked;
                },
              }),
              el('span', { className: 'voxl-amber-switch-track' }),
            ]),
          ]),
        ]),
        el('div', { className: 'voxl-behavior-body' }, [
          el('div', { className: 'voxl-param-row' }, [
            el('span', { className: 'voxl-param-label highlight' }, 'Enable Behavior'),
            el('span', { className: 'voxl-muted-sm font-mono-num' }, beh.enabled ? 'ON' : 'OFF'),
          ]),
          ...extraAnimRows,
          ...paramRows.filter((_, idx) => !(beh.type === 'animationPlayer' && paramEntries[idx][0] === 'triggerMode')),
        ]),
      ]);

      rightInspectorMount.appendChild(card);
    }
  };

  // ============================================================================
  // 3. REAL-TIME 3D ENTITY BUILDER OVERLAYS (NO 2D SLICES!)
  // ============================================================================
  const renderBuilder3DOverlays = () => {
    builderLeftOverlayMount.replaceChildren();
    builderRightOverlayMount.replaceChildren();

    const model = gameProject.models[selectedModelId.get()] || gameProject.models.hero_knight;
    const safeFrame = Math.max(0, Math.min(model.frames.length - 1, selectedFrameIdx.get()));

    // LEFT 3D SCULPTOR STUDIO PANEL
    const modelSelect = el(
      'select',
      {
        className: 'voxl-select',
        ariaLabel: 'Select 3D Voxel Entity Model',
        onChange: (e) => {
          selectedModelId.set((e.target as HTMLSelectElement).value);
          selectedFrameIdx.set(0);
          syncBuilderStageMesh();
          renderBuilder3DOverlays();
        },
      },
      Object.values(gameProject.models).map((m) =>
        el(
          'option',
          { value: m.id, selected: m.id === model.id },
          `${m.name} (${m.width}x${m.height}x${m.depth})`
        )
      )
    );

    builderLeftOverlayMount.appendChild(
      el('div', { className: 'voxl-row-between' }, [
        el('span', { className: 'voxl-pane-title' }, '3D ENTITY VOXEL SCULPTOR'),
        el(
          'span',
          { className: 'voxl-muted-sm font-mono-num' },
          `${countFilledModelVoxels(model, safeFrame)} vox`
        ),
      ])
    );

    builderLeftOverlayMount.appendChild(modelSelect);

    builderLeftOverlayMount.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: 'voxl-btn-small',
          onClick: () => {
            const customCount = Object.keys(gameProject.models).length + 1;
            const newId = `custom_model_${Date.now()}`;
            const newMod = createEmptyVoxelModel(
              newId,
              `Custom 3D Rig #${customCount}`,
              8,
              8,
              8,
              0.32
            );
            // Seed a small 3D starter core so user can immediately extrude faces in 3D
            fillModelBox(newMod, 0, 2, 0, 2, 5, 2, 5, 4);
            gameProject.models[newId] = newMod;
            selectedModelId.set(newId);
            selectedFrameIdx.set(0);
            const ent = getSelectedEntity();
            ent.modelId = newId;
            invalidateModelCache(newId);
            syncEntityMeshesAndHud();
            renderAssetLibrary();
            renderBuilder3DOverlays();
          },
        },
        '+ New 3D Voxel Model (8x8x8)'
      )
    );

    // 3D Face-Normal Sculpting Tools
    builderLeftOverlayMount.appendChild(
      el('div', { className: 'voxl-param-label highlight' }, 'Real-Time 3D Raycast Brushes')
    );

    const brushes: Array<{ id: Builder3DTool; label: string }> = [
      { id: 'add', label: '+ Extrude 3D Face' },
      { id: 'carve', label: '- Carve 3D Voxel' },
      { id: 'paint', label: 'Paint 3D Voxel' },
      { id: 'orbit', label: 'Orbit Turntable' },
    ];

    builderLeftOverlayMount.appendChild(
      el(
        'div',
        { className: 'voxl-3d-brush-grid' },
        brushes.map((b) =>
          el(
            'button',
            {
              type: 'button',
              className:
                builderTool.get() === b.id ? 'voxl-3d-brush-btn active' : 'voxl-3d-brush-btn',
              onClick: () => {
                builderTool.set(b.id);
                renderBuilder3DOverlays();
              },
            },
            b.label
          )
        )
      )
    );

    // X-Symmetry Mirror Toggle + Undo / Redo
    builderLeftOverlayMount.appendChild(
      el('div', { className: 'voxl-param-row', style: { marginTop: '0.25rem' } }, [
        el('span', { className: 'voxl-param-label highlight' }, 'Mirror X-Axis Symmetry'),
        el('label', { className: 'voxl-amber-switch' }, [
          el('input', {
            type: 'checkbox',
            checked: builderMirrorX.get(),
            ariaLabel: 'Toggle X-Axis Symmetry Mirroring',
            onChange: (e) => {
              builderMirrorX.set((e.target as HTMLInputElement).checked);
              syncBuilderStageMesh();
              renderBuilder3DOverlays();
            },
          }),
          el('span', { className: 'voxl-amber-switch-track' }),
        ]),
      ])
    );

    builderLeftOverlayMount.appendChild(
      el('div', { className: 'voxl-3d-brush-grid' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: performModelUndo,
          },
          `Undo (${modelUndoStack.length})`
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: performModelRedo,
          },
          `Redo (${modelRedoStack.length})`
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: () => {
              pushModelUndoSnapshot(model.id, safeFrame);
              fillModelBox(
                model,
                safeFrame,
                1,
                0,
                1,
                model.width - 2,
                0,
                model.depth - 2,
                selectedModelColor.get()
              );
              invalidateModelCache(model.id);
              renderBuilder3DOverlays();
            },
          },
          'Fill 3D Baseplate'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: () => {
              pushModelUndoSnapshot(model.id, safeFrame);
              model.frames[safeFrame].fill(0);
              invalidateModelCache(model.id);
              renderBuilder3DOverlays();
            },
          },
          'Clear 3D Frame'
        ),
      ])
    );

    // 3D Turntable Camera View Angles
    builderLeftOverlayMount.appendChild(
      el('div', { className: 'voxl-param-label' }, '3D Turntable Camera Views')
    );
    builderLeftOverlayMount.appendChild(
      el('div', { className: 'voxl-3d-brush-grid' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: () => {
              cameraState.yaw = 0.65;
              cameraState.pitch = 0.38;
              cameraState.distance = 7.4;
              cameraState.target.set(0, 1.35, 0);
            },
          },
          '3D Iso View'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: () => {
              cameraState.yaw = 0;
              cameraState.pitch = 0.22;
              cameraState.distance = 7.2;
              cameraState.target.set(0, 1.35, 0);
            },
          },
          'Front (+Z)'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: () => {
              cameraState.yaw = Math.PI * 0.5;
              cameraState.pitch = 0.22;
              cameraState.distance = 7.2;
              cameraState.target.set(0, 1.35, 0);
            },
          },
          'Side (+X)'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: () => {
              cameraState.yaw = 0;
              cameraState.pitch = 1.4;
              cameraState.distance = 8.0;
              cameraState.target.set(0, 1.35, 0);
            },
          },
          'Top (+Y)'
        ),
      ])
    );

    builderLeftOverlayMount.appendChild(
      el(
        'div',
        { className: 'voxl-vp-badge', style: { marginTop: 'auto' } },
        createComputed(() => builderHoveredCell.get(), [builderHoveredCell])
      )
    );

    // RIGHT 3D MATERIAL PALETTE & POSE FRAMES PANEL
    builderRightOverlayMount.appendChild(
      el('div', { className: 'voxl-pane-title' }, '3D VOXEL MATERIAL PALETTE')
    );

    const paletteGrid = el('div', { className: 'voxl-palette-grid-12' });
    for (const mat of Object.values(MODEL_VOXEL_PALETTE)) {
      const isAct = selectedModelColor.get() === mat.id;
      paletteGrid.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: isAct ? 'voxl-mat-swatch-card active' : 'voxl-mat-swatch-card',
            title: mat.name,
            onClick: () => {
              selectedModelColor.set(mat.id);
              renderBuilder3DOverlays();
            },
          },
          [
            el('span', { className: 'voxl-mat-dot', style: { backgroundColor: mat.hex } }),
            el('span', { className: 'truncate' }, mat.name.split(' ')[1] || mat.name),
          ]
        )
      );
    }
    builderRightOverlayMount.appendChild(paletteGrid);

    // 3D Animation Pose Frames
    builderRightOverlayMount.appendChild(
      el('div', { className: 'voxl-row-between', style: { marginTop: '0.35rem' } }, [
        el('span', { className: 'voxl-param-label highlight' }, '3D Pose Keyframes'),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small',
            onClick: () => {
              const nextIdx = duplicateModelFrame(model, safeFrame);
              selectedFrameIdx.set(nextIdx);
              invalidateModelCache(model.id);
              renderBuilder3DOverlays();
              renderBottomAnimatorPane();
            },
          },
          '+ Add Pose'
        ),
      ])
    );

    const frameRow = el('div', { className: 'voxl-row-gap', style: { flexWrap: 'wrap' } });
    for (let f = 0; f < model.frames.length; f++) {
      frameRow.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: f === safeFrame ? 'voxl-pin-btn active' : 'voxl-pin-btn',
            onClick: () => {
              selectedFrameIdx.set(f);
              syncBuilderStageMesh();
              renderBuilder3DOverlays();
            },
          },
          `Pose F${f + 1}`
        )
      );
    }
    builderRightOverlayMount.appendChild(frameRow);

    // Assign Model to Selected Entity & Return to World Editor
    const activeEnt = getSelectedEntity();
    builderRightOverlayMount.appendChild(
      el('div', { className: 'voxl-behavior-card', style: { marginTop: 'auto' } }, [
        el('div', { className: 'voxl-behavior-card-head' }, [
          el('span', { className: 'voxl-behavior-title' }, `Bound Entity: ${activeEnt.name}`),
        ]),
        el('div', { className: 'voxl-behavior-body' }, [
          el(
            'div',
            { className: 'voxl-muted-sm' },
            'Every 3D voxel extruded or carved on this turntable updates all instances in the 3D World Editor in real time.'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-play-level-btn',
              style: { width: '100%', marginTop: '0.35rem' },
              onClick: () => switchWorkspaceTab('scene'),
            },
            'Return to 3D World Editor'
          ),
        ]),
      ])
    );
  };

  // ============================================================================
  // 4. FULL-SCREEN SCRATCH LOGIC VISUAL SCRIPTING IDE ([ SCRATCH LOGIC ])
  // ============================================================================
  const snapPaletteItemIntoStack = (item: ScratchPaletteItem, targetStack?: ScratchBlockStack) => {
    const ent = getSelectedEntity();
    if (item.kind === 'event' && item.eventTemplate) {
      const newStack: ScratchBlockStack = {
        id: `stack_${Date.now()}`,
        title: `${ent.name}: ${item.label}`,
        enabled: true,
        event: { ...item.eventTemplate },
        condition: { type: 'always', variableName: 'score', threshold: 0 },
        actions: [
          {
            id: `act_${Date.now()}`,
            type: 'spawnVoxelBlast',
            amount: 4.0,
          },
        ],
        executionCount: 0,
        lastTriggeredAt: 0,
      };
      ent.blockStacks.push(newStack);
      activeScratchStackIdx.set(ent.blockStacks.length - 1);
      appendScratchLog(`[Snap Event] Created new WHEN stack on ${ent.name}`);
    } else if (item.kind === 'condition' && item.conditionTemplate) {
      const stack =
        targetStack ||
        ent.blockStacks[
          Math.max(0, Math.min(ent.blockStacks.length - 1, activeScratchStackIdx.get()))
        ];
      if (stack) {
        stack.condition = { ...item.conditionTemplate };
        appendScratchLog(`[Snap Condition] Updated IF condition on "${stack.title}"`);
      }
    } else if (item.kind === 'action' && item.actionTemplate) {
      let stack =
        targetStack ||
        ent.blockStacks[
          Math.max(0, Math.min(ent.blockStacks.length - 1, activeScratchStackIdx.get()))
        ];
      if (!stack) {
        stack = {
          id: `stack_${Date.now()}`,
          title: `${ent.name} Custom Rule`,
          enabled: true,
          event: { type: 'onCollideTag', paramString: 'enemy', paramNumber: 0 },
          condition: { type: 'always', variableName: 'score', threshold: 0 },
          actions: [],
          executionCount: 0,
          lastTriggeredAt: 0,
        };
        ent.blockStacks.push(stack);
        activeScratchStackIdx.set(0);
      }
      stack.actions.push({
        id: `act_${Date.now()}_${Math.floor(Math.random() * 999)}`,
        ...item.actionTemplate,
      });
      appendScratchLog(`[Snap Action] Added "${item.label}" to ${ent.name}`);
    }

    renderScratchFullWorkspace();
    renderBottomScratchPane();
  };

  /**
   * Builds an authentic Scratch DO action block with inline editable pill inputs
   * (<input type="number">, <input type="text">, <select>) right inside the block!
   */
  const renderInteractiveActionBlockRow = (
    stack: ScratchBlockStack,
    act: ScratchActionBlock,
    actIdx: number
  ): HTMLElement => {
    const meta = ACTION_BLOCK_LABELS[act.type] || ACTION_BLOCK_LABELS.addVariable;

    const inlinePieces: HTMLElement[] = [
      el('span', { className: 'voxl-palette-badge' }, `DO · ${meta.badge}`),
    ];

    const makeVarSelect = () =>
      el(
        'select',
        {
          className: 'voxl-inline-select',
          ariaLabel: 'Select Game Variable',
          onChange: (e) => {
            act.variableName = (e.target as HTMLSelectElement).value as
              | 'score'
              | 'crystals'
              | 'energy';
            renderBottomScratchPane();
          },
        },
        (['score', 'crystals', 'energy'] as const).map((v) =>
          el('option', { value: v, selected: (act.variableName || 'score') === v }, v)
        )
      );

    const makeAmountInput = (step = 1, min = -500, max = 5000) =>
      el('input', {
        type: 'number',
        className: 'voxl-inline-num',
        value: act.amount,
        step,
        min,
        max,
        ariaLabel: `${meta.label} value`,
        onInput: (e) => {
          const val = Number((e.target as HTMLInputElement).value);
          if (!Number.isNaN(val)) {
            act.amount = val;
            renderBottomScratchPane();
          }
        },
      });

    switch (act.type) {
      case 'addVariable':
        inlinePieces.push(
          el('span', {}, 'Change'),
          makeVarSelect(),
          el('span', {}, 'by'),
          makeAmountInput(10, -1000, 5000)
        );
        break;
      case 'setVariable':
        inlinePieces.push(
          el('span', {}, 'Set'),
          makeVarSelect(),
          el('span', {}, 'to'),
          makeAmountInput(10, 0, 5000)
        );
        break;
      case 'spawnVoxelBlast':
        inlinePieces.push(
          el('span', {}, 'Detonate Voxel Crater radius:'),
          makeAmountInput(0.5, 1.5, 8.0),
          el('span', {}, 'vox')
        );
        break;
      case 'buildVoxelPillar':
        inlinePieces.push(
          el('span', {}, 'Construct Voxel Platform radius:'),
          makeAmountInput(0.5, 1.0, 5.0),
          el('span', {}, 'vox')
        );
        break;
      case 'spawnDebrisBurst':
        inlinePieces.push(
          el('span', {}, 'Flood-Fill Shatter Debris:'),
          makeAmountInput(2, 2, 48),
          el('span', {}, 'cubes')
        );
        break;
      case 'applyUpwardImpulse':
        inlinePieces.push(
          el('span', {}, 'Suspension Impulse Upward:'),
          makeAmountInput(0.5, 2, 35),
          el('span', {}, 'm/s')
        );
        break;
      case 'applyForwardDash':
        inlinePieces.push(
          el('span', {}, 'Surge Rig Forward:'),
          makeAmountInput(0.5, 2, 35),
          el('span', {}, 'm/s')
        );
        break;
      case 'damageEntity':
        inlinePieces.push(
          el('span', {}, 'Chassis Impact Damage: -'),
          makeAmountInput(5, 1, 100),
          el('span', {}, 'HP')
        );
        break;
      case 'healEntity':
        inlinePieces.push(
          el('span', {}, 'Repair Chassis Integrity: +'),
          makeAmountInput(5, 1, 100),
          el('span', {}, 'HP')
        );
        break;
      case 'relocateCollectible':
        inlinePieces.push(el('span', {}, 'Relocate Target Entity to Next Island Node'));
        break;
      case 'showHudBanner':
        inlinePieces.push(
          el('span', {}, 'Set Shader / Log:'),
          el('input', {
            type: 'text',
            className: 'voxl-inline-text',
            value: act.textParam || 'Comic Ink',
            ariaLabel: 'Shader or Banner Text',
            onInput: (e) => {
              act.textParam = (e.target as HTMLInputElement).value;
              renderBottomScratchPane();
            },
          })
        );
        break;
    }

    return el(
      'div',
      {
        className: 'voxl-cblock-do-row',
        style: { backgroundColor: meta.color },
      },
      [
        el('div', { className: 'voxl-cblock-do-left' }, inlinePieces),
        el('div', { className: 'voxl-cblock-do-actions' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-block-mini-btn',
              title: 'Move Block Up',
              onClick: () => {
                if (actIdx > 0) {
                  const tmp = stack.actions[actIdx - 1];
                  stack.actions[actIdx - 1] = stack.actions[actIdx];
                  stack.actions[actIdx] = tmp;
                  renderScratchFullWorkspace();
                  renderBottomScratchPane();
                }
              },
            },
            'Up'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-block-mini-btn',
              title: 'Move Block Down',
              onClick: () => {
                if (actIdx < stack.actions.length - 1) {
                  const tmp = stack.actions[actIdx + 1];
                  stack.actions[actIdx + 1] = stack.actions[actIdx];
                  stack.actions[actIdx] = tmp;
                  renderScratchFullWorkspace();
                  renderBottomScratchPane();
                }
              },
            },
            'Dn'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-block-mini-btn',
              title: 'Remove Block from Stack',
              onClick: () => {
                stack.actions.splice(actIdx, 1);
                renderScratchFullWorkspace();
                renderBottomScratchPane();
              },
            },
            'X'
          ),
        ]),
      ]
    );
  };

  // ============================================================================
  // 4. ZERO-DEPENDENCY SCRATCH SVG BLOCK WORKSPACE & JIT COMPILER (src/editor/blocks/)
  // ============================================================================
  const entityBlockGraphs = new Map<string, BlockWorkspaceGraph>();
  const entityCompiledPrograms = new Map<string, CompiledWorkspaceProgram>();
  const entityBlockHosts = new Map<string, VoxlBlockHost>();

  const getOrCreateEntityBlockGraph = (ent: VoxlGameEntity): BlockWorkspaceGraph => {
    let g = entityBlockGraphs.get(ent.id);
    if (!g) {
      g = createDefaultEntityWorkspaceGraph(ent.tag);
      g.variables = gameProject.variables as unknown as Record<string, number>;
      entityBlockGraphs.set(ent.id, g);
      entityCompiledPrograms.set(ent.id, compileWorkspaceToJIT(g));
    }
    g.variables = gameProject.variables as unknown as Record<string, number>;
    return g;
  };

  const getOrCreateEntityBlockHost = (ent: VoxlGameEntity): VoxlBlockHost => {
    let host = entityBlockHosts.get(ent.id);
    if (host) return host;

    const rayOriginTmp = new Vector3();
    const rayDirTmp = new Vector3(0, 0, -1);

    host = {
      dt: 1 / 60,
      elapsedTime: 0,
      applyUpwardImpulse(vy: number) {
        ent.velocity[1] = vy;
        ent.grounded = false;
        syncEntityMeshesAndHud();
      },
      surgeForward(speed: number) {
        const yaw = ent.rotationY || 0;
        ent.velocity[0] = Math.sin(yaw) * speed;
        ent.velocity[2] = Math.cos(yaw) * speed;
        syncEntityMeshesAndHud();
      },
      translateAxis(axis: 'X' | 'Y' | 'Z', delta: number) {
        const idx = axis === 'X' ? 0 : axis === 'Y' ? 1 : 2;
        ent.position[idx] += delta;
        syncEntityMeshesAndHud();
      },
      carveVoxelSphere(radius: number) {
        applyVoxelBlast(
          world,
          Math.floor(ent.position[0]),
          Math.floor(ent.position[1]),
          Math.floor(ent.position[2]),
          Math.max(1, Math.min(9, radius))
        );
        rebuildDirtyChunks(false);
      },
      spawnDebrisBurst(count: number) {
        spawnVoxelDebrisBurst(
          ent.position[0],
          ent.position[1] + 0.9,
          ent.position[2],
          Math.max(1, Math.min(48, Math.round(count))),
          0xf5b027
        );
      },
      buildVoxelPillar(radius: number, materialId: number) {
        const r = Math.max(1, Math.min(6, Math.round(radius)));
        const bx = Math.floor(ent.position[0]);
        const by = Math.max(2, Math.floor(ent.position[1]));
        const bz = Math.floor(ent.position[2]);
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            placeVoxelAt(world, bx + dx, by, bz + dz, materialId || BLOCK.SAND);
          }
        }
        rebuildDirtyChunks(false);
      },
      relocateTargetEntity() {
        const crystal = gameProject.entities.find((e) => e.tag === 'collectible');
        if (crystal) {
          const spots: Array<[number, number, number]> = [
            [18, 12, 22],
            [38, 15, 20],
            [28, 13, 38],
            [40, 14, 36],
          ];
          const nextSpot = spots[Math.floor(Math.random() * spots.length)];
          crystal.position[0] = nextSpot[0];
          crystal.position[1] = nextSpot[1];
          crystal.position[2] = nextSpot[2];
          syncEntityMeshesAndHud();
        }
      },
      damageChassis(amount: number) {
        ent.hp = Math.max(0, ent.hp - amount);
        if (ent.tag === 'player') {
          heroHpSignal.set(Math.round(ent.hp));
        }
      },
      repairChassis(amount: number) {
        ent.hp = Math.min(ent.maxHp, ent.hp + amount);
        if (ent.tag === 'player') {
          heroHpSignal.set(Math.round(ent.hp));
        }
      },
      setShaderPreset(presetName: 'potato' | 'lambert' | 'wireframe') {
        shaderMode.set(presetName);
      },
      showHudBanner(message: string) {
        eventBannerSignal.set(message);
      },
      isGrounded() {
        return Boolean(ent.grounded);
      },
      isKeyDown(key: string) {
        const k = key.toLowerCase();
        if (k === 'space') return keysDown.has(' ');
        return keysDown.has(k);
      },
      raycastHitsVoxel(maxDistance: number) {
        rayOriginTmp.set(ent.position[0], ent.position[1] + 1.0, ent.position[2]);
        const yaw = ent.rotationY || 0;
        rayDirTmp.set(Math.sin(yaw), -0.15, Math.cos(yaw)).normalize();
        const hit = raycastVoxels(
          rayOriginTmp,
          rayDirTmp,
          Math.max(1, maxDistance),
          (wx, wy, wz) => world.getVoxel(wx, wy, wz),
          (id) => id !== 0 && id !== BLOCK.WATER
        );
        return hit !== null;
      },
      getEntityProperty(prop: 'X' | 'Y' | 'Z' | 'HP' | 'SPEED') {
        switch (prop) {
          case 'X':
            return ent.position[0];
          case 'Y':
            return ent.position[1];
          case 'Z':
            return ent.position[2];
          case 'HP':
            return ent.hp;
          case 'SPEED':
            return Math.hypot(ent.velocity[0], ent.velocity[2]);
        }
      },
      getRaycastVoxelDistance() {
        rayOriginTmp.set(ent.position[0], ent.position[1] + 1.0, ent.position[2]);
        const yaw = ent.rotationY || 0;
        rayDirTmp.set(Math.sin(yaw), -0.25, Math.cos(yaw)).normalize();
        const hit = raycastVoxels(
          rayOriginTmp,
          rayDirTmp,
          64,
          (wx, wy, wz) => world.getVoxel(wx, wy, wz),
          (id) => id !== 0 && id !== BLOCK.WATER
        );
        return hit ? hit.distance : 64;
      },
      getVariable(name: string) {
        const vars = gameProject.variables as unknown as Record<string, number>;
        return vars[name] ?? 0;
      },
      setVariable(name: string, value: number) {
        const vars = gameProject.variables as unknown as Record<string, number>;
        vars[name] = value;
        scoreSignal.set(gameProject.variables.score);
        crystalsSignal.set(gameProject.variables.crystals);
        energySignal.set(gameProject.variables.energy);
      },
      changeVariable(name: string, delta: number) {
        const vars = gameProject.variables as unknown as Record<string, number>;
        vars[name] = (vars[name] ?? 0) + delta;
        scoreSignal.set(gameProject.variables.score);
        crystalsSignal.set(gameProject.variables.crystals);
        energySignal.set(gameProject.variables.energy);
      },
    };

    entityBlockHosts.set(ent.id, host);
    return host;
  };

  // Pre-seed block graphs for all scene entities
  for (let i = 0; i < gameProject.entities.length; i++) {
    getOrCreateEntityBlockGraph(gameProject.entities[i]);
  }

  let activeBlockWorkspace: BlockWorkspace | null = null;

  const getEntitySelectorOptions = (): EntitySelectorOption[] => {
    return gameProject.entities.map((item) => {
      const g = getOrCreateEntityBlockGraph(item);
      return {
        id: item.id,
        name: item.name,
        tag: item.tag,
        blockCount: Object.keys(g.blocks).length,
      };
    });
  };

  const executeCompiledProgramNow = (
    ent: VoxlGameEntity,
    program: CompiledWorkspaceProgram,
    triggerHatId?: string
  ) => {
    const host = getOrCreateEntityBlockHost(ent);
    host.dt = 1 / 60;
    host.elapsedTime = performance.now() / 1000;

    let executedCount = 0;
    for (let i = 0; i < program.allHandlers.length; i++) {
      const h = program.allHandlers[i];
      if (!triggerHatId || h.hatBlockId === triggerHatId) {
        h.fn(host);
        executedCount++;
      }
    }

    appendScratchLog(
      `[JIT Run] Executed ${executedCount} compiled HAT closure(s) on ${ent.name} -> Score: ${gameProject.variables.score}, Crystals: ${gameProject.variables.crystals}`
    );
    if (activeBlockWorkspace) {
      activeBlockWorkspace.setExecutionNotice(
        `Executed ${executedCount} JIT-compiled HAT stack(s) on ${ent.name} (Score: ${gameProject.variables.score}, HP: ${Math.round(ent.hp)}).`
      );
    }
    renderBottomScratchPane();
  };

  const renderScratchFullWorkspace = () => {
    const ent = getSelectedEntity();
    const graph = getOrCreateEntityBlockGraph(ent);
    const entityOpts = getEntitySelectorOptions();

    if (!activeBlockWorkspace) {
      scratchFullscreenMount.replaceChildren();
      activeBlockWorkspace = new BlockWorkspace(scratchFullscreenMount, graph, {
        getHost: () => getOrCreateEntityBlockHost(getSelectedEntity()),
        onGraphChanged: (updatedGraph, compiled) => {
          const currEnt = getSelectedEntity();
          entityBlockGraphs.set(currEnt.id, updatedGraph);
          entityCompiledPrograms.set(currEnt.id, compiled);
        },
        onTestRunProgram: (compiled, triggerHatId) => {
          const currEnt = getSelectedEntity();
          entityCompiledPrograms.set(currEnt.id, compiled);
          executeCompiledProgramNow(currEnt, compiled, triggerHatId);
        },
        onRequestPlayIn3DWorld: (compiled) => {
          const currEnt = getSelectedEntity();
          entityCompiledPrograms.set(currEnt.id, compiled);
          executeCompiledProgramNow(currEnt, compiled);
          switchWorkspaceTab('scene');
          if (!isPlaying.get()) {
            togglePlayMode();
          }
        },
        onSelectEntityId: (entityId) => {
          selectedEntityId.set(entityId);
          const nextEnt = getSelectedEntity();
          selectedModelId.set(nextEnt.modelId);
          renderScratchFullWorkspace();
          renderBottomScratchPane();
          renderHierarchyTree();
          renderRightInspector();
        },
      });
      scope.addCleanup(() => activeBlockWorkspace?.destroy());
    }

    activeBlockWorkspace.setGraph(graph, entityOpts, ent.id);
  };

  // ============================================================================
  // 5. FULL-SCREEN GDEVELOP-STYLE BEHAVIORS WORKBENCH ([ BEHAVIORS ])
  // ============================================================================
  const renderBehaviorsFullWorkspace = () => {
    behaviorsFullscreenMount.replaceChildren();
    const ent = getSelectedEntity();

    const archetypes: Array<{
      title: string;
      desc: string;
      types: BehaviorType[];
    }> = [
      {
        title: '4x4 Off-Road Rig Archetype',
        desc: '4x4 Voxel Suspension + Swept AABB Character + Flood-Fill Collapse',
        types: ['platformer', 'topDown', 'debrisOnDestroy'],
      },
      {
        title: 'Destructible Voxel Cliff / Crate',
        desc: 'DynamicTerrainEntity Flood-Fill Collapse + Chassis Structural Integrity',
        types: ['debrisOnDestroy', 'health'],
      },
      {
        title: 'Autonomous Patrol Sentinel',
        desc: 'Autonomous Patrol AI + Hover Oscillator + Flood-Fill Collapse',
        types: ['patrol', 'hover', 'debrisOnDestroy'],
      },
      {
        title: 'Floating Aether Beacon',
        desc: 'Hover & Spin Oscillator + Flood-Fill Collapse',
        types: ['hover', 'debrisOnDestroy'],
      },
    ];

    // 1. LEFT COLUMN: Entity List & One-Click Behavior Archetypes
    const leftCol = el('div', { className: 'voxl-fs-column left' }, [
      el('div', { className: 'voxl-pane-header' }, [
        el('span', { className: 'voxl-pane-title' }, 'SCENE ENTITIES & PRESETS'),
      ]),
      el('div', { className: 'voxl-tree-list', style: { maxHeight: '220px' } }, [
        ...gameProject.entities.map((item) =>
          el(
            'div',
            {
              className:
                item.id === ent.id ? 'voxl-tree-item active' : 'voxl-tree-item',
              onClick: () => {
                selectedEntityId.set(item.id);
                selectedModelId.set(item.modelId);
                renderBehaviorsFullWorkspace();
                renderRightInspector();
                renderHierarchyTree();
              },
            },
            [
              el('div', { className: 'voxl-tree-item-left' }, [
                createSvgIcon('cube', 13),
                el('span', { className: 'truncate' }, item.name),
              ]),
              el(
                'span',
                { className: 'voxl-muted-sm font-mono-num' },
                `${item.behaviors.length} Active`
              ),
            ]
          )
        ),
      ]),
      el('div', { className: 'voxl-pane-header' }, [
        el('span', { className: 'voxl-pane-title' }, 'ONE-CLICK ARCHETYPE TEMPLATES'),
      ]),
      el(
        'div',
        { className: 'voxl-inspector-scroll' },
        archetypes.map((arch) =>
          el(
            'div',
            {
              className: 'voxl-archetype-card',
              onClick: () => {
                ent.behaviors = arch.types.map((t) => createBehaviorInstance(t));
                renderBehaviorsFullWorkspace();
                renderRightInspector();
                renderHierarchyTree();
                eventBannerSignal.set(`Applied "${arch.title}" to ${ent.name}`);
              },
            },
            [
              el('div', { style: { fontWeight: '700', fontSize: '12px', color: '#f5b027' } }, arch.title),
              el('div', { className: 'voxl-muted-sm' }, arch.desc),
            ]
          )
        )
      ),
    ]);

    // 2. CENTER COLUMN: Attached Behavior Engineering Cards + Available Behavior Catalog
    const attachedGrid = el('div', { className: 'voxl-behaviors-fs-grid' });
    for (let b = 0; b < ent.behaviors.length; b++) {
      const beh = ent.behaviors[b];
      const meta = BEHAVIOR_CATALOG[beh.type];
      const paramRows = Object.entries(meta.paramLabels).map(([paramKey, def]) => {
        const defaultVal = meta.defaultParams[paramKey] ?? def.min;
        const currentVal = beh.params[paramKey] ?? defaultVal;
        const valDisplay = el(
          'span',
          { className: 'voxl-stepper-val' },
          `${Number(currentVal.toFixed(2))}`
        );

        const updateParam = (nextVal: number) => {
          const clamped = Math.max(def.min, Math.min(def.max, nextVal));
          beh.params[paramKey] = clamped;
          valDisplay.textContent = `${Number(clamped.toFixed(2))}`;
          sliderInput.value = String(clamped);
          renderRightInspector();
        };

        const sliderInput = el('input', {
          type: 'range',
          className: 'voxl-amber-slider',
          min: def.min,
          max: def.max,
          step: def.step,
          value: currentVal,
          onInput: (e) => updateParam(Number((e.target as HTMLInputElement).value)),
        }) as HTMLInputElement;

        return el('div', {}, [
          el('div', { className: 'voxl-param-row' }, [
            el('span', { className: 'voxl-param-label' }, def.label),
            el('div', { className: 'voxl-stepper' }, [
              el(
                'button',
                {
                  type: 'button',
                  className: 'voxl-stepper-btn',
                  onClick: () => updateParam((beh.params[paramKey] ?? defaultVal) - def.step),
                },
                '-'
              ),
              valDisplay,
              el(
                'button',
                {
                  type: 'button',
                  className: 'voxl-stepper-btn',
                  onClick: () => updateParam((beh.params[paramKey] ?? defaultVal) + def.step),
                },
                '+'
              ),
            ]),
          ]),
          sliderInput,
        ]);
      });

      const fsParamEntries = Object.entries(meta.paramLabels);
      const extraFsAnimRows: HTMLElement[] = [];
      if (beh.type === 'animationPlayer') {
        const entModel = gameProject.models[ent.modelId];
        const clips = entModel?.clips ? Object.values(entModel.clips) : [];
        const selectedClip = beh.clipId || clips[0]?.id || '';
        extraFsAnimRows.push(
          el('div', { className: 'voxl-param-row' }, [
            el('span', { className: 'voxl-param-label' }, 'Animation Clip'),
            el(
              'select',
              {
                className: 'voxl-select',
                style: { maxWidth: '170px' },
                onChange: (e) => {
                  beh.clipId = (e.target as HTMLSelectElement).value;
                  ent.animTime = 0;
                  renderRightInspector();
                },
              },
              clips.length > 0
                ? clips.map((c) =>
                    el('option', { value: c.id, selected: c.id === selectedClip }, c.name)
                  )
                : [el('option', { value: '' }, 'Default Loop')]
            ),
          ]),
          el('div', { className: 'voxl-param-row' }, [
            el('span', { className: 'voxl-param-label' }, 'Play When'),
            el(
              'select',
              {
                className: 'voxl-select',
                style: { maxWidth: '170px' },
                onChange: (e) => {
                  beh.params.triggerMode = Number((e.target as HTMLSelectElement).value);
                  renderRightInspector();
                },
              },
              [
                { v: 0, l: 'Always Loop' },
                { v: 1, l: 'While Moving' },
                { v: 2, l: 'While Jumping' },
                { v: 3, l: 'On Action Key (E)' },
              ].map((opt) =>
                el(
                  'option',
                  { value: opt.v, selected: Math.round(beh.params.triggerMode ?? 0) === opt.v },
                  opt.l
                )
              )
            ),
          ])
        );
      }

      attachedGrid.appendChild(
        el('div', { className: 'voxl-behavior-card' }, [
          el('div', { className: 'voxl-behavior-card-head' }, [
            el('span', { className: 'voxl-behavior-title' }, meta.title),
            el('div', { className: 'voxl-row-gap' }, [
              el('label', { className: 'voxl-amber-switch' }, [
                el('input', {
                  type: 'checkbox',
                  checked: beh.enabled,
                  onChange: (e) => {
                    beh.enabled = (e.target as HTMLInputElement).checked;
                    renderRightInspector();
                  },
                }),
                el('span', { className: 'voxl-amber-switch-track' }),
              ]),
              el(
                'button',
                {
                  type: 'button',
                  className: 'voxl-btn-small',
                  onClick: () => {
                    ent.behaviors.splice(b, 1);
                    renderBehaviorsFullWorkspace();
                    renderRightInspector();
                    renderHierarchyTree();
                  },
                },
                'Detach'
              ),
            ]),
          ]),
          el('div', { className: 'voxl-behavior-body' }, [
            el('div', { className: 'voxl-muted-sm' }, meta.summary),
            ...extraFsAnimRows,
            ...paramRows.filter(
              (_, idx) => !(beh.type === 'animationPlayer' && fsParamEntries[idx][0] === 'triggerMode')
            ),
          ]),
        ])
      );
    }

    // Available Behavior Catalog Browser
    const catalogGrid = el('div', { className: 'voxl-behaviors-fs-grid', style: { marginTop: '0.75rem' } });
    for (const meta of Object.values(BEHAVIOR_CATALOG)) {
      const alreadyAttached = ent.behaviors.some((b) => b.type === meta.type);
      catalogGrid.appendChild(
        el('div', { className: 'voxl-behavior-card' }, [
          el('div', { className: 'voxl-behavior-card-head' }, [
            el('span', { className: 'voxl-behavior-title' }, meta.title),
            el(
              'button',
              {
                type: 'button',
                className: alreadyAttached ? 'voxl-pin-btn active' : 'voxl-pin-btn',
                onClick: () => {
                  if (!alreadyAttached) {
                    ent.behaviors.push(createBehaviorInstance(meta.type));
                    renderBehaviorsFullWorkspace();
                    renderRightInspector();
                    renderHierarchyTree();
                  }
                },
              },
              alreadyAttached ? 'ATTACHED' : '+ ATTACH'
            ),
          ]),
          el('div', { className: 'voxl-behavior-body' }, [
            el('div', { className: 'voxl-muted-sm' }, meta.summary),
          ]),
        ])
      );
    }

    const centerCol = el('div', { className: 'voxl-fs-center' }, [
      el('div', { className: 'voxl-fs-toolbar' }, [
        el('div', { className: 'voxl-row-gap' }, [
          createSvgIcon('sliders', 16),
          el(
            'span',
            { style: { fontWeight: '700', fontSize: '13px', color: '#f3f4f6' } },
            `GDEVELOP-STYLE BEHAVIORS WORKBENCH — ${ent.name.toUpperCase()}`
          ),
        ]),
        el('div', { className: 'voxl-row-gap' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-btn-small',
              onClick: () => switchWorkspaceTab('scratch'),
            },
            'Open Scratch Logic for Entity'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-play-level-btn',
              onClick: () => {
                switchWorkspaceTab('scene');
                if (!isPlaying.get()) togglePlayMode();
              },
            },
            'Test Behaviors in 3D World'
          ),
        ]),
      ]),
      el('div', { className: 'voxl-fs-scroll' }, [
        el(
          'div',
          { className: 'voxl-pane-title', style: { marginBottom: '0.65rem' } },
          `ATTACHED BEHAVIORS ON ${ent.name.toUpperCase()} (${ent.behaviors.length})`
        ),
        attachedGrid,
        el(
          'div',
          { className: 'voxl-pane-title', style: { margin: '1.35rem 0 0.65rem 0' } },
          'ENGINE BEHAVIOR CATALOG (CLICK TO ATTACH)'
        ),
        catalogGrid,
      ]),
    ]);

    // 3. RIGHT COLUMN: 3D Entity Transform, Physics Collider & Tag Properties
    const rightCol = el('div', { className: 'voxl-fs-column right' }, [
      el('div', { className: 'voxl-pane-header' }, [
        el('span', { className: 'voxl-pane-title' }, '3D TRANSFORM & COLLIDER'),
      ]),
      el('div', { className: 'voxl-inspector-scroll' }, [
        el('div', { className: 'voxl-behavior-card' }, [
          el('div', { className: 'voxl-behavior-card-head' }, [
            el('span', { className: 'voxl-behavior-title' }, '3D Spawn Position & Tag'),
          ]),
          el('div', { className: 'voxl-behavior-body' }, [
            el('div', { className: 'voxl-param-row' }, [
              el('span', { className: 'voxl-param-label' }, 'Collision Tag'),
              el(
                'select',
                {
                  className: 'voxl-inline-select',
                  onChange: (e) => {
                    ent.tag = (e.target as HTMLSelectElement).value as
                      | 'player'
                      | 'collectible'
                      | 'enemy'
                      | 'prop';
                  },
                },
                (['player', 'collectible', 'enemy', 'prop'] as const).map((t) =>
                  el('option', { value: t, selected: ent.tag === t }, t)
                )
              ),
            ]),
            ...(['X', 'Y', 'Z'] as const).map((axis, idx) =>
              el('div', { className: 'voxl-param-row' }, [
                el('span', { className: 'voxl-param-label' }, `Spawn ${axis} (vox)`),
                el('input', {
                  type: 'number',
                  className: 'voxl-inline-num',
                  value: Number(ent.position[idx].toFixed(1)),
                  step: 1,
                  onInput: (e) => {
                    const val = Number((e.target as HTMLInputElement).value);
                    if (!Number.isNaN(val)) {
                      ent.position[idx] = val;
                      ent.spawnPosition[idx] = val;
                      syncEntityMeshesAndHud();
                    }
                  },
                }),
              ])
            ),
            el('div', { className: 'voxl-param-row' }, [
              el('span', { className: 'voxl-param-label' }, 'Collider Radius'),
              el('input', {
                type: 'number',
                className: 'voxl-inline-num',
                value: ent.collisionRadius,
                step: 0.15,
                min: 0.4,
                max: 5.0,
                onInput: (e) => {
                  ent.collisionRadius = Number((e.target as HTMLInputElement).value) || 1.35;
                },
              }),
            ]),
          ]),
        ]),
      ]),
    ]);

    behaviorsFullscreenMount.appendChild(leftCol);
    behaviorsFullscreenMount.appendChild(centerCol);
    behaviorsFullscreenMount.appendChild(rightCol);
  };

  // --- 6. Bottom Dock in World Editor / Animator: Compact Scratch Preview + Animator Dope Sheet ---
  const renderBottomScratchPane = () => {
    bottomScratchMount.replaceChildren();
    const ent = getSelectedEntity();
    const stacks = ent.blockStacks;
    const safeIdx = Math.max(0, Math.min(stacks.length - 1, activeScratchStackIdx.get()));
    const stack = stacks[safeIdx];

    const stackSelect = el(
      'select',
      {
        className: 'voxl-select',
        style: { maxWidth: '240px', padding: '0.22rem 0.45rem', fontSize: '11px' },
        ariaLabel: 'Select Scratch Logic Rule',
        onChange: (e) => {
          activeScratchStackIdx.set(Number((e.target as HTMLSelectElement).value));
          renderBottomScratchPane();
        },
      },
      stacks.map((s, idx) =>
        el('option', { value: String(idx), selected: idx === safeIdx }, `${idx + 1}. ${s.title}`)
      )
    );

    bottomScratchMount.appendChild(
      el('div', { className: 'voxl-row-between' }, [
        el('div', { className: 'voxl-row-gap' }, [
          el('span', { className: 'voxl-pane-title' }, 'SCRATCH LOGIC'),
          stackSelect,
        ]),
        el('div', { className: 'voxl-row-gap' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-btn-small',
              onClick: () => {
                if (!stack) return;
                const fx = triggerSingleStackNow(gameProject, ent, stack.id, performance.now());
                applyBlockEffectsToWorld(fx);
                renderBottomScratchPane();
              },
            },
            `Run (${stack ? stack.executionCount : 0}x)`
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-btn-small',
              onClick: () => switchWorkspaceTab('scratch'),
            },
            'Open Full Scratch Tab'
          ),
        ]),
      ])
    );

    if (stack) {
      bottomScratchMount.appendChild(
        el('div', { className: 'voxl-cblock-wrap' }, [
          el('div', { className: 'voxl-cblock-when' }, [
            el('span', {}, 'WHEN'),
            el('span', { className: 'voxl-cblock-when-pill' }, formatEventBlockSummary(stack.event)),
            el(
              'span',
              {
                className: 'font-mono-num',
                style: { fontSize: '10px', fontWeight: '700', color: '#14161b' },
              },
              'ACTIVE'
            ),
          ]),
          el(
            'div',
            { className: 'voxl-cblock-body' },
            stack.actions.map((act, aIdx) => renderInteractiveActionBlockRow(stack, act, aIdx))
          ),
          el('div', { className: 'voxl-cblock-foot' }),
        ])
      );
    }
  };

  const renderBottomAnimatorPane = () => {
    bottomAnimatorMount.replaceChildren();
    const model = gameProject.models[selectedModelId.get()] || gameProject.models.hero_knight;

    bottomAnimatorMount.appendChild(
      el('div', { className: 'voxl-row-between' }, [
        el('div', { className: 'voxl-row-gap' }, [
          createSvgIcon('sliders', 14),
          el('span', { className: 'voxl-pane-title' }, `ANIMATOR · ${model.name.toUpperCase()}`),
        ]),
        el('div', { className: 'voxl-row-gap' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-btn-small',
              onClick: () => timelinePlayheadPct.set(0),
            },
            '|<<'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-btn-small',
              onClick: () => timelinePlaying.set(!timelinePlaying.get()),
            },
            createComputed(() => (timelinePlaying.get() ? 'PAUSE' : 'PLAY'), [timelinePlaying])
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-btn-small',
              onClick: () => {
                const nextFrame = (selectedFrameIdx.get() + 1) % model.frames.length;
                selectedFrameIdx.set(nextFrame);
                timelinePlayheadPct.set((nextFrame / Math.max(1, model.frames.length)) * 85 + 10);
                syncBuilderStageMesh();
                renderBuilder3DOverlays();
              },
            },
            '>>|'
          ),
        ]),
      ])
    );

    const tracks: Array<{ name: string; keys: number[] }> = [
      { name: 'Player Rig Transform', keys: [12, 42, 74] },
      { name: 'Suspension Bounce', keys: [12, 48, 82] },
      { name: 'Wheel Torque & Spin', keys: [20, 56, 88] },
    ];

    const dopeSheet = el('div', { className: 'voxl-dopesheet' }, [
      el('div', { className: 'voxl-dopesheet-ruler' }, [
        el('span', {}, 'Track / Property'),
        el('div', { className: 'voxl-dopesheet-ticks' }, [
          el('span', {}, '0'),
          el('span', {}, '30'),
          el('span', {}, '60'),
          el('span', {}, '90'),
          el('span', {}, '120'),
          el('span', {}, '150'),
        ]),
      ]),
      ...tracks.map((tr) =>
        el('div', { className: 'voxl-dopesheet-track' }, [
          el('div', { className: 'voxl-dopesheet-track-name truncate' }, tr.name),
          el(
            'div',
            {
              className: 'voxl-dopesheet-lane',
              onClick: (e) => {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const pct = Math.max(0, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100));
                timelinePlayheadPct.set(pct);
                const frameIdx = Math.floor((pct / 100) * model.frames.length);
                selectedFrameIdx.set(Math.max(0, Math.min(model.frames.length - 1, frameIdx)));
                syncBuilderStageMesh();
              },
            },
            tr.keys.map((kPct, idx) =>
              el('span', {
                className: idx === 0 ? 'voxl-keyframe-diamond active' : 'voxl-keyframe-diamond',
                style: { left: `${kPct}%` },
                title: `Keyframe ${idx + 1} (${Math.round(kPct * 1.5)}f)`,
              })
            )
          ),
        ])
      ),
      el('div', {
        className: 'voxl-playhead-line',
        style: {
          left: createComputed(
            () => `calc(150px + (100% - 150px) * ${timelinePlayheadPct.get() / 100})`,
            [timelinePlayheadPct]
          ),
        },
      }),
    ]);

    bottomAnimatorMount.appendChild(dopeSheet);
  };

  // Initial UI population
  renderHierarchyTree();
  renderAssetLibrary();
  renderRightInspector();
  renderBuilder3DOverlays();
  renderScratchFullWorkspace();
  renderBehaviorsFullWorkspace();
  renderBottomScratchPane();
  renderBottomAnimatorPane();

  // --- SDK API Reference Cards ---
  const apiGridContainer = el('div', { className: 'voxl-api-grid' });
  const renderApiCards = (query: string) => {
    const q = query.trim().toLowerCase();
    const filtered = !q
      ? ENGINE_API_MODULES
      : ENGINE_API_MODULES.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.summary.toLowerCase().includes(q) ||
            m.exports.some((ex: string) => ex.toLowerCase().includes(q))
        );

    apiGridContainer.replaceChildren(
      ...filtered.map((mod) =>
        el('div', { className: 'voxl-api-card' }, [
          el('div', {}, [
            el('div', { className: 'voxl-api-card-head' }, [
              el('h3', { className: 'voxl-api-card-title' }, mod.name),
              el('span', { className: 'voxl-api-card-path font-mono-num' }, mod.path),
            ]),
            el('p', { className: 'voxl-api-card-summary' }, mod.summary),
            el(
              'div',
              { className: 'voxl-api-card-exports font-mono-num' },
              `Exports: ${mod.exports.join(', ')}`
            ),
          ]),
          el('div', { className: 'voxl-api-card-code-wrap' }, [
            el('pre', { className: 'voxl-code-pre font-mono-num' }, mod.snippet),
          ]),
        ])
      )
    );
  };
  renderApiCards('');
  scope.subscribe(apiSearch, renderApiCards);

  // ============================================================================
  // ASSEMBLE COMPLETE VOXL STUDIO v0.8.2 SHELL WITH 5 FULL-SCREEN WORKSPACE TABS
  // ============================================================================
  const navModes: Array<{ id: StudioWorkspaceMode; label: string }> = [
    { id: 'scene', label: '[ WORLD ]' },
    { id: 'terrain', label: '[ TERRAIN ]' },
    { id: 'builder', label: '[ ENTITY MAKER ]' },
    { id: 'scratch', label: '[ SCRATCH LOGIC ]' },
    { id: 'behaviors', label: '[ BEHAVIORS ]' },
    { id: 'animator', label: '[ ANIMATOR ]' },
  ];

  const appNode = el('div', { className: 'voxl-shell' }, [
    // 1. Top Bar: VOXL STUDIO v0.8.2 | Full-Screen Workspace Tabs | Telemetry | EXPORT | PLAY LEVEL
    el('header', { className: 'voxl-topbar' }, [
      el('div', { className: 'voxl-brand-group' }, [
        el(
          'a',
          {
            href: '#scene',
            className: 'voxl-brand',
            onClick: (e) => {
              e.preventDefault();
              switchWorkspaceTab('scene');
            },
          },
          'VOXL STUDIO'
        ),
        el('span', { className: 'voxl-version' }, 'v0.8.2'),
      ]),

      el('nav', { className: 'voxl-nav', ariaLabel: 'VOXL Studio Workspaces' }, [
        ...navModes.map((m) =>
          el(
            'button',
            {
              type: 'button',
              className: createComputed(
                () =>
                  !showApiDrawer.get() && workspaceMode.get() === m.id
                    ? 'voxl-nav-tab active'
                    : 'voxl-nav-tab',
                [showApiDrawer, workspaceMode]
              ),
              onClick: () => switchWorkspaceTab(m.id),
            },
            m.label
          )
        ),
        el(
          'button',
          {
            type: 'button',
            className: createComputed(
              () => (showApiDrawer.get() ? 'voxl-nav-tab active' : 'voxl-nav-tab'),
              [showApiDrawer]
            ),
            onClick: () => showApiDrawer.set(!showApiDrawer.get()),
          },
          '[ SDK ]'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-nav-tab',
            ariaLabel: 'Open Central Design System Theme Showcase',
            onClick: openThemeShowcase,
          },
          '[ THEME ]'
        ),
      ]),

      el('div', { className: 'voxl-topbar-right' }, [
        el(
          'div',
          { className: 'voxl-top-telemetry', ariaLabel: 'Engine Performance Telemetry' },
          createComputed(
            () =>
              `${fpsSignal.get()} FPS | ${drawCallsSignal.get()} DC | ${soaMemoryMbSignal.get()} MB`,
            [fpsSignal, drawCallsSignal, soaMemoryMbSignal]
          )
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-export-btn vx-btn-spin',
            ariaLabel: 'Export Standalone HTML or Playable URL',
            onClick: () => {
              void exportModalUI.show();
            },
          },
          'EXPORT GAME'
        ),
        el(
          'button',
          {
            type: 'button',
            className: createComputed(
              () =>
                isPlaying.get()
                  ? 'voxl-play-level-btn playing vx-btn-spin'
                  : 'voxl-play-level-btn vx-btn-spin vx-btn-spin-amber',
              [isPlaying]
            ),
            onClick: togglePlayMode,
          },
          [
            createSvgIcon('play', 12),
            createComputed(() => (isPlaying.get() ? 'STOP LEVEL' : 'PLAY LEVEL'), [isPlaying]),
          ]
        ),
      ]),
    ]),

    // 2. Main Studio Workspace Container
    el('div', { className: 'voxl-workspace' }, [
      // FULL-SCREEN DEDICATED WORKSPACE 1: [ SCRATCH LOGIC ]
      scratchFullscreenMount,

      // FULL-SCREEN DEDICATED WORKSPACE 2: [ BEHAVIORS ]
      behaviorsFullscreenMount,

      // LEFT HOVER-TO-EXPAND SIDEBAR (Visible in [ WORLD EDITOR ])
      el(
        'aside',
        {
          className: createComputed(
            () => (leftPinned.get() ? 'voxl-left-dock pinned' : 'voxl-left-dock'),
            [leftPinned]
          ),
          style: {
            display: createComputed(
              () => (workspaceMode.get() === 'scene' ? 'flex' : 'none'),
              [workspaceMode]
            ),
          },
          ariaLabel: 'Hierarchy and Asset Library Sidebar',
        },
        [
          el('div', { className: 'voxl-dock-minimal-rail' }, [
            el(
              'button',
              {
                type: 'button',
                className: 'voxl-rail-icon-btn active',
                title: 'Scene Hierarchy (Hover to expand)',
                onClick: () => leftPinned.set(!leftPinned.get()),
              },
              [
                createSvgIcon('cube', 15),
                el(
                  'span',
                  {},
                  createComputed(() => `${gameProject.entities.length}`, [logicRefreshTick])
                ),
              ]
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'voxl-rail-icon-btn',
                title: 'Open Full-Screen Scratch Logic Tab',
                onClick: () => switchWorkspaceTab('scratch'),
              },
              [createSvgIcon('code', 15), el('span', {}, 'SCR')]
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'voxl-rail-icon-btn',
                title: 'Open Full-Screen 3D Entity Builder Tab',
                onClick: () => switchWorkspaceTab('builder'),
              },
              [createSvgIcon('truck', 15), el('span', {}, '3D')]
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'voxl-rail-icon-btn',
                title: 'Open Full-Screen Behaviors Tab',
                onClick: () => switchWorkspaceTab('behaviors'),
              },
              [createSvgIcon('sliders', 15), el('span', {}, 'BEH')]
            ),
          ]),

          el('div', { className: 'voxl-left-expanded' }, [
            el('div', { className: 'voxl-pane-header' }, [
              el('span', { className: 'voxl-pane-title' }, 'Hierarchy'),
              el('div', { className: 'voxl-row-gap' }, [
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'voxl-btn-small',
                    onClick: () => {
                      const count =
                        gameProject.entities.filter((e) => e.tag === 'collectible').length + 1;
                      const rx = 25.5 + ((count * 5) % 14);
                      const rz = 27.5 + ((count * 7) % 14);
                      const newEnt: VoxlGameEntity = {
                        id: `entity_node_${Date.now()}`,
                        name: `Cliff Node #${count}`,
                        tag: 'collectible',
                        modelId: 'sky_crystal',
                        position: [rx, 16, rz],
                        spawnPosition: [rx, 16, rz],
                        velocity: [0, 0, 0],
                        rotationY: 0,
                        grounded: false,
                        hp: 50,
                        maxHp: 50,
                        active: true,
                        animTime: 0,
                        currentFrame: 0,
                        collisionRadius: 1.35,
                        behaviors: [createBehaviorInstance('hover')],
                        blockStacks: [],
                        lastCollisionByEntityId: {},
                      };
                      gameProject.entities.push(newEnt);
                      selectedEntityId.set(newEnt.id);
                      syncEntityMeshesAndHud();
                      renderHierarchyTree();
                      renderRightInspector();
                      logicRefreshTick.set(logicRefreshTick.get() + 1);
                    },
                  },
                  '+ Node'
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    'data-testid': 'pin-left-dock',
                    className: createComputed(
                      () => (leftPinned.get() ? 'voxl-pin-btn active' : 'voxl-pin-btn'),
                      [leftPinned]
                    ),
                    onClick: () => leftPinned.set(!leftPinned.get()),
                  },
                  createComputed(() => (leftPinned.get() ? 'PINNED' : 'PIN'), [leftPinned])
                ),
              ]),
            ]),
            hierarchyTreeMount,

            el('div', { className: 'voxl-pane-header' }, [
              el('span', { className: 'voxl-pane-title' }, 'Asset Manager / Library'),
              el('span', { className: 'voxl-muted-sm font-mono-num' }, '3D Models'),
            ]),
            assetLibraryMount,
          ]),
        ]
      ),

      // CENTER 3D VIEWPORT STAGE (Shared by [ WORLD EDITOR ], [ TERRAIN MAKER ], [ 3D ENTITY BUILDER ], and [ ANIMATOR ])
      el('div', { className: 'voxl-center-column' }, [
        el('div', { className: 'voxl-viewport-stage' }, [
          canvasMount,
          hudOverlayMount,

          // ZERO-DEPENDENCY VOXEL TERRAIN & WORLD MAKER OVERLAY (Visible only when workspaceMode === 'terrain')
          terrainMakerMount,

          // ZERO-DEPENDENCY VOXEL ENTITY, VEHICLE & CHARACTER MAKER OVERLAY (Visible only when workspaceMode === 'builder')
          entityMakerMount,

          // Top-Left Viewport Badges (Hidden in [ TERRAIN MAKER ] & [ 3D ENTITY BUILDER ])
          el(
            'div',
            {
              className: 'voxl-vp-top-left',
              style: {
                display: createComputed(
                  () =>
                    workspaceMode.get() === 'terrain' || workspaceMode.get() === 'builder'
                      ? 'none'
                      : 'flex',
                  [workspaceMode]
                ),
              },
            },
            [
              el(
                'div',
                { className: 'voxl-vp-badge' },
                createComputed(
                  () =>
                    workspaceMode.get() === 'builder'
                      ? '3D Entity Voxel Turntable Studio (Real-Time 3D Raycast Sculpting)'
                      : workspaceMode.get() === 'animator'
                        ? '3D Animator Stage (Real-Time Keyframe Pose Turntable)'
                        : '3D World Editor',
                  [workspaceMode]
                )
              ),
              el(
                'div',
                {
                  className: 'voxl-vp-badge',
                  style: {
                    display: createComputed(
                      () => (workspaceMode.get() === 'scene' ? 'inline-flex' : 'none'),
                      [workspaceMode]
                    ),
                  },
                },
                [
                  el('span', {}, 'Tool:'),
                  ...(
                    [
                      { id: 'orbit', label: 'Orbit / Select' },
                      { id: 'place', label: '+ Place Voxel' },
                      { id: 'carve', label: '- Carve Voxel' },
                      { id: 'blast', label: 'Crater Blast' },
                      { id: 'moveEntity', label: 'Move Entity' },
                    ] as Array<{ id: ViewportTool; label: string }>
                  ).map((t) =>
                    el(
                      'button',
                      {
                        type: 'button',
                        className: createComputed(
                          () =>
                            toolMode.get() === t.id
                              ? 'voxl-vp-badge-btn active'
                              : 'voxl-vp-badge-btn',
                          [toolMode]
                        ),
                        onClick: () => toolMode.set(t.id),
                      },
                      t.label
                    )
                  ),
                ]
              ),
              // 3D World Block Material Picker when Place 3D Voxel is active
              el(
                'div',
                {
                  className: 'voxl-vp-badge',
                  style: {
                    display: createComputed(
                      () =>
                        workspaceMode.get() === 'scene' && toolMode.get() === 'place'
                          ? 'inline-flex'
                          : 'none',
                      [workspaceMode, toolMode]
                    ),
                  },
                },
                [
                  el('span', {}, 'Block:'),
                  ...BLOCK_CATALOG.map((blk) =>
                    el(
                      'button',
                      {
                        type: 'button',
                        className: createComputed(
                          () =>
                            selectedMaterial.get() === blk.id
                              ? 'voxl-vp-badge-btn active'
                              : 'voxl-vp-badge-btn',
                          [selectedMaterial]
                        ),
                        onClick: () => selectedMaterial.set(blk.id),
                      },
                      blk.name
                    )
                  ),
                ]
              ),
            ]
          ),

          // Top-Right Viewport Badges (Hidden in [ TERRAIN MAKER ] & [ 3D ENTITY BUILDER ])
          el(
            'div',
            {
              className: 'voxl-vp-top-right',
              style: {
                display: createComputed(
                  () =>
                    workspaceMode.get() === 'terrain' || workspaceMode.get() === 'builder'
                      ? 'none'
                      : 'flex',
                  [workspaceMode]
                ),
              },
            },
            [
              el('div', { className: 'voxl-vp-badge' }, [
                el('span', {}, 'Camera:'),
                el(
                  'button',
                  {
                    type: 'button',
                    className: createComputed(
                      () =>
                        cameraProjectionMode.get() === 'perspective'
                          ? 'voxl-vp-badge-btn active'
                          : 'voxl-vp-badge-btn',
                      [cameraProjectionMode]
                    ),
                    onClick: () => cameraProjectionMode.set('perspective'),
                  },
                  'Perspective'
                ),
                el('span', { className: 'voxl-muted' }, '|'),
                el(
                  'button',
                  {
                    type: 'button',
                    className: createComputed(
                      () =>
                        cameraProjectionMode.get() === 'ortho'
                          ? 'voxl-vp-badge-btn active'
                          : 'voxl-vp-badge-btn',
                      [cameraProjectionMode]
                    ),
                    onClick: () => cameraProjectionMode.set('ortho'),
                  },
                  'Ortho'
                ),
              ]),
              el(
                'div',
                { className: 'voxl-vp-badge' },
                createComputed(
                  () =>
                    `Grid: 10cm | Score: ${scoreSignal.get()} | Rig HP: ${heroHpSignal.get()}%`,
                  [scoreSignal, heroHpSignal]
                )
              ),
            ]
          ),

          // Bottom-Left 3D Axis Triad + Live Status Readout (Hidden in [ TERRAIN MAKER ] & [ 3D ENTITY BUILDER ])
          el(
            'div',
            {
              className: 'voxl-vp-bottom-left',
              style: {
                display: createComputed(
                  () =>
                    workspaceMode.get() === 'terrain' || workspaceMode.get() === 'builder'
                      ? 'none'
                      : 'flex',
                  [workspaceMode]
                ),
              },
            },
            [
              el('div', { className: 'voxl-vp-badge' }, [
                createSvgIcon('triad', 16),
                el('span', {}, 'XYZ Gizmo'),
              ]),
              el(
                'div',
                {
                  className: 'voxl-vp-badge',
                  style: { maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis' },
                },
                createComputed(() => eventBannerSignal.get(), [eventBannerSignal])
              ),
            ]
          ),

          // Bottom-Right Quick Physics & Destruction Test Controls (World Editor)
          el(
            'div',
            {
              className: 'voxl-vp-bottom-right',
              style: {
                display: createComputed(
                  () => (workspaceMode.get() === 'scene' ? 'flex' : 'none'),
                  [workspaceMode]
                ),
              },
            },
            [
              el(
                'button',
                {
                  type: 'button',
                  'data-testid': 'trigger-cliff-blast',
                  className: 'voxl-btn-small',
                  onClick: triggerTestCliffImpact,
                },
                'Test Cliff Shatter'
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: 'voxl-btn-small',
                  onClick: () => {
                    if (workspaceMode.get() !== 'scene') switchWorkspaceTab('scene');
                    if (!isPlaying.get()) togglePlayMode();
                    const hero = gameProject.entities.find((e) => e.tag === 'player');
                    if (hero) {
                      hero.velocity[1] = 14.5;
                      hero.grounded = false;
                    }
                  },
                },
                'Test Suspension Jump'
              ),
              el(
                'a',
                {
                  href: './voxl-engine.zip',
                  download: 'voxl-engine.zip',
                  className: 'voxl-btn-small',
                  style: { textDecoration: 'none' },
                },
                'Export Engine SDK'
              ),
            ]
          ),
        ]),

        // BOTTOM HOVER-TO-EXPAND BAR (Auto-expanded in [ ANIMATOR ], Hover-to-Expand in [ WORLD EDITOR ])
        el(
          'section',
          {
            className: createComputed(
              () =>
                bottomPinned.get() || workspaceMode.get() === 'animator'
                  ? 'voxl-bottom-dock pinned'
                  : 'voxl-bottom-dock',
              [bottomPinned, workspaceMode]
            ),
            style: {
              display: createComputed(
                () =>
                  workspaceMode.get() === 'scene' || workspaceMode.get() === 'animator'
                    ? 'flex'
                    : 'none',
                [workspaceMode]
              ),
            },
            ariaLabel: 'Scratch Logic and Animator Timeline Dock',
          },
          [
            el('div', { className: 'voxl-bottom-summary-bar' }, [
              el('div', { className: 'voxl-bottom-tabs' }, [
                el('span', { className: 'voxl-bottom-tab-item amber' }, 'Asset Library'),
                el('span', { className: 'voxl-muted' }, '|'),
                el('span', { className: 'voxl-bottom-tab-item' }, 'Scratch Logic Preview'),
                el('span', { className: 'voxl-muted' }, '|'),
                el('span', { className: 'voxl-bottom-tab-item' }, 'Animator Timeline'),
                el('span', { className: 'voxl-muted' }, '|'),
                el(
                  'span',
                  { className: 'voxl-muted-sm font-mono-num' },
                  createComputed(
                    () =>
                      `Debris Active: ${activeDebrisSignal.get()} | 3D Cursor: ${hoveredVoxelSignal.get()}`,
                    [activeDebrisSignal, hoveredVoxelSignal]
                  )
                ),
              ]),
              el('div', { className: 'voxl-bottom-status' }, [
                el('span', {}, 'Hover to expand or click PIN'),
                el(
                  'button',
                  {
                    type: 'button',
                    'data-testid': 'pin-bottom-dock',
                    className: createComputed(
                      () => (bottomPinned.get() ? 'voxl-pin-btn active' : 'voxl-pin-btn'),
                      [bottomPinned]
                    ),
                    onClick: () => bottomPinned.set(!bottomPinned.get()),
                  },
                  createComputed(() => (bottomPinned.get() ? 'PINNED' : 'PIN'), [bottomPinned])
                ),
              ]),
            ]),

            el('div', { className: 'voxl-bottom-split' }, [
              bottomScratchMount,
              bottomAnimatorMount,
            ]),
          ]
        ),
      ]),

      // RIGHT HOVER-TO-EXPAND SIDEBAR (Visible in [ WORLD EDITOR ])
      el(
        'aside',
        {
          className: createComputed(
            () => (rightPinned.get() ? 'voxl-right-dock pinned' : 'voxl-right-dock'),
            [rightPinned]
          ),
          style: {
            display: createComputed(
              () => (workspaceMode.get() === 'scene' ? 'flex' : 'none'),
              [workspaceMode]
            ),
          },
          ariaLabel: 'Behaviors and Inspector Sidebar',
        },
        [
          el('div', { className: 'voxl-dock-minimal-rail' }, [
            el(
              'button',
              {
                type: 'button',
                className: 'voxl-rail-icon-btn active',
                title: 'Quick Inspector (Hover to expand)',
                onClick: () => rightPinned.set(!rightPinned.get()),
              },
              [createSvgIcon('sliders', 15), el('span', {}, 'INS')]
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'voxl-rail-icon-btn',
                title: 'Open Full-Screen Behaviors Tab',
                onClick: () => switchWorkspaceTab('behaviors'),
              },
              [createSvgIcon('cube', 15), el('span', {}, 'BEH')]
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'voxl-rail-icon-btn',
                title: 'Open Full-Screen 3D Entity Builder',
                onClick: () => switchWorkspaceTab('builder'),
              },
              [createSvgIcon('truck', 15), el('span', {}, '3D')]
            ),
          ]),

          el('div', { className: 'voxl-right-expanded' }, [
            el('div', { className: 'voxl-pane-header' }, [
              el('span', { className: 'voxl-pane-title' }, 'BEHAVIORS & INSPECTOR'),
              el(
                'button',
                {
                  type: 'button',
                  'data-testid': 'pin-right-dock',
                  className: createComputed(
                    () => (rightPinned.get() ? 'voxl-pin-btn active' : 'voxl-pin-btn'),
                    [rightPinned]
                  ),
                  onClick: () => rightPinned.set(!rightPinned.get()),
                },
                createComputed(() => (rightPinned.get() ? 'PINNED' : 'PIN'), [rightPinned])
              ),
            ]),
            rightInspectorMount,
          ]),
        ]
      ),

      // SDK API Reference Overlay Drawer
      el(
        'div',
        {
          className: createComputed(
            () => (showApiDrawer.get() ? 'voxl-api-drawer open' : 'voxl-api-drawer'),
            [showApiDrawer]
          ),
        },
        [
          el('div', { className: 'voxl-api-inner' }, [
            el('div', { className: 'voxl-api-header' }, [
              el('div', {}, [
                el(
                  'h2',
                  { className: 'voxl-api-title' },
                  'VOXL Engine SDK — Zero-Dependency Architecture'
                ),
                el(
                  'p',
                  { className: 'voxl-api-subtitle' },
                  'All 5 workspaces (World Editor, 3D Entity Builder, Scratch Logic, Behaviors, Animator) run 100% on src/engine/ with zero third-party runtime dependencies.'
                ),
              ]),
              el(
                'button',
                {
                  type: 'button',
                  className: 'voxl-btn-small',
                  onClick: () => showApiDrawer.set(false),
                },
                'Close SDK Docs'
              ),
            ]),
            el('div', { className: 'voxl-api-toolbar' }, [
              el('div', { className: 'voxl-search-wrap' }, [
                el('input', {
                  type: 'text',
                  placeholder: 'Filter engine modules...',
                  className: 'voxl-search-input',
                  onInput: (e) => apiSearch.set((e.target as HTMLInputElement).value),
                }),
              ]),
            ]),
            apiGridContainer,
          ]),
        ]
      ),
    ]),
  ]);

  rootElement.replaceChildren(appNode);
  handleResize();

  // --- Main 60 FPS Engine + Physics + Debris + Playhead Loop ---
  let rafId = 0;
  let lastTime = performance.now();
  let telemetryAccumulator = 0;

  const animate = (now: number) => {
    rafId = requestAnimationFrame(animate);
    profiler.beginFrame();

    const dt = Math.min((now - lastTime) / 1000, 0.1);
    const elapsedSec = now / 1000;
    lastTime = now;

    if (timelinePlaying.get()) {
      timelinePlayheadPct.set((timelinePlayheadPct.get() + dt * 18) % 95);
    }

    // Step Animator turntable preview frame cycling when in Animator mode
    if (workspaceMode.get() === 'animator' && timelinePlaying.get()) {
      const mod = gameProject.models[selectedModelId.get()] || gameProject.models.hero_knight;
      const frame = Math.floor((timelinePlayheadPct.get() / 95) * mod.frames.length) % mod.frames.length;
      if (frame !== selectedFrameIdx.get()) {
        selectedFrameIdx.set(frame);
        syncBuilderStageMesh();
      }
    }

    // Gather player keyboard controls (Spacebar jumps; W/ArrowUp drives forward cleanly)
    const moveX =
      (keysDown.has('d') || keysDown.has('arrowright') ? 1 : 0) -
      (keysDown.has('a') || keysDown.has('arrowleft') ? 1 : 0);
    const moveZ =
      (keysDown.has('s') || keysDown.has('arrowdown') ? 1 : 0) -
      (keysDown.has('w') || keysDown.has('arrowup') ? 1 : 0);
    const jumpPressed = keysDown.has(' ');
    const actionPressed = keysDown.has('e') || keysDown.has('f');

    const pressedThisFrame = justPressedQueue.splice(0, justPressedQueue.length);

    // Collect entities driven by visual JIT Scratch programs so legacy stacks never double-fire
    const jitHandledIds = new Set<string>();
    for (const [entId, prog] of entityCompiledPrograms.entries()) {
      if (prog.allHandlers.length > 0) {
        jitHandledIds.add(entId);
      }
    }

    const runtimeFx = stepGameProjectRuntime(
      gameProject,
      world,
      dt,
      elapsedSec,
      now,
      isPlaying.get(),
      {
        moveX,
        moveZ,
        jumpPressed,
        actionPressed,
        keysDown,
      },
      pressedThisFrame,
      jitHandledIds
    );
    applyBlockEffectsToWorld(runtimeFx);

    // Execute zero-allocation JIT-compiled Scratch block programs (new Function('ctx', ...))
    if (isPlaying.get()) {
      const JIT_COLLISION_COOLDOWN_MS = 450;
      for (let i = 0; i < gameProject.entities.length; i++) {
        const ent = gameProject.entities[i];
        if (!ent.active) continue;
        const prog = entityCompiledPrograms.get(ent.id);
        if (!prog || prog.allHandlers.length === 0) continue;
        const host = getOrCreateEntityBlockHost(ent);
        host.dt = dt;
        host.elapsedTime = elapsedSec;

        for (let t = 0; t < prog.onTickHandlers.length; t++) {
          prog.onTickHandlers[t].fn(host);
        }
        for (let k = 0; k < pressedThisFrame.length; k++) {
          const keyHandlers = prog.onKeyPressedHandlers.get(pressedThisFrame[k].toUpperCase());
          if (keyHandlers) {
            for (let h = 0; h < keyHandlers.length; h++) {
              keyHandlers[h].fn(host);
            }
          }
        }
        if (prog.onCollideTagHandlers.size > 0) {
          for (let j = 0; j < gameProject.entities.length; j++) {
            if (i === j) continue;
            const other = gameProject.entities[j];
            if (!other.active) continue;
            const collideHandlers = prog.onCollideTagHandlers.get(other.tag);
            if (!collideHandlers || collideHandlers.length === 0) continue;
            const dx = ent.position[0] - other.position[0];
            const dy = ent.position[1] - other.position[1];
            const dz = ent.position[2] - other.position[2];
            const minRadius = ent.collisionRadius + other.collisionRadius;
            if (dx * dx + dy * dy + dz * dz <= minRadius * minRadius) {
              const lastHit = ent.lastCollisionByEntityId[other.id] ?? -99999;
              if (now - lastHit >= JIT_COLLISION_COOLDOWN_MS) {
                ent.lastCollisionByEntityId[other.id] = now;
                for (let h = 0; h < collideHandlers.length; h++) {
                  collideHandlers[h].fn(host);
                }
              }
            }
          }
        }
      }
    }

    // Advance time-sliced procedural terrain generation (4.0ms frame budget)
    if (terrainMakerUI) {
      terrainMakerUI.tickTimeSlicedGeneration();
    }

    // Advance Zero-Dependency Voxel Entity Maker (Pose Playback & Live Physics Sandbox)
    if (workspaceMode.get() === 'builder' && entityMakerUI) {
      entityMakerUI.tick(dt);
    }

    if (workspaceMode.get() === 'scene') {
      syncEntityMeshesAndHud();
    }

    const activeDebrisCount = stepDemoDebrisPhysics(world, dt);
    while (debrisMeshes.length < activeDebrisCount) {
      const m = new Mesh(debrisCubeGeom, new MeshLambertMaterial({ color: 0xf5b027 }));
      debrisGroup.add(m);
      debrisMeshes.push(m);
    }
    const showWorldDebris = workspaceMode.get() === 'scene' || workspaceMode.get() === 'terrain';
    let meshIdx = 0;
    if (showWorldDebris && activeDebrisCount > 0) {
      for (let slot = 0; slot < world.maxDebris && meshIdx < debrisMeshes.length; slot++) {
        if (world.debrisActive[slot] !== 1) continue;
        const mesh = debrisMeshes[meshIdx++];
        mesh.visible = true;
        const s3 = slot * 3;
        mesh.position.set(
          world.debrisPositions[s3],
          world.debrisPositions[s3 + 1],
          world.debrisPositions[s3 + 2]
        );
        mesh.rotation.x += dt * 3.8;
        mesh.rotation.y += dt * 4.4;
        (mesh.material as MeshLambertMaterial).color.setHex(world.debrisColors[slot]);
      }
    }
    for (let i = meshIdx; i < debrisMeshes.length; i++) {
      debrisMeshes[i].visible = false;
    }

    // Update Camera Orbit or Play Mode Third-Person Follow
    if (isPlaying.get() && workspaceMode.get() === 'scene') {
      const hero = gameProject.entities.find((e) => e.tag === 'player');
      if (hero) {
        cameraState.target.x += (hero.position[0] - cameraState.target.x) * Math.min(1, dt * 7);
        cameraState.target.y +=
          (hero.position[1] + 1.5 - cameraState.target.y) * Math.min(1, dt * 7);
        cameraState.target.z += (hero.position[2] - cameraState.target.z) * Math.min(1, dt * 7);
      }
    }

    if (cameraProjectionMode.get() === 'ortho') {
      applyCameraProjection();
    }

    const cosPitch = Math.cos(cameraState.pitch);
    const camX =
      cameraState.target.x + cameraState.distance * cosPitch * Math.sin(cameraState.yaw);
    const camY = cameraState.target.y + cameraState.distance * Math.sin(cameraState.pitch);
    const camZ =
      cameraState.target.z + cameraState.distance * cosPitch * Math.cos(cameraState.yaw);
    camera.position.set(camX, camY, camZ);
    camera.lookAt(cameraState.target);
    camera.updateMatrixWorld();

    if (potatoMaterial.uniforms.uCameraPos) {
      (potatoMaterial.uniforms.uCameraPos.value as Vector3).copy(camera.position);
    }

    chunkBatcher.update(null, camera);
    hud.syncWithCamera(camera, renderer.domElement.clientWidth, renderer.domElement.clientHeight);

    vignettePass.enabled = enableVignette.get();
    composer.render(dt);

    profiler.endFrame({
      frameDeltaMs: dt * 1000,
      physicsTotalMs: 0.4,
      physicsSteps: 1,
      renderMs: 1.8,
      worldUpdateMs: 0.2,
      debrisUpdateMs: 0.2,
      activeBodies: gameProject.entities.length,
      totalBodies: gameProject.entities.length,
      activeDebris: activeDebrisCount,
      visibleChunks: chunkBatcher.visibleChunks.length,
      dirtyChunks: 0,
    });

    telemetryAccumulator += dt;
    if (telemetryAccumulator >= 0.25) {
      telemetryAccumulator = 0;
      const snap = profiler.getSnapshot();
      fpsSignal.set(Math.max(1, Math.round(snap.fps || 1 / Math.max(dt, 0.001))));
      frameMsSignal.set(snap.frameTimeMs.toFixed(1));
      drawCallsSignal.set(renderer.info.render.calls);
      trianglesSignal.set(renderer.info.render.triangles);
      visibleChunksSignal.set(chunkBatcher.visibleChunks.length);
      activeDebrisSignal.set(activeDebrisCount);
      soaMemoryMbSignal.set(42);
    }
  };

  rafId = requestAnimationFrame(animate);
  scope.addCleanup(() => {
    cancelAnimationFrame(rafId);
    hud.dispose();
    chunkBatcher.dispose();
    composer.dispose();
    renderer.dispose();
  });

  return () => {
    scope.dispose();
  };
}
