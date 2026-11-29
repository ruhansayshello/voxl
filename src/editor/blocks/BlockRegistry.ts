/**
 * BlockRegistry.ts — Zero-Dependency Scratch Block Schemas, Shapes, Sockets & Starter Graphs
 *
 * Defines strongly-typed block definitions supporting authentic Scratch 3.0 mechanics:
 * - HAT (curved top arch, bottom puzzle tab)
 * - STACK (top puzzle notch + bottom puzzle tab)
 * - C_BLOCK (single or dual mouth wrap block with inner child substack)
 * - REPORTER_NUMBER / REPORTER_STRING (rounded pill `( )` that drops into value sockets)
 * - BOOLEAN (pointed hexagon `< >` that drops strictly into hexagonal boolean sockets)
 */

import { CORE_BLOCKS_CATALOG } from './catalog/CoreBlocksCatalog';
import { ENGINE_BLOCKS_CATALOG } from './catalog/EngineBlocksCatalog';
import { ADVANCED_BLOCKS_CATALOG } from './catalog/AdvancedBlocksCatalog';

export type ScratchBlockShape =
  | 'HAT'
  | 'STACK'
  | 'C_BLOCK'
  | 'REPORTER_NUMBER'
  | 'REPORTER_STRING'
  | 'BOOLEAN';

export type ScratchCategoryId =
  | 'motion'
  | 'events'
  | 'control'
  | 'sensing'
  | 'physics'
  | 'variables'
  | 'operators'
  | 'looks'
  | 'animation'
  | 'camera'
  | 'ui'
  | 'audio'
  | 'voxel'
  | 'vehicle'
  | 'multiplayer'
  | 'scene'
  | 'input'
  | 'ai'
  | 'particles'
  | 'debug'
  | 'objects'
  | 'functions'
  | 'timelines'
  | 'procedural';

export type BlockSocketType =
  | 'number'
  | 'string'
  | 'boolean'
  | 'dropdown'
  | 'color';

export interface BlockDropdownOption {
  label: string;
  value: string;
}

export interface BlockArgumentToken {
  kind: 'label' | 'socket';
  text?: string;
  socketName?: string;
  socketType?: BlockSocketType;
  defaultValue?: string | number;
  options?: BlockDropdownOption[];
  min?: number;
  max?: number;
  step?: number;
}

export interface BlockDefinition {
  opcode: string;
  category: ScratchCategoryId;
  shape: ScratchBlockShape;
  color: string;
  strokeColor: string;
  tokens: BlockArgumentToken[];
  /** True for `If / Else` which has a second inner mouth (`substack2Id`). */
  hasSecondSubstack?: boolean;
  secondMouthLabel?: string;
  tooltip: string;
}

export interface ScratchCategoryMeta {
  id: ScratchCategoryId;
  label: string;
  shortLabel: string;
  color: string;
  strokeColor: string;
}

export interface BlockInputState {
  /** Fallback inline value when no child reporter/boolean block is snapped in. */
  literal: string | number;
  /** ID of the child REPORTER or BOOLEAN block snapped into this socket, or null. */
  blockId: string | null;
}

export interface WorkspaceBlock {
  id: string;
  opcode: string;
  /** Workspace X coordinate (only authoritative for top-level root blocks; child coordinates are computed during layout). */
  x: number;
  /** Workspace Y coordinate (only authoritative for top-level root blocks). */
  y: number;
  /** ID of the block above/containing this block, or null if this is a root block on the canvas. */
  parentId: string | null;
  /** ID of the next STACK/C_BLOCK snapped below this block's bottom notch. */
  nextId: string | null;
  /** ID of the first block inside a C_BLOCK's primary mouth (`If`, `Repeat`). */
  substackId: string | null;
  /** ID of the first block inside a C_BLOCK's secondary mouth (`Else`). */
  substack2Id: string | null;
  /** Socket values and nested reporter/boolean block links keyed by `socketName`. */
  inputs: Record<string, BlockInputState>;
}

export interface BlockWorkspaceGraph {
  blocks: Record<string, WorkspaceBlock>;
  variables: Record<string, number>;
  panX: number;
  panY: number;
  zoom: number;
  /** Optional Scratch 3.0-style enabled extension IDs (in addition to auto-detected used extensions). */
  enabledExtensions?: string[];
}

