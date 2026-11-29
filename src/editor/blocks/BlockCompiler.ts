/**
 * BlockCompiler.ts — Zero-Overhead JS JIT Transpiler (`new Function('ctx', ...)`)
 *
 * Compiles all `HAT`-rooted Scratch block stacks across all 24 VOXL categories into flat,
 * executable JavaScript closures once on "Play" or "Compile & Run":
 * - Synchronous stacks compile to zero-allocation `new Function('ctx', ...)` closures (60 FPS hot path)
 * - Async stacks (using `Wait X seconds`, `Run Script and Wait`, `Wait Until Event`, etc.) compile cleanly
 *   as `AsyncFunction('ctx', ...)` coroutines driven deterministically by `ScratchRuntimeEngine.tick(dt)`
 * - Every Operator (all 23 math/logic/string/trig/vector ops) & Control block compiles natively to inline JS
 * - Every extended STACK / REPORTER / BOOLEAN block compiles to typed `ctx.execBlock` / `ctx.evalBlock` calls
 */

import {
  BlockDefinition,
  BlockWorkspaceGraph,
  getBlockDefinition,
  WorkspaceBlock,
} from './BlockRegistry';

/**
 * Clean host bridge connecting JIT-compiled Scratch programs to VoxelWorld, DDA raycasting,
 * physics, shaders, global variables, and the full 24-category ScratchRuntimeEngine.
 */
export interface VoxlBlockHost {
  /** Frame delta time in seconds (updated in place before calling `onTick` handlers). */
  dt: number;
  /** Elapsed play time in seconds. */
  elapsedTime: number;

  // Legacy Core Motion & Rig Suspension APIs
  applyUpwardImpulse(vy: number): void;
  surgeForward(speed: number): void;
  translateAxis(axis: 'X' | 'Y' | 'Z', delta: number): void;

  // Legacy VoxelWorld & Destruction APIs
  carveVoxelSphere(radius: number): void;
  spawnDebrisBurst(count: number): void;
  buildVoxelPillar(radius: number, materialId: number): void;
  relocateTargetEntity(): void;

  // Legacy Physics & Chassis HP APIs
  damageChassis(amount: number): void;
  repairChassis(amount: number): void;

  // Legacy Looks, Animation & Shader APIs
  playAnimation(clipName: string, speed: number, loop: boolean): void;
  stopAnimation(): void;
  setShaderPreset(preset: 'potato' | 'lambert' | 'wireframe'): void;
  showHudBanner(message: string): void;

  // Legacy Sensing & DDA Raycast APIs
  isGrounded(): boolean;
  isAnimationPlaying(): boolean;
  isKeyDown(key: string): boolean;
  raycastHitsVoxel(maxDistance: number): boolean;
  getEntityProperty(prop: 'X' | 'Y' | 'Z' | 'HP' | 'SPEED'): number;
  getRaycastVoxelDistance(): number;

  // Legacy Global Game Variable APIs
  getVariable(name: string): number;
  setVariable(name: string, value: number): void;
  changeVariable(name: string, delta: number): void;

  // Universal 24-Category Extended Execution & Control Flow APIs
  execBlock?(opcode: string, args: Record<string, unknown>): void;
  evalBlock?(opcode: string, args: Record<string, unknown>): unknown;
  waitSeconds?(sec: number): Promise<void>;
  registerForever?(fn: () => void): void;
  stopAllScripts?(): void;
  isStopped?(epoch: number): boolean;
  getStopEpoch?(): number;
  runScriptWait?(name: string): Promise<void>;
  callCustomBlock?(name: string): void;
  callCustomBlockWait?(name: string): Promise<void>;
  setReturnValue?(val: unknown): void;
  startParallel?(fn: () => void): void;
  waitUntilEvent?(eventName: string): Promise<void>;
  playSequenceWait?(seqName: string, dur: number): Promise<void>;
}

export type CompiledHatFn = (ctx: VoxlBlockHost) => void | Promise<void>;

export interface CompiledHatHandler {
  hatBlockId: string;
  opcode: string;
  param: string;
  /** Human-readable display function string (`function id(ctx) { ... }`) */
  jsSource: string;
  /** Executable function body statements for `new Function('ctx', bodySource)` */
  bodySource: string;
  fn: CompiledHatFn;
  executionCount: number;
  isAsync?: boolean;
}

