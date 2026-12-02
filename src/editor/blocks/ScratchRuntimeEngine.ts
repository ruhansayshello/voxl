/**
 * ScratchRuntimeEngine.ts — Complete Zero-Dependency Execution Engine for All 24 VOXL Scratch Categories
 *
 * Executes every block across Motion, Events, Control, Sensing, Physics, Variables & Data,
 * Operators, Appearance, Animation, Camera, UI, Audio (Web Audio API), World & Voxel, Vehicle,
 * Multiplayer (BroadcastChannel P2P + explicit local vs synced variables), Game & Scene, Input,
 * Advanced AI, Particles & Effects, Debugging & Developer, Object Management, Custom Functions &
 * Reusable Behaviours, Timelines & Sequences, and Randomisation & Procedural Generation.
 *
 * Purely decoupled from DOM/Three.js via optional `ScratchWorldBridge` callbacks so every single
 * block runs deterministically both in live 3D Play Mode and in `node:test` unit tests.
 */

import { doesCollisionTargetMatch } from './BlockRegistry';
import type { CompiledHatHandler, CompiledWorkspaceProgram, VoxlBlockHost } from './BlockCompiler';

export interface Vec3Tuple {
  0: number;
  1: number;
  2: number;
}

export interface RuntimeEntityLike {
  id: string;
  name: string;
  modelId: string;
  tag: 'player' | 'enemy' | 'collectible' | 'prop';
  position: [number, number, number];
  spawnPosition: [number, number, number];
  velocity: [number, number, number];
  rotationY: number;
  scale?: number;
  collisionRadius: number;
  hp: number;
  maxHp: number;
  grounded: boolean;
  active: boolean;
  behaviors: Array<{ id?: string; type: string; enabled: boolean; config?: Record<string, number | boolean | string> }>;
  animPlaying?: boolean;
  animClipName?: string;
  animLoop?: boolean;
  animSpeed?: number;
  animFrameIndex?: number;
}

export interface EntityExtendedState {
  rotationX: number;
  rotationZ: number;
  scale: number;
  visible: boolean;
  parentId: string | null;
  mass: number;
  gravity: number;
  friction: number;
  restitution: number;
  physicsEnabled: boolean;
  hasRigidBody: boolean;
  angularVelocity: [number, number, number];
  collisionLayer: number;
  collisionMask: number;
  prevVelocity: [number, number, number];
  acceleration: number;
  lastCollisionNormal: [number, number, number];
  // Appearance & Materials
  materialPreset: string;
  colorHex: string;
  hueShift: number;
  opacity: number;
  texturePreset: string;
  emissionColor: string;
  emissionStrength: number;
  roughness: number;
  metallic: number;
  glowEnabled: boolean;
  glowIntensity: number;
  outlineEnabled: boolean;
  outlineColor: string;
  renderLayer: number;
  castShadow: boolean;
  receiveShadow: boolean;
  // Animation & Pivots
  animPaused: boolean;
  animState: string;
  animDuration: number;
  animBlendFrom: string;
  animBlendTo: string;
  animBlendRemaining: number;
  pivots: Record<string, { pos: [number, number, number]; rot: [number, number, number] }>;
  // Vehicle
  enginePower: number;
  maxSpeed: number;
  steerAngle: number;
  steerSensitivity: number;
  brakePower: number;
  suspStiffness: number;
  suspDamping: number;
  handbrake: boolean;
  wheelFriction: number;
  wheelTraction: number;
  engineEnabled: boolean;
  driverEntityId: string | null;
  // AI
  aiState: string;
  aiTargetId: string | null;
  aiMode: 'idle' | 'moveTowards' | 'follow' | 'flee' | 'patrol' | 'moveToPos' | 'waitForTarget';
  aiSpeed: number;
  aiKeepDist: number;
  aiPatrolA: [number, number, number];
  aiPatrolB: [number, number, number];
  aiPatrolToB: boolean;
  aiMoveTarget: [number, number, number];
  // Object management / components / reusable behaviours
  customComponents: Record<string, { enabled: boolean; data: Record<string, unknown> }>;
  attachedBehaviours: Set<string>;
  isClone: boolean;
  networkOwner: string;
}

export interface ActiveGlide {
  entityId: string;
  startPos: [number, number, number];
  endPos: [number, number, number];
  elapsed: number;
  duration: number;
}

export interface ActiveFade {
  entityId: string;
  startOpacity: number;
  endOpacity: number;
  elapsed: number;
  duration: number;
}

export interface UIElementState {
  id: string;
  visible: boolean;
  text: string;
  image: string;
  color: string;
  opacity: number;
  x: number;
  y: number;
  width: number;
  height: number;
  progress: number | null;
  buttonEnabled: boolean;
  sliderValue: number | null;
  inputValue: string | null;
}

export interface SimulatedParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
}

export interface ParticleEmitter {
  id: string;
  entityId: string;
  type: string;
  rate: number;
  accumulator: number;
  color: string;
  size: number;
  speed: number;
  lifetime: number;
  gravity: number;
}

export interface DebugShape {
  kind: 'line' | 'sphere' | 'box';
  a: [number, number, number];
  b?: [number, number, number];
  size: number;
  color: string;
  ttl: number;
}

export interface DebugLogEntry {
  level: 'info' | 'warn' | 'error' | 'assert' | 'breakpoint';
  message: string;
  time: number;
}

export interface TimelineState {
  name: string;
  running: boolean;
  paused: boolean;
  elapsed: number;
  duration: number;
  speed: number;
  loop: boolean;
  cues: Array<{ time: number; event: string; fired: boolean }>;
}

export interface ScratchWorldBridge {
  getEntities: () => RuntimeEntityLike[];
  getVoxel?: (x: number, y: number, z: number) => number;
  setVoxel?: (x: number, y: number, z: number, matId: number) => void;
  damageVoxel?: (x: number, y: number, z: number, dmg: number) => void;
  carveSphere?: (x: number, y: number, z: number, radius: number) => void;
  spawnDebris?: (x: number, y: number, z: number, count: number, colorHex?: number) => void;
  rebuildWorld?: (preset: string, seed?: number, amp?: number) => void;
  spawnEntityClone?: (source: RuntimeEntityLike, name?: string, pos?: [number, number, number]) => RuntimeEntityLike | null;
  createEntity?: (name: string, modelId: string, pos: [number, number, number]) => RuntimeEntityLike | null;
  destroyEntity?: (entityId: string) => void;
  playEntityAnimation?: (entity: RuntimeEntityLike, clip: string, speed: number, loop: boolean) => void;
  stopEntityAnimation?: (entity: RuntimeEntityLike) => void;
  setShaderPreset?: (preset: 'potato' | 'lambert' | 'wireframe') => void;
  showBanner?: (msg: string) => void;
  saveGameSlot?: (slot: string) => void;
  loadGameSlot?: (slot: string) => void;
  restartGame?: () => void;
  setWorldGravity?: (g: number) => void;
  syncVisuals?: () => void;
  getCameraState?: () => {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    fov: number;
    distance: number;
  };
  applyCameraState?: (cam: ScratchCameraState) => void;
}

export interface ScratchCameraState {
  activeCamera: string;
  followEntityId: string | null;
  lookAtEntityId: string | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  fov: number;
  distance: number;
  offset: [number, number, number];
  collisionEnabled: boolean;
  mode: string;
  shakeIntensity: number;
  shakeRemaining: number;
  smoothMove: {
    start: [number, number, number];
    end: [number, number, number];
    elapsed: number;
    duration: number;
  } | null;
}

export interface ScratchAudioState {
  volume: number;
  muted: boolean;
  pitch: number;
  looping: boolean;
  spatial: boolean;
  position: [number, number, number];
  maxDistance: number;
  activeMusic: string | null;
  playingSounds: Map<string, { paused: boolean; remaining: number }>;
  fadeTargetVolume: number | null;
  fadeRate: number;
}

export interface ScratchMultiplayerState {
  roomName: string | null;
  connected: boolean;
  localPlayerId: string;
  remotePlayers: Set<string>;
  pingMs: number;
  lastMessages: Record<string, string>;
  /** Explicitly synced variables — local variables are NEVER automatically synced */
  syncedVariableNames: Set<string>;
  networkedVariables: Record<string, unknown>;
  networkObjects: Map<string, { id: string; owner: string; pos: [number, number, number]; rot: number }>;
}

export interface ScratchSceneState {
  currentScene: string;
  levelNumber: number;
  gameMode: string;
  paused: boolean;
  timeScale: number;
  fps: number;
  spawnPoint: [number, number, number];
  checkpoint: [number, number, number];
  gameOverReason: string | null;
  victoryMessage: string | null;
  worldSeed: number;
  waterLevel: number;
  worldTimeHour: number;
  weather: string;
  worldGravity: number;
  loadedChunks: Set<string>;
}

export interface ScratchInputState {
  enabled: boolean;
  keysDown: Set<string>;
  keysPressed: Set<string>;
  keysReleased: Set<string>;
  mouseX: number;
  mouseY: number;
  mouseDX: number;
  mouseDY: number;
  mouseWheel: number;
  mouseButtons: Set<string>;
  touchX: number;
  touchY: number;
  screenTouched: boolean;
  actionMappings: Map<string, string>;
}

function parseVec3(raw: unknown, fallback: [number, number, number] = [0, 0, 0]): [number, number, number] {
  if (Array.isArray(raw) && raw.length >= 3) {
    return [Number(raw[0]) || 0, Number(raw[1]) || 0, Number(raw[2]) || 0];
  }
  const parts = String(raw ?? '')
    .split(',')
    .map((s) => parseFloat(s.trim()));
  if (parts.length >= 3 && parts.every((n) => Number.isFinite(n))) {
    return [parts[0], parts[1], parts[2]];
  }
  return [...fallback];
}

function createDefaultExtendedState(ent: RuntimeEntityLike): EntityExtendedState {
  return {
    rotationX: 0,
    rotationZ: 0,
    scale: ent.scale ?? 1,
    visible: true,
    parentId: null,
    mass: 1.0,
    gravity: 24.0,
    friction: 0.6,
    restitution: 0.25,
    physicsEnabled: true,
    hasRigidBody: true,
    angularVelocity: [0, 0, 0],
    collisionLayer: 1,
    collisionMask: 0xffff,
    prevVelocity: [...ent.velocity],
    acceleration: 0,
    lastCollisionNormal: [0, 1, 0],
    materialPreset: 'matte',
    colorHex: '#ffffff',
    hueShift: 0,
    opacity: 1.0,
    texturePreset: 'voxel_grid',
    emissionColor: '#000000',
    emissionStrength: 0,
    roughness: 0.7,
    metallic: 0.1,
    glowEnabled: false,
    glowIntensity: 0,
    outlineEnabled: true,
    outlineColor: '#000000',
    renderLayer: 0,
    castShadow: true,
    receiveShadow: true,
    animPaused: false,
    animState: 'idle',
    animDuration: 1.0,
    animBlendFrom: '',
    animBlendTo: '',
    animBlendRemaining: 0,
    pivots: {},
    enginePower: 16,
    maxSpeed: 20,
    steerAngle: 35,
    steerSensitivity: 2.2,
    brakePower: 14,
    suspStiffness: 22,
    suspDamping: 4.0,
    handbrake: false,
    wheelFriction: 0.85,
    wheelTraction: 0.9,
    engineEnabled: true,
    driverEntityId: null,
    aiState: 'idle',
    aiTargetId: null,
    aiMode: 'idle',
    aiSpeed: 4,
    aiKeepDist: 3,
    aiPatrolA: [...ent.position],
    aiPatrolB: [ent.position[0] + 8, ent.position[1], ent.position[2]],
    aiPatrolToB: true,
    aiMoveTarget: [...ent.position],
    customComponents: {},
    attachedBehaviours: new Set(),
    isClone: false,
    networkOwner: 'local',
  };
}

/**
 * Deterministic PRNG (Mulberry32) used by world seed & procedural blocks.
 */
