import { VoxelWorld } from '../world/VoxelWorld';
import {
  BehaviorEntityState,
  createBehaviorInstance,
  InputSnapshot,
  sampleTerrainGroundHeight,
  stepEntityBehaviors,
} from './Behaviors';
import {
  BlockExecutionEffects,
  createDefaultHeroBlockStacks,
  evaluateEntityBlockStacks,
  EventTriggerType,
  GameVariables,
  ScratchBlockStack,
} from './ScratchBlocks';
import { createPresetVoxelModels, VoxelModel, VoxelModelClipRange } from './VoxelModel';

export interface VoxlGameEntity extends BehaviorEntityState {
  modelId: string;
  collisionRadius: number;
  blockStacks: ScratchBlockStack[];
  lastCollisionByEntityId: Record<string, number>;
}

export interface VoxlGameProject {
  name: string;
  models: Record<string, VoxelModel>;
  entities: VoxlGameEntity[];
  variables: GameVariables;
}

export function createDefaultGameProject(world: VoxelWorld): VoxlGameProject {
  const models = createPresetVoxelModels();

  const heroY = sampleTerrainGroundHeight(world, 31.5, 39.5, 25);
  const crystal1Y = sampleTerrainGroundHeight(world, 28.5, 36.5, 25) + 0.6;
  const crystal2Y = sampleTerrainGroundHeight(world, 36.5, 34.5, 25) + 0.6;
  const droneY = sampleTerrainGroundHeight(world, 33.5, 29.5, 25) + 1.1;
  const padY = sampleTerrainGroundHeight(world, 31.5, 35.5, 25);

  const entities: VoxlGameEntity[] = [
    {
      id: 'entity_hero',
      name: 'Player Rig',
      tag: 'player',
      modelId: 'hero_knight',
      position: [31.5, heroY, 39.5],
      spawnPosition: [31.5, heroY, 39.5],
      velocity: [0, 0, 0],
      rotationY: Math.PI,
      grounded: true,
      hp: 100,
      maxHp: 100,
      active: true,
      animTime: 0,
      currentFrame: 0,
      collisionRadius: 1.45,
      behaviors: [
        createBehaviorInstance('platformer', {
          moveSpeed: 9.5,
          jumpImpulse: 13.0,
          gravity: 28.0,
          dampingRatio: 0.93,
          voxelWeight: 2.0,
        }),
        createBehaviorInstance('topDown', {
          moveSpeed: 10.5,
          turnSmoothing: 2.8,
        }),
        createBehaviorInstance('debrisOnDestroy', {
          collapseThreshold: 10,
          debrisCount: 18,
          burstSpeed: 8.5,
        }),
      ],
      blockStacks: createDefaultHeroBlockStacks(),
      lastCollisionByEntityId: {},
    },
    {
      id: 'entity_crystal_alpha',
      name: 'Watchtower Beacon',
      tag: 'collectible',
      modelId: 'sky_crystal',
      position: [28.5, crystal1Y, 36.5],
      spawnPosition: [28.5, crystal1Y, 36.5],
      velocity: [0, 0, 0],
      rotationY: 0,
      grounded: false,
      hp: 50,
      maxHp: 50,
      active: true,
      animTime: 0,
      currentFrame: 0,
      collisionRadius: 1.35,
      behaviors: [
        createBehaviorInstance('hover', {
          bobAmplitude: 0.45,
          bobFrequency: 2.4,
          spinSpeed: 2.2,
        }),
        createBehaviorInstance('debrisOnDestroy', {
          collapseThreshold: 10,
          debrisCount: 16,
          burstSpeed: 8.5,
        }),
      ],
      blockStacks: [
        {
          id: 'stack_beacon_pulse',
          title: 'Beacon Pulse -> Emit Aether Sparkle & +25 Score',
          enabled: true,
          event: { type: 'onTickInterval', paramString: 'timer', paramNumber: 4.0 },
          condition: { type: 'always', variableName: 'score', threshold: 0 },
          actions: [
            { id: 'act_b1', type: 'spawnDebrisBurst', amount: 6 },
            { id: 'act_b2', type: 'addVariable', variableName: 'energy', amount: 5 },
          ],
          executionCount: 0,
          lastTriggeredAt: 0,
        },
      ],
      lastCollisionByEntityId: {},
    },
    {
      id: 'entity_crystal_beta',
      name: 'Dynamic Cliff Crate',
      tag: 'collectible',
      modelId: 'sky_crystal',
      position: [36.5, crystal2Y, 34.5],
      spawnPosition: [36.5, crystal2Y, 34.5],
      velocity: [0, 0, 0],
      rotationY: 1.2,
      grounded: false,
      hp: 50,
      maxHp: 50,
      active: true,
      animTime: 0,
      currentFrame: 0,
      collisionRadius: 1.35,
      behaviors: [
        createBehaviorInstance('hover', {
          bobAmplitude: 0.5,
          bobFrequency: 2.8,
          spinSpeed: 2.4,
        }),
        createBehaviorInstance('debrisOnDestroy', {
          collapseThreshold: 10,
          debrisCount: 16,
          burstSpeed: 8.5,
        }),
      ],
      blockStacks: [
        {
          id: 'stack_crate_shatter',
          title: 'Crate Hit by Player -> Shatter Voxel Crate & Relocate',
          enabled: true,
          event: { type: 'onCollideTag', paramString: 'player', paramNumber: 0 },
          condition: { type: 'always', variableName: 'score', threshold: 0 },
          actions: [
            { id: 'act_c1', type: 'spawnDebrisBurst', amount: 18 },
            { id: 'act_c2', type: 'relocateCollectible', amount: 1 },
          ],
          executionCount: 0,
          lastTriggeredAt: 0,
        },
      ],
      lastCollisionByEntityId: {},
    },
    {
      id: 'entity_sentinel_drone',
      name: 'Cliff Hazard Charge',
      tag: 'enemy',
      modelId: 'patrol_drone',
      position: [33.5, droneY, 29.5],
      spawnPosition: [33.5, droneY, 29.5],
      velocity: [0, 0, 0],
      rotationY: 0,
      grounded: false,
      hp: 120,
      maxHp: 120,
      active: true,
      animTime: 0,
      currentFrame: 0,
      collisionRadius: 1.4,
      behaviors: [
        createBehaviorInstance('patrol', {
          patrolRadius: 4.8,
          patrolSpeed: 1.35,
        }),
        createBehaviorInstance('hover', {
          bobAmplitude: 0.25,
          bobFrequency: 3.2,
          spinSpeed: 0,
        }),
      ],
      blockStacks: [
        {
          id: 'stack_hazard_detonate',
          title: 'Hazard Touches Rig -> Detonate Cliff Crater',
          enabled: true,
          event: { type: 'onCollideTag', paramString: 'player', paramNumber: 0 },
          condition: { type: 'always', variableName: 'score', threshold: 0 },
          actions: [
            { id: 'act_h1', type: 'spawnVoxelBlast', amount: 3.5 },
            { id: 'act_h2', type: 'spawnDebrisBurst', amount: 16 },
          ],
          executionCount: 0,
          lastTriggeredAt: 0,
        },
      ],
      lastCollisionByEntityId: {},
    },
    {
      id: 'entity_jump_pad',
      name: 'Water Volume Ramp',
      tag: 'prop',
      modelId: 'bounce_pad',
      position: [31.5, padY, 35.5],
      spawnPosition: [31.5, padY, 35.5],
      velocity: [0, 0, 0],
      rotationY: 0,
      grounded: true,
      hp: 200,
      maxHp: 200,
      active: true,
      animTime: 0,
      currentFrame: 0,
      collisionRadius: 1.35,
      behaviors: [],
      blockStacks: [
        {
          id: 'stack_ramp_boost',
          title: 'Ramp Triggered -> Emit Hydro Spray Debris',
          enabled: true,
          event: { type: 'onCollideTag', paramString: 'player', paramNumber: 0 },
          condition: { type: 'always', variableName: 'score', threshold: 0 },
          actions: [
            { id: 'act_r1', type: 'spawnDebrisBurst', amount: 12 },
            { id: 'act_r2', type: 'showHudBanner', amount: 0, textParam: 'Ramp Hydro Boost!' },
          ],
          executionCount: 0,
          lastTriggeredAt: 0,
        },
      ],
      lastCollisionByEntityId: {},
    },
  ];

  return {
    name: 'Sky Island Aether Run',
    models,
    entities,
    variables: {
      score: 0,
      crystals: 0,
      energy: 100,
    },
  };
}