export interface CompiledWorkspaceProgram {
  allHandlers: CompiledHatHandler[];
  onStartHandlers: CompiledHatHandler[];
  onTickHandlers: CompiledHatHandler[];
  onKeyPressedHandlers: Map<string, CompiledHatHandler[]>;
  onCollideTagHandlers: Map<string, CompiledHatHandler[]>;
  /** Universal event handler index keyed by HAT opcode across all 24 categories */
  eventHandlers: Map<string, CompiledHatHandler[]>;
  generatedJsSource: string;
  compiledAtMs: number;
}

const AsyncFunctionCtor = Object.getPrototypeOf(async function () {
  /* noop */
}).constructor as new (arg: string, body: string) => CompiledHatFn;

function escapeJsString(raw: string | number): string {
  return JSON.stringify(String(raw ?? ''));
}

function safeNumberLiteral(raw: string | number): string {
  const n = Number(raw);
  return Number.isFinite(n) ? String(n) : '0';
}

function buildBlockArgsObjectExpr(
  graph: BlockWorkspaceGraph,
  blk: WorkspaceBlock,
  def: BlockDefinition,
  depth: number
): string {
  const entries: string[] = [];
  for (let i = 0; i < def.tokens.length; i++) {
    const tok = def.tokens[i];
    if (tok.kind !== 'socket' || !tok.socketName) continue;
    const sName = tok.socketName;
    const expectedKind =
      tok.socketType === 'boolean'
        ? 'boolean'
        : tok.socketType === 'number'
          ? 'number'
          : 'string';
    const expr = emitSocketExpression(graph, blk, sName, expectedKind, depth + 1);
    entries.push(`${JSON.stringify(sName)}: ${expr}`);
  }
  return `{ ${entries.join(', ')} }`;
}

/**
 * Recursively emits a flat JS expression string for a socket (either its inline literal
 * or the nested REPORTER / BOOLEAN block snapped into it).
 */
export function emitSocketExpression(
  graph: BlockWorkspaceGraph,
  hostBlock: WorkspaceBlock,
  socketName: string,
  expectedKind: 'number' | 'string' | 'boolean',
  depth = 0
): string {
  if (depth > 24) {
    return expectedKind === 'boolean' ? 'false' : expectedKind === 'string' ? '""' : '0';
  }

  const sock = hostBlock.inputs[socketName];
  if (!sock) {
    return expectedKind === 'boolean' ? 'true' : expectedKind === 'string' ? '""' : '0';
  }

  if (sock.blockId && graph.blocks[sock.blockId]) {
    const child = graph.blocks[sock.blockId];
    return emitReporterOrBooleanBlock(graph, child, depth + 1);
  }

  if (expectedKind === 'boolean') {
    const raw = sock.literal;
    return raw === 'false' || Number(raw) === 0 ? 'false' : 'true';
  }
  if (expectedKind === 'string') {
    return escapeJsString(sock.literal);
  }
  return safeNumberLiteral(sock.literal);
}

/**
 * Emits a pure JS expression for any `REPORTER_NUMBER`, `REPORTER_STRING`, or `BOOLEAN` block.
 */
