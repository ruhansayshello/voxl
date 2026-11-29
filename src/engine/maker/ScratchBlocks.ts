import { BehaviorEntityState } from './Behaviors';

export type EventTriggerType =
  | 'onGameStart'
  | 'onKeyPress'
  | 'onCollideTag'
  | 'onActionTrigger'
  | 'onTickInterval';

export type ConditionType =
  | 'always'
  | 'isGrounded'
  | 'variableAtLeast'
  | 'healthBelow';

export type ActionType =
  | 'addVariable'
  | 'setVariable'
  | 'spawnVoxelBlast'
  | 'buildVoxelPillar'
  | 'spawnDebrisBurst'
  | 'applyUpwardImpulse'
  | 'applyForwardDash'
  | 'damageEntity'
  | 'healEntity'
  | 'relocateCollectible'
  | 'showHudBanner'
  | 'playAnimation'
  | 'stopAnimation';

export interface ScratchEventBlock {
  type: EventTriggerType;
  paramString: string; // e.g., 'SPACE', 'E', 'collectible', 'enemy', 'prop', 'player'
  paramNumber: number;
}

export interface ScratchConditionBlock {
  type: ConditionType;
  variableName: 'score' | 'crystals' | 'energy';
  threshold: number;
}

export interface ScratchActionBlock {
  id: string;
  type: ActionType;
  variableName?: 'score' | 'crystals' | 'energy';
  amount: number;
  textParam?: string;
}

export interface ScratchBlockStack {
  id: string;
  title: string;
  enabled: boolean;
  event: ScratchEventBlock;
  condition: ScratchConditionBlock;
  actions: ScratchActionBlock[];
  executionCount: number;
  lastTriggeredAt: number;
}

export interface GameVariables {
  score: number;
  crystals: number;
  energy: number;
}

export interface BlockExecutionEffects {
  voxelBlasts: Array<{ x: number; y: number; z: number; radius: number }>;
  voxelPillars: Array<{ x: number; y: number; z: number; radius: number; height: number }>;
  debrisBursts: Array<{ x: number; y: number; z: number; count: number; colorHex: number }>;
  bannerMessage: string | null;
  shaderOverride?: 'potato' | 'lambert';
  animationCommands?: Array<{
    entityId: string;
    clipName: string;
    speed: number;
    loop: boolean;
    stop?: boolean;
  }>;
  triggeredStackIds: string[];
}

export type ScratchPaletteCategory =
  | 'events'
  | 'motion'
  | 'voxel'
  | 'variables'
  | 'control'
  | 'looks';

export interface ScratchPaletteItem {
  id: string;
  category: ScratchPaletteCategory;
  kind: 'event' | 'condition' | 'action';
  badge: string;
  label: string;
  color: string;
  eventTemplate?: ScratchEventBlock;
  conditionTemplate?: ScratchConditionBlock;
  actionTemplate?: Omit<ScratchActionBlock, 'id'>;
}

export const SCRATCH_PALETTE_CATEGORIES: Array<{
  id: ScratchPaletteCategory;
  label: string;
  color: string;
}> = [
  { id: 'events', label: 'Events (WHEN Hat Blocks)', color: '#d99b26' },
  { id: 'voxel', label: 'Voxel Terrain & Destruction', color: '#1f8a82' },
  { id: 'motion', label: 'Rig Motion & Physics', color: '#2563eb' },
  { id: 'variables', label: 'Variables & Integrity', color: '#1e8a5e' },
  { id: 'control', label: 'Control & IF Conditions', color: '#c26d1f' },
  { id: 'looks', label: 'Shaders & HUD Broadcast', color: '#6d4aff' },
];

