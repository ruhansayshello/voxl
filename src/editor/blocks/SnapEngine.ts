/**
 * SnapEngine.ts — Recursive Block Layout Engine, Sub-Stack Detaching & 28px Magnetic Snapping
 *
 * Implements authentic Scratch 3.0 tactile mechanics:
 * - Dynamic horizontal & vertical block sizing based on labels, nested reporters, and C-block inner stacks
 * - Sub-stack detaching (grabbing a block in the middle of a stack detaches it + everything below it)
 * - 28px spatial magnetic snap detection across:
 *   1. STACK bottom-notch -> STACK/C_BLOCK top-notch (including middle-of-stack insertion!)
 *   2. Root STACK/C_BLOCK top-notch -> Dragged STACK/C_BLOCK bottom-tail notch
 *   3. C_BLOCK inner mouth (`substack` & `substack2`) -> STACK/C_BLOCK top-notch
 *   4. Value socket (`number` / `string`) <-> `REPORTER_NUMBER` / `REPORTER_STRING` pill
 *   5. Hexagonal boolean socket (`boolean`) <-> `BOOLEAN` pointed hexagon (strict type rejection)
 */

import {
  BlockSocketType,
  BlockWorkspaceGraph,
  collectSubtreeBlockIds,
  detachBlockFromParent,
  getBlockDefinition,
  getStackTail,
  isBooleanShape,
  isReporterShape,
  isStackableShape,
  ScratchBlockShape,
  WorkspaceBlock,
} from './BlockRegistry';

export const SNAP_RADIUS_PX = 28;
export const NOTCH_OFFSET_X = 22;
export const C_ARM_WIDTH = 16;
export const C_FOOT_HEIGHT = 16;
export const C_DIVIDER_HEIGHT = 22;
export const MIN_C_MOUTH_HEIGHT = 28;

export interface SocketLayoutBox {
  socketName: string;
  socketType: BlockSocketType;
  /** Offset relative to owning block's top-left corner */
  localX: number;
  localY: number;
  width: number;
  height: number;
  /** Absolute workspace coordinates */
  worldX: number;
  worldY: number;
  occupiedBlockId: string | null;
}

export interface TokenLayoutItem {
  kind: 'label' | 'socket';
  text?: string;
  localX: number;
  localY: number;
  width: number;
  height: number;
  socketBox?: SocketLayoutBox;
}

export interface BlockLayoutMetrics {
  blockId: string;
  shape: ScratchBlockShape;
  worldX: number;
  worldY: number;
  width: number;
  /** Height of the top header bar (or full height for STACK / REPORTER / BOOLEAN) */
  topBarHeight: number;
  /** Inner height of primary C-block mouth */
  mouth1Height: number;
  /** Inner height of secondary C-block mouth (If / Else) */
  mouth2Height: number;
  /** Total height of this single block (including C-mouths and foot, excluding `nextId` siblings below) */
  ownHeight: number;
  /** Total height of this block plus all `nextId` blocks chained below it */
  chainHeight: number;
  tokens: TokenLayoutItem[];
  sockets: Record<string, SocketLayoutBox>;
}

export type SnapConnectionKind =
  | 'next'
  | 'prev'
  | 'substack'
  | 'substack2'
  | 'socket';

export interface SnapCandidate {
  kind: SnapConnectionKind;
  targetBlockId: string;
  socketName?: string;
  socketType?: BlockSocketType;
  /** Workspace X where the dragged root block will land (or ghost preview origin) */
  snapWorldX: number;
  /** Workspace Y where the dragged root block will land */
  snapWorldY: number;
  /** Width of the target socket or notch highlight */
  highlightWidth: number;
  /** Height of the target socket or notch highlight */
  highlightHeight: number;
  distance: number;
}

export interface WorkspaceLayoutMap {
  metrics: Record<string, BlockLayoutMetrics>;
  rootOrder: string[];
}

function estimateTextWidth(text: string, fontSize = 12): number {
  return Math.ceil(text.length * (fontSize * 0.61));
}

export type DropdownLabelResolver = (
  opcode: string,
  socketName: string,
  value: string
) => string | undefined;

/**
 * Pass 1: Bottom-up recursive measurement of block widths, token positions, and C-mouth heights.
 * Pass 2: Top-down propagation of exact `(worldX, worldY)` coordinates from each root block.
 */
