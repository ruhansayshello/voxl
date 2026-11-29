/**
 * BehaviorAttachmentSystem.ts — GDevelop-Style Behavior Registry & Live Physics Sandbox
 *
 * Allows creators to attach native SoA behaviors (`Voxel Character Controller`,
 * `4x4 Wheel Suspension`, `Buoyancy / Float`, `Destructible / Flood-Fill Split`, `Thruster`)
 * to root entities or child voxel parts, and test them live with "Drop & Test Physics" +
 * "Throw Test Grenade" (real voxel crater carving + flood-fill floating chunk shatter)
 * with 100% lossless restore back to Edit Mode.
 */

import {
  EntityBehaviorConfig,
  EntityBehaviorTypeId,
  getEntityMaterial,
  getPartVoxel,
  setPartVoxel,
  VoxelEntityAsset,
  VoxelPart,
} from './VoxelEntityModel';

export interface BehaviorParamOption {
  value: string;
  label: string;
}

export interface BehaviorParamDef {
  key: string;
  label: string;
  kind: 'number' | 'boolean' | 'clip' | 'select';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: readonly BehaviorParamOption[];
  defaultValue: number | boolean | string;
}

export interface BehaviorCatalogEntry {
  type: EntityBehaviorTypeId;
  title: string;
  badge: string;
  accentHex: string;
  description: string;
  preferredJointFilter?: 'WheelAxle' | 'Hinge' | 'any';
  params: readonly BehaviorParamDef[];
}