export const SCRATCH_PALETTE_CATALOG: ScratchPaletteItem[] = [
  // Events (create new WHEN C-shaped stack or replace stack trigger)
  {
    id: 'pal_evt_collide_crystal',
    category: 'events',
    kind: 'event',
    badge: 'WHEN',
    label: 'WHEN Entity Collides With [collectible]',
    color: '#d99b26',
    eventTemplate: { type: 'onCollideTag', paramString: 'collectible', paramNumber: 0 },
  },
  {
    id: 'pal_evt_collide_enemy',
    category: 'events',
    kind: 'event',
    badge: 'WHEN',
    label: 'WHEN Entity Collides With [enemy]',
    color: '#d99b26',
    eventTemplate: { type: 'onCollideTag', paramString: 'enemy', paramNumber: 0 },
  },
  {
    id: 'pal_evt_key_e',
    category: 'events',
    kind: 'event',
    badge: 'WHEN KEY',
    label: 'WHEN Key [E] Pressed',
    color: '#d99b26',
    eventTemplate: { type: 'onKeyPress', paramString: 'E', paramNumber: 0 },
  },
  {
    id: 'pal_evt_key_space',
    category: 'events',
    kind: 'event',
    badge: 'WHEN KEY',
    label: 'WHEN Key [SPACE] Pressed',
    color: '#d99b26',
    eventTemplate: { type: 'onKeyPress', paramString: 'SPACE', paramNumber: 0 },
  },
  {
    id: 'pal_evt_timer',
    category: 'events',
    kind: 'event',
    badge: 'WHEN TIMER',
    label: 'WHEN Every [2.5] Seconds Pulse',
    color: '#d99b26',
    eventTemplate: { type: 'onTickInterval', paramString: 'timer', paramNumber: 2.5 },
  },
  {
    id: 'pal_evt_start',
    category: 'events',
    kind: 'event',
    badge: 'WHEN START',
    label: 'WHEN Play Level Starts',
    color: '#d99b26',
    eventTemplate: { type: 'onGameStart', paramString: '', paramNumber: 0 },
  },

  // Voxel Terrain & Destruction
  {
    id: 'pal_act_crater',
    category: 'voxel',
    kind: 'action',
    badge: 'VOXEL',
    label: 'Detonate Voxel Crater radius [4.0]',
    color: '#1f8a82',
    actionTemplate: { type: 'spawnVoxelBlast', amount: 4.0 },
  },
  {
    id: 'pal_act_shatter',
    category: 'voxel',
    kind: 'action',
    badge: 'DEBRIS',
    label: 'Flood-Fill Shatter Debris [18] cubes',
    color: '#1f8a82',
    actionTemplate: { type: 'spawnDebrisBurst', amount: 18 },
  },
  {
    id: 'pal_act_pillar',
    category: 'voxel',
    kind: 'action',
    badge: 'BUILD',
    label: 'Construct Voxel Platform radius [2.0]',
    color: '#1f8a82',
    actionTemplate: { type: 'buildVoxelPillar', amount: 2.0 },
  },
  {
    id: 'pal_act_relocate',
    category: 'voxel',
    kind: 'action',
    badge: 'SPAWN',
    label: 'Relocate Target to Next Island Node',
    color: '#1f8a82',
    actionTemplate: { type: 'relocateCollectible', amount: 1 },
  },

  // Motion & Physics
  {
    id: 'pal_act_jump',
    category: 'motion',
    kind: 'action',
    badge: 'MOTION',
    label: 'Suspension Impulse Upward [+15.5] m/s',
    color: '#2563eb',
    actionTemplate: { type: 'applyUpwardImpulse', amount: 15.5 },
  },
  {
    id: 'pal_act_dash',
    category: 'motion',
    kind: 'action',
    badge: 'MOTION',
    label: 'Surge Rig Forward [+14.0] m/s',
    color: '#2563eb',
    actionTemplate: { type: 'applyForwardDash', amount: 14.0 },
  },

  // Variables & Integrity
  {
    id: 'pal_act_add_score',
    category: 'variables',
    kind: 'action',
    badge: 'VAR +',
    label: 'Change Variable [score] by [+100]',
    color: '#1e8a5e',
    actionTemplate: { type: 'addVariable', variableName: 'score', amount: 100 },
  },
  {
    id: 'pal_act_add_crystal',
    category: 'variables',
    kind: 'action',
    badge: 'VAR +',
    label: 'Change Variable [crystals] by [+1]',
    color: '#1e8a5e',
    actionTemplate: { type: 'addVariable', variableName: 'crystals', amount: 1 },
  },
  {
    id: 'pal_act_set_var',
    category: 'variables',
    kind: 'action',
    badge: 'VAR =',
    label: 'Set Variable [energy] to [100]',
    color: '#1e8a5e',
    actionTemplate: { type: 'setVariable', variableName: 'energy', amount: 100 },
  },
  {
    id: 'pal_act_play_anim',
    category: 'looks',
    kind: 'action',
    badge: 'ANIM',
    label: 'Play Animation [default] Once',
    color: '#6d4aff',
    actionTemplate: { type: 'playAnimation', amount: 1.0, textParam: 'default' },
  },
  {
    id: 'pal_act_stop_anim',
    category: 'looks',
    kind: 'action',
    badge: 'ANIM',
    label: 'Stop Animation',
    color: '#6d4aff',
    actionTemplate: { type: 'stopAnimation', amount: 0 },
  },
  {
    id: 'pal_act_damage',
    category: 'variables',
    kind: 'action',
    badge: 'CHASSIS -',
    label: 'Damage Chassis Integrity [-15] HP',
    color: '#b91c1c',
    actionTemplate: { type: 'damageEntity', amount: 15 },
  },
  {
    id: 'pal_act_heal',
    category: 'variables',
    kind: 'action',
    badge: 'REPAIR +',
    label: 'Repair Chassis Integrity [+25] HP',
    color: '#1e8a5e',
    actionTemplate: { type: 'healEntity', amount: 25 },
  },

  // Control & Conditions
  {
    id: 'pal_cond_always',
    category: 'control',
    kind: 'condition',
    badge: 'IF',
    label: 'Condition: Always Run',
    color: '#c26d1f',
    conditionTemplate: { type: 'always', variableName: 'score', threshold: 0 },
  },
  {
    id: 'pal_cond_grounded',
    category: 'control',
    kind: 'condition',
    badge: 'IF GROUND',
    label: 'IF Entity Is Grounded on Voxels',
    color: '#c26d1f',
    conditionTemplate: { type: 'isGrounded', variableName: 'score', threshold: 0 },
  },
  {
    id: 'pal_cond_var',
    category: 'control',
    kind: 'condition',
    badge: 'IF VAR >=',
    label: 'IF Variable [score] >= [100]',
    color: '#c26d1f',
    conditionTemplate: { type: 'variableAtLeast', variableName: 'score', threshold: 100 },
  },
  {
    id: 'pal_cond_hp',
    category: 'control',
    kind: 'condition',
    badge: 'IF HP <=',
    label: 'IF Chassis Integrity <= [50]',
    color: '#c26d1f',
    conditionTemplate: { type: 'healthBelow', variableName: 'score', threshold: 50 },
  },

  // Shaders & HUD
  {
    id: 'pal_act_banner',
    category: 'looks',
    kind: 'action',
    badge: 'HUD',
    label: 'Set Shader / Log ["Comic Ink"]',
    color: '#6d4aff',
    actionTemplate: { type: 'showHudBanner', amount: 0, textParam: 'Comic Ink' },
  },
];