export function emitReporterOrBooleanBlock(
  graph: BlockWorkspaceGraph,
  block: WorkspaceBlock,
  depth = 0
): string {
  if (depth > 24) return '0';

  switch (block.opcode) {
    // Legacy Sensing & Variable Reporters
    case 'sensing_is_grounded':
      return 'ctx.isGrounded()';

    case 'sensing_is_animating':
      return 'ctx.isAnimationPlaying()';

    case 'sensing_key_down': {
      const keyStr = escapeJsString(block.inputs.KEY?.literal ?? 'SPACE');
      return `ctx.isKeyDown(${keyStr})`;
    }

    case 'sensing_raycast_hits': {
      const distExpr = emitSocketExpression(graph, block, 'DIST', 'number', depth + 1);
      return `ctx.raycastHitsVoxel(${distExpr})`;
    }

    case 'sensing_entity_coord': {
      const prop = escapeJsString(block.inputs.PROP?.literal ?? 'Y');
      return `ctx.getEntityProperty(${prop})`;
    }

    case 'sensing_distance_to_voxel':
      return 'ctx.getRaycastVoxelDistance()';

    case 'var_get': {
      const varName = escapeJsString(block.inputs.VAR?.literal ?? 'score');
      return `ctx.getVariable(${varName})`;
    }

    // Complete 23-Block Operators Suite (Compiled Directly to Native JS!)
    case 'op_compare': {
      const a = emitSocketExpression(graph, block, 'A', 'number', depth + 1);
      const b = emitSocketExpression(graph, block, 'B', 'number', depth + 1);
      const rawOp = String(block.inputs.OP?.literal ?? '>=');
      const allowedOps = ['>=', '>', '==', '<', '<=', '!='];
      const safeOp = allowedOps.includes(rawOp)
        ? rawOp === '=='
          ? '==='
          : rawOp === '!='
            ? '!=='
            : rawOp
        : '>=';
      return `((${a}) ${safeOp} (${b}))`;
    }

    case 'op_math': {
      const a = emitSocketExpression(graph, block, 'A', 'number', depth + 1);
      const b = emitSocketExpression(graph, block, 'B', 'number', depth + 1);
      const rawOp = String(block.inputs.OP?.literal ?? '+');
      if (rawOp === '/') {
        return `((${b}) !== 0 ? ((${a}) / (${b})) : 0)`;
      }
      const allowedMath = ['+', '-', '*'];
      const safeOp = allowedMath.includes(rawOp) ? rawOp : '+';
      return `((${a}) ${safeOp} (${b}))`;
    }

    case 'op_random': {
      const minExpr = emitSocketExpression(graph, block, 'MIN', 'number', depth + 1);
      const maxExpr = emitSocketExpression(graph, block, 'MAX', 'number', depth + 1);
      return `((${minExpr}) + Math.random() * ((${maxExpr}) - (${minExpr})))`;
    }

    case 'op_modulo': {
      const a = emitSocketExpression(graph, block, 'A', 'number', depth + 1);
      const b = emitSocketExpression(graph, block, 'B', 'number', depth + 1);
      return `((${b}) !== 0 ? ((${a}) % (${b})) : 0)`;
    }

    case 'op_power': {
      const base = emitSocketExpression(graph, block, 'BASE', 'number', depth + 1);
      const exp = emitSocketExpression(graph, block, 'EXP', 'number', depth + 1);
      return `Math.pow((${base}), (${exp}))`;
    }

    case 'op_sqrt': {
      const a = emitSocketExpression(graph, block, 'A', 'number', depth + 1);
      return `Math.sqrt(Math.max(0, (${a})))`;
    }

    case 'op_abs': {
      const a = emitSocketExpression(graph, block, 'A', 'number', depth + 1);
      return `Math.abs(${a})`;
    }

    case 'op_round': {
      const a = emitSocketExpression(graph, block, 'A', 'number', depth + 1);
      return `Math.round(${a})`;
    }

    case 'op_floor_ceil': {
      const a = emitSocketExpression(graph, block, 'A', 'number', depth + 1);
      const fn = String(block.inputs.FN?.literal ?? 'floor') === 'ceil' ? 'ceil' : 'floor';
      return `Math.${fn}(${a})`;
    }

    case 'op_logic': {
      const a = emitSocketExpression(graph, block, 'A', 'boolean', depth + 1);
      const b = emitSocketExpression(graph, block, 'B', 'boolean', depth + 1);
      const op = String(block.inputs.OP?.literal ?? 'AND') === 'OR' ? '||' : '&&';
      return `(Boolean(${a}) ${op} Boolean(${b}))`;
    }

    case 'op_not': {
      const a = emitSocketExpression(graph, block, 'A', 'boolean', depth + 1);
      return `(!Boolean(${a}))`;
    }

    case 'op_join': {
      const a = emitSocketExpression(graph, block, 'A', 'string', depth + 1);
      const b = emitSocketExpression(graph, block, 'B', 'string', depth + 1);
      return `(String(${a}) + String(${b}))`;
    }

    case 'op_text_len': {
      const t = emitSocketExpression(graph, block, 'TEXT', 'string', depth + 1);
      return `String(${t}).length`;
    }

    case 'op_text_contains': {
      const t = emitSocketExpression(graph, block, 'TEXT', 'string', depth + 1);
      const sub = emitSocketExpression(graph, block, 'SUB', 'string', depth + 1);
      return `String(${t}).includes(String(${sub}))`;
    }

    case 'op_to_number': {
      const t = emitSocketExpression(graph, block, 'TEXT', 'string', depth + 1);
      return `(Number(${t}) || 0)`;
    }

    case 'op_to_string': {
      const v = emitSocketExpression(graph, block, 'VAL', 'number', depth + 1);
      return `String(${v})`;
    }

    case 'op_min_max': {
      const a = emitSocketExpression(graph, block, 'A', 'number', depth + 1);
      const b = emitSocketExpression(graph, block, 'B', 'number', depth + 1);
      const fn = String(block.inputs.FN?.literal ?? 'min') === 'max' ? 'max' : 'min';
      return `Math.${fn}((${a}), (${b}))`;
    }

    case 'op_clamp': {
      const v = emitSocketExpression(graph, block, 'VAL', 'number', depth + 1);
      const lo = emitSocketExpression(graph, block, 'MIN', 'number', depth + 1);
      const hi = emitSocketExpression(graph, block, 'MAX', 'number', depth + 1);
      return `Math.min((${hi}), Math.max((${lo}), (${v})))`;
    }

    case 'op_lerp': {
      const a = emitSocketExpression(graph, block, 'A', 'number', depth + 1);
      const b = emitSocketExpression(graph, block, 'B', 'number', depth + 1);
      const t = emitSocketExpression(graph, block, 'T', 'number', depth + 1);
      return `((${a}) + ((${b}) - (${a})) * (${t}))`;
    }

    case 'op_trig': {
      const deg = emitSocketExpression(graph, block, 'DEG', 'number', depth + 1);
      const raw = String(block.inputs.FN?.literal ?? 'sin');
      const fn = raw === 'cos' ? 'cos' : raw === 'tan' ? 'tan' : 'sin';
      return `Math.${fn}(((${deg}) * Math.PI) / 180)`;
    }

    case 'op_vec_distance': {
      const v1 = emitSocketExpression(graph, block, 'V1', 'string', depth + 1);
      const v2 = emitSocketExpression(graph, block, 'V2', 'string', depth + 1);
      return `((() => { const a = String(${v1}).split(',').map(Number); const b = String(${v2}).split(',').map(Number); return Math.hypot((b[0]||0)-(a[0]||0), (b[1]||0)-(a[1]||0), (b[2]||0)-(a[2]||0)); })())`;
    }

    case 'op_vec_dot': {
      const v1 = emitSocketExpression(graph, block, 'V1', 'string', depth + 1);
      const v2 = emitSocketExpression(graph, block, 'V2', 'string', depth + 1);
      return `((() => { const a = String(${v1}).split(',').map(Number); const b = String(${v2}).split(',').map(Number); return (a[0]||0)*(b[0]||0) + (a[1]||0)*(b[1]||0) + (a[2]||0)*(b[2]||0); })())`;
    }

    case 'op_vec_cross': {
      const v1 = emitSocketExpression(graph, block, 'V1', 'string', depth + 1);
      const v2 = emitSocketExpression(graph, block, 'V2', 'string', depth + 1);
      return `((() => { const a = String(${v1}).split(',').map(Number); const b = String(${v2}).split(',').map(Number); return [(a[1]||0)*(b[2]||0)-(a[2]||0)*(b[1]||0), (a[2]||0)*(b[0]||0)-(a[0]||0)*(b[2]||0), (a[0]||0)*(b[1]||0)-(a[1]||0)*(b[0]||0)].join(','); })())`;
    }

    // Universal Runtime Evaluator for all Extended Sensing, Physics, Data, Anim, Camera, World, Vehicle, Net, Scene, Input, AI, Debug, Object & Procedural Reporters
    default: {
      const def = getBlockDefinition(block.opcode);
      const argsExpr = buildBlockArgsObjectExpr(graph, block, def, depth);
      if (def.shape === 'BOOLEAN') {
        return `Boolean(ctx.evalBlock ? ctx.evalBlock(${escapeJsString(block.opcode)}, ${argsExpr}) : false)`;
      }
      if (def.shape === 'REPORTER_STRING') {
        return `String(ctx.evalBlock ? ctx.evalBlock(${escapeJsString(block.opcode)}, ${argsExpr}) : "")`;
      }
      return `Number(ctx.evalBlock ? ctx.evalBlock(${escapeJsString(block.opcode)}, ${argsExpr}) : 0)`;
    }
  }
}

