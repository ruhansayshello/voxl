/**
 * FeatureDependencyScanner.ts — Static Project Graph Analyzer for Voxl Studio
 *
 * Scans serialized scene data, entities, multi-part voxel models, Scratch block graphs,
 * pre-transpiled JIT Scratch code, and render settings to compute the EXACT minimal
 * `RequiredFeatureSet` bitmask + granular slice list needed to run the exported game.
 *
 * Zero external dependencies — runs 100% client-side in < 1 ms.
 */

import type { BlockWorkspaceGraph } from '../blocks/BlockRegistry';
import type { VoxelEntityAsset } from '../entity/VoxelEntityModel';
import type { VoxlGameEntity, VoxlGameProject } from '../../engine/maker/SceneRuntime';

/**
 * 32-bit unsigned feature bitmask packed into both the Standalone HTML manifest
 * and the serverless `#play=...` URL hash (4 bytes total).
 */
export enum FeatureFlag {
  NONE = 0,
  CORE_WEBGL = 1 << 0,
  WEBGPU_BACKEND = 1 << 1,
  ORTHO_CAMERA = 1 << 2,
  LIGHTS_EXTENDED = 1 << 3,
  POTATO_SHADER = 1 << 4,
  POSTFX_COMPOSER = 1 << 5,
  DDA_RAYCAST = 1 << 6,
  TERRAIN_FLOODFILL = 1 << 7,
  INSTANCED_DEBRIS = 1 << 8,
  BEHAVIOR_CHARACTER = 1 << 9,
  BEHAVIOR_VEHICLE = 1 << 10,
  BEHAVIOR_BUOYANCY = 1 << 11,
  BEHAVIOR_THRUSTER = 1 << 12,
  BEHAVIOR_PATROL = 1 << 13,
  BEHAVIOR_COLLECTIBLE = 1 << 14,
  BEHAVIOR_DESTRUCTIBLE = 1 << 15,
  SCRATCH_JIT_RUNTIME = 1 << 16,
}

/**
 * All 15 granular ShaderPass filters supported by `EffectComposer`.
 * Each compiles to its own micro-slice and is 100% stripped unless referenced.
 */
export type PostFxShaderId =
  | 'bloom'
  | 'comic'
  | 'crt'
  | 'pixel'
  | 'vignette'
  | 'nightvision'
  | 'thermal'
  | 'glitch'
  | 'chromatic'
  | 'noir'
  | 'underwater'
  | 'sepia'
  | 'posterize'
  | 'sharpen'
  | 'fog';

export const ALL_POSTFX_SHADERS: readonly PostFxShaderId[] = [
  'bloom',
  'comic',
  'crt',
  'pixel',
  'vignette',
  'nightvision',
  'thermal',
  'glitch',
  'chromatic',
  'noir',
  'underwater',
  'sepia',
  'posterize',
  'sharpen',
  'fog',
] as const;

export type RuntimeSliceId =
  | 'core-math-webgl'
  | 'webgpu-backend'
  | 'ortho-camera'
  | 'lights-extended'
  | 'potato-shader'
  | 'postfx-composer'
  | `postfx-${PostFxShaderId}`
  | 'dda-raycast'
  | 'terrain-floodfill'
  | 'instanced-debris'
  | 'behavior-character'
  | 'behavior-vehicle'
  | 'behavior-buoyancy'
  | 'behavior-thruster'
  | 'behavior-patrol'
  | 'behavior-collectible'
  | 'behavior-destructible'
  | 'scratch-jit-runtime';

export type SliceCategory = 'kernel' | 'renderer' | 'shaders' | 'solvers' | 'behaviors' | 'logic';

export interface RenderExportSettings {
  webgpuEnabled: boolean;
  gpuComputeParticles: boolean;
  potatoAutoFps: boolean;
  cameraProjection: 'perspective' | 'ortho';
  activeShaders: PostFxShaderId[];
  lightTypes: Array<'ambient' | 'directional' | 'point' | 'spot' | 'hemisphere'>;
  terrainFloodFillCollapse: boolean;
  debrisParticlesEnabled: boolean;
}