export const SCRATCH_CATEGORIES: readonly ScratchCategoryMeta[] = [
  { id: 'motion', label: 'Motion', shortLabel: 'MOT', color: '#3b82f6', strokeColor: '#3b82f6' },
  { id: 'events', label: 'Events', shortLabel: 'EVT', color: '#f59e0b', strokeColor: '#f59e0b' },
  { id: 'control', label: 'Control', shortLabel: 'CTL', color: '#a855f7', strokeColor: '#a855f7' },
  { id: 'sensing', label: 'Sensing', shortLabel: 'SNS', color: '#10b981', strokeColor: '#10b981' },
  { id: 'physics', label: 'Physics', shortLabel: 'PHY', color: '#f43f5e', strokeColor: '#f43f5e' },
  { id: 'variables', label: 'Variables & Data', shortLabel: 'VAR', color: '#f97316', strokeColor: '#f97316' },
  { id: 'operators', label: 'Operators', shortLabel: 'OPS', color: '#84cc16', strokeColor: '#84cc16' },
  { id: 'looks', label: 'Appearance', shortLabel: 'MAT', color: '#ec4899', strokeColor: '#ec4899' },
  { id: 'animation', label: 'Animation', shortLabel: 'ANM', color: '#d946ef', strokeColor: '#d946ef' },
  { id: 'camera', label: 'Camera', shortLabel: 'CAM', color: '#0ea5e9', strokeColor: '#0ea5e9' },
  { id: 'ui', label: 'UI & HUD', shortLabel: 'UI', color: '#14b8a6', strokeColor: '#14b8a6' },
  { id: 'audio', label: 'Audio', shortLabel: 'AUD', color: '#eab308', strokeColor: '#eab308' },
  { id: 'voxel', label: 'World & Voxel', shortLabel: 'VOX', color: '#06b6d4', strokeColor: '#06b6d4' },
  { id: 'vehicle', label: 'Vehicle', shortLabel: 'VEH', color: '#ef4444', strokeColor: '#ef4444' },
  { id: 'multiplayer', label: 'Multiplayer', shortLabel: 'NET', color: '#6366f1', strokeColor: '#6366f1' },
  { id: 'scene', label: 'Game & Scene', shortLabel: 'SCN', color: '#22c55e', strokeColor: '#22c55e' },
  { id: 'input', label: 'Input', shortLabel: 'INP', color: '#38bdf8', strokeColor: '#38bdf8' },
  { id: 'ai', label: 'Advanced AI', shortLabel: 'AI', color: '#c084fc', strokeColor: '#c084fc' },
  { id: 'particles', label: 'Particles & FX', shortLabel: 'VFX', color: '#fb923c', strokeColor: '#fb923c' },
  { id: 'debug', label: 'Debug & Dev', shortLabel: 'DBG', color: '#94a3b8', strokeColor: '#94a3b8' },
  { id: 'objects', label: 'Object Mgmt', shortLabel: 'OBJ', color: '#2dd4bf', strokeColor: '#2dd4bf' },
  { id: 'functions', label: 'Custom Blocks', shortLabel: 'FN', color: '#fb7185', strokeColor: '#fb7185' },
  { id: 'timelines', label: 'Timelines', shortLabel: 'SEQ', color: '#a3e635', strokeColor: '#a3e635' },
  { id: 'procedural', label: 'Procedural', shortLabel: 'GEN', color: '#facc15', strokeColor: '#facc15' },
] as const;

/**
 * Returns true if the given block dropdown socket should dynamically list live scene entities.
 */
export function isEntityDropdownSocket(opcode: string, socketName: string): boolean {
  if (socketName === 'TARGET' || socketName === 'PARENT') return true;
  if (
    socketName === 'TAG' &&
    (opcode === 'event_when_rig_collides' || opcode === 'event_when_collision_ends')
  ) {
    return true;
  }
  return false;
}

export const KEY_DROPDOWN_OPTIONS: BlockDropdownOption[] = [
  { label: 'Space', value: 'SPACE' },
  { label: 'E', value: 'E' },
  { label: 'F', value: 'F' },
  { label: 'W', value: 'W' },
  { label: 'A', value: 'A' },
  { label: 'S', value: 'S' },
  { label: 'D', value: 'D' },
  { label: 'Q', value: 'Q' },
  { label: 'R', value: 'R' },
];

export interface CollisionEntityOption {
  id: string;
  name: string;
  tag: string;
}

export const TAG_DROPDOWN_OPTIONS: BlockDropdownOption[] = [
  { label: 'Any Entity', value: 'any' },
  { label: 'Any Collectible', value: 'collectible' },
  { label: 'Any Enemy', value: 'enemy' },
  { label: 'Any Prop', value: 'prop' },
  { label: 'Any Player', value: 'player' },
];

/**
 * Builds dynamic dropdown options for `event_when_rig_collides` from the live entities
 * in the current scene, followed by generic category fallbacks (backwards-compatible with
 * tag-based rules and saved projects).
 */
export function buildCollisionTargetOptions(
  entities: readonly CollisionEntityOption[],
  activeEntityId?: string,
  currentValue?: string
): BlockDropdownOption[] {
  const options: BlockDropdownOption[] = [];
  const seenValues = new Set<string>();

  for (let i = 0; i < entities.length; i++) {
    const ent = entities[i];
    const val = `entity:${ent.id}`;
    if (activeEntityId && ent.id === activeEntityId && currentValue !== val) {
      continue;
    }
    if (!seenValues.has(val)) {
      seenValues.add(val);
      options.push({
        label: ent.name,
        value: val,
      });
    }
  }

  for (let i = 0; i < TAG_DROPDOWN_OPTIONS.length; i++) {
    const opt = TAG_DROPDOWN_OPTIONS[i];
    if (!seenValues.has(opt.value)) {
      seenValues.add(opt.value);
      options.push(opt);
    }
  }

  if (currentValue && !seenValues.has(currentValue)) {
    const fallbackLabel = currentValue.startsWith('entity:')
      ? `Missing Entity (${currentValue.slice(7)})`
      : currentValue;
    options.unshift({ label: fallbackLabel, value: currentValue });
  }

  return options;
}

/**
 * Formats a collision target spec (`entity:<id>`, `any`, or a generic tag) into a
 * human-readable label using the live scene entity list.
 */
export function formatCollisionTargetLabel(
  targetSpec: string,
  entities: readonly CollisionEntityOption[] = []
): string {
  const raw = String(targetSpec || 'any');
  if (raw.startsWith('entity:')) {
    const id = raw.slice(7);
    const found = entities.find((e) => e.id === id);
    return found ? found.name : `Missing Entity (${id})`;
  }
  const tagOpt = TAG_DROPDOWN_OPTIONS.find((o) => o.value === raw);
  if (tagOpt) return tagOpt.label;
  const byId = entities.find((e) => e.id === raw);
  if (byId) return byId.name;
  return raw;
}

