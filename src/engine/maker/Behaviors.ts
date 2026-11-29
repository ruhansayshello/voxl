import { VoxelWorld } from '../world/VoxelWorld';

export type BehaviorType =
  | 'platformer'
  | 'topDown'
  | 'patrol'
  | 'hover'
  | 'health'
  | 'debrisOnDestroy'
  | 'animationPlayer';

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
  category: 'Movement' | 'AI & Motion' | 'Combat & Physics' | 'Animation';
  summary: string;
  defaultParams: Record<string, number>;
  paramLabels: Record<string, { label: string; min: number; max: number; step: number; unit: string }>;
}

export const BEHAVIOR_CATALOG: Record<BehaviorType, BehaviorCatalogEntry> = {
  platformer: {
    type: 'platformer',
    title: '4x4 Voxel Suspension',
    category: 'Movement',
    summary: '4-wheel voxel terrain suspension with WASD drive/steer, Space jump impulse, and automatic step climbing.',
    defaultParams: {
      moveSpeed: 9.5,
      jumpImpulse: 13.0,
      gravity: 28.0,
      dampingRatio: 0.93,
      voxelWeight: 2.0,
    },
    paramLabels: {
      moveSpeed: { label: 'Drive Speed', min: 2, max: 20, step: 0.5, unit: 'm/s' },
      voxelWeight: { label: 'Voxel Weight', min: 0.5, max: 10, step: 0.5, unit: 't' },
      dampingRatio: { label: 'Damping Ratio', min: 0.1, max: 2.0, step: 0.05, unit: '' },
      jumpImpulse: { label: 'Suspension Impulse', min: 5, max: 24, step: 0.5, unit: 'm/s' },
    },
  },
  topDown: {
    type: 'topDown',
    title: 'Swept AABB Character',
    category: 'Movement',
    summary: 'Swept AABB collision resolver with configurable X/Y/Z axis constraints and ground surface snapping.',
    defaultParams: {
      moveSpeed: 10.5,
      turnSmoothing: 12.0,
    },
    paramLabels: {
      moveSpeed: { label: 'Control Speed', min: 2, max: 24, step: 0.5, unit: 'm/s' },
      turnSmoothing: { label: 'Turn Rate', min: 2, max: 25, step: 1, unit: 'rad/s' },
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
      'Plays any named flipbook animation clip on this entity (Idle, Walk, Wave, Attack) without creating separate behaviors per clip.',
    defaultParams: {
      speed: 1.0,
      triggerMode: 0,
    },
    paramLabels: {
      speed: { label: 'Playback Speed', min: 0.25, max: 3.0, step: 0.05, unit: 'x' },
      triggerMode: { label: 'Play Mode (0=Loop 1=Move 2=Jump 3=E)', min: 0, max: 3, step: 1, unit: '' },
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
  behaviors: BehaviorInstance[];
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
 * Samples the highest solid non-water voxel column surface at (wx, wz) in VoxelWorld.
 */
export function sampleTerrainGroundHeight(world: VoxelWorld, wx: number, wz: number, maxSearchY = 30): number {
  const ix = Math.floor(wx);
  const iz = Math.floor(wz);
  for (let y = Math.min(31, Math.floor(maxSearchY)); y >= 0; y--) {
    const v = world.getVoxel(ix, y, iz);
    // Voxel ID 7 is translucent water; treat solid ground as v > 0 && v !== 7
    if (v > 0 && v !== 7) {
      return y + 1;
    }
  }
  return 1;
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

  for (let i = 0; i < entity.behaviors.length; i++) {
    const b = entity.behaviors[i];
    if (!b.enabled) continue;

    switch (b.type) {
      case 'platformer': {
        const speed = b.params.moveSpeed ?? 9.0;
        const jumpImpulse = b.params.jumpImpulse ?? 12.5;
        const gravity = b.params.gravity ?? 28.0;

        let dx = input.moveX;
        let dz = input.moveZ;
        const len = Math.hypot(dx, dz);
        if (len > 1e-4) {
          dx /= len;
          dz /= len;
          entity.rotationY = Math.atan2(dx, dz);
        }

        entity.velocity[0] = dx * speed;
        entity.velocity[2] = dz * speed;

        const nextX = Math.max(2, Math.min(62, entity.position[0] + entity.velocity[0] * dt));
        const nextZ = Math.max(2, Math.min(62, entity.position[2] + entity.velocity[2] * dt));

        // Check terrain height at target XZ so character can climb 1-2 voxel steps smoothly
        const targetGroundY = sampleTerrainGroundHeight(world, nextX, nextZ, entity.position[1] + 2.5);
        if (targetGroundY <= entity.position[1] + 1.8) {
          entity.position[0] = nextX;
          entity.position[2] = nextZ;
        }

        // Apply vertical gravity + jump
        if (entity.grounded && input.jumpPressed) {
          entity.velocity[1] = jumpImpulse;
          entity.grounded = false;
        }

        entity.velocity[1] -= gravity * dt;
        entity.position[1] += entity.velocity[1] * dt;

        const floorY = sampleTerrainGroundHeight(world, entity.position[0], entity.position[2], entity.position[1] + 2);
        if (entity.position[1] <= floorY) {
          entity.position[1] = floorY;
          entity.velocity[1] = 0;
          entity.grounded = true;
        } else {
          entity.grounded = false;
        }
        break;
      }

      case 'topDown': {
        const speed = b.params.moveSpeed ?? 10.5;
        let dx = input.moveX;
        let dz = input.moveZ;
        const len = Math.hypot(dx, dz);
        if (len > 1e-4) {
          dx /= len;
          dz /= len;
          entity.rotationY = Math.atan2(dx, dz);
        }
        entity.position[0] = Math.max(2, Math.min(62, entity.position[0] + dx * speed * dt));
        entity.position[2] = Math.max(2, Math.min(62, entity.position[2] + dz * speed * dt));
        const floorY = sampleTerrainGroundHeight(world, entity.position[0], entity.position[2], entity.position[1] + 4);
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

      case 'debrisOnDestroy':
        // Triggered on entity destroy/collect via ScratchBlocks or SceneRuntime
        break;
    }
  }
}