export const EVENT_BLOCK_LABELS: Record<EventTriggerType, { badge: string; label: string; color: string }> = {
  onGameStart: {
    badge: 'WHEN',
    label: 'When Play Mode Starts',
    color: '#F59E0B',
  },
  onKeyPress: {
    badge: 'WHEN KEY',
    label: 'When Key Pressed',
    color: '#F59E0B',
  },
  onCollideTag: {
    badge: 'COLLIDE',
    label: 'When Touching Entity Tag',
    color: '#F59E0B',
  },
  onActionTrigger: {
    badge: 'INPUT',
    label: 'When Action Ability [E / F] Fired',
    color: '#F59E0B',
  },
  onTickInterval: {
    badge: 'PULSE',
    label: 'Every Pulse Step',
    color: '#F59E0B',
  },
};

export const CONDITION_BLOCK_LABELS: Record<ConditionType, { badge: string; label: string; color: string }> = {
  always: {
    badge: 'IF',
    label: 'Always (Unconditional)',
    color: '#38BDF8',
  },
  isGrounded: {
    badge: 'IF',
    label: 'Entity Is Grounded on Voxel Terrain',
    color: '#38BDF8',
  },
  variableAtLeast: {
    badge: 'IF VAR',
    label: 'Game Variable >= Threshold',
    color: '#38BDF8',
  },
  healthBelow: {
    badge: 'IF HP',
    label: 'Entity Health <= Threshold',
    color: '#38BDF8',
  },
};