/**
 * Pure collision target matcher supporting specific scene entities (`entity:<id>`),
 * wildcard (`any`), and generic category tags (`collectible`, `enemy`, `prop`, `player`).
 */
export function doesCollisionTargetMatch(
  targetSpec: string,
  other: { id: string; tag: string; name?: string }
): boolean {
  const spec = String(targetSpec || '').trim();
  if (!spec) return false;
  if (spec === 'any' || spec === '*') return true;
  if (spec.startsWith('entity:')) {
    return other.id === spec.slice(7);
  }
  return other.tag === spec || other.id === spec;
}

export const VARIABLE_DROPDOWN_OPTIONS: BlockDropdownOption[] = [
  { label: 'score', value: 'score' },
  { label: 'crystals', value: 'crystals' },
  { label: 'energy', value: 'energy' },
];

export const VOXEL_MAT_DROPDOWN_OPTIONS: BlockDropdownOption[] = [
  { label: 'Gold / Sand (8)', value: '8' },
  { label: 'Stone Cliff (3)', value: '3' },
  { label: 'Grass Turf (1)', value: '1' },
  { label: 'Timber Wood (4)', value: '4' },
  { label: 'Steel Plate (5)', value: '5' },
  { label: 'Aether Crystal (6)', value: '6' },
];

export const SHADER_DROPDOWN_OPTIONS: BlockDropdownOption[] = [
  { label: 'Comic Ink (Cel)', value: 'potato' },
  { label: 'Lambert Smooth', value: 'lambert' },
  { label: 'Tactical Wireframe', value: 'wireframe' },
];

export const ANIM_MODE_DROPDOWN_OPTIONS: BlockDropdownOption[] = [
  { label: 'Play Once', value: 'once' },
  { label: 'Loop Until Stopped', value: 'loop' },
];

