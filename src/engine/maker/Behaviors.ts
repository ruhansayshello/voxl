import { VoxelWorld } from '../world/VoxelWorld';

export type BehaviorType =
  | 'platformer'
  | 'topDown'
  | 'patrol'
  | 'hover'
  | 'health'
  | 'debrisOnDestroy'
  | 'animationPlayer'
  | 'followCamera';

export interface BehaviorInstance {
  type: BehaviorType;
  enabled: boolean;
  params: Record<string, number>;
  /** Optional animation clip ID played by `animationPlayer` */
  clipId?: string;
}

export interface BehaviorCatalogEntry {
  type: BehaviorType;
  title: string;
  category: 'Movement' | 'AI & Motion' | 'Combat & Physics' | 'Animation' | 'Camera';
  summary: string;
  defaultParams: Record<string, number>;
  paramLabels: Record<string, { label: string; min: number; max: number; step: number; unit: string }>;
}

export const BEHAVIOR_CATALOG: Record<BehaviorType, BehaviorCatalogEntry> = {
  platformer: {
    type: 'platformer',
    title: '4x4 Voxel Suspension',
    category: 'Movement',
    summary: 'Car-relative WASD controls (W/S drive forward & reverse along car heading, A/D steer left/right), Space jump, gravity, and solid wall collision stopping.',
    defaultParams: {
      moveSpeed: 9.5,
      turnRate: 2.6,
      jumpImpulse: 13.0,
      gravity: 28.0,
      dampingRatio: 0.93,
      voxelWeight: 2.0,
    },
    paramLabels: {
      moveSpeed: { label: 'Drive Speed', min: 2, max: 20, step: 0.5, unit: 'm/s' },
      turnRate: { label: 'Steer Speed', min: 0.5, max: 6.0, step: 0.1, unit: 'rad/s' },
      voxelWeight: { label: 'Voxel Weight', min: 0.5, max: 10, step: 0.5, unit: 't' },
      dampingRatio: { label: 'Damping Ratio', min: 0.1, max: 2.0, step: 0.05, unit: '' },
      jumpImpulse: { label: 'Jump Impulse', min: 5, max: 24, step: 0.5, unit: 'm/s' },
    },
  },
  topDown: {
    type: 'topDown',
    title: 'Swept AABB Character',
    category: 'Movement',
    summary: 'Object-relative ground movement (W/S forward & reverse along heading, A/D steer) with solid wall stopping and smooth wall sliding.',
    defaultParams: {
      moveSpeed: 10.5,
      turnSmoothing: 2.8,
    },
    paramLabels: {
      moveSpeed: { label: 'Control Speed', min: 2, max: 24, step: 0.5, unit: 'm/s' },
      turnSmoothing: { label: 'Steer Speed', min: 0.5, max: 8.0, step: 0.2, unit: 'rad/s' },
    },
  },
  followCamera: {
    type: 'followCamera',
    title: 'Follow Camera',
    category: 'Camera',
    summary: 'Locks the Play Mode camera onto this object with smooth damping, customizable distance, height, and optional auto-align behind entity.',
    defaultParams: {
      distance: 16,
      height: 6,
      smoothness: 7,
      lookOffsetY: 1.5,
      followFacing: 1,
    },
    paramLabels: {
      distance: { label: 'Camera Distance', min: 4, max: 45, step: 1, unit: 'm' },
      height: { label: 'Camera Height', min: 1, max: 24, step: 0.5, unit: 'm' },
      smoothness: { label: 'Smoothness', min: 1, max: 20, step: 0.5, unit: '' },
      lookOffsetY: { label: 'Target Height Offset', min: 0, max: 6, step: 0.25, unit: 'm' },
      followFacing: { label: 'Follow Behind (0=Free 1=Behind)', min: 0, max: 1, step: 1, unit: '' },
    },
  },
  debrisOnDestroy: {
    type: 'debrisOnDestroy',
    title: 'DynamicTerrainEntity (Flood-Fill Collapse)',
    category: 'Combat & Physics',
    summary: 'Evaluates structural voxel connectivity on impact and collapses unsupported cliff overhangs into physical debris.',
    defaultParams: {
      collapseThreshold: 10,
      debrisCount: 18,
      burstSpeed: 8.5,
    },
    paramLabels: {
      collapseThreshold: { label: 'Weight / Collapse Threshold', min: 2, max: 30, step: 1, unit: 'vox' },
      debrisCount: { label: 'Debris Cubes', min: 4, max: 40, step: 2, unit: 'vox' },
    },
  },
  patrol: {
    type: 'patrol',
    title: 'Autonomous Patrol AI',
    category: 'AI & Motion',
    summary: 'Patrols along an orbit vector around its spawn anchor and faces its travel direction.',
    defaultParams: {
      patrolRadius: 5.5,
      patrolSpeed: 1.4,
    },
    paramLabels: {
      patrolRadius: { label: 'Patrol Radius', min: 1, max: 16, step: 0.5, unit: 'm' },
      patrolSpeed: { label: 'Orbit Speed', min: 0.2, max: 5, step: 0.1, unit: 'rad/s' },
    },
  },
  hover: {
    type: 'hover',
    title: 'Hover & Spin Oscillator',
    category: 'AI & Motion',
    summary: 'Continuous vertical sine-wave oscillation and yaw rotation for collectibles and markers.',
    defaultParams: {
      bobAmplitude: 0.45,
      bobFrequency: 2.6,
      spinSpeed: 1.8,
    },
    paramLabels: {
      bobAmplitude: { label: 'Bob Height', min: 0.05, max: 2.0, step: 0.05, unit: 'm' },
      bobFrequency: { label: 'Bob Frequency', min: 0.5, max: 6.0, step: 0.1, unit: 'Hz' },
      spinSpeed: { label: 'Spin Speed', min: 0, max: 6.0, step: 0.2, unit: 'rad/s' },
    },
  },
  health: {
    type: 'health',
    title: 'Chassis Structural Integrity',
    category: 'Combat & Physics',
    summary: 'Tracks rig chassis hitpoints and structural repair rate during level playtest.',
    defaultParams: {
      maxHp: 100,
      regenPerSec: 2,
    },
    paramLabels: {
      maxHp: { label: 'Max Integrity', min: 10, max: 500, step: 10, unit: 'HP' },
      regenPerSec: { label: 'Auto Repair', min: 0, max: 25, step: 1, unit: 'HP/s' },
    },
  },
  animationPlayer: {
    type: 'animationPlayer',
    title: 'Animation Player',
    category: 'Animation',
    summary:
      'Stores default animation clip & playback speed for this entity. Animations only play when called from Scratch Logic ("Play Animation" block) — never continuously.',
    defaultParams: {
      speed: 1.0,
      triggerMode: 0,
    },
    paramLabels: {
      speed: { label: 'Default Speed', min: 0.25, max: 3.0, step: 0.05, unit: 'x' },
      triggerMode: { label: 'Trigger Mode (Scratch Logic)', min: 0, max: 3, step: 1, unit: '' },
    },
  },
};