export function createEmptyGameProject(name = 'Untitled Voxel Game'): VoxlGameProject {
  return {
    name: name.trim() || 'Untitled Voxel Game',
    models: {},
    entities: [],
    variables: {
      score: 0,
      crystals: 0,
      energy: 0,
    },
  };
}

export interface TriggerAnimationOptions {
  speed?: number;
  loop?: boolean;
}

/**
 * Resolves a named clip (by ID or case-insensitive name) from a VoxelModel,
 * falling back to the entity's Animation Player default clip or full model frames.
 */
function resolveModelClipRange(
  entity: BehaviorEntityState,
  model: VoxelModel,
  clipNameOrId?: string | null
): { clipId: string; startFrame: number; frameCount: number; fps: number } {
  const clipsMap = model.clips || {};
  const clipEntries = Object.entries(clipsMap);
  const query = (clipNameOrId || '').trim();
  const qLower = query.toLowerCase();

  let matched: [string, VoxelModelClipRange] | undefined;

  if (query && qLower !== 'default' && qLower !== 'first' && qLower !== 'any') {
    matched =
      clipEntries.find(([id]) => id.toLowerCase() === qLower) ||
      clipEntries.find(([, c]) => c.name.trim().toLowerCase() === qLower) ||
      clipEntries.find(
        ([id, c]) => id.toLowerCase().includes(qLower) || c.name.toLowerCase().includes(qLower)
      );
  } else {
    const animBeh = entity.behaviors.find((b) => b.enabled && b.type === 'animationPlayer');
    if (animBeh?.clipId && clipsMap[animBeh.clipId]) {
      matched = [animBeh.clipId, clipsMap[animBeh.clipId]];
    } else if (clipEntries.length > 0) {
      matched = clipEntries[0];
    }
  }

  if (matched) {
    const [clipId, clip] = matched;
    return {
      clipId,
      startFrame: Math.max(0, Math.min(model.frames.length - 1, clip.startFrame)),
      frameCount: Math.max(1, Math.min(model.frames.length - clip.startFrame, clip.frameCount)),
      fps: Math.max(1, clip.fps || model.fps || 6),
    };
  }

  return {
    clipId: '',
    startFrame: 0,
    frameCount: Math.max(1, model.frames.length),
    fps: Math.max(1, model.fps || 6),
  };
}