export interface CompiledScratchExportUnit {
  entityId: string;
  /** Pre-transpiled flat JS function bodies from `BlockCompiler` (no Scratch SVG/JSON metadata!) */
  onStartCode: string[];
  onTickCode: string[];
  onKeyCode: Record<string, string[]>;
  onCollideCode: Record<string, string[]>;
}

export interface ExportableProjectSnapshot {
  projectName: string;
  renderSettings: RenderExportSettings;
  gameProject?: VoxlGameProject;
  entities?: VoxlGameEntity[];
  entityAssets?: VoxelEntityAsset[];
  scratchGraphs?: Record<string, BlockWorkspaceGraph>;
  compiledScratch?: CompiledScratchExportUnit[];
}

export interface SliceAuditEntry {
  id: RuntimeSliceId;
  label: string;
  category: SliceCategory;
  included: boolean;
  reason: string;
}

export interface RequiredFeatureSet {
  /** 32-bit unsigned bitmask of active `FeatureFlag`s */
  bitmask: number;
  /** Ordered list of minimal micro-slices required to boot & run the game */
  slices: RuntimeSliceId[];
  /** Active shader pass IDs needed by scene settings or Scratch blocks */
  shaders: PostFxShaderId[];
  /** Full audit trail of every included AND pruned slice for the creator UI */
  audit: SliceAuditEntry[];
}

const SLICE_CATALOG_META: Record<RuntimeSliceId, { label: string; category: SliceCategory }> = {
  'core-math-webgl': { label: 'Core Kernel (Math + WebGL2 + VoxelWorld)', category: 'kernel' },
  'webgpu-backend': { label: 'WebGPURenderer + GPU Compute Particles', category: 'renderer' },
  'ortho-camera': { label: 'OrthographicCamera Projection', category: 'renderer' },
  'lights-extended': { label: 'Extended Lights (Point / Spot / Hemisphere)', category: 'renderer' },
  'potato-shader': { label: 'VoxelPotatoShader (Auto-FPS Mode)', category: 'shaders' },
  'postfx-composer': { label: 'EffectComposer FBO Pipeline', category: 'shaders' },
  'postfx-bloom': { label: 'ShaderPass: Bloom', category: 'shaders' },
  'postfx-comic': { label: 'ShaderPass: Comic Ink', category: 'shaders' },
  'postfx-crt': { label: 'ShaderPass: Retro CRT', category: 'shaders' },
  'postfx-pixel': { label: 'ShaderPass: Pixelate', category: 'shaders' },
  'postfx-vignette': { label: 'ShaderPass: Vignette', category: 'shaders' },
  'postfx-nightvision': { label: 'ShaderPass: Night Vision', category: 'shaders' },
  'postfx-thermal': { label: 'ShaderPass: Thermal FLIR', category: 'shaders' },
  'postfx-glitch': { label: 'ShaderPass: Glitch Aberration', category: 'shaders' },
  'postfx-chromatic': { label: 'ShaderPass: Chromatic Fringe', category: 'shaders' },
  'postfx-noir': { label: 'ShaderPass: Film Noir', category: 'shaders' },
  'postfx-underwater': { label: 'ShaderPass: Underwater Caustics', category: 'shaders' },
  'postfx-sepia': { label: 'ShaderPass: Vintage Sepia', category: 'shaders' },
  'postfx-posterize': { label: 'ShaderPass: Cel Posterize', category: 'shaders' },
  'postfx-sharpen': { label: 'ShaderPass: Crisp Sharpen', category: 'shaders' },
  'postfx-fog': { label: 'ShaderPass: Atmospheric Depth Fog', category: 'shaders' },
  'dda-raycast': { label: '3D DDA raycastVoxels Solver', category: 'solvers' },
  'terrain-floodfill': { label: 'DynamicTerrainEntity (Flood-Fill Collapse)', category: 'solvers' },
  'instanced-debris': { label: 'InstancedMesh FIFO Debris Recycler', category: 'solvers' },
  'behavior-character': { label: 'SweptCharacterController', category: 'behaviors' },
  'behavior-vehicle': { label: 'Vehicle4x4Suspension', category: 'behaviors' },
  'behavior-buoyancy': { label: 'Buoyancy / Waterline Float', category: 'behaviors' },
  'behavior-thruster': { label: 'SpaceshipThruster / Jetpack', category: 'behaviors' },
  'behavior-patrol': { label: 'PatrolAI Waypoint Solver', category: 'behaviors' },
  'behavior-collectible': { label: 'CollectibleSpin Pickup', category: 'behaviors' },
  'behavior-destructible': { label: 'DestructibleHealth / Crater Hull', category: 'behaviors' },
  'scratch-jit-runtime': { label: 'Compiled Scratch JIT Dispatcher', category: 'logic' },
};