export const BLOCK_DEFINITIONS: Record<string, BlockDefinition> = {
  // =========================================================================
  // 1. EVENTS (HAT BLOCKS)
  // =========================================================================
  event_when_game_starts: {
    opcode: 'event_when_game_starts',
    category: 'events',
    shape: 'HAT',
    color: '#d99b26',
    strokeColor: '#f5b027',
    tokens: [{ kind: 'label', text: 'When Play Level Starts' }],
    tooltip: 'Runs once when Play Level begins.',
  },
  event_when_key_pressed: {
    opcode: 'event_when_key_pressed',
    category: 'events',
    shape: 'HAT',
    color: '#d99b26',
    strokeColor: '#f5b027',
    tokens: [
      { kind: 'label', text: 'When Key' },
      {
        kind: 'socket',
        socketName: 'KEY',
        socketType: 'dropdown',
        defaultValue: 'E',
        options: KEY_DROPDOWN_OPTIONS,
      },
      { kind: 'label', text: 'Pressed' },
    ],
    tooltip: 'Fires when the chosen keyboard key is pressed.',
  },
  event_when_rig_collides: {
    opcode: 'event_when_rig_collides',
    category: 'events',
    shape: 'HAT',
    color: '#d99b26',
    strokeColor: '#f5b027',
    tokens: [
      { kind: 'label', text: 'When Entity Collides With' },
      {
        kind: 'socket',
        socketName: 'TAG',
        socketType: 'dropdown',
        defaultValue: 'any',
        options: TAG_DROPDOWN_OPTIONS,
      },
    ],
    tooltip: 'Fires when this entity collides with a chosen scene entity or category.',
  },
  event_every_tick: {
    opcode: 'event_every_tick',
    category: 'events',
    shape: 'HAT',
    color: '#d99b26',
    strokeColor: '#f5b027',
    tokens: [{ kind: 'label', text: 'Every Frame Tick (60 FPS)' }],
    tooltip: 'Executes every physics frame at 60 FPS with zero allocations.',
  },

  // =========================================================================
  // 2. MOTION (STACK BLOCKS)
  // =========================================================================
  motion_apply_impulse: {
    opcode: 'motion_apply_impulse',
    category: 'motion',
    shape: 'STACK',
    color: '#2563eb',
    strokeColor: '#60a5fa',
    tokens: [
      { kind: 'label', text: 'Apply Suspension Upward Impulse' },
      {
        kind: 'socket',
        socketName: 'VY',
        socketType: 'number',
        defaultValue: 13.5,
        step: 0.5,
      },
      { kind: 'label', text: 'm/s' },
    ],
    tooltip: 'Launches the entity upward by setting vertical suspension velocity.',
  },
  motion_surge_forward: {
    opcode: 'motion_surge_forward',
    category: 'motion',
    shape: 'STACK',
    color: '#2563eb',
    strokeColor: '#60a5fa',
    tokens: [
      { kind: 'label', text: 'Surge Rig Forward' },
      {
        kind: 'socket',
        socketName: 'SPEED',
        socketType: 'number',
        defaultValue: 14,
        step: 1,
      },
      { kind: 'label', text: 'm/s' },
    ],
    tooltip: 'Applies a forward velocity boost along the entity heading.',
  },
  motion_nudge_axis: {
    opcode: 'motion_nudge_axis',
    category: 'motion',
    shape: 'STACK',
    color: '#2563eb',
    strokeColor: '#60a5fa',
    tokens: [
      { kind: 'label', text: 'Translate Entity' },
      {
        kind: 'socket',
        socketName: 'AXIS',
        socketType: 'dropdown',
        defaultValue: 'Y',
        options: [
          { label: 'X Axis', value: 'X' },
          { label: 'Y Axis', value: 'Y' },
          { label: 'Z Axis', value: 'Z' },
        ],
      },
      { kind: 'label', text: 'by' },
      {
        kind: 'socket',
        socketName: 'DELTA',
        socketType: 'number',
        defaultValue: 1.5,
        step: 0.5,
      },
      { kind: 'label', text: 'vox' },
    ],
    tooltip: 'Offsets the entity world coordinate along X, Y, or Z.',
  },

  // =========================================================================
  // 3. VOXEL WORLD (STACK BLOCKS)
  // =========================================================================
  voxel_carve_sphere: {
    opcode: 'voxel_carve_sphere',
    category: 'voxel',
    shape: 'STACK',
    color: '#0d9488',
    strokeColor: '#2dd4bf',
    tokens: [
      { kind: 'label', text: 'Detonate Voxel Crater radius:' },
      {
        kind: 'socket',
        socketName: 'RADIUS',
        socketType: 'number',
        defaultValue: 4,
        min: 1,
        max: 9,
        step: 0.5,
      },
      { kind: 'label', text: 'vox' },
    ],
    tooltip: 'Carves a 3D spherical crater into VoxelWorld chunks around the impact point.',
  },
  voxel_spawn_debris: {
    opcode: 'voxel_spawn_debris',
    category: 'voxel',
    shape: 'STACK',
    color: '#0d9488',
    strokeColor: '#2dd4bf',
    tokens: [
      { kind: 'label', text: 'Flood-Fill Shatter Debris:' },
      {
        kind: 'socket',
        socketName: 'COUNT',
        socketType: 'number',
        defaultValue: 16,
        min: 1,
        max: 48,
        step: 2,
      },
      { kind: 'label', text: 'cubes' },
    ],
    tooltip: 'Spawns physical falling voxel debris cubes into VoxelWorld SoA debris tables.',
  },
  voxel_build_pillar: {
    opcode: 'voxel_build_pillar',
    category: 'voxel',
    shape: 'STACK',
    color: '#0d9488',
    strokeColor: '#2dd4bf',
    tokens: [
      { kind: 'label', text: 'Construct Voxel Platform radius:' },
      {
        kind: 'socket',
        socketName: 'RADIUS',
        socketType: 'number',
        defaultValue: 2,
        min: 1,
        max: 6,
        step: 1,
      },
      { kind: 'label', text: 'mat:' },
      {
        kind: 'socket',
        socketName: 'MAT',
        socketType: 'dropdown',
        defaultValue: '8',
        options: VOXEL_MAT_DROPDOWN_OPTIONS,
      },
    ],
    tooltip: 'Places solid 3D voxels into VoxelWorld beneath the entity.',
  },
  voxel_relocate_target: {
    opcode: 'voxel_relocate_target',
    category: 'voxel',
    shape: 'STACK',
    color: '#0d9488',
    strokeColor: '#2dd4bf',
    tokens: [{ kind: 'label', text: 'Relocate Target Entity to Next Island Node' }],
    tooltip: 'Teleports the collided collectible/crystal to a new island peak.',
  },

  // =========================================================================
  // 4. PHYSICS / RIGS (STACK BLOCKS)
  // =========================================================================
  physics_damage_rig: {
    opcode: 'physics_damage_rig',
    category: 'physics',
    shape: 'STACK',
    color: '#dc2626',
    strokeColor: '#f87171',
    tokens: [
      { kind: 'label', text: 'Damage Chassis Integrity:' },
      {
        kind: 'socket',
        socketName: 'AMOUNT',
        socketType: 'number',
        defaultValue: 15,
        step: 5,
      },
      { kind: 'label', text: 'HP' },
    ],
    tooltip: 'Reduces structural chassis HP on impact.',
  },
  physics_repair_rig: {
    opcode: 'physics_repair_rig',
    category: 'physics',
    shape: 'STACK',
    color: '#15803d',
    strokeColor: '#4ade80',
    tokens: [
      { kind: 'label', text: 'Repair Chassis Integrity:' },
      {
        kind: 'socket',
        socketName: 'AMOUNT',
        socketType: 'number',
        defaultValue: 25,
        step: 5,
      },
      { kind: 'label', text: 'HP' },
    ],
    tooltip: 'Restores structural chassis HP up to maxHp.',
  },

  // =========================================================================
  // 5. LOOKS / FX (STACK BLOCKS)
  // =========================================================================
  looks_play_animation: {
    opcode: 'looks_play_animation',
    category: 'looks',
    shape: 'STACK',
    color: '#7c3aed',
    strokeColor: '#a78bfa',
    tokens: [
      { kind: 'label', text: 'Play Animation' },
      {
        kind: 'socket',
        socketName: 'CLIP',
        socketType: 'string',
        defaultValue: 'default',
      },
      { kind: 'label', text: 'speed' },
      {
        kind: 'socket',
        socketName: 'SPEED',
        socketType: 'number',
        defaultValue: 1,
        min: 0.1,
        max: 4,
        step: 0.1,
      },
      {
        kind: 'socket',
        socketName: 'MODE',
        socketType: 'dropdown',
        defaultValue: 'once',
        options: ANIM_MODE_DROPDOWN_OPTIONS,
      },
    ],
    tooltip:
      'Plays a named animation clip (e.g. Wave, Walk, Attack, or "default") on this entity only when this Scratch block runs.',
  },
  looks_stop_animation: {
    opcode: 'looks_stop_animation',
    category: 'looks',
    shape: 'STACK',
    color: '#7c3aed',
    strokeColor: '#a78bfa',
    tokens: [{ kind: 'label', text: 'Stop Animation' }],
    tooltip: 'Immediately stops any playing animation on this entity and returns it to rest pose.',
  },
  looks_set_shader: {
    opcode: 'looks_set_shader',
    category: 'looks',
    shape: 'STACK',
    color: '#7c3aed',
    strokeColor: '#a78bfa',
    tokens: [
      { kind: 'label', text: 'Set Engine Shader:' },
      {
        kind: 'socket',
        socketName: 'SHADER',
        socketType: 'dropdown',
        defaultValue: 'potato',
        options: SHADER_DROPDOWN_OPTIONS,
      },
    ],
    tooltip: 'Switches the active WebGL2 voxel shader pass.',
  },
  looks_hud_banner: {
    opcode: 'looks_hud_banner',
    category: 'looks',
    shape: 'STACK',
    color: '#7c3aed',
    strokeColor: '#a78bfa',
    tokens: [
      { kind: 'label', text: 'Broadcast HUD Banner:' },
      {
        kind: 'socket',
        socketName: 'MESSAGE',
        socketType: 'string',
        defaultValue: '+100 PTS · Aether Crystal Collected!',
      },
    ],
    tooltip: 'Displays a live status telemetry banner in the 3D viewport.',
  },

  // =========================================================================
  // 6. CONTROL (C_BLOCK WRAP BLOCKS)
  // =========================================================================
  control_if: {
    opcode: 'control_if',
    category: 'control',
    shape: 'C_BLOCK',
    color: '#c25e00',
    strokeColor: '#fb923c',
    tokens: [
      { kind: 'label', text: 'If' },
      {
        kind: 'socket',
        socketName: 'CONDITION',
        socketType: 'boolean',
        defaultValue: 1,
      },
      { kind: 'label', text: 'then' },
    ],
    tooltip: 'Executes the inner block stack only when the hexagonal boolean condition is true.',
  },
  control_if_else: {
    opcode: 'control_if_else',
    category: 'control',
    shape: 'C_BLOCK',
    color: '#c25e00',
    strokeColor: '#fb923c',
    hasSecondSubstack: true,
    secondMouthLabel: 'Else',
    tokens: [
      { kind: 'label', text: 'If' },
      {
        kind: 'socket',
        socketName: 'CONDITION',
        socketType: 'boolean',
        defaultValue: 1,
      },
      { kind: 'label', text: 'then' },
    ],
    tooltip: 'Executes the top mouth if true, otherwise executes the Else mouth.',
  },
  control_repeat: {
    opcode: 'control_repeat',
    category: 'control',
    shape: 'C_BLOCK',
    color: '#c25e00',
    strokeColor: '#fb923c',
    tokens: [
      { kind: 'label', text: 'Repeat' },
      {
        kind: 'socket',
        socketName: 'TIMES',
        socketType: 'number',
        defaultValue: 3,
        min: 1,
        max: 32,
        step: 1,
      },
      { kind: 'label', text: 'times' },
    ],
    tooltip: 'Loops the inner block stack N times.',
  },

  // =========================================================================
  // 7. SENSING (DDA RAYCAST & ENTITY SENSORS — BOOLEAN < > & REPORTER ( ))
  // =========================================================================
  sensing_is_grounded: {
    opcode: 'sensing_is_grounded',
    category: 'sensing',
    shape: 'BOOLEAN',
    color: '#0284c7',
    strokeColor: '#38bdf8',
    tokens: [{ kind: 'label', text: 'Rig Is Grounded on Voxels?' }],
    tooltip: 'True when the entity suspension is touching solid voxel terrain.',
  },
  sensing_is_animating: {
    opcode: 'sensing_is_animating',
    category: 'sensing',
    shape: 'BOOLEAN',
    color: '#0284c7',
    strokeColor: '#38bdf8',
    tokens: [{ kind: 'label', text: 'Is Animation Playing?' }],
    tooltip: 'True while an animation triggered from Scratch Logic is currently playing on this entity.',
  },
  sensing_key_down: {
    opcode: 'sensing_key_down',
    category: 'sensing',
    shape: 'BOOLEAN',
    color: '#0284c7',
    strokeColor: '#38bdf8',
    tokens: [
      { kind: 'label', text: 'Key' },
      {
        kind: 'socket',
        socketName: 'KEY',
        socketType: 'dropdown',
        defaultValue: 'SPACE',
        options: KEY_DROPDOWN_OPTIONS,
      },
      { kind: 'label', text: 'Down?' },
    ],
    tooltip: 'True while the chosen key is held down.',
  },
  sensing_raycast_hits: {
    opcode: 'sensing_raycast_hits',
    category: 'sensing',
    shape: 'BOOLEAN',
    color: '#0284c7',
    strokeColor: '#38bdf8',
    tokens: [
      { kind: 'label', text: 'DDA Raycast Hits Voxel within' },
      {
        kind: 'socket',
        socketName: 'DIST',
        socketType: 'number',
        defaultValue: 8,
        min: 1,
        max: 64,
        step: 1,
      },
      { kind: 'label', text: 'vox?' },
    ],
    tooltip: 'Casts a 3D DDA voxel ray ahead of the entity and returns true on solid hit.',
  },
  sensing_entity_coord: {
    opcode: 'sensing_entity_coord',
    category: 'sensing',
    shape: 'REPORTER_NUMBER',
    color: '#0284c7',
    strokeColor: '#38bdf8',
    tokens: [
      { kind: 'label', text: 'Entity' },
      {
        kind: 'socket',
        socketName: 'PROP',
        socketType: 'dropdown',
        defaultValue: 'Y',
        options: [
          { label: 'X Position', value: 'X' },
          { label: 'Y Altitude', value: 'Y' },
          { label: 'Z Position', value: 'Z' },
          { label: 'Chassis HP', value: 'HP' },
          { label: 'Speed', value: 'SPEED' },
        ],
      },
    ],
    tooltip: 'Reports live 3D entity position, altitude, speed, or chassis HP.',
  },
  sensing_distance_to_voxel: {
    opcode: 'sensing_distance_to_voxel',
    category: 'sensing',
    shape: 'REPORTER_NUMBER',
    color: '#0284c7',
    strokeColor: '#38bdf8',
    tokens: [{ kind: 'label', text: 'DDA Distance to Voxel Ahead' }],
    tooltip: 'Reports exact 3D DDA raycast distance (in voxels) to the nearest solid block ahead.',
  },

  // =========================================================================
  // 8. OPERATORS (BOOLEAN < > & REPORTER ( ))
  // =========================================================================
  op_compare: {
    opcode: 'op_compare',
    category: 'operators',
    shape: 'BOOLEAN',
    color: '#16a34a',
    strokeColor: '#4ade80',
    tokens: [
      {
        kind: 'socket',
        socketName: 'A',
        socketType: 'number',
        defaultValue: 100,
      },
      {
        kind: 'socket',
        socketName: 'OP',
        socketType: 'dropdown',
        defaultValue: '>=',
        options: [
          { label: '>=', value: '>=' },
          { label: '>', value: '>' },
          { label: '==', value: '==' },
          { label: '<', value: '<' },
          { label: '<=', value: '<=' },
        ],
      },
      {
        kind: 'socket',
        socketName: 'B',
        socketType: 'number',
        defaultValue: 50,
      },
    ],
    tooltip: 'Compares two numbers or nested reporter expressions.',
  },
  op_math: {
    opcode: 'op_math',
    category: 'operators',
    shape: 'REPORTER_NUMBER',
    color: '#16a34a',
    strokeColor: '#4ade80',
    tokens: [
      {
        kind: 'socket',
        socketName: 'A',
        socketType: 'number',
        defaultValue: 4,
      },
      {
        kind: 'socket',
        socketName: 'OP',
        socketType: 'dropdown',
        defaultValue: '+',
        options: [
          { label: '+', value: '+' },
          { label: '-', value: '-' },
          { label: '*', value: '*' },
          { label: '/', value: '/' },
        ],
      },
      {
        kind: 'socket',
        socketName: 'B',
        socketType: 'number',
        defaultValue: 2,
      },
    ],
    tooltip: 'Performs arithmetic on two numbers or nested reporter blocks.',
  },
  op_random: {
    opcode: 'op_random',
    category: 'operators',
    shape: 'REPORTER_NUMBER',
    color: '#16a34a',
    strokeColor: '#4ade80',
    tokens: [
      { kind: 'label', text: 'Random' },
      {
        kind: 'socket',
        socketName: 'MIN',
        socketType: 'number',
        defaultValue: 2,
      },
      { kind: 'label', text: 'to' },
      {
        kind: 'socket',
        socketName: 'MAX',
        socketType: 'number',
        defaultValue: 6,
      },
    ],
    tooltip: 'Returns a random number between min and max.',
  },

  // =========================================================================
  // 9. VARIABLES (STACK & REPORTER ( ))
  // =========================================================================
  var_change: {
    opcode: 'var_change',
    category: 'variables',
    shape: 'STACK',
    color: '#ea580c',
    strokeColor: '#fb923c',
    tokens: [
      { kind: 'label', text: 'Change' },
      {
        kind: 'socket',
        socketName: 'VAR',
        socketType: 'dropdown',
        defaultValue: 'score',
        options: VARIABLE_DROPDOWN_OPTIONS,
      },
      { kind: 'label', text: 'by' },
      {
        kind: 'socket',
        socketName: 'VALUE',
        socketType: 'number',
        defaultValue: 100,
        step: 10,
      },
    ],
    tooltip: 'Adds a delta (or nested reporter value) to a global game variable.',
  },
  var_set: {
    opcode: 'var_set',
    category: 'variables',
    shape: 'STACK',
    color: '#ea580c',
    strokeColor: '#fb923c',
    tokens: [
      { kind: 'label', text: 'Set' },
      {
        kind: 'socket',
        socketName: 'VAR',
        socketType: 'dropdown',
        defaultValue: 'energy',
        options: VARIABLE_DROPDOWN_OPTIONS,
      },
      { kind: 'label', text: 'to' },
      {
        kind: 'socket',
        socketName: 'VALUE',
        socketType: 'number',
        defaultValue: 100,
        step: 10,
      },
    ],
    tooltip: 'Assigns a value (or nested reporter value) to a global game variable.',
  },
  var_get: {
    opcode: 'var_get',
    category: 'variables',
    shape: 'REPORTER_NUMBER',
    color: '#ea580c',
    strokeColor: '#fb923c',
    tokens: [
      { kind: 'label', text: 'Variable' },
      {
        kind: 'socket',
        socketName: 'VAR',
        socketType: 'dropdown',
        defaultValue: 'score',
        options: VARIABLE_DROPDOWN_OPTIONS,
      },
    ],
    tooltip: 'Reports the current value of a global game variable.',
  },
  ...CORE_BLOCKS_CATALOG,
  ...ENGINE_BLOCKS_CATALOG,
  ...ADVANCED_BLOCKS_CATALOG,
};