interface EmitContext {
  usesAsync: boolean;
  insideLoop: boolean;
}

/**
 * Recursively emits flat JavaScript statements for a linear chain of `STACK` and `C_BLOCK` nodes.
 */
export function emitStackStatements(
  graph: BlockWorkspaceGraph,
  firstBlockId: string | null,
  indent = '  ',
  depth = 0,
  emitCtx: EmitContext = { usesAsync: false, insideLoop: false }
): string {
  if (!firstBlockId || depth > 32) return '';

  const lines: string[] = [];
  let currId: string | null = firstBlockId;
  const visited = new Set<string>();

  while (currId && graph.blocks[currId] && !visited.has(currId)) {
    visited.add(currId);
    const blk: WorkspaceBlock = graph.blocks[currId];

    switch (blk.opcode) {
      // Legacy Direct-Call Stack Blocks (100% Preserved!)
      case 'motion_apply_impulse': {
        const vy = emitSocketExpression(graph, blk, 'VY', 'number', depth + 1);
        lines.push(`${indent}ctx.applyUpwardImpulse(${vy});`);
        break;
      }
      case 'motion_surge_forward': {
        const speed = emitSocketExpression(graph, blk, 'SPEED', 'number', depth + 1);
        lines.push(`${indent}ctx.surgeForward(${speed});`);
        break;
      }
      case 'motion_nudge_axis': {
        const axis = escapeJsString(blk.inputs.AXIS?.literal ?? 'Y');
        const delta = emitSocketExpression(graph, blk, 'DELTA', 'number', depth + 1);
        lines.push(`${indent}ctx.translateAxis(${axis}, ${delta});`);
        break;
      }
      case 'voxel_carve_sphere': {
        const radius = emitSocketExpression(graph, blk, 'RADIUS', 'number', depth + 1);
        lines.push(`${indent}ctx.carveVoxelSphere(${radius});`);
        break;
      }
      case 'voxel_spawn_debris': {
        const count = emitSocketExpression(graph, blk, 'COUNT', 'number', depth + 1);
        lines.push(`${indent}ctx.spawnDebrisBurst(${count});`);
        break;
      }
      case 'voxel_build_pillar': {
        const radius = emitSocketExpression(graph, blk, 'RADIUS', 'number', depth + 1);
        const matId = safeNumberLiteral(blk.inputs.MAT?.literal ?? 8);
        lines.push(`${indent}ctx.buildVoxelPillar(${radius}, ${matId});`);
        break;
      }
      case 'voxel_relocate_target': {
        lines.push(`${indent}ctx.relocateTargetEntity();`);
        break;
      }
      case 'physics_damage_rig': {
        const amt = emitSocketExpression(graph, blk, 'AMOUNT', 'number', depth + 1);
        lines.push(`${indent}ctx.damageChassis(${amt});`);
        break;
      }
      case 'physics_repair_rig': {
        const amt = emitSocketExpression(graph, blk, 'AMOUNT', 'number', depth + 1);
        lines.push(`${indent}ctx.repairChassis(${amt});`);
        break;
      }
      case 'looks_play_animation': {
        const clip = emitSocketExpression(graph, blk, 'CLIP', 'string', depth + 1);
        const speed = emitSocketExpression(graph, blk, 'SPEED', 'number', depth + 1);
        const loopBool = String(blk.inputs.MODE?.literal ?? 'once') === 'loop' ? 'true' : 'false';
        lines.push(`${indent}ctx.playAnimation(String(${clip}), ${speed}, ${loopBool});`);
        break;
      }
      case 'looks_stop_animation': {
        lines.push(`${indent}ctx.stopAnimation();`);
        break;
      }
      case 'looks_set_shader': {
        const sh = escapeJsString(blk.inputs.SHADER?.literal ?? 'potato');
        lines.push(`${indent}ctx.setShaderPreset(${sh});`);
        break;
      }
      case 'looks_hud_banner': {
        const msg = emitSocketExpression(graph, blk, 'MESSAGE', 'string', depth + 1);
        lines.push(`${indent}ctx.showHudBanner(String(${msg}));`);
        break;
      }
      case 'var_change': {
        const varName = escapeJsString(blk.inputs.VAR?.literal ?? 'score');
        const delta = emitSocketExpression(graph, blk, 'VALUE', 'number', depth + 1);
        lines.push(`${indent}ctx.changeVariable(${varName}, ${delta});`);
        break;
      }
      case 'var_set': {
        const varName = escapeJsString(blk.inputs.VAR?.literal ?? 'energy');
        const val = emitSocketExpression(graph, blk, 'VALUE', 'number', depth + 1);
        lines.push(`${indent}ctx.setVariable(${varName}, ${val});`);
        break;
      }

      // Complete Native Control Flow Blocks
      case 'control_if': {
        const cond = emitSocketExpression(graph, blk, 'CONDITION', 'boolean', depth + 1);
        const innerBody = emitStackStatements(graph, blk.substackId, indent + '  ', depth + 1, emitCtx);
        lines.push(`${indent}if (${cond}) {`);
        if (innerBody) lines.push(innerBody);
        lines.push(`${indent}}`);
        break;
      }
      case 'control_if_else':
      case 'control_else_if': {
        const cond = emitSocketExpression(graph, blk, 'CONDITION', 'boolean', depth + 1);
        const inner1 = emitStackStatements(graph, blk.substackId, indent + '  ', depth + 1, emitCtx);
        const inner2 = emitStackStatements(graph, blk.substack2Id, indent + '  ', depth + 1, emitCtx);
        lines.push(`${indent}if (${cond}) {`);
        if (inner1) lines.push(inner1);
        lines.push(`${indent}} else {`);
        if (inner2) lines.push(inner2);
        lines.push(`${indent}}`);
        break;
      }
      case 'control_repeat': {
        const loopVar = `_r${depth}`;
        const times = emitSocketExpression(graph, blk, 'TIMES', 'number', depth + 1);
        const prevLoop = emitCtx.insideLoop;
        emitCtx.insideLoop = true;
        const innerBody = emitStackStatements(graph, blk.substackId, indent + '  ', depth + 1, emitCtx);
        emitCtx.insideLoop = prevLoop;
        lines.push(
          `${indent}for (let ${loopVar} = 0, _max${depth} = Math.min(64, Math.max(0, Math.floor(${times}))); ${loopVar} < _max${depth}; ${loopVar}++) {`
        );
        if (innerBody) lines.push(innerBody);
        lines.push(`${indent}}`);
        break;
      }
      case 'control_forever': {
        const innerCtx: EmitContext = { usesAsync: false, insideLoop: false };
        const innerBody = emitStackStatements(graph, blk.substackId, indent + '  ', depth + 1, innerCtx);
        const fnPrefix = innerCtx.usesAsync ? 'async () => {' : '() => {';
        lines.push(`${indent}if (ctx.registerForever) ctx.registerForever(${fnPrefix}`);
        if (innerBody) lines.push(innerBody);
        lines.push(`${indent}});`);
        break;
      }
      case 'control_repeat_until': {
        const cond = emitSocketExpression(graph, blk, 'CONDITION', 'boolean', depth + 1);
        const guardVar = `_ru${depth}`;
        const prevLoop = emitCtx.insideLoop;
        emitCtx.insideLoop = true;
        const innerBody = emitStackStatements(graph, blk.substackId, indent + '  ', depth + 1, emitCtx);
        emitCtx.insideLoop = prevLoop;
        lines.push(`${indent}for (let ${guardVar} = 0; !(${cond}) && ${guardVar} < 64; ${guardVar}++) {`);
        if (innerBody) lines.push(innerBody);
        lines.push(`${indent}}`);
        break;
      }
      case 'control_while': {
        const cond = emitSocketExpression(graph, blk, 'CONDITION', 'boolean', depth + 1);
        const guardVar = `_wh${depth}`;
        const prevLoop = emitCtx.insideLoop;
        emitCtx.insideLoop = true;
        const innerBody = emitStackStatements(graph, blk.substackId, indent + '  ', depth + 1, emitCtx);
        emitCtx.insideLoop = prevLoop;
        lines.push(`${indent}for (let ${guardVar} = 0; (${cond}) && ${guardVar} < 64; ${guardVar}++) {`);
        if (innerBody) lines.push(innerBody);
        lines.push(`${indent}}`);
        break;
      }
      case 'control_wait': {
        emitCtx.usesAsync = true;
        const sec = emitSocketExpression(graph, blk, 'SEC', 'number', depth + 1);
        lines.push(`${indent}if (ctx.waitSeconds) await ctx.waitSeconds(${sec});`);
        lines.push(`${indent}if (ctx.isStopped && ctx.isStopped(_epoch)) return;`);
        break;
      }
      case 'control_stop_script':
      case 'control_return': {
        lines.push(`${indent}return;`);
        break;
      }
      case 'control_stop_all': {
        lines.push(`${indent}if (ctx.stopAllScripts) ctx.stopAllScripts();`);
        lines.push(`${indent}return;`);
        break;
      }
      case 'control_break': {
        if (emitCtx.insideLoop) {
          lines.push(`${indent}break;`);
        } else {
          lines.push(`${indent}return;`);
        }
        break;
      }
      case 'control_start_parallel': {
        const innerCtx: EmitContext = { usesAsync: false, insideLoop: false };
        const innerBody = emitStackStatements(graph, blk.substackId, indent + '  ', depth + 1, innerCtx);
        const fnPrefix = innerCtx.usesAsync ? 'async () => {' : '() => {';
        lines.push(`${indent}if (ctx.startParallel) ctx.startParallel(${fnPrefix}`);
        if (innerBody) lines.push(innerBody);
        lines.push(`${indent}});`);
        break;
      }
      case 'control_run_script_wait': {
        emitCtx.usesAsync = true;
        const name = emitSocketExpression(graph, blk, 'NAME', 'string', depth + 1);
        lines.push(`${indent}if (ctx.runScriptWait) await ctx.runScriptWait(String(${name}));`);
        break;
      }
      case 'fn_call_block_wait': {
        emitCtx.usesAsync = true;
        const name = emitSocketExpression(graph, blk, 'NAME', 'string', depth + 1);
        lines.push(`${indent}if (ctx.callCustomBlockWait) await ctx.callCustomBlockWait(String(${name}));`);
        break;
      }
      case 'fn_return_value': {
        const val = emitSocketExpression(graph, blk, 'VALUE', 'string', depth + 1);
        lines.push(`${indent}if (ctx.setReturnValue) ctx.setReturnValue(${val});`);
        lines.push(`${indent}return;`);
        break;
      }
      case 'tl_wait_until_event': {
        emitCtx.usesAsync = true;
        const evt = emitSocketExpression(graph, blk, 'EVENT', 'string', depth + 1);
        lines.push(`${indent}if (ctx.waitUntilEvent) await ctx.waitUntilEvent(String(${evt}));`);
        break;
      }
      case 'tl_play_sequence_wait': {
        emitCtx.usesAsync = true;
        const seq = emitSocketExpression(graph, blk, 'SEQ', 'string', depth + 1);
        const dur = emitSocketExpression(graph, blk, 'DUR', 'number', depth + 1);
        lines.push(`${indent}if (ctx.playSequenceWait) await ctx.playSequenceWait(String(${seq}), ${dur});`);
        break;
      }

      // Universal Extended Block Dispatch (Every Other STACK Block Across All 24 Categories!)
      default: {
        const def = getBlockDefinition(blk.opcode);
        const argsExpr = buildBlockArgsObjectExpr(graph, blk, def, depth);
        lines.push(`${indent}if (ctx.execBlock) ctx.execBlock(${escapeJsString(blk.opcode)}, ${argsExpr});`);
        break;
      }
    }

    currId = blk.nextId;
  }

  return lines.join('\n');
}

