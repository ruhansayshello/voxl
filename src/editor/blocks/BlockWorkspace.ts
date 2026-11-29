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
  collectSubtreeBlockIds,
  createWorkspaceBlock,
  deleteBlockSubtree,
  detachBlockFromParent,
  getBlockDefinition,
  isBooleanShape,
  isReporterShape,
  SCRATCH_CATEGORIES,
  ScratchCategoryId,
  WorkspaceBlock,
} from './BlockRegistry';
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
  private entityOptions: EntitySelectorOption[] = [];
  private activeEntityId = '';

  // Live DOM elements for fast pointer updates without full innerHTML rebuild during drag
  private viewportEl: HTMLElement | null = null;
  private transformStageEl: HTMLElement | null = null;
  private paletteZoneEl: HTMLElement | null = null;
  private trashBannerEl: HTMLElement | null = null;
  private ghostLayerEl: SVGSVGElement | null = null;
  private blockDomMap = new Map<string, HTMLElement>();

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
    this.layout = computeWorkspaceLayout(this.graph);
    this.compiledProgram = compileWorkspaceToJIT(this.graph);

    this.boundKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && document.activeElement?.tagName !== 'INPUT') {
        this.spaceKeyDown = true;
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

  private recompileAndRender(notifyHost = true): void {
    this.layout = computeWorkspaceLayout(this.graph);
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
    this.layout = computeWorkspaceLayout(this.graph);
    this.blockDomMap.clear();

    const allDefs = Object.values(BLOCK_DEFINITIONS).filter(
      (def) => this.selectedCategory === 'all' || def.category === this.selectedCategory
    );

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

    this.container.innerHTML = `
      <div class="vx-bws-shell">
        <!-- TOP ACTION BAR -->
        <div class="vx-bws-topbar">
          <div class="vx-bws-topbar-left">
            <span class="vx-bws-badge">SCRATCH JIT ENGINE</span>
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
            <span class="vx-bws-stat-chip">${totalBlockCount} Blocks · ${hatCount} HAT Stacks</span>
            <button type="button" class="vx-bws-btn" id="vx-bws-btn-json" title="Serialize or Import Compact Workspace JSON">
              Export / Import JSON
            </button>
            <button type="button" class="vx-btn vx-btn-spin vx-btn-spin-amber" id="vx-bws-btn-test-compile" title="Compile all HAT stacks via new Function('ctx', ...) and execute on VoxelWorld">
              COMPILE &amp; RUN
            </button>
            <button type="button" class="vx-bws-btn vx-bws-btn-emerald" id="vx-bws-btn-play-3d" title="Run compiled JIT closures inside the live 3D VoxelWorld viewport">
              Run &amp; Watch in 3D World
            </button>
          </div>
        </div>

        <!-- MAIN 3-COLUMN WORKSPACE BODY -->
        <div class="vx-bws-body">
          <!-- COLUMN 1: CATEGORY PALETTE + FLYOUT DRAWER -->
          <aside class="vx-bws-palette" id="vx-bws-palette-zone">
            <div class="vx-bws-trash-overlay" id="vx-bws-trash-banner">
              <div class="vx-bws-trash-box">
                <div class="vx-bws-trash-title">RELEASE TO DELETE</div>
                <div class="vx-bws-trash-sub">Removes dragged block &amp; attached sub-stack</div>
              </div>
            </div>

            <div class="vx-bws-cat-rail">
              <button type="button" class="vx-bws-cat-btn ${
                this.selectedCategory === 'all' ? 'active' : ''
              }" data-cat-id="all">
                <span class="vx-bws-cat-dot" style="background:#f59e0b"></span>
                <span>All (${Object.keys(BLOCK_DEFINITIONS).length})</span>
              </button>
              ${SCRATCH_CATEGORIES.map(
                (cat) => `
                <button type="button" class="vx-bws-cat-btn ${
                  this.selectedCategory === cat.id ? 'active' : ''
                }" data-cat-id="${cat.id}">
                  <span class="vx-bws-cat-dot" style="background:${cat.color}"></span>
                  <span>${cat.label}</span>
                </button>
              `
              ).join('')}
            </div>

            <div class="vx-bws-flyout">
              <div class="vx-bws-flyout-header">
                <span>BLOCK FLYOUT</span>
                <span class="vx-bws-flyout-hint">Drag onto canvas or click</span>
              </div>
              <div class="vx-bws-flyout-list" id="vx-bws-flyout-list">
                ${allDefs.map((def) => this.renderFlyoutItemHtml(def)).join('')}
              </div>
            </div>
          </aside>

          <!-- COLUMN 2: PAN & ZOOM INTERACTIVE SVG BLOCK CANVAS -->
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
              <div class="vx-bws-legend">
                <span class="vx-bws-legend-item"><b>HAT</b> Event Trigger</span>
                <span class="vx-bws-legend-item"><b>STACK</b> Action Command</span>
                <span class="vx-bws-legend-item"><b>C-BLOCK</b> If / Repeat Wrap</span>
                <span class="vx-bws-legend-item"><b>( )</b> Reporter Pill</span>
                <span class="vx-bws-legend-item"><b>&lt; &gt;</b> Boolean Hexagon</span>
              </div>
              <div class="vx-bws-zoom-bar">
                <button type="button" class="vx-bws-zoom-btn" id="vx-bws-zoom-out" title="Zoom Out">-</button>
                <span class="vx-bws-zoom-readout" id="vx-bws-zoom-label">${zoomPct}%</span>
                <button type="button" class="vx-bws-zoom-btn" id="vx-bws-zoom-in" title="Zoom In">+</button>
                <button type="button" class="vx-bws-zoom-btn" id="vx-bws-zoom-reset" title="Reset Pan &amp; Zoom">Reset View</button>
              </div>
            </div>
          </section>

          <!-- COLUMN 3: LIVE JIT TRANSPILER & VARIABLE TELEMETRY -->
          <aside class="vx-bws-inspector">
            <div class="vx-bws-insp-section">
              <div class="vx-bws-insp-header">
                <span>JIT COMPILED JS (new Function)</span>
                <span class="vx-bws-insp-pill">0 GC / 60 FPS</span>
              </div>
              <pre class="vx-bws-code-box" id="vx-bws-jit-code">${this.escapeHtml(
                this.compiledProgram.generatedJsSource
              )}</pre>
            </div>

            <div class="vx-bws-insp-section">
              <div class="vx-bws-insp-header">
                <span>TRIGGER INDIVIDUAL HAT STACK</span>
                <span>Click to fire</span>
              </div>
              <div class="vx-bws-hat-trigger-list">
                ${
                  this.compiledProgram.allHandlers.length === 0
                    ? `<div class="vx-bws-empty-note">Add a golden HAT block to compile executable handlers.</div>`
                    : this.compiledProgram.allHandlers
                        .map(
                          (h) => `
                        <button type="button" class="vx-bws-hat-fire-btn" data-fire-hat="${
                          h.hatBlockId
                        }">
                          <span class="vx-bws-hat-fire-label">${this.escapeHtml(
                            h.opcode.replace('event_', '')
                          )} ${h.param ? `[${this.escapeHtml(h.param)}]` : ''}</span>
                          <span class="vx-bws-hat-fire-run">Run Stack &gt;</span>
                        </button>
                      `
                        )
                        .join('')
                }
              </div>
            </div>

            <div class="vx-bws-insp-section">
              <div class="vx-bws-insp-header">
                <span>GLOBAL VARIABLES &amp; DDA SENSORS</span>
                <span>Live Watch</span>
              </div>
              <div class="vx-bws-var-grid">
                ${Object.entries(this.graph.variables)
                  .map(
                    ([k, v]) => `
                  <div class="vx-bws-var-card">
                    <span class="vx-bws-var-name">var.${this.escapeHtml(k)}</span>
                    <span class="vx-bws-var-val">${Number(v).toFixed(0)}</span>
                  </div>
                `
                  )
                  .join('')}
                <div class="vx-bws-var-card">
                  <span class="vx-bws-var-name">Entity XYZ</span>
                  <span class="vx-bws-var-val">${posX}, ${posY}, ${posZ}</span>
                </div>
                <div class="vx-bws-var-card">
                  <span class="vx-bws-var-name">Chassis HP</span>
                  <span class="vx-bws-var-val">${hpVal} HP</span>
                </div>
                <div class="vx-bws-var-card">
                  <span class="vx-bws-var-name">DDA Raycast</span>
                  <span class="vx-bws-var-val">${ddaDist} vox</span>
                </div>
                <div class="vx-bws-var-card">
                  <span class="vx-bws-var-name">Grounded</span>
                  <span class="vx-bws-var-val">${grounded}</span>
                </div>
              </div>
            </div>
          </aside>
        </div>

        ${this.showSerializerModal ? this.renderSerializerModalHtml() : ''}
      </div>
    `;

    this.viewportEl = this.container.querySelector<HTMLElement>('#vx-bws-viewport');
    this.transformStageEl = this.container.querySelector<HTMLElement>('#vx-bws-stage');
    this.paletteZoneEl = this.container.querySelector<HTMLElement>('#vx-bws-palette-zone');
    this.trashBannerEl = this.container.querySelector<HTMLElement>('#vx-bws-trash-banner');
    this.ghostLayerEl = this.container.querySelector<SVGSVGElement>('#vx-bws-ghost-svg');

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

      const blockEl = this.createBlockDomElement(blk, m, zDepth);
      blocksLayerEl.appendChild(blockEl);
      this.blockDomMap.set(blk.id, blockEl);

      // Render nested socket reporter/boolean blocks on top of their parent block
      for (const sock of Object.values(m.sockets)) {
        if (sock.occupiedBlockId && this.graph.blocks[sock.occupiedBlockId]) {
          renderSubtree(sock.occupiedBlockId, zDepth + 2);
        }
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
    const el = document.createElement('div');
    el.className = `vx-bws-block vx-bws-block-node vx-bws-shape-${def.shape.toLowerCase()}`;
    el.dataset.blockId = blk.id;
    el.style.transform = `translate3d(${m.worldX}px, ${m.worldY}px, 0)`;
    el.style.width = `${m.width}px`;
    el.style.height = `${m.ownHeight}px`;
    el.style.zIndex = String(zDepth);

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
          tokensHtml += `
            <select class="vx-bws-sock-select" data-sock-input="${blk.id}" data-socket-name="${
              tokDef.socketName
            }" style="left:${sock.localX}px; top:${sock.localY}px; width:${
              sock.width
            }px; height:${sock.height}px;">
              ${(tokDef.options || [])
                .map(
                  (opt) => `
                <option value="${this.escapeHtml(opt.value)}" ${
                  String(inpState.literal) === opt.value ? 'selected' : ''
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
    `;

    return el;
  }

  /**
   * Renders the JSON Export / Import modal for `WorkspaceSerializer`.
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
        this.showSerializerModal = true;
        this.render();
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

    // 5. Serializer Modal Buttons
    this.container
      .querySelector<HTMLElement>('#vx-bws-modal-close')
      ?.addEventListener('click', () => {
        this.showSerializerModal = false;
        this.render();
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-btn-load-json')
      ?.addEventListener('click', () => {
        const ta = this.container.querySelector<HTMLTextAreaElement>('#vx-bws-json-textarea');
        if (ta && ta.value.trim()) {
          this.graph = deserializeWorkspace(ta.value.trim());
          this.showSerializerModal = false;
          this.lastExecutionNotice = 'Loaded workspace graph from serialized JSON.';
          this.recompileAndRender(true);
        }
      });

    this.container
      .querySelector<HTMLElement>('#vx-bws-btn-reset-default')
      ?.addEventListener('click', () => {
        this.showSerializerModal = false;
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
        blk.inputs[socketName].literal = Number(blk.inputs[socketName].literal) !== 0 ? 0 : 1;
        this.recompileAndRender(true);
      });
    });

    // 7. Flyout Block Spawning (Drag out of flyout clones a live block right under the pointer!)
    this.container.querySelectorAll<HTMLElement>('[data-flyout-opcode]').forEach((item) => {
      item.addEventListener('pointerdown', (e: PointerEvent) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const opcode = item.dataset.flyoutOpcode;
        if (!opcode) return;

        const worldPt = this.clientToWorkspaceCoords(e.clientX, e.clientY);
        const spawnX = Math.round(worldPt.x - 36);
        const spawnY = Math.round(worldPt.y - 16);
        const newBlk = createWorkspaceBlock(opcode, spawnX, spawnY);
        this.graph.blocks[newBlk.id] = newBlk;

        this.recompileAndRender(true);
        const spawnedEl = this.blockDomMap.get(newBlk.id);
        if (spawnedEl && this.viewportEl) {
          this.startBlockPointerDrag(e, newBlk.id, true);
        }
      });
    });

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
      candidate: null,
      overTrash: false,
      spawnedFromFlyout,
      hasLeftPalette: !spawnedFromFlyout,
    };

    try {
      this.viewportEl.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in unit/Playwright tests may not have an active hardware pointer
    }
  }

  /**
   * Updates the dragged sub-stack position, checks whether the cursor is over the left Trash palette,
   * queries `findBestSnapCandidate` within `28px`, and renders the Ghost Silhouette preview.
   */
  private updateBlockPointerDrag(e: PointerEvent): void {
    const drag = this.activeDrag;
    if (!drag) return;

    const zoom = this.graph.zoom || 1;
    const dxWorld = (e.clientX - drag.startClientX) / zoom;
    const dyWorld = (e.clientY - drag.startClientY) / zoom;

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

    // Check if cursor is over the left Category Palette / Flyout (Trash Deletion Zone)
    let cursorInsidePalette = false;
    if (this.paletteZoneEl) {
      const palRect = this.paletteZoneEl.getBoundingClientRect();
      if (
        e.clientX >= palRect.left &&
        e.clientX <= palRect.right &&
        e.clientY >= palRect.top &&
        e.clientY <= palRect.bottom
      ) {
        cursorInsidePalette = true;
      }
    }
    if (!cursorInsidePalette) {
      drag.hasLeftPalette = true;
    }
    // Only treat the palette as a trash zone after a newly spawned flyout block has been dragged onto the canvas
    const overTrash = cursorInsidePalette && drag.hasLeftPalette;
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
   * Completes a pointer drag: either deletes the subtree if dropped over the palette trash zone,
   * snaps it into `drag.candidate` via `applySnapCandidate`, or leaves it at `(currentWorldX, currentWorldY)`.
   */
  private endBlockPointerDrag(e: PointerEvent): void {
    const drag = this.activeDrag;
    if (!drag) return;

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
      } else if (drag.spawnedFromFlyout && !drag.hasLeftPalette) {
        // Click-to-add from flyout: place cleanly in the visible workspace instead of trashing or clipping off-left
        const zoom = this.graph.zoom || 1;
        const rootCount = Math.max(0, this.layout.rootOrder.length - 1);
        const offset = (rootCount % 6) * 26;
        const visibleOriginX = Math.max(24, Math.round((48 - this.graph.panX) / zoom));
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