let _nextBlockUid = 1;

export function generateBlockId(prefix = 'blk'): string {
  return `${prefix}_${Date.now().toString(36)}_${(_nextBlockUid++).toString(36)}`;
}

export function getBlockDefinition(opcode: string): BlockDefinition {
  return BLOCK_DEFINITIONS[opcode] || BLOCK_DEFINITIONS.voxel_carve_sphere;
}

export function isStackableShape(shape: ScratchBlockShape): boolean {
  return shape === 'STACK' || shape === 'C_BLOCK';
}

export function isReporterShape(shape: ScratchBlockShape): boolean {
  return shape === 'REPORTER_NUMBER' || shape === 'REPORTER_STRING';
}

export function isBooleanShape(shape: ScratchBlockShape): boolean {
  return shape === 'BOOLEAN';
}

/**
 * Creates a fresh WorkspaceBlock instance with default socket literals from its BlockDefinition.
 */
export function createWorkspaceBlock(
  opcode: string,
  x = 40,
  y = 40,
  overrides?: Partial<Record<string, string | number>>,
  customId?: string
): WorkspaceBlock {
  const def = getBlockDefinition(opcode);
  const inputs: Record<string, BlockInputState> = {};

  for (let i = 0; i < def.tokens.length; i++) {
    const tok = def.tokens[i];
    if (tok.kind === 'socket' && tok.socketName) {
      const ov = overrides && overrides[tok.socketName];
      inputs[tok.socketName] = {
        literal: ov !== undefined ? ov : (tok.defaultValue ?? 0),
        blockId: null,
      };
    }
  }

  return {
    id: customId || generateBlockId('b'),
    opcode: def.opcode,
    x,
    y,
    parentId: null,
    nextId: null,
    substackId: null,
    substack2Id: null,
    inputs,
  };
}