export const ENTITY_BEHAVIOR_CATALOG: Record<EntityBehaviorTypeId, BehaviorCatalogEntry> = {
  character_controller: {
    type: 'character_controller',
    title: 'Voxel Character Controller',
    badge: 'SWEPT AABB',
    accentHex: '#3b82f6',
    description:
      'Swept AABB locomotion with auto step-up, coyote-time jumping, and automatic leg/arm walk cycle coupling.',
    preferredJointFilter: 'any',
    params: [
      { key: 'moveSpeed', label: 'Walk / Run Speed', kind: 'number', min: 2, max: 20, step: 0.5, unit: 'm/s', defaultValue: 7.5 },
      { key: 'jumpImpulse', label: 'Jump Impulse', kind: 'number', min: 3, max: 22, step: 0.5, unit: 'm/s', defaultValue: 10.5 },
      { key: 'stepHeight', label: 'Voxel Step-Up Height', kind: 'number', min: 0.1, max: 1.5, step: 0.1, unit: 'm', defaultValue: 0.4 },
      { key: 'mass', label: 'Body Mass', kind: 'number', min: 15, max: 300, step: 5, unit: 'kg', defaultValue: 75 },
    ],
  },
  wheel_suspension_4x4: {
    type: 'wheel_suspension_4x4',
    title: '4x4 Wheel Suspension',
    badge: 'RAYCAST RIG',
    accentHex: '#f59e0b',
    description:
      '4-point raycast spring-damper suspension driving linked WheelAxle child parts with steering & pitch/roll bounce.',
    preferredJointFilter: 'WheelAxle',
    params: [
      { key: 'maxSpeed', label: 'Top Speed', kind: 'number', min: 5, max: 45, step: 1, unit: 'm/s', defaultValue: 18 },
      { key: 'springStiffness', label: 'Spring Stiffness', kind: 'number', min: 10, max: 120, step: 2, unit: 'kN/m', defaultValue: 42 },
      { key: 'damping', label: 'Shock Damping', kind: 'number', min: 0.1, max: 1.0, step: 0.05, unit: '', defaultValue: 0.72 },
      { key: 'wheelGrip', label: 'Tire Grip', kind: 'number', min: 0.2, max: 1.0, step: 0.04, unit: '', defaultValue: 0.88 },
      { key: 'rideHeight', label: 'Suspension Travel', kind: 'number', min: 0.2, max: 1.5, step: 0.05, unit: 'm', defaultValue: 0.65 },
    ],
  },
  buoyancy_float: {
    type: 'buoyancy_float',
    title: 'Buoyancy / Float',
    badge: 'HYDRO',
    accentHex: '#06b6d4',
    description:
      'Archimedes voxel displacement buoyancy so boats, amphibious trucks, and crates float naturally on water.',
    preferredJointFilter: 'any',
    params: [
      { key: 'waterlineY', label: 'Test Waterline Y', kind: 'number', min: 0.0, max: 2.5, step: 0.1, unit: 'm', defaultValue: 0.5 },
      { key: 'buoyancyForce', label: 'Buoyancy Lift', kind: 'number', min: 4, max: 40, step: 1, unit: 'N/kg', defaultValue: 16 },
      { key: 'waterDrag', label: 'Hydro Drag', kind: 'number', min: 0.1, max: 0.95, step: 0.05, unit: '', defaultValue: 0.45 },
    ],
  },
  destructible_split: {
    type: 'destructible_split',
    title: 'Destructible / Flood-Fill Split',
    badge: 'VOXEL SHATTER',
    accentHex: '#ef4444',
    description:
      'Enables per-voxel crater carving on impact and 6-connected flood-fill detachment of unsupported voxel clusters.',
    preferredJointFilter: 'any',
    params: [
      { key: 'health', label: 'Structural Integrity', kind: 'number', min: 10, max: 500, step: 10, unit: 'HP', defaultValue: 120 },
      { key: 'blastResistance', label: 'Blast Armor', kind: 'number', min: 0, max: 0.9, step: 0.05, unit: '', defaultValue: 0.35 },
      { key: 'floodFillSplit', label: 'Flood-Fill Detach Islands', kind: 'boolean', defaultValue: true },
      { key: 'debrisMass', label: 'Debris Scale', kind: 'number', min: 0.4, max: 2.5, step: 0.1, unit: 'x', defaultValue: 1.2 },
    ],
  },
  thruster: {
    type: 'thruster',
    title: 'Thruster / Jet Boost',
    badge: 'PROPULSION',
    accentHex: '#fb923c',
    description:
      'Applies directional rocket thrust on Spacebar / Boost with glowing plasma exhaust particles.',
    preferredJointFilter: 'any',
    params: [
      { key: 'thrustForce', label: 'Thrust Power', kind: 'number', min: 5, max: 60, step: 1, unit: 'm/s²', defaultValue: 22 },
      { key: 'verticalLift', label: 'Vertical VTOL Mix', kind: 'number', min: 0, max: 1, step: 0.05, unit: '', defaultValue: 0.55 },
      { key: 'fuelCapacity', label: 'Fuel Burn Time', kind: 'number', min: 1, max: 20, step: 0.5, unit: 's', defaultValue: 6 },
    ],
  },
  animation_player: {
    type: 'animation_player',
    title: 'Animation Player',
    badge: 'FLIPBOOK',
    accentHex: '#a855f7',
    description:
      'Plays any animation clip created on this model (Idle, Walk, Attack, etc.) with configurable trigger and speed.',
    preferredJointFilter: 'any',
    params: [
      { key: 'clipId', label: 'Animation Clip', kind: 'clip', defaultValue: '' },
      {
        key: 'trigger',
        label: 'Play When',
        kind: 'select',
        options: [
          { value: 'always', label: 'Always Loop' },
          { value: 'moving', label: 'While Moving' },
          { value: 'jump', label: 'While Jumping' },
          { value: 'key_e', label: 'On Action Key (E)' },
        ],
        defaultValue: 'always',
      },
      { key: 'speed', label: 'Playback Speed', kind: 'number', min: 0.25, max: 3.0, step: 0.05, unit: 'x', defaultValue: 1.0 },
      { key: 'loop', label: 'Loop Smoothly', kind: 'boolean', defaultValue: true },
    ],
  },
  follow_camera: {
    type: 'follow_camera',
    title: 'Follow Camera',
    badge: 'CAMERA',
    accentHex: '#38bdf8',
    description:
      'Makes the Play Mode 3D camera smoothly follow this object with customizable distance, height, and smoothing.',
    preferredJointFilter: 'any',
    params: [
      { key: 'distance', label: 'Camera Distance', kind: 'number', min: 4, max: 45, step: 1, unit: 'm', defaultValue: 16 },
      { key: 'height', label: 'Camera Height', kind: 'number', min: 1, max: 24, step: 0.5, unit: 'm', defaultValue: 6 },
      { key: 'smoothness', label: 'Smoothness', kind: 'number', min: 1, max: 20, step: 0.5, unit: '', defaultValue: 7 },
      { key: 'followFacing', label: 'Stay Behind Object', kind: 'boolean', defaultValue: false },
    ],
  },
};