export const ACTION_BLOCK_LABELS: Record<ActionType, { badge: string; label: string; color: string }> = {
  addVariable: {
    badge: 'VAR +',
    label: 'Change Game Variable',
    color: '#1e8a5e',
  },
  setVariable: {
    badge: 'VAR =',
    label: 'Set Game Variable',
    color: '#1e8a5e',
  },
  spawnVoxelBlast: {
    badge: 'VOXEL',
    label: 'Detonate Voxel Crater',
    color: '#1f8a82',
  },
  buildVoxelPillar: {
    badge: 'BUILD',
    label: 'Construct Voxel Platform',
    color: '#1f8a82',
  },
  spawnDebrisBurst: {
    badge: 'DEBRIS',
    label: 'Flood-Fill Shatter Debris',
    color: '#1f8a82',
  },
  applyUpwardImpulse: {
    badge: 'MOTION',
    label: 'Suspension Upward Impulse',
    color: '#2563eb',
  },
  applyForwardDash: {
    badge: 'SURGE',
    label: 'Surge Rig Forward',
    color: '#2563eb',
  },
  damageEntity: {
    badge: 'IMPACT',
    label: 'Deal Chassis Damage',
    color: '#b91c1c',
  },
  healEntity: {
    badge: 'REPAIR',
    label: 'Repair Chassis Hitpoints',
    color: '#1e8a5e',
  },
  relocateCollectible: {
    badge: 'SPAWN',
    label: 'Relocate Target to Next Node',
    color: '#1f8a82',
  },
  showHudBanner: {
    badge: 'SHADER',
    label: 'Set Shader / Broadcast HUD Log',
    color: '#6d4aff',
  },
  playAnimation: {
    badge: 'ANIM',
    label: 'Play Animation Clip',
    color: '#6d4aff',
  },
  stopAnimation: {
    badge: 'ANIM',
    label: 'Stop Animation',
    color: '#6d4aff',
  },
};

const RELOCATE_ISLAND_WAYPOINTS: Array<[number, number, number]> = [
  [26.5, 16.0, 36.5],
  [37.5, 15.0, 28.5],
  [24.5, 14.0, 25.5],
  [39.5, 14.0, 38.5],
  [32.5, 19.0, 35.5],
  [29.5, 15.0, 41.5],
];

export function formatEventBlockSummary(event: ScratchEventBlock): string {
  switch (event.type) {
    case 'onGameStart':
      return 'Level Play Starts';
    case 'onKeyPress':
      return `Key [${event.paramString || 'E'}] Pressed`;
    case 'onCollideTag': {
      const target = (event.paramString || 'any').trim();
      if (target === 'any' || target === '*') return 'Entity Collides With Any Entity';
      if (target.startsWith('entity:')) return `Entity Collides With [${target.slice(7)}]`;
      return `Entity Collides With [${target}]`;
    }
    case 'onActionTrigger':
      return 'Ability Key [E] Triggered';
    case 'onTickInterval':
      return `Every ${event.paramNumber || 2.5}s Pulse`;
  }
}

export function formatConditionBlockSummary(cond: ScratchConditionBlock): string {
  switch (cond.type) {
    case 'always':
      return 'Always Active';
    case 'isGrounded':
      return 'IF Grounded on Voxel Terrain';
    case 'variableAtLeast':
      return `IF ${cond.variableName} >= ${cond.threshold}`;
    case 'healthBelow':
      return `IF Integrity <= ${cond.threshold}%`;
  }
}