export function computeWorkspaceLayout(
  graph: BlockWorkspaceGraph,
  resolveDropdownLabel?: DropdownLabelResolver
): WorkspaceLayoutMap {
  const metrics: Record<string, BlockLayoutMetrics> = {};
  const measuring = new Set<string>();

  const measureBlock = (blockId: string): BlockLayoutMetrics => {
    const existing = metrics[blockId];
    if (existing) return existing;

    const blk = graph.blocks[blockId];
    if (!blk || measuring.has(blockId)) {
      return {
        blockId,
        shape: 'STACK',
        worldX: blk ? blk.x : 0,
        worldY: blk ? blk.y : 0,
        width: 140,
        topBarHeight: 36,
        mouth1Height: 0,
        mouth2Height: 0,
        ownHeight: 36,
        chainHeight: 36,
        tokens: [],
        sockets: {},
      };
    }

    measuring.add(blockId);
    const def = getBlockDefinition(blk.opcode);
    const isExpr = isReporterShape(def.shape) || isBooleanShape(def.shape);
    const padLeft = def.shape === 'BOOLEAN' ? 16 : isExpr ? 11 : 13;
    const padRight = def.shape === 'BOOLEAN' ? 16 : isExpr ? 11 : 14;
    const tokenGap = 7;

    let cursorX = padLeft;
    let maxTokenHeight = isExpr ? 24 : 26;
    const tokenItems: TokenLayoutItem[] = [];
    const sockets: Record<string, SocketLayoutBox> = {};

    for (let i = 0; i < def.tokens.length; i++) {
      const tok = def.tokens[i];
      if (tok.kind === 'label') {
        const text = tok.text || '';
        const w = estimateTextWidth(text, isExpr ? 11.5 : 12);
        const h = 20;
        tokenItems.push({
          kind: 'label',
          text,
          localX: cursorX,
          localY: 0,
          width: w,
          height: h,
        });
        cursorX += w + tokenGap;
      } else if (tok.kind === 'socket' && tok.socketName) {
        const inpState = blk.inputs[tok.socketName] || {
          literal: tok.defaultValue ?? '',
          blockId: null,
        };
        const sType = tok.socketType || 'number';

        let sockW = 48;
        let sockH = 22;

        if (inpState.blockId && graph.blocks[inpState.blockId]) {
          // A child reporter or boolean block is snapped inside this socket -> expand socket to fit it!
          const childM = measureBlock(inpState.blockId);
          sockW = childM.width;
          sockH = childM.ownHeight;
        } else if (sType === 'boolean') {
          sockW = 46;
          sockH = 22;
        } else if (sType === 'dropdown') {
          const dynamicLabel = resolveDropdownLabel?.(
            blk.opcode,
            tok.socketName,
            String(inpState.literal)
          );
          const opt = tok.options?.find((o) => o.value === String(inpState.literal));
          const displayLabel = dynamicLabel ?? (opt ? opt.label : String(inpState.literal));
          sockW = Math.max(64, Math.min(240, estimateTextWidth(displayLabel, 11.5) + 36));
          sockH = 23;
        } else if (sType === 'string') {
          const strVal = String(inpState.literal || '');
          sockW = Math.max(88, Math.min(210, estimateTextWidth(strVal, 11) + 22));
          sockH = 23;
        } else {
          const numStr = String(inpState.literal ?? 0);
          sockW = Math.max(46, estimateTextWidth(numStr, 11.5) + 20);
          sockH = 23;
        }

        maxTokenHeight = Math.max(maxTokenHeight, sockH);
        const sockBox: SocketLayoutBox = {
          socketName: tok.socketName,
          socketType: sType,
          localX: cursorX,
          localY: 0,
          width: sockW,
          height: sockH,
          worldX: 0,
          worldY: 0,
          occupiedBlockId:
            inpState.blockId && graph.blocks[inpState.blockId] ? inpState.blockId : null,
        };
        sockets[tok.socketName] = sockBox;
        tokenItems.push({
          kind: 'socket',
          localX: cursorX,
          localY: 0,
          width: sockW,
          height: sockH,
          socketBox: sockBox,
        });
        cursorX += sockW + tokenGap;
      }
    }

    const minWidth =
      def.shape === 'HAT'
        ? 176
        : def.shape === 'C_BLOCK'
          ? 162
          : isExpr
            ? 68
            : 148;
    const width = Math.max(minWidth, cursorX - tokenGap + padRight);
    const hatArchExtra = def.shape === 'HAT' ? 11 : 0;
    const topBarHeight = maxTokenHeight + (isExpr ? 8 : 14) + hatArchExtra;

    // Vertically center tokens within the header bar
    const contentMidY = hatArchExtra + (topBarHeight - hatArchExtra) * 0.5;
    for (let i = 0; i < tokenItems.length; i++) {
      const item = tokenItems[i];
      item.localY = Math.round(contentMidY - item.height * 0.5);
      if (item.socketBox) {
        item.socketBox.localY = item.localY;
      }
    }

    // Measure C_BLOCK inner mouths
    let mouth1Height = 0;
    let mouth2Height = 0;
    let ownHeight = topBarHeight;

    if (def.shape === 'C_BLOCK') {
      if (blk.substackId && graph.blocks[blk.substackId]) {
        const sub1 = measureBlock(blk.substackId);
        mouth1Height = Math.max(MIN_C_MOUTH_HEIGHT, sub1.chainHeight);
      } else {
        mouth1Height = MIN_C_MOUTH_HEIGHT;
      }

      if (def.hasSecondSubstack) {
        if (blk.substack2Id && graph.blocks[blk.substack2Id]) {
          const sub2 = measureBlock(blk.substack2Id);
          mouth2Height = Math.max(MIN_C_MOUTH_HEIGHT, sub2.chainHeight);
        } else {
          mouth2Height = MIN_C_MOUTH_HEIGHT;
        }
        ownHeight =
          topBarHeight + mouth1Height + C_DIVIDER_HEIGHT + mouth2Height + C_FOOT_HEIGHT;
      } else {
        ownHeight = topBarHeight + mouth1Height + C_FOOT_HEIGHT;
      }
    }

    let chainHeight = ownHeight;
    if (blk.nextId && graph.blocks[blk.nextId]) {
      const nextM = measureBlock(blk.nextId);
      chainHeight = ownHeight + nextM.chainHeight;
    }

    const result: BlockLayoutMetrics = {
      blockId,
      shape: def.shape,
      worldX: blk.x,
      worldY: blk.y,
      width,
      topBarHeight,
      mouth1Height,
      mouth2Height,
      ownHeight,
      chainHeight,
      tokens: tokenItems,
      sockets,
    };

    metrics[blockId] = result;
    measuring.delete(blockId);
    return result;
  };

  for (const id of Object.keys(graph.blocks)) {
    measureBlock(id);
  }

  // Pass 2: Assign world coordinates top-down from root blocks
  const positioned = new Set<string>();
  const assignWorldCoords = (blockId: string, wx: number, wy: number) => {
    if (positioned.has(blockId)) return;
    positioned.add(blockId);

    const blk = graph.blocks[blockId];
    const m = metrics[blockId];
    if (!blk || !m) return;

    m.worldX = wx;
    m.worldY = wy;
    blk.x = wx;
    blk.y = wy;

    for (const sock of Object.values(m.sockets)) {
      sock.worldX = wx + sock.localX;
      sock.worldY = wy + sock.localY;
      if (sock.occupiedBlockId && graph.blocks[sock.occupiedBlockId]) {
        assignWorldCoords(sock.occupiedBlockId, sock.worldX, sock.worldY);
      }
    }

    if (m.shape === 'C_BLOCK') {
      if (blk.substackId && graph.blocks[blk.substackId]) {
        assignWorldCoords(blk.substackId, wx + C_ARM_WIDTH, wy + m.topBarHeight);
      }
      if (blk.substack2Id && graph.blocks[blk.substack2Id]) {
        const mouth2TopY = wy + m.topBarHeight + m.mouth1Height + C_DIVIDER_HEIGHT;
        assignWorldCoords(blk.substack2Id, wx + C_ARM_WIDTH, mouth2TopY);
      }
    }

    if (blk.nextId && graph.blocks[blk.nextId]) {
      assignWorldCoords(blk.nextId, wx, wy + m.ownHeight);
    }
  };

  const rootOrder: string[] = [];
  for (const blk of Object.values(graph.blocks)) {
    if (!blk.parentId || !graph.blocks[blk.parentId]) {
      rootOrder.push(blk.id);
      assignWorldCoords(blk.id, blk.x, blk.y);
    }
  }

  return { metrics, rootOrder };
}