/**
 * Explicitly starts an entity's animation when called from Scratch Logic.
 * Animations NEVER play continuously on their own unless triggered through this function.
 */
export function triggerEntityAnimation(
  entity: BehaviorEntityState,
  model: VoxelModel | undefined,
  clipNameOrId = 'default',
  options?: TriggerAnimationOptions
): boolean {
  if (!model || model.frames.length <= 1) {
    entity.animPlaying = false;
    entity.activeAnimClipId = null;
    entity.currentFrame = 0;
    return false;
  }

  const animBeh = entity.behaviors.find((b) => b.enabled && b.type === 'animationPlayer');
  const defaultSpeed = animBeh ? Math.max(0.1, animBeh.params.speed ?? 1.0) : 1.0;
  const speed = Math.max(0.1, options?.speed ?? defaultSpeed);
  const loop = Boolean(options?.loop);
  const range = resolveModelClipRange(entity, model, clipNameOrId);

  entity.animPlaying = true;
  entity.activeAnimClipId = range.clipId;
  entity.animLoop = loop;
  entity.animSpeed = speed;
  entity.animTime = 0;
  entity.currentFrame = range.startFrame;
  return true;
}

/**
 * Immediately stops any active Scratch-triggered animation and returns the entity to frame 0.
 */
export function stopEntityAnimation(entity: BehaviorEntityState): void {
  entity.animPlaying = false;
  entity.activeAnimClipId = null;
  entity.animLoop = false;
  entity.animSpeed = 1.0;
  entity.animTime = 0;
  entity.currentFrame = 0;
}

/**
 * Advances an entity's animation ONLY if Scratch Logic explicitly triggered it (`entity.animPlaying === true`).
 * One-shot animations play cleanly from start to finish and stop back on frame 0.
 */
export function stepEntityAnimationPlayback(
  entity: BehaviorEntityState,
  model: VoxelModel | undefined,
  dt: number
): void {
  if (!entity.animPlaying || !model || model.frames.length <= 1) {
    return;
  }

  const range = resolveModelClipRange(entity, model, entity.activeAnimClipId);
  const speed = Math.max(0.1, entity.animSpeed ?? 1.0);
  entity.animTime += dt * range.fps * speed;

  const rawOffset = Math.floor(entity.animTime);
  if (entity.animLoop) {
    const localFrame = ((rawOffset % range.frameCount) + range.frameCount) % range.frameCount;
    entity.currentFrame = Math.min(model.frames.length - 1, range.startFrame + localFrame);
  } else if (rawOffset >= range.frameCount) {
    // One-shot animation finished cleanly — stop playing and hold rest pose frame 0
    stopEntityAnimation(entity);
  } else {
    entity.currentFrame = Math.min(model.frames.length - 1, range.startFrame + Math.max(0, rawOffset));
  }
}