export function formatActionBlockSummary(action: ScratchActionBlock): string {
  switch (action.type) {
    case 'addVariable': {
      const sign = action.amount >= 0 ? '+' : '';
      return `Add ${sign}${action.amount} to ${action.variableName || 'score'}`;
    }
    case 'setVariable':
      return `Set ${action.variableName || 'score'} to ${action.amount}`;
    case 'spawnVoxelBlast':
      return `Detonate Voxel Crater radius: ${action.amount.toFixed(1)}`;
    case 'buildVoxelPillar':
      return `Construct Voxel Platform radius: ${action.amount.toFixed(1)}`;
    case 'spawnDebrisBurst':
      return `Flood-Fill Shatter Debris: ${Math.round(action.amount)} cubes`;
    case 'applyUpwardImpulse':
      return `Suspension Impulse: +${action.amount.toFixed(1)} m/s`;
    case 'applyForwardDash':
      return `Surge Rig Forward: +${action.amount.toFixed(1)} m/s`;
    case 'damageEntity':
      return `Chassis Impact: -${Math.round(action.amount)} HP`;
    case 'healEntity':
      return `Repair Chassis: +${Math.round(action.amount)} HP`;
    case 'relocateCollectible':
      return 'Relocate Target to Next Node';
    case 'showHudBanner':
      return `Set Shader / Log: ${action.textParam || 'Comic Ink'}`;
    case 'playAnimation':
      return `Play Animation "${action.textParam || 'default'}" (${(action.amount || 1).toFixed(1)}x)`;
    case 'stopAnimation':
      return 'Stop Animation (Reset to Rest Pose)';
  }
}

/**
 * Evaluates a list of ScratchBlockStacks for a specific event trigger on `entity`.
 */