export const ENTITY_BEHAVIOR_LIST: readonly BehaviorCatalogEntry[] = Object.values(
  ENTITY_BEHAVIOR_CATALOG
);

export function createEntityBehaviorConfig(
  type: EntityBehaviorTypeId,
  entity: VoxelEntityAsset,
  targetPartId?: string
): EntityBehaviorConfig {
  const def = ENTITY_BEHAVIOR_CATALOG[type];
  const params: Record<string, number | boolean | string> = {};
  for (let i = 0; i < def.params.length; i++) {
    const p = def.params[i];
    if (p.kind === 'clip') {
      params[p.key] = entity.animations[0]?.id || '';
    } else {
      params[p.key] = p.defaultValue;
    }
  }

  const rootPart = entity.parts.find((p) => p.parentId === null) || entity.parts[0];
  const linkedPartIds =
    type === 'wheel_suspension_4x4'
      ? entity.parts.filter((p) => p.jointType === 'WheelAxle').map((p) => p.id)
      : [];

  return {
    id: `beh_${type}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    type,
    enabled: true,
    targetPartId: targetPartId || (rootPart ? rootPart.id : 'root'),
    linkedPartIds,
    params,
  };
}

// ============================================================================
// LIVE PHYSICS SANDBOX ("DROP & TEST PHYSICS" + "THROW TEST GRENADE")
// ============================================================================

export interface SandboxDebrisCube {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  colorHex: number;
  size: number;
  life: number;
}

export interface SandboxInputState {
  forward: number; // -1..+1
  turn: number; // -1..+1
  jumpOrBoost: boolean;
}

export interface GrenadeBlastReport {
  carvedVoxels: number;
  detachedIslandVoxels: number;
  spawnedDebris: number;
}

/**
 * Self-contained live physics test sandbox running directly inside the Entity Maker viewport.
 * Snapshots all part `Uint8Array` grids before testing and restores them cleanly on exit!
 */
export class EntitySandboxRuntime {
  public active = false;
  public pos: [number, number, number] = [0, 2.2, 0];
  public vel: [number, number, number] = [0, 0, 0];
  public yaw = 0;
  public pitch = 0;
  public roll = 0;
  public wheelSpin = 0;
  public steerAngle = 0;
  public grounded = false;
  public walkPhase = 0;
  public activeAnimClipId: string | null = null;
  public activeAnimFrame = 0;
  public health = 100;
  public maxHealth = 100;
  public grenadeCount = 0;

  public readonly debris: SandboxDebrisCube[] = [];
  private readonly savedPartVoxels = new Map<string, Uint8Array>();

  // Scratch buffers for zero-GC 6-connected flood-fill split during grenade blasts
  private readonly bfsQueue = new Int32Array(32768);
  private readonly visited = new Uint8Array(32768);

  /**
   * Enters "Drop & Test Physics" mode: snapshots all `VoxelPart.voxels` arrays and drops entity
   * from height Y = 1.8m onto the sandbox floor so suspension/gravity settles visibly!
   */
  public start(entity: VoxelEntityAsset): void {
    this.savedPartVoxels.clear();
    for (let i = 0; i < entity.parts.length; i++) {
      const p = entity.parts[i];
      const copy = new Uint8Array(p.voxels.length);
      copy.set(p.voxels);
      this.savedPartVoxels.set(p.id, copy);
    }

    const destruct = entity.behaviors.find((b) => b.enabled && b.type === 'destructible_split');
    this.maxHealth = destruct ? Number(destruct.params.health || 120) : 120;
    this.health = this.maxHealth;
    this.grenadeCount = 0;

    this.pos = [0, 0.95, 0];
    this.vel = [0, 0, 0];
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.wheelSpin = 0;
    this.steerAngle = 0;
    this.walkPhase = 0;
    this.activeAnimClipId = null;
    this.activeAnimFrame = 0;
    this.grounded = false;
    this.debris.length = 0;
    this.active = true;
  }

  /**
   * Exits sandbox test and restores every single voxel byte cleanly back to Edit Mode.
   */
  public stopAndRestore(entity: VoxelEntityAsset): void {
    for (let i = 0; i < entity.parts.length; i++) {
      const p = entity.parts[i];
      const saved = this.savedPartVoxels.get(p.id);
      if (saved && saved.length === p.voxels.length) {
        p.voxels.set(saved);
        p.dirty = true;
      }
    }
    this.savedPartVoxels.clear();
    this.debris.length = 0;
    this.pos = [0, 0, 0];
    this.vel = [0, 0, 0];
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.activeAnimClipId = null;
    this.activeAnimFrame = 0;
    this.active = false;
  }

  /**
   * Steps real-time sandbox physics (gravity, 4x4 spring-damper suspension, character controller,
   * buoyancy waterline lift, thruster boost, and shattered voxel debris cubes).
   */
  public step(entity: VoxelEntityAsset, dt: number, input: SandboxInputState): void {
    if (!this.active) return;
    const h = Math.min(dt, 0.05);

    const susp = entity.behaviors.find((b) => b.enabled && b.type === 'wheel_suspension_4x4');
    const charCtrl = entity.behaviors.find((b) => b.enabled && b.type === 'character_controller');
    const buoy = entity.behaviors.find((b) => b.enabled && b.type === 'buoyancy_float');
    const thrust = entity.behaviors.find((b) => b.enabled && b.type === 'thruster');

    // 1. Gravity
    this.vel[1] -= 18.5 * h;

    // 2. Buoyancy / Float lift when below waterline
    if (buoy) {
      const waterline = Number(buoy.params.waterlineY ?? 0.5);
      const lift = Number(buoy.params.buoyancyForce ?? 16);
      const drag = Number(buoy.params.waterDrag ?? 0.45);
      if (this.pos[1] < waterline) {
        const depth = waterline - this.pos[1];
        this.vel[1] += lift * (0.6 + depth * 1.4) * h;
        this.vel[1] *= Math.max(0, 1 - drag * h * 3);
        const targetRoll = Math.sin(performance.now() * 0.003) * 0.08;
        this.roll += (targetRoll - this.roll) * Math.min(1, h * 4);
      }
    }

    // 3. Thruster Boost (Spacebar)
    if (thrust && input.jumpOrBoost) {
      const power = Number(thrust.params.thrustForce ?? 22);
      const vMix = Number(thrust.params.verticalLift ?? 0.55);
      const fx = Math.sin(this.yaw);
      const fz = Math.cos(this.yaw);
      this.vel[0] += fx * power * (1 - vMix) * h;
      this.vel[2] += fz * power * (1 - vMix) * h;
      this.vel[1] += power * vMix * h;
      // Spawn glowing exhaust voxel sparks
      if (this.debris.length < 180) {
        this.debris.push({
          x: this.pos[0] - fx * 1.1 + (Math.random() - 0.5) * 0.3,
          y: this.pos[1] + 0.45,
          z: this.pos[2] - fz * 1.1 + (Math.random() - 0.5) * 0.3,
          vx: -fx * 5 + (Math.random() - 0.5) * 2,
          vy: -1.5 + Math.random() * 1.2,
          vz: -fz * 5 + (Math.random() - 0.5) * 2,
          rx: 0,
          ry: 0,
          colorHex: 0xfb923c,
          size: 0.14,
          life: 0.35,
        });
      }
    }

    // 4. Driving (4x4 Suspension) or Walking (Character Controller)
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const currentForwardSpeed = this.vel[0] * fx + this.vel[2] * fz;

    if (susp) {
      const maxSpeed = Number(susp.params.maxSpeed ?? 18);
      const grip = Number(susp.params.wheelGrip ?? 0.88);
      const stiffness = Number(susp.params.springStiffness ?? 42);
      const damping = Number(susp.params.damping ?? 0.72);
      const rideHeight = Number(susp.params.rideHeight ?? 0.65);

      this.steerAngle += (input.turn * 0.48 - this.steerAngle) * Math.min(1, h * 10);
      if (Math.abs(input.turn) > 0.01) {
        const turnRate = 1.9 * (Math.abs(currentForwardSpeed) > 0.25 ? Math.sign(currentForwardSpeed) : 1);
        this.yaw -= input.turn * turnRate * h;
      }

      if (Math.abs(input.forward) > 0.01) {
        this.vel[0] += fx * input.forward * maxSpeed * 1.35 * h;
        this.vel[2] += fz * input.forward * maxSpeed * 1.35 * h;
      }

      // Lateral & rolling friction
      const dragFactor = Math.max(0, 1 - (1.8 + grip * 2.2) * h);
      this.vel[0] *= dragFactor;
      this.vel[2] *= dragFactor;

      // Spring-damper floor contact
      if (this.pos[1] <= rideHeight * 0.35) {
        const compression = rideHeight * 0.35 - this.pos[1];
        const springAcc = compression * stiffness - this.vel[1] * (damping * 10);
        this.vel[1] += springAcc * h;
        if (this.pos[1] < 0) {
          this.pos[1] = 0;
          if (this.vel[1] < 0) this.vel[1] *= -0.25;
        }
        this.grounded = true;
      } else {
        this.grounded = false;
      }

      if (input.jumpOrBoost && !thrust && this.grounded) {
        this.vel[1] = 8.5;
        this.grounded = false;
      }

      this.wheelSpin += currentForwardSpeed * h * 2.8;
      // Dynamic suspension pitch & roll squat
      const targetPitch = -input.forward * 0.08 + (this.grounded ? 0 : -0.09);
      const targetRoll = input.turn * 0.09 * Math.min(1, Math.abs(currentForwardSpeed) / 5);
      this.pitch += (targetPitch - this.pitch) * Math.min(1, h * 8);
      this.roll += (targetRoll - this.roll) * Math.min(1, h * 8);
    } else if (charCtrl) {
      const moveSpeed = Number(charCtrl.params.moveSpeed ?? 7.5);
      const jumpImp = Number(charCtrl.params.jumpImpulse ?? 10.5);

      this.yaw -= input.turn * 2.6 * h;
      this.vel[0] = fx * input.forward * moveSpeed;
      this.vel[2] = fz * input.forward * moveSpeed;

      if (this.pos[1] <= 0) {
        this.pos[1] = 0;
        if (this.vel[1] < 0) this.vel[1] = 0;
        this.grounded = true;
      } else {
        this.grounded = false;
      }

      if (input.jumpOrBoost && !thrust && this.grounded) {
        this.vel[1] = jumpImp;
        this.grounded = false;
      }

      if (Math.abs(input.forward) > 0.05) {
        this.walkPhase += h * moveSpeed * 1.4;
      }
    } else {
      // Basic rigid gravity drop
      this.vel[0] *= 1 - 2.5 * h;
      this.vel[2] *= 1 - 2.5 * h;
      if (this.pos[1] <= 0) {
        this.pos[1] = 0;
        if (this.vel[1] < 0) this.vel[1] *= -0.3;
        this.grounded = true;
      }
    }

    // Integrate entity position inside the 14m x 14m test arena bounds
    this.pos[0] = Math.max(-5.5, Math.min(5.5, this.pos[0] + this.vel[0] * h));
    this.pos[1] = Math.max(0, Math.min(8.0, this.pos[1] + this.vel[1] * h));
    this.pos[2] = Math.max(-5.5, Math.min(5.5, this.pos[2] + this.vel[2] * h));

    // Step unified Animation Player behavior(s) — highest-priority active trigger wins
    const animPlayers = entity.behaviors.filter(
      (b) => b.enabled && b.type === 'animation_player'
    );
    if (animPlayers.length > 0 && entity.animations.length > 0) {
      const isMoving = Math.abs(input.forward) > 0.05 || Math.abs(input.turn) > 0.05;
      const isJumping = !this.grounded || input.jumpOrBoost;
      let chosen = animPlayers.find((b) => String(b.params.trigger || 'always') === 'jump' && isJumping);
      if (!chosen) {
        chosen = animPlayers.find((b) => String(b.params.trigger || 'always') === 'moving' && isMoving);
      }
      if (!chosen) {
        chosen = animPlayers.find((b) => String(b.params.trigger || 'always') === 'always');
      }
      if (chosen) {
        const clipId = String(chosen.params.clipId || entity.animations[0].id);
        const clip = entity.animations.find((c) => c.id === clipId) || entity.animations[0];
        if (this.activeAnimClipId !== clip.id) {
          this.activeAnimClipId = clip.id;
          this.activeAnimFrame = 0;
        }
        const speed = Math.max(0.1, Number(chosen.params.speed ?? 1));
        const shouldLoop = chosen.params.loop !== false;
        this.activeAnimFrame += h * (clip.fps || 18) * speed;
        const total = Math.max(1, clip.totalFrames);
        if (shouldLoop) {
          this.activeAnimFrame = ((this.activeAnimFrame % total) + total) % total;
        } else {
          this.activeAnimFrame = Math.min(total, this.activeAnimFrame);
        }
      } else {
        this.activeAnimClipId = null;
      }
    } else {
      this.activeAnimClipId = null;
    }

    // Step shattered voxel debris cubes with floor bounce
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= h;
      if (d.life <= 0) {
        this.debris.splice(i, 1);
        continue;
      }
      d.vy -= 18.5 * h;
      d.x += d.vx * h;
      d.y += d.vy * h;
      d.z += d.vz * h;
      d.rx += h * 6.5;
      d.ry += h * 5.2;
      if (d.y < d.size * 0.5) {
        d.y = d.size * 0.5;
        d.vy = Math.abs(d.vy) * 0.42;
        d.vx *= 0.78;
        d.vz *= 0.78;
      }
    }
  }

  /**
   * Throws a Test Grenade at the entity: carves a spherical voxel crater out of the root part
   * (respecting destructible material flags & Blast Armor), runs 6-connected flood-fill splitting
   * to detach floating voxel islands, and launches colorful voxel debris cubes across the floor!
   */
  public throwTestGrenade(entity: VoxelEntityAsset): GrenadeBlastReport {
    if (!this.active) {
      this.start(entity);
    }

    this.grenadeCount++;
    const destruct = entity.behaviors.find((b) => b.enabled && b.type === 'destructible_split');
    const armor = destruct ? Number(destruct.params.blastResistance ?? 0.35) : 0.25;
    const doFloodSplit = destruct ? Boolean(destruct.params.floodFillSplit ?? true) : true;
    const debrisScale = destruct ? Number(destruct.params.debrisMass ?? 1.2) : 1.0;

    // Pick root part (or largest part with voxels)
    const targetPart: VoxelPart =
      entity.parts.find((p) => p.parentId === null) || entity.parts[0];

    // Pick a crisp deterministic-varying blast center along the upper body/hood
    const angle = this.grenadeCount * 2.1;
    const cx = Math.floor(targetPart.sizeX * (0.5 + Math.cos(angle) * 0.22));
    const cy = Math.floor(targetPart.sizeY * 0.62);
    const cz = Math.floor(targetPart.sizeZ * (0.5 + Math.sin(angle) * 0.26));
    const radius = Math.max(2, Math.round(4.4 * (1 - armor * 0.55)));
    const rSq = radius * radius;

    let carvedVoxels = 0;
    let spawnedDebris = 0;

    const minX = Math.max(0, cx - radius);
    const maxX = Math.min(targetPart.sizeX - 1, cx + radius);
    const minY = Math.max(0, cy - radius);
    const maxY = Math.min(targetPart.sizeY - 1, cy + radius);
    const minZ = Math.max(0, cz - radius);
    const maxZ = Math.min(targetPart.sizeZ - 1, cz + radius);

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          const dx = x - cx;
          const dy = y - cy;
          const dz = z - cz;
          if (dx * dx + dy * dy + dz * dz > rSq) continue;

          const matId = getPartVoxel(targetPart, x, y, z);
          if (matId === 0) continue;
          const spec = getEntityMaterial(matId);
          if (!spec.destructible) continue;

          if (setPartVoxel(targetPart, x, y, z, 0)) {
            carvedVoxels++;
            if (spawnedDebris < 55 && this.debris.length < 220) {
              this.spawnPartDebrisVoxel(targetPart, x, y, z, spec.hex, debrisScale, 1.0);
              spawnedDebris++;
            }
          }
        }
      }
    }

    // 6-Connected Flood-Fill Structural Split: detach any voxel islands disconnected from the bottom core
    let detachedIslandVoxels = 0;
    if (doFloodSplit && carvedVoxels > 0) {
      detachedIslandVoxels = this.detachUnsupportedIslands(targetPart, debrisScale);
      spawnedDebris += Math.min(detachedIslandVoxels, 35);
    }

    // Apply kinetic blast shockwave impulse to the entity (keeps vehicle framed in sandbox camera!)
    this.vel[1] = Math.max(this.vel[1], 2.1);
    this.pitch -= 0.14;
    this.roll += (this.grenadeCount % 2 === 0 ? 1 : -1) * 0.15;
    this.health = Math.max(0, Math.round(this.health - Math.max(12, carvedVoxels * 0.45)));

    return {
      carvedVoxels,
      detachedIslandVoxels,
      spawnedDebris,
    };
  }

  private detachUnsupportedIslands(part: VoxelPart, debrisScale: number): number {
    const total = part.sizeX * part.sizeY * part.sizeZ;
    if (total > this.visited.length) return 0;
    this.visited.fill(0, 0, total);

    let head = 0;
    let tail = 0;

    // Seed BFS from the lowest occupied structural Y layer (+1 above it) so lifted hulls stay intact
    let minSolidY = part.sizeY;
    for (let y = 0; y < part.sizeY && minSolidY === part.sizeY; y++) {
      const yOff = y * part.sizeX * part.sizeZ;
      for (let i = 0; i < part.sizeX * part.sizeZ; i++) {
        if (part.voxels[yOff + i] !== 0) {
          minSolidY = y;
          break;
        }
      }
    }
    if (minSolidY >= part.sizeY) return 0;

    const anchorMaxY = Math.min(part.sizeY - 1, minSolidY + 1);
    for (let y = minSolidY; y <= anchorMaxY; y++) {
      for (let z = 0; z < part.sizeZ; z++) {
        for (let x = 0; x < part.sizeX; x++) {
          const idx = x + z * part.sizeX + y * part.sizeX * part.sizeZ;
          if (part.voxels[idx] !== 0 && !this.visited[idx]) {
            this.visited[idx] = 1;
            this.bfsQueue[tail++] = idx;
          }
        }
      }
    }

    const dirs = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];

    while (head < tail) {
      const idx = this.bfsQueue[head++];
      const y = Math.floor(idx / (part.sizeX * part.sizeZ));
      const rem = idx - y * part.sizeX * part.sizeZ;
      const z = Math.floor(rem / part.sizeX);
      const x = rem - z * part.sizeX;

      for (let d = 0; d < 6; d++) {
        const nx = x + dirs[d][0];
        const ny = y + dirs[d][1];
        const nz = z + dirs[d][2];
        if (nx < 0 || nx >= part.sizeX || ny < 0 || ny >= part.sizeY || nz < 0 || nz >= part.sizeZ) {
          continue;
        }
        const nIdx = nx + nz * part.sizeX + ny * part.sizeX * part.sizeZ;
        if (!this.visited[nIdx] && part.voxels[nIdx] !== 0) {
          this.visited[nIdx] = 1;
          this.bfsQueue[tail++] = nIdx;
        }
      }
    }

    // Any solid voxel NOT visited is an unsupported floating island -> detach into falling debris!
    let detached = 0;
    for (let y = 0; y < part.sizeY; y++) {
      for (let z = 0; z < part.sizeZ; z++) {
        for (let x = 0; x < part.sizeX; x++) {
          const idx = x + z * part.sizeX + y * part.sizeX * part.sizeZ;
          const matId = part.voxels[idx];
          if (matId !== 0 && !this.visited[idx]) {
            part.voxels[idx] = 0;
            part.dirty = true;
            detached++;
            if (detached <= 35 && this.debris.length < 240) {
              const spec = getEntityMaterial(matId);
              this.spawnPartDebrisVoxel(part, x, y, z, spec.hex, debrisScale, 0.55);
            }
          }
        }
      }
    }

    return detached;
  }

  private spawnPartDebrisVoxel(
    part: VoxelPart,
    vx: number,
    vy: number,
    vz: number,
    hex: string,
    debrisScale: number,
    impulseMult: number
  ): void {
    const s = part.voxelScale;
    const wx = this.pos[0] + part.offset[0] + (vx - part.pivot[0]) * s;
    const wy = this.pos[1] + part.offset[1] + (vy - part.pivot[1]) * s;
    const wz = this.pos[2] + part.offset[2] + (vz - part.pivot[2]) * s;

    const outX = (Math.random() - 0.5) * 9.5 * impulseMult;
    const outY = (3.5 + Math.random() * 6.5) * impulseMult;
    const outZ = (Math.random() - 0.5) * 9.5 * impulseMult;

    this.debris.push({
      x: wx,
      y: Math.max(0.12, wy),
      z: wz,
      vx: outX,
      vy: outY,
      vz: outZ,
      rx: Math.random() * 3,
      ry: Math.random() * 3,
      colorHex: parseInt(hex.replace('#', ''), 16) || 0xf59e0b,
      size: Math.max(0.09, s * 1.08 * Math.min(1.4, debrisScale)),
      life: 2.8 + Math.random() * 1.4,
    });
  }
}
