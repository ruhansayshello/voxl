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
import { createPresetVoxelModels, VoxelModel } from './VoxelModel';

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
          turnSmoothing: 12.0,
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
      animTime: 0.4,
      currentFrame: 1,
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
  for (let i = 0; i < source.triggeredStackIds.length; i++) {
    target.triggeredStackIds.push(source.triggeredStackIds[i]);
  }
}

/**
 * Steps the entire game project for one frame (`dt` seconds):
 * 1. Updates entity animation frames from their VoxelModel FPS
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
    triggeredStackIds: [],
  };

  // Step animations and behaviors
  for (let i = 0; i < project.entities.length; i++) {
    const ent = project.entities[i];
    if (!ent.active) continue;

    const model = project.models[ent.modelId];
    if (model && model.frames.length > 1) {
      const animBehaviors = ent.behaviors.filter(
        (b) => b.enabled && b.type === 'animationPlayer'
      );
      if (animBehaviors.length > 0) {
        const isMoving =
          Math.hypot(ent.velocity[0], ent.velocity[2]) > 0.25 ||
          (ent.tag === 'player' && isPlaying && Math.hypot(input.moveX, input.moveZ) > 0.05);
        const isJumping = !ent.grounded;
        const actionPressed = input.actionPressed || justPressedKeys.includes('e');

        // Pick highest-priority matching Animation Player behavior
        let activeBeh = isPlaying
          ? animBehaviors.find((b) => Math.round(b.params.triggerMode ?? 0) === 3 && actionPressed) ||
            animBehaviors.find((b) => Math.round(b.params.triggerMode ?? 0) === 2 && isJumping) ||
            animBehaviors.find((b) => Math.round(b.params.triggerMode ?? 0) === 1 && isMoving) ||
            animBehaviors.find((b) => Math.round(b.params.triggerMode ?? 0) === 0)
          : animBehaviors.find((b) => Math.round(b.params.triggerMode ?? 0) === 0) || animBehaviors[0];

        if (activeBeh) {
          const speed = Math.max(0.1, activeBeh.params.speed ?? 1.0);
          const clipList = model.clips ? Object.values(model.clips) : [];
          const clip =
            (activeBeh.clipId && model.clips ? model.clips[activeBeh.clipId] : undefined) ||
            clipList[0];
          const startFrame = clip ? clip.startFrame : 0;
          const frameCount = clip ? Math.max(1, clip.frameCount) : model.frames.length;
          const fps = clip ? clip.fps : model.fps;
          const shouldLoop = clip ? clip.loop : true;

          ent.animTime += dt * fps * speed;
          const rawOffset = Math.floor(ent.animTime);
          const localFrame = shouldLoop
            ? ((rawOffset % frameCount) + frameCount) % frameCount
            : Math.min(frameCount - 1, Math.max(0, rawOffset));
          ent.currentFrame = Math.min(model.frames.length - 1, startFrame + localFrame);
        }
      } else {
        const isMoving =
          ent.tag !== 'player' ||
          !isPlaying ||
          Math.hypot(input.moveX, input.moveZ) > 0.05 ||
          !ent.grounded;
        if (isMoving) {
          ent.animTime += dt * model.fps;
          ent.currentFrame = Math.floor(ent.animTime) % model.frames.length;
        } else {
          ent.currentFrame = 0;
        }
      }
    }

    if (isPlaying) {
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
  return evaluateEntityBlockStacks(
    [stack],
    stack.event.type,
    stack.event.paramString,
    entity,
    target,
    project.variables,
    nowMs,
    true
  );
}