/**
 * Checks whether a dragged block shape is allowed to drop into a target socket type.
 * Strict Scratch 3.0 typing:
 * - Hexagonal `boolean` socket ONLY accepts `BOOLEAN` blocks (`< >`).
 * - Rounded `number` / `string` socket ONLY accepts `REPORTER_NUMBER` / `REPORTER_STRING` blocks (`( )`).
 */
export function isSocketCompatible(
  draggedShape: ScratchBlockShape,
  socketType: BlockSocketType
): boolean {
  if (socketType === 'boolean') {
    return draggedShape === 'BOOLEAN';
  }
  if (socketType === 'number') {
    return draggedShape === 'REPORTER_NUMBER';
  }
  if (socketType === 'string') {
    return draggedShape === 'REPORTER_STRING' || draggedShape === 'REPORTER_NUMBER';
  }
  return false;
}

/**
 * Finds the closest magnetic snap connection within `snapRadius` (default 28px) in workspace coordinates.
 */
export function findBestSnapCandidate(
  graph: BlockWorkspaceGraph,
  layout: WorkspaceLayoutMap,
  draggedRootId: string,
  dragWorldX: number,
  dragWorldY: number,
  snapRadius = SNAP_RADIUS_PX
): SnapCandidate | null {
  const draggedBlock = graph.blocks[draggedRootId];
  const draggedMetrics = layout.metrics[draggedRootId];
  if (!draggedBlock || !draggedMetrics) return null;

  const excludedIds = collectSubtreeBlockIds(graph, draggedRootId);
  const draggedShape = draggedMetrics.shape;

  let best: SnapCandidate | null = null;

  const consider = (cand: SnapCandidate) => {
    if (cand.distance <= snapRadius && (!best || cand.distance < best.distance)) {
      best = cand;
    }
  };

  // CASE A: Dragged block is a STACK or C_BLOCK -> can snap to bottom notches, C-mouths, or top notches
  if (isStackableShape(draggedShape)) {
    const dragTopNotchX = dragWorldX + NOTCH_OFFSET_X;
    const dragTopNotchY = dragWorldY;
    const dragBottomNotchX = dragWorldX + NOTCH_OFFSET_X;
    const dragBottomNotchY = dragWorldY + draggedMetrics.chainHeight;

    for (const targetBlk of Object.values(graph.blocks)) {
      if (excludedIds.has(targetBlk.id)) continue;
      const tm = layout.metrics[targetBlk.id];
      if (!tm) continue;

      // 1. Target block's bottom notch (`next`): works on HAT, STACK, and C_BLOCK
      if (tm.shape === 'HAT' || tm.shape === 'STACK' || tm.shape === 'C_BLOCK') {
        const targetBottomNotchX = tm.worldX + NOTCH_OFFSET_X;
        const targetBottomNotchY = tm.worldY + tm.ownHeight;
        const dist = Math.hypot(
          dragTopNotchX - targetBottomNotchX,
          dragTopNotchY - targetBottomNotchY
        );
        consider({
          kind: 'next',
          targetBlockId: targetBlk.id,
          snapWorldX: tm.worldX,
          snapWorldY: targetBottomNotchY,
          highlightWidth: Math.max(tm.width, draggedMetrics.width),
          highlightHeight: draggedMetrics.ownHeight,
          distance: dist,
        });
      }

      // 2. Target C_BLOCK's primary mouth (`substack`) and secondary mouth (`substack2`)
      if (tm.shape === 'C_BLOCK') {
        const mouth1NotchX = tm.worldX + C_ARM_WIDTH + NOTCH_OFFSET_X;
        const mouth1NotchY = tm.worldY + tm.topBarHeight;
        const distMouth1 = Math.hypot(
          dragTopNotchX - mouth1NotchX,
          dragTopNotchY - mouth1NotchY
        );
        consider({
          kind: 'substack',
          targetBlockId: targetBlk.id,
          snapWorldX: tm.worldX + C_ARM_WIDTH,
          snapWorldY: mouth1NotchY,
          highlightWidth: draggedMetrics.width,
          highlightHeight: draggedMetrics.ownHeight,
          distance: distMouth1,
        });

        const tDef = getBlockDefinition(targetBlk.opcode);
        if (tDef.hasSecondSubstack) {
          const mouth2NotchX = tm.worldX + C_ARM_WIDTH + NOTCH_OFFSET_X;
          const mouth2NotchY =
            tm.worldY + tm.topBarHeight + tm.mouth1Height + C_DIVIDER_HEIGHT;
          const distMouth2 = Math.hypot(
            dragTopNotchX - mouth2NotchX,
            dragTopNotchY - mouth2NotchY
          );
          consider({
            kind: 'substack2',
            targetBlockId: targetBlk.id,
            snapWorldX: tm.worldX + C_ARM_WIDTH,
            snapWorldY: mouth2NotchY,
            highlightWidth: draggedMetrics.width,
            highlightHeight: draggedMetrics.ownHeight,
            distance: distMouth2,
          });
        }
      }

      // 3. Target root STACK/C_BLOCK's top notch (`prev`): snap dragged stack above an un-hatted root stack
      if (
        !targetBlk.parentId &&
        isStackableShape(tm.shape)
      ) {
        const targetTopNotchX = tm.worldX + NOTCH_OFFSET_X;
        const targetTopNotchY = tm.worldY;
        const distPrev = Math.hypot(
          dragBottomNotchX - targetTopNotchX,
          dragBottomNotchY - targetTopNotchY
        );
        consider({
          kind: 'prev',
          targetBlockId: targetBlk.id,
          snapWorldX: tm.worldX,
          snapWorldY: tm.worldY - draggedMetrics.chainHeight,
          highlightWidth: draggedMetrics.width,
          highlightHeight: draggedMetrics.ownHeight,
          distance: distPrev,
        });
      }
    }
  }

  // CASE B: Dragged block is a REPORTER `( )` or BOOLEAN `< >` -> check compatible value/boolean sockets
  if (isReporterShape(draggedShape) || isBooleanShape(draggedShape)) {
    const dragLeftX = dragWorldX;
    const dragCenterY = dragWorldY + draggedMetrics.ownHeight * 0.5;

    for (const targetBlk of Object.values(graph.blocks)) {
      if (excludedIds.has(targetBlk.id)) continue;
      const tm = layout.metrics[targetBlk.id];
      if (!tm) continue;

      for (const sock of Object.values(tm.sockets)) {
        if (!isSocketCompatible(draggedShape, sock.socketType)) continue;

        const sockLeftX = sock.worldX;
        const sockCenterY = sock.worldY + sock.height * 0.5;
        const dist = Math.hypot(dragLeftX - sockLeftX, dragCenterY - sockCenterY);

        consider({
          kind: 'socket',
          targetBlockId: targetBlk.id,
          socketName: sock.socketName,
          socketType: sock.socketType,
          snapWorldX: sock.worldX,
          snapWorldY: sock.worldY,
          highlightWidth: sock.width,
          highlightHeight: sock.height,
          distance: dist,
        });
      }
    }
  }

  return best;
}