/**
 * Returns the bottom-most block in a linear vertical chain starting at `blockId`.
 */
export function getStackTail(
  graph: BlockWorkspaceGraph,
  blockId: string
): WorkspaceBlock {
  let curr = graph.blocks[blockId];
  const visited = new Set<string>();
  while (curr && curr.nextId && graph.blocks[curr.nextId] && !visited.has(curr.nextId)) {
    visited.add(curr.id);
    curr = graph.blocks[curr.nextId];
  }
  return curr;
}

/**
 * Collects all block IDs belonging to the subtree rooted at `rootId`
 * (including `nextId`, `substackId`, `substack2Id`, and nested socket `blockId`s).
 */
export function collectSubtreeBlockIds(
  graph: BlockWorkspaceGraph,
  rootId: string,
  out: Set<string> = new Set()
): Set<string> {
  const blk = graph.blocks[rootId];
  if (!blk || out.has(rootId)) return out;
  out.add(rootId);

  for (const inp of Object.values(blk.inputs)) {
    if (inp.blockId) {
      collectSubtreeBlockIds(graph, inp.blockId, out);
    }
  }
  if (blk.substackId) {
    collectSubtreeBlockIds(graph, blk.substackId, out);
  }
  if (blk.substack2Id) {
    collectSubtreeBlockIds(graph, blk.substack2Id, out);
  }
  if (blk.nextId) {
    collectSubtreeBlockIds(graph, blk.nextId, out);
  }
  return out;
}

