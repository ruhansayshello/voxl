/**
 * BlockDiagnostics.ts — Visual Scripting Quality Engine
 *
 * Provides:
 * 1. Per-block error & missing-reference diagnostics (`analyzeBlockGraph`)
 * 2. Beginner-friendly block descriptions & concrete usage examples (`getBlockHelpInfo`)
 * 3. Multi-step Undo/Redo history for the Scratch Logic canvas (`BlockGraphHistory`)
 * 4. Interactive Step-Through Script Debugger + Live Variable Inspector (`ScratchStepDebugger`)
 */

import {
  BlockDefinition,
  BlockWorkspaceGraph,
  getBlockDefinition,
  isEntityDropdownSocket,
  WorkspaceBlock,
} from './BlockRegistry';
import type { ScratchRuntimeEngine } from './ScratchRuntimeEngine';
import type { VoxlBlockHost } from './BlockCompiler';

export interface BlockDiagnostic {
  blockId: string;
  severity: 'error' | 'warning';
  message: string;
  fixHint: string;
}

export interface BlockHelpInfo {
  opcode: string;
  title: string;
  category: string;
  description: string;
  example: string;
}

const BUILTIN_TARGET_KEYWORDS = new Set([
  'ANY',
  'SELF',
  'PLAYER',
  'ENEMY',
  'GROUND',
  'WALL',
  'WATER',
  'HAZARD',
  'COLLECTIBLE',
  'NONE',
  '',
]);

// ============================================================================
// 1. ERROR & MISSING REFERENCE DIAGNOSTICS
// ============================================================================

export function analyzeBlockGraph(
  graph: BlockWorkspaceGraph,
  context: {
    entityNames?: readonly string[];
    entityIds?: readonly string[];
    animationClips?: readonly string[];
  } = {}
): Map<string, BlockDiagnostic[]> {
  const byBlock = new Map<string, BlockDiagnostic[]>();
  const addDiag = (d: BlockDiagnostic) => {
    const list = byBlock.get(d.blockId) ?? [];
    list.push(d);
    byBlock.set(d.blockId, list);
  };

  const validNames = new Set((context.entityNames ?? []).map((n) => n.trim().toLowerCase()));
  const validIds = new Set((context.entityIds ?? []).map((id) => id.trim()));
  const validClips = new Set((context.animationClips ?? []).map((c) => c.trim().toLowerCase()));
  const hasEntityContext = validNames.size > 0 || validIds.size > 0;

  // Collect defined custom functions for `func_call` validation
  const definedFunctions = new Set<string>();
  for (const blk of Object.values(graph.blocks)) {
    if (blk.opcode === 'func_define') {
      const fnName = String(blk.inputs.NAME?.literal ?? '').trim().toLowerCase();
      if (fnName) definedFunctions.add(fnName);
    }
  }

  for (const blk of Object.values(graph.blocks)) {
    const def = getBlockDefinition(blk.opcode);
    if (!def) {
      addDiag({
        blockId: blk.id,
        severity: 'error',
        message: `Unknown block opcode "${blk.opcode}".`,
        fixHint: 'Delete this block and replace it from the palette.',
      });
      continue;
    }

    // Warn on floating unattached stack/C-blocks (not under a Hat)
    if ((def.shape === 'STACK' || def.shape === 'C_BLOCK') && !blk.parentId) {
      addDiag({
        blockId: blk.id,
        severity: 'warning',
        message: 'Disconnected block — attach under a Hat event (like "When Game Starts") to run.',
        fixHint: 'Drag this block under an Event hat block so it executes in Play Mode.',
      });
    }

    // Check custom function calls reference a defined custom block
    if (blk.opcode === 'func_call' || blk.opcode === 'ctrl_run_script' || blk.opcode === 'ctrl_run_script_wait') {
      const targetFn = String(blk.inputs.NAME?.literal ?? blk.inputs.SCRIPT?.literal ?? '').trim();
      if (targetFn && definedFunctions.size > 0 && !definedFunctions.has(targetFn.toLowerCase())) {
        addDiag({
          blockId: blk.id,
          severity: 'warning',
          message: `Custom block "${targetFn}" is not defined in this workspace.`,
          fixHint: 'Click "+ Make a Block" or add a "Define Function" hat with the same name.',
        });
      }
    }

    // Check every socket on the block
    for (const tok of def.tokens) {
      if (tok.kind !== 'socket' || !tok.socketName) continue;
      const inp = blk.inputs[tok.socketName];
      if (!inp) continue;

      // Missing connected block reference
      if (inp.blockId && !graph.blocks[inp.blockId]) {
        addDiag({
          blockId: blk.id,
          severity: 'error',
          message: `Socket "${tok.socketName}" points to a deleted block.`,
          fixHint: 'Drop a reporter block into this socket or type a value.',
        });
        continue;
      }

      // Check empty boolean condition on If / While / Repeat Until
      if (tok.socketType === 'boolean' && !inp.blockId && (blk.opcode === 'ctrl_if' || blk.opcode === 'ctrl_if_else' || blk.opcode === 'ctrl_while' || blk.opcode === 'ctrl_repeat_until')) {
        addDiag({
          blockId: blk.id,
          severity: 'warning',
          message: 'Condition socket is empty (always evaluates to false).',
          fixHint: 'Drop a hexagonal Sensing or Operator boolean block into the <> socket.',
        });
      }

      if (inp.blockId) continue;

      // Check scene entity dropdown references
      if (hasEntityContext && isEntityDropdownSocket(blk.opcode, tok.socketName)) {
        const val = String(inp.literal ?? '').trim();
        const upper = val.toUpperCase();
        if (
          val &&
          !BUILTIN_TARGET_KEYWORDS.has(upper) &&
          !validIds.has(val) &&
          !validNames.has(val.toLowerCase())
        ) {
          addDiag({
            blockId: blk.id,
            severity: 'error',
            message: `Object "${val}" does not exist in the scene.`,
            fixHint: 'Pick an existing object from the dropdown or spawn it in the World Editor.',
          });
        }
      }

      // Check animation clip names when model has clips
      if (
        validClips.size > 0 &&
        (blk.opcode === 'anim_play' ||
          blk.opcode === 'anim_play_once' ||
          blk.opcode === 'anim_loop' ||
          blk.opcode === 'play_animation_once') &&
        (tok.socketName === 'CLIP' || tok.socketName === 'NAME')
      ) {
        const clip = String(inp.literal ?? '').trim().toLowerCase();
        if (clip && clip !== 'default' && !validClips.has(clip)) {
          addDiag({
            blockId: blk.id,
            severity: 'warning',
            message: `Animation "${inp.literal}" was not found on this model.`,
            fixHint: `Try one of: ${Array.from(validClips).join(', ')}.`,
          });
        }
      }
    }
  }

  return byBlock;
}

