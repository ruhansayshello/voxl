/**
 * WorkspaceSerializer.ts — Compact Save/Load JSON & URL-Hash Export for Scratch Block Workspaces
 *
 * Serializes and deserializes `BlockWorkspaceGraph` (block IDs, coordinates, parent/next/substack/input
 * links, custom variables, and pan/zoom state) into a compact JSON schema suitable for single-file
 * `.html` embedding or URL-hash sharing.
 */

import {
  BLOCK_DEFINITIONS,
  BlockInputState,
  BlockWorkspaceGraph,
  createDefaultEntityWorkspaceGraph,
  getBlockDefinition,
  WorkspaceBlock,
} from './BlockRegistry';

export interface CompactSerializedBlock {
  /** opcode */
  o: string;
  /** x coordinate */
  x: number;
  /** y coordinate */
  y: number;
  /** parentId */
  p?: string | null;
  /** nextId */
  n?: string | null;
  /** substackId */
  s1?: string | null;
  /** substack2Id */
  s2?: string | null;
  /** inputs: socketName -> [literal, blockId] */
  i?: Record<string, [string | number, string | null]>;
}

export interface CompactWorkspacePayload {
  v: 1;
  pan: [number, number, number];
  vars: Record<string, number>;
  blocks: Record<string, CompactSerializedBlock>;
  ext?: string[];
}

/**
 * Serializes a `BlockWorkspaceGraph` into a compact, deterministic JSON string.
 */
export function serializeWorkspace(
  graph: BlockWorkspaceGraph,
  pretty = false
): string {
  const compactBlocks: Record<string, CompactSerializedBlock> = {};

  for (const [id, blk] of Object.entries(graph.blocks)) {
    const inputsCompact: Record<string, [string | number, string | null]> = {};
    for (const [sockName, sockState] of Object.entries(blk.inputs)) {
      inputsCompact[sockName] = [sockState.literal, sockState.blockId];
    }

    const entry: CompactSerializedBlock = {
      o: blk.opcode,
      x: Math.round(blk.x),
      y: Math.round(blk.y),
    };
    if (blk.parentId) entry.p = blk.parentId;
    if (blk.nextId) entry.n = blk.nextId;
    if (blk.substackId) entry.s1 = blk.substackId;
    if (blk.substack2Id) entry.s2 = blk.substack2Id;
    if (Object.keys(inputsCompact).length > 0) {
      entry.i = inputsCompact;
    }

    compactBlocks[id] = entry;
  }

  const payload: CompactWorkspacePayload = {
    v: 1,
    pan: [
      Math.round(graph.panX),
      Math.round(graph.panY),
      Number(graph.zoom.toFixed(2)),
    ],
    vars: { ...graph.variables },
    blocks: compactBlocks,
    ...(Array.isArray(graph.enabledExtensions) && graph.enabledExtensions.length > 0
      ? { ext: [...new Set(graph.enabledExtensions)] }
      : {}),
  };

  return JSON.stringify(payload, null, pretty ? 2 : undefined);
}

/**
 * Deserializes a JSON string (either compact `CompactWorkspacePayload` or full `BlockWorkspaceGraph`)
 * back into a validated, repaired `BlockWorkspaceGraph`.
 */
