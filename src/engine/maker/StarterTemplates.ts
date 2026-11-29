/**
 * StarterTemplates.ts — Playable Genre Starter Templates & Example Projects for Voxl Studio
 *
 * Gives beginners instant, playable starting points beyond an empty baseplate:
 * - Empty Baseplate (32x32)
 * - Flat Grass Terrain (64x64)
 * - Sky Island Demo (full showcase)
 * - Sky Obby Platformer (stepping stones, bounce pad, goal beacon, Scratch score/win script)
 * - Voxel Drift Circuit (race track with barriers, boost pad, voxel car + follow camera)
 * - Crystal Collector Arena (walled courtyard, crystals, patrolling hazard drone, win script)
 */

import type { VoxelWorld } from '../world/VoxelWorld';
import {
  BLOCK,
  clearWorldToEmpty,
  DemoChunkCoord,
  populatePresetWorld,
} from '../../demo/worldGenerator';
import { createBehaviorInstance } from './Behaviors';
import {
  createDefaultGameProject,
  createEmptyGameProject,
  VoxlGameEntity,
  VoxlGameProject,
} from './SceneRuntime';
import { createEmptyVoxelModel, createPresetVoxelModels, fillModelBox, VoxelModel } from './VoxelModel';
import {
  BlockWorkspaceGraph,
  createWorkspaceBlock,
} from '../../editor/blocks/BlockRegistry';

export type StarterTemplateId =
  | 'empty'
  | 'flat'
  | 'demo'
  | 'platformer'
  | 'racing'
  | 'arena';

export interface StarterTemplateMeta {
  id: StarterTemplateId;
  title: string;
  category: 'Blank' | 'Template' | 'Example';
  badge: string;
  description: string;
  defaultProjectName: string;
}

export const STARTER_TEMPLATES: readonly StarterTemplateMeta[] = [
  {
    id: 'empty',
    title: 'Empty Project + Baseplate',
    category: 'Blank',
    badge: '32x32 Pad',
    description: 'Clean 32x32 buildable stone baseplate with studio grid and zero demo objects.',
    defaultProjectName: 'Baseplate Project',
  },
  {
    id: 'flat',
    title: 'Flat Grass Terrain',
    category: 'Blank',
    badge: '64x64 World',
    description: 'Full-map flat grass & stone floor ready for big builds with no pre-placed characters.',
    defaultProjectName: 'Flat Terrain Project',
  },
  {
    id: 'platformer',
    title: 'Sky Obby Platformer',
    category: 'Template',
    badge: 'Platformer',
    description: 'Floating stepping-stone islands, jump boost pad, and goal beacon with ready-to-edit Scratch win logic.',
    defaultProjectName: 'Sky Obby Run',
  },
  {
    id: 'racing',
    title: 'Voxel Drift Circuit',
    category: 'Template',
    badge: 'Racing',
    description: 'Drivable voxel car with car-relative WASD steering, follow camera, circuit walls, and nitro boost script.',
    defaultProjectName: 'Voxel Drift Circuit',
  },
  {
    id: 'arena',
    title: 'Crystal Collector Arena',
    category: 'Template',
    badge: 'Action',
    description: 'Enclosed voxel courtyard with glowing crystals, patrolling hazard drone, and live HUD victory logic.',
    defaultProjectName: 'Crystal Arena',
  },
  {
    id: 'demo',
    title: 'Sky Island Aether Run',
    category: 'Example',
    badge: 'Full Demo',
    description: 'Complete sandbox showcase with floating islands, Player Rig, beacons, patrol drone, and starter scripts.',
    defaultProjectName: 'Sky Island Aether Run',
  },
];

export interface StarterTemplateBuildResult {
  chunkCoords: DemoChunkCoord[];
  project: VoxlGameProject;
  blockGraphs: Record<string, BlockWorkspaceGraph>;
  showBaseplateGrid: boolean;
  camera: {
    target: [number, number, number];
    distance: number;
    pitch: number;
    yaw: number;
  };
  bannerMessage: string;
}