// ============================================================================
// 2. BLOCK DESCRIPTIONS & CONCRETE USAGE EXAMPLES
// ============================================================================

const CURATED_BLOCK_EXAMPLES: Record<string, string> = {
  event_when_game_starts: 'Attach "Show Notification" or "Set Variable" below this hat to initialize your game when Play starts.',
  event_every_tick: 'Attach "Move Forward by (0.1)" or "If <Is Key Pressed>" below this hat to run logic every frame.',
  event_when_key_pressed: 'Pick "SPACE" and snap "Apply Force Y (15)" or "Play Animation" underneath for instant jump/action controls.',
  event_when_rig_collides: 'Pick a target object (like a collectible or finish beacon), then snap "Change Variable score +10" or "Trigger Victory" below.',
  ctrl_if: 'Drop a hexagonal Sensing or Operator block like <Distance to object < 4> into the <> slot, then put actions inside.',
  ctrl_if_else: 'Use this for two-way choices: e.g. If <Is Touching Ground?> jump, Else play falling animation.',
  ctrl_wait: 'Place between two actions (like "Show Object" -> "Wait 2 sec" -> "Hide Object") to time events smoothly.',
  ctrl_repeat: 'Put "Move Forward by (1)" inside Repeat (10) to walk 10 steps automatically.',
  cam_follow_object: 'Attach under "When Play Level Starts" and choose your Player object to lock a smooth third-person camera onto it.',
  anim_play_once: 'Attach under "When Key Pressed [E]" to trigger an attack or wave clip once without looping continuously.',
  veh_apply_boost: 'Attach under "When Key Pressed [SPACE]" on a vehicle to trigger a sudden forward nitro burst.',
  net_sync_variable: 'Call after changing a shared score or match state to explicitly sync ONLY that variable across P2P rooms.',
  func_define: 'Create reusable logic once (e.g. "Respawn Hero"), then invoke it from any event using "Call Function".',
};

