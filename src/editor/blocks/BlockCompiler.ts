/**
 * BlockCompiler.ts — Zero-Overhead JS JIT Transpiler (`new Function('ctx', ...)`)
 *
 * Compiles all `HAT`-rooted Scratch block stacks into flat, zero-allocation JavaScript closures
 * once on "Play" or "Test Compile & Run".
 *
 * Zero runtime AST tree-walking during `onTick(dt)` — every `STACK`, `C_BLOCK` (`If`, `If / Else`, `Repeat`),
 * `REPORTER_NUMBER` `( )`, and `BOOLEAN` `< >` expression is transpiled directly to native JS arithmetic
 * and method calls on `VoxlBlockHost`.
 */

import {
  BlockWorkspaceGraph,
  getBlockDefinition,
  WorkspaceBlock,
} from './BlockRegistry';

/**
 * Clean host bridge connecting JIT-compiled Scratch programs to VoxelWorld, DDA raycasting,
 * 4x4 Rig physics, shaders, and global variables with zero GC allocations in `onTick(dt)`.
 */
export interface VoxlBlockHost {
  /** Frame delta time in seconds (updated in place before calling `onTick` handlers). */
  dt: number;
  /** Elapsed play time in seconds. */
  elapsedTime: number;

  // Motion & Rig Suspension APIs
  applyUpwardImpulse(vy: number): void;
  surgeForward(speed: number): void;
  translateAxis(axis: 'X' | 'Y' | 'Z', delta: number): void;

  // VoxelWorld & Destruction APIs
  carveVoxelSphere(radius: number): void;
  spawnDebrisBurst(count: number): void;
  buildVoxelPillar(radius: number, materialId: number): void;
  relocateTargetEntity(): void;

  // Physics & Chassis HP APIs
  damageChassis(amount: number): void;
  repairChassis(amount: number): void;

  // Looks & Shader APIs
  setShaderPreset(preset: 'potato' | 'lambert' | 'wireframe'): void;
  showHudBanner(message: string): void;

  // Sensing & DDA Raycast APIs
  isGrounded(): boolean;
  isKeyDown(key: string): boolean;
  raycastHitsVoxel(maxDistance: number): boolean;
  getEntityProperty(prop: 'X' | 'Y' | 'Z' | 'HP' | 'SPEED'): number;
  getRaycastVoxelDistance(): number;

  // Global Game Variable APIs
  getVariable(name: string): number;
  setVariable(name: string, value: number): void;
  changeVariable(name: string, delta: number): void;
}

export type CompiledHatFn = (ctx: VoxlBlockHost) => void;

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
}

export interface CompiledWorkspaceProgram {
  allHandlers: CompiledHatHandler[];
  onStartHandlers: CompiledHatHandler[];
  onTickHandlers: CompiledHatHandler[];
  onKeyPressedHandlers: Map<string, CompiledHatHandler[]>;
  onCollideTagHandlers: Map<string, CompiledHatHandler[]>;
  generatedJsSource: string;
  compiledAtMs: number;
}

function escapeJsString(raw: string | number): string {
  return JSON.stringify(String(raw ?? ''));
}

function safeNumberLiteral(raw: string | number): string {
  const n = Number(raw);
  return Number.isFinite(n) ? String(n) : '0';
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
    return Number(sock.literal) !== 0 ? 'true' : 'false';
  }
  if (expectedKind === 'string') {
    return escapeJsString(sock.literal);
  }
  return safeNumberLiteral(sock.literal);
}

/**
 * Emits a pure JS expression for a `REPORTER_NUMBER`, `REPORTER_STRING`, or `BOOLEAN` block.
 */