/**
 * Normalizes a human shader name or Scratch dropdown label (e.g. "Comic Ink", "Retro CRT")
 * into a canonical `PostFxShaderId`.
 */
export function normalizeShaderPresetName(raw: string): PostFxShaderId | null {
  const s = raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (!s || s === 'none' || s === 'standard' || s === 'default' || s === 'off') return null;
  if (s.includes('bloom') || s.includes('glow')) return 'bloom';
  if (s.includes('comic') || s.includes('ink') || s.includes('outline')) return 'comic';
  if (s.includes('crt') || s.includes('scanline')) return 'crt';
  if (s.includes('pixel')) return 'pixel';
  if (s.includes('vignette')) return 'vignette';
  if (s.includes('night')) return 'nightvision';
  if (s.includes('thermal') || s.includes('heat')) return 'thermal';
  if (s.includes('glitch')) return 'glitch';
  if (s.includes('chroma')) return 'chromatic';
  if (s.includes('noir') || s.includes('mono')) return 'noir';
  if (s.includes('underwater') || s.includes('aqua')) return 'underwater';
  if (s.includes('sepia')) return 'sepia';
  if (s.includes('poster')) return 'posterize';
  if (s.includes('sharp')) return 'sharpen';
  if (s.includes('fog')) return 'fog';
  return null;
}

/**
 * Performs static dependency analysis over the entire project snapshot and emits
 * the strictly pruned `RequiredFeatureSet` bitmask + ordered slice manifest.
 */