/**
 * Detaches `blockId` from its current parent (whether `nextId`, `substackId`, `substack2Id`, or an input socket),
 * turning `blockId` (and everything attached beneath it) into a free top-level root stack.
 */
export function detachBlockFromParent(
  graph: BlockWorkspaceGraph,
  blockId: string
): void {
  const blk = graph.blocks[blockId];
  if (!blk || !blk.parentId) return;

  const parent = graph.blocks[blk.parentId];
  blk.parentId = null;
  if (!parent) return;

  if (parent.nextId === blockId) {
    parent.nextId = null;
  }
  if (parent.substackId === blockId) {
    parent.substackId = null;
  }
  if (parent.substack2Id === blockId) {
    parent.substack2Id = null;
  }
  for (const inp of Object.values(parent.inputs)) {
    if (inp.blockId === blockId) {
      inp.blockId = null;
    }
  }
}

/**
 * Deletes a block and its entire attached subtree from the workspace graph.
 */
export function deleteBlockSubtree(
  graph: BlockWorkspaceGraph,
  rootId: string
): void {
  detachBlockFromParent(graph, rootId);
  const ids = collectSubtreeBlockIds(graph, rootId);
  for (const id of ids) {
    delete graph.blocks[id];
  }
}

/**
 * Builds the default rich Scratch workspace graph for the Player 4x4 Rig,
 * demonstrating HAT blocks, C_BLOCK `If <Condition>` with nested BOOLEAN `< >`,
 * nested REPORTER `( )` math expressions inside value sockets, and VoxelWorld destruction commands.
 */