export function resetProjectPlayState(project: VoxlGameProject, world: VoxelWorld): void {
  project.variables.score = 0;
  project.variables.crystals = 0;
  project.variables.energy = 100;

  for (let i = 0; i < project.entities.length; i++) {
    const ent = project.entities[i];
    const groundY = sampleTerrainGroundHeight(
      world,
      ent.spawnPosition[0],
      ent.spawnPosition[2],
      28
    );
    const yOffset = ent.tag === 'collectible' ? 0.6 : ent.tag === 'enemy' ? 1.1 : 0;
    ent.position[0] = ent.spawnPosition[0];
    ent.position[1] = Math.max(groundY + yOffset, ent.spawnPosition[1]);
    ent.position[2] = ent.spawnPosition[2];
    ent.velocity[0] = 0;
    ent.velocity[1] = 0;
    ent.velocity[2] = 0;
    ent.hp = ent.maxHp;
    ent.active = true;
    ent.lastCollisionByEntityId = {};
    stopEntityAnimation(ent);
  }
}

export function mergeBlockEffects(
  target: BlockExecutionEffects,
  source: BlockExecutionEffects
): void {
  for (let i = 0; i < source.voxelBlasts.length; i++) {
    target.voxelBlasts.push(source.voxelBlasts[i]);
  }
  for (let i = 0; i < source.voxelPillars.length; i++) {
    target.voxelPillars.push(source.voxelPillars[i]);
  }
  for (let i = 0; i < source.debrisBursts.length; i++) {
    target.debrisBursts.push(source.debrisBursts[i]);
  }
  if (source.bannerMessage) {
    target.bannerMessage = source.bannerMessage;
  }
  if (source.shaderOverride) {
    target.shaderOverride = source.shaderOverride;
  }
  if (source.animationCommands && source.animationCommands.length > 0) {
    if (!target.animationCommands) target.animationCommands = [];
    for (let i = 0; i < source.animationCommands.length; i++) {
      target.animationCommands.push(source.animationCommands[i]);
    }
  }
  for (let i = 0; i < source.triggeredStackIds.length; i++) {
    target.triggeredStackIds.push(source.triggeredStackIds[i]);
  }
}

/**
 * Steps the entire game project for one frame (`dt` seconds):
 * 1. Steps Scratch-triggered entity animations ONLY when explicitly active (`ent.animPlaying === true`)
 * 2. When `isPlaying` is true, runs GDevelop-style Behaviors and checks 3D entity collisions
 * 3. Fires Scratch-style Event-Condition-Action block stacks on collisions, key triggers, or pulse timers
 */