/**
 * Applies a magnetic snap candidate, splicing pointers cleanly and pushing down any existing blocks.
 */
export function applySnapCandidate(
  graph: BlockWorkspaceGraph,
  draggedRootId: string,
  candidate: SnapCandidate
): void {
  const draggedRoot = graph.blocks[draggedRootId];
  const targetBlock = graph.blocks[candidate.targetBlockId];
  if (!draggedRoot || !targetBlock) return;

  detachBlockFromParent(graph, draggedRootId);

  if (candidate.kind === 'next') {
    const previousNextId = targetBlock.nextId;
    targetBlock.nextId = draggedRoot.id;
    draggedRoot.parentId = targetBlock.id;

    if (previousNextId && graph.blocks[previousNextId] && previousNextId !== draggedRoot.id) {
      const tail = getStackTail(graph, draggedRoot.id);
      tail.nextId = previousNextId;
      graph.blocks[previousNextId].parentId = tail.id;
    }
  } else if (candidate.kind === 'substack') {
    const previousSubId = targetBlock.substackId;
    targetBlock.substackId = draggedRoot.id;
    draggedRoot.parentId = targetBlock.id;

    if (previousSubId && graph.blocks[previousSubId] && previousSubId !== draggedRoot.id) {
      const tail = getStackTail(graph, draggedRoot.id);
      tail.nextId = previousSubId;
      graph.blocks[previousSubId].parentId = tail.id;
    }
  } else if (candidate.kind === 'substack2') {
    const previousSub2Id = targetBlock.substack2Id;
    targetBlock.substack2Id = draggedRoot.id;
    draggedRoot.parentId = targetBlock.id;

    if (previousSub2Id && graph.blocks[previousSub2Id] && previousSub2Id !== draggedRoot.id) {
      const tail = getStackTail(graph, draggedRoot.id);
      tail.nextId = previousSub2Id;
      graph.blocks[previousSub2Id].parentId = tail.id;
    }
  } else if (candidate.kind === 'prev') {
    draggedRoot.parentId = null;
    draggedRoot.x = candidate.snapWorldX;
    draggedRoot.y = candidate.snapWorldY;
    const tail = getStackTail(graph, draggedRoot.id);
    tail.nextId = targetBlock.id;
    targetBlock.parentId = tail.id;
  } else if (candidate.kind === 'socket' && candidate.socketName) {
    const sockState = targetBlock.inputs[candidate.socketName];
    if (sockState) {
      // If another reporter was previously occupying this socket, bump it out as a floating block
      if (sockState.blockId && graph.blocks[sockState.blockId] && sockState.blockId !== draggedRoot.id) {
        const displaced = graph.blocks[sockState.blockId];
        displaced.parentId = null;
        displaced.x = candidate.snapWorldX + 24;
        displaced.y = candidate.snapWorldY + 34;
      }
      sockState.blockId = draggedRoot.id;
      draggedRoot.parentId = targetBlock.id;
    }
  }
}