export function createDefaultEntityWorkspaceGraph(
  entityTag: 'player' | 'collectible' | 'enemy' | 'prop' = 'player'
): BlockWorkspaceGraph {
  const graph: BlockWorkspaceGraph = {
    blocks: {},
    variables: {
      score: 0,
      crystals: 0,
      energy: 100,
    },
    panX: 24,
    panY: 22,
    zoom: 1,
  };

  const add = (b: WorkspaceBlock) => {
    graph.blocks[b.id] = b;
    return b;
  };

  const linkNext = (upper: WorkspaceBlock, lower: WorkspaceBlock) => {
    upper.nextId = lower.id;
    lower.parentId = upper.id;
  };

  const linkSubstack = (cBlock: WorkspaceBlock, firstInner: WorkspaceBlock, second = false) => {
    if (second) {
      cBlock.substack2Id = firstInner.id;
    } else {
      cBlock.substackId = firstInner.id;
    }
    firstInner.parentId = cBlock.id;
  };

  const linkInput = (host: WorkspaceBlock, socketName: string, child: WorkspaceBlock) => {
    if (!host.inputs[socketName]) {
      host.inputs[socketName] = { literal: 0, blockId: null };
    }
    host.inputs[socketName].blockId = child.id;
    child.parentId = host.id;
  };

  if (entityTag === 'player') {
    // STACK 1 (Left): When Entity Collides With [Crystal / Crate] -> Score + Nested Reporter Debris + Relocate + Banner
    const hat1 = add(
      createWorkspaceBlock('event_when_rig_collides', 28, 26, { TAG: 'collectible' }, 'p_hat_crystal')
    );
    const addScore = add(
      createWorkspaceBlock('var_change', 0, 0, { VAR: 'score', VALUE: 100 }, 'p_add_score')
    );
    const addCrystal = add(
      createWorkspaceBlock('var_change', 0, 0, { VAR: 'crystals', VALUE: 1 }, 'p_add_crystals')
    );
    const debris1 = add(
      createWorkspaceBlock('voxel_spawn_debris', 0, 0, { COUNT: 16 }, 'p_debris_crystal')
    );
    const relocate1 = add(
      createWorkspaceBlock('voxel_relocate_target', 0, 0, {}, 'p_relocate_crystal')
    );
    const banner1 = add(
      createWorkspaceBlock(
        'looks_hud_banner',
        0,
        0,
        { MESSAGE: '+100 PTS · Aether Crystal Collected!' },
        'p_banner_crystal'
      )
    );

    linkNext(hat1, addScore);
    linkNext(addScore, addCrystal);
    linkNext(addCrystal, debris1);
    linkNext(debris1, relocate1);
    linkNext(relocate1, banner1);

    // STACK 2 (Right): When Entity Collides With [Any Enemy] -> If <Rig Is Grounded?> -> Detonate Crater (4 + 1) & Comic Ink
    const hat2 = add(
      createWorkspaceBlock('event_when_rig_collides', 424, 26, { TAG: 'enemy' }, 'p_hat_hazard')
    );
    const ifBlock = add(createWorkspaceBlock('control_if', 0, 0, {}, 'p_if_hazard'));
    const condGrounded = add(
      createWorkspaceBlock('sensing_is_grounded', 0, 0, {}, 'p_bool_grounded')
    );
    linkInput(ifBlock, 'CONDITION', condGrounded);

    const crater2 = add(
      createWorkspaceBlock('voxel_carve_sphere', 0, 0, { RADIUS: 4 }, 'p_crater_hazard')
    );
    // Nest a real REPORTER_NUMBER `(4 + 1)` inside the Crater radius socket!
    const mathRadius = add(
      createWorkspaceBlock('op_math', 0, 0, { A: 3.5, OP: '+', B: 1.0 }, 'p_math_radius')
    );
    linkInput(crater2, 'RADIUS', mathRadius);

    const dmg2 = add(
      createWorkspaceBlock('physics_damage_rig', 0, 0, { AMOUNT: 15 }, 'p_dmg_hazard')
    );
    const jump2 = add(
      createWorkspaceBlock('motion_apply_impulse', 0, 0, { VY: 11.5 }, 'p_jump_hazard')
    );
    const shader2 = add(
      createWorkspaceBlock('looks_set_shader', 0, 0, { SHADER: 'potato' }, 'p_shader_hazard')
    );

    linkNext(hat2, ifBlock);
    linkSubstack(ifBlock, crater2);
    linkNext(crater2, dmg2);
    linkNext(dmg2, jump2);
    linkNext(jump2, shader2);

    // STACK 3 (Bottom Left): When Key [E] Pressed -> Detonate Voxel Crater + Suspension Impulse + Debris
    const hat3 = add(
      createWorkspaceBlock('event_when_key_pressed', 28, 310, { KEY: 'E' }, 'p_hat_key_e')
    );
    const crater3 = add(
      createWorkspaceBlock('voxel_carve_sphere', 0, 0, { RADIUS: 3.5 }, 'p_crater_key_e')
    );
    const jump3 = add(
      createWorkspaceBlock('motion_apply_impulse', 0, 0, { VY: 14 }, 'p_jump_key_e')
    );
    const debris3 = add(
      createWorkspaceBlock('voxel_spawn_debris', 0, 0, { COUNT: 18 }, 'p_debris_key_e')
    );

    linkNext(hat3, crater3);
    linkNext(crater3, jump3);
    linkNext(jump3, debris3);
  } else {
    const hat = add(
      createWorkspaceBlock('event_when_rig_collides', 32, 30, { TAG: 'player' })
    );
    const debris = add(
      createWorkspaceBlock('voxel_spawn_debris', 0, 0, { COUNT: 14 })
    );
    const score = add(
      createWorkspaceBlock('var_change', 0, 0, { VAR: 'score', VALUE: 50 })
    );
    linkNext(hat, debris);
    linkNext(debris, score);
  }

  return graph;
}