export function emitReporterOrBooleanBlock(
  graph: BlockWorkspaceGraph,
  block: WorkspaceBlock,
  depth = 0
): string {
  if (depth > 24) return '0';

  switch (block.opcode) {
    case 'sensing_is_grounded':
      return 'ctx.isGrounded()';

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

    case 'op_compare': {
      const a = emitSocketExpression(graph, block, 'A', 'number', depth + 1);
      const b = emitSocketExpression(graph, block, 'B', 'number', depth + 1);
      const rawOp = String(block.inputs.OP?.literal ?? '>=');
      const allowedOps = ['>=', '>', '==', '<', '<='];
      const safeOp = allowedOps.includes(rawOp) ? (rawOp === '==' ? '===' : rawOp) : '>=';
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

    case 'var_get': {
      const varName = escapeJsString(block.inputs.VAR?.literal ?? 'score');
      return `ctx.getVariable(${varName})`;
    }

    default:
      return '0';
  }
}

/**
 * Recursively emits flat JavaScript statements for a linear chain of `STACK` and `C_BLOCK` nodes.
 */
export function emitStackStatements(
  graph: BlockWorkspaceGraph,
  firstBlockId: string | null,
  indent = '  ',
  depth = 0
): string {
  if (!firstBlockId || depth > 32) return '';

  const lines: string[] = [];
  let currId: string | null = firstBlockId;
  const visited = new Set<string>();

  while (currId && graph.blocks[currId] && !visited.has(currId)) {
    visited.add(currId);
    const blk: WorkspaceBlock = graph.blocks[currId];

    switch (blk.opcode) {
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

      case 'control_if': {
        const cond = emitSocketExpression(graph, blk, 'CONDITION', 'boolean', depth + 1);
        const innerBody = emitStackStatements(
          graph,
          blk.substackId,
          indent + '  ',
          depth + 1
        );
        lines.push(`${indent}if (${cond}) {`);
        if (innerBody) lines.push(innerBody);
        lines.push(`${indent}}`);
        break;
      }

      case 'control_if_else': {
        const cond = emitSocketExpression(graph, blk, 'CONDITION', 'boolean', depth + 1);
        const inner1 = emitStackStatements(
          graph,
          blk.substackId,
          indent + '  ',
          depth + 1
        );
        const inner2 = emitStackStatements(
          graph,
          blk.substack2Id,
          indent + '  ',
          depth + 1
        );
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
        const innerBody = emitStackStatements(
          graph,
          blk.substackId,
          indent + '  ',
          depth + 1
        );
        lines.push(
          `${indent}for (let ${loopVar} = 0, _max${depth} = Math.min(64, Math.max(0, Math.floor(${times}))); ${loopVar} < _max${depth}; ${loopVar}++) {`
        );
        if (innerBody) lines.push(innerBody);
        lines.push(`${indent}}`);
        break;
      }
    }

    currId = blk.nextId;
  }

  return lines.join('\n');
}

/**
 * Compiles all `HAT`-rooted block stacks in `graph` into zero-overhead JIT functions (`new Function('ctx', ...)`).
 */
export function compileWorkspaceToJIT(
  graph: BlockWorkspaceGraph
): CompiledWorkspaceProgram {
  const allHandlers: CompiledHatHandler[] = [];
  const onStartHandlers: CompiledHatHandler[] = [];
  const onTickHandlers: CompiledHatHandler[] = [];
  const onKeyPressedHandlers = new Map<string, CompiledHatHandler[]>();
  const onCollideTagHandlers = new Map<string, CompiledHatHandler[]>();
  const fullJsChunks: string[] = [
    '// VOXL Zero-Allocation JIT Compiled Scratch Program',
    '// Compiled once via new Function("ctx", ...) — 0 AST walks per frame',
  ];

  const blocksList = Object.values(graph.blocks);
  for (let i = 0; i < blocksList.length; i++) {
    const blk = blocksList[i];
    const def = getBlockDefinition(blk.opcode);
    if (def.shape !== 'HAT') continue;

    const statements = emitStackStatements(graph, blk.nextId, '  ', 0);
    let param = '';
    let headerComment = '';

    if (blk.opcode === 'event_when_key_pressed') {
      param = String(blk.inputs.KEY?.literal ?? 'E').toUpperCase();
      headerComment = `// [HAT] When Key [${param}] Pressed (${blk.id})`;
    } else if (blk.opcode === 'event_when_rig_collides') {
      param = String(blk.inputs.TAG?.literal ?? 'collectible');
      headerComment = `// [HAT] When Entity Collides With [${param}] (${blk.id})`;
    } else if (blk.opcode === 'event_every_tick') {
      headerComment = `// [HAT] Every Frame Tick (60 FPS) (${blk.id})`;
    } else {
      headerComment = `// [HAT] When Play Level Starts (${blk.id})`;
    }

    const fnBody = statements || '  // (empty hat stack)';
    const displayJs = `${headerComment}\nfunction ${blk.id}(ctx) {\n${fnBody}\n}`;
    fullJsChunks.push(displayJs);

    // Compile once using new Function('ctx', ...)
    const compiledClosure = new Function('ctx', fnBody) as CompiledHatFn;

    const handler: CompiledHatHandler = {
      hatBlockId: blk.id,
      opcode: blk.opcode,
      param,
      jsSource: displayJs,
      bodySource: fnBody,
      fn: (ctx: VoxlBlockHost) => {
        handler.executionCount++;
        compiledClosure(ctx);
      },
      executionCount: 0,
    };

    allHandlers.push(handler);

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
    generatedJsSource: fullJsChunks.join('\n\n'),
    compiledAtMs: Date.now(),
  };
}