export function evaluateEntityBlockStacks(
  stacks: ScratchBlockStack[],
  triggerType: EventTriggerType,
  triggerParam: string,
  entity: BehaviorEntityState,
  targetEntity: BehaviorEntityState | null,
  variables: GameVariables,
  nowMs: number,
  ignoreEventFilter = false
): BlockExecutionEffects {
  const effects: BlockExecutionEffects = {
    voxelBlasts: [],
    voxelPillars: [],
    debrisBursts: [],
    bannerMessage: null,
    triggeredStackIds: [],
  };

  for (let i = 0; i < stacks.length; i++) {
    const stack = stacks[i];
    if (!stack.enabled) continue;

    if (!ignoreEventFilter) {
      if (stack.event.type !== triggerType) continue;
      if (triggerType === 'onCollideTag') {
        const spec = (stack.event.paramString || '').trim();
        const isWildcard = spec === 'any' || spec === '*';
        const isEntityMatch =
          spec.startsWith('entity:') && targetEntity !== null && targetEntity.id === spec.slice(7);
        const isTagMatch =
          spec.toLowerCase() === triggerParam.toLowerCase() ||
          (targetEntity !== null && targetEntity.id === spec);
        if (!isWildcard && !isEntityMatch && !isTagMatch) {
          continue;
        }
      } else if (
        triggerType === 'onKeyPress' &&
        stack.event.paramString.toLowerCase() !== triggerParam.toLowerCase()
      ) {
        continue;
      }
      if (triggerType === 'onTickInterval') {
        const intervalMs = Math.max(400, (stack.event.paramNumber || 2.5) * 1000);
        if (nowMs - stack.lastTriggeredAt < intervalMs) {
          continue;
        }
      }
    }

    // Check condition block
    const cond = stack.condition;
    let condPassed = true;
    if (cond.type === 'isGrounded') {
      condPassed = entity.grounded;
    } else if (cond.type === 'variableAtLeast') {
      condPassed = (variables[cond.variableName] ?? 0) >= cond.threshold;
    } else if (cond.type === 'healthBelow') {
      condPassed = entity.hp <= cond.threshold;
    }

    if (!condPassed) continue;

    stack.executionCount++;
    stack.lastTriggeredAt = nowMs;
    effects.triggeredStackIds.push(stack.id);

    const subject = targetEntity || entity;

    // Execute action blocks sequentially
    for (let a = 0; a < stack.actions.length; a++) {
      const act = stack.actions[a];
      switch (act.type) {
        case 'addVariable': {
          const key = act.variableName || 'score';
          variables[key] = Math.max(0, (variables[key] ?? 0) + act.amount);
          break;
        }
        case 'setVariable': {
          const key = act.variableName || 'score';
          variables[key] = Math.max(0, act.amount);
          break;
        }
        case 'spawnVoxelBlast': {
          effects.voxelBlasts.push({
            x: entity.position[0],
            y: entity.position[1],
            z: entity.position[2],
            radius: Math.max(1.5, Math.min(8, act.amount || 3.4)),
          });
          break;
        }
        case 'buildVoxelPillar': {
          effects.voxelPillars.push({
            x: entity.position[0],
            y: entity.position[1],
            z: entity.position[2],
            radius: Math.max(1, Math.min(5, act.amount || 2.0)),
            height: 2,
          });
          break;
        }
        case 'spawnDebrisBurst': {
          effects.debrisBursts.push({
            x: subject.position[0],
            y: subject.position[1] + 0.8,
            z: subject.position[2],
            count: Math.max(2, Math.min(48, Math.round(act.amount || 14))),
            colorHex:
              subject.tag === 'collectible'
                ? 0x38bdf8
                : subject.tag === 'enemy'
                  ? 0xf43f5e
                  : 0xf59e0b,
          });
          break;
        }
        case 'applyUpwardImpulse': {
          entity.velocity[1] = Math.max(entity.velocity[1], act.amount || 14);
          entity.grounded = false;
          break;
        }
        case 'applyForwardDash': {
          const speed = act.amount || 14;
          const forwardX = Math.sin(entity.rotationY);
          const forwardZ = Math.cos(entity.rotationY);
          entity.velocity[0] = forwardX * speed;
          entity.velocity[2] = forwardZ * speed;
          entity.velocity[1] = Math.max(entity.velocity[1], 4.5);
          entity.grounded = false;
          break;
        }
        case 'damageEntity': {
          entity.hp = Math.max(0, entity.hp - (act.amount || 15));
          break;
        }
        case 'healEntity': {
          entity.hp = Math.min(entity.maxHp, entity.hp + (act.amount || 20));
          break;
        }
        case 'relocateCollectible': {
          const target = targetEntity || entity;
          const idx =
            (stack.executionCount + Math.floor(target.position[0])) %
            RELOCATE_ISLAND_WAYPOINTS.length;
          const nextPt = RELOCATE_ISLAND_WAYPOINTS[idx];
          target.position[0] = nextPt[0];
          target.position[1] = nextPt[1];
          target.position[2] = nextPt[2];
          target.spawnPosition[0] = nextPt[0];
          target.spawnPosition[1] = nextPt[1];
          target.spawnPosition[2] = nextPt[2];
          break;
        }
        case 'showHudBanner': {
          const txt = act.textParam || 'Comic Ink';
          effects.bannerMessage = txt;
          if (txt.toLowerCase().includes('lambert') || txt.toLowerCase().includes('smooth')) {
            effects.shaderOverride = 'lambert';
          } else if (txt.toLowerCase().includes('comic') || txt.toLowerCase().includes('potato')) {
            effects.shaderOverride = 'potato';
          }
          break;
        }
        case 'playAnimation': {
          if (!effects.animationCommands) effects.animationCommands = [];
          effects.animationCommands.push({
            entityId: entity.id,
            clipName: (act.textParam || 'default').trim(),
            speed: Math.max(0.1, act.amount || 1.0),
            loop: false,
          });
          break;
        }
        case 'stopAnimation': {
          if (!effects.animationCommands) effects.animationCommands = [];
          effects.animationCommands.push({
            entityId: entity.id,
            clipName: '',
            speed: 1.0,
            loop: false,
            stop: true,
          });
          break;
        }
      }
    }
  }

  return effects;
}

/**
 * Default pre-wired Scratch Block Stacks for the Player Rig and scene entities
 * so every entity in the `[ SCRATCH LOGIC ]` full-screen workspace has live, interactive rules.
 */