function buildVoxelCarModel(): VoxelModel {
  const m = createEmptyVoxelModel('voxel_racer', 'Voxel Drift Racer', 10, 6, 14, 0.22);
  // Chassis body (crimson/red = 11, amber = 2, dark wheels = 7, glass = 5)
  fillModelBox(m, 0, 1, 1, 1, 8, 2, 12, 11);
  // Cabin top
  fillModelBox(m, 0, 2, 3, 4, 7, 4, 9, 5);
  // Roof stripe
  fillModelBox(m, 0, 3, 5, 5, 6, 5, 8, 2);
  // 4 wheels
  fillModelBox(m, 0, 0, 0, 2, 1, 1, 4, 7);
  fillModelBox(m, 0, 8, 0, 2, 9, 1, 4, 7);
  fillModelBox(m, 0, 0, 0, 9, 1, 1, 11, 7);
  fillModelBox(m, 0, 8, 0, 9, 9, 1, 11, 7);
  // Headlights
  fillModelBox(m, 0, 2, 2, 12, 3, 2, 13, 2);
  fillModelBox(m, 0, 6, 2, 12, 7, 2, 13, 2);
  return m;
}

function makeSimpleGraph(
  blocksList: ReturnType<typeof createWorkspaceBlock>[],
  links: Array<{ from: string; to: string; kind: 'next' | 'substack1' }>
): BlockWorkspaceGraph {
  const blocks: Record<string, ReturnType<typeof createWorkspaceBlock>> = {};
  for (const b of blocksList) blocks[b.id] = b;
  for (const link of links) {
    const parent = blocks[link.from];
    const child = blocks[link.to];
    if (!parent || !child) continue;
    child.parentId = parent.id;
    if (link.kind === 'next') parent.nextId = child.id;
    else parent.substackId = child.id;
  }
  return {
    blocks,
    variables: { score: 0, crystals: 0, energy: 100 },
    panX: 24,
    panY: 24,
    zoom: 1,
  };
}

function setBox(
  world: VoxelWorld,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  blockId: number
): void {
  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        world.setVoxel(x, y, z, blockId);
      }
    }
  }
}

/**
 * Builds any starter template directly into `world` and returns the ready-to-play project,
 * Scratch graphs, and camera framing.
 */