export interface InputSnapshot {
  moveX: number; // -1..1 (A/D or Left/Right)
  moveZ: number; // -1..1 (W/S or Up/Down)
  jumpPressed: boolean;
  actionPressed: boolean;
  keysDown: Set<string>;
}

export interface BehaviorEntityState {
  id: string;
  name: string;
  tag: 'player' | 'collectible' | 'enemy' | 'prop';
  position: [number, number, number];
  spawnPosition: [number, number, number];
  velocity: [number, number, number];
  rotationY: number;
  grounded: boolean;
  hp: number;
  maxHp: number;
  active: boolean;
  animTime: number;
  currentFrame: number;
  /** True ONLY while an animation explicitly triggered from Scratch Logic is playing */
  animPlaying?: boolean;
  /** Active clip ID or empty string for default model frames when triggered by Scratch Logic */
  activeAnimClipId?: string | null;
  /** Whether the Scratch-triggered animation should loop until stopped */
  animLoop?: boolean;
  /** Speed multiplier for the active Scratch-triggered animation */
  animSpeed?: number;
  behaviors: BehaviorInstance[];
}

export interface FollowCameraTargetState {
  targetX: number;
  targetY: number;
  targetZ: number;
  distance: number;
  pitch: number;
  yaw: number;
}

export function createBehaviorInstance(
  type: BehaviorType,
  overrides?: Record<string, number>
): BehaviorInstance {
  const def = BEHAVIOR_CATALOG[type];
  return {
    type,
    enabled: true,
    params: {
      ...def.defaultParams,
      ...(overrides || {}),
    },
  };
}

/**
 * Returns true if voxel ID is solid for collision (excludes AIR=0 and translucent WATER=7;
 * includes Invisible Barrier BLOCK.BARRIER=9 so invisible blocks remain 100% solid!).
 */