export function createDefaultHeroBlockStacks(): ScratchBlockStack[] {
  return [
    {
      id: 'stack_collect_crystal',
      title: 'Collect Aether Crystal -> Score + Shatter Burst',
      enabled: true,
      event: {
        type: 'onCollideTag',
        paramString: 'collectible',
        paramNumber: 0,
      },
      condition: {
        type: 'always',
        variableName: 'score',
        threshold: 0,
      },
      actions: [
        {
          id: 'act_1',
          type: 'addVariable',
          variableName: 'score',
          amount: 100,
        },
        {
          id: 'act_2',
          type: 'addVariable',
          variableName: 'crystals',
          amount: 1,
        },
        {
          id: 'act_3',
          type: 'spawnDebrisBurst',
          amount: 16,
        },
        {
          id: 'act_4',
          type: 'relocateCollectible',
          amount: 1,
        },
        {
          id: 'act_5',
          type: 'showHudBanner',
          amount: 0,
          textParam: '+100 PTS · Aether Crystal Collected!',
        },
      ],
      executionCount: 0,
      lastTriggeredAt: 0,
    },
    {
      id: 'stack_drone_hazard',
      title: 'Rig Collides with Hazard -> Detonate Crater & Comic Ink',
      enabled: true,
      event: {
        type: 'onCollideTag',
        paramString: 'enemy',
        paramNumber: 0,
      },
      condition: {
        type: 'always',
        variableName: 'score',
        threshold: 0,
      },
      actions: [
        {
          id: 'act_hit_0',
          type: 'spawnVoxelBlast',
          amount: 4.0,
        },
        {
          id: 'act_hit_1',
          type: 'damageEntity',
          amount: 15,
        },
        {
          id: 'act_hit_2',
          type: 'applyUpwardImpulse',
          amount: 11.0,
        },
        {
          id: 'act_hit_3',
          type: 'spawnDebrisBurst',
          amount: 14,
        },
        {
          id: 'act_hit_4',
          type: 'showHudBanner',
          amount: 0,
          textParam: 'Comic Ink',
        },
      ],
      executionCount: 0,
      lastTriggeredAt: 0,
    },
    {
      id: 'stack_nova_blast',
      title: 'Press [E] Ability -> Carve Voxel Crater & Super Leap',
      enabled: true,
      event: {
        type: 'onKeyPress',
        paramString: 'E',
        paramNumber: 0,
      },
      condition: {
        type: 'always',
        variableName: 'energy',
        threshold: 0,
      },
      actions: [
        {
          id: 'act_nova_1',
          type: 'spawnVoxelBlast',
          amount: 3.6,
        },
        {
          id: 'act_nova_2',
          type: 'applyUpwardImpulse',
          amount: 13.5,
        },
        {
          id: 'act_nova_3',
          type: 'addVariable',
          variableName: 'score',
          amount: 50,
        },
        {
          id: 'act_nova_4',
          type: 'showHudBanner',
          amount: 0,
          textParam: 'Voxel Crater Detonated (+50 PTS)',
        },
      ],
      executionCount: 0,
      lastTriggeredAt: 0,
    },
    {
      id: 'stack_bounce_pad',
      title: 'Drive onto Water Volume Ramp -> Launch Rig Upward',
      enabled: true,
      event: {
        type: 'onCollideTag',
        paramString: 'prop',
        paramNumber: 0,
      },
      condition: {
        type: 'always',
        variableName: 'score',
        threshold: 0,
      },
      actions: [
        {
          id: 'act_pad_1',
          type: 'applyUpwardImpulse',
          amount: 18.5,
        },
        {
          id: 'act_pad_2',
          type: 'spawnDebrisBurst',
          amount: 10,
        },
        {
          id: 'act_pad_3',
          type: 'showHudBanner',
          amount: 0,
          textParam: 'Water Volume Ramp Launch (+18.5 m/s)',
        },
      ],
      executionCount: 0,
      lastTriggeredAt: 0,
    },
  ];
}