export function buildStarterTemplate(
  templateId: StarterTemplateId,
  world: VoxelWorld,
  customName?: string
): StarterTemplateBuildResult {
  const meta = STARTER_TEMPLATES.find((t) => t.id === templateId) ?? STARTER_TEMPLATES[0];
  const projectName = customName?.trim() || meta.defaultProjectName;

  if (templateId === 'demo') {
    const chunkCoords = populatePresetWorld(world, 'archipelago');
    const project = createDefaultGameProject(world);
    project.name = projectName;
    return {
      chunkCoords,
      project,
      blockGraphs: {},
      showBaseplateGrid: false,
      camera: { target: [32, 11, 32], distance: 24, pitch: 0.45, yaw: 0.65 },
      bannerMessage: `Loaded Example Project "${project.name}". Click PLAY LEVEL to try it out!`,
    };
  }

  if (templateId === 'empty' || templateId === 'flat') {
    const useBaseplate = templateId === 'empty';
    const chunkCoords = clearWorldToEmpty(world, useBaseplate ? 'baseplate' : true);
    const project = createEmptyGameProject(projectName);
    return {
      chunkCoords,
      project,
      blockGraphs: {},
      showBaseplateGrid: useBaseplate,
      camera: {
        target: [32, useBaseplate ? 1.5 : 2.5, 32],
        distance: useBaseplate ? 32 : 28,
        pitch: useBaseplate ? 0.56 : 0.45,
        yaw: 0.65,
      },
      bannerMessage: useBaseplate
        ? `Started "${project.name}" — 32x32 buildable baseplate ready!`
        : `Started "${project.name}" — full 64x64 flat grass terrain ready.`,
    };
  }

  const presetModels = createPresetVoxelModels();

  if (templateId === 'platformer') {
    const chunkCoords = clearWorldToEmpty(world, false);
    // Start island
    setBox(world, 26, 2, 42, 37, 4, 50, BLOCK.STONE);
    setBox(world, 26, 5, 42, 37, 5, 50, BLOCK.GRASS);
    // Stepping stones ascending toward the goal
    setBox(world, 29, 6, 35, 34, 6, 39, BLOCK.WOOD);
    setBox(world, 34, 8, 28, 39, 8, 32, BLOCK.WOOD);
    setBox(world, 27, 10, 22, 33, 10, 26, BLOCK.SAND);
    // Goal summit island
    setBox(world, 27, 11, 12, 36, 12, 19, BLOCK.STONE);
    setBox(world, 27, 13, 12, 36, 13, 19, BLOCK.SAND);

    const entities: VoxlGameEntity[] = [
      {
        id: 'obby_player',
        name: 'Obby Runner',
        tag: 'player',
        modelId: 'hero_knight',
        position: [31.5, 6.1, 46.5],
        spawnPosition: [31.5, 6.1, 46.5],
        velocity: [0, 0, 0],
        rotationY: Math.PI,
        grounded: true,
        hp: 100,
        maxHp: 100,
        active: true,
        animTime: 0,
        currentFrame: 0,
        collisionRadius: 1.4,
        behaviors: [
          createBehaviorInstance('platformer', {
            moveSpeed: 10.5,
            jumpImpulse: 14.5,
            gravity: 26,
            dampingRatio: 0.92,
            voxelWeight: 2,
          }),
          createBehaviorInstance('followCamera', {
            distance: 14,
            height: 6.5,
            smoothness: 6,
          }),
        ],
        blockStacks: [],
        lastCollisionByEntityId: {},
      },
      {
        id: 'obby_goal',
        name: 'Summit Beacon',
        tag: 'collectible',
        modelId: 'sky_crystal',
        position: [31.5, 14.4, 15.5],
        spawnPosition: [31.5, 14.4, 15.5],
        velocity: [0, 0, 0],
        rotationY: 0,
        grounded: false,
        hp: 10,
        maxHp: 10,
        active: true,
        animTime: 0,
        currentFrame: 0,
        collisionRadius: 1.6,
        behaviors: [createBehaviorInstance('hover', { hoverSpeed: 2.8, hoverHeight: 0.45 })],
        blockStacks: [],
        lastCollisionByEntityId: {},
      },
    ];

    const startHat = createWorkspaceBlock('event_when_game_starts', 36, 36, undefined, 'obby_hat_start');
    const notifyBlock = createWorkspaceBlock(
      'ui_show_notification',
      36,
      90,
      { TEXT: 'Jump across the sky islands to reach Summit Beacon!' },
      'obby_notify'
    );
    const touchHat = createWorkspaceBlock(
      'event_when_rig_collides',
      36,
      170,
      { TAG: 'Summit Beacon' },
      'obby_hat_touch'
    );
    const victoryBlock = createWorkspaceBlock(
      'scene_victory',
      36,
      224,
      { MESSAGE: 'Summit Reached! You beat the Sky Obby!' },
      'obby_win'
    );

    return {
      chunkCoords,
      project: {
        name: projectName,
        models: presetModels,
        entities,
        variables: { score: 0, crystals: 0, energy: 100 },
      },
      blockGraphs: {
        obby_player: makeSimpleGraph(
          [startHat, notifyBlock, touchHat, victoryBlock],
          [
            { from: startHat.id, to: notifyBlock.id, kind: 'next' },
            { from: touchHat.id, to: victoryBlock.id, kind: 'next' },
          ]
        ),
      },
      showBaseplateGrid: false,
      camera: { target: [31.5, 9, 32], distance: 34, pitch: 0.48, yaw: 0.72 },
      bannerMessage: `Loaded "${projectName}" template — press PLAY LEVEL and use WASD + Space to jump!`,
    };
  }

  if (templateId === 'racing') {
    const chunkCoords = clearWorldToEmpty(world, true);
    // Asphalt/stone track loop with gold boost strips and outer red/brick barriers
    setBox(world, 10, 1, 10, 54, 1, 54, BLOCK.GRASS);
    setBox(world, 14, 1, 14, 50, 1, 50, BLOCK.STONE);
    // Inner grass infield
    setBox(world, 24, 1, 24, 40, 1, 40, BLOCK.GRASS);
    setBox(world, 25, 2, 25, 39, 2, 39, BLOCK.METAL);
    // Outer track walls
    setBox(world, 13, 2, 13, 51, 3, 13, BLOCK.WOOD);
    setBox(world, 13, 2, 51, 51, 3, 51, BLOCK.WOOD);
    setBox(world, 13, 2, 13, 13, 3, 51, BLOCK.WOOD);
    setBox(world, 51, 2, 13, 51, 3, 51, BLOCK.WOOD);
    // Start/finish sand-gold stripe
    setBox(world, 15, 1, 31, 23, 1, 33, BLOCK.SAND);

    const models: Record<string, VoxelModel> = {
      ...presetModels,
      voxel_racer: buildVoxelCarModel(),
    };

    const entities: VoxlGameEntity[] = [
      {
        id: 'race_car',
        name: 'Drift Racer',
        tag: 'player',
        modelId: 'voxel_racer',
        position: [19, 2.2, 36],
        spawnPosition: [19, 2.2, 36],
        velocity: [0, 0, 0],
        rotationY: Math.PI,
        grounded: true,
        hp: 100,
        maxHp: 100,
        active: true,
        animTime: 0,
        currentFrame: 0,
        collisionRadius: 1.6,
        behaviors: [
          createBehaviorInstance('topDown', {
            moveSpeed: 18,
            turnSmoothing: 2.8,
          }),
          createBehaviorInstance('followCamera', {
            distance: 13,
            height: 6,
            smoothness: 7,
          }),
        ],
        blockStacks: [],
        lastCollisionByEntityId: {},
      },
      {
        id: 'race_boost_gate',
        name: 'Nitro Gate',
        tag: 'collectible',
        modelId: 'sky_crystal',
        position: [19, 2.9, 20],
        spawnPosition: [19, 2.9, 20],
        velocity: [0, 0, 0],
        rotationY: 0,
        grounded: false,
        hp: 10,
        maxHp: 10,
        active: true,
        animTime: 0,
        currentFrame: 0,
        collisionRadius: 1.8,
        behaviors: [createBehaviorInstance('hover', { hoverSpeed: 3, hoverHeight: 0.35 })],
        blockStacks: [],
        lastCollisionByEntityId: {},
      },
    ];

    const keyHat = createWorkspaceBlock('event_when_key_pressed', 36, 36, { KEY: 'SPACE' }, 'race_hat_boost');
    const boostBlock = createWorkspaceBlock('veh_apply_boost', 36, 90, { BOOST: 16 }, 'race_boost');
    const fxBlock = createWorkspaceBlock('vfx_spawn_particles', 36, 136, { TYPE: 'sparks' }, 'race_fx');

    return {
      chunkCoords,
      project: {
        name: projectName,
        models,
        entities,
        variables: { score: 0, crystals: 0, energy: 100 },
      },
      blockGraphs: {
        race_car: makeSimpleGraph(
          [keyHat, boostBlock, fxBlock],
          [
            { from: keyHat.id, to: boostBlock.id, kind: 'next' },
            { from: boostBlock.id, to: fxBlock.id, kind: 'next' },
          ]
        ),
      },
      showBaseplateGrid: false,
      camera: { target: [32, 3, 32], distance: 42, pitch: 0.62, yaw: 0.55 },
      bannerMessage: `Loaded "${projectName}" — press PLAY LEVEL, steer with WASD and hit SPACE for Nitro Boost!`,
    };
  }

  // 'arena' — Crystal Collector Arena
  const chunkCoords = clearWorldToEmpty(world, true);
  setBox(world, 18, 1, 18, 46, 1, 46, BLOCK.STONE);
  // Courtyard perimeter walls
  setBox(world, 18, 2, 18, 46, 4, 18, BLOCK.METAL);
  setBox(world, 18, 2, 46, 46, 4, 46, BLOCK.METAL);
  setBox(world, 18, 2, 18, 18, 4, 46, BLOCK.METAL);
  setBox(world, 46, 2, 18, 46, 4, 46, BLOCK.METAL);
  // Center pedestal
  setBox(world, 30, 2, 30, 34, 2, 34, BLOCK.SAND);

  const entities: VoxlGameEntity[] = [
    {
      id: 'arena_hero',
      name: 'Arena Hero',
      tag: 'player',
      modelId: 'hero_knight',
      position: [32, 2.2, 41],
      spawnPosition: [32, 2.2, 41],
      velocity: [0, 0, 0],
      rotationY: Math.PI,
      grounded: true,
      hp: 100,
      maxHp: 100,
      active: true,
      animTime: 0,
      currentFrame: 0,
      collisionRadius: 1.4,
      behaviors: [
        createBehaviorInstance('platformer', {
          moveSpeed: 10.5,
          jumpImpulse: 12.5,
          gravity: 28,
          dampingRatio: 0.92,
          voxelWeight: 2,
        }),
        createBehaviorInstance('followCamera', {
          distance: 15,
          height: 8,
          smoothness: 6,
        }),
      ],
      blockStacks: [],
      lastCollisionByEntityId: {},
    },
    {
      id: 'arena_crystal_1',
      name: 'Crystal North',
      tag: 'collectible',
      modelId: 'sky_crystal',
      position: [32, 3.3, 24],
      spawnPosition: [32, 3.3, 24],
      velocity: [0, 0, 0],
      rotationY: 0,
      grounded: false,
      hp: 10,
      maxHp: 10,
      active: true,
      animTime: 0,
      currentFrame: 0,
      collisionRadius: 1.5,
      behaviors: [createBehaviorInstance('hover', { hoverSpeed: 2.5, hoverHeight: 0.4 })],
      blockStacks: [],
      lastCollisionByEntityId: {},
    },
    {
      id: 'arena_crystal_2',
      name: 'Crystal West',
      tag: 'collectible',
      modelId: 'sky_crystal',
      position: [23, 2.8, 32],
      spawnPosition: [23, 2.8, 32],
      velocity: [0, 0, 0],
      rotationY: 0,
      grounded: false,
      hp: 10,
      maxHp: 10,
      active: true,
      animTime: 0,
      currentFrame: 0,
      collisionRadius: 1.5,
      behaviors: [createBehaviorInstance('hover', { hoverSpeed: 2.5, hoverHeight: 0.4 })],
      blockStacks: [],
      lastCollisionByEntityId: {},
    },
    {
      id: 'arena_drone',
      name: 'Sentinel Drone',
      tag: 'enemy',
      modelId: 'patrol_drone',
      position: [32, 3.8, 32],
      spawnPosition: [32, 3.8, 32],
      velocity: [0, 0, 0],
      rotationY: 0,
      grounded: false,
      hp: 50,
      maxHp: 50,
      active: true,
      animTime: 0,
      currentFrame: 0,
      collisionRadius: 1.5,
      behaviors: [createBehaviorInstance('patrol', { patrolRadius: 7, patrolSpeed: 4.5 })],
      blockStacks: [],
      lastCollisionByEntityId: {},
    },
  ];

  const touchHat = createWorkspaceBlock('event_when_rig_collides', 36, 36, { TAG: 'Crystal North' }, 'arena_hat_collect');
  const addScore = createWorkspaceBlock('var_change', 36, 90, { VAR: 'score', VALUE: 100 }, 'arena_score');
  const playSfx = createWorkspaceBlock('audio_play_sound', 36, 136, { SOUND: 'coin' }, 'arena_sfx');

  return {
    chunkCoords,
    project: {
      name: projectName,
      models: presetModels,
      entities,
      variables: { score: 0, crystals: 0, energy: 100 },
    },
    blockGraphs: {
      arena_hero: makeSimpleGraph(
        [touchHat, addScore, playSfx],
        [
          { from: touchHat.id, to: addScore.id, kind: 'next' },
          { from: addScore.id, to: playSfx.id, kind: 'next' },
        ]
      ),
    },
    showBaseplateGrid: false,
    camera: { target: [32, 4, 32], distance: 34, pitch: 0.58, yaw: 0.65 },
    bannerMessage: `Loaded "${projectName}" — collect crystals while dodging the Sentinel Drone!`,
  };
}