export function deserializeWorkspace(jsonString: string): BlockWorkspaceGraph {
  try {
    const parsed = JSON.parse(jsonString);
    if (!parsed || typeof parsed !== 'object') {
      return createDefaultEntityWorkspaceGraph('player');
    }

    // Support both compact format (`v === 1`) and direct `BlockWorkspaceGraph`
    if (parsed.v === 1 && parsed.blocks && typeof parsed.blocks === 'object') {
      const payload = parsed as CompactWorkspacePayload;
      const blocks: Record<string, WorkspaceBlock> = {};

      for (const [id, raw] of Object.entries(payload.blocks)) {
        if (!raw || typeof raw.o !== 'string') continue;
        const opcode = BLOCK_DEFINITIONS[raw.o] ? raw.o : 'voxel_carve_sphere';
        const def = getBlockDefinition(opcode);

        const inputs: Record<string, BlockInputState> = {};
        for (const tok of def.tokens) {
          if (tok.kind === 'socket' && tok.socketName) {
            const savedTuple = raw.i && raw.i[tok.socketName];
            inputs[tok.socketName] = {
              literal:
                savedTuple && savedTuple[0] !== undefined
                  ? savedTuple[0]
                  : (tok.defaultValue ?? 0),
              blockId:
                savedTuple && typeof savedTuple[1] === 'string'
                  ? savedTuple[1]
                  : null,
            };
          }
        }

        blocks[id] = {
          id,
          opcode,
          x: Number.isFinite(raw.x) ? raw.x : 40,
          y: Number.isFinite(raw.y) ? raw.y : 40,
          parentId: typeof raw.p === 'string' ? raw.p : null,
          nextId: typeof raw.n === 'string' ? raw.n : null,
          substackId: typeof raw.s1 === 'string' ? raw.s1 : null,
          substack2Id: typeof raw.s2 === 'string' ? raw.s2 : null,
          inputs,
        };
      }

      // Repair any dangling references
      for (const blk of Object.values(blocks)) {
        if (blk.parentId && !blocks[blk.parentId]) blk.parentId = null;
        if (blk.nextId && !blocks[blk.nextId]) blk.nextId = null;
        if (blk.substackId && !blocks[blk.substackId]) blk.substackId = null;
        if (blk.substack2Id && !blocks[blk.substack2Id]) blk.substack2Id = null;
        for (const inp of Object.values(blk.inputs)) {
          if (inp.blockId && !blocks[inp.blockId]) {
            inp.blockId = null;
          }
        }
      }

      const panArr = Array.isArray(payload.pan) ? payload.pan : [24, 22, 1];
      return {
        blocks,
        variables:
          payload.vars && typeof payload.vars === 'object'
            ? { ...payload.vars }
            : { score: 0, crystals: 0, energy: 100 },
        panX: Number.isFinite(panArr[0]) ? panArr[0] : 24,
        panY: Number.isFinite(panArr[1]) ? panArr[1] : 22,
        zoom: Number.isFinite(panArr[2]) ? Math.max(0.45, Math.min(1.75, panArr[2])) : 1,
        ...(Array.isArray(payload.ext)
          ? { enabledExtensions: payload.ext.filter((x): x is string => typeof x === 'string') }
          : {}),
      };
    }

    // Fallback: direct BlockWorkspaceGraph JSON (validated & repaired)
    if (parsed.blocks && typeof parsed.blocks === 'object') {
      const blocks: Record<string, WorkspaceBlock> = {};
      for (const [id, rawVal] of Object.entries(parsed.blocks as Record<string, unknown>)) {
        if (!rawVal || typeof rawVal !== 'object') continue;
        const raw = rawVal as Partial<WorkspaceBlock>;
        if (typeof raw.opcode !== 'string') continue;
        const opcode = BLOCK_DEFINITIONS[raw.opcode] ? raw.opcode : 'voxel_carve_sphere';
        const def = getBlockDefinition(opcode);

        const inputs: Record<string, BlockInputState> = {};
        const rawInputs = raw.inputs && typeof raw.inputs === 'object' ? raw.inputs : {};
        for (const tok of def.tokens) {
          if (tok.kind === 'socket' && tok.socketName) {
            const savedInp = (rawInputs as Record<string, Partial<BlockInputState>>)[tok.socketName];
            inputs[tok.socketName] = {
              literal:
                savedInp && (typeof savedInp.literal === 'string' || typeof savedInp.literal === 'number')
                  ? savedInp.literal
                  : (tok.defaultValue ?? 0),
              blockId:
                savedInp && typeof savedInp.blockId === 'string' ? savedInp.blockId : null,
            };
          }
        }

        blocks[id] = {
          id,
          opcode,
          x: Number.isFinite(raw.x) ? Number(raw.x) : 40,
          y: Number.isFinite(raw.y) ? Number(raw.y) : 40,
          parentId: typeof raw.parentId === 'string' ? raw.parentId : null,
          nextId: typeof raw.nextId === 'string' ? raw.nextId : null,
          substackId: typeof raw.substackId === 'string' ? raw.substackId : null,
          substack2Id: typeof raw.substack2Id === 'string' ? raw.substack2Id : null,
          inputs,
        };
      }

      // Repair any dangling references
      for (const blk of Object.values(blocks)) {
        if (blk.parentId && !blocks[blk.parentId]) blk.parentId = null;
        if (blk.nextId && !blocks[blk.nextId]) blk.nextId = null;
        if (blk.substackId && !blocks[blk.substackId]) blk.substackId = null;
        if (blk.substack2Id && !blocks[blk.substack2Id]) blk.substack2Id = null;
        for (const inp of Object.values(blk.inputs)) {
          if (inp.blockId && !blocks[inp.blockId]) {
            inp.blockId = null;
          }
        }
      }

      const rawZoom = Number(parsed.zoom);
      return {
        blocks,
        variables:
          parsed.variables && typeof parsed.variables === 'object'
            ? { ...parsed.variables }
            : { score: 0, crystals: 0, energy: 100 },
        panX: Number.isFinite(Number(parsed.panX)) ? Number(parsed.panX) : 24,
        panY: Number.isFinite(Number(parsed.panY)) ? Number(parsed.panY) : 22,
        zoom: Number.isFinite(rawZoom) && rawZoom > 0 ? Math.max(0.45, Math.min(1.75, rawZoom)) : 1,
        ...(Array.isArray(parsed.enabledExtensions)
          ? {
              enabledExtensions: parsed.enabledExtensions.filter(
                (x: unknown): x is string => typeof x === 'string'
              ),
            }
          : {}),
      };
    }
  } catch {
    // Fall through to default graph
  }

  return createDefaultEntityWorkspaceGraph('player');
}

/**
 * Encodes a `BlockWorkspaceGraph` into a URL-safe base64 hash fragment.
 */
export function encodeWorkspaceToUrlHash(graph: BlockWorkspaceGraph): string {
  const json = serializeWorkspace(graph, false);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === 'function') {
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  return encodeURIComponent(json);
}

/**
 * Decodes a URL-safe base64 hash fragment back into a `BlockWorkspaceGraph`.
 */
export function decodeWorkspaceFromUrlHash(hash: string): BlockWorkspaceGraph {
  const cleaned = hash.replace(/^#/, '').trim();
  if (!cleaned) return createDefaultEntityWorkspaceGraph('player');
  try {
    if (typeof atob === 'function' && !cleaned.startsWith('{') && !cleaned.startsWith('%7B')) {
      const base64 = cleaned.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '==='.slice((base64.length + 3) % 4);
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const json = new TextDecoder().decode(bytes);
      return deserializeWorkspace(json);
    }
    return deserializeWorkspace(decodeURIComponent(cleaned));
  } catch {
    return createDefaultEntityWorkspaceGraph('player');
  }
}