function extractHatParam(blk: WorkspaceBlock): string {
  const keys = ['KEY', 'TAG', 'BUTTON', 'SEC', 'VAR', 'MSG', 'CLIP', 'FRAME', 'ID', 'SOUND', 'ACTION', 'NAME', 'SEQ'];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (blk.inputs[k] !== undefined) {
      const raw = String(blk.inputs[k].literal ?? '');
      return k === 'KEY' ? raw.toUpperCase() : raw;
    }
  }
  return '';
}

/**
 * Compiles all `HAT`-rooted block stacks in `graph` into zero-overhead JIT functions.
 */
export function compileWorkspaceToJIT(graph: BlockWorkspaceGraph): CompiledWorkspaceProgram {
  const allHandlers: CompiledHatHandler[] = [];
  const onStartHandlers: CompiledHatHandler[] = [];
  const onTickHandlers: CompiledHatHandler[] = [];
  const onKeyPressedHandlers = new Map<string, CompiledHatHandler[]>();
  const onCollideTagHandlers = new Map<string, CompiledHatHandler[]>();
  const eventHandlers = new Map<string, CompiledHatHandler[]>();
  const fullJsChunks: string[] = [
    '// VOXL Zero-Allocation JIT Compiled Scratch Program (24 Categories)',
    '// Compiled once via new Function("ctx", ...) — 0 AST walks per frame',
  ];

  const blocksList = Object.values(graph.blocks);
  for (let i = 0; i < blocksList.length; i++) {
    const blk = blocksList[i];
    const def = getBlockDefinition(blk.opcode);
    if (def.shape !== 'HAT') continue;

    const emitCtx: EmitContext = { usesAsync: false, insideLoop: false };
    const statements = emitStackStatements(graph, blk.nextId, '  ', 0, emitCtx);
    const param = extractHatParam(blk);
    const headerComment = `// [HAT] ${blk.opcode}${param ? ` [${param}]` : ''} (${blk.id})`;

    const epochHeader = emitCtx.usesAsync ? '  const _epoch = ctx.getStopEpoch ? ctx.getStopEpoch() : 0;\n' : '';
    const fnBody = (epochHeader + (statements || '  // (empty hat stack)')).trimEnd();
    const fnSig = emitCtx.usesAsync ? `async function ${blk.id}(ctx)` : `function ${blk.id}(ctx)`;
    const displayJs = `${headerComment}\n${fnSig} {\n${fnBody}\n}`;
    fullJsChunks.push(displayJs);

    const compiledClosure = emitCtx.usesAsync
      ? new AsyncFunctionCtor('ctx', fnBody)
      : (new Function('ctx', fnBody) as CompiledHatFn);

    const handler: CompiledHatHandler = {
      hatBlockId: blk.id,
      opcode: blk.opcode,
      param,
      jsSource: displayJs,
      bodySource: fnBody,
      isAsync: emitCtx.usesAsync,
      fn: (ctx: VoxlBlockHost) => {
        handler.executionCount++;
        return compiledClosure(ctx);
      },
      executionCount: 0,
    };

    allHandlers.push(handler);

    // Register in universal event map
    const evtList = eventHandlers.get(blk.opcode) || [];
    evtList.push(handler);
    eventHandlers.set(blk.opcode, evtList);

    // Maintain 100% backwards-compatible legacy indices
    if (blk.opcode === 'event_when_game_starts') {
      onStartHandlers.push(handler);
    } else if (blk.opcode === 'event_every_tick') {
      onTickHandlers.push(handler);
    } else if (blk.opcode === 'event_when_key_pressed') {
      const list = onKeyPressedHandlers.get(param) || [];
      list.push(handler);
      onKeyPressedHandlers.set(param, list);
    } else if (blk.opcode === 'event_when_rig_collides') {
      const list = onCollideTagHandlers.get(param) || [];
      list.push(handler);
      onCollideTagHandlers.set(param, list);
    }
  }

  return {
    allHandlers,
    onStartHandlers,
    onTickHandlers,
    onKeyPressedHandlers,
    onCollideTagHandlers,
    eventHandlers,
    generatedJsSource: fullJsChunks.join('\n\n'),
    compiledAtMs: Date.now(),
  };
}
