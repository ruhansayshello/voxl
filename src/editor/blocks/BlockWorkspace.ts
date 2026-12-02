/**
 * BlockWorkspace.ts — Interactive Pan/Zoom Canvas, Dynamic SVG Puzzle-Piece Renderer,
 * Flyout Palette Cloner, Ghost Snap Preview & Live JIT Compiler Inspector
 *
 * 100% Zero External Dependencies — Pure TypeScript, HTML5/SVG `<path>`, and Pointer Events.
 */

import {
  BLOCK_DEFINITIONS,
  BlockDefinition,
  BlockWorkspaceGraph,
  buildCollisionTargetOptions,
  collectSubtreeBlockIds,
  createWorkspaceBlock,
  deleteBlockSubtree,
  detachBlockFromParent,
  formatCollisionTargetLabel,
  getBlockDefinition,
  isBooleanShape,
  isEntityDropdownSocket,
  isReporterShape,
  SCRATCH_CATEGORIES,
  ScratchCategoryId,
  WorkspaceBlock,
} from './BlockRegistry';
import {
  addExtensionToGraph,
  detectUsedExtensionsInGraph,
  findDisabledExtensionMatches,
  getEffectiveEnabledExtensions,
  getExtensionBlockCount,
  getVisibleCategoriesForGraph,
  getVisibleCategoryIdSet,
  removeExtensionFromGraph,
  SCRATCH_EXTENSIONS,
} from './ScratchExtensions';
import {
  applySnapCandidate,
  BlockLayoutMetrics,
  C_ARM_WIDTH,
  C_DIVIDER_HEIGHT,
  C_FOOT_HEIGHT,
  computeWorkspaceLayout,
  findBestSnapCandidate,
  NOTCH_OFFSET_X,
  SNAP_RADIUS_PX,
  SnapCandidate,
  WorkspaceLayoutMap,
} from './SnapEngine';
import {
  CompiledWorkspaceProgram,
  compileWorkspaceToJIT,
  VoxlBlockHost,
} from './BlockCompiler';
import {
  deserializeWorkspace,
  serializeWorkspace,
} from './WorkspaceSerializer';
import {
  BLOCK_SURFACE,
  buildCategoryAccentBarSvg,
  buildRecessedSocketMarkup,
  buildSnapGhostPathMarkup,
  buildThemedBlockPathMarkup,
} from '../theme/BlockTheme';
import {
  analyzeBlockGraph,
  BlockDiagnostic,
  BlockGraphHistory,
  collectVariableInspectorSnapshot,
  getBlockHelpInfo,
  ScratchStepDebugger,
} from './BlockDiagnostics';
import type { ScratchRuntimeEngine } from './ScratchRuntimeEngine';
import { parseAndRecoverJsonImport } from '../../engine/maker/ProjectReliability';

const SVG_NS = 'http://www.w3.org/2000/svg';

// ============================================================================
// DYNAMIC SVG PUZZLE-PIECE PATH GENERATORS (Authentic Scratch 3.0 Geometry)
// ============================================================================

/**
 * Emits a classic Scratch top puzzle notch or bottom puzzle tab segment along a horizontal edge.
 * Notch starts at `startX` (default `NOTCH_OFFSET_X = 22`) and spans `16px` wide by `4px` deep.
 */
function notchLeftToRight(startX: number, y: number): string {
  return `L ${startX - 8} ${y} l 4 4 l 8 0 l 4 -4`;
}

function tabRightToLeft(startX: number, y: number): string {
  return `L ${startX + 8} ${y} l -4 4 l -8 0 l -4 -4`;
}

/**
 * Generates an SVG `<path d="...">` for a `HAT` block (curved top arch + bottom puzzle tab).
 */
export function buildHatSvgPath(w: number, h: number): string {
  const archW = Math.min(104, w - 24);
  return [
    `M 0 12`,
    `C 18 -3, ${archW - 18} -3, ${archW} 12`,
    `L ${w - 4} 12`,
    `a 4 4 0 0 1 4 4`,
    `L ${w} ${h - 4}`,
    `a 4 4 0 0 1 -4 4`,
    tabRightToLeft(NOTCH_OFFSET_X, h),
    `L 4 ${h}`,
    `a 4 4 0 0 1 -4 -4`,
    `Z`,
  ].join(' ');
}

/**
 * Generates an SVG `<path d="...">` for a standard `STACK` action block (top notch + bottom tab).
 */
export function buildStackSvgPath(w: number, h: number): string {
  return [
    `M 0 4`,
    `a 4 4 0 0 1 4 -4`,
    notchLeftToRight(NOTCH_OFFSET_X, 0),
    `L ${w - 4} 0`,
    `a 4 4 0 0 1 4 4`,
    `L ${w} ${h - 4}`,
    `a 4 4 0 0 1 -4 4`,
    tabRightToLeft(NOTCH_OFFSET_X, h),
    `L 4 ${h}`,
    `a 4 4 0 0 1 -4 -4`,
    `Z`,
  ].join(' ');
}

/**
 * Generates an SVG `<path d="...">` for a `C_BLOCK` (`If <Condition>`, `If / Else`, `Repeat (N)`),
 * dynamically wrapping one or two inner block stack mouths.
 */
export function buildCBlockSvgPath(
  w: number,
  topBarH: number,
  mouth1H: number,
  hasSecondMouth = false,
  mouth2H = 0
): string {
  const arm = C_ARM_WIDTH;
  const innerNotchX = arm + NOTCH_OFFSET_X;
  const m1BottomY = topBarH + mouth1H;

  if (!hasSecondMouth) {
    const totalH = m1BottomY + C_FOOT_HEIGHT;
    return [
      `M 0 4`,
      `a 4 4 0 0 1 4 -4`,
      notchLeftToRight(NOTCH_OFFSET_X, 0),
      `L ${w - 4} 0`,
      `a 4 4 0 0 1 4 4`,
      `L ${w} ${topBarH - 4}`,
      `a 4 4 0 0 1 -4 4`,
      // Inner top ceiling of C-mouth 1 (with puzzle tab pointing down into mouth)
      tabRightToLeft(innerNotchX, topBarH),
      `L ${arm + 3} ${topBarH}`,
      `a 3 3 0 0 0 -3 3`,
      `L ${arm} ${m1BottomY - 3}`,
      `a 3 3 0 0 0 3 3`,
      // Inner bottom floor of C-mouth 1
      notchLeftToRight(innerNotchX, m1BottomY),
      `L ${w - 4} ${m1BottomY}`,
      `a 4 4 0 0 1 4 4`,
      `L ${w} ${totalH - 4}`,
      `a 4 4 0 0 1 -4 4`,
      tabRightToLeft(NOTCH_OFFSET_X, totalH),
      `L 4 ${totalH}`,
      `a 4 4 0 0 1 -4 -4`,
      `Z`,
    ].join(' ');
  }

  // Dual mouth C_BLOCK (`If / Else`)
  const divBottomY = m1BottomY + C_DIVIDER_HEIGHT;
  const m2BottomY = divBottomY + mouth2H;
  const totalH = m2BottomY + C_FOOT_HEIGHT;

  return [
    `M 0 4`,
    `a 4 4 0 0 1 4 -4`,
    notchLeftToRight(NOTCH_OFFSET_X, 0),
    `L ${w - 4} 0`,
    `a 4 4 0 0 1 4 4`,
    `L ${w} ${topBarH - 4}`,
    `a 4 4 0 0 1 -4 4`,
    // Inner ceiling of Mouth 1
    tabRightToLeft(innerNotchX, topBarH),
    `L ${arm + 3} ${topBarH}`,
    `a 3 3 0 0 0 -3 3`,
    `L ${arm} ${m1BottomY - 3}`,
    `a 3 3 0 0 0 3 3`,
    // Top of Else divider bar
    notchLeftToRight(innerNotchX, m1BottomY),
    `L ${w - 4} ${m1BottomY}`,
    `a 4 4 0 0 1 4 4`,
    `L ${w} ${divBottomY - 4}`,
    `a 4 4 0 0 1 -4 4`,
    // Inner ceiling of Mouth 2
    tabRightToLeft(innerNotchX, divBottomY),
    `L ${arm + 3} ${divBottomY}`,
    `a 3 3 0 0 0 -3 3`,
    `L ${arm} ${m2BottomY - 3}`,
    `a 3 3 0 0 0 3 3`,
    // Inner floor of Mouth 2
    notchLeftToRight(innerNotchX, m2BottomY),
    `L ${w - 4} ${m2BottomY}`,
    `a 4 4 0 0 1 4 4`,
    `L ${w} ${totalH - 4}`,
    `a 4 4 0 0 1 -4 4`,
    tabRightToLeft(NOTCH_OFFSET_X, totalH),
    `L 4 ${totalH}`,
    `a 4 4 0 0 1 -4 -4`,
    `Z`,
  ].join(' ');
}

/**
 * Generates an SVG `<path d="...">` for a `REPORTER_NUMBER` / `REPORTER_STRING` rounded pill `( )`.
 */
export function buildReporterPillSvgPath(w: number, h: number): string {
  const r = Math.round(h * 0.5);
  return [
    `M ${r} 0`,
    `L ${w - r} 0`,
    `A ${r} ${r} 0 0 1 ${w - r} ${h}`,
    `L ${r} ${h}`,
    `A ${r} ${r} 0 0 1 ${r} 0`,
    `Z`,
  ].join(' ');
}

/**
 * Generates an SVG `<path d="...">` for a `BOOLEAN` pointed hexagon `< >`.
 */
export function buildBooleanHexSvgPath(w: number, h: number): string {
  const tip = Math.min(12, Math.round(h * 0.5));
  const midY = Math.round(h * 0.5);
  return [
    `M ${tip} 0`,
    `L ${w - tip} 0`,
    `L ${w} ${midY}`,
    `L ${w - tip} ${h}`,
    `L ${tip} ${h}`,
    `L 0 ${midY}`,
    `Z`,
  ].join(' ');
}

/**
 * Dispatches to the appropriate SVG path generator for any `BlockLayoutMetrics`.
 */
export function buildBlockSvgPathForMetrics(
  def: BlockDefinition,
  m: BlockLayoutMetrics
): string {
  switch (def.shape) {
    case 'HAT':
      return buildHatSvgPath(m.width, m.ownHeight);
    case 'C_BLOCK':
      return buildCBlockSvgPath(
        m.width,
        m.topBarHeight,
        m.mouth1Height,
        Boolean(def.hasSecondSubstack),
        m.mouth2Height
      );
    case 'REPORTER_NUMBER':
    case 'REPORTER_STRING':
      return buildReporterPillSvgPath(m.width, m.ownHeight);
    case 'BOOLEAN':
      return buildBooleanHexSvgPath(m.width, m.ownHeight);
    case 'STACK':
    default:
      return buildStackSvgPath(m.width, m.ownHeight);
  }
}

// ============================================================================
// INTERACTIVE BLOCK WORKSPACE CONTROLLER
// ============================================================================

export interface BlockWorkspaceCallbacks {
  getHost(): VoxlBlockHost;
  onGraphChanged(graph: BlockWorkspaceGraph, program: CompiledWorkspaceProgram): void;
  onTestRunProgram(program: CompiledWorkspaceProgram, triggerHatId?: string): void;
  onRequestPlayIn3DWorld(program: CompiledWorkspaceProgram): void;
  onSelectEntityId?(entityId: string): void;
  getRuntime?(): ScratchRuntimeEngine | null;
  getAnimationClips?(): string[];
}

export interface EntitySelectorOption {
  id: string;
  name: string;
  tag: string;
  blockCount: number;
}