export function stepGameProjectRuntime(
  project: VoxlGameProject,
  world: VoxelWorld,
  dt: number,
  timeSec: number,
  nowMs: number,
  isPlaying: boolean,
  input: InputSnapshot,
  justPressedKeys: string[],
  jitHandledEntityIds?: ReadonlySet<string>
): BlockExecutionEffects {
  const combinedEffects: BlockExecutionEffects = {
    voxelBlasts: [],
    voxelPillars: [],
    debrisBursts: [],
    bannerMessage: null,
    animationCommands: [],
    triggeredStackIds: [],
  };

  // Step Scratch-triggered animations (NEVER continuous auto-looping!) and entity behaviors
  for (let i = 0; i < project.entities.length; i++) {
    const ent = project.entities[i];
    if (!ent.active) continue;

    const model = project.models[ent.modelId];
    if (isPlaying) {
      if (ent.animPlaying) {
        stepEntityAnimationPlayback(ent, model, dt);
      }
      stepEntityBehaviors(ent, dt, timeSec, input, world);
    } else {
      for (let b = 0; b < ent.behaviors.length; b++) {
        if (ent.behaviors[b].type === 'hover' && ent.behaviors[b].enabled) {
          stepEntityBehaviors(ent, dt, timeSec, input, world);
          break;
        }
      }
    }
  }

  if (!isPlaying) {
    return combinedEffects;
  }

  // Trigger key-press Scratch blocks (only for entities NOT handled by the JIT visual Scratch VM)
  for (let k = 0; k < justPressedKeys.length; k++) {
    const key = justPressedKeys[k];
    for (let i = 0; i < project.entities.length; i++) {
      const ent = project.entities[i];
      if (!ent.active || ent.blockStacks.length === 0) continue;
      if (jitHandledEntityIds?.has(ent.id)) continue;
      const fx = evaluateEntityBlockStacks(
        ent.blockStacks,
        'onKeyPress',
        key,
        ent,
        null,
        project.variables,
        nowMs
      );
      mergeBlockEffects(combinedEffects, fx);
    }
  }

  // Trigger timer pulse Scratch blocks
  for (let i = 0; i < project.entities.length; i++) {
    const ent = project.entities[i];
    if (!ent.active || ent.blockStacks.length === 0) continue;
    if (jitHandledEntityIds?.has(ent.id)) continue;
    const fx = evaluateEntityBlockStacks(
      ent.blockStacks,
      'onTickInterval',
      'timer',
      ent,
      null,
      project.variables,
      nowMs
    );
    mergeBlockEffects(combinedEffects, fx);
  }

  // Check pairwise 3D collisions between entities with blockStacks and other active entities
  const COLLISION_COOLDOWN_MS = 450;
  for (let i = 0; i < project.entities.length; i++) {
    const source = project.entities[i];
    if (!source.active || source.blockStacks.length === 0) continue;
    if (jitHandledEntityIds?.has(source.id)) continue;

    for (let j = 0; j < project.entities.length; j++) {
      if (i === j) continue;
      const other = project.entities[j];
      if (!other.active) continue;

      const dx = source.position[0] - other.position[0];
      const dy = source.position[1] + 0.8 - (other.position[1] + 0.8);
      const dz = source.position[2] - other.position[2];
      const dist = Math.hypot(dx, dy, dz);
      const minRadius = source.collisionRadius + other.collisionRadius;

      if (dist <= minRadius) {
        const lastHit = source.lastCollisionByEntityId[other.id] ?? -99999;
        if (nowMs - lastHit >= COLLISION_COOLDOWN_MS) {
          source.lastCollisionByEntityId[other.id] = nowMs;
          const fx = evaluateEntityBlockStacks(
            source.blockStacks,
            'onCollideTag',
            other.tag,
            source,
            other,
            project.variables,
            nowMs
          );
          mergeBlockEffects(combinedEffects, fx);
        }
      }
    }
  }

  if (combinedEffects.animationCommands && combinedEffects.animationCommands.length > 0) {
    for (let c = 0; c < combinedEffects.animationCommands.length; c++) {
      const cmd = combinedEffects.animationCommands[c];
      const ent = project.entities.find((e) => e.id === cmd.entityId);
      if (!ent) continue;
      if (cmd.stop) {
        stopEntityAnimation(ent);
      } else {
        triggerEntityAnimation(ent, project.models[ent.modelId], cmd.clipName, {
          speed: cmd.speed,
          loop: cmd.loop,
        });
      }
    }
  }

  return combinedEffects;
}

export function triggerSingleStackNow(
  project: VoxlGameProject,
  entity: VoxlGameEntity,
  stackId: string,
  nowMs: number
): BlockExecutionEffects {
  const stack = entity.blockStacks.find((s) => s.id === stackId);
  if (!stack) {
    return {
      voxelBlasts: [],
      voxelPillars: [],
      debrisBursts: [],
      bannerMessage: null,
      triggeredStackIds: [],
    };
  }
  const target =
    project.entities.find((e) => e.tag === (stack.event.paramString as EventTriggerType | string)) ||
    entity;
  const fx = evaluateEntityBlockStacks(
    [stack],
    stack.event.type,
    stack.event.paramString,
    entity,
    target,
    project.variables,
    nowMs,
    true
  );
  if (fx.animationCommands && fx.animationCommands.length > 0) {
    for (let c = 0; c < fx.animationCommands.length; c++) {
      const cmd = fx.animationCommands[c];
      if (cmd.stop) {
        stopEntityAnimation(entity);
      } else {
        triggerEntityAnimation(entity, project.models[entity.modelId], cmd.clipName, {
          speed: cmd.speed,
          loop: cmd.loop,
        });
      }
    }
  }
  return fx;
}