export function isSolidWorldVoxel(v: number): boolean {
  return v > 0 && v !== 7;
}

/**
 * Samples the highest solid non-water voxel column surface at (wx, wz) in VoxelWorld.
 */
export function sampleTerrainGroundHeight(world: VoxelWorld, wx: number, wz: number, maxSearchY = 30): number {
  const ix = Math.floor(wx);
  const iz = Math.floor(wz);
  for (let y = Math.min(31, Math.floor(maxSearchY)); y >= 0; y--) {
    const v = world.getVoxel(ix, y, iz);
    if (isSolidWorldVoxel(v)) {
      return y + 1;
    }
  }
  return 1;
}

/**
 * Checks if an entity AABB footprint centered at (cx, footY, cz) overlaps any solid voxel wall
 * between footY + 0.08 and footY + bodyHeight.
 */
export function isEntityFootprintBlocked(
  world: VoxelWorld,
  cx: number,
  footY: number,
  cz: number,
  halfRadius = 0.34,
  bodyHeight = 1.65
): boolean {
  const minY = Math.max(0, Math.floor(footY + 0.08));
  const maxY = Math.min(31, Math.floor(footY + bodyHeight));
  const xs = [cx - halfRadius, cx + halfRadius];
  const zs = [cz - halfRadius, cz + halfRadius];

  for (let y = minY; y <= maxY; y++) {
    for (let xi = 0; xi < 2; xi++) {
      const ix = Math.floor(xs[xi]);
      for (let zi = 0; zi < 2; zi++) {
        const iz = Math.floor(zs[zi]);
        if (isSolidWorldVoxel(world.getVoxel(ix, y, iz))) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Samples the highest solid floor surface AT OR BELOW the entity's feet across its footprint.
 * Never looks upward above the feet so crashing into a wall NEVER teleports the entity onto the wall!
 */
export function sampleFloorBelowFeet(
  world: VoxelWorld,
  cx: number,
  footY: number,
  cz: number,
  halfRadius = 0.34,
  fallbackY = 0
): number {
  const maxCheckY = Math.min(31, Math.floor(footY - 0.01));
  if (maxCheckY < 0) return fallbackY;

  const samplePoints: Array<[number, number]> = [
    [cx, cz],
    [cx - halfRadius, cz - halfRadius],
    [cx + halfRadius, cz - halfRadius],
    [cx - halfRadius, cz + halfRadius],
    [cx + halfRadius, cz + halfRadius],
  ];

  let highestSurface = fallbackY;
  let foundSolid = false;

  for (let p = 0; p < samplePoints.length; p++) {
    const ix = Math.floor(samplePoints[p][0]);
    const iz = Math.floor(samplePoints[p][1]);
    for (let y = maxCheckY; y >= 0; y--) {
      if (isSolidWorldVoxel(world.getVoxel(ix, y, iz))) {
        const surf = y + 1;
        if (!foundSolid || surf > highestSurface) {
          highestSurface = surf;
          foundSolid = true;
        }
        break;
      }
    }
  }

  return foundSolid ? highestSurface : fallbackY;
}

/**
 * Resolves horizontal X and Z motion independently against solid voxel walls (including invisible barriers).
 * Stops cleanly against walls and slides smoothly along diagonals — never teleports on top of walls!
 */
export function moveEntityWithWallCollision(
  world: VoxelWorld,
  entity: BehaviorEntityState,
  deltaX: number,
  deltaZ: number,
  halfRadius = 0.34,
  bodyHeight = 1.65
): { hitX: boolean; hitZ: boolean } {
  let hitX = false;
  let hitZ = false;

  const tryX = Math.max(1.4, Math.min(62.6, entity.position[0] + deltaX));
  if (Math.abs(tryX - entity.position[0]) > 1e-6) {
    if (!isEntityFootprintBlocked(world, tryX, entity.position[1], entity.position[2], halfRadius, bodyHeight)) {
      entity.position[0] = tryX;
    } else {
      entity.velocity[0] = 0;
      hitX = true;
    }
  }

  const tryZ = Math.max(1.4, Math.min(62.6, entity.position[2] + deltaZ));
  if (Math.abs(tryZ - entity.position[2]) > 1e-6) {
    if (!isEntityFootprintBlocked(world, entity.position[0], entity.position[1], tryZ, halfRadius, bodyHeight)) {
      entity.position[2] = tryZ;
    } else {
      entity.velocity[2] = 0;
      hitZ = true;
    }
  }

  return { hitX, hitZ };
}

export interface FollowCameraStepOptions {
  preferredEntityId?: string | null;
  scratchFollowEntityId?: string | null;
  snap?: boolean;
}

/**
 * Smoothly steps the Play Mode camera toward the active entity with an enabled `followCamera`
 * behavior using frame-rate-independent exponential damping (`1 - exp(-smooth * dt)`), or falls
 * back to tracking a Scratch-followed entity or the `player` entity's target position.
 */
export function computeFollowCameraStep(
  entities: readonly BehaviorEntityState[],
  cam: FollowCameraTargetState,
  dt: number,
  options?: FollowCameraStepOptions
): { trackedEntityId: string | null; usedFollowBehavior: boolean } {
  const safeDt = Math.max(0.0001, Math.min(0.1, dt));
  const snap = Boolean(options?.snap);

  // 1. Prioritize preferredEntityId if it has an enabled `followCamera` behavior, else first matching entity
  let matchedEnt: BehaviorEntityState | null = null;
  let matchedBehavior: BehaviorInstance | null = null;

  if (options?.preferredEntityId) {
    const pref = entities.find((e) => e.active && e.id === options.preferredEntityId);
    const prefFc = pref?.behaviors.find((b) => b.enabled && b.type === 'followCamera');
    if (pref && prefFc) {
      matchedEnt = pref;
      matchedBehavior = prefFc;
    }
  }

  if (!matchedEnt || !matchedBehavior) {
    for (let i = 0; i < entities.length; i++) {
      const ent = entities[i];
      if (!ent.active) continue;
      const fc = ent.behaviors.find((b) => b.enabled && b.type === 'followCamera');
      if (fc) {
        matchedEnt = ent;
        matchedBehavior = fc;
        break;
      }
    }
  }

  if (matchedEnt && matchedBehavior) {
    const dist = Math.max(4, matchedBehavior.params.distance ?? 16);
    const height = Math.max(0.5, matchedBehavior.params.height ?? 6);
    const smooth = Math.max(1, matchedBehavior.params.smoothness ?? 7);
    const lookOffsetY = matchedBehavior.params.lookOffsetY ?? 1.5;
    const followFacing = (matchedBehavior.params.followFacing ?? 1) >= 0.5;
    const alpha = snap ? 1 : 1 - Math.exp(-smooth * safeDt);

    cam.targetX += (matchedEnt.position[0] - cam.targetX) * alpha;
    cam.targetY += (matchedEnt.position[1] + lookOffsetY - cam.targetY) * alpha;
    cam.targetZ += (matchedEnt.position[2] - cam.targetZ) * alpha;

    const desiredDist = Math.hypot(dist, height);
    const desiredPitch = Math.max(0.14, Math.min(1.42, Math.atan2(height, dist)));
    cam.distance += (desiredDist - cam.distance) * alpha;
    cam.pitch += (desiredPitch - cam.pitch) * alpha;

    if (followFacing) {
      const desiredYaw = matchedEnt.rotationY + Math.PI;
      let diff = (desiredYaw - cam.yaw) % (Math.PI * 2);
      if (diff > Math.PI) diff -= Math.PI * 2;
      if (diff < -Math.PI) diff += Math.PI * 2;
      cam.yaw += diff * alpha;
    }

    return { trackedEntityId: matchedEnt.id, usedFollowBehavior: true };
  }

  // 2. If a Scratch camera block (`cam_follow_object` / `veh_enter`) set followEntityId, track that entity
  if (options?.scratchFollowEntityId) {
    const scratchEnt = entities.find((e) => e.active && e.id === options.scratchFollowEntityId);
    if (scratchEnt) {
      const alpha = snap ? 1 : 1 - Math.exp(-8 * safeDt);
      cam.targetX += (scratchEnt.position[0] - cam.targetX) * alpha;
      cam.targetY += (scratchEnt.position[1] + 1.5 - cam.targetY) * alpha;
      cam.targetZ += (scratchEnt.position[2] - cam.targetZ) * alpha;
      return { trackedEntityId: scratchEnt.id, usedFollowBehavior: true };
    }
  }

  // 3. Fallback: gently follow the player-tagged entity if no Follow Camera behavior is attached
  const hero = entities.find((e) => e.active && e.tag === 'player');
  if (hero) {
    const alpha = snap ? 1 : 1 - Math.exp(-7 * safeDt);
    cam.targetX += (hero.position[0] - cam.targetX) * alpha;
    cam.targetY += (hero.position[1] + 1.5 - cam.targetY) * alpha;
    cam.targetZ += (hero.position[2] - cam.targetZ) * alpha;
    return { trackedEntityId: hero.id, usedFollowBehavior: false };
  }

  return { trackedEntityId: null, usedFollowBehavior: false };
}

export interface CarRelativeMotionResult {
  rotationY: number;
  vx: number;
  vz: number;
  forwardSpeed: number;
}

/**
 * Computes car/object-relative steering and forward/reverse motion from WASD input:
 * - W / Up (`moveZ < 0`) drives forward along `(sin(rotationY), cos(rotationY))`.
 * - S / Down (`moveZ > 0`) reverses backward along `(-sin(rotationY), -cos(rotationY))` without flipping heading.
 * - A / Left (`moveX < 0`) steers left (`+rotationY`); D / Right (`moveX > 0`) steers right (`-rotationY`).
 *   Steering direction inverts while actively reversing so backing up feels natural like a real vehicle.
 */
export function computeCarRelativeMotion(
  currentRotationY: number,
  input: Pick<InputSnapshot, 'moveX' | 'moveZ'>,
  moveSpeed: number,
  turnRate: number,
  dt: number,
  reverseSpeedFactor = 0.8
): CarRelativeMotionResult {
  const throttle = Math.max(-1, Math.min(1, -input.moveZ)); // W (+1) / S (-1)
  const steer = Math.max(-1, Math.min(1, input.moveX));     // D (+1) / A (-1)

  let nextRotationY = currentRotationY;
  if (Math.abs(steer) > 1e-4) {
    const steerSign = throttle < -0.05 ? -1 : 1;
    nextRotationY -= steer * steerSign * turnRate * dt;
  }

  if (nextRotationY > Math.PI || nextRotationY < -Math.PI) {
    nextRotationY = Math.atan2(Math.sin(nextRotationY), Math.cos(nextRotationY));
  }

  const forwardX = Math.sin(nextRotationY);
  const forwardZ = Math.cos(nextRotationY);
  const effectiveSpeed = throttle < 0 ? moveSpeed * reverseSpeedFactor : moveSpeed;
  const forwardSpeed = throttle * effectiveSpeed;

  return {
    rotationY: nextRotationY,
    vx: forwardX * forwardSpeed,
    vz: forwardZ * forwardSpeed,
    forwardSpeed,
  };
}

/**
 * Steps all enabled GDevelop-style behaviors attached to an entity for delta time `dt`.
 */
export function stepEntityBehaviors(
  entity: BehaviorEntityState,
  dt: number,
  timeSec: number,
  input: InputSnapshot,
  world: VoxelWorld
): void {
  if (!entity.active) return;

  const hasEnabledPlatformer = entity.behaviors.some((b) => b.enabled && b.type === 'platformer');

  for (let i = 0; i < entity.behaviors.length; i++) {
    const b = entity.behaviors[i];
    if (!b.enabled) continue;

    switch (b.type) {
      case 'platformer': {
        const speed = b.params.moveSpeed ?? 9.0;
        const turnRate = b.params.turnRate ?? 2.6;
        const jumpImpulse = b.params.jumpImpulse ?? 12.5;
        const gravity = b.params.gravity ?? 28.0;

        const motion = computeCarRelativeMotion(entity.rotationY, input, speed, turnRate, dt);
        entity.rotationY = motion.rotationY;
        entity.velocity[0] = motion.vx;
        entity.velocity[2] = motion.vz;

        // Horizontal movement with solid wall collision (sub-stepped for fast motion so walls never tunnel)
        const stepDist = Math.hypot(entity.velocity[0] * dt, entity.velocity[2] * dt);
        const subSteps = Math.max(1, Math.min(6, Math.ceil(stepDist / 0.25)));
        const subDt = dt / subSteps;
        for (let s = 0; s < subSteps; s++) {
          moveEntityWithWallCollision(
            world,
            entity,
            entity.velocity[0] * subDt,
            entity.velocity[2] * subDt
          );
        }

        // Apply vertical gravity + jump
        if (entity.grounded && input.jumpPressed) {
          entity.velocity[1] = jumpImpulse;
          entity.grounded = false;
        }

        const prevY = entity.position[1];
        entity.velocity[1] -= gravity * dt;
        const nextY = prevY + entity.velocity[1] * dt;

        // Ceiling bump check when jumping upward into an overhang or invisible ceiling
        if (entity.velocity[1] > 0) {
          if (isEntityFootprintBlocked(world, entity.position[0], nextY, entity.position[2])) {
            entity.velocity[1] = 0;
          } else {
            entity.position[1] = nextY;
          }
          entity.grounded = false;
        } else {
          // Falling or walking: land strictly on floor AT OR BELOW previous foot height (never teleport up!)
          const floorY = sampleFloorBelowFeet(
            world,
            entity.position[0],
            prevY + 0.05,
            entity.position[2],
            0.34,
            0
          );
          if (nextY <= floorY) {
            entity.position[1] = floorY;
            entity.velocity[1] = 0;
            entity.grounded = true;
          } else {
            entity.position[1] = nextY;
            entity.grounded = false;
          }
        }
        break;
      }

      case 'topDown': {
        // Avoid double-moving or overriding platformer jump physics if both are enabled on the same entity
        if (hasEnabledPlatformer) break;

        const speed = b.params.moveSpeed ?? 10.5;
        const rawTurn = b.params.turnRate ?? b.params.turnSmoothing ?? 2.8;
        // Clamp legacy saved turnSmoothing values (previously 12.0) to a smooth car-relative turn rate
        const turnRate = rawTurn > 8 ? 2.8 : Math.max(0.5, rawTurn);

        const motion = computeCarRelativeMotion(entity.rotationY, input, speed, turnRate, dt);
        entity.rotationY = motion.rotationY;
        entity.velocity[0] = motion.vx;
        entity.velocity[2] = motion.vz;

        const stepDist = Math.hypot(motion.vx * dt, motion.vz * dt);
        const subSteps = Math.max(1, Math.min(6, Math.ceil(stepDist / 0.25)));
        const subDt = dt / subSteps;
        for (let s = 0; s < subSteps; s++) {
          moveEntityWithWallCollision(world, entity, motion.vx * subDt, motion.vz * subDt);
        }

        // Only settle onto floor at or below current feet (never teleport up onto walls!)
        const floorY = sampleFloorBelowFeet(
          world,
          entity.position[0],
          entity.position[1] + 0.05,
          entity.position[2],
          0.34,
          0
        );
        entity.position[1] = floorY;
        entity.grounded = true;
        break;
      }

      case 'patrol': {
        const radius = b.params.patrolRadius ?? 5.5;
        const omega = b.params.patrolSpeed ?? 1.4;
        const angle = timeSec * omega;
        const targetX = entity.spawnPosition[0] + Math.cos(angle) * radius;
        const targetZ = entity.spawnPosition[2] + Math.sin(angle) * radius;
        const vx = targetX - entity.position[0];
        const vz = targetZ - entity.position[2];
        if (Math.hypot(vx, vz) > 1e-4) {
          entity.rotationY = Math.atan2(vx, vz);
        }
        entity.position[0] = targetX;
        entity.position[2] = targetZ;
        const groundY = sampleTerrainGroundHeight(world, targetX, targetZ, entity.spawnPosition[1] + 4);
        entity.position[1] = Math.max(groundY + 0.6, entity.spawnPosition[1]);
        break;
      }

      case 'hover': {
        const amp = b.params.bobAmplitude ?? 0.45;
        const freq = b.params.bobFrequency ?? 2.6;
        const spin = b.params.spinSpeed ?? 1.8;
        entity.rotationY += spin * dt;
        const baseFloor = sampleTerrainGroundHeight(
          world,
          entity.position[0],
          entity.position[2],
          entity.spawnPosition[1] + 2
        );
        const baseHeight = Math.max(baseFloor + 0.5, entity.spawnPosition[1]);
        entity.position[1] = baseHeight + Math.sin(timeSec * freq * Math.PI * 2) * amp;
        break;
      }

      case 'health': {
        const maxHp = b.params.maxHp ?? 100;
        const regen = b.params.regenPerSec ?? 0;
        entity.maxHp = maxHp;
        if (regen > 0 && entity.hp > 0 && entity.hp < maxHp) {
          entity.hp = Math.min(maxHp, entity.hp + regen * dt);
        }
        break;
      }

      case 'followCamera':
      case 'animationPlayer':
      case 'debrisOnDestroy':
        // Evaluated by the camera system, animation runtime, or collision/Scratch handlers
        break;
    }
  }
}