interface ActivePointerDragState {
  pointerId: number;
  draggedRootId: string;
  subtreeIds: Set<string>;
  startClientX: number;
  startClientY: number;
  startBlockWorldX: number;
  startBlockWorldY: number;
  currentWorldX: number;
  currentWorldY: number;
  movedDistancePx: number;
  candidate: SnapCandidate | null;
  overTrash: boolean;
  spawnedFromFlyout: boolean;
  hasLeftPalette: boolean;
}

interface ActivePanState {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startPanX: number;
  startPanY: number;
}

export class BlockWorkspace {
  private container: HTMLElement;
  private graph: BlockWorkspaceGraph;
  private callbacks: BlockWorkspaceCallbacks;
  private selectedCategory: ScratchCategoryId | 'all' = 'all';
  private layout: WorkspaceLayoutMap;
  private compiledProgram: CompiledWorkspaceProgram;
  private lastExecutionNotice =
    'Ready — Drag blocks from the left flyout, snap C-blocks & nested reporters, or click "Test Compile & Run".';
  private showSerializerModal = false;
  private serializerFeedback = '';
  private showMakeBlockModal = false;
  private showExtensionsModal = false;
  private extensionFeedback = '';
  private palettePinned = false;
  private inspectorPinned = false;
  private entityOptions: EntitySelectorOption[] = [];
  private activeEntityId = '';
  private searchQuery = '';
  private inspectorTab: 'help' | 'debug' | 'jit' = 'help';
  private selectedHelpOpcode: string = 'event_when_game_starts';
  private collapsedHatIds = new Set<string>();
  private diagnosticsByBlock = new Map<string, BlockDiagnostic[]>();
  private history = new BlockGraphHistory(50);
  private stepDebugger = new ScratchStepDebugger();

  // Live DOM elements for fast pointer updates without full innerHTML rebuild during drag
  private viewportEl: HTMLElement | null = null;
  private transformStageEl: HTMLElement | null = null;
  private paletteZoneEl: HTMLElement | null = null;
  private inspectorZoneEl: HTMLElement | null = null;
  private bodyZoneEl: HTMLElement | null = null;
  private trashBannerEl: HTMLElement | null = null;
  private ghostLayerEl: SVGSVGElement | null = null;
  private blockDomMap = new Map<string, HTMLElement>();
  private windowDragCleanup: (() => void) | null = null;

  // Pointer Drag & Pan state
  private activeDrag: ActivePointerDragState | null = null;
  private activePan: ActivePanState | null = null;
  private spaceKeyDown = false;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;