function seededRandom(seedState: { value: number }): number {
  seedState.value = (seedState.value + 0x6d2b79f5) | 0;
  let t = Math.imul(seedState.value ^ (seedState.value >>> 15), 1 | seedState.value);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export class ScratchRuntimeEngine {
  private bridge: ScratchWorldBridge;
  private extStates = new Map<string, EntityExtendedState>();
  private programs = new Map<string, CompiledWorkspaceProgram>();
  private hosts = new Map<string, VoxlBlockHost>();

  // Global data & lists (typed: numbers, strings, booleans, vectors, entity refs)
  public variables: Record<string, unknown> = { score: 0, crystals: 0, energy: 100 };
  public lists: Record<string, unknown[]> = {};
  private prevVarSnapshot: Record<string, string> = {};
  private memoryStorage = new Map<string, string>();

  // Subsystems
  public camera: ScratchCameraState;
  public audio: ScratchAudioState;
  public multiplayer: ScratchMultiplayerState;
  public scene: ScratchSceneState;
  public input: ScratchInputState;

  // UI overlay state
  public uiElements = new Map<string, UIElementState>();
  public openMenus = new Set<string>();
  public activeNotification: string | null = null;
  public activeDialogue: { speaker: string; text: string } | null = null;
  public hudReadouts: Record<string, string> = {};
  public cursorVisible = true;

  // Particles & FX
  public particleDefaults = {
    count: 16,
    lifetime: 1.0,
    speed: 6.0,
    size: 0.25,
    color: '#f59e0b',
    gravity: -14,
    emissionRate: 10,
  };
  public particles: SimulatedParticle[] = [];
  public emitters: ParticleEmitter[] = [];

  // Debug & Dev
  public debugMode = false;
  public debugOverlays = { fps: false, pos: false, vel: false, colliders: false };
  public debugLogs: DebugLogEntry[] = [];
  public debugShapes: DebugShape[] = [];
  public profilerStarts = new Map<string, number>();
  public profilerResults: Record<string, number> = {};
  public watchedVariables = new Set<string>();

  // Custom Functions & Reusable Behaviours
  public customParams: Record<string, unknown> = {};
  public defaultParams: Record<string, unknown> = {};
  public lastReturnValue: unknown = 0;
  public reusableBehaviours = new Map<string, { name: string; parent?: string }>();

  // Timelines & Sequences
  public timelines = new Map<string, TimelineState>();
  private pendingEventWaiters = new Map<string, Array<() => void>>();

  // Motion glides, fades, timers, forever loops & collision tracking
  public activeGlides: ActiveGlide[] = [];
  public activeFades: ActiveFade[] = [];
  private activeWaits: Array<{ remaining: number; resolve: () => void; stopEpoch: number }> = [];
  private foreverLoops: Array<{ entityId: string; fn: () => void; stopEpoch: number }> = [];
  private activeCollisions = new Map<string, Set<string>>();
  private firedTimerHats = new Set<string>();
  private periodicTimers = new Map<string, number>();
  private parentPrevPositions = new Map<string, [number, number, number]>();
  private stopEpoch = 0;
  private rngSeed = { value: 1337 };
  public elapsedTime = 0;
  public lastDt = 1 / 60;
  public cameraDirty = false;

  // Real browser BroadcastChannel for P2P room sync
  private broadcastChannel: BroadcastChannel | null = null;
  // Real Web Audio context (lazy-initialized on user gesture)
  private audioCtx: AudioContext | null = null;

  constructor(bridge: ScratchWorldBridge) {
    this.bridge = bridge;
    const camInit = bridge.getCameraState?.() ?? {
      x: 32,
      y: 24,
      z: 56,
      yaw: 0,
      pitch: 25,
      fov: 55,
      distance: 18,
    };
    this.camera = {
      activeCamera: 'main',
      followEntityId: null,
      lookAtEntityId: null,
      x: camInit.x,
      y: camInit.y,
      z: camInit.z,
      yaw: camInit.yaw,
      pitch: camInit.pitch,
      fov: camInit.fov,
      distance: camInit.distance,
      offset: [0, 4, 0],
      collisionEnabled: true,
      mode: 'third_person',
      shakeIntensity: 0,
      shakeRemaining: 0,
      smoothMove: null,
    };
    this.audio = {
      volume: 0.8,
      muted: false,
      pitch: 1.0,
      looping: false,
      spatial: false,
      position: [32, 12, 32],
      maxDistance: 40,
      activeMusic: null,
      playingSounds: new Map(),
      fadeTargetVolume: null,
      fadeRate: 0,
    };
    this.multiplayer = {
      roomName: null,
      connected: false,
      localPlayerId: `peer_${Math.floor(1000 + Math.random() * 9000)}`,
      remotePlayers: new Set(),
      pingMs: 12,
      lastMessages: {},
      syncedVariableNames: new Set(),
      networkedVariables: {},
      networkObjects: new Map(),
    };
    this.scene = {
      currentScene: 'main',
      levelNumber: 1,
      gameMode: 'adventure',
      paused: false,
      timeScale: 1.0,
      fps: 60,
      spawnPoint: [32, 12, 32],
      checkpoint: [32, 12, 32],
      gameOverReason: null,
      victoryMessage: null,
      worldSeed: 1337,
      waterLevel: 4,
      worldTimeHour: 12,
      weather: 'clear',
      worldGravity: 24,
      loadedChunks: new Set(['0,0,0']),
    };
    this.input = {
      enabled: true,
      keysDown: new Set(),
      keysPressed: new Set(),
      keysReleased: new Set(),
      mouseX: 0,
      mouseY: 0,
      mouseDX: 0,
      mouseDY: 0,
      mouseWheel: 0,
      mouseButtons: new Set(),
      touchX: 0,
      touchY: 0,
      screenTouched: false,
      actionMappings: new Map([
        ['Jump', 'SPACE'],
        ['Boost', 'SHIFT'],
        ['Interact', 'E'],
      ]),
    };
  }

  public getEntityState(entity: RuntimeEntityLike): EntityExtendedState {
    let st = this.extStates.get(entity.id);
    if (!st) {
      st = createDefaultExtendedState(entity);
      this.extStates.set(entity.id, st);
    }
    return st;
  }

  public registerProgram(entityId: string, program: CompiledWorkspaceProgram): void {
    this.programs.set(entityId, program);
  }

  public syncCameraFromBridge(): void {
    const live = this.bridge.getCameraState?.();
    if (!live) return;
    this.camera.x = live.x;
    this.camera.y = live.y;
    this.camera.z = live.z;
    this.camera.yaw = live.yaw;
    this.camera.pitch = live.pitch;
    this.camera.fov = live.fov;
    this.camera.distance = live.distance;
  }

  private syncCameraFromBridgeIfClean(): void {
    if (!this.cameraDirty && !this.camera.smoothMove) {
      this.syncCameraFromBridge();
    }
  }

  public resetPlaySession(): void {
    this.stopEpoch++;
    this.elapsedTime = 0;
    this.activeGlides = [];
    this.activeFades = [];
    this.activeWaits = [];
    this.foreverLoops = [];
    this.activeCollisions.clear();
    this.firedTimerHats.clear();
    this.periodicTimers.clear();
    this.parentPrevPositions.clear();
    this.particles = [];
    this.emitters = [];
    this.debugShapes = [];
    this.scene.paused = false;
    this.scene.timeScale = 1.0;
    this.scene.gameOverReason = null;
    this.scene.victoryMessage = null;
    this.activeNotification = null;
    this.activeDialogue = null;
    this.cameraDirty = false;
    this.camera.smoothMove = null;
    this.camera.followEntityId = null;
    this.camera.lookAtEntityId = null;
    this.camera.shakeRemaining = 0;
    this.camera.shakeIntensity = 0;
    this.syncCameraFromBridge();
    this.prevVarSnapshot = {};
    for (const [k, v] of Object.entries(this.variables)) {
      this.prevVarSnapshot[k] = JSON.stringify(v);
    }
  }

  public stopAllScripts(): void {
    this.stopEpoch++;
    this.activeWaits = [];
    this.foreverLoops = [];
    this.pendingEventWaiters.clear();
    this.cameraDirty = false;
    this.camera.smoothMove = null;
    this.camera.followEntityId = null;
    this.camera.lookAtEntityId = null;
    this.camera.shakeRemaining = 0;
    this.camera.shakeIntensity = 0;
  }

  public destroy(): void {
    this.stopAllScripts();
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.close();
      } catch {
        // Ignore
      }
      this.broadcastChannel = null;
    }
    if (this.audioCtx) {
      try {
        this.audioCtx.close();
      } catch {
        // Ignore
      }
      this.audioCtx = null;
    }
  }

  public resolveTargetEntity(spec: string, self: RuntimeEntityLike): RuntimeEntityLike | null {
    const entities = this.bridge.getEntities();
    const raw = String(spec ?? '').trim();
    if (!raw || raw === 'self') return self;
    if (raw.startsWith('entity:')) {
      const id = raw.slice(7);
      return entities.find((e) => e.id === id && e.active) ?? null;
    }
    const byId = entities.find((e) => e.id === raw && e.active);
    if (byId) return byId;
    const byName = entities.find((e) => e.name.toLowerCase() === raw.toLowerCase() && e.active);
    if (byName) return byName;
    if (raw === 'any') {
      return entities.find((e) => e.id !== self.id && e.active) ?? null;
    }
    return entities.find((e) => e.id !== self.id && e.active && e.tag === raw) ?? null;
  }

  // =========================================================================
  // EVENT DISPATCHER (ALL 24 CATEGORIES' HAT BLOCKS)
  // =========================================================================

  public dispatchEvent(
    eventOpcode: string,
    filter?: (handler: CompiledHatHandler, entity: RuntimeEntityLike) => boolean
  ): number {
    let fired = 0;
    const entities = this.bridge.getEntities();
    for (let i = 0; i < entities.length; i++) {
      const ent = entities[i];
      if (!ent.active && eventOpcode !== 'event_when_destroyed') continue;
      const prog = this.programs.get(ent.id);
      if (!prog) continue;
      const list = prog.eventHandlers.get(eventOpcode);
      if (!list || list.length === 0) continue;
      const host = this.getOrCreateHost(ent);
      host.dt = this.lastDt;
      host.elapsedTime = this.elapsedTime;
      for (let h = 0; h < list.length; h++) {
        const handler = list[h];
        if (filter && !filter(handler, ent)) continue;
        handler.fn(host);
        fired++;
      }
    }
    return fired;
  }

  public broadcastMessage(messageName: string): number {
    const name = String(messageName ?? '').trim();
    const waiters = this.pendingEventWaiters.get(name);
    if (waiters) {
      this.pendingEventWaiters.delete(name);
      waiters.forEach((resolve) => resolve());
    }
    return this.dispatchEvent('event_when_message_received', (h) => h.param === name || h.param === '*');
  }

  // =========================================================================
  // REAL FRAME TICK (Glides, Fades, Waits, Forever, Parenting, Physics, AI,
  // Particles, Timelines, Audio, Camera Shake/Smooth, Event Watchers)
  // =========================================================================

  public tick(rawDt: number): void {
    const rawClamped = Math.min(0.1, Math.max(0.001, rawDt));
    this.scene.fps = Math.round(1 / rawClamped);
    if (this.scene.paused) return;

    const dt = rawClamped * Math.max(0, this.scene.timeScale);
    this.lastDt = dt;
    this.elapsedTime += dt;

    const entities = this.bridge.getEntities();

    // 1. Advance Waits
    for (let i = this.activeWaits.length - 1; i >= 0; i--) {
      const w = this.activeWaits[i];
      if (w.stopEpoch !== this.stopEpoch) {
        this.activeWaits.splice(i, 1);
        continue;
      }
      w.remaining -= dt;
      if (w.remaining <= 0) {
        this.activeWaits.splice(i, 1);
        w.resolve();
      }
    }

    // 2. Advance Forever Loops
    for (let i = this.foreverLoops.length - 1; i >= 0; i--) {
      const loop = this.foreverLoops[i];
      if (loop.stopEpoch !== this.stopEpoch) {
        this.foreverLoops.splice(i, 1);
        continue;
      }
      loop.fn();
    }

    // 3. Advance Motion Glides
    for (let i = this.activeGlides.length - 1; i >= 0; i--) {
      const g = this.activeGlides[i];
      const ent = entities.find((e) => e.id === g.entityId && e.active);
      if (!ent) {
        this.activeGlides.splice(i, 1);
        continue;
      }
      g.elapsed += dt;
      const t = Math.min(1, g.elapsed / Math.max(0.001, g.duration));
      ent.position[0] = g.startPos[0] + (g.endPos[0] - g.startPos[0]) * t;
      ent.position[1] = g.startPos[1] + (g.endPos[1] - g.startPos[1]) * t;
      ent.position[2] = g.startPos[2] + (g.endPos[2] - g.startPos[2]) * t;
      if (t >= 1) this.activeGlides.splice(i, 1);
    }

    // 4. Advance Appearance Fades
    for (let i = this.activeFades.length - 1; i >= 0; i--) {
      const f = this.activeFades[i];
      const ent = entities.find((e) => e.id === f.entityId && e.active);
      if (!ent) {
        this.activeFades.splice(i, 1);
        continue;
      }
      const st = this.getEntityState(ent);
      f.elapsed += dt;
      const t = Math.min(1, f.elapsed / Math.max(0.001, f.duration));
      st.opacity = f.startOpacity + (f.endOpacity - f.startOpacity) * t;
      st.visible = st.opacity > 0.01;
      if (t >= 1) this.activeFades.splice(i, 1);
    }

    // 5. Advance Parent Attachments, Angular Velocity, Acceleration, AI Steering
    for (let i = 0; i < entities.length; i++) {
      const ent = entities[i];
      if (!ent.active) continue;
      const st = this.getEntityState(ent);

      // Track instantaneous acceleration
      const dvx = ent.velocity[0] - st.prevVelocity[0];
      const dvy = ent.velocity[1] - st.prevVelocity[1];
      const dvz = ent.velocity[2] - st.prevVelocity[2];
      st.acceleration = Math.hypot(dvx, dvy, dvz) / Math.max(0.001, dt);
      st.prevVelocity[0] = ent.velocity[0];
      st.prevVelocity[1] = ent.velocity[1];
      st.prevVelocity[2] = ent.velocity[2];

      // Integrate angular velocity
      if (st.physicsEnabled) {
        st.rotationX += st.angularVelocity[0] * dt;
        ent.rotationY += st.angularVelocity[1] * dt;
        st.rotationZ += st.angularVelocity[2] * dt;
        const damp = Math.max(0, 1 - st.friction * dt * 2);
        st.angularVelocity[0] *= damp;
        st.angularVelocity[1] *= damp;
        st.angularVelocity[2] *= damp;
      }

      // Animation blend countdown
      if (st.animBlendRemaining > 0) {
        st.animBlendRemaining = Math.max(0, st.animBlendRemaining - dt);
      }

      // Parent-child transform follow
      if (st.parentId) {
        const parent = entities.find((e) => e.id === st.parentId && e.active);
        if (parent) {
          const prev = this.parentPrevPositions.get(parent.id);
          if (prev) {
            ent.position[0] += parent.position[0] - prev[0];
            ent.position[1] += parent.position[1] - prev[1];
            ent.position[2] += parent.position[2] - prev[2];
          }
        }
      }

      // Active AI behaviors
      this.stepEntityAI(ent, st, dt);
    }
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      this.parentPrevPositions.set(e.id, [e.position[0], e.position[1], e.position[2]]);
    }

    // 6. Camera shake & smooth move (only push camera state to bridge when explicitly mutated by a Scratch camera block!)
    if (this.camera.shakeRemaining > 0) {
      this.camera.shakeRemaining = Math.max(0, this.camera.shakeRemaining - dt);
      if (this.camera.shakeRemaining === 0) this.camera.shakeIntensity = 0;
    }
    let hasSmoothMove = false;
    if (this.camera.smoothMove) {
      hasSmoothMove = true;
      const sm = this.camera.smoothMove;
      sm.elapsed += dt;
      const t = Math.min(1, sm.elapsed / Math.max(0.001, sm.duration));
      const ease = t * (2 - t);
      this.camera.x = sm.start[0] + (sm.end[0] - sm.start[0]) * ease;
      this.camera.y = sm.start[1] + (sm.end[1] - sm.start[1]) * ease;
      this.camera.z = sm.start[2] + (sm.end[2] - sm.start[2]) * ease;
      if (t >= 1) this.camera.smoothMove = null;
    }
    if (this.cameraDirty || hasSmoothMove) {
      this.bridge.applyCameraState?.(this.camera);
      this.cameraDirty = false;
    }

    // 7. Audio fades & finish events
    if (this.audio.fadeTargetVolume !== null) {
      const diff = this.audio.fadeTargetVolume - this.audio.volume;
      const step = this.audio.fadeRate * dt;
      if (Math.abs(diff) <= step) {
        this.audio.volume = this.audio.fadeTargetVolume;
        this.audio.fadeTargetVolume = null;
      } else {
        this.audio.volume += Math.sign(diff) * step;
      }
    }
    for (const [soundName, chan] of this.audio.playingSounds.entries()) {
      if (chan.paused) continue;
      chan.remaining -= dt;
      if (chan.remaining <= 0) {
        this.audio.playingSounds.delete(soundName);
        this.dispatchEvent('audio_when_finishes', (h) => h.param === soundName);
      }
    }

    // 8. Particles & Emitters simulation
    for (let i = 0; i < this.emitters.length; i++) {
      const em = this.emitters[i];
      const ent = entities.find((e) => e.id === em.entityId && e.active);
      if (!ent) continue;
      em.accumulator += em.rate * dt;
      while (em.accumulator >= 1 && this.particles.length < 250) {
        em.accumulator -= 1;
        this.spawnSingleParticle(ent.position, em.color, em.speed, em.lifetime, em.size, em.gravity);
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }

    // 9. Debug shape TTL decay
    for (let i = this.debugShapes.length - 1; i >= 0; i--) {
      this.debugShapes[i].ttl -= dt;
      if (this.debugShapes[i].ttl <= 0) this.debugShapes.splice(i, 1);
    }

    // 10. Timelines & Sequences
    for (const tl of this.timelines.values()) {
      if (!tl.running || tl.paused) continue;
      tl.elapsed += dt * tl.speed;
      for (let c = 0; c < tl.cues.length; c++) {
        const cue = tl.cues[c];
        if (!cue.fired && tl.elapsed >= cue.time) {
          cue.fired = true;
          this.broadcastMessage(cue.event);
        }
      }
      if (tl.elapsed >= tl.duration) {
        if (tl.loop) {
          tl.elapsed = 0;
          tl.cues.forEach((c) => {
            c.fired = false;
          });
        } else {
          tl.running = false;
          this.dispatchEvent('tl_when_sequence_finishes', (h) => h.param === tl.name);
          const waiters = this.pendingEventWaiters.get(`__seq_done__:${tl.name}`);
          if (waiters) {
            this.pendingEventWaiters.delete(`__seq_done__:${tl.name}`);
            waiters.forEach((r) => r());
          }
        }
      }
    }

    // 11. Event Watchers: Timer Reaches, Every X Seconds, Variable Changes, Collision Exit
    this.tickEventWatchers(dt, entities);

    // Clear per-frame input edge sets
    this.input.keysPressed.clear();
    this.input.keysReleased.clear();
    this.input.mouseDX = 0;
    this.input.mouseDY = 0;
    this.input.mouseWheel = 0;
  }

  private stepEntityAI(ent: RuntimeEntityLike, st: EntityExtendedState, dt: number): void {
    if (st.aiMode === 'idle') return;
    let goalX = ent.position[0];
    let goalZ = ent.position[2];

    if (st.aiMode === 'patrol') {
      const target = st.aiPatrolToB ? st.aiPatrolB : st.aiPatrolA;
      goalX = target[0];
      goalZ = target[2];
      if (Math.hypot(goalX - ent.position[0], goalZ - ent.position[2]) < 0.75) {
        st.aiPatrolToB = !st.aiPatrolToB;
      }
    } else if (st.aiMode === 'moveToPos') {
      goalX = st.aiMoveTarget[0];
      goalZ = st.aiMoveTarget[2];
      if (Math.hypot(goalX - ent.position[0], goalZ - ent.position[2]) < 0.5) {
        st.aiMode = 'idle';
        return;
      }
    } else if (st.aiTargetId) {
      const target = this.bridge.getEntities().find((e) => e.id === st.aiTargetId && e.active);
      if (!target) return;
      const dx = target.position[0] - ent.position[0];
      const dz = target.position[2] - ent.position[2];
      const dist = Math.hypot(dx, dz);
      if (st.aiMode === 'waitForTarget') {
        if (dist <= st.aiKeepDist) st.aiState = 'target_spotted';
        return;
      }
      if (st.aiMode === 'follow' && dist <= st.aiKeepDist) return;
      if (st.aiMode === 'flee') {
        goalX = ent.position[0] - dx;
        goalZ = ent.position[2] - dz;
      } else {
        goalX = target.position[0];
        goalZ = target.position[2];
      }
    }

    const dx = goalX - ent.position[0];
    const dz = goalZ - ent.position[2];
    const dist = Math.hypot(dx, dz);
    if (dist > 0.05) {
      const step = Math.min(dist, st.aiSpeed * dt);
      ent.position[0] += (dx / dist) * step;
      ent.position[2] += (dz / dist) * step;
      ent.rotationY = Math.atan2(dx, dz);
    }
  }

  private tickEventWatchers(dt: number, entities: RuntimeEntityLike[]): void {
    // Timer reaches & Every X seconds
    for (let i = 0; i < entities.length; i++) {
      const ent = entities[i];
      if (!ent.active) continue;
      const prog = this.programs.get(ent.id);
      if (!prog) continue;
      const host = this.getOrCreateHost(ent);
      host.dt = dt;
      host.elapsedTime = this.elapsedTime;

      const timerHats = prog.eventHandlers.get('event_when_timer_reaches');
      if (timerHats) {
        for (let h = 0; h < timerHats.length; h++) {
          const hat = timerHats[h];
          const sec = parseFloat(hat.param) || 0;
          if (!this.firedTimerHats.has(hat.hatBlockId) && this.elapsedTime >= sec) {
            this.firedTimerHats.add(hat.hatBlockId);
            hat.fn(host);
          }
        }
      }

      const intervalHats = prog.eventHandlers.get('event_every_x_seconds');
      if (intervalHats) {
        for (let h = 0; h < intervalHats.length; h++) {
          const hat = intervalHats[h];
          const interval = Math.max(0.05, parseFloat(hat.param) || 1);
          const acc = (this.periodicTimers.get(hat.hatBlockId) ?? 0) + dt;
          if (acc >= interval) {
            this.periodicTimers.set(hat.hatBlockId, acc - interval);
            hat.fn(host);
          } else {
            this.periodicTimers.set(hat.hatBlockId, acc);
          }
        }
      }
    }

    // Variable change watchers
    for (const [key, val] of Object.entries(this.variables)) {
      const serialized = JSON.stringify(val);
      if (this.prevVarSnapshot[key] !== serialized) {
        this.prevVarSnapshot[key] = serialized;
        this.dispatchEvent('event_when_variable_changes', (h) => h.param === key || h.param === '*');
      }
    }

    // Collision enter / exit tracking (respecting physics collision layers & masks!)
    for (let i = 0; i < entities.length; i++) {
      const a = entities[i];
      if (!a.active) continue;
      const stA = this.getEntityState(a);
      let prevSet = this.activeCollisions.get(a.id);
      if (!prevSet) {
        prevSet = new Set();
        this.activeCollisions.set(a.id, prevSet);
      }
      const nextSet = new Set<string>();
      for (let j = 0; j < entities.length; j++) {
        if (i === j) continue;
        const b = entities[j];
        if (!b.active) continue;
        const stB = this.getEntityState(b);
        const layerMatch = ((stA.collisionMask & stB.collisionLayer) !== 0) && ((stB.collisionMask & stA.collisionLayer) !== 0);
        if (!layerMatch) continue;
        const dx = a.position[0] - b.position[0];
        const dy = a.position[1] - b.position[1];
        const dz = a.position[2] - b.position[2];
        const minR = a.collisionRadius + b.collisionRadius;
        if (dx * dx + dy * dy + dz * dz <= minR * minR) {
          nextSet.add(b.id);
          const dLen = Math.max(0.001, Math.hypot(dx, dy, dz));
          stA.lastCollisionNormal = [dx / dLen, dy / dLen, dz / dLen];
        }
      }
      // Fire collision exit for any entity that left overlap
      for (const prevOtherId of prevSet) {
        if (!nextSet.has(prevOtherId)) {
          const other = entities.find((e) => e.id === prevOtherId);
          if (other) {
            const prog = this.programs.get(a.id);
            const exitHandlers = prog?.eventHandlers.get('event_when_collision_ends');
            if (exitHandlers) {
              const host = this.getOrCreateHost(a);
              for (let h = 0; h < exitHandlers.length; h++) {
                if (doesCollisionTargetMatch(exitHandlers[h].param, other)) {
                  exitHandlers[h].fn(host);
                }
              }
            }
          }
        }
      }
      this.activeCollisions.set(a.id, nextSet);
    }
  }

  // =========================================================================
  // WEB AUDIO PROCEDURAL SOUND SYNTHESIZER (Zero External Audio Files)
  // =========================================================================

  private playProceduralTone(sound: string, volumeScale = 1): void {
    if (this.audio.muted) return;
    const vol = Math.max(0, Math.min(1, this.audio.volume * volumeScale));
    if (vol <= 0.001) return;
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!this.audioCtx) this.audioCtx = new AudioCtx();
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      const pitch = Math.max(0.2, Math.min(3, this.audio.pitch));
      let dur = 0.22;
      switch (sound) {
        case 'jump':
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(220 * pitch, now);
          osc.frequency.exponentialRampToValueAtTime(620 * pitch, now + 0.18);
          dur = 0.2;
          break;
        case 'coin':
          osc.type = 'sine';
          osc.frequency.setValueAtTime(880 * pitch, now);
          osc.frequency.setValueAtTime(1320 * pitch, now + 0.08);
          dur = 0.24;
          break;
        case 'explosion':
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(120 * pitch, now);
          osc.frequency.exponentialRampToValueAtTime(32 * pitch, now + 0.4);
          dur = 0.42;
          break;
        case 'laser':
          osc.type = 'square';
          osc.frequency.setValueAtTime(980 * pitch, now);
          osc.frequency.exponentialRampToValueAtTime(180 * pitch, now + 0.16);
          dur = 0.18;
          break;
        case 'victory':
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(523 * pitch, now);
          osc.frequency.setValueAtTime(659 * pitch, now + 0.1);
          osc.frequency.setValueAtTime(784 * pitch, now + 0.2);
          dur = 0.4;
          break;
        case 'gameover':
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(340 * pitch, now);
          osc.frequency.linearRampToValueAtTime(130 * pitch, now + 0.45);
          dur = 0.48;
          break;
        default:
          osc.type = 'sine';
          osc.frequency.setValueAtTime(440 * pitch, now);
          dur = 0.15;
          break;
      }
      gain.gain.setValueAtTime(vol * 0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(now);
      osc.stop(now + dur);
    } catch {
      // Headless / autoplay restricted environment
    }
  }

  private spawnSingleParticle(
    origin: [number, number, number],
    color: string,
    speed: number,
    lifetime: number,
    size: number,
    gravity: number
  ): void {
    const theta = Math.random() * Math.PI * 2;
    const elev = (Math.random() - 0.2) * Math.PI * 0.5;
    const spd = speed * (0.5 + Math.random() * 0.7);
    this.particles.push({
      x: origin[0] + (Math.random() - 0.5) * 0.5,
      y: origin[1] + 0.5 + Math.random() * 0.4,
      z: origin[2] + (Math.random() - 0.5) * 0.5,
      vx: Math.cos(theta) * Math.cos(elev) * spd,
      vy: Math.sin(elev) * spd + Math.abs(speed) * 0.35,
      vz: Math.sin(theta) * Math.cos(elev) * spd,
      life: Math.max(0.1, lifetime),
      maxLife: Math.max(0.1, lifetime),
      size,
      color,
      gravity,
    });
  }

  private buildVoxelStructure(type: string, ox: number, oy: number, oz: number, matId = 3): void {
    const setVox = this.bridge.setVoxel;
    if (!setVox) return;
    const bx = Math.floor(ox);
    const by = Math.floor(oy);
    const bz = Math.floor(oz);
    if (type === 'tower') {
      for (let y = 0; y < 6; y++) {
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            if (Math.abs(dx) === 1 || Math.abs(dz) === 1 || y === 5) {
              setVox(bx + dx, by + y, bz + dz, matId);
            }
          }
        }
      }
    } else if (type === 'arch') {
      for (let y = 0; y < 4; y++) {
        setVox(bx - 2, by + y, bz, matId);
        setVox(bx + 2, by + y, bz, matId);
      }
      for (let dx = -2; dx <= 2; dx++) setVox(bx + dx, by + 4, bz, matId);
    } else if (type === 'tree') {
      for (let y = 0; y < 4; y++) setVox(bx, by + y, bz, 4);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          setVox(bx + dx, by + 4, bz + dz, 1);
          setVox(bx + dx, by + 5, bz + dz, 1);
        }
      }
    } else if (type === 'pyramid') {
      for (let y = 0; y < 4; y++) {
        const r = 3 - y;
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) setVox(bx + dx, by + y, bz + dz, 8);
        }
      }
    } else if (type === 'bridge') {
      for (let dz = 0; dz < 6; dz++) {
        for (let dx = -1; dx <= 1; dx++) setVox(bx + dx, by, bz + dz, 4);
      }
    } else if (type === 'house') {
      for (let y = 0; y < 4; y++) {
        for (let dx = -2; dx <= 2; dx++) {
          for (let dz = -2; dz <= 2; dz++) {
            const isEdge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
            const isDoor = dz === 2 && dx === 0 && y < 2;
            if ((isEdge && !isDoor) || y === 3) setVox(bx + dx, by + y, bz + dz, y === 3 ? 4 : matId);
          }
        }
      }
    } else {
      // wall
      for (let y = 0; y < 3; y++) {
        for (let dx = -2; dx <= 2; dx++) setVox(bx + dx, by + y, bz, matId);
      }
    }
  }

  private storageGet(key: string): string | null {
    try {
      if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
    } catch {
      // Fallback
    }
    return this.memoryStorage.get(key) ?? null;
  }

  private storageSet(key: string, val: string): void {
    this.memoryStorage.set(key, val);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, val);
    } catch {
      // Ignore storage quota
    }
  }

  // =========================================================================
  // UNIVERSAL STACK & REPORTER EXECUTION (ALL 24 CATEGORIES)
  // =========================================================================

  public executeBlock(ent: RuntimeEntityLike, opcode: string, args: Record<string, unknown>): void {
    const st = this.getEntityState(ent);
    const n = (k: string, def = 0) => {
      const v = Number(args[k]);
      return Number.isFinite(v) ? v : def;
    };
    const s = (k: string, def = '') => String(args[k] ?? def);
    const b = (k: string) => {
      const v = args[k];
      return v === true || v === 'true' || v === 1 || v === '1';
    };

    switch (opcode) {
      // ---------- 1. MOTION ----------
      case 'motion_move_axis': {
        const ax = s('AXIS', 'X');
        const amt = n('AMOUNT', 1);
        if (ax === 'X') ent.position[0] += amt;
        else if (ax === 'Y') ent.position[1] += amt;
        else ent.position[2] += amt;
        break;
      }
      case 'motion_move_forward': {
        const d = n('DIST', 1);
        ent.position[0] += Math.sin(ent.rotationY) * d;
        ent.position[2] += Math.cos(ent.rotationY) * d;
        break;
      }
      case 'motion_move_backward': {
        const d = n('DIST', 1);
        ent.position[0] -= Math.sin(ent.rotationY) * d;
        ent.position[2] -= Math.cos(ent.rotationY) * d;
        break;
      }
      case 'motion_set_position': {
        ent.position[0] = n('X', ent.position[0]);
        ent.position[1] = n('Y', ent.position[1]);
        ent.position[2] = n('Z', ent.position[2]);
        break;
      }
      case 'motion_change_pos_vec': {
        ent.position[0] += n('DX', 0);
        ent.position[1] += n('DY', 0);
        ent.position[2] += n('DZ', 0);
        break;
      }
      case 'motion_glide_to': {
        this.activeGlides = this.activeGlides.filter((g) => g.entityId !== ent.id);
        this.activeGlides.push({
          entityId: ent.id,
          startPos: [...ent.position],
          endPos: [n('X', ent.position[0]), n('Y', ent.position[1]), n('Z', ent.position[2])],
          elapsed: 0,
          duration: Math.max(0.01, n('SEC', 1)),
        });
        break;
      }
      case 'motion_point_towards': {
        const target = this.resolveTargetEntity(s('TARGET', 'any'), ent);
        if (target) {
          ent.rotationY = Math.atan2(target.position[0] - ent.position[0], target.position[2] - ent.position[2]);
        }
        break;
      }
      case 'motion_rotate_axis': {
        const rad = (n('DEG', 15) * Math.PI) / 180;
        const ax = s('AXIS', 'Y');
        if (ax === 'X') st.rotationX += rad;
        else if (ax === 'Z') st.rotationZ += rad;
        else ent.rotationY += rad;
        break;
      }
      case 'motion_set_rotation': {
        st.rotationX = (n('RX', 0) * Math.PI) / 180;
        ent.rotationY = (n('RY', 0) * Math.PI) / 180;
        st.rotationZ = (n('RZ', 0) * Math.PI) / 180;
        break;
      }
      case 'motion_look_at_pos': {
        ent.rotationY = Math.atan2(n('X', 0) - ent.position[0], n('Z', 0) - ent.position[2]);
        break;
      }
      case 'motion_set_scale': {
        st.scale = Math.max(0.05, n('SCALE', 1));
        ent.scale = st.scale;
        break;
      }
      case 'motion_change_scale': {
        st.scale = Math.max(0.05, st.scale + n('DELTA', 0.1));
        ent.scale = st.scale;
        break;
      }
      case 'motion_set_visible': {
        st.visible = b('VISIBLE');
        break;
      }
      case 'motion_set_parent': {
        const parent = this.resolveTargetEntity(s('PARENT', 'any'), ent);
        if (parent && parent.id !== ent.id) {
          st.parentId = parent.id;
          this.parentPrevPositions.set(parent.id, [...parent.position]);
        }
        break;
      }
      case 'motion_detach_parent': {
        st.parentId = null;
        break;
      }

      // ---------- 3. CONTROL (non-inline stack actions) ----------
      case 'control_create_clone': {
        const src = this.resolveTargetEntity(s('TARGET', 'self'), ent) ?? ent;
        const clone = this.bridge.spawnEntityClone?.(src, `${src.name} Clone`, [
          src.position[0] + 1.5,
          src.position[1],
          src.position[2] + 1.5,
        ]);
        if (clone) {
          this.getEntityState(clone).isClone = true;
          this.dispatchEvent('event_when_spawn', (_h, e) => e.id === clone.id);
        }
        break;
      }
      case 'control_delete_clone': {
        if (st.isClone || ent.active) {
          this.dispatchEvent('event_when_destroyed', (_h, e) => e.id === ent.id);
          ent.active = false;
          this.bridge.destroyEntity?.(ent.id);
        }
        break;
      }
      case 'control_run_script': {
        this.broadcastMessage(s('NAME', ''));
        break;
      }

      // ---------- 5. PHYSICS ----------
      case 'physics_add_force': {
        if (!st.physicsEnabled) break;
        const invM = 1 / Math.max(0.05, st.mass);
        const step = Math.max(1 / 120, this.lastDt);
        ent.velocity[0] += n('FX', 0) * invM * step;
        ent.velocity[1] += n('FY', 0) * invM * step;
        ent.velocity[2] += n('FZ', 0) * invM * step;
        break;
      }
      case 'physics_add_impulse': {
        if (!st.physicsEnabled) break;
        const invM = 1 / Math.max(0.05, st.mass);
        ent.velocity[0] += n('IX', 0) * invM;
        ent.velocity[1] += n('IY', 0) * invM;
        ent.velocity[2] += n('IZ', 0) * invM;
        if (n('IY', 0) > 0) ent.grounded = false;
        break;
      }
      case 'physics_set_velocity': {
        ent.velocity[0] = n('VX', 0);
        ent.velocity[1] = n('VY', 0);
        ent.velocity[2] = n('VZ', 0);
        break;
      }
      case 'physics_set_mass': {
        st.mass = Math.max(0.05, n('MASS', 1));
        break;
      }
      case 'physics_set_gravity': {
        st.gravity = n('GRAVITY', 24);
        break;
      }
      case 'physics_apply_torque': {
        const invM = 1 / Math.max(0.05, st.mass);
        st.angularVelocity[0] += n('TX', 0) * invM;
        st.angularVelocity[1] += n('TY', 0) * invM;
        st.angularVelocity[2] += n('TZ', 0) * invM;
        break;
      }
      case 'physics_set_angular_vel': {
        st.angularVelocity = [n('AX', 0), n('AY', 0), n('AZ', 0)];
        break;
      }
      case 'physics_set_friction': {
        st.friction = Math.max(0, Math.min(1, n('FRICTION', 0.6)));
        break;
      }
      case 'physics_set_restitution': {
        st.restitution = Math.max(0, Math.min(1, n('BOUNCE', 0.3)));
        break;
      }
      case 'physics_enable': {
        st.physicsEnabled = true;
        break;
      }
      case 'physics_disable': {
        st.physicsEnabled = false;
        ent.velocity[0] = 0;
        ent.velocity[1] = 0;
        ent.velocity[2] = 0;
        break;
      }
      case 'physics_create_rigidbody': {
        st.hasRigidBody = true;
        st.physicsEnabled = true;
        st.mass = Math.max(0.05, n('MASS', 1));
        break;
      }
      case 'physics_destroy_rigidbody': {
        st.hasRigidBody = false;
        st.physicsEnabled = false;
        break;
      }
      case 'physics_set_collision_layer': {
        st.collisionLayer = Math.max(0, Math.floor(n('LAYER', 1)));
        break;
      }
      case 'physics_set_collision_mask': {
        st.collisionMask = Math.max(0, Math.floor(n('MASK', 255)));
        break;
      }
      case 'physics_apply_explosion': {
        const force = n('FORCE', 18);
        const radius = Math.max(0.5, n('RADIUS', 8));
        const all = this.bridge.getEntities();
        for (let i = 0; i < all.length; i++) {
          const o = all[i];
          if (!o.active || o.id === ent.id) continue;
          const dx = o.position[0] - ent.position[0];
          const dy = o.position[1] - ent.position[1];
          const dz = o.position[2] - ent.position[2];
          const d = Math.hypot(dx, dy, dz);
          if (d <= radius) {
            const falloff = 1 - d / radius;
            const scale = (force * falloff) / Math.max(0.2, d);
            o.velocity[0] += dx * scale;
            o.velocity[1] += Math.abs(dy * scale) + force * 0.4 * falloff;
            o.velocity[2] += dz * scale;
            o.grounded = false;
          }
        }
        this.bridge.spawnDebris?.(ent.position[0], ent.position[1] + 0.5, ent.position[2], 18, 0xf97316);
        break;
      }

      // ---------- 6. VARIABLES & DATA ----------
      case 'data_create_var':
      case 'data_set_var': {
        const key = s('NAME', 'myVar');
        const raw = args.VALUE;
        let parsed: unknown = raw;
        if (typeof raw === 'string') {
          const trimmed = raw.trim();
          if (trimmed === 'true') parsed = true;
          else if (trimmed === 'false') parsed = false;
          else if (trimmed !== '' && !Number.isNaN(Number(trimmed))) parsed = Number(trimmed);
        }
        this.variables[key] = parsed;
        if (this.multiplayer.syncedVariableNames.has(key)) {
          this.multiplayer.networkedVariables[key] = parsed;
          this.postNetPacket({ type: 'var', key, value: parsed });
        }
        break;
      }
      case 'data_change_var': {
        const key = s('NAME', 'myVar');
        const cur = Number(this.variables[key] ?? 0) || 0;
        const next = cur + n('DELTA', 1);
        this.variables[key] = next;
        if (this.multiplayer.syncedVariableNames.has(key)) {
          this.multiplayer.networkedVariables[key] = next;
          this.postNetPacket({ type: 'var', key, value: next });
        }
        break;
      }
      case 'data_delete_var': {
        delete this.variables[s('NAME', 'myVar')];
        break;
      }
      case 'data_create_list': {
        const lname = s('LIST', 'inventory');
        if (!this.lists[lname]) this.lists[lname] = [];
        break;
      }
      case 'data_list_add': {
        const lname = s('LIST', 'inventory');
        if (!this.lists[lname]) this.lists[lname] = [];
        this.lists[lname].push(args.ITEM ?? '');
        break;
      }
      case 'data_list_remove': {
        const arr = this.lists[s('LIST', 'inventory')];
        const idx = Math.floor(n('INDEX', 0));
        if (arr && idx >= 0 && idx < arr.length) arr.splice(idx, 1);
        break;
      }
      case 'data_list_set': {
        const lname = s('LIST', 'inventory');
        if (!this.lists[lname]) this.lists[lname] = [];
        const idx = Math.max(0, Math.floor(n('INDEX', 0)));
        this.lists[lname][idx] = args.ITEM ?? '';
        break;
      }
      case 'data_list_clear': {
        this.lists[s('LIST', 'inventory')] = [];
        break;
      }
      case 'data_save_var': {
        const key = s('NAME', 'score');
        this.storageSet(`voxl_var_${key}`, JSON.stringify(this.variables[key] ?? 0));
        break;
      }
      case 'data_load_var': {
        const key = s('NAME', 'score');
        const raw = this.storageGet(`voxl_var_${key}`);
        if (raw !== null) {
          try {
            this.variables[key] = JSON.parse(raw);
          } catch {
            this.variables[key] = raw;
          }
        }
        break;
      }

      // ---------- 8. APPEARANCE & MATERIALS ----------
      case 'looks_set_shader': {
        const sh = s('SHADER', 'potato');
        const preset = sh === 'lambert' || sh === 'wireframe' ? sh : 'potato';
        this.bridge.setShaderPreset?.(preset);
        break;
      }
      case 'looks_set_material':
        st.materialPreset = s('MAT', 'matte');
        break;
      case 'looks_set_color':
        st.colorHex = s('COLOR', '#ffffff');
        break;
      case 'looks_change_color':
        st.hueShift = (st.hueShift + n('HUE', 30)) % 360;
        break;
      case 'looks_set_opacity':
        st.opacity = Math.max(0, Math.min(1, n('OPACITY', 1)));
        break;
      case 'looks_set_transparency':
        st.opacity = Math.max(0, Math.min(1, 1 - n('TRANS', 0)));
        break;
      case 'looks_set_texture':
        st.texturePreset = s('TEX', 'voxel_grid');
        break;
      case 'looks_set_emission':
        st.emissionColor = s('COLOR', '#f59e0b');
        st.emissionStrength = Math.max(0, n('STRENGTH', 1));
        break;
      case 'looks_set_roughness':
        st.roughness = Math.max(0, Math.min(1, n('VAL', 0.5)));
        break;
      case 'looks_set_metallic':
        st.metallic = Math.max(0, Math.min(1, n('VAL', 0.2)));
        break;
      case 'looks_set_glow':
        st.glowEnabled = b('ON');
        st.glowIntensity = Math.max(0, n('INTENSITY', 1));
        break;
      case 'looks_set_outline':
        st.outlineEnabled = b('ON');
        st.outlineColor = s('COLOR', '#000000');
        break;
      case 'looks_set_render_layer':
        st.renderLayer = Math.floor(n('LAYER', 0));
        break;
      case 'looks_set_cast_shadow':
        st.castShadow = b('ON');
        break;
      case 'looks_set_receive_shadow':
        st.receiveShadow = b('ON');
        break;
      case 'looks_fade_in':
        st.visible = true;
        st.opacity = 0;
        this.activeFades = this.activeFades.filter((f) => f.entityId !== ent.id);
        this.activeFades.push({
          entityId: ent.id,
          startOpacity: 0,
          endOpacity: 1,
          elapsed: 0,
          duration: Math.max(0.02, n('SEC', 0.8)),
        });
        break;
      case 'looks_fade_out':
        this.activeFades = this.activeFades.filter((f) => f.entityId !== ent.id);
        this.activeFades.push({
          entityId: ent.id,
          startOpacity: st.opacity,
          endOpacity: 0,
          elapsed: 0,
          duration: Math.max(0.02, n('SEC', 0.8)),
        });
        break;
      case 'looks_show_object':
        st.visible = true;
        break;
      case 'looks_hide_object':
        st.visible = false;
        break;

      // ---------- 9. ANIMATION ----------
      case 'anim_play': {
        const clip = s('CLIP', 'default');
        st.animPaused = false;
        ent.animPlaying = true;
        ent.animClipName = clip;
        this.bridge.playEntityAnimation?.(ent, clip, ent.animSpeed ?? 1, Boolean(ent.animLoop));
        break;
      }
      case 'anim_stop': {
        st.animPaused = false;
        ent.animPlaying = false;
        ent.animFrameIndex = 0;
        this.bridge.stopEntityAnimation?.(ent);
        break;
      }
      case 'anim_pause': {
        st.animPaused = true;
        ent.animPlaying = false;
        break;
      }
      case 'anim_resume': {
        st.animPaused = false;
        ent.animPlaying = true;
        break;
      }
      case 'anim_set_speed': {
        ent.animSpeed = Math.max(0.05, n('SPEED', 1));
        break;
      }
      case 'anim_set_frame': {
        const frame = Math.max(0, Math.floor(n('FRAME', 0)));
        ent.animFrameIndex = frame;
        this.dispatchEvent('anim_when_frame_reached', (h, e) => e.id === ent.id && Number(h.param) === frame);
        break;
      }
      case 'anim_next_frame': {
        ent.animFrameIndex = (ent.animFrameIndex ?? 0) + 1;
        this.dispatchEvent('anim_when_frame_reached', (h, e) => e.id === ent.id && Number(h.param) === ent.animFrameIndex);
        break;
      }
      case 'anim_prev_frame': {
        ent.animFrameIndex = Math.max(0, (ent.animFrameIndex ?? 0) - 1);
        break;
      }
      case 'anim_loop': {
        const clip = s('CLIP', 'default');
        ent.animClipName = clip;
        ent.animLoop = true;
        ent.animPlaying = true;
        st.animPaused = false;
        this.bridge.playEntityAnimation?.(ent, clip, ent.animSpeed ?? 1, true);
        break;
      }
      case 'anim_play_once': {
        const clip = s('CLIP', 'default');
        ent.animClipName = clip;
        ent.animLoop = false;
        ent.animPlaying = true;
        st.animPaused = false;
        this.bridge.playEntityAnimation?.(ent, clip, ent.animSpeed ?? 1, false);
        break;
      }
      case 'anim_blend': {
        st.animBlendFrom = s('FROM', 'idle');
        st.animBlendTo = s('TO', 'run');
        st.animBlendRemaining = Math.max(0, n('SEC', 0.3));
        ent.animClipName = st.animBlendTo;
        ent.animPlaying = true;
        break;
      }
      case 'anim_set_pivot_rot': {
        const part = s('PART', 'root');
        if (!st.pivots[part]) st.pivots[part] = { pos: [0, 0, 0], rot: [0, 0, 0] };
        st.pivots[part].rot = [n('RX', 0), n('RY', 0), n('RZ', 0)];
        break;
      }
      case 'anim_rotate_pivot_by': {
        const part = s('PART', 'root');
        if (!st.pivots[part]) st.pivots[part] = { pos: [0, 0, 0], rot: [0, 0, 0] };
        const ax = s('AXIS', 'Y');
        const idx = ax === 'X' ? 0 : ax === 'Z' ? 2 : 1;
        st.pivots[part].rot[idx] += n('DEG', 15);
        break;
      }
      case 'anim_set_pivot_pos': {
        const part = s('PART', 'root');
        if (!st.pivots[part]) st.pivots[part] = { pos: [0, 0, 0], rot: [0, 0, 0] };
        st.pivots[part].pos = [n('X', 0), n('Y', 0), n('Z', 0)];
        break;
      }
      case 'anim_move_pivot_by': {
        const part = s('PART', 'root');
        if (!st.pivots[part]) st.pivots[part] = { pos: [0, 0, 0], rot: [0, 0, 0] };
        const ax = s('AXIS', 'Y');
        const idx = ax === 'X' ? 0 : ax === 'Z' ? 2 : 1;
        st.pivots[part].pos[idx] += n('DELTA', 0.2);
        break;
      }
      case 'anim_set_state': {
        st.animState = s('STATE', 'idle');
        break;
      }

      // ---------- 10. CAMERA ----------
      case 'cam_set_active':
        this.camera.activeCamera = s('CAM', 'main');
        break;
      case 'cam_follow_object': {
        const target = this.resolveTargetEntity(s('TARGET', 'self'), ent);
        this.camera.followEntityId = target?.id ?? ent.id;
        break;
      }
      case 'cam_stop_following':
        this.camera.followEntityId = null;
        break;
      case 'cam_look_at_object': {
        const target = this.resolveTargetEntity(s('TARGET', 'self'), ent);
        this.camera.lookAtEntityId = target?.id ?? null;
        break;
      }
      case 'cam_set_position':
        this.syncCameraFromBridgeIfClean();
        this.camera.x = n('X', this.camera.x);
        this.camera.y = n('Y', this.camera.y);
        this.camera.z = n('Z', this.camera.z);
        this.cameraDirty = true;
        break;
      case 'cam_set_rotation':
        this.syncCameraFromBridgeIfClean();
        this.camera.yaw = n('YAW', this.camera.yaw);
        this.camera.pitch = n('PITCH', this.camera.pitch);
        this.cameraDirty = true;
        break;
      case 'cam_set_fov':
        this.syncCameraFromBridgeIfClean();
        this.camera.fov = Math.max(15, Math.min(130, n('FOV', 60)));
        this.cameraDirty = true;
        break;
      case 'cam_zoom':
        this.syncCameraFromBridgeIfClean();
        this.camera.distance = Math.max(2, Math.min(120, this.camera.distance + n('DELTA', -4)));
        this.cameraDirty = true;
        break;
      case 'cam_shake':
        this.camera.shakeIntensity = Math.max(0, n('INTENSITY', 0.8));
        this.camera.shakeRemaining = Math.max(0.05, n('SEC', 0.4));
        break;
      case 'cam_smooth_move':
        this.syncCameraFromBridgeIfClean();
        this.camera.smoothMove = {
          start: [this.camera.x, this.camera.y, this.camera.z],
          end: [n('X', this.camera.x), n('Y', this.camera.y), n('Z', this.camera.z)],
          elapsed: 0,
          duration: Math.max(0.05, n('SEC', 1.0)),
        };
        this.cameraDirty = true;
        break;
      case 'cam_set_distance':
        this.syncCameraFromBridgeIfClean();
        this.camera.distance = Math.max(2, Math.min(120, n('DIST', 14)));
        this.cameraDirty = true;
        break;
      case 'cam_set_offset':
        this.camera.offset = [n('OX', 0), n('OY', 4), n('OZ', 0)];
        break;
      case 'cam_enable_collision':
        this.camera.collisionEnabled = b('ON');
        break;
      case 'cam_set_mode':
        this.camera.mode = s('MODE', 'third_person');
        break;

      // ---------- 11. UI ----------
      case 'ui_show_element':
      case 'ui_hide_element':
      case 'ui_set_text':
      case 'ui_set_image':
      case 'ui_set_color':
      case 'ui_set_opacity':
      case 'ui_set_position':
      case 'ui_set_size':
      case 'ui_set_progress':
      case 'ui_enable_button':
      case 'ui_disable_button':
      case 'ui_set_slider':
      case 'ui_set_input': {
        const id = s('ID', 'hud_title');
        let ui = this.uiElements.get(id);
        if (!ui) {
          ui = {
            id,
            visible: true,
            text: '',
            image: '',
            color: '#f1f5f9',
            opacity: 1,
            x: 24,
            y: 24,
            width: 180,
            height: 36,
            progress: null,
            buttonEnabled: true,
            sliderValue: null,
            inputValue: null,
          };
          this.uiElements.set(id, ui);
        }
        if (opcode === 'ui_show_element') ui.visible = true;
        else if (opcode === 'ui_hide_element') ui.visible = false;
        else if (opcode === 'ui_set_text') ui.text = s('TEXT', '');
        else if (opcode === 'ui_set_image') ui.image = s('SRC', '');
        else if (opcode === 'ui_set_color') ui.color = s('COLOR', '#f59e0b');
        else if (opcode === 'ui_set_opacity') ui.opacity = Math.max(0, Math.min(1, n('OPACITY', 1)));
        else if (opcode === 'ui_set_position') {
          ui.x = n('X', 24);
          ui.y = n('Y', 24);
        } else if (opcode === 'ui_set_size') {
          ui.width = Math.max(16, n('W', 180));
          ui.height = Math.max(16, n('H', 36));
        } else if (opcode === 'ui_set_progress') ui.progress = Math.max(0, Math.min(100, n('VALUE', 50)));
        else if (opcode === 'ui_enable_button') ui.buttonEnabled = true;
        else if (opcode === 'ui_disable_button') ui.buttonEnabled = false;
        else if (opcode === 'ui_set_slider') ui.sliderValue = n('VALUE', 50);
        else if (opcode === 'ui_set_input') ui.inputValue = s('VALUE', '');
        break;
      }
      case 'ui_open_menu':
        this.openMenus.add(s('MENU', 'pause_menu'));
        break;
      case 'ui_close_menu':
        this.openMenus.delete(s('MENU', 'pause_menu'));
        break;
      case 'ui_show_notification':
        this.activeNotification = s('TEXT', '');
        this.bridge.showBanner?.(this.activeNotification);
        break;
      case 'ui_display_dialogue':
        this.activeDialogue = { speaker: s('SPEAKER', 'Guide'), text: s('TEXT', '') };
        this.bridge.showBanner?.(`${this.activeDialogue.speaker}: ${this.activeDialogue.text}`);
        break;
      case 'ui_update_hud':
        this.hudReadouts[s('KEY', 'status')] = s('VALUE', '');
        break;
      case 'ui_set_cursor_visible':
        this.cursorVisible = b('VISIBLE');
        break;

      // ---------- 12. AUDIO ----------
      case 'audio_play_sound': {
        const snd = s('SOUND', 'jump');
        this.audio.playingSounds.set(snd, { paused: false, remaining: 0.35 });
        this.playProceduralTone(snd, 1);
        break;
      }
      case 'audio_stop_sound':
        this.audio.playingSounds.delete(s('SOUND', 'jump'));
        break;
      case 'audio_pause_sound': {
        const ch = this.audio.playingSounds.get(s('SOUND', 'jump'));
        if (ch) ch.paused = true;
        break;
      }
      case 'audio_resume_sound': {
        const ch = this.audio.playingSounds.get(s('SOUND', 'jump'));
        if (ch) ch.paused = false;
        break;
      }
      case 'audio_play_music':
        this.audio.activeMusic = s('TRACK', 'adventure');
        this.playProceduralTone('victory', 0.4);
        break;
      case 'audio_stop_music':
        this.audio.activeMusic = null;
        break;
      case 'audio_set_volume':
        this.audio.volume = Math.max(0, Math.min(1, n('VOL', 0.8)));
        break;
      case 'audio_change_volume':
        this.audio.volume = Math.max(0, Math.min(1, this.audio.volume + n('DELTA', 0.1)));
        break;
      case 'audio_fade_in':
        this.audio.fadeTargetVolume = 1.0;
        this.audio.fadeRate = Math.max(0.05, (1 - this.audio.volume) / Math.max(0.05, n('SEC', 1)));
        break;
      case 'audio_fade_out':
        this.audio.fadeTargetVolume = 0;
        this.audio.fadeRate = Math.max(0.05, this.audio.volume / Math.max(0.05, n('SEC', 1)));
        break;
      case 'audio_set_pitch':
        this.audio.pitch = Math.max(0.2, Math.min(3, n('PITCH', 1)));
        break;
      case 'audio_set_looping':
        this.audio.looping = b('LOOP');
        break;
      case 'audio_set_spatial':
        this.audio.spatial = b('ON');
        break;
      case 'audio_set_position':
        this.audio.position = [n('X', 32), n('Y', 12), n('Z', 32)];
        break;
      case 'audio_set_max_distance':
        this.audio.maxDistance = Math.max(1, n('DIST', 40));
        break;
      case 'audio_play_at_object': {
        const target = this.resolveTargetEntity(s('TARGET', 'self'), ent) ?? ent;
        const dist = Math.hypot(
          target.position[0] - this.camera.x,
          target.position[1] - this.camera.y,
          target.position[2] - this.camera.z
        );
        const atten = Math.max(0, 1 - dist / Math.max(1, this.audio.maxDistance));
        const snd = s('SOUND', 'explosion');
        this.audio.playingSounds.set(snd, { paused: false, remaining: 0.4 });
        this.playProceduralTone(snd, atten);
        break;
      }
      case 'audio_play_at_pos': {
        const dist = Math.hypot(n('X', 32) - this.camera.x, n('Y', 12) - this.camera.y, n('Z', 32) - this.camera.z);
        const atten = Math.max(0, 1 - dist / Math.max(1, this.audio.maxDistance));
        const snd = s('SOUND', 'coin');
        this.audio.playingSounds.set(snd, { paused: false, remaining: 0.35 });
        this.playProceduralTone(snd, atten);
        break;
      }
      case 'audio_mute':
        this.audio.muted = true;
        break;
      case 'audio_unmute':
        this.audio.muted = false;
        break;

      // ---------- 13. WORLD & VOXEL ----------
      case 'world_generate_world':
        this.bridge.rebuildWorld?.(s('PRESET', 'island'), this.scene.worldSeed);
        break;
      case 'world_generate_terrain':
        this.bridge.rebuildWorld?.('terrain', this.scene.worldSeed, n('AMP', 6));
        break;
      case 'world_set_seed':
        this.scene.worldSeed = Math.floor(n('SEED', 1337));
        this.rngSeed.value = this.scene.worldSeed;
        break;
      case 'world_load_chunk':
        this.scene.loadedChunks.add(`${Math.floor(n('CX', 0))},${Math.floor(n('CY', 0))},${Math.floor(n('CZ', 0))}`);
        break;
      case 'world_unload_chunk':
        this.scene.loadedChunks.delete(`${Math.floor(n('CX', 0))},${Math.floor(n('CY', 0))},${Math.floor(n('CZ', 0))}`);
        break;
      case 'world_set_voxel':
        this.bridge.setVoxel?.(Math.floor(n('X', 0)), Math.floor(n('Y', 0)), Math.floor(n('Z', 0)), Math.floor(n('MAT', 3)));
        break;
      case 'world_remove_voxel':
        this.bridge.setVoxel?.(Math.floor(n('X', 0)), Math.floor(n('Y', 0)), Math.floor(n('Z', 0)), 0);
        break;
      case 'world_damage_voxel':
        if (this.bridge.damageVoxel) {
          this.bridge.damageVoxel(Math.floor(n('X', 0)), Math.floor(n('Y', 0)), Math.floor(n('Z', 0)), n('DMG', 50));
        } else if (n('DMG', 50) >= 50) {
          this.bridge.setVoxel?.(Math.floor(n('X', 0)), Math.floor(n('Y', 0)), Math.floor(n('Z', 0)), 0);
        }
        break;
      case 'world_replace_voxel': {
        const fromId = Math.floor(n('FROM', 1));
        const toId = Math.floor(n('TO', 8));
        const r = Math.min(8, Math.max(1, Math.floor(n('RADIUS', 4))));
        const bx = Math.floor(ent.position[0]);
        const by = Math.floor(ent.position[1]);
        const bz = Math.floor(ent.position[2]);
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            for (let dz = -r; dz <= r; dz++) {
              if (this.bridge.getVoxel?.(bx + dx, by + dy, bz + dz) === fromId) {
                this.bridge.setVoxel?.(bx + dx, by + dy, bz + dz, toId);
              }
            }
          }
        }
        break;
      }
      case 'world_set_terrain_height': {
        const tx = Math.floor(n('X', 32));
        const tz = Math.floor(n('Z', 32));
        const ty = Math.max(1, Math.min(32, Math.floor(n('Y', 10))));
        for (let y = 1; y <= 32; y++) {
          this.bridge.setVoxel?.(tx, y, tz, y <= ty ? (y === ty ? 1 : 3) : 0);
        }
        break;
      }
      case 'world_create_structure':
        this.buildVoxelStructure(s('TYPE', 'tower'), n('X', ent.position[0]), n('Y', ent.position[1]), n('Z', ent.position[2]));
        break;
      case 'world_spawn_model':
        this.bridge.createEntity?.(s('MODEL', 'VoxelModel'), s('MODEL', ent.modelId), [n('X', 32), n('Y', 12), n('Z', 32)]);
        break;
      case 'world_destroy_model': {
        const target = this.resolveTargetEntity(s('TARGET', 'any'), ent);
        if (target) {
          this.dispatchEvent('event_when_destroyed', (_h, e) => e.id === target.id);
          target.active = false;
          this.bridge.destroyEntity?.(target.id);
        }
        break;
      }
      case 'world_explode_at':
        this.bridge.carveSphere?.(n('X', ent.position[0]), n('Y', ent.position[1]), n('Z', ent.position[2]), n('RADIUS', 4));
        this.bridge.spawnDebris?.(n('X', ent.position[0]), n('Y', ent.position[1]), n('Z', ent.position[2]), 18, 0xf97316);
        break;
      case 'world_set_water_level':
        this.scene.waterLevel = n('Y', 4);
        break;
      case 'world_modify_terrain': {
        const delta = Math.floor(n('DELTA', 2));
        const r = Math.min(6, Math.max(1, Math.floor(n('RADIUS', 3))));
        const bx = Math.floor(ent.position[0]);
        const by = Math.floor(ent.position[1]);
        const bz = Math.floor(ent.position[2]);
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) {
            if (delta > 0) {
              for (let k = 0; k < delta; k++) this.bridge.setVoxel?.(bx + dx, by + k, bz + dz, 1);
            } else {
              for (let k = 0; k < Math.abs(delta); k++) this.bridge.setVoxel?.(bx + dx, by - k, bz + dz, 0);
            }
          }
        }
        break;
      }
      case 'world_set_gravity':
        this.scene.worldGravity = n('GRAVITY', 24);
        this.bridge.setWorldGravity?.(this.scene.worldGravity);
        break;
      case 'world_set_time':
        this.scene.worldTimeHour = ((n('HOUR', 12) % 24) + 24) % 24;
        break;
      case 'world_set_weather':
        this.scene.weather = s('WEATHER', 'clear');
        break;

      // ---------- 14. VEHICLE ----------
      case 'veh_set_engine_power': {
        st.enginePower = Math.max(0, n('POWER', 18));
        this.syncVehicleBehaviorConfig(ent, 'maxSpeed', st.maxSpeed);
        break;
      }
      case 'veh_set_max_speed': {
        st.maxSpeed = Math.max(1, n('SPEED', 22));
        this.syncVehicleBehaviorConfig(ent, 'maxSpeed', st.maxSpeed);
        break;
      }
      case 'veh_set_steer_angle':
        st.steerAngle = Math.max(5, Math.min(80, n('DEG', 35)));
        break;
      case 'veh_set_steer_sens':
        st.steerSensitivity = Math.max(0.2, n('SENS', 2.4));
        this.syncVehicleBehaviorConfig(ent, 'steerSpeed', st.steerSensitivity);
        break;
      case 'veh_set_brake_power':
        st.brakePower = Math.max(0, n('BRAKE', 16));
        break;
      case 'veh_set_susp_stiffness':
        st.suspStiffness = Math.max(1, n('STIFF', 24));
        break;
      case 'veh_set_susp_damping':
        st.suspDamping = Math.max(0, n('DAMP', 4.5));
        break;
      case 'veh_apply_handbrake':
        st.handbrake = b('ON');
        if (st.handbrake) {
          ent.velocity[0] *= 0.2;
          ent.velocity[2] *= 0.2;
        }
        break;
      case 'veh_set_wheel_friction':
        st.wheelFriction = Math.max(0, n('FRIC', 0.85));
        break;
      case 'veh_set_wheel_traction':
        st.wheelTraction = Math.max(0, n('TRAC', 0.9));
        break;
      case 'veh_set_engine_enabled':
        st.engineEnabled = b('ON');
        break;
      case 'veh_apply_boost': {
        if (!st.engineEnabled) break;
        const boost = n('BOOST', 14);
        ent.velocity[0] += Math.sin(ent.rotationY) * boost;
        ent.velocity[2] += Math.cos(ent.rotationY) * boost;
        break;
      }
      case 'veh_reset': {
        ent.position[0] = ent.spawnPosition[0];
        ent.position[1] = ent.spawnPosition[1];
        ent.position[2] = ent.spawnPosition[2];
        ent.velocity[0] = 0;
        ent.velocity[1] = 0;
        ent.velocity[2] = 0;
        st.rotationX = 0;
        st.rotationZ = 0;
        break;
      }
      case 'veh_enter': {
        const target = this.resolveTargetEntity(s('TARGET', 'self'), ent) ?? ent;
        this.getEntityState(target).driverEntityId = ent.id;
        this.ensureBehavior(target, 'vehicle', true);
        this.camera.followEntityId = target.id;
        break;
      }
      case 'veh_exit': {
        st.driverEntityId = null;
        for (const otherState of this.extStates.values()) {
          if (otherState.driverEntityId === ent.id) {
            otherState.driverEntityId = null;
          }
        }
        break;
      }
      case 'veh_attach_controller':
        this.ensureBehavior(ent, 'vehicle', true);
        break;
      case 'veh_detach_controller':
        this.ensureBehavior(ent, 'vehicle', false);
        break;

      // ---------- 15. MULTIPLAYER (BroadcastChannel P2P + Explicit Sync) ----------
      case 'net_create_room':
      case 'net_join_room': {
        const room = s('ROOM', 'voxl-room-1');
        this.connectMultiplayerRoom(room);
        break;
      }
      case 'net_leave_room': {
        if (this.multiplayer.roomName) {
          this.postNetPacket({ type: 'leave', peer: this.multiplayer.localPlayerId });
        }
        this.multiplayer.roomName = null;
        this.multiplayer.connected = false;
        this.multiplayer.remotePlayers.clear();
        if (this.broadcastChannel) {
          try {
            this.broadcastChannel.close();
          } catch {
            // Ignore
          }
          this.broadcastChannel = null;
        }
        break;
      }
      case 'net_send_message': {
        const ch = s('CHANNEL', 'chat');
        const data = s('DATA', '');
        this.multiplayer.lastMessages[ch] = data;
        this.postNetPacket({ type: 'msg', channel: ch, data });
        break;
      }
      case 'net_broadcast_event': {
        const evt = s('EVENT', 'round_start');
        this.postNetPacket({ type: 'event', event: evt });
        this.broadcastMessage(evt);
        break;
      }
      case 'net_sync_variable': {
        // Explicit opt-in: only variables registered via net_sync_variable synchronize across network
        const vName = s('VAR', 'score');
        this.multiplayer.syncedVariableNames.add(vName);
        this.multiplayer.networkedVariables[vName] = this.variables[vName] ?? 0;
        this.postNetPacket({ type: 'var', key: vName, value: this.variables[vName] ?? 0 });
        break;
      }
      case 'net_sync_position': {
        this.multiplayer.networkObjects.set(ent.id, {
          id: ent.id,
          owner: st.networkOwner,
          pos: [...ent.position],
          rot: ent.rotationY,
        });
        this.postNetPacket({ type: 'pos', entityId: ent.id, pos: [...ent.position] });
        break;
      }
      case 'net_sync_rotation': {
        const existing = this.multiplayer.networkObjects.get(ent.id);
        this.multiplayer.networkObjects.set(ent.id, {
          id: ent.id,
          owner: st.networkOwner,
          pos: existing ? existing.pos : [...ent.position],
          rot: ent.rotationY,
        });
        this.postNetPacket({ type: 'rot', entityId: ent.id, rot: ent.rotationY });
        break;
      }
      case 'net_spawn_object': {
        const name = s('NAME', 'net_crate');
        const pos: [number, number, number] = [n('X', 32), n('Y', 12), n('Z', 32)];
        const created = this.bridge.createEntity?.(name, ent.modelId, pos);
        const objId = created?.id ?? name;
        this.multiplayer.networkObjects.set(objId, { id: objId, owner: this.multiplayer.localPlayerId, pos, rot: 0 });
        this.postNetPacket({ type: 'spawn', id: objId, name, pos });
        break;
      }
      case 'net_destroy_object': {
        const id = s('ID', 'net_crate');
        this.multiplayer.networkObjects.delete(id);
        this.bridge.destroyEntity?.(id);
        this.postNetPacket({ type: 'destroy', id });
        break;
      }
      case 'net_set_ownership': {
        st.networkOwner = s('PEER', this.multiplayer.localPlayerId);
        break;
      }
      case 'net_transfer_ownership': {
        st.networkOwner = s('PEER', 'peer_2');
        this.postNetPacket({ type: 'owner', entityId: ent.id, owner: st.networkOwner });
        break;
      }
      case 'net_disconnect_player': {
        const peer = s('PEER', '');
        if (this.multiplayer.remotePlayers.delete(peer)) {
          this.dispatchEvent('event_when_player_leaves');
        }
        break;
      }

      // ---------- 16. GAME & SCENE ----------
      case 'scene_load':
      case 'scene_change':
        this.scene.currentScene = s('SCENE', 'level_1');
        break;
      case 'scene_reload':
      case 'scene_restart_game':
      case 'scene_reset_game':
        this.resetPlaySession();
        this.bridge.restartGame?.();
        break;
      case 'scene_pause_game':
        this.scene.paused = true;
        break;
      case 'scene_resume_game':
        this.scene.paused = false;
        break;
      case 'scene_set_time_scale':
        this.scene.timeScale = Math.max(0, Math.min(4, n('SCALE', 1)));
        break;
      case 'scene_set_spawn_point':
        this.scene.spawnPoint = [n('X', 32), n('Y', 12), n('Z', 32)];
        break;
      case 'scene_set_checkpoint':
        this.scene.checkpoint = [n('X', 32), n('Y', 12), n('Z', 32)];
        break;
      case 'scene_respawn_player': {
        const player = this.bridge.getEntities().find((e) => e.tag === 'player') ?? ent;
        player.position[0] = this.scene.checkpoint[0];
        player.position[1] = this.scene.checkpoint[1];
        player.position[2] = this.scene.checkpoint[2];
        player.velocity = [0, 0, 0];
        player.hp = player.maxHp;
        break;
      }
      case 'scene_set_game_mode':
        this.scene.gameMode = s('MODE', 'adventure');
        break;
      case 'scene_save_game':
        this.bridge.saveGameSlot?.(s('SLOT', 'quicksave'));
        break;
      case 'scene_load_game':
        this.bridge.loadGameSlot?.(s('SLOT', 'quicksave'));
        break;
      case 'scene_game_over':
        this.scene.gameOverReason = s('REASON', 'Game Over');
        this.scene.paused = true;
        this.bridge.showBanner?.(`GAME OVER — ${this.scene.gameOverReason}`);
        break;
      case 'scene_victory':
        this.scene.victoryMessage = s('MESSAGE', 'You Win!');
        this.bridge.showBanner?.(`VICTORY — ${this.scene.victoryMessage}`);
        break;
      case 'scene_change_level':
        this.scene.levelNumber = Math.max(1, Math.floor(n('LEVEL', 2)));
        this.scene.currentScene = `level_${this.scene.levelNumber}`;
        break;

      // ---------- 17. INPUT ----------
      case 'input_set_mapping':
        this.input.actionMappings.set(s('ACTION', 'Jump'), s('KEY', 'SPACE').toUpperCase());
        break;
      case 'input_set_enabled':
        this.input.enabled = b('ON');
        break;

      // ---------- 18. ADVANCED AI ----------
      case 'ai_move_towards': {
        const target = this.resolveTargetEntity(s('TARGET', 'any'), ent);
        st.aiTargetId = target?.id ?? null;
        st.aiMode = 'moveTowards';
        st.aiSpeed = Math.max(0.1, n('SPEED', 5));
        break;
      }
      case 'ai_follow_object': {
        const target = this.resolveTargetEntity(s('TARGET', 'any'), ent);
        st.aiTargetId = target?.id ?? null;
        st.aiMode = 'follow';
        st.aiKeepDist = Math.max(0.5, n('DIST', 3));
        break;
      }
      case 'ai_flee_from': {
        const target = this.resolveTargetEntity(s('TARGET', 'any'), ent);
        st.aiTargetId = target?.id ?? null;
        st.aiMode = 'flee';
        st.aiSpeed = Math.max(0.1, n('SPEED', 6));
        break;
      }
      case 'ai_patrol_points': {
        st.aiPatrolA = [n('X1', 24), ent.position[1], n('Z1', 24)];
        st.aiPatrolB = [n('X2', 40), ent.position[1], n('Z2', 40)];
        st.aiSpeed = Math.max(0.1, n('SPEED', 4));
        st.aiMode = 'patrol';
        break;
      }
      case 'ai_set_target': {
        const target = this.resolveTargetEntity(s('TARGET', 'any'), ent);
        st.aiTargetId = target?.id ?? null;
        break;
      }
      case 'ai_clear_target': {
        st.aiTargetId = null;
        st.aiMode = 'idle';
        break;
      }
      case 'ai_look_at_target': {
        if (st.aiTargetId) {
          const target = this.bridge.getEntities().find((e) => e.id === st.aiTargetId && e.active);
          if (target) {
            ent.rotationY = Math.atan2(target.position[0] - ent.position[0], target.position[2] - ent.position[2]);
          }
        }
        break;
      }
      case 'ai_move_to_pos': {
        st.aiMoveTarget = [n('X', 32), n('Y', ent.position[1]), n('Z', 32)];
        st.aiSpeed = Math.max(0.1, n('SPEED', 5));
        st.aiMode = 'moveToPos';
        break;
      }
      case 'ai_set_state':
      case 'ai_switch_state':
        st.aiState = s('STATE', 'patrol');
        break;
      case 'ai_wait_for_target':
        st.aiMode = 'waitForTarget';
        st.aiKeepDist = Math.max(1, n('DIST', 10));
        break;
      case 'ai_attack_target': {
        if (st.aiTargetId) {
          const target = this.bridge.getEntities().find((e) => e.id === st.aiTargetId && e.active);
          if (target) target.hp = Math.max(0, target.hp - Math.max(0, n('DMG', 10)));
        }
        break;
      }
      case 'ai_take_cover': {
        const threat = this.resolveTargetEntity(s('TARGET', 'any'), ent);
        if (threat) {
          st.aiTargetId = threat.id;
          st.aiMode = 'flee';
          st.aiState = 'cover';
          st.aiSpeed = 5.5;
        }
        break;
      }
      case 'ai_random_movement': {
        const r = Math.max(1, n('RADIUS', 6));
        const angle = Math.random() * Math.PI * 2;
        st.aiMoveTarget = [ent.position[0] + Math.cos(angle) * r, ent.position[1], ent.position[2] + Math.sin(angle) * r];
        st.aiSpeed = Math.max(0.5, n('SPEED', 3.5));
        st.aiMode = 'moveToPos';
        break;
      }

      // ---------- 19. PARTICLES & EFFECTS ----------
      case 'vfx_spawn_particles': {
        const count = Math.min(80, Math.max(1, Math.floor(n('COUNT', this.particleDefaults.count))));
        for (let k = 0; k < count; k++) {
          this.spawnSingleParticle(
            ent.position,
            this.particleDefaults.color,
            this.particleDefaults.speed,
            this.particleDefaults.lifetime,
            this.particleDefaults.size,
            this.particleDefaults.gravity
          );
        }
        break;
      }
      case 'vfx_destroy_particles':
        this.particles = [];
        this.emitters = [];
        break;
      case 'vfx_set_count':
        this.particleDefaults.count = Math.max(1, Math.floor(n('COUNT', 16)));
        break;
      case 'vfx_set_lifetime':
        this.particleDefaults.lifetime = Math.max(0.05, n('SEC', 1));
        break;
      case 'vfx_set_velocity':
        this.particleDefaults.speed = Math.max(0, n('SPEED', 6));
        break;
      case 'vfx_set_size':
        this.particleDefaults.size = Math.max(0.05, n('SIZE', 0.25));
        break;
      case 'vfx_set_color':
        this.particleDefaults.color = s('COLOR', '#f59e0b');
        break;
      case 'vfx_set_gravity':
        this.particleDefaults.gravity = n('GRAV', -14);
        break;
      case 'vfx_set_emission_rate':
        this.particleDefaults.emissionRate = Math.max(0, n('RATE', 12));
        break;
      case 'vfx_create_explosion': {
        const cnt = Math.min(48, Math.round(16 * Math.max(0.5, n('SCALE', 1.5))));
        for (let k = 0; k < cnt; k++) this.spawnSingleParticle(ent.position, '#f97316', 9, 0.9, 0.35, -12);
        this.bridge.spawnDebris?.(ent.position[0], ent.position[1] + 0.6, ent.position[2], cnt, 0xf97316);
        break;
      }
      case 'vfx_create_smoke': {
        const cnt = Math.min(40, Math.max(1, Math.floor(n('COUNT', 12))));
        for (let k = 0; k < cnt; k++) this.spawnSingleParticle(ent.position, '#94a3b8', 2.5, 1.6, 0.45, 2.5);
        break;
      }
      case 'vfx_create_sparks': {
        const cnt = Math.min(40, Math.max(1, Math.floor(n('COUNT', 16))));
        for (let k = 0; k < cnt; k++) this.spawnSingleParticle(ent.position, '#fde047', 10, 0.6, 0.16, -18);
        break;
      }
      case 'vfx_create_dust': {
        const cnt = Math.min(40, Math.max(1, Math.floor(n('COUNT', 10))));
        for (let k = 0; k < cnt; k++) this.spawnSingleParticle(ent.position, '#d6b48c', 3, 1.0, 0.3, -4);
        break;
      }
      case 'vfx_create_splash': {
        const cnt = Math.min(40, Math.max(1, Math.floor(n('COUNT', 14))));
        for (let k = 0; k < cnt; k++) this.spawnSingleParticle(ent.position, '#38bdf8', 7, 0.85, 0.22, -16);
        break;
      }
      case 'vfx_create_trail': {
        this.emitters.push({
          id: `trail_${ent.id}_${Date.now()}`,
          entityId: ent.id,
          type: 'trail',
          rate: Math.max(4, this.particleDefaults.emissionRate),
          accumulator: 0,
          color: s('COLOR', '#38bdf8'),
          size: 0.2,
          speed: 0.8,
          lifetime: 0.6,
          gravity: 0,
        });
        break;
      }
      case 'vfx_attach_effect': {
        const target = this.resolveTargetEntity(s('TARGET', 'self'), ent) ?? ent;
        this.emitters.push({
          id: `em_${target.id}_${Date.now()}`,
          entityId: target.id,
          type: s('TYPE', 'sparks'),
          rate: Math.max(2, this.particleDefaults.emissionRate),
          accumulator: 0,
          color: this.particleDefaults.color,
          size: this.particleDefaults.size,
          speed: this.particleDefaults.speed,
          lifetime: this.particleDefaults.lifetime,
          gravity: this.particleDefaults.gravity,
        });
        break;
      }

      // ---------- 20. DEBUGGING & DEVELOPER ----------
      case 'dbg_print':
        this.pushDebugLog('info', s('MSG', ''));
        break;
      case 'dbg_warn':
        this.pushDebugLog('warn', s('MSG', ''));
        break;
      case 'dbg_error':
        this.pushDebugLog('error', s('MSG', ''));
        break;
      case 'dbg_draw_line':
        this.debugShapes.push({
          kind: 'line',
          a: parseVec3(args.A, ent.position),
          b: parseVec3(args.B, [ent.position[0], ent.position[1] + 4, ent.position[2]]),
          size: 1,
          color: s('COLOR', '#22c55e'),
          ttl: 2.0,
        });
        break;
      case 'dbg_draw_sphere':
        this.debugShapes.push({
          kind: 'sphere',
          a: [...ent.position],
          size: Math.max(0.2, n('RADIUS', 2)),
          color: s('COLOR', '#38bdf8'),
          ttl: 2.0,
        });
        break;
      case 'dbg_draw_box':
        this.debugShapes.push({
          kind: 'box',
          a: [...ent.position],
          size: Math.max(0.2, n('SIZE', 2)),
          color: s('COLOR', '#f59e0b'),
          ttl: 2.0,
        });
        break;
      case 'dbg_show_fps':
        this.debugOverlays.fps = b('ON');
        break;
      case 'dbg_show_pos':
        this.debugOverlays.pos = b('ON');
        break;
      case 'dbg_show_vel':
        this.debugOverlays.vel = b('ON');
        break;
      case 'dbg_show_colliders':
        this.debugOverlays.colliders = b('ON');
        break;
      case 'dbg_set_mode':
        this.debugMode = b('ON');
        break;
      case 'dbg_assert':
        if (!b('CONDITION')) {
          this.pushDebugLog('assert', `ASSERT FAILED: ${s('MSG', 'Condition false')}`);
        }
        break;
      case 'dbg_start_profiler':
        this.profilerStarts.set(s('LABEL', 'block'), performance.now());
        break;
      case 'dbg_stop_profiler': {
        const label = s('LABEL', 'block');
        const start = this.profilerStarts.get(label);
        if (start !== undefined) {
          this.profilerResults[label] = Math.max(0, performance.now() - start);
          this.profilerStarts.delete(label);
        }
        break;
      }
      case 'dbg_breakpoint':
        this.pushDebugLog('breakpoint', `BREAKPOINT [${s('LABEL', 'bp')}] @ ${ent.name}`);
        if (this.debugMode) this.scene.paused = true;
        break;
      case 'dbg_watch_var':
        this.watchedVariables.add(s('VAR', 'score'));
        break;

      // ---------- 21. OBJECT MANAGEMENT ----------
      case 'obj_create': {
        const created = this.bridge.createEntity?.(s('NAME', 'NewCrate'), ent.modelId, [n('X', 32), n('Y', 12), n('Z', 32)]);
        if (created) this.dispatchEvent('event_when_spawn', (_h, e) => e.id === created.id);
        break;
      }
      case 'obj_duplicate': {
        const target = this.resolveTargetEntity(s('TARGET', 'self'), ent) ?? ent;
        const dup = this.bridge.spawnEntityClone?.(target, `${target.name} Copy`, [
          target.position[0] + 2,
          target.position[1],
          target.position[2] + 2,
        ]);
        if (dup) this.dispatchEvent('event_when_spawn', (_h, e) => e.id === dup.id);
        break;
      }
      case 'obj_destroy': {
        const target = this.resolveTargetEntity(s('TARGET', 'any'), ent);
        if (target) {
          this.dispatchEvent('event_when_destroyed', (_h, e) => e.id === target.id);
          target.active = false;
          this.bridge.destroyEntity?.(target.id);
        }
        break;
      }
      case 'obj_set_tag': {
        const t = s('TAG', 'prop') as RuntimeEntityLike['tag'];
        if (['player', 'enemy', 'collectible', 'prop'].includes(t)) ent.tag = t;
        break;
      }
      case 'obj_toggle_component': {
        const comp = s('COMP', 'vehicle');
        const on = b('ON');
        const beh = ent.behaviors.find((x) => x.type === comp);
        if (beh) beh.enabled = on;
        if (!st.customComponents[comp]) st.customComponents[comp] = { enabled: on, data: {} };
        else st.customComponents[comp].enabled = on;
        break;
      }
      case 'obj_add_component': {
        const comp = s('COMP', 'patrol');
        this.ensureBehavior(ent, comp, true);
        st.customComponents[comp] = { enabled: true, data: {} };
        break;
      }
      case 'obj_remove_component': {
        const comp = s('COMP', 'patrol');
        ent.behaviors = ent.behaviors.filter((x) => x.type !== comp);
        delete st.customComponents[comp];
        break;
      }

      // ---------- 22. CUSTOM FUNCTIONS & REUSABLE BEHAVIOURS ----------
      case 'fn_call_block': {
        this.invokeCustomBlock(s('NAME', 'superJump'));
        break;
      }
      case 'fn_pass_param':
        this.customParams[s('KEY', 'power')] = args.VALUE ?? '';
        break;
      case 'fn_set_default_param': {
        const key = s('KEY', 'power');
        this.defaultParams[key] = args.VALUE ?? '';
        if (this.customParams[key] === undefined) this.customParams[key] = args.VALUE ?? '';
        break;
      }
      case 'fn_create_behaviour': {
        const name = s('NAME', 'BouncyProp');
        this.reusableBehaviours.set(name, { name });
        break;
      }
      case 'fn_attach_behaviour': {
        const name = s('NAME', 'BouncyProp');
        const target = this.resolveTargetEntity(s('TARGET', 'self'), ent) ?? ent;
        this.getEntityState(target).attachedBehaviours.add(name);
        break;
      }
      case 'fn_remove_behaviour': {
        const name = s('NAME', 'BouncyProp');
        const target = this.resolveTargetEntity(s('TARGET', 'self'), ent) ?? ent;
        this.getEntityState(target).attachedBehaviours.delete(name);
        break;
      }
      case 'fn_inherit_behaviour': {
        const child = s('CHILD', 'SuperBouncy');
        const parent = s('PARENT', 'BouncyProp');
        this.reusableBehaviours.set(child, { name: child, parent });
        break;
      }

      // ---------- 23. TIMELINES & SEQUENCES ----------
      case 'tl_start': {
        const name = s('NAME', 'intro_cutscene');
        const tl = this.getOrCreateTimeline(name, 3.0);
        tl.elapsed = 0;
        tl.running = true;
        tl.paused = false;
        tl.cues.forEach((c) => {
          c.fired = false;
        });
        break;
      }
      case 'tl_stop': {
        const tl = this.timelines.get(s('NAME', 'intro_cutscene'));
        if (tl) {
          tl.running = false;
          tl.paused = false;
          tl.elapsed = 0;
        }
        break;
      }
      case 'tl_pause': {
        const tl = this.timelines.get(s('NAME', 'intro_cutscene'));
        if (tl) tl.paused = true;
        break;
      }
      case 'tl_add_event': {
        const tl = this.getOrCreateTimeline(s('NAME', 'intro_cutscene'), Math.max(2, n('SEC', 1.5) + 0.5));
        tl.cues.push({ time: Math.max(0, n('SEC', 1.5)), event: s('EVENT', 'cue'), fired: false });
        if (n('SEC', 1.5) >= tl.duration) tl.duration = n('SEC', 1.5) + 0.5;
        break;
      }
      case 'tl_play_sequence': {
        const name = s('SEQ', 'victory_pan');
        const tl = this.getOrCreateTimeline(name, Math.max(0.1, n('DUR', 2.0)));
        tl.duration = Math.max(0.1, n('DUR', 2.0));
        tl.elapsed = 0;
        tl.running = true;
        tl.paused = false;
        break;
      }
      case 'tl_set_speed': {
        const tl = this.getOrCreateTimeline(s('SEQ', 'victory_pan'), 2.0);
        tl.speed = Math.max(0.1, n('SPEED', 1.5));
        break;
      }
      case 'tl_loop_sequence': {
        const tl = this.getOrCreateTimeline(s('SEQ', 'victory_pan'), 2.0);
        tl.loop = b('LOOP');
        break;
      }

      // ---------- 24. RANDOMISATION & PROCEDURAL GENERATION ----------
      case 'proc_spawn_around': {
        const src = this.resolveTargetEntity(s('TARGET', 'self'), ent) ?? ent;
        const angle = seededRandom(this.rngSeed) * Math.PI * 2;
        const dist = Math.max(1, n('DIST', 6));
        const px = n('X', 32) + Math.cos(angle) * dist;
        const pz = n('Z', 32) + Math.sin(angle) * dist;
        this.bridge.spawnEntityClone?.(src, `${src.name} Spawn`, [px, src.position[1], pz]);
        break;
      }
      case 'proc_spawn_in_radius': {
        const src = this.resolveTargetEntity(s('TARGET', 'self'), ent) ?? ent;
        const count = Math.min(20, Math.max(1, Math.floor(n('COUNT', 3))));
        const radius = Math.max(1, n('RADIUS', 8));
        for (let k = 0; k < count; k++) {
          const angle = seededRandom(this.rngSeed) * Math.PI * 2;
          const dist = Math.sqrt(seededRandom(this.rngSeed)) * radius;
          this.bridge.spawnEntityClone?.(src, `${src.name} #${k + 1}`, [
            ent.position[0] + Math.cos(angle) * dist,
            ent.position[1],
            ent.position[2] + Math.sin(angle) * dist,
          ]);
        }
        break;
      }
      case 'proc_random_path': {
        const steps = Math.min(48, Math.max(2, Math.floor(n('STEPS', 12))));
        const mat = Math.floor(n('MAT', 8));
        let cx = Math.floor(ent.position[0]);
        const cy = Math.max(1, Math.floor(ent.position[1]) - 1);
        let cz = Math.floor(ent.position[2]);
        for (let k = 0; k < steps; k++) {
          this.bridge.setVoxel?.(cx, cy, cz, mat);
          const dir = Math.floor(seededRandom(this.rngSeed) * 4);
          if (dir === 0) cx++;
          else if (dir === 1) cx--;
          else if (dir === 2) cz++;
          else cz--;
        }
        break;
      }
      case 'proc_structure': {
        this.rngSeed.value = Math.floor(n('SEED', 42));
        this.buildVoxelStructure(s('TYPE', 'tower'), ent.position[0] + 4, ent.position[1], ent.position[2] + 4);
        break;
      }
      case 'proc_terrain_seed': {
        this.scene.worldSeed = Math.floor(n('SEED', 2026));
        this.rngSeed.value = this.scene.worldSeed;
        this.bridge.rebuildWorld?.('terrain', this.scene.worldSeed, n('AMP', 6));
        break;
      }
    }

    this.bridge.syncVisuals?.();
  }

  public evaluateBlock(ent: RuntimeEntityLike, opcode: string, args: Record<string, unknown>): unknown {
    const st = this.getEntityState(ent);
    const n = (k: string, def = 0) => {
      const v = Number(args[k]);
      return Number.isFinite(v) ? v : def;
    };
    const s = (k: string, def = '') => String(args[k] ?? def);

    switch (opcode) {
      // ---------- 1. MOTION ----------
      case 'motion_get_distance':
      case 'sensing_distance_to_object': {
        const target = this.resolveTargetEntity(s('TARGET', 'any'), ent);
        if (!target) return 9999;
        return Math.hypot(
          target.position[0] - ent.position[0],
          target.position[1] - ent.position[1],
          target.position[2] - ent.position[2]
        );
      }

      // ---------- 4. SENSING ----------
      case 'sensing_touching_object': {
        const targetSpec = s('TARGET', 'any');
        const all = this.bridge.getEntities();
        for (let i = 0; i < all.length; i++) {
          const o = all[i];
          if (!o.active || o.id === ent.id) continue;
          if (!doesCollisionTargetMatch(targetSpec, o)) continue;
          const minR = ent.collisionRadius + o.collisionRadius;
          const d = Math.hypot(o.position[0] - ent.position[0], o.position[1] - ent.position[1], o.position[2] - ent.position[2]);
          if (d <= minR) return true;
        }
        return false;
      }
      case 'sensing_touching_water': {
        const v = this.bridge.getVoxel?.(Math.floor(ent.position[0]), Math.floor(ent.position[1]), Math.floor(ent.position[2])) ?? 0;
        return v === 7 || ent.position[1] <= this.scene.waterLevel;
      }
      case 'sensing_touching_wall': {
        const bx = Math.floor(ent.position[0]);
        const by = Math.floor(ent.position[1] + 0.5);
        const bz = Math.floor(ent.position[2]);
        const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        return offsets.some(([dx, dz]) => {
          const id = this.bridge.getVoxel?.(bx + dx, by, bz + dz) ?? 0;
          return id !== 0 && id !== 7;
        });
      }
      case 'sensing_is_visible':
        return st.visible;
      case 'sensing_direction_to_object': {
        const target = this.resolveTargetEntity(s('TARGET', 'any'), ent);
        if (!target) return 0;
        return (Math.atan2(target.position[0] - ent.position[0], target.position[2] - ent.position[2]) * 180) / Math.PI;
      }
      case 'sensing_raycast': {
        const maxD = Math.max(1, n('DIST', 32));
        const yaw = ent.rotationY || 0;
        const dx = Math.sin(yaw);
        const dz = Math.cos(yaw);
        for (let step = 0.5; step <= maxD; step += 0.5) {
          const id = this.bridge.getVoxel?.(
            Math.floor(ent.position[0] + dx * step),
            Math.floor(ent.position[1] + 0.8),
            Math.floor(ent.position[2] + dz * step)
          ) ?? 0;
          if (id !== 0 && id !== 7) return step;
        }
        return maxD;
      }
      case 'sensing_sphere_cast': {
        const r = Math.max(0.2, n('RADIUS', 3));
        const all = this.bridge.getEntities();
        for (let i = 0; i < all.length; i++) {
          const o = all[i];
          if (!o.active || o.id === ent.id) continue;
          const d = Math.hypot(o.position[0] - ent.position[0], o.position[1] - ent.position[1], o.position[2] - ent.position[2]);
          if (d <= r + o.collisionRadius) return true;
        }
        return false;
      }
      case 'sensing_mouse_pos':
      case 'input_mouse_xy':
        return s('AXIS', 'X') === 'Y' ? this.input.mouseY : this.input.mouseX;
      case 'sensing_camera_pos': {
        const ax = s('AXIS', 'X');
        return ax === 'Y' ? this.camera.y : ax === 'Z' ? this.camera.z : this.camera.x;
      }
      case 'sensing_camera_dir': {
        const yawRad = (this.camera.yaw * Math.PI) / 180;
        const pitchRad = (this.camera.pitch * Math.PI) / 180;
        const ax = s('AXIS', 'X');
        if (ax === 'Y') return -Math.sin(pitchRad);
        if (ax === 'Z') return -Math.cos(yawRad) * Math.cos(pitchRad);
        return -Math.sin(yawRad) * Math.cos(pitchRad);
      }
      case 'sensing_key_state':
      case 'input_key_held':
        return this.input.enabled && this.isKeyInSet(this.input.keysDown, s('KEY', 'SPACE'));
      case 'sensing_mouse_btn_state':
      case 'input_mouse_btn':
        return this.input.enabled && this.input.mouseButtons.has(s('BUTTON', 'left').toLowerCase());
      case 'sensing_get_velocity':
      case 'physics_get_velocity': {
        const ax = s('AXIS', 'Y');
        return ax === 'X' ? ent.velocity[0] : ax === 'Z' ? ent.velocity[2] : ent.velocity[1];
      }
      case 'sensing_get_speed':
        return Math.hypot(ent.velocity[0], ent.velocity[1], ent.velocity[2]);
      case 'sensing_get_acceleration':
        return st.acceleration;
      case 'sensing_get_health':
        return ent.hp;
      case 'sensing_get_collision_normal': {
        const ax = s('AXIS', 'Y');
        return ax === 'X' ? st.lastCollisionNormal[0] : ax === 'Z' ? st.lastCollisionNormal[2] : st.lastCollisionNormal[1];
      }
      case 'sensing_get_surface_material':
        return this.bridge.getVoxel?.(Math.floor(ent.position[0]), Math.floor(ent.position[1] - 0.6), Math.floor(ent.position[2])) ?? 0;
      case 'sensing_get_game_time':
        return this.elapsedTime;

      // ---------- 5. PHYSICS ----------
      case 'physics_get_kinetic_energy': {
        const v2 = ent.velocity[0] ** 2 + ent.velocity[1] ** 2 + ent.velocity[2] ** 2;
        return 0.5 * st.mass * v2;
      }

      // ---------- 6. VARIABLES & DATA ----------
      case 'data_get_var': {
        const val = this.variables[s('NAME', 'myVar')];
        return val === undefined ? '' : val;
      }
      case 'data_list_get': {
        const arr = this.lists[s('LIST', 'inventory')];
        const idx = Math.floor(n('INDEX', 0));
        return arr && idx >= 0 && idx < arr.length ? arr[idx] : '';
      }
      case 'data_list_contains': {
        const arr = this.lists[s('LIST', 'inventory')];
        const target = String(args.ITEM ?? '');
        return Boolean(arr && arr.some((x) => String(x) === target));
      }
      case 'data_list_length': {
        const arr = this.lists[s('LIST', 'inventory')];
        return arr ? arr.length : 0;
      }
      case 'data_random_number': {
        const lo = n('MIN', 1);
        const hi = n('MAX', 100);
        return lo + Math.random() * (hi - lo);
      }

      // ---------- 9. ANIMATION ----------
      case 'anim_get_current':
        return ent.animClipName || 'none';
      case 'anim_get_duration':
        return st.animDuration / Math.max(0.05, ent.animSpeed ?? 1);

      // ---------- 10. CAMERA ----------
      case 'cam_screen_to_world': {
        const nx = (n('SX', 720) / 1440) * 2 - 1;
        const ny = -(n('SY', 450) / 900) * 2 + 1;
        return `${(this.camera.x + nx * 10).toFixed(2)},${(this.camera.y + ny * 6).toFixed(2)},${(this.camera.z - 10).toFixed(2)}`;
      }
      case 'cam_world_to_screen': {
        const sx = 720 + (n('WX', 32) - this.camera.x) * 18;
        const sy = 450 - (n('WY', 12) - this.camera.y) * 18;
        return `${Math.round(sx)},${Math.round(sy)}`;
      }

      // ---------- 13. WORLD & VOXEL ----------
      case 'world_get_voxel':
      case 'world_get_voxel_mat':
        return this.bridge.getVoxel?.(Math.floor(n('X', 32)), Math.floor(n('Y', 8)), Math.floor(n('Z', 32))) ?? 0;
      case 'world_get_terrain_height': {
        const tx = Math.floor(n('X', 32));
        const tz = Math.floor(n('Z', 32));
        for (let y = 32; y >= 0; y--) {
          const id = this.bridge.getVoxel?.(tx, y, tz) ?? 0;
          if (id !== 0 && id !== 7) return y + 1;
        }
        return 0;
      }
      case 'world_detect_surface': {
        const tx = Math.floor(n('X', 32));
        const tz = Math.floor(n('Z', 32));
        for (let y = 32; y >= 0; y--) {
          const id = this.bridge.getVoxel?.(tx, y, tz) ?? 0;
          if (id !== 0 && id !== 7) return true;
        }
        return false;
      }
      case 'world_get_chunk_coords':
        return `${Math.floor(n('X', 0) / 16)},${Math.floor(n('Y', 0) / 16)},${Math.floor(n('Z', 0) / 16)}`;

      // ---------- 14. VEHICLE ----------
      case 'veh_get_wheel_speed':
        return Math.hypot(ent.velocity[0], ent.velocity[2]) * 3.2;
      case 'veh_get_rpm': {
        if (!st.engineEnabled) return 0;
        const spd = Math.hypot(ent.velocity[0], ent.velocity[2]);
        return Math.round(850 + (spd / Math.max(1, st.maxSpeed)) * 6400);
      }
      case 'veh_get_speed':
        return Math.hypot(ent.velocity[0], ent.velocity[2]);
      case 'veh_get_direction':
        return ((ent.rotationY * 180) / Math.PI + 360) % 360;
      case 'veh_get_grounded':
        return Boolean(ent.grounded);

      // ---------- 15. MULTIPLAYER ----------
      case 'net_get_player_count':
        return (this.multiplayer.connected ? 1 : 0) + this.multiplayer.remotePlayers.size;
      case 'net_get_local_player':
        return this.multiplayer.localPlayerId;
      case 'net_get_remote_players':
        return Array.from(this.multiplayer.remotePlayers).join(',');
      case 'net_receive_message':
        return this.multiplayer.lastMessages[s('CHANNEL', 'chat')] ?? '';
      case 'net_check_connection':
        return this.multiplayer.connected;
      case 'net_get_ping':
        return this.multiplayer.connected ? this.multiplayer.pingMs : 0;

      // ---------- 16. GAME & SCENE ----------
      case 'scene_get_dt':
        return this.lastDt;
      case 'scene_get_fps':
        return this.scene.fps;
      case 'scene_get_current':
        return this.scene.currentScene;

      // ---------- 17. INPUT ----------
      case 'input_key_pressed':
        return this.input.enabled && this.isKeyInSet(this.input.keysPressed, s('KEY', 'SPACE'));
      case 'input_key_released':
        return this.input.enabled && this.isKeyInSet(this.input.keysReleased, s('KEY', 'SPACE'));
      case 'input_mouse_move':
        return s('AXIS', 'X') === 'Y' ? this.input.mouseDY : this.input.mouseDX;
      case 'input_mouse_wheel':
        return this.input.mouseWheel;
      case 'input_gamepad_axis': {
        const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
        const pad = pads?.[0];
        return pad?.axes[Math.floor(n('AXIS', 0))] ?? 0;
      }
      case 'input_gamepad_btn': {
        const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
        const pad = pads?.[0];
        return Boolean(pad?.buttons[Math.floor(n('BTN', 0))]?.pressed);
      }
      case 'input_touch_pos':
        return s('AXIS', 'X') === 'Y' ? this.input.touchY : this.input.touchX;
      case 'input_screen_touched':
        return this.input.screenTouched;
      case 'input_get_action': {
        const key = this.input.actionMappings.get(s('ACTION', 'Jump')) ?? 'SPACE';
        return this.input.enabled && this.isKeyInSet(this.input.keysDown, key);
      }

      // ---------- 18. ADVANCED AI ----------
      case 'ai_find_nearest_object': {
        const all = this.bridge.getEntities();
        let bestId = '';
        let bestD = Infinity;
        for (let i = 0; i < all.length; i++) {
          const o = all[i];
          if (!o.active || o.id === ent.id) continue;
          const d = Math.hypot(o.position[0] - ent.position[0], o.position[1] - ent.position[1], o.position[2] - ent.position[2]);
          if (d < bestD) {
            bestD = d;
            bestId = `entity:${o.id}`;
          }
        }
        return bestId;
      }
      case 'ai_find_nearest_enemy': {
        const all = this.bridge.getEntities();
        let bestId = '';
        let bestD = Infinity;
        for (let i = 0; i < all.length; i++) {
          const o = all[i];
          if (!o.active || o.id === ent.id || o.tag !== 'enemy') continue;
          const d = Math.hypot(o.position[0] - ent.position[0], o.position[1] - ent.position[1], o.position[2] - ent.position[2]);
          if (d < bestD) {
            bestD = d;
            bestId = `entity:${o.id}`;
          }
        }
        return bestId;
      }
      case 'ai_detect_obstacles': {
        const dist = Number(this.evaluateBlock(ent, 'sensing_raycast', { DIST: n('DIST', 3.5) }));
        return dist < n('DIST', 3.5);
      }
      case 'ai_choose_waypoint': {
        const r = Math.max(1, n('RADIUS', 10));
        const a = Math.random() * Math.PI * 2;
        return `${(ent.position[0] + Math.cos(a) * r).toFixed(1)},${ent.position[1].toFixed(1)},${(ent.position[2] + Math.sin(a) * r).toFixed(1)}`;
      }

      // ---------- 20. DEBUGGING ----------
      case 'dbg_get_memory': {
        const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory?.usedJSHeapSize;
        return mem ? Math.round((mem / (1024 * 1024)) * 10) / 10 : 42;
      }

      // ---------- 21. OBJECT MANAGEMENT ----------
      case 'obj_find_by_name': {
        const name = s('NAME', '').toLowerCase();
        const found = this.bridge.getEntities().find((e) => e.active && e.name.toLowerCase() === name);
        return found ? `entity:${found.id}` : '';
      }
      case 'obj_find_by_tag': {
        const tag = s('TAG', '');
        return this.bridge
          .getEntities()
          .filter((e) => e.active && e.tag === tag)
          .map((e) => `entity:${e.id}`)
          .join(',');
      }
      case 'obj_get_children': {
        return this.bridge
          .getEntities()
          .filter((e) => e.active && this.getEntityState(e).parentId === ent.id)
          .map((e) => `entity:${e.id}`)
          .join(',');
      }
      case 'obj_get_parent':
        return st.parentId ? `entity:${st.parentId}` : '';
      case 'obj_exists':
        return this.resolveTargetEntity(s('TARGET', 'any'), ent) !== null;
      case 'obj_get_component': {
        const comp = s('COMP', 'vehicle');
        const beh = ent.behaviors.find((x) => x.type === comp);
        if (beh) return beh.enabled ? 'enabled' : 'disabled';
        const c = st.customComponents[comp];
        return c ? (c.enabled ? 'enabled' : 'disabled') : 'none';
      }

      // ---------- 24. RANDOMISATION & PROCEDURAL ----------
      case 'proc_random_pos': {
        const r = Math.max(1, n('RADIUS', 12));
        const x = ent.position[0] + (seededRandom(this.rngSeed) * 2 - 1) * r;
        const z = ent.position[2] + (seededRandom(this.rngSeed) * 2 - 1) * r;
        return `${x.toFixed(1)},${ent.position[1].toFixed(1)},${z.toFixed(1)}`;
      }
      case 'proc_random_rot':
        return Math.round(seededRandom(this.rngSeed) * 360);
      case 'proc_random_scale': {
        const lo = n('MIN', 0.6);
        const hi = n('MAX', 1.8);
        return Number((lo + seededRandom(this.rngSeed) * (hi - lo)).toFixed(2));
      }
      case 'proc_random_color': {
        const hex = Math.floor(seededRandom(this.rngSeed) * 0xffffff)
          .toString(16)
          .padStart(6, '0');
        return `#${hex}`;
      }
      case 'proc_random_from_list': {
        const arr = this.lists[s('LIST', 'inventory')];
        if (!arr || arr.length === 0) return '';
        return arr[Math.floor(seededRandom(this.rngSeed) * arr.length)];
      }

      default:
        return 0;
    }
  }

  // =========================================================================
  // HOST FACTORY FOR JIT-COMPILED PROGRAMS
  // =========================================================================

  public getOrCreateHost(ent: RuntimeEntityLike): VoxlBlockHost {
    const existing = this.hosts.get(ent.id);
    if (existing) return existing;

    const runtime = this;
    const host: VoxlBlockHost = {
      dt: this.lastDt,
      elapsedTime: this.elapsedTime,

      applyUpwardImpulse(vy: number) {
        ent.velocity[1] = Math.max(ent.velocity[1], vy);
        ent.grounded = false;
      },
      surgeForward(speed: number) {
        ent.velocity[0] = Math.sin(ent.rotationY) * speed;
        ent.velocity[2] = Math.cos(ent.rotationY) * speed;
      },
      translateAxis(axis: 'X' | 'Y' | 'Z', delta: number) {
        runtime.executeBlock(ent, 'motion_move_axis', { AXIS: axis, AMOUNT: delta });
      },
      carveVoxelSphere(radius: number) {
        runtime.bridge.carveSphere?.(ent.position[0], ent.position[1], ent.position[2], radius);
      },
      spawnDebrisBurst(count: number) {
        runtime.bridge.spawnDebris?.(ent.position[0], ent.position[1] + 0.6, ent.position[2], count);
      },
      buildVoxelPillar(radius: number, materialId: number) {
        const r = Math.min(4, Math.max(1, Math.round(radius)));
        const bx = Math.floor(ent.position[0]);
        const by = Math.max(1, Math.floor(ent.position[1]) - 1);
        const bz = Math.floor(ent.position[2]);
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            runtime.bridge.setVoxel?.(bx + dx, by, bz + dz, materialId || 8);
          }
        }
      },
      relocateTargetEntity() {
        const target = runtime.bridge.getEntities().find((e) => e.tag === 'collectible' && e.active);
        if (target) {
          target.position[0] = 20 + Math.random() * 24;
          target.position[2] = 20 + Math.random() * 24;
        }
      },
      damageChassis(amount: number) {
        ent.hp = Math.max(0, ent.hp - amount);
      },
      repairChassis(amount: number) {
        ent.hp = Math.min(ent.maxHp, ent.hp + amount);
      },
      playAnimation(clipName: string, speed: number, loop: boolean) {
        ent.animClipName = clipName || 'default';
        ent.animSpeed = speed || 1;
        ent.animLoop = Boolean(loop);
        ent.animPlaying = true;
        runtime.bridge.playEntityAnimation?.(ent, ent.animClipName, ent.animSpeed, ent.animLoop);
      },
      stopAnimation() {
        ent.animPlaying = false;
        runtime.bridge.stopEntityAnimation?.(ent);
      },
      setShaderPreset(preset: 'potato' | 'lambert' | 'wireframe') {
        runtime.bridge.setShaderPreset?.(preset);
      },
      showHudBanner(message: string) {
        runtime.activeNotification = message;
        runtime.bridge.showBanner?.(message);
      },
      isGrounded() {
        return Boolean(ent.grounded);
      },
      isAnimationPlaying() {
        return Boolean(ent.animPlaying);
      },
      isKeyDown(key: string) {
        return runtime.input.enabled && runtime.isKeyInSet(runtime.input.keysDown, key);
      },
      raycastHitsVoxel(maxDistance: number) {
        return Number(runtime.evaluateBlock(ent, 'sensing_raycast', { DIST: maxDistance })) < maxDistance;
      },
      getEntityProperty(prop: 'X' | 'Y' | 'Z' | 'HP' | 'SPEED') {
        if (prop === 'X') return ent.position[0];
        if (prop === 'Y') return ent.position[1];
        if (prop === 'Z') return ent.position[2];
        if (prop === 'HP') return ent.hp;
        return Math.hypot(ent.velocity[0], ent.velocity[2]);
      },
      getRaycastVoxelDistance() {
        return Number(runtime.evaluateBlock(ent, 'sensing_raycast', { DIST: 64 }));
      },
      getVariable(name: string) {
        return Number(runtime.variables[name] ?? 0) || 0;
      },
      setVariable(name: string, value: number) {
        runtime.variables[name] = value;
      },
      changeVariable(name: string, delta: number) {
        runtime.variables[name] = (Number(runtime.variables[name] ?? 0) || 0) + delta;
      },

      // Universal 24-category runtime bridge
      execBlock(opcode: string, args: Record<string, unknown>) {
        runtime.executeBlock(ent, opcode, args);
      },
      evalBlock(opcode: string, args: Record<string, unknown>) {
        return runtime.evaluateBlock(ent, opcode, args);
      },
      waitSeconds(sec: number) {
        const waitTime = Math.max(0, Number(sec) || 0);
        if (waitTime <= 0) return Promise.resolve();
        const epoch = runtime.stopEpoch;
        return new Promise<void>((resolve) => {
          runtime.activeWaits.push({ remaining: waitTime, resolve, stopEpoch: epoch });
        });
      },
      registerForever(fn: () => void) {
        runtime.foreverLoops.push({ entityId: ent.id, fn, stopEpoch: runtime.stopEpoch });
      },
      stopAllScripts() {
        runtime.stopAllScripts();
      },
      isStopped(epoch: number) {
        return epoch !== runtime.stopEpoch;
      },
      getStopEpoch() {
        return runtime.stopEpoch;
      },
      runScriptWait(name: string) {
        runtime.broadcastMessage(name);
        return Promise.resolve();
      },
      callCustomBlock(name: string) {
        runtime.invokeCustomBlock(name);
      },
      callCustomBlockWait(name: string) {
        return runtime.invokeCustomBlockAsync(name);
      },
      setReturnValue(val: unknown) {
        runtime.lastReturnValue = val;
      },
      startParallel(fn: () => void) {
        try {
          fn();
        } catch {
          // Isolate parallel errors
        }
      },
      waitUntilEvent(eventName: string) {
        return new Promise<void>((resolve) => {
          const list = runtime.pendingEventWaiters.get(eventName) ?? [];
          list.push(resolve);
          runtime.pendingEventWaiters.set(eventName, list);
        });
      },
      playSequenceWait(seqName: string, dur: number) {
        runtime.executeBlock(ent, 'tl_play_sequence', { SEQ: seqName, DUR: dur });
        return new Promise<void>((resolve) => {
          const key = `__seq_done__:${seqName}`;
          const list = runtime.pendingEventWaiters.get(key) ?? [];
          list.push(resolve);
          runtime.pendingEventWaiters.set(key, list);
        });
      },
    };

    this.hosts.set(ent.id, host);
    return host;
  }

  // =========================================================================
  // INTERNAL HELPERS
  // =========================================================================

  private isKeyInSet(set: Set<string>, key: string): boolean {
    const k = key.toLowerCase();
    if (k === 'space') return set.has(' ') || set.has('space');
    return set.has(k) || set.has(key.toUpperCase());
  }

  private pushDebugLog(level: DebugLogEntry['level'], message: string): void {
    this.debugLogs.push({ level, message, time: this.elapsedTime });
    if (this.debugLogs.length > 80) this.debugLogs.shift();
  }

  private getOrCreateTimeline(name: string, defaultDuration: number): TimelineState {
    let tl = this.timelines.get(name);
    if (!tl) {
      tl = {
        name,
        running: false,
        paused: false,
        elapsed: 0,
        duration: defaultDuration,
        speed: 1.0,
        loop: false,
        cues: [],
      };
      this.timelines.set(name, tl);
    }
    return tl;
  }

  private ensureBehavior(ent: RuntimeEntityLike, type: string, enabled: boolean): void {
    const existing = ent.behaviors.find((b) => b.type === type);
    if (existing) {
      existing.enabled = enabled;
    } else if (enabled) {
      ent.behaviors.push({
        id: `beh_${type}_${Date.now()}`,
        type,
        enabled: true,
        config: {},
      });
    }
  }

  private syncVehicleBehaviorConfig(ent: RuntimeEntityLike, key: string, val: number): void {
    const veh = ent.behaviors.find((b) => b.type === 'vehicle');
    if (veh) {
      if (!veh.config) veh.config = {};
      veh.config[key] = val;
    }
  }

  private invokeCustomBlock(name: string): void {
    for (const [k, v] of Object.entries(this.defaultParams)) {
      if (this.customParams[k] === undefined) this.customParams[k] = v;
    }
    this.dispatchEvent('fn_define_block', (h) => h.param === name);
  }

  private async invokeCustomBlockAsync(name: string): Promise<void> {
    this.invokeCustomBlock(name);
  }

  private connectMultiplayerRoom(roomName: string): void {
    this.multiplayer.roomName = roomName;
    this.multiplayer.connected = true;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        if (this.broadcastChannel) this.broadcastChannel.close();
        this.broadcastChannel = new BroadcastChannel(`voxl_p2p_${roomName}`);
        this.broadcastChannel.onmessage = (ev: MessageEvent) => {
          const msg = ev.data;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'join' && msg.peer && msg.peer !== this.multiplayer.localPlayerId) {
            this.multiplayer.remotePlayers.add(String(msg.peer));
            this.dispatchEvent('event_when_player_joins');
          } else if (msg.type === 'leave' && msg.peer) {
            this.multiplayer.remotePlayers.delete(String(msg.peer));
            this.dispatchEvent('event_when_player_leaves');
          } else if (msg.type === 'msg' && msg.channel) {
            this.multiplayer.lastMessages[String(msg.channel)] = String(msg.data ?? '');
          } else if (msg.type === 'var' && msg.key) {
            this.multiplayer.networkedVariables[String(msg.key)] = msg.value;
            this.variables[String(msg.key)] = msg.value;
          } else if (msg.type === 'event' && msg.event) {
            this.broadcastMessage(String(msg.event));
          }
        };
        this.postNetPacket({ type: 'join', peer: this.multiplayer.localPlayerId });
      } catch {
        // Fallback without BroadcastChannel
      }
    }
  }

  private postNetPacket(payload: Record<string, unknown>): void {
    if (!this.broadcastChannel) return;
    try {
      this.broadcastChannel.postMessage(payload);
    } catch {
      // Ignore closed channel
    }
  }
}