function formatBlockSignature(def: BlockDefinition): string {
  return def.tokens
    .map((t) => {
      if (t.kind === 'label') return t.text ?? '';
      if (t.socketType === 'boolean') return `<${t.socketName ?? 'cond'}>`;
      return `(${t.defaultValue ?? t.socketName ?? 'value'})`;
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getBlockHelpInfo(opcode: string): BlockHelpInfo | null {
  const def = getBlockDefinition(opcode);
  if (!def) return null;

  const title = formatBlockSignature(def);
  let example = CURATED_BLOCK_EXAMPLES[opcode];
  if (!example) {
    if (def.shape === 'HAT') {
      example = `Start a script with "${title}", then snap action blocks beneath its puzzle tab.`;
    } else if (def.shape === 'BOOLEAN') {
      example = `Drop "${title}" into the hexagonal < > socket of an "If" or "While" block.`;
    } else if (def.shape === 'REPORTER_NUMBER' || def.shape === 'REPORTER_STRING') {
      example = `Drop "${title}" into any rounded ( ) number/text input socket on another block.`;
    } else if (def.shape === 'C_BLOCK') {
      example = `Snap one or more action blocks inside the mouth of "${title}" to control when they run.`;
    } else {
      example = `Snap "${title}" under a Hat block like "When Game Starts" or "When Key Pressed".`;
    }
  }

  return {
    opcode: def.opcode,
    title,
    category: def.category,
    description: def.tooltip || `Executes ${title}.`,
    example,
  };
}

// ============================================================================
// 3. SCRATCH WORKSPACE UNDO / REDO HISTORY
// ============================================================================

export class BlockGraphHistory {
  private undoStack: Array<{ label: string; graph: BlockWorkspaceGraph }> = [];
  private redoStack: Array<{ label: string; graph: BlockWorkspaceGraph }> = [];
  private readonly maxSteps: number;

  constructor(maxSteps = 50) {
    this.maxSteps = Math.max(5, maxSteps);
  }

  private clone(g: BlockWorkspaceGraph): BlockWorkspaceGraph {
    return JSON.parse(JSON.stringify(g)) as BlockWorkspaceGraph;
  }

  public push(label: string, snapshotBeforeEdit: BlockWorkspaceGraph): void {
    this.undoStack.push({ label, graph: this.clone(snapshotBeforeEdit) });
    while (this.undoStack.length > this.maxSteps) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public getUndoCount(): number {
    return this.undoStack.length;
  }

  public getRedoCount(): number {
    return this.redoStack.length;
  }

  public undo(currentGraph: BlockWorkspaceGraph): { label: string; graph: BlockWorkspaceGraph } | null {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    this.redoStack.push({ label: prev.label, graph: this.clone(currentGraph) });
    return { label: prev.label, graph: this.clone(prev.graph) };
  }

  public redo(currentGraph: BlockWorkspaceGraph): { label: string; graph: BlockWorkspaceGraph } | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push({ label: next.label, graph: this.clone(currentGraph) });
    return { label: next.label, graph: this.clone(next.graph) };
  }

  public clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}

// ============================================================================
// 4. INTERACTIVE STEP-THROUGH DEBUGGER & VARIABLE INSPECTOR
// ============================================================================

export interface DebugStepItem {
  blockId: string;
  opcode: string;
  label: string;
  depth: number;
}

export interface VariableInspectorSnapshot {
  globals: Array<{ name: string; value: string; type: string }>;
  locals: Array<{ name: string; value: string; type: string }>;
  lists: Array<{ name: string; length: number; preview: string }>;
  networkSynced: Array<{ name: string; value: string }>;
}

/**
 * Collects the ordered list of blocks underneath a Hat block for step-by-step inspection.
 */
export function buildExecutionStepPlan(
  graph: BlockWorkspaceGraph,
  hatBlockId: string
): DebugStepItem[] {
  const steps: DebugStepItem[] = [];
  const visited = new Set<string>();

  const walk = (id: string | null, depth: number) => {
    let cur = id;
    while (cur && !visited.has(cur)) {
      visited.add(cur);
      const blk = graph.blocks[cur];
      if (!blk) break;
      const def = getBlockDefinition(blk.opcode);
      steps.push({
        blockId: blk.id,
        opcode: blk.opcode,
        label: def ? formatBlockSignature(def) : blk.opcode,
        depth,
      });
      if (blk.substackId) walk(blk.substackId, depth + 1);
      if (blk.substack2Id) walk(blk.substack2Id, depth + 1);
      cur = blk.nextId;
    }
  };

  const hat = graph.blocks[hatBlockId];
  if (hat) {
    walk(hat.nextId, 0);
  }
  return steps;
}

/**
 * Extracts a clean, live variable inspector snapshot (Global, Local, Lists, and Network-Synced)
 * from a ScratchRuntimeEngine and/or workspace graph variables.
 */
export function collectVariableInspectorSnapshot(params: {
  runtime?: ScratchRuntimeEngine | null;
  entityId?: string;
  projectGlobals?: Record<string, number>;
  graphVariables?: Record<string, number>;
}): VariableInspectorSnapshot {
  const globalsMap = new Map<string, unknown>();
  if (params.graphVariables) {
    for (const [k, v] of Object.entries(params.graphVariables)) globalsMap.set(k, v);
  }
  if (params.projectGlobals) {
    for (const [k, v] of Object.entries(params.projectGlobals)) globalsMap.set(k, v);
  }

  const locals: Array<{ name: string; value: string; type: string }> = [];
  const lists: Array<{ name: string; length: number; preview: string }> = [];
  const networkSynced: Array<{ name: string; value: string }> = [];

  const rt = params.runtime;
  if (rt) {
    for (const [k, v] of Object.entries(rt.variables || {})) {
      globalsMap.set(k, v);
    }
    for (const [k, v] of Object.entries(rt.customParams || {})) {
      locals.push({ name: k, value: formatDebugVal(v), type: typeof v });
    }
    for (const [name, arr] of Object.entries(rt.lists || {})) {
      const listArr = Array.isArray(arr) ? arr : [];
      lists.push({
        name,
        length: listArr.length,
        preview:
          listArr.slice(0, 4).map(formatDebugVal).join(', ') + (listArr.length > 4 ? '…' : ''),
      });
    }
    if (rt.multiplayer?.networkedVariables) {
      for (const [k, v] of Object.entries(rt.multiplayer.networkedVariables)) {
        networkSynced.push({ name: k, value: formatDebugVal(v) });
      }
    }
  }

  const globals = Array.from(globalsMap.entries()).map(([name, val]) => ({
    name,
    value: formatDebugVal(val),
    type: typeof val,
  }));

  return { globals, locals, lists, networkSynced };
}

function formatDebugVal(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (typeof v === 'object') {
    try {
      return JSON.stringify(v);
    } catch {
      return '[Object]';
    }
  }
  return String(v);
}

/**
 * Stateful Step-Through Debugger that executes one Scratch block at a time against a live host.
 */
export class ScratchStepDebugger {
  public hatBlockId: string | null = null;
  public steps: DebugStepItem[] = [];
  public cursor = 0;
  public activeBlockId: string | null = null;
  public log: string[] = [];

  public loadHat(graph: BlockWorkspaceGraph, hatBlockId: string): void {
    this.hatBlockId = hatBlockId;
    this.steps = buildExecutionStepPlan(graph, hatBlockId);
    this.cursor = 0;
    this.activeBlockId = this.steps[0]?.blockId ?? null;
    this.log = [
      this.steps.length > 0
        ? `Loaded ${this.steps.length} step(s). Click "Step Next" to execute block-by-block.`
        : 'This Hat block has no attached blocks yet.',
    ];
  }

  public reset(): void {
    this.cursor = 0;
    this.activeBlockId = this.steps[0]?.blockId ?? null;
    this.log = ['Debugger reset to start of script.'];
  }

  public clear(): void {
    this.hatBlockId = null;
    this.steps = [];
    this.cursor = 0;
    this.activeBlockId = null;
    this.log = [];
  }

  /**
   * Executes the current single block against `host` and advances the instruction pointer.
   */
  public async stepOnce(
    graph: BlockWorkspaceGraph,
    host: VoxlBlockHost | null
  ): Promise<{ done: boolean; executedBlockId: string | null; message: string }> {
    if (this.steps.length === 0 || this.cursor >= this.steps.length) {
      this.activeBlockId = null;
      const msg = 'Reached end of script. Click Reset to step again.';
      this.log.push(msg);
      return { done: true, executedBlockId: null, message: msg };
    }

    const step = this.steps[this.cursor];
    const blk: WorkspaceBlock | undefined = graph.blocks[step.blockId];
    this.activeBlockId = step.blockId;

    let msg = `Step ${this.cursor + 1}/${this.steps.length}: ${step.label}`;
    if (blk && host) {
      const args: Record<string, unknown> = {};
      for (const [k, inp] of Object.entries(blk.inputs)) {
        if (inp.blockId && graph.blocks[inp.blockId] && host.evalBlock) {
          const child = graph.blocks[inp.blockId];
          const childArgs: Record<string, unknown> = {};
          for (const [ck, cinp] of Object.entries(child.inputs)) {
            childArgs[ck] = cinp.literal;
          }
          args[k] = host.evalBlock(child.opcode, childArgs);
        } else {
          args[k] = inp.literal;
        }
      }

      try {
        if (blk.opcode === 'var_set') {
          host.setVariable(String(args.VAR ?? 'score'), Number(args.VALUE ?? 0));
        } else if (blk.opcode === 'var_change') {
          host.changeVariable(String(args.VAR ?? 'score'), Number(args.VALUE ?? args.DELTA ?? 1));
        } else if (host.execBlock) {
          await host.execBlock(blk.opcode, args);
        }
        msg += ' ✓';
      } catch (err) {
        msg += ` ✕ (${err instanceof Error ? err.message : String(err)})`;
      }
    }

    this.log.push(msg);
    if (this.log.length > 24) this.log.shift();

    this.cursor++;
    const done = this.cursor >= this.steps.length;
    this.activeBlockId = done ? null : this.steps[this.cursor].blockId;

    return { done, executedBlockId: step.blockId, message: msg };
  }
}