  constructor(
    container: HTMLElement,
    initialGraph: BlockWorkspaceGraph,
    callbacks: BlockWorkspaceCallbacks
  ) {
    this.container = container;
    this.graph = initialGraph;
    this.callbacks = callbacks;
    this.layout = this.computeLayout();
    this.compiledProgram = compileWorkspaceToJIT(this.graph);

    this.boundKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (e.code === 'Space' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        this.spaceKeyDown = true;
      }
      // Scratch Undo/Redo (Ctrl+Z / Ctrl+Y) when Scratch workspace is visible
      if (
        (e.ctrlKey || e.metaKey) &&
        tag !== 'INPUT' &&
        tag !== 'TEXTAREA' &&
        this.container.offsetParent !== null
      ) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) {
          if (this.performUndo()) e.preventDefault();
        } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
          if (this.performRedo()) e.preventDefault();
        }
      }
    };
    this.boundKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        this.spaceKeyDown = false;
      }
    };
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);

    this.render();
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
  }

  public setGraph(
    graph: BlockWorkspaceGraph,
    entityOptions?: EntitySelectorOption[],
    activeEntityId?: string
  ): void {
    this.graph = graph;
    if (entityOptions) this.entityOptions = entityOptions;
    if (activeEntityId !== undefined) this.activeEntityId = activeEntityId;
    this.recompileAndRender(false);
  }

  public getGraph(): BlockWorkspaceGraph {
    return this.graph;
  }

  public getCompiledProgram(): CompiledWorkspaceProgram {
    return this.compiledProgram;
  }

  public setExecutionNotice(notice: string): void {
    this.lastExecutionNotice = notice;
    const noticeEl = this.container.querySelector<HTMLElement>('#vx-blk-exec-notice');
    if (noticeEl) {
      noticeEl.textContent = notice;
    }
  }

  private resolveDropdownLabel = (
    opcode: string,
    socketName: string,
    value: string
  ): string | undefined => {
    if (isEntityDropdownSocket(opcode, socketName)) {
      return formatCollisionTargetLabel(value, this.entityOptions);
    }
    return undefined;
  };

  private computeLayout(): WorkspaceLayoutMap {
    return computeWorkspaceLayout(this.graph, this.resolveDropdownLabel);
  }

  private getDefaultCollisionTarget(): string {
    const other = this.entityOptions.find((e) => e.id !== this.activeEntityId);
    return other ? `entity:${other.id}` : 'any';
  }

  public openExtensionsGallery(): void {
    this.extensionFeedback = '';
    this.showExtensionsModal = true;
    this.render();
  }

  public enableExtension(extId: string): boolean {
    const added = addExtensionToGraph(this.graph, extId);
    const ext = SCRATCH_EXTENSIONS.find((e) => e.id === extId);
    if (ext && ext.categories.length > 0) {
      this.selectedCategory = ext.categories[0];
    }
    this.lastExecutionNotice = ext
      ? `Extension "${ext.name}" enabled — blocks added to your toolbox.`
      : `Extension "${extId}" enabled.`;
    this.recompileAndRender(true);
    return added;
  }

  private getFilteredFlyoutDefinitions(): BlockDefinition[] {
    const q = this.searchQuery.trim().toLowerCase();
    const visibleCatIds = getVisibleCategoryIdSet(this.graph);
    return Object.values(BLOCK_DEFINITIONS).filter((def) => {
      if (!visibleCatIds.has(def.category)) return false;
      if (this.selectedCategory !== 'all' && def.category !== this.selectedCategory) {
        return false;
      }
      if (!q) return true;
      if (def.opcode.toLowerCase().includes(q)) return true;
      if (def.category.toLowerCase().includes(q)) return true;
      if (def.tooltip.toLowerCase().includes(q)) return true;
      const text = def.tokens
        .map((t) => (t.kind === 'label' ? t.text || '' : t.socketName || ''))
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    });
  }

  private renderFlyoutListContentHtml(filtered: BlockDefinition[]): string {
    const disabledHints = this.searchQuery.trim()
      ? findDisabledExtensionMatches(this.searchQuery, this.graph)
      : [];

    const blocksHtml =
      filtered.length > 0
        ? filtered.map((def) => this.renderFlyoutItemHtml(def)).join('')
        : disabledHints.length === 0
          ? `<div class="vx-bws-empty-note">No blocks match "${this.escapeHtml(this.searchQuery)}". Try "+ Add Extension" below to unlock more block packs.</div>`
          : '';

    const hintsHtml =
      disabledHints.length > 0
        ? `
          <div class="vx-bws-ext-hints">
            <div class="vx-bws-ext-hints-head">MORE BLOCKS IN EXTENSIONS</div>
            ${disabledHints
              .slice(0, 4)
              .map(
                (h) => `
              <button type="button" class="vx-bws-ext-hint-btn" data-quick-add-ext="${this.escapeHtml(
                h.extension.id
              )}">
                <span class="vx-bws-ext-hint-dot" style="background:${h.extension.color}"></span>
                <span class="vx-bws-ext-hint-text">
                  <strong>+ Add ${this.escapeHtml(h.extension.name)}</strong>
                  <small>${h.matchCount} match${h.matchCount === 1 ? '' : 'es'}: ${this.escapeHtml(
                    h.sampleBlockLabels[0] || ''
                  )}</small>
                </span>
              </button>
            `
              )
              .join('')}
          </div>
        `
        : '';

    return `${blocksHtml}${hintsHtml}`;
  }

  private pushHistorySnapshot(label: string): void {
    this.history.push(label, this.graph);
  }

  public performUndo(): boolean {
    const prev = this.history.undo(this.graph);
    if (!prev) return false;
    this.graph = prev.graph;
    this.lastExecutionNotice = `Undid: ${prev.label}`;
    this.recompileAndRender(true);
    return true;
  }

  public performRedo(): boolean {
    const next = this.history.redo(this.graph);
    if (!next) return false;
    this.graph = next.graph;
    this.lastExecutionNotice = `Redid: ${next.label}`;
    this.recompileAndRender(true);
    return true;
  }

  private bindFlyoutItemHandlers(containerEl: ParentNode): void {
    containerEl.querySelectorAll<HTMLElement>('[data-flyout-opcode]').forEach((item) => {
      item.addEventListener('mouseenter', () => {
        const opcode = item.dataset.flyoutOpcode;
        if (opcode && opcode !== this.selectedHelpOpcode) {
          this.selectedHelpOpcode = opcode;
          this.updateBlockHelpCardDom();
        }
      });
      item.addEventListener('pointerdown', (e: PointerEvent) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const opcode = item.dataset.flyoutOpcode;
        if (!opcode) return;

        this.selectedHelpOpcode = opcode;
        this.pushHistorySnapshot(`Add ${opcode}`);

        const worldPt = this.clientToWorkspaceCoords(e.clientX, e.clientY);
        const spawnX = Math.max(8, Math.round(worldPt.x - 36));
        const spawnY = Math.max(8, Math.round(worldPt.y - 16));
        const def = getBlockDefinition(opcode);
        const initialInputs: Record<string, string | number> = {};
        for (const tok of def.tokens) {
          if (tok.kind === 'socket' && tok.socketName && isEntityDropdownSocket(opcode, tok.socketName)) {
            initialInputs[tok.socketName] = this.getDefaultCollisionTarget();
          }
        }
        const newBlk = createWorkspaceBlock(
          opcode,
          spawnX,
          spawnY,
          Object.keys(initialInputs).length > 0 ? initialInputs : undefined
        );
        this.graph.blocks[newBlk.id] = newBlk;

        // Collapse unpinned palette cleanly before spawning/dragging so the canvas is unobstructed
        if (this.paletteZoneEl && !this.palettePinned) {
          this.paletteZoneEl.classList.remove('vx-panel-open');
        }
        if (
          document.activeElement instanceof HTMLElement &&
          this.paletteZoneEl?.contains(document.activeElement)
        ) {
          document.activeElement.blur();
        }

        this.recompileAndRender(true);
        const spawnedEl = this.blockDomMap.get(newBlk.id);
        if (spawnedEl && this.viewportEl) {
          this.startBlockPointerDrag(e, newBlk.id, true);
        }
      });
    });
  }

  private updateBlockHelpCardDom(): void {
    const card = this.container.querySelector<HTMLElement>('#vx-bws-help-card');
    if (!card) return;
    const help = getBlockHelpInfo(this.selectedHelpOpcode);
    if (!help) return;
    card.innerHTML = `
      <div class="vx-bws-help-title">${this.escapeHtml(help.title)}</div>
      <div class="vx-bws-help-desc">${this.escapeHtml(help.description)}</div>
      <div class="vx-bws-help-ex"><b>Example:</b> ${this.escapeHtml(help.example)}</div>
    `;
  }

  private recompileAndRender(notifyHost = true): void {
    this.layout = this.computeLayout();
    this.compiledProgram = compileWorkspaceToJIT(this.graph);
    if (notifyHost) {
      this.callbacks.onGraphChanged(this.graph, this.compiledProgram);
    }
    this.render();
  }

  /**
   * Converts client `(clientX, clientY)` mouse coordinates into workspace world `(worldX, worldY)` coordinates.
   */
  private clientToWorkspaceCoords(clientX: number, clientY: number): { x: number; y: number } {
    if (!this.viewportEl) return { x: 40, y: 40 };
    const rect = this.viewportEl.getBoundingClientRect();
    const zoom = this.graph.zoom || 1;
    const x = (clientX - rect.left - this.graph.panX) / zoom;
    const y = (clientY - rect.top - this.graph.panY) / zoom;
    return { x, y };
  }

  /**
   * Renders the full 3-column Scratch Visual Scripting Studio:
   * 1. Left: Category Rail + Flyout Block Drawer (with Trash Dropzone overlay when dragging)
   * 2. Center: Pan/Zoom SVG Block Canvas with Ghost Snap Silhouette Layer
   * 3. Right: Zero-Overhead JIT Compiled JS Output, Live Variable Watch & "Test Compile & Run"
   */
  public render(): void {
    const wasPaletteOpen = Boolean(this.paletteZoneEl?.classList.contains('vx-panel-open'));
    const wasInspectorOpen = Boolean(this.inspectorZoneEl?.classList.contains('vx-panel-open'));
    this.layout = this.computeLayout();
    this.blockDomMap.clear();

    const visibleCategories = getVisibleCategoriesForGraph(this.graph);
    const visibleCatIds = new Set(visibleCategories.map((c) => c.id));
    if (this.selectedCategory !== 'all' && !visibleCatIds.has(this.selectedCategory)) {
      this.selectedCategory = 'all';
    }
    const enabledExtIds = getEffectiveEnabledExtensions(this.graph);

    const allDefs = this.getFilteredFlyoutDefinitions();
    const categoryCounts = new Map<string, number>();
    let totalEnabledBlockCount = 0;
    for (const def of Object.values(BLOCK_DEFINITIONS)) {
      categoryCounts.set(def.category, (categoryCounts.get(def.category) || 0) + 1);
      if (visibleCatIds.has(def.category)) totalEnabledBlockCount++;
    }

    const totalBlockCount = Object.keys(this.graph.blocks).length;
    const hatCount = this.compiledProgram.allHandlers.length;
    const zoomPct = Math.round((this.graph.zoom || 1) * 100);

    const host = this.callbacks.getHost();
    const posX = host.getEntityProperty('X').toFixed(1);
    const posY = host.getEntityProperty('Y').toFixed(1);
    const posZ = host.getEntityProperty('Z').toFixed(1);
    const hpVal = host.getEntityProperty('HP').toFixed(0);
    const ddaDist = host.getRaycastVoxelDistance().toFixed(1);
    const grounded = host.isGrounded() ? 'TRUE' : 'FALSE';

    // Analyze diagnostics (errors & missing references)
    this.diagnosticsByBlock = analyzeBlockGraph(this.graph, {
      entityNames: this.entityOptions.map((e) => e.name),
      entityIds: this.entityOptions.map((e) => `entity:${e.id}`),
      animationClips: this.callbacks.getAnimationClips?.() ?? [],
    });
    const flatDiags: BlockDiagnostic[] = [];
    for (const list of this.diagnosticsByBlock.values()) flatDiags.push(...list);
    const errorDiagCount = flatDiags.filter((d) => d.severity === 'error').length;
    const warnDiagCount = flatDiags.filter((d) => d.severity === 'warning').length;

    const helpInfo = getBlockHelpInfo(this.selectedHelpOpcode);
    const varSnap = collectVariableInspectorSnapshot({
      runtime: this.callbacks.getRuntime?.() ?? null,
      entityId: this.activeEntityId,
      graphVariables: this.graph.variables,
    });

    this.container.innerHTML = `
      <div class="vx-bws-shell">
        <!-- TOP ACTION BAR -->
        <div class="vx-bws-topbar">
          <div class="vx-bws-topbar-left">
            <span class="vx-bws-badge">SCRATCH LOGIC</span>
            ${
              this.entityOptions.length > 0
                ? `<div class="vx-bws-entity-tabs" role="tablist" aria-label="Target Scene Entity">
                    ${this.entityOptions
                      .map(
                        (ent) => `
                      <button type="button" class="vx-bws-entity-tab ${
                        ent.id === this.activeEntityId ? 'active' : ''
                      }" data-select-entity="${this.escapeHtml(ent.id)}">
                        <span class="vx-bws-entity-name">${this.escapeHtml(ent.name)}</span>
                        <span class="vx-bws-entity-count">${ent.blockCount} blk</span>
                      </button>
                    `
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>

          <div class="vx-bws-topbar-right">
            <button type="button" class="vx-bws-btn" id="vx-bws-btn-undo" title="Undo Scratch Edit (Ctrl+Z)" aria-label="Undo Scratch Edit" ${
              this.history.canUndo() ? '' : 'disabled'
            }>Undo</button>
            <button type="button" class="vx-bws-btn" id="vx-bws-btn-redo" title="Redo Scratch Edit (Ctrl+Y)" aria-label="Redo Scratch Edit" ${
              this.history.canRedo() ? '' : 'disabled'
            }>Redo</button>
            <button type="button" class="vx-bws-btn vx-bws-btn-ext" id="vx-bws-btn-extensions-top" title="Add or manage Scratch Extensions (Physics, Vehicles, Audio, AI, UI...)">+ Extensions (${enabledExtIds.length})</button>
            <button type="button" class="vx-bws-btn" id="vx-bws-btn-make-block" title="Create a reusable Custom Block (Define + Call)">+ Make a Block</button>
            <button type="button" class="vx-bws-btn vx-bws-pro-only" id="vx-bws-btn-json" title="Serialize or Import Compact Workspace JSON">
              JSON
            </button>
            <button type="button" class="vx-btn vx-btn-spin vx-btn-spin-amber" id="vx-bws-btn-test-compile" title="Compile all HAT stacks and execute">
              COMPILE &amp; RUN
            </button>
            <button type="button" class="vx-bws-btn vx-bws-btn-emerald" id="vx-bws-btn-play-3d" title="Run compiled scripts inside the live 3D world">
              Play in 3D
            </button>
          </div>
        </div>

        <!-- FULL-BLEED CANVAS WITH HOVER-TO-EXPAND LEFT PALETTE & RIGHT INSPECTOR -->
        <div class="vx-bws-body vx-bws-body-hoverable">
          <!-- LEFT HOVER-TO-EXPAND PALETTE & EXTENSIONS RAIL -->
          <aside class="vx-bws-palette ${this.palettePinned ? 'pinned' : ''}" id="vx-bws-palette-zone" aria-label="Scratch Block Palette">
            <div class="vx-bws-trash-overlay" id="vx-bws-trash-banner">
              <div class="vx-bws-trash-box">
                <div class="vx-bws-trash-title">RELEASE TO DELETE</div>
                <div class="vx-bws-trash-sub">Removes dragged block &amp; attached sub-stack</div>
              </div>
            </div>

            <div class="vx-bws-cat-rail">
              <button type="button" class="vx-bws-cat-btn ${
                this.selectedCategory === 'all' ? 'active' : ''
              }" data-cat-id="all" title="All Enabled Blocks (${totalEnabledBlockCount})">
                <span class="vx-bws-cat-dot" style="background:#f59e0b"></span>
                <span class="vx-bws-cat-short">ALL</span>
                <span class="vx-bws-cat-label">All Core</span>
                <span class="vx-bws-cat-count">${totalEnabledBlockCount}</span>
              </button>
              ${visibleCategories
                .map(
                  (cat) => `
                <button type="button" class="vx-bws-cat-btn ${
                  this.selectedCategory === cat.id ? 'active' : ''
                }" data-cat-id="${cat.id}" title="${this.escapeHtml(cat.label)} (${categoryCounts.get(cat.id) || 0} blocks)">
                  <span class="vx-bws-cat-dot" style="background:${cat.color}"></span>
                  <span class="vx-bws-cat-short">${this.escapeHtml(cat.shortLabel)}</span>
                  <span class="vx-bws-cat-label">${this.escapeHtml(cat.label)}</span>
                  <span class="vx-bws-cat-count">${categoryCounts.get(cat.id) || 0}</span>
                </button>
              `
                )
                .join('')}
              <button type="button" class="vx-bws-add-ext-rail-btn" id="vx-bws-btn-extensions" aria-label="Add Scratch Extensions" title="Add Scratch Extensions (Physics, Vehicles, Voxel, Camera, Audio, AI, UI...)">
                <span class="vx-bws-add-ext-plus">+</span>
                <span class="vx-bws-add-ext-label">Add Extension</span>
              </button>
            </div>

            <div class="vx-bws-flyout">
              <div class="vx-bws-flyout-header">
                <span>BLOCKS (${allDefs.length})</span>
                <div style="display:flex;align-items:center;gap:6px;">
                  <span class="vx-bws-flyout-hint" id="vx-bws-flyout-count">${enabledExtIds.length} ext</span>
                  <button type="button" class="voxl-pin-btn ${
                    this.palettePinned ? 'active' : ''
                  }" id="vx-bws-pin-left" title="Pin Block Palette Open">${
                    this.palettePinned ? 'PINNED' : 'PIN'
                  }</button>
                </div>
              </div>
              <div class="vx-bws-search-wrap">
                <input
                  type="search"
                  id="vx-bws-search"
                  class="vx-bws-search-input"
                  placeholder="Search blocks or extensions..."
                  value="${this.escapeHtml(this.searchQuery)}"
                  autocomplete="off"
                />
              </div>
              <div class="vx-bws-flyout-list" id="vx-bws-flyout-list">
                ${this.renderFlyoutListContentHtml(allDefs)}
              </div>
            </div>
          </aside>

          <!-- CENTER: FULL-BLEED PAN & ZOOM INTERACTIVE SVG BLOCK CANVAS -->
          <section class="vx-bws-canvas-viewport" id="vx-bws-viewport">
            <div class="vx-bws-canvas-hud-top">
              <span class="vx-bws-exec-notice" id="vx-blk-exec-notice">${this.escapeHtml(
                this.lastExecutionNotice
              )}</span>
            </div>

            <div class="vx-bws-transform-stage" id="vx-bws-stage" style="transform: translate3d(${
              this.graph.panX
            }px, ${this.graph.panY}px, 0) scale(${this.graph.zoom});">
              <!-- Ghost Magnetic Snap Preview SVG Layer -->
              <svg class="vx-bws-ghost-svg" id="vx-bws-ghost-svg" width="8000" height="6000" viewBox="-2000 -2000 8000 6000"></svg>
              <!-- Rendered Workspace Blocks Layer -->
              <div class="vx-bws-blocks-layer" id="vx-bws-blocks-layer"></div>
            </div>

            <div class="vx-bws-canvas-hud-bottom">
              <div class="vx-bws-legend vx-bws-pro-only">
                <span class="vx-bws-legend-item"><b>HAT</b> Event</span>
                <span class="vx-bws-legend-item"><b>STACK</b> Action</span>
                <span class="vx-bws-legend-item"><b>C-BLOCK</b> Wrap</span>
                <span class="vx-bws-legend-item"><b>( )</b> Value</span>
                <span class="vx-bws-legend-item"><b>&lt; &gt;</b> Bool</span>
              </div>
              <div class="vx-bws-zoom-bar">
                <button type="button" class="vx-bws-zoom-btn" id="vx-bws-zoom-out" title="Zoom Out">-</button>
                <span class="vx-bws-zoom-readout" id="vx-bws-zoom-label">${zoomPct}%</span>
                <button type="button" class="vx-bws-zoom-btn" id="vx-bws-zoom-in" title="Zoom In">+</button>
                <button type="button" class="vx-bws-zoom-btn" id="vx-bws-zoom-reset" title="Reset Pan &amp; Zoom">Reset</button>
              </div>
            </div>
          </section>

          <!-- RIGHT HOVER-TO-EXPAND INSPECTOR: GUIDE / DEBUG & VARS / JIT -->
          <aside class="vx-bws-inspector ${this.inspectorPinned ? 'pinned' : ''}" aria-label="Scratch Inspector">
            <div class="vx-bws-insp-rail">
              <button type="button" class="vx-bws-insp-rail-btn ${
                this.inspectorTab === 'help' ? 'active' : ''
              }" data-insp-tab="help" title="Block Guide &amp; Diagnostics">GDE</button>
              <button type="button" class="vx-bws-insp-rail-btn ${
                this.inspectorTab === 'debug' ? 'active' : ''
              }" data-insp-tab="debug" title="Step Debugger &amp; Live Variables">DBG</button>
              <button type="button" class="vx-bws-insp-rail-btn vx-bws-pro-only ${
                this.inspectorTab === 'jit' ? 'active' : ''
              }" data-insp-tab="jit" title="Compiled JS Preview (Pro)">JIT</button>
            </div>
            <div class="vx-bws-insp-expanded">
              <div class="vx-bws-insp-toprow">
                <div class="vx-bws-insp-tabs" role="tablist">
                  <button type="button" class="vx-bws-insp-tab ${
                    this.inspectorTab === 'help' ? 'active' : ''
                  }" data-insp-tab="help">
                    Guide${errorDiagCount > 0 ? ` (${errorDiagCount}!)` : ''}
                  </button>
                  <button type="button" class="vx-bws-insp-tab ${
                    this.inspectorTab === 'debug' ? 'active' : ''
                  }" data-insp-tab="debug">
                    Debug &amp; Vars
                  </button>
                  <button type="button" class="vx-bws-insp-tab vx-bws-pro-only ${
                    this.inspectorTab === 'jit' ? 'active' : ''
                  }" data-insp-tab="jit">
                    JIT (${totalBlockCount})
                  </button>
                </div>
                <button type="button" class="voxl-pin-btn ${
                  this.inspectorPinned ? 'active' : ''
                }" id="vx-bws-pin-right" title="Pin Inspector Open">${
                  this.inspectorPinned ? 'PINNED' : 'PIN'
                }</button>
              </div>

            ${
              this.inspectorTab === 'help'
                ? `
              <div class="vx-bws-insp-section">
                <div class="vx-bws-insp-header">
                  <span>BLOCK GUIDE &amp; EXAMPLE</span>
                  <span>Hover any block</span>
                </div>
                <div class="vx-bws-help-card" id="vx-bws-help-card">
                  ${
                    helpInfo
                      ? `
                    <div class="vx-bws-help-title">${this.escapeHtml(helpInfo.title)}</div>
                    <div class="vx-bws-help-desc">${this.escapeHtml(helpInfo.description)}</div>
                    <div class="vx-bws-help-ex"><b>Example:</b> ${this.escapeHtml(helpInfo.example)}</div>
                  `
                      : `<div class="vx-bws-empty-note">Hover or click any block to read its description and example.</div>`
                  }
                </div>
              </div>

              <div class="vx-bws-insp-section">
                <div class="vx-bws-insp-header">
                  <span>SCRIPT DIAGNOSTICS</span>
                  <span>${errorDiagCount} err · ${warnDiagCount} warn</span>
                </div>
                <div class="vx-bws-diag-list">
                  ${
                    flatDiags.length === 0
                      ? `<div class="vx-bws-diag-ok">All blocks &amp; scene references look healthy (${hatCount} active stacks).</div>`
                      : flatDiags
                          .map(
                            (d) => `
                        <button type="button" class="vx-bws-diag-item ${d.severity}" data-focus-block="${this.escapeHtml(
                          d.blockId
                        )}">
                          <div class="vx-bws-diag-msg">${this.escapeHtml(d.message)}</div>
                          <div class="vx-bws-diag-hint">${this.escapeHtml(d.fixHint)}</div>
                        </button>
                      `
                          )
                          .join('')
                  }
                </div>
              </div>

              <div class="vx-bws-insp-section">
                <div class="vx-bws-insp-header">
                  <span>QUICK TRIGGER STACK</span>
                  <span>Click to fire</span>
                </div>
                <div class="vx-bws-hat-trigger-list">
                  ${
                    this.compiledProgram.allHandlers.length === 0
                      ? `<div class="vx-bws-empty-note">Add a golden HAT block to compile executable handlers.</div>`
                      : this.compiledProgram.allHandlers
                          .map((h) => {
                            const displayParam =
                              h.param &&
                              (h.opcode === 'event_when_rig_collides' ||
                                h.opcode === 'event_when_object_touched' ||
                                h.opcode === 'event_when_collision_ends')
                                ? formatCollisionTargetLabel(h.param, this.entityOptions)
                                : h.param;
                            return `
                          <button type="button" class="vx-bws-hat-fire-btn" data-fire-hat="${
                            h.hatBlockId
                          }">
                            <span class="vx-bws-hat-fire-label">${this.escapeHtml(
                              h.opcode.replace('event_', '')
                            )} ${displayParam ? `[${this.escapeHtml(displayParam)}]` : ''}</span>
                            <span class="vx-bws-hat-fire-run">Run &gt;</span>
                          </button>
                        `;
                          })
                          .join('')
                  }
                </div>
              </div>
            `
                : this.inspectorTab === 'debug'
                  ? `
              <div class="vx-bws-insp-section">
                <div class="vx-bws-insp-header">
                  <span>STEP-THROUGH DEBUGGER</span>
                  <span>${
                    this.stepDebugger.steps.length > 0
                      ? `Step ${Math.min(this.stepDebugger.cursor, this.stepDebugger.steps.length)}/${this.stepDebugger.steps.length}`
                      : 'Idle'
                  }</span>
                </div>
                <div class="vx-bws-dbg-controls">
                  <select class="vx-bws-dbg-select" id="vx-bws-dbg-hat-select" aria-label="Select Hat Stack to Step Debug">
                    <option value="">-- Choose a HAT Stack --</option>
                    ${this.compiledProgram.allHandlers
                      .map(
                        (h) =>
                          `<option value="${this.escapeHtml(h.hatBlockId)}" ${
                            this.stepDebugger.hatBlockId === h.hatBlockId ? 'selected' : ''
                          }>${this.escapeHtml(h.opcode.replace('event_', ''))}${
                            h.param ? ` (${this.escapeHtml(h.param)})` : ''
                          }</option>`
                      )
                      .join('')}
                  </select>
                  <div class="vx-bws-dbg-btn-row">
                    <button type="button" class="vx-bws-btn vx-bws-btn-amber" id="vx-bws-dbg-step" ${
                      this.stepDebugger.steps.length === 0 ? 'disabled' : ''
                    }>Step Next</button>
                    <button type="button" class="vx-bws-btn" id="vx-bws-dbg-reset" ${
                      this.stepDebugger.steps.length === 0 ? 'disabled' : ''
                    }>Reset</button>
                  </div>
                </div>
                <div class="vx-bws-dbg-log">
                  ${
                    this.stepDebugger.log.length === 0
                      ? `<div class="vx-bws-empty-note">Pick any HAT stack above and click "Step Next" to watch blocks execute one by one.</div>`
                      : this.stepDebugger.log
                          .slice(-6)
                          .map((line) => `<div class="vx-bws-dbg-line">${this.escapeHtml(line)}</div>`)
                          .join('')
                  }
                </div>
              </div>

              <div class="vx-bws-insp-section">
                <div class="vx-bws-insp-header">
                  <span>LIVE VARIABLE INSPECTOR</span>
                  <button type="button" class="vx-bws-mini-link" id="vx-bws-refresh-vars">Refresh</button>
                </div>
                <div class="vx-bws-var-grid">
                  ${varSnap.globals
                    .map(
                      (g) => `
                    <div class="vx-bws-var-card">
                      <span class="vx-bws-var-name">global.${this.escapeHtml(g.name)}</span>
                      <span class="vx-bws-var-val">${this.escapeHtml(g.value)}</span>
                    </div>
                  `
                    )
                    .join('')}
                  ${varSnap.locals
                    .map(
                      (l) => `
                    <div class="vx-bws-var-card">
                      <span class="vx-bws-var-name">local.${this.escapeHtml(l.name)}</span>
                      <span class="vx-bws-var-val">${this.escapeHtml(l.value)}</span>
                    </div>
                  `
                    )
                    .join('')}
                  ${varSnap.networkSynced
                    .map(
                      (n) => `
                    <div class="vx-bws-var-card synced">
                      <span class="vx-bws-var-name">net.${this.escapeHtml(n.name)}</span>
                      <span class="vx-bws-var-val">${this.escapeHtml(n.value)}</span>
                    </div>
                  `
                    )
                    .join('')}
                  ${varSnap.lists
                    .map(
                      (ls) => `
                    <div class="vx-bws-var-card">
                      <span class="vx-bws-var-name">list.${this.escapeHtml(ls.name)} (${ls.length})</span>
                      <span class="vx-bws-var-val">${this.escapeHtml(ls.preview || '[]')}</span>
                    </div>
                  `
                    )
                    .join('')}
                </div>
                <div class="vx-bws-var-grid" style="margin-top:6px;">
                  <div class="vx-bws-var-card">
                    <span class="vx-bws-var-name">Entity XYZ</span>
                    <span class="vx-bws-var-val">${posX}, ${posY}, ${posZ}</span>
                  </div>
                  <div class="vx-bws-var-card">
                    <span class="vx-bws-var-name">HP · Ground</span>
                    <span class="vx-bws-var-val">${hpVal} · ${grounded}</span>
                  </div>
                  <div class="vx-bws-var-card">
                    <span class="vx-bws-var-name">DDA Ray</span>
                    <span class="vx-bws-var-val">${ddaDist} vox</span>
                  </div>
                </div>
              </div>
            `
                  : `
              <div class="vx-bws-insp-section">
                <div class="vx-bws-insp-header">
                  <span>COMPILED JS PREVIEW</span>
                  <span>${hatCount} stacks</span>
                </div>
                <pre class="vx-bws-code-box" id="vx-bws-jit-code">${this.escapeHtml(
                  this.compiledProgram.generatedJsSource
                )}</pre>
              </div>
            `
            }
            </div>
          </aside>
        </div>

        ${this.showSerializerModal ? this.renderSerializerModalHtml() : ''}
        ${this.showMakeBlockModal ? this.renderMakeBlockModalHtml() : ''}
        ${this.showExtensionsModal ? this.renderExtensionsModalHtml() : ''}
      </div>
    `;

    this.bodyZoneEl = this.container.querySelector<HTMLElement>('.vx-bws-body');
    this.viewportEl = this.container.querySelector<HTMLElement>('#vx-bws-viewport');
    this.transformStageEl = this.container.querySelector<HTMLElement>('#vx-bws-stage');
    this.paletteZoneEl = this.container.querySelector<HTMLElement>('#vx-bws-palette-zone');
    this.inspectorZoneEl = this.container.querySelector<HTMLElement>('.vx-bws-inspector');
    this.trashBannerEl = this.container.querySelector<HTMLElement>('#vx-bws-trash-banner');
    this.ghostLayerEl = this.container.querySelector<SVGSVGElement>('#vx-bws-ghost-svg');

    if (wasPaletteOpen && this.paletteZoneEl && !this.activeDrag) {
      this.paletteZoneEl.classList.add('vx-panel-open');
    }
    if (wasInspectorOpen && this.inspectorZoneEl && !this.activeDrag) {
      this.inspectorZoneEl.classList.add('vx-panel-open');
    }

    const blocksLayerEl = this.container.querySelector<HTMLElement>('#vx-bws-blocks-layer');
    if (blocksLayerEl) {
      this.renderAllWorkspaceBlocks(blocksLayerEl);
    }

    this.bindEvents();
  }

  /**
   * Renders a flyout block item with an authentic SVG puzzle-piece shape preview.
   */
  private renderFlyoutItemHtml(def: BlockDefinition): string {
    const labelPreview = def.tokens
      .map((t) => {
        if (t.kind === 'label') return t.text || '';
        if (t.socketType === 'boolean') return '< >';
        if (t.socketType === 'dropdown') {
          if (t.socketName && isEntityDropdownSocket(def.opcode, t.socketName)) {
            const defaultTarget = this.getDefaultCollisionTarget();
            return `[${formatCollisionTargetLabel(defaultTarget, this.entityOptions)}]`;
          }
          const opt = t.options?.find((o) => o.value === String(t.defaultValue));
          return `[${opt ? opt.label : t.defaultValue}]`;
        }
        return `(${t.defaultValue ?? 0})`;
      })
      .join(' ');

    const shapeBadge =
      def.shape === 'HAT'
        ? 'HAT'
        : def.shape === 'C_BLOCK'
          ? 'C-WRAP'
          : def.shape === 'BOOLEAN'
            ? '<BOOL>'
            : isReporterShape(def.shape)
              ? '(REP)'
              : 'STACK';

    const w = 218;
    const h =
      def.shape === 'HAT'
        ? 36
        : def.shape === 'C_BLOCK'
          ? 52
          : isReporterShape(def.shape) || isBooleanShape(def.shape)
            ? 26
            : 30;
    const pathD =
      def.shape === 'HAT'
        ? buildHatSvgPath(w, h)
        : def.shape === 'C_BLOCK'
          ? buildCBlockSvgPath(w, 26, 12, false, 0)
          : def.shape === 'BOOLEAN'
            ? buildBooleanHexSvgPath(w, h)
            : isReporterShape(def.shape)
              ? buildReporterPillSvgPath(w, h)
              : buildStackSvgPath(w, h);

    const overlayClass =
      def.shape === 'C_BLOCK'
        ? 'vx-bws-flyout-overlay vx-bws-flyout-overlay--cblock'
        : def.shape === 'HAT'
          ? 'vx-bws-flyout-overlay vx-bws-flyout-overlay--hat'
          : 'vx-bws-flyout-overlay';

    return `
      <div class="vx-bws-flyout-item" data-flyout-opcode="${this.escapeHtml(def.opcode)}" title="${this.escapeHtml(
        def.tooltip
      )}">
        <svg class="vx-bws-flyout-svg" width="${w}" height="${h + 6}" viewBox="-1 -1 ${w + 2} ${
          h + 8
        }">
          ${buildThemedBlockPathMarkup(pathD, def.category, { className: 'vx-bws-block-path' })}
          ${
            !isReporterShape(def.shape) && !isBooleanShape(def.shape)
              ? buildCategoryAccentBarSvg(
                  def.category,
                  5,
                  def.shape === 'HAT' ? 15 : 6,
                  def.shape === 'HAT' ? h - 19 : def.shape === 'C_BLOCK' ? 14 : h - 12
                )
              : ''
          }
        </svg>
        <div class="${overlayClass}">
          <span class="vx-bws-flyout-text">${this.escapeHtml(labelPreview)}</span>
          <span class="vx-bws-flyout-shape">${shapeBadge}</span>
        </div>
      </div>
    `;
  }

  /**
   * Renders all blocks in `this.graph.blocks` onto `blocksLayerEl` using `this.layout.metrics`.
   */
  private renderAllWorkspaceBlocks(blocksLayerEl: HTMLElement): void {
    // Render root trees in order so child reporters/substacks layer above their parent blocks
    const renderSubtree = (blockId: string, zDepth: number) => {
      const blk = this.graph.blocks[blockId];
      const m = this.layout.metrics[blockId];
      if (!blk || !m) return;

      const def = getBlockDefinition(blk.opcode);
      const isCollapsedHat = def.shape === 'HAT' && this.collapsedHatIds.has(blk.id);

      const blockEl = this.createBlockDomElement(blk, m, zDepth);
      blocksLayerEl.appendChild(blockEl);
      this.blockDomMap.set(blk.id, blockEl);

      // Render nested socket reporter/boolean blocks on top of their parent block
      for (const sock of Object.values(m.sockets)) {
        if (sock.occupiedBlockId && this.graph.blocks[sock.occupiedBlockId]) {
          renderSubtree(sock.occupiedBlockId, zDepth + 2);
        }
      }

      if (isCollapsedHat) {
        // Show a compact collapsed summary chip instead of the attached stack
        const hiddenCount = Math.max(0, collectSubtreeBlockIds(this.graph, blk.id).size - 1);
        if (hiddenCount > 0) {
          const badge = document.createElement('button');
          badge.type = 'button';
          badge.className = 'vx-bws-collapsed-chip';
          badge.dataset.toggleCollapseHat = blk.id;
          badge.style.transform = `translate3d(${m.worldX + 12}px, ${m.worldY + m.ownHeight + 4}px, 0)`;
          badge.textContent = `▸ ${hiddenCount} collapsed block${hiddenCount === 1 ? '' : 's'} — click to expand`;
          blocksLayerEl.appendChild(badge);
        }
        return;
      }

      // Render C_BLOCK inner mouths
      if (blk.substackId && this.graph.blocks[blk.substackId]) {
        renderSubtree(blk.substackId, zDepth + 1);
      }
      if (blk.substack2Id && this.graph.blocks[blk.substack2Id]) {
        renderSubtree(blk.substack2Id, zDepth + 1);
      }

      // Render linear `nextId` block below
      if (blk.nextId && this.graph.blocks[blk.nextId]) {
        renderSubtree(blk.nextId, zDepth);
      }
    };

    for (const rootId of this.layout.rootOrder) {
      renderSubtree(rootId, 10);
    }
  }

  /**
   * Builds a single workspace block DOM element with its dynamic SVG `<path>` puzzle geometry
   * and interactive inline sockets (which expand when a child reporter/boolean is dropped inside).
   */
  private createBlockDomElement(
    blk: WorkspaceBlock,
    m: BlockLayoutMetrics,
    zDepth: number
  ): HTMLElement {
    const def = getBlockDefinition(blk.opcode);
    const diags = this.diagnosticsByBlock.get(blk.id) ?? [];
    const hasErr = diags.some((d) => d.severity === 'error');
    const hasWarn = !hasErr && diags.length > 0;
    const isStepActive = this.stepDebugger.activeBlockId === blk.id;
    const isCollapsedHat = def.shape === 'HAT' && this.collapsedHatIds.has(blk.id);

    const el = document.createElement('div');
    el.className = [
      `vx-bws-block vx-bws-block-node vx-bws-shape-${def.shape.toLowerCase()}`,
      hasErr ? 'vx-bws-has-error' : '',
      hasWarn ? 'vx-bws-has-warn' : '',
      isStepActive ? 'vx-bws-step-active' : '',
    ]
      .filter(Boolean)
      .join(' ');
    el.dataset.blockId = blk.id;
    el.style.transform = `translate3d(${m.worldX}px, ${m.worldY}px, 0)`;
    el.style.width = `${m.width}px`;
    el.style.height = `${m.ownHeight}px`;
    el.style.zIndex = String(isStepActive ? zDepth + 20 : zDepth);

    const pathD = buildBlockSvgPathForMetrics(def, m);

    // Build SVG socket cutouts for empty boolean hexagons, category accent bar, or C-block "Else" label
    let extraSvgMarkup = '';
    if (!isReporterShape(def.shape) && !isBooleanShape(def.shape)) {
      const barY = def.shape === 'HAT' ? 15 : 6;
      const barH =
        def.shape === 'HAT'
          ? m.topBarHeight - 19
          : def.shape === 'C_BLOCK'
            ? m.topBarHeight - 12
            : m.ownHeight - 12;
      extraSvgMarkup += buildCategoryAccentBarSvg(def.category, 5, barY, barH);
    }

    for (const sock of Object.values(m.sockets)) {
      if (!sock.occupiedBlockId && sock.socketType === 'boolean') {
        const hexD = buildBooleanHexSvgPath(sock.width, sock.height);
        extraSvgMarkup += `<g transform="translate(${sock.localX}, ${sock.localY})">
          ${buildRecessedSocketMarkup(hexD)}
        </g>`;
      }
    }

    if (def.shape === 'C_BLOCK' && def.hasSecondSubstack) {
      const elseY = m.topBarHeight + m.mouth1Height + 15;
      extraSvgMarkup += `<text x="14" y="${elseY}" fill="${BLOCK_SURFACE.textPrimary}" font-size="11.5" font-weight="700" font-family="system-ui, sans-serif">Else</text>`;
    }

    // Build token controls (labels and inline editable inputs for unoccupied sockets)
    let tokensHtml = '';
    for (let i = 0; i < def.tokens.length; i++) {
      const tokDef = def.tokens[i];
      const tokLayout = m.tokens[i];
      if (!tokLayout) continue;

      if (tokLayout.kind === 'label') {
        tokensHtml += `
          <span class="vx-bws-tok-label" style="left:${tokLayout.localX}px; top:${
            tokLayout.localY
          }px; height:${tokLayout.height}px;">
            ${this.escapeHtml(tokLayout.text || '')}
          </span>
        `;
      } else if (tokLayout.kind === 'socket' && tokLayout.socketBox && tokDef.socketName) {
        const sock = tokLayout.socketBox;
        // When a child REPORTER or BOOLEAN block is snapped into this socket,
        // the child block renders at `(sock.worldX, sock.worldY)`, so we hide the fallback inline input!
        if (sock.occupiedBlockId) {
          continue;
        }

        const inpState = blk.inputs[tokDef.socketName] || {
          literal: tokDef.defaultValue ?? 0,
          blockId: null,
        };

        if (sock.socketType === 'boolean') {
          const isTrue = Number(inpState.literal) !== 0;
          tokensHtml += `
            <button type="button" class="vx-bws-sock-bool" data-bool-toggle="${
              blk.id
            }" data-socket-name="${tokDef.socketName}" style="left:${
              sock.localX
            }px; top:${sock.localY}px; width:${sock.width}px; height:${
              sock.height
            }px;" title="Click to toggle default boolean or drop a pointed < > Boolean block here">
              ${isTrue ? 'TRUE' : 'FALSE'}
            </button>
          `;
        } else if (sock.socketType === 'dropdown') {
          const currentVal = String(inpState.literal);
          const dropdownOptions =
            isEntityDropdownSocket(blk.opcode, tokDef.socketName)
              ? buildCollisionTargetOptions(this.entityOptions, this.activeEntityId, currentVal)
              : tokDef.options || [];
          tokensHtml += `
            <select class="vx-bws-sock-select" data-sock-input="${blk.id}" data-socket-name="${
              tokDef.socketName
            }" style="left:${sock.localX}px; top:${sock.localY}px; width:${
              sock.width
            }px; height:${sock.height}px;">
              ${dropdownOptions
                .map(
                  (opt) => `
                <option value="${this.escapeHtml(opt.value)}" ${
                  currentVal === opt.value ? 'selected' : ''
                }>${this.escapeHtml(opt.label)}</option>
              `
                )
                .join('')}
            </select>
          `;
        } else if (sock.socketType === 'string') {
          tokensHtml += `
            <input type="text" class="vx-bws-sock-text" data-sock-input="${
              blk.id
            }" data-socket-name="${tokDef.socketName}" value="${this.escapeHtml(
              String(inpState.literal ?? '')
            )}" style="left:${sock.localX}px; top:${sock.localY}px; width:${
              sock.width
            }px; height:${sock.height}px;" />
          `;
        } else {
          tokensHtml += `
            <input type="number" class="vx-bws-sock-num" data-sock-input="${
              blk.id
            }" data-socket-name="${tokDef.socketName}" value="${Number(
              inpState.literal ?? 0
            )}" step="${tokDef.step ?? 1}" style="left:${sock.localX}px; top:${
              sock.localY
            }px; width:${sock.width}px; height:${sock.height}px;" />
          `;
        }
      }
    }

    const hatCollapseBtn =
      def.shape === 'HAT' && blk.nextId
        ? `<button type="button" class="vx-bws-hat-collapse-btn" data-toggle-collapse-hat="${this.escapeHtml(
            blk.id
          )}" title="${isCollapsedHat ? 'Expand script group' : 'Collapse script group'}">${
            isCollapsedHat ? '▸' : '▾'
          }</button>`
        : '';

    const diagBadge =
      diags.length > 0
        ? `<span class="vx-bws-diag-badge ${hasErr ? 'error' : 'warning'}" title="${this.escapeHtml(
            diags.map((d) => d.message).join(' | ')
          )}">${hasErr ? '!' : '?'}</span>`
        : '';

    el.innerHTML = `
      <svg class="vx-bws-block-svg" width="${m.width + 4}" height="${
        m.ownHeight + 8
      }" viewBox="-1 -1 ${m.width + 4} ${m.ownHeight + 8}">
        ${buildThemedBlockPathMarkup(pathD, def.category, { className: 'vx-bws-block-path' })}
        ${extraSvgMarkup}
      </svg>
      <div class="vx-bws-block-tokens">
        ${tokensHtml}
      </div>
      ${hatCollapseBtn}
      ${diagBadge}
    `;

    return el;
  }

  /**
   * Renders the JSON Export / Import modal for `WorkspaceSerializer` with guided error recovery.
   */
  private renderSerializerModalHtml(): string {
    const jsonText = serializeWorkspace(this.graph, true);
    return `
      <div class="vx-bws-modal-backdrop" id="vx-bws-modal-backdrop">
        <div class="vx-bws-modal">
          <div class="vx-bws-modal-header">
            <span>WORKSPACE SERIALIZER (COMPACT JSON SCHEMA v1)</span>
            <button type="button" class="vx-bws-btn" id="vx-bws-modal-close">Close</button>
          </div>
          <div class="vx-bws-modal-body">
            <p class="vx-bws-modal-desc">
              Copy this compact JSON payload to save your Scratch block graph or paste a serialized JSON payload below and click <b>Load JSON into Workspace</b>.
            </p>
            ${
              this.serializerFeedback
                ? `<div class="vx-bws-import-error">${this.escapeHtml(this.serializerFeedback)}</div>`
                : ''
            }
            <textarea class="vx-bws-modal-textarea" id="vx-bws-json-textarea" spellcheck="false">${this.escapeHtml(
              jsonText
            )}</textarea>
          </div>
          <div class="vx-bws-modal-footer">
            <button type="button" class="vx-bws-btn" id="vx-bws-btn-reset-default">Reset Default Starter Stacks</button>
            <button type="button" class="vx-bws-btn vx-bws-btn-amber" id="vx-bws-btn-load-json">Load JSON into Workspace</button>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Renders the "+ Make a Block" modal for creating reusable custom function blocks cleanly.
   */
  private renderMakeBlockModalHtml(): string {
    return `
      <div class="vx-bws-modal-backdrop" id="vx-bws-makeblock-backdrop">
        <div class="vx-bws-modal" style="max-width:440px;">
          <div class="vx-bws-modal-header">
            <span>MAKE A REUSABLE CUSTOM BLOCK</span>
            <button type="button" class="vx-bws-btn" id="vx-bws-makeblock-close">Cancel</button>
          </div>
          <div class="vx-bws-modal-body">
            <p class="vx-bws-modal-desc">
              Creates a reusable <b>Define Function</b> hat plus a matching <b>Call Function</b> block on your canvas so you can reuse the same logic from any event.
            </p>
            <label style="display:flex;flex-direction:column;gap:6px;font-size:12px;color:#cbd5e1;">
              <span>Custom Block Name</span>
              <input type="text" id="vx-bws-custom-fn-name" class="vx-bws-search-input" value="super_jump" placeholder="e.g. respawn_player, combo_attack" />
            </label>
          </div>
          <div class="vx-bws-modal-footer">
            <button type="button" class="vx-bws-btn vx-bws-btn-amber" id="vx-bws-makeblock-create">Create Custom Block</button>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Renders the Scratch 3.0-style Extension Gallery Modal so creators add only the block packs they need.
   */
  private renderExtensionsModalHtml(): string {
    const enabledSet = new Set(getEffectiveEnabledExtensions(this.graph));
    const usedSet = new Set(detectUsedExtensionsInGraph(this.graph));

    return `
      <div class="vx-bws-modal-backdrop" id="vx-bws-ext-backdrop">
        <div class="vx-bws-modal vx-bws-ext-modal">
          <div class="vx-bws-modal-header">
            <span>SCRATCH EXTENSIONS — ADD ONLY THE BLOCKS YOU NEED</span>
            <button type="button" class="vx-bws-btn" id="vx-bws-ext-close">Done</button>
          </div>
          <div class="vx-bws-modal-body">
            <p class="vx-bws-modal-desc">
              Your toolbox starts with the <b>7 Core Scratch categories</b> (Events, Motion, Control, Sensing, Operators, Variables, Appearance). Add any specialized Voxl extension below to unlock its blocks in this script.
            </p>
            ${
              this.extensionFeedback
                ? `<div class="vx-bws-import-error" style="margin-bottom:10px;">${this.escapeHtml(
                    this.extensionFeedback
                  )}</div>`
                : ''
            }
            <div class="vx-bws-ext-grid">
              ${SCRATCH_EXTENSIONS.map((ext) => {
                const isAdded = enabledSet.has(ext.id);
                const isUsedOnCanvas = usedSet.has(ext.id);
                const blkCount = getExtensionBlockCount(ext.id);
                return `
                  <div class="vx-bws-ext-card ${isAdded ? 'added' : ''}" style="--ext-accent:${ext.color}">
                    <div class="vx-bws-ext-card-top">
                      <span class="vx-bws-ext-code" style="background:${ext.color}">${this.escapeHtml(
                        ext.shortLabel
                      )}</span>
                      <div class="vx-bws-ext-title-col">
                        <strong>${this.escapeHtml(ext.name)}</strong>
                        <span>${blkCount} blocks${
                          ext.recommendedFor ? ` · ${this.escapeHtml(ext.recommendedFor)}` : ''
                        }</span>
                      </div>
                    </div>
                    <p class="vx-bws-ext-desc">${this.escapeHtml(ext.description)}</p>
                    <div class="vx-bws-ext-card-foot">
                      ${
                        isAdded
                          ? `<span class="vx-bws-ext-status">${
                              isUsedOnCanvas ? 'In Use on Canvas' : 'Added to Toolbox'
                            }</span>
                             ${
                               isUsedOnCanvas
                                 ? `<button type="button" class="vx-bws-btn" data-open-ext-cat="${this.escapeHtml(
                                     ext.categories[0]
                                   )}">Open</button>`
                                 : `<button type="button" class="vx-bws-btn" data-remove-ext="${this.escapeHtml(
                                     ext.id
                                   )}">Remove</button>`
                             }`
                          : `<button type="button" class="vx-bws-btn vx-bws-btn-amber" data-add-ext="${this.escapeHtml(
                              ext.id
                            )}">+ Add Extension</button>`
                      }
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ============================================================================
  // POINTER EVENT DRAGGING, MAGNETIC GHOST PREVIEW & PAN/ZOOM
  // ============================================================================

  private bindEvents(): void {
    // 1. Category Filter Buttons
    this.container.querySelectorAll<HTMLElement>('[data-cat-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const catId = btn.dataset.catId as ScratchCategoryId | 'all';
        if (catId) {
          this.selectedCategory = catId;
          this.render();
        }
      });
    });

    // 2. Entity Selector Tabs
    this.container.querySelectorAll<HTMLElement>('[data-select-entity]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entityId = btn.dataset.selectEntity;
        if (entityId && this.callbacks.onSelectEntityId) {
          this.callbacks.onSelectEntityId(entityId);
        }
      });
    });

    // 3. Top Action Buttons
    this.container.querySelector<HTMLElement>('#vx-bws-btn-undo')?.addEventListener('click', () => {
      this.performUndo();
    });
    this.container.querySelector<HTMLElement>('#vx-bws-btn-redo')?.addEventListener('click', () => {
      this.performRedo();
    });
    this.container
      .querySelector<HTMLElement>('#vx-bws-btn-make-block')
      ?.addEventListener('click', () => {
        this.showMakeBlockModal = true;
        this.render();
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-btn-test-compile')
      ?.addEventListener('click', () => {
        this.compiledProgram = compileWorkspaceToJIT(this.graph);
        this.callbacks.onTestRunProgram(this.compiledProgram);
        this.render();
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-btn-play-3d')
      ?.addEventListener('click', () => {
        this.compiledProgram = compileWorkspaceToJIT(this.graph);
        this.callbacks.onRequestPlayIn3DWorld(this.compiledProgram);
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-btn-json')
      ?.addEventListener('click', () => {
        this.serializerFeedback = '';
        this.showSerializerModal = true;
        this.render();
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-btn-extensions')
      ?.addEventListener('click', () => {
        this.openExtensionsGallery();
      });
    this.container
      .querySelector<HTMLElement>('#vx-bws-btn-extensions-top')
      ?.addEventListener('click', () => {
        this.openExtensionsGallery();
      });
    this.container
      .querySelector<HTMLElement>('#vx-bws-pin-left')
      ?.addEventListener('click', () => {
        this.palettePinned = !this.palettePinned;
        this.render();
      });
    this.container
      .querySelector<HTMLElement>('#vx-bws-pin-right')
      ?.addEventListener('click', () => {
        this.inspectorPinned = !this.inspectorPinned;
        this.render();
      });

    // Extension Gallery modal actions
    this.container
      .querySelector<HTMLElement>('#vx-bws-ext-close')
      ?.addEventListener('click', () => {
        this.showExtensionsModal = false;
        this.extensionFeedback = '';
        this.render();
      });
    this.container
      .querySelector<HTMLElement>('#vx-bws-ext-backdrop')
      ?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) {
          this.showExtensionsModal = false;
          this.extensionFeedback = '';
          this.render();
        }
      });
    this.container.querySelectorAll<HTMLElement>('[data-add-ext]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const extId = btn.dataset.addExt;
        if (!extId) return;
        this.extensionFeedback = '';
        this.enableExtension(extId);
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-remove-ext]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const extId = btn.dataset.removeExt;
        if (!extId) return;
        const res = removeExtensionFromGraph(this.graph, extId);
        if (!res.removed && res.reason) {
          this.extensionFeedback = res.reason;
        } else {
          this.extensionFeedback = '';
          this.lastExecutionNotice = `Removed extension from toolbox.`;
        }
        this.recompileAndRender(true);
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-open-ext-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const catId = btn.dataset.openExtCat as ScratchCategoryId;
        if (catId) this.selectedCategory = catId;
        this.showExtensionsModal = false;
        this.palettePinned = true;
        this.render();
      });
    });

    // 3b. Right Inspector Tabs, Diagnostics focus, Collapsible Hat toggles, Step Debugger
    this.container.querySelectorAll<HTMLElement>('[data-insp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.inspTab as 'help' | 'debug' | 'jit';
        if (tab) {
          this.inspectorTab = tab;
          this.render();
        }
      });
    });

    this.container.querySelectorAll<HTMLElement>('[data-toggle-collapse-hat]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const hatId = btn.dataset.toggleCollapseHat;
        if (!hatId) return;
        if (this.collapsedHatIds.has(hatId)) this.collapsedHatIds.delete(hatId);
        else this.collapsedHatIds.add(hatId);
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLElement>('[data-focus-block]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const blkId = btn.dataset.focusBlock;
        if (!blkId) return;
        const blk = this.graph.blocks[blkId];
        if (blk) {
          this.selectedHelpOpcode = blk.opcode;
          this.graph.panX = Math.round(120 - blk.x * (this.graph.zoom || 1));
          this.graph.panY = Math.round(90 - blk.y * (this.graph.zoom || 1));
          this.lastExecutionNotice = `Focused diagnostic on block "${blk.opcode}".`;
          this.render();
        }
      });
    });

    this.container
      .querySelector<HTMLSelectElement>('#vx-bws-dbg-hat-select')
      ?.addEventListener('change', (e) => {
        const hatId = (e.currentTarget as HTMLSelectElement).value;
        if (hatId) this.stepDebugger.loadHat(this.graph, hatId);
        else this.stepDebugger.clear();
        this.render();
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-dbg-step')
      ?.addEventListener('click', async () => {
        const res = await this.stepDebugger.stepOnce(this.graph, this.callbacks.getHost());
        this.lastExecutionNotice = res.message;
        this.render();
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-dbg-reset')
      ?.addEventListener('click', () => {
        this.stepDebugger.reset();
        this.render();
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-refresh-vars')
      ?.addEventListener('click', () => {
        this.render();
      });

    // Make-a-Block modal buttons
    this.container
      .querySelector<HTMLElement>('#vx-bws-makeblock-close')
      ?.addEventListener('click', () => {
        this.showMakeBlockModal = false;
        this.render();
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-makeblock-create')
      ?.addEventListener('click', () => {
        const inp = this.container.querySelector<HTMLInputElement>('#vx-bws-custom-fn-name');
        const raw = (inp?.value || 'custom_action').trim().replace(/\s+/g, '_');
        if (!raw) return;
        this.pushHistorySnapshot(`Create custom block ${raw}`);
        addExtensionToGraph(this.graph, 'functions');
        const defBlk = createWorkspaceBlock('func_define', 420, 40, { NAME: raw });
        const callBlk = createWorkspaceBlock('func_call', 420, 120, { NAME: raw });
        this.graph.blocks[defBlk.id] = defBlk;
        this.graph.blocks[callBlk.id] = callBlk;
        this.showMakeBlockModal = false;
        this.lastExecutionNotice = `Created reusable custom block "${raw}" (My Blocks extension enabled).`;
        this.recompileAndRender(true);
      });

    // 4. Individual HAT Stack Trigger Buttons
    this.container.querySelectorAll<HTMLElement>('[data-fire-hat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hatId = btn.dataset.fireHat;
        this.compiledProgram = compileWorkspaceToJIT(this.graph);
        this.callbacks.onTestRunProgram(this.compiledProgram, hatId);
        this.render();
      });
    });

    // 5. Serializer Modal Buttons (with Guided Failed-Import Recovery)
    this.container
      .querySelector<HTMLElement>('#vx-bws-modal-close')
      ?.addEventListener('click', () => {
        this.showSerializerModal = false;
        this.serializerFeedback = '';
        this.render();
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-btn-load-json')
      ?.addEventListener('click', () => {
        const ta = this.container.querySelector<HTMLTextAreaElement>('#vx-bws-json-textarea');
        if (!ta) return;
        const recovered = parseAndRecoverJsonImport(ta.value);
        if (!recovered.ok) {
          this.serializerFeedback = `${recovered.errorTitle}: ${recovered.errorDetail} — ${recovered.suggestion}`;
          this.render();
          return;
        }
        this.pushHistorySnapshot('Import Workspace JSON');
        this.graph = deserializeWorkspace(JSON.stringify(recovered.data));
        this.showSerializerModal = false;
        this.serializerFeedback = '';
        this.lastExecutionNotice = recovered.repaired
          ? `Loaded workspace JSON (${recovered.repairNote}).`
          : 'Loaded workspace graph from serialized JSON.';
        this.recompileAndRender(true);
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-btn-reset-default')
      ?.addEventListener('click', () => {
        this.pushHistorySnapshot('Reset Default Stacks');
        this.showSerializerModal = false;
        this.serializerFeedback = '';
        const fresh = deserializeWorkspace('');
        this.graph = fresh;
        this.lastExecutionNotice = 'Restored default starter Scratch stacks.';
        this.recompileAndRender(true);
      });

    // 6. Inline Socket Value Inputs (number, string, dropdown, boolean toggle)
    this.container.querySelectorAll<HTMLElement>('[data-sock-input]').forEach((inpEl) => {
      inpEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      inpEl.addEventListener('change', (e) => {
        const target = e.currentTarget as HTMLInputElement | HTMLSelectElement;
        const blockId = target.dataset.sockInput;
        const socketName = target.dataset.socketName;
        if (!blockId || !socketName) return;
        const blk = this.graph.blocks[blockId];
        if (!blk || !blk.inputs[socketName]) return;
        this.pushHistorySnapshot(`Edit ${blk.opcode}`);
        this.selectedHelpOpcode = blk.opcode;

        if (target instanceof HTMLInputElement && target.type === 'number') {
          const num = parseFloat(target.value);
          blk.inputs[socketName].literal = Number.isFinite(num) ? num : 0;
        } else {
          blk.inputs[socketName].literal = target.value;
        }
        this.recompileAndRender(true);
      });
    });

    this.container.querySelectorAll<HTMLElement>('[data-bool-toggle]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const blockId = btn.dataset.boolToggle;
        const socketName = btn.dataset.socketName;
        if (!blockId || !socketName) return;
        const blk = this.graph.blocks[blockId];
        if (!blk || !blk.inputs[socketName]) return;
        this.pushHistorySnapshot(`Toggle ${blk.opcode}`);
        this.selectedHelpOpcode = blk.opcode;
        blk.inputs[socketName].literal = Number(blk.inputs[socketName].literal) !== 0 ? 0 : 1;
        this.recompileAndRender(true);
      });
    });

    const bindQuickAddExtHints = (root: ParentNode) => {
      root.querySelectorAll<HTMLElement>('[data-quick-add-ext]').forEach((btn) => {
        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const extId = btn.dataset.quickAddExt;
          if (!extId) return;
          this.palettePinned = true;
          this.enableExtension(extId);
        });
      });
    };

    // 6b. Live Search Input (updates flyout list in-place so typing never loses focus)
    const searchInput = this.container.querySelector<HTMLInputElement>('#vx-bws-search');
    if (searchInput) {
      searchInput.addEventListener('pointerdown', (e) => e.stopPropagation());
      searchInput.addEventListener('input', () => {
        this.searchQuery = searchInput.value;
        const flyoutListEl = this.container.querySelector<HTMLElement>('#vx-bws-flyout-list');
        const filtered = this.getFilteredFlyoutDefinitions();
        if (flyoutListEl) {
          flyoutListEl.innerHTML = this.renderFlyoutListContentHtml(filtered);
          this.bindFlyoutItemHandlers(flyoutListEl);
          bindQuickAddExtHints(flyoutListEl);
        }
      });
    }

    // 7. Flyout Block Spawning (Drag out of flyout clones a live block right under the pointer!)
    const flyoutListEl = this.container.querySelector<HTMLElement>('#vx-bws-flyout-list');
    if (flyoutListEl) {
      this.bindFlyoutItemHandlers(flyoutListEl);
      bindQuickAddExtHints(flyoutListEl);
    }

    // 8. Workspace Block Pointer Dragging (with sub-stack detaching & socket extraction)
    this.blockDomMap.forEach((blockEl, blockId) => {
      blockEl.addEventListener('pointerdown', (e: PointerEvent) => {
        if (e.button !== 0) return;
        const targetTag = (e.target as HTMLElement)?.tagName;
        if (targetTag === 'INPUT' || targetTag === 'SELECT' || targetTag === 'BUTTON') {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        this.startBlockPointerDrag(e, blockId);
      });
    });

    // 9. Workspace Canvas Pan & Wheel Zoom
    if (this.viewportEl) {
      this.viewportEl.addEventListener('pointerdown', (e: PointerEvent) => {
        if (this.activeDrag) return;
        // Start panning on background drag, middle mouse, or spacebar + drag
        if (
          e.button === 1 ||
          this.spaceKeyDown ||
          e.target === this.viewportEl ||
          (e.target as HTMLElement)?.id === 'vx-bws-stage' ||
          (e.target as HTMLElement)?.id === 'vx-bws-ghost-svg' ||
          (e.target as HTMLElement)?.id === 'vx-bws-blocks-layer'
        ) {
          e.preventDefault();
          this.activePan = {
            pointerId: e.pointerId,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startPanX: this.graph.panX,
            startPanY: this.graph.panY,
          };
          try {
            this.viewportEl?.setPointerCapture(e.pointerId);
          } catch {
            // Synthetic test events may omit active pointer registration
          }
        }
      });

      this.viewportEl.addEventListener('pointermove', (e: PointerEvent) => {
        if (this.activeDrag && e.pointerId === this.activeDrag.pointerId) {
          this.updateBlockPointerDrag(e);
        } else if (this.activePan && e.pointerId === this.activePan.pointerId) {
          const dx = e.clientX - this.activePan.startClientX;
          const dy = e.clientY - this.activePan.startClientY;
          this.graph.panX = Math.round(this.activePan.startPanX + dx);
          this.graph.panY = Math.round(this.activePan.startPanY + dy);
          if (this.transformStageEl) {
            this.transformStageEl.style.transform = `translate3d(${this.graph.panX}px, ${this.graph.panY}px, 0) scale(${this.graph.zoom})`;
          }
        }
      });

      const finishPointer = (e: PointerEvent) => {
        if (this.activeDrag && e.pointerId === this.activeDrag.pointerId) {
          this.endBlockPointerDrag(e);
        } else if (this.activePan && e.pointerId === this.activePan.pointerId) {
          try {
            this.viewportEl?.releasePointerCapture(e.pointerId);
          } catch {
            // Ignore synthetic release
          }
          this.activePan = null;
        }
      };

      this.viewportEl.addEventListener('pointerup', finishPointer);
      this.viewportEl.addEventListener('pointercancel', finishPointer);

      // Cursor-centered wheel zooming
      this.viewportEl.addEventListener(
        'wheel',
        (e: WheelEvent) => {
          e.preventDefault();
          if (!this.viewportEl) return;
          const rect = this.viewportEl.getBoundingClientRect();
          const cursorX = e.clientX - rect.left;
          const cursorY = e.clientY - rect.top;

          const oldZoom = this.graph.zoom || 1;
          const zoomFactor = e.deltaY < 0 ? 1.09 : 0.92;
          const newZoom = Math.max(0.5, Math.min(1.65, Number((oldZoom * zoomFactor).toFixed(2))));
          if (newZoom === oldZoom) return;

          // Keep the workspace point under the cursor stationary
          const worldX = (cursorX - this.graph.panX) / oldZoom;
          const worldY = (cursorY - this.graph.panY) / oldZoom;
          this.graph.panX = Math.round(cursorX - worldX * newZoom);
          this.graph.panY = Math.round(cursorY - worldY * newZoom);
          this.graph.zoom = newZoom;

          if (this.transformStageEl) {
            this.transformStageEl.style.transform = `translate3d(${this.graph.panX}px, ${this.graph.panY}px, 0) scale(${this.graph.zoom})`;
          }
          const zoomLbl = this.container.querySelector<HTMLElement>('#vx-bws-zoom-label');
          if (zoomLbl) {
            zoomLbl.textContent = `${Math.round(newZoom * 100)}%`;
          }
        },
        { passive: false }
      );
    }

    // 10. Zoom HUD Buttons
    this.container.querySelector<HTMLElement>('#vx-bws-zoom-in')?.addEventListener('click', () => {
      this.graph.zoom = Math.min(1.65, Number(((this.graph.zoom || 1) + 0.12).toFixed(2)));
      this.render();
    });
    this.container.querySelector<HTMLElement>('#vx-bws-zoom-out')?.addEventListener('click', () => {
      this.graph.zoom = Math.max(0.5, Number(((this.graph.zoom || 1) - 0.12).toFixed(2)));
      this.render();
    });
    this.container
      .querySelector<HTMLElement>('#vx-bws-zoom-reset')
      ?.addEventListener('click', () => {
        this.graph.panX = 24;
        this.graph.panY = 22;
        this.graph.zoom = 1;
        this.render();
      });
  }

  /**
   * Starts dragging `blockId` (detaching it from its parent stack/C-mouth/socket if connected,
   * and bringing its entire attached sub-stack along as a single moving group).
   */
  private startBlockPointerDrag(
    e: PointerEvent,
    blockId: string,
    spawnedFromFlyout = false
  ): void {
    const blk = this.graph.blocks[blockId];
    const m = this.layout.metrics[blockId];
    if (!blk || !m || !this.viewportEl) return;

    this.selectedHelpOpcode = blk.opcode;
    this.updateBlockHelpCardDom();
    if (!spawnedFromFlyout) {
      this.pushHistorySnapshot(`Move ${blk.opcode}`);
    }

    // Preserve current world coordinates before detaching from parent
    blk.x = m.worldX;
    blk.y = m.worldY;

    if (blk.parentId) {
      detachBlockFromParent(this.graph, blockId);
      // Recompute layout immediately so parent sockets shrink back or parent C-mouths resize!
      this.recompileAndRender(true);
    }

    const freshMetrics = this.layout.metrics[blockId];
    if (!freshMetrics) return;

    const subtreeIds = collectSubtreeBlockIds(this.graph, blockId);
    for (const id of subtreeIds) {
      const domEl = this.blockDomMap.get(id);
      if (domEl) {
        domEl.classList.add('vx-bws-dragging');
        domEl.style.zIndex = String(100 + Number(domEl.style.zIndex || 10));
      }
    }

    this.activeDrag = {
      pointerId: e.pointerId,
      draggedRootId: blockId,
      subtreeIds,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startBlockWorldX: freshMetrics.worldX,
      startBlockWorldY: freshMetrics.worldY,
      currentWorldX: freshMetrics.worldX,
      currentWorldY: freshMetrics.worldY,
      movedDistancePx: 0,
      candidate: null,
      overTrash: false,
      spawnedFromFlyout,
      hasLeftPalette: !spawnedFromFlyout || !this.palettePinned,
    };

    // Collapse unpinned edge panels cleanly during block drag so canvas is 100% unobstructed
    if (this.bodyZoneEl) {
      this.bodyZoneEl.classList.add('vx-bws-dragging-active');
    }
    if (this.paletteZoneEl && !this.palettePinned) {
      this.paletteZoneEl.classList.remove('vx-panel-open');
    }
    if (this.inspectorZoneEl && !this.inspectorPinned) {
      this.inspectorZoneEl.classList.remove('vx-panel-open');
    }

    // Bind window-level pointer tracking so dragging out of the flyout or across iframes never drops events
    if (this.windowDragCleanup) {
      this.windowDragCleanup();
      this.windowDragCleanup = null;
    }
    const onWinMove = (ev: PointerEvent) => {
      if (this.activeDrag && ev.pointerId === this.activeDrag.pointerId) {
        this.updateBlockPointerDrag(ev);
      }
    };
    const onWinEnd = (ev: PointerEvent) => {
      if (this.activeDrag && ev.pointerId === this.activeDrag.pointerId) {
        this.endBlockPointerDrag(ev);
      }
    };
    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinEnd);
    window.addEventListener('pointercancel', onWinEnd);
    this.windowDragCleanup = () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinEnd);
      window.removeEventListener('pointercancel', onWinEnd);
    };

    try {
      this.viewportEl.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in unit/Playwright tests may not have an active hardware pointer
    }
  }

  /**
   * Updates the dragged sub-stack position, checks whether the cursor is over the left Trash strip,
   * queries `findBestSnapCandidate` within `28px`, and renders the Ghost Silhouette preview.
   */
  private updateBlockPointerDrag(e: PointerEvent): void {
    const drag = this.activeDrag;
    if (!drag) return;

    const zoom = this.graph.zoom || 1;
    const rawDx = e.clientX - drag.startClientX;
    const rawDy = e.clientY - drag.startClientY;
    drag.movedDistancePx = Math.max(drag.movedDistancePx, Math.hypot(rawDx, rawDy));

    const dxWorld = rawDx / zoom;
    const dyWorld = rawDy / zoom;

    drag.currentWorldX = Math.round(drag.startBlockWorldX + dxWorld);
    drag.currentWorldY = Math.round(drag.startBlockWorldY + dyWorld);

    const deltaX = drag.currentWorldX - drag.startBlockWorldX;
    const deltaY = drag.currentWorldY - drag.startBlockWorldY;

    // Translate every block in the dragged subtree smoothly
    for (const id of drag.subtreeIds) {
      const m = this.layout.metrics[id];
      const domEl = this.blockDomMap.get(id);
      if (m && domEl) {
        domEl.style.transform = `translate3d(${m.worldX + deltaX}px, ${m.worldY + deltaY}px, 0)`;
      }
    }

    // Check Trash Deletion Zone: only the narrow 64px collapsed edge strip when unpinned (or full palette when pinned)
    let cursorInsideTrashZone = false;
    if (this.paletteZoneEl) {
      const palRect = this.paletteZoneEl.getBoundingClientRect();
      const trashRight = this.palettePinned ? palRect.right : palRect.left + 64;
      if (
        e.clientX >= palRect.left &&
        e.clientX <= trashRight &&
        e.clientY >= palRect.top &&
        e.clientY <= palRect.bottom
      ) {
        cursorInsideTrashZone = true;
      }
    }
    if (!cursorInsideTrashZone) {
      drag.hasLeftPalette = true;
    }
    const overTrash = cursorInsideTrashZone && drag.hasLeftPalette && drag.movedDistancePx >= 8;
    drag.overTrash = overTrash;
    if (this.trashBannerEl) {
      this.trashBannerEl.classList.toggle('active', overTrash);
    }

    if (overTrash) {
      drag.candidate = null;
      this.renderGhostSnapPreview(null, drag.draggedRootId);
      return;
    }

    // Find magnetic snap candidate within 28px
    drag.candidate = findBestSnapCandidate(
      this.graph,
      this.layout,
      drag.draggedRootId,
      drag.currentWorldX,
      drag.currentWorldY,
      SNAP_RADIUS_PX
    );

    this.renderGhostSnapPreview(drag.candidate, drag.draggedRootId);
  }

  /**
   * Completes a pointer drag: either deletes the subtree if dropped over the left Trash strip,
   * snaps it into `drag.candidate` via `applySnapCandidate`, or leaves it at `(currentWorldX, currentWorldY)`.
   */
  private endBlockPointerDrag(e: PointerEvent): void {
    const drag = this.activeDrag;
    if (!drag) return;

    if (this.windowDragCleanup) {
      this.windowDragCleanup();
      this.windowDragCleanup = null;
    }
    if (this.bodyZoneEl) {
      this.bodyZoneEl.classList.remove('vx-bws-dragging-active');
    }

    try {
      this.viewportEl?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer release
    }

    if (this.trashBannerEl) {
      this.trashBannerEl.classList.remove('active');
    }
    this.renderGhostSnapPreview(null, drag.draggedRootId);

    const rootBlk = this.graph.blocks[drag.draggedRootId];
    if (rootBlk) {
      if (drag.overTrash) {
        deleteBlockSubtree(this.graph, drag.draggedRootId);
        this.lastExecutionNotice = `Deleted block stack (${drag.subtreeIds.size} block${
          drag.subtreeIds.size === 1 ? '' : 's'
        }).`;
      } else if (drag.candidate) {
        applySnapCandidate(this.graph, drag.draggedRootId, drag.candidate);
        this.lastExecutionNotice = `Snapped [${getBlockDefinition(rootBlk.opcode).opcode}] -> ${
          drag.candidate.kind
        }${drag.candidate.socketName ? ` (${drag.candidate.socketName})` : ''}.`;
      } else if (drag.spawnedFromFlyout && drag.movedDistancePx < 8) {
        // Click-to-add from flyout: place cleanly in the visible workspace clear of the palette
        const zoom = this.graph.zoom || 1;
        const rootCount = Math.max(0, this.layout.rootOrder.length - 1);
        const offset = (rootCount % 6) * 26;
        const safeLeftPx = this.palettePinned ? 360 : 72;
        const visibleOriginX = Math.max(24, Math.round((safeLeftPx - this.graph.panX) / zoom));
        const visibleOriginY = Math.max(24, Math.round((56 - this.graph.panY) / zoom));
        rootBlk.x = visibleOriginX + offset;
        rootBlk.y = visibleOriginY + offset;
        this.lastExecutionNotice = `Added [${getBlockDefinition(rootBlk.opcode).opcode}] to workspace.`;
      } else {
        rootBlk.x = Math.max(8, drag.currentWorldX);
        rootBlk.y = Math.max(8, drag.currentWorldY);
      }
    }

    this.activeDrag = null;
    this.recompileAndRender(true);
  }

  /**
   * Renders an authentic Scratch semi-transparent amber/grey Ghost Silhouette preview
   * showing where the dragged block or reporter/boolean will magnetically snap.
   */
  private renderGhostSnapPreview(
    candidate: SnapCandidate | null,
    draggedRootId: string
  ): void {
    if (!this.ghostLayerEl) return;
    if (!candidate) {
      this.ghostLayerEl.innerHTML = '';
      return;
    }

    const draggedBlk = this.graph.blocks[draggedRootId];
    const draggedMetrics = this.layout.metrics[draggedRootId];
    if (!draggedBlk || !draggedMetrics) {
      this.ghostLayerEl.innerHTML = '';
      return;
    }

    const def = getBlockDefinition(draggedBlk.opcode);

    if (candidate.kind === 'socket') {
      // Highlight the target value or hexagonal boolean socket with a bright amber magnetic halo
      const pathD =
        candidate.socketType === 'boolean'
          ? buildBooleanHexSvgPath(draggedMetrics.width, draggedMetrics.ownHeight)
          : buildReporterPillSvgPath(draggedMetrics.width, draggedMetrics.ownHeight);

      this.ghostLayerEl.innerHTML = `
        <g transform="translate(${candidate.snapWorldX}, ${candidate.snapWorldY})">
          ${buildSnapGhostPathMarkup(pathD)}
        </g>
      `;
      return;
    }

    // Stack / C-block notch ghost silhouette preview
    const ghostPathD = buildBlockSvgPathForMetrics(def, draggedMetrics);
    const gEl = document.createElementNS(SVG_NS, 'g');
    gEl.setAttribute(
      'transform',
      `translate(${candidate.snapWorldX}, ${candidate.snapWorldY})`
    );
    gEl.innerHTML = buildSnapGhostPathMarkup(ghostPathD);
    this.ghostLayerEl.innerHTML = '';
    this.ghostLayerEl.appendChild(gEl);
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