export function scanProjectDependencies(snapshot: ExportableProjectSnapshot): RequiredFeatureSet {
  const rs = snapshot.renderSettings;
  const entities = snapshot.entities ?? snapshot.gameProject?.entities ?? [];
  const entityAssets = snapshot.entityAssets ?? [];
  const scratchGraphs = snapshot.scratchGraphs ?? {};
  const compiledScratch = snapshot.compiledScratch ?? [];

  let bitmask = FeatureFlag.CORE_WEBGL;
  const reasons = new Map<RuntimeSliceId, string>();
  const activeShaderSet = new Set<PostFxShaderId>();

  const requireSlice = (id: RuntimeSliceId, flag: FeatureFlag, reason: string) => {
    bitmask |= flag;
    if (!reasons.has(id)) {
      reasons.set(id, reason);
    }
  };

  reasons.set('core-math-webgl', 'Always required base WebGL2 + Math + VoxelWorld kernel');

  // 1. Renderer Backend (strip WebGPU unless explicitly enabled)
  if (rs.webgpuEnabled || rs.gpuComputeParticles) {
    requireSlice(
      'webgpu-backend',
      FeatureFlag.WEBGPU_BACKEND,
      rs.gpuComputeParticles
        ? 'Enabled by GPU Compute Particles setting'
        : 'Enabled by WebGPU Renderer project setting'
    );
  }

  // 2. Camera Projection (strip OrthographicCamera unless active)
  if (rs.cameraProjection === 'ortho') {
    requireSlice('ortho-camera', FeatureFlag.ORTHO_CAMERA, 'Scene uses Orthographic projection');
  }

  // 3. Extended Lights (strip Point / Spot / Hemisphere when only Ambient + Directional used)
  const extLights = rs.lightTypes.filter(
    (lt) => lt === 'point' || lt === 'spot' || lt === 'hemisphere'
  );
  if (extLights.length > 0) {
    requireSlice(
      'lights-extended',
      FeatureFlag.LIGHTS_EXTENDED,
      `Scene uses ${Array.from(new Set(extLights)).join(', ')} light(s)`
    );
  }

  // 4. Potato / Auto-FPS Shader
  if (rs.potatoAutoFps) {
    requireSlice(
      'potato-shader',
      FeatureFlag.POTATO_SHADER,
      'Enabled by Auto-FPS / Potato Shader setting'
    );
  }

  // 5. Scene-configured Post-FX Shaders
  for (let i = 0; i < rs.activeShaders.length; i++) {
    const sh = rs.activeShaders[i];
    if (ALL_POSTFX_SHADERS.includes(sh)) {
      activeShaderSet.add(sh);
      reasons.set(`postfx-${sh}`, 'Enabled in Scene Render Settings');
    }
  }

  // 6. Voxel World Solvers (Terrain Collapse & Debris from Scene Settings)
  if (rs.terrainFloodFillCollapse) {
    requireSlice(
      'terrain-floodfill',
      FeatureFlag.TERRAIN_FLOODFILL,
      'Terrain Flood-Fill Structural Collapse enabled'
    );
  }
  if (rs.debrisParticlesEnabled) {
    requireSlice(
      'instanced-debris',
      FeatureFlag.INSTANCED_DEBRIS,
      'Voxel Debris / Particle Spawner enabled'
    );
  }

  // 7. Scan Scene Entities (GDevelop-Style Behaviors & Legacy Scratch Stacks)
  for (let i = 0; i < entities.length; i++) {
    const ent = entities[i];

    for (let b = 0; b < ent.behaviors.length; b++) {
      const beh = ent.behaviors[b];
      if (!beh.enabled) continue;
      if (beh.type === 'platformer') {
        requireSlice(
          'behavior-character',
          FeatureFlag.BEHAVIOR_CHARACTER,
          `Attached to entity "${ent.name}"`
        );
      } else if (beh.type === 'topDown') {
        requireSlice(
          'behavior-vehicle',
          FeatureFlag.BEHAVIOR_VEHICLE,
          `Attached 4x4/top-down rig controller on "${ent.name}"`
        );
        requireSlice(
          'dda-raycast',
          FeatureFlag.DDA_RAYCAST,
          `Required by wheel suspension raycasting on "${ent.name}"`
        );
      } else if (beh.type === 'patrol' || beh.type === 'hover') {
        requireSlice('behavior-patrol', FeatureFlag.BEHAVIOR_PATROL, `Attached to "${ent.name}"`);
      } else if (beh.type === 'debrisOnDestroy') {
        requireSlice(
          'behavior-destructible',
          FeatureFlag.BEHAVIOR_DESTRUCTIBLE,
          `Attached to "${ent.name}"`
        );
        requireSlice(
          'instanced-debris',
          FeatureFlag.INSTANCED_DEBRIS,
          `Required for shatter cubes on "${ent.name}"`
        );
      }
    }

    if (ent.tag === 'collectible' && ent.active) {
      requireSlice(
        'behavior-collectible',
        FeatureFlag.BEHAVIOR_COLLECTIBLE,
        `Collectible pickup entity "${ent.name}"`
      );
    }

    // Legacy SceneRuntime Scratch stacks
    for (let s = 0; s < ent.blockStacks.length; s++) {
      const stack = ent.blockStacks[s];
      if (!stack.enabled || stack.actions.length === 0) continue;
      requireSlice(
        'scratch-jit-runtime',
        FeatureFlag.SCRATCH_JIT_RUNTIME,
        `Active logic script "${stack.title}"`
      );
      for (let a = 0; a < stack.actions.length; a++) {
        const act = stack.actions[a];
        if (act.type === 'spawnDebrisBurst' || act.type === 'spawnVoxelBlast') {
          requireSlice(
            'instanced-debris',
            FeatureFlag.INSTANCED_DEBRIS,
            `Used by Scratch action "${act.type}"`
          );
        }
        if (act.type === 'spawnVoxelBlast') {
          requireSlice(
            'terrain-floodfill',
            FeatureFlag.TERRAIN_FLOODFILL,
            `Used by crater carving action in "${stack.title}"`
          );
        }
        if (act.type === 'showHudBanner' && typeof act.textParam === 'string') {
          const detected = normalizeShaderPresetName(act.textParam);
          if (detected) {
            activeShaderSet.add(detected);
            reasons.set(`postfx-${detected}`, `Referenced by Scratch block in "${stack.title}"`);
          }
        }
      }
    }
  }

  // 8. Scan Multi-Part VoxelEntityAssets (Entity Maker Behaviors)
  for (let i = 0; i < entityAssets.length; i++) {
    const asset = entityAssets[i];
    for (let b = 0; b < asset.behaviors.length; b++) {
      const beh = asset.behaviors[b];
      if (!beh.enabled) continue;
      switch (beh.type) {
        case 'character_controller':
          requireSlice(
            'behavior-character',
            FeatureFlag.BEHAVIOR_CHARACTER,
            `Attached to "${asset.name}"`
          );
          break;
        case 'wheel_suspension_4x4':
          requireSlice(
            'behavior-vehicle',
            FeatureFlag.BEHAVIOR_VEHICLE,
            `Attached to "${asset.name}"`
          );
          requireSlice(
            'dda-raycast',
            FeatureFlag.DDA_RAYCAST,
            `4x4 Wheel Suspension ground rays on "${asset.name}"`
          );
          break;
        case 'buoyancy_float':
          requireSlice(
            'behavior-buoyancy',
            FeatureFlag.BEHAVIOR_BUOYANCY,
            `Attached to "${asset.name}"`
          );
          break;
        case 'thruster':
          requireSlice(
            'behavior-thruster',
            FeatureFlag.BEHAVIOR_THRUSTER,
            `Attached to "${asset.name}"`
          );
          requireSlice(
            'instanced-debris',
            FeatureFlag.INSTANCED_DEBRIS,
            `Thruster exhaust voxel sparks on "${asset.name}"`
          );
          break;
        case 'destructible_split':
          requireSlice(
            'behavior-destructible',
            FeatureFlag.BEHAVIOR_DESTRUCTIBLE,
            `Attached to "${asset.name}"`
          );
          requireSlice(
            'instanced-debris',
            FeatureFlag.INSTANCED_DEBRIS,
            `Voxel shatter debris on "${asset.name}"`
          );
          if (beh.params.floodFillSplit !== false) {
            requireSlice(
              'terrain-floodfill',
              FeatureFlag.TERRAIN_FLOODFILL,
              `Flood-Fill Island Splitting enabled on "${asset.name}"`
            );
          }
          break;
      }
    }
  }

  // 9. Scan Visual Scratch BlockWorkspaceGraphs (src/editor/blocks/)
  for (const [entId, graph] of Object.entries(scratchGraphs)) {
    const blockList = Object.values(graph.blocks);
    if (blockList.length === 0) continue;
    requireSlice(
      'scratch-jit-runtime',
      FeatureFlag.SCRATCH_JIT_RUNTIME,
      `Visual Scratch graph on "${entId}" (${blockList.length} blocks)`
    );

    for (let i = 0; i < blockList.length; i++) {
      const blk = blockList[i];
      const op = blk.opcode;

      // 3D DDA Raycasting sensing blocks
      if (op.includes('raycast') || op.includes('distance_to_voxel')) {
        requireSlice(
          'dda-raycast',
          FeatureFlag.DDA_RAYCAST,
          `Used by Scratch sensing block "${op}"`
        );
      }

      // Voxel destruction & debris spawners
      if (op.includes('carve_sphere') || op.includes('spawn_debris') || op.includes('explode')) {
        requireSlice(
          'instanced-debris',
          FeatureFlag.INSTANCED_DEBRIS,
          `Used by Scratch FX/Voxel block "${op}"`
        );
      }
      if (op.includes('flood_fill') || op.includes('collapse')) {
        requireSlice(
          'terrain-floodfill',
          FeatureFlag.TERRAIN_FLOODFILL,
          `Used by Scratch block "${op}"`
        );
      }

      // Dynamic Camera Shader / Filter blocks (`looks_set_shader`)
      if (op.includes('shader') || op.includes('filter')) {
        for (const inp of Object.values(blk.inputs)) {
          const parsed = normalizeShaderPresetName(String(inp.literal));
          if (parsed) {
            activeShaderSet.add(parsed);
            reasons.set(`postfx-${parsed}`, `Referenced by Scratch block [${op}: ${inp.literal}]`);
          }
        }
      }
    }
  }

  // 10. Scan Pre-Compiled Scratch JIT JS strings (fallback check when AST already stripped)
  for (let i = 0; i < compiledScratch.length; i++) {
    const unit = compiledScratch[i];
    const allCode = [
      ...unit.onStartCode,
      ...unit.onTickCode,
      ...Object.values(unit.onKeyCode).flat(),
      ...Object.values(unit.onCollideCode).flat(),
    ].join('\n');
    if (!allCode.trim()) continue;

    requireSlice(
      'scratch-jit-runtime',
      FeatureFlag.SCRATCH_JIT_RUNTIME,
      `Pre-transpiled Scratch JIT code for "${unit.entityId}"`
    );

    if (allCode.includes('raycast') || allCode.includes('distanceToVoxel')) {
      requireSlice('dda-raycast', FeatureFlag.DDA_RAYCAST, 'Referenced in compiled Scratch JIT code');
    }
    if (allCode.includes('spawnDebris') || allCode.includes('carveVoxelSphere')) {
      requireSlice(
        'instanced-debris',
        FeatureFlag.INSTANCED_DEBRIS,
        'Referenced in compiled Scratch JIT code'
      );
    }
    if (allCode.includes('floodFill') || allCode.includes('collapseIsland')) {
      requireSlice(
        'terrain-floodfill',
        FeatureFlag.TERRAIN_FLOODFILL,
        'Referenced in compiled Scratch JIT code'
      );
    }
    const shaderRegex = /setShaderPreset\(\s*['"]([^'"]+)['"]\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = shaderRegex.exec(allCode)) !== null) {
      const parsed = normalizeShaderPresetName(m[1]);
      if (parsed) {
        activeShaderSet.add(parsed);
        reasons.set(`postfx-${parsed}`, `Called by setShaderPreset("${m[1]}") in Scratch JIT`);
      }
    }
  }

  // 11. Include EffectComposer ONLY if >= 1 Post-FX ShaderPass is actually needed
  const shaders = Array.from(activeShaderSet);
  if (shaders.length > 0) {
    requireSlice(
      'postfx-composer',
      FeatureFlag.POSTFX_COMPOSER,
      `Required to host ${shaders.length} active ShaderPass filter(s)`
    );
  }

  // 12. Build strictly ordered slice array & complete audit report (included + stripped)
  const allPossibleSlices = Object.keys(SLICE_CATALOG_META) as RuntimeSliceId[];
  const slices: RuntimeSliceId[] = [];
  const audit: SliceAuditEntry[] = [];

  for (let i = 0; i < allPossibleSlices.length; i++) {
    const id = allPossibleSlices[i];
    const meta = SLICE_CATALOG_META[id];
    const reason = reasons.get(id);
    const included = reason !== undefined;
    if (included) {
      slices.push(id);
    }
    audit.push({
      id,
      label: meta.label,
      category: meta.category,
      included,
      reason: included ? reason! : 'Unused in project — 100% stripped (0 B)',
    });
  }

  return {
    bitmask: bitmask >>> 0,
    slices,
    shaders,
    audit,
  };
}
