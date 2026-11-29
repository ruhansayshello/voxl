/**
 * TerrainMakerUI.ts — Zero-Dependency DOM Overlay, Auto-Collapsing Left Tool Strip (44px),
 * Collapsible Right Inspector Drawer (Brush Settings, 255 Voxel Material Palette, Procedural Generator)
 * & Keyboard Shortcut Controller
 *
 * Theme: Sleek Dark Industrial (`#121417` canvas frame, `#181b20` floating translucent panels,
 * `#2a2f3a` crisp 1px borders, `#f59e0b` amber active highlights, monospace numbers).
 */

import {
  Vector3,
  VoxelDDARaycastHit,
  VoxelWorld,
} from '../../engine';
import {
  BrushCursorWireframeInfo,
  BrushModeId,
  BrushShapeId,
  createDefaultBrushSettings,
  TerrainBrushEngine,
  TerrainBrushSettings,
  TerrainToolId,
} from './TerrainBrushEngine';
import {
  createDefaultTerrainGeneratorConfig,
  generateTerrainImmediate,
  getTerrainMaterial,
  TERRAIN_MATERIAL_CATEGORIES,
  TERRAIN_MATERIAL_PALETTE,
  TerrainBiomeId,
  TerrainChunkStreamer,
  TerrainGeneratorConfig,
  TerrainMaterialCategoryId,
} from './TerrainGenerator';
import { TerrainHistory } from './TerrainHistory';

/**
 * Clean host adapter interface connecting `TerrainMakerUI` directly to `Voxl` (`VoxelWorld`,
 * `ChunkBatchRenderer` remeshing, 3D camera ray computation, and 3D wireframe cursor mesh).
 */
export interface TerrainEditorHost {
  readonly world: VoxelWorld;
  /** Rebuilds any chunk meshes where `world.chunkDirty[slot] === 1` */
  remeshDirtyChunks(forceAll?: boolean): void;
  /** Computes a 3D world ray `{ origin, direction }` from mouse client coordinates */
  computeCameraRay(clientX: number, clientY: number): { origin: Vector3; direction: Vector3 };
  /** Updates the 3D wireframe brush cursor mesh in the scene */
  updateBrushWireframeCursor(info: BrushCursorWireframeInfo): void;
  /** Toggles between infinite Cosmic Horizon / Endless Ocean vs. hard World Bounds cage */
  setCosmicHorizonMode?(cosmicHorizon: boolean): void;
  /** Optional status banner callback */
  onStatusMessage?(message: string): void;
}

export interface TerrainToolDefinition {
  id: TerrainToolId;
  shortCode: string;
  label: string;
  hotkey: string;
  description: string;
  svgPath: string;
}

export const TERRAIN_TOOLS: readonly TerrainToolDefinition[] = [
  {
    id: 'sphere',
    shortCode: 'SPH',
    label: 'Sphere / Shape Brush',
    hotkey: '1',
    description: 'Sculpt, carve, or surface-paint 3D voxels with continuous drag interpolation.',
    svgPath: 'M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 3a7 7 0 0 1 7 7',
  },
  {
    id: 'flatten',
    shortCode: 'FLT',
    label: 'Box / Flatten Leveler',
    hotkey: '2',
    description: 'Locks to target Y altitude on click to grade roads, terraces, and plateaus.',
    svgPath: 'M3 17h18M5 12h14M8 7h8',
  },
  {
    id: 'line_ramp',
    shortCode: 'RMP',
    label: 'Voxel Line / Ramp Builder',
    hotkey: '3',
    description: 'Click start point and drag to end point to construct sloped 3D voxel ramps and bridges.',
    svgPath: 'M4 19L20 7v12H4z',
  },
  {
    id: 'smooth',
    shortCode: 'SMO',
    label: 'Smooth / Erode Brush',
    hotkey: '4',
    description: '3x3x3 cellular majority filter to smooth jagged cliffs or erode sharp peaks.',
    svgPath: 'M3 16c4-6 6 4 10-2s4 2 8-4',
  },
  {
    id: 'water_fill',
    shortCode: 'WTR',
    label: 'Water / Hazard Volume Fill',
    hotkey: '5',
    description: 'Flood-fills enclosed terrain basins up to the clicked water or magma level.',
    svgPath: 'M12 3c-4 5-7 8-7 12a7 7 0 0 0 14 0c0-4-3-7-7-12z',
  },
  {
    id: 'eyedropper',
    shortCode: 'EYE',
    label: 'Eyedropper Sample ID',
    hotkey: '6',
    description: 'Picks the 1-byte voxel material ID directly from the 3D terrain under cursor.',
    svgPath: 'm14 4 6 6-11 11H3v-6L14 4z',
  },
] as const;

export class TerrainMakerUI {
  private readonly container: HTMLElement;
  private readonly host: TerrainEditorHost;
  public readonly brushEngine = new TerrainBrushEngine();
  public readonly history = new TerrainHistory();
  public readonly chunkStreamer = new TerrainChunkStreamer();

  public brushSettings: TerrainBrushSettings = createDefaultBrushSettings();
  public generatorConfig: TerrainGeneratorConfig = createDefaultTerrainGeneratorConfig();

  // UI state
  private leftStripPinned = false;
  private rightDrawerPinned = false;
  private activeInspectorSection: 'brush' | 'palette' | 'generator' = 'brush';
  private selectedPaletteCategory: TerrainMaterialCategoryId | 'all' = 'all';
  private paletteSearchQuery = '';
  private lastHoveredCoordsText = 'Point at 3D Terrain';
  private lastActionStatus =
    'Ready — LMB Sculpt, Alt+LMB Carve, Shift+LMB Smooth, [ / ] Radius, Ctrl+Z Undo';

  // Modifier keys state
  private active = false;
  private altCarveHeld = false;
  private shiftSmoothHeld = false;
  private spaceOrbitHeld = false;
  private lastHit: VoxelDDARaycastHit | null = null;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement, host: TerrainEditorHost) {
    this.container = container;
    this.host = host;

    this.boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
    this.boundKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);

    this.render();
  }

  public setActive(isActive: boolean): void {
    this.active = isActive;
    if (!isActive) {
      this.altCarveHeld = false;
      this.shiftSmoothHeld = false;
      this.spaceOrbitHeld = false;
      this.lastHit = null;
      this.host.updateBrushWireframeCursor({
        visible: false,
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        sizeX: 1,
        sizeY: 1,
        sizeZ: 1,
        colorHex: 0xf59e0b,
        hasLineStart: false,
        lineStartX: 0,
        lineStartY: 0,
        lineStartZ: 0,
        hitVoxelId: 0,
      });
    }
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
  }

  /**
   * Called once per frame from the engine's 60 FPS loop to advance any time-sliced
   * procedural terrain generation within the 4.0ms frame budget.
   */
  public tickTimeSlicedGeneration(): void {
    if (!this.chunkStreamer.isStreaming()) return;
    const processed = this.chunkStreamer.step(this.host.world, 4.0);
    if (processed > 0) {
      this.host.remeshDirtyChunks(false);
      const pct = Math.round(this.chunkStreamer.getProgressRatio() * 100);
      this.setStatusText(
        this.chunkStreamer.isStreaming()
          ? `Streaming Procedural Terrain... ${pct}% (4ms frame budget)`
          : `Procedural "${this.generatorConfig.biome}" Complete (Seed ${this.generatorConfig.seed})`
      );
      if (!this.chunkStreamer.isStreaming()) {
        this.render();
      }
    }
  }

  public isOrbitModifierActive(e: PointerEvent): boolean {
    return e.button === 2 || e.button === 1 || this.spaceOrbitHeld;
  }

  /**
   * Handles pointerdown on the 3D viewport canvas when Terrain Maker sculpting is active.
   * Returns true if the event was consumed by a terrain brush stroke (false if camera should orbit).
   */
  public handleViewportPointerDown(e: PointerEvent): boolean {
    if (this.isOrbitModifierActive(e)) {
      return false;
    }
    if (e.button !== 0) return false;

    this.altCarveHeld = e.altKey;
    this.shiftSmoothHeld = e.shiftKey;

    const { origin, direction } = this.host.computeCameraRay(e.clientX, e.clientY);
    const hit = this.brushEngine.raycastTerrain(this.host.world, origin, direction, false);
    this.lastHit = hit;
    if (!hit) return false;

    const result = this.brushEngine.beginPointerStroke(
      this.host.world,
      hit,
      this.brushSettings,
      this.history,
      this.altCarveHeld,
      this.shiftSmoothHeld
    );

    if (result.pickedMaterialId !== null) {
      this.brushSettings.materialId = result.pickedMaterialId;
      const mat = getTerrainMaterial(result.pickedMaterialId);
      this.setStatusText(
        `Eyedropper Picked #${String(mat.id).padStart(3, '0')} ${mat.name} (${mat.category})`
      );
      this.render();
      return true;
    }

    if (result.modifiedVoxels > 0) {
      this.host.remeshDirtyChunks(false);
      this.updateHistoryBadgeDOM();
    }

    this.syncWireframeCursor(hit);
    return true;
  }

  /**
   * Handles pointermove on the 3D viewport canvas for real-time 3D DDA wireframe cursor snapping
   * and continuous interpolated brush drag strokes.
   */
  public handleViewportPointerMove(e: PointerEvent): void {
    this.altCarveHeld = e.altKey;
    this.shiftSmoothHeld = e.shiftKey;

    const { origin, direction } = this.host.computeCameraRay(e.clientX, e.clientY);
    const hit = this.brushEngine.raycastTerrain(this.host.world, origin, direction, false);
    this.lastHit = hit;

    if (hit) {
      const matId = this.host.world.getVoxel(hit.wx, hit.wy, hit.wz);
      const mat = getTerrainMaterial(matId);
      this.lastHoveredCoordsText = `DDA (${hit.wx}, ${hit.wy}, ${hit.wz}) · #${String(
        matId
      ).padStart(3, '0')} ${mat.name}`;
    } else {
      this.lastHoveredCoordsText = 'Sky / Horizon';
    }

    const coordEl = this.container.querySelector<HTMLElement>('#vx-tm-dda-readout');
    if (coordEl) {
      coordEl.textContent = this.lastHoveredCoordsText;
    }

    if (hit && (e.buttons & 1) !== 0 && !this.spaceOrbitHeld) {
      const modified = this.brushEngine.continuePointerStroke(
        this.host.world,
        hit,
        this.brushSettings,
        this.history,
        this.altCarveHeld,
        this.shiftSmoothHeld
      );
      if (modified > 0) {
        this.host.remeshDirtyChunks(false);
      }
    }

    this.syncWireframeCursor(hit);
  }

  /**
   * Finalizes any active terrain brush stroke on pointerup.
   */
  public handleViewportPointerUp(_e: PointerEvent): void {
    const res = this.brushEngine.endPointerStroke(
      this.host.world,
      this.lastHit,
      this.brushSettings,
      this.history
    );
    if (res.modifiedVoxels > 0 || res.collapsedDebrisCount > 0) {
      this.host.remeshDirtyChunks(false);
    }
    if (res.collapsedDebrisCount > 0) {
      this.setStatusText(
        `Structural Collapse detached ${res.collapsedDebrisCount} floating voxel(s) into falling debris.`
      );
    }
    this.updateHistoryBadgeDOM();
    this.syncWireframeCursor(this.lastHit);
  }

  private syncWireframeCursor(hit: VoxelDDARaycastHit | null): void {
    const info = this.brushEngine.computeCursorWireframe(
      this.host.world,
      hit,
      this.brushSettings,
      this.altCarveHeld,
      this.shiftSmoothHeld
    );
    this.host.updateBrushWireframeCursor(info);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.active) return;
    const tag = (document.activeElement as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.altKey) this.altCarveHeld = true;
    if (e.shiftKey) this.shiftSmoothHeld = true;
    if (e.code === 'Space') this.spaceOrbitHeld = true;

    // [ and ] to resize brush radius
    if (e.key === '[') {
      e.preventDefault();
      this.brushSettings.radius = Math.max(1, this.brushSettings.radius - 1);
      this.setStatusText(`Brush Radius: ${this.brushSettings.radius} voxels`);
      this.syncWireframeCursor(this.lastHit);
      this.render();
      return;
    }
    if (e.key === ']') {
      e.preventDefault();
      this.brushSettings.radius = Math.min(64, this.brushSettings.radius + 1);
      this.setStatusText(`Brush Radius: ${this.brushSettings.radius} voxels`);
      this.syncWireframeCursor(this.lastHit);
      this.render();
      return;
    }

    // Ctrl+Z / Cmd+Z Undo & Ctrl+Y / Cmd+Shift+Z Redo
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        this.performRedo();
      } else {
        this.performUndo();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      this.performRedo();
      return;
    }

    // Tool number hotkeys 1..6
    const num = parseInt(e.key, 10);
    if (num >= 1 && num <= TERRAIN_TOOLS.length && !e.ctrlKey && !e.metaKey) {
      const toolDef = TERRAIN_TOOLS[num - 1];
      this.brushSettings.tool = toolDef.id;
      this.setStatusText(`Active Tool: ${toolDef.label}`);
      this.syncWireframeCursor(this.lastHit);
      this.render();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (!this.active) return;
    if (!e.altKey) this.altCarveHeld = false;
    if (!e.shiftKey) this.shiftSmoothHeld = false;
    if (e.code === 'Space') this.spaceOrbitHeld = false;
    this.syncWireframeCursor(this.lastHit);
  }

  public performUndo(): void {
    const reverted = this.history.undo(this.host.world);
    if (reverted > 0) {
      this.host.remeshDirtyChunks(false);
      this.setStatusText(
        `Undo: Reverted ${reverted} voxel delta(s) (${this.history.getUndoCount()} steps remaining)`
      );
      this.render();
    }
  }

  public performRedo(): void {
    const reapplied = this.history.redo(this.host.world);
    if (reapplied > 0) {
      this.host.remeshDirtyChunks(false);
      this.setStatusText(
        `Redo: Re-applied ${reapplied} voxel delta(s) (${this.history.getRedoCount()} redo steps left)`
      );
      this.render();
    }
  }

  private setStatusText(msg: string): void {
    this.lastActionStatus = msg;
    const el = this.container.querySelector<HTMLElement>('#vx-tm-status-msg');
    if (el) el.textContent = msg;
    if (this.host.onStatusMessage) {
      this.host.onStatusMessage(msg);
    }
  }

  private updateHistoryBadgeDOM(): void {
    const undoBtn = this.container.querySelector<HTMLButtonElement>('#vx-tm-btn-undo');
    const redoBtn = this.container.querySelector<HTMLButtonElement>('#vx-tm-btn-redo');
    if (undoBtn) {
      undoBtn.disabled = !this.history.canUndo();
      undoBtn.textContent = `Undo (${this.history.getUndoCount()})`;
    }
    if (redoBtn) {
      redoBtn.disabled = !this.history.canRedo();
      redoBtn.textContent = `Redo (${this.history.getRedoCount()})`;
    }
  }

  /**
   * Renders the complete Zero-Dependency Terrain Maker HUD Overlay:
   * 1. Auto-Collapsing 44px Left Tool Strip (expands on hover or pin)
   * 2. Top-Center Telemetry & DDA Hit Pill
   * 3. Collapsible Right Inspector Drawer (Brush Settings | 255 Voxel Palette | Procedural Generator)
   */
  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private getFilteredMaterials(): readonly ReturnType<typeof getTerrainMaterial>[] {
    return TERRAIN_MATERIAL_PALETTE.filter((m) => {
      if (
        this.selectedPaletteCategory !== 'all' &&
        m.category !== this.selectedPaletteCategory
      ) {
        return false;
      }
      if (this.paletteSearchQuery.trim()) {
        const q = this.paletteSearchQuery.trim().toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          String(m.id) === q ||
          `#${String(m.id).padStart(3, '0')}`.includes(q)
        );
      }
      return true;
    });
  }

  private renderMaterialSwatchListHtml(
    filteredMaterials: readonly ReturnType<typeof getTerrainMaterial>[]
  ): string {
    return filteredMaterials
      .map(
        (m) => `
      <button type="button" class="vx-tm-swatch-cell ${
        m.id === this.brushSettings.materialId ? 'active' : ''
      }" data-tm-pickmat="${m.id}" title="#${String(m.id).padStart(3, '0')} ${this.escapeHtml(
          m.name
        )} | Friction: ${m.friction} | Density: ${m.density} g/cm³ | ${
          m.destructible ? 'Destructible' : 'Indestructible'
        }">
        <span class="vx-tm-swatch-color" style="background:${m.hex}"></span>
        <span class="vx-tm-swatch-id">#${String(m.id).padStart(3, '0')}</span>
        <span class="vx-tm-swatch-label">${this.escapeHtml(m.name)}</span>
      </button>
    `
      )
      .join('');
  }

  public render(): void {
    const activeMat = getTerrainMaterial(this.brushSettings.materialId);
    const activeToolDef =
      TERRAIN_TOOLS.find((t) => t.id === this.brushSettings.tool) || TERRAIN_TOOLS[0];

    const filteredMaterials = this.getFilteredMaterials();

    this.container.innerHTML = `
      <div class="vx-tm-overlay-root">
        <!-- 1. AUTO-COLLAPSING LEFT TOOL STRIP (44px collapsed -> 252px on hover/pin) -->
        <aside class="vx-tm-left-strip ${this.leftStripPinned ? 'pinned' : ''}" id="vx-tm-left-strip" aria-label="Terrain Sculpting Tools">
          <div class="vx-tm-strip-head">
            <span class="vx-tm-strip-icon-badge">VOX</span>
            <span class="vx-tm-strip-title">TERRAIN TOOLS</span>
            <button type="button" class="vx-tm-pin-btn ${
              this.leftStripPinned ? 'active' : ''
            }" id="vx-tm-pin-left" title="Pin Tool Strip Open">
              ${this.leftStripPinned ? 'PINNED' : 'PIN'}
            </button>
          </div>

          <div class="vx-tm-tool-list">
            ${TERRAIN_TOOLS.map(
              (tool) => `
              <button type="button" class="vx-tm-tool-btn ${
                this.brushSettings.tool === tool.id ? 'active' : ''
              }" data-tm-tool="${tool.id}" title="${tool.label} [Hotkey ${tool.hotkey}] — ${
                tool.description
              }">
                <span class="vx-tm-tool-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="${tool.svgPath}" />
                  </svg>
                </span>
                <span class="vx-tm-tool-meta">
                  <span class="vx-tm-tool-name">${tool.label}</span>
                  <span class="vx-tm-tool-desc">${tool.shortCode} · Key [${tool.hotkey}]</span>
                </span>
              </button>
            `
            ).join('')}
          </div>

          <div class="vx-tm-strip-divider"></div>

          <!-- Quick Mode & Delta Undo/Redo in Left Strip -->
          <div class="vx-tm-strip-footer">
            <div class="vx-tm-mode-mini-row">
              ${(['add', 'carve', 'paint_surface'] as const)
                .map(
                  (m) => `
                <button type="button" class="vx-tm-mini-mode-btn ${
                  this.brushSettings.mode === m ? 'active' : ''
                }" data-tm-mode="${m}">
                  ${m === 'add' ? '+ Add' : m === 'carve' ? '- Carve' : 'Paint'}
                </button>
              `
                )
                .join('')}
            </div>

            <div class="vx-tm-undo-row">
              <button type="button" class="vx-tm-btn" id="vx-tm-btn-undo" ${
                this.history.canUndo() ? '' : 'disabled'
              } title="Delta Undo (Ctrl+Z)">
                Undo (${this.history.getUndoCount()})
              </button>
              <button type="button" class="vx-tm-btn" id="vx-tm-btn-redo" ${
                this.history.canRedo() ? '' : 'disabled'
              } title="Delta Redo (Ctrl+Y)">
                Redo (${this.history.getRedoCount()})
              </button>
            </div>
            <div class="vx-tm-ram-note">
              Delta Ring RAM: ${this.history.getMemoryUsageMB()} MB / 50 steps
            </div>
          </div>
        </aside>

        <!-- 2. TOP-CENTER FLOATING TELEMETRY & HOTKEY HUD BAR -->
        <div class="vx-tm-top-hud">
          <div class="vx-tm-hud-pill">
            <span class="vx-tm-hud-accent">${activeToolDef.shortCode}</span>
            <span><b>${activeToolDef.label}</b> · R:${this.brushSettings.radius}v (${
              this.brushSettings.shape
            })</span>
            <span class="vx-tm-hud-sep">|</span>
            <span class="vx-tm-swatch-inline" style="background:${activeMat.hex}"></span>
            <span>#${String(activeMat.id).padStart(3, '0')} ${this.escapeHtml(activeMat.name)}</span>
            <span class="vx-tm-hud-sep">|</span>
            <span id="vx-tm-dda-readout" class="vx-tm-mono">${this.escapeHtml(
              this.lastHoveredCoordsText
            )}</span>
          </div>
          <div class="vx-tm-status-bar" id="vx-tm-status-msg">
            ${this.escapeHtml(this.lastActionStatus)}
          </div>
        </div>

        <!-- 3. AUTO-COLLAPSING HOVER-TO-EXPAND RIGHT INSPECTOR DRAWER (44px rail -> 326px on hover/pin) -->
        <aside class="vx-tm-right-drawer ${
          this.rightDrawerPinned ? 'pinned' : ''
        }" aria-label="Terrain Maker Inspector">
          <div class="vx-tm-right-rail" aria-hidden="true">
            <span class="vx-tm-rail-swatch" style="background:${activeMat.hex}" title="Active Material: ${this.escapeHtml(activeMat.name)}"></span>
            <button type="button" class="vx-tm-rail-btn ${
              this.activeInspectorSection === 'brush' ? 'active' : ''
            }" data-tm-sec="brush" title="Brush Settings (Hover to expand)">BRS</button>
            <button type="button" class="vx-tm-rail-btn ${
              this.activeInspectorSection === 'palette' ? 'active' : ''
            }" data-tm-sec="palette" title="255 Materials Palette (Hover to expand)">MAT</button>
            <button type="button" class="vx-tm-rail-btn ${
              this.activeInspectorSection === 'generator' ? 'active' : ''
            }" data-tm-sec="generator" title="Procedural World Generator (Hover to expand)">GEN</button>
          </div>
          <div class="vx-tm-drawer-expanded">
            <div class="vx-tm-drawer-header">
              <div class="vx-tm-drawer-title-row">
                <span class="vx-tm-drawer-title">TERRAIN INSPECTOR</span>
                <button type="button" class="vx-tm-pin-btn ${
                  this.rightDrawerPinned ? 'active' : ''
                }" id="vx-tm-pin-right" title="Pin Terrain Inspector Open">
                  ${this.rightDrawerPinned ? 'PINNED' : 'PIN'}
                </button>
              </div>
              <div class="vx-tm-sec-tabs">
                <button type="button" class="vx-tm-sec-tab ${
                  this.activeInspectorSection === 'brush' ? 'active' : ''
                }" data-tm-sec="brush">Brush</button>
                <button type="button" class="vx-tm-sec-tab ${
                  this.activeInspectorSection === 'palette' ? 'active' : ''
                }" data-tm-sec="palette">255 Materials</button>
                <button type="button" class="vx-tm-sec-tab ${
                  this.activeInspectorSection === 'generator' ? 'active' : ''
                }" data-tm-sec="generator">World Gen</button>
              </div>
            </div>

            <div class="vx-tm-drawer-body">
              ${
                this.activeInspectorSection === 'brush'
                  ? this.renderBrushSettingsPanel(activeMat)
                  : this.activeInspectorSection === 'palette'
                    ? this.renderMaterialPalettePanel(activeMat, filteredMaterials)
                    : this.renderProceduralGeneratorPanel()
              }
            </div>
          </div>
        </aside>
      </div>
    `;

    this.bindEvents();
  }

  private renderBrushSettingsPanel(activeMat: ReturnType<typeof getTerrainMaterial>): string {
    return `
      <!-- Brush Geometry & Radius -->
      <div class="vx-tm-card">
        <div class="vx-tm-card-title">
          <span>BRUSH GEOMETRY &amp; STROKE</span>
          <span class="vx-tm-mono">[ / ] Keys</span>
        </div>

        <div class="vx-tm-field-row">
          <span class="vx-tm-label">Brush Radius (1..64 vox)</span>
          <span class="vx-tm-val" id="vx-tm-lbl-radius">${this.brushSettings.radius} vox</span>
        </div>
        <input type="range" class="vx-tm-slider" id="vx-tm-slider-radius" min="1" max="64" step="1" value="${
          this.brushSettings.radius
        }" />

        <div class="vx-tm-field-row" style="margin-top:0.45rem;">
          <span class="vx-tm-label">3D Brush Shape</span>
        </div>
        <div class="vx-tm-seg-row">
          ${(['sphere', 'cube', 'cylinder'] as const)
            .map(
              (sh) => `
            <button type="button" class="vx-tm-seg-btn ${
              this.brushSettings.shape === sh ? 'active' : ''
            }" data-tm-shape="${sh}">
              ${sh.charAt(0).toUpperCase() + sh.slice(1)}
            </button>
          `
            )
            .join('')}
        </div>

        <div class="vx-tm-field-row" style="margin-top:0.45rem;">
          <span class="vx-tm-label">Sculpt / Paint Mode</span>
        </div>
        <div class="vx-tm-grid-2">
          ${(
            [
              { id: 'add', label: '+ Add Voxels (Amber)' },
              { id: 'carve', label: '- Carve Voxels (Red)' },
              { id: 'paint_surface', label: 'Paint Surface Only' },
              { id: 'replace_id', label: 'Replace Specific ID' },
            ] as const
          )
            .map(
              (m) => `
            <button type="button" class="vx-tm-seg-btn ${
              this.brushSettings.mode === m.id ? 'active' : ''
            }" data-tm-mode="${m.id}">
              ${m.label}
            </button>
          `
            )
            .join('')}
        </div>

        ${
          this.brushSettings.mode === 'replace_id'
            ? `<div class="vx-tm-field-row" style="margin-top:0.45rem;">
                <span class="vx-tm-label">Target ID to Replace</span>
                <input type="number" class="vx-tm-num-input" id="vx-tm-replace-id" min="1" max="255" value="${this.brushSettings.replaceTargetId}" />
              </div>`
            : ''
        }

        <div class="vx-tm-field-row" style="margin-top:0.45rem;">
          <span class="vx-tm-label">Drag Stroke Spacing</span>
          <span class="vx-tm-val" id="vx-tm-lbl-spacing">${Math.round(
            this.brushSettings.strokeSpacing * 100
          )}%</span>
        </div>
        <input type="range" class="vx-tm-slider" id="vx-tm-slider-spacing" min="0.2" max="1.0" step="0.05" value="${
          this.brushSettings.strokeSpacing
        }" />

        <div class="vx-tm-field-row" style="margin-top:0.45rem;">
          <span class="vx-tm-label">Flatten Lock Altitude (-1 = Auto)</span>
          <input type="number" class="vx-tm-num-input" id="vx-tm-flatten-y" min="-1" max="30" value="${
            this.brushSettings.flattenTargetY
          }" />
        </div>
      </div>

      <!-- Active Material Quick Card -->
      <div class="vx-tm-card">
        <div class="vx-tm-card-title">
          <span>ACTIVE VOXEL MATERIAL</span>
          <button type="button" class="vx-tm-link-btn" data-tm-sec="palette">Browse 255 &gt;</button>
        </div>
        <div class="vx-tm-active-mat-box">
          <div class="vx-tm-active-mat-swatch" style="background:${activeMat.hex}">
            #${String(activeMat.id).padStart(3, '0')}
          </div>
          <div class="vx-tm-active-mat-info">
            <div class="vx-tm-active-mat-name">${this.escapeHtml(activeMat.name)}</div>
            <div class="vx-tm-active-mat-props">
              <span>Friction: <b>${activeMat.friction}</b></span>
              <span>Density: <b>${activeMat.density} g/cm³</b></span>
              <span>${activeMat.destructible ? 'Destructible' : 'Indestructible'}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Hotkey Reference Card -->
      <div class="vx-tm-card">
        <div class="vx-tm-card-title">
          <span>HOTKEYS &amp; SHORTCUTS</span>
        </div>
        <div class="vx-tm-hotkey-grid">
          <div><kbd>[</kbd> / <kbd>]</kbd> Resize Radius</div>
          <div><kbd>Alt</kbd> + Drag = Carve</div>
          <div><kbd>Shift</kbd> + Drag = Smooth</div>
          <div><kbd>Space</kbd> / RMB = Orbit</div>
          <div><kbd>Ctrl+Z</kbd> Delta Undo</div>
          <div><kbd>1</kbd>–<kbd>6</kbd> Select Tool</div>
        </div>
      </div>
    `;
  }

  private renderMaterialPalettePanel(
    activeMat: ReturnType<typeof getTerrainMaterial>,
    filteredMaterials: readonly ReturnType<typeof getTerrainMaterial>[]
  ): string {
    return `
      <!-- Selected Material Physical Telemetry -->
      <div class="vx-tm-card">
        <div class="vx-tm-card-title">
          <span>SELECTED 1-BYTE MATERIAL (#${String(activeMat.id).padStart(3, '0')})</span>
          <span class="vx-tm-mono">${activeMat.category.toUpperCase()}</span>
        </div>
        <div class="vx-tm-active-mat-box">
          <div class="vx-tm-active-mat-swatch" style="background:${activeMat.hex}">
            #${String(activeMat.id).padStart(3, '0')}
          </div>
          <div class="vx-tm-active-mat-info">
            <div class="vx-tm-active-mat-name">${this.escapeHtml(activeMat.name)}</div>
            <div class="vx-tm-active-mat-props">
              <span>Friction: <b>${activeMat.friction}</b></span>
              <span>Density: <b>${activeMat.density} g/cm³</b></span>
              <span>${activeMat.destructible ? 'Destructible' : 'Indestructible'}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Category Filter & Search -->
      <div class="vx-tm-card">
        <div class="vx-tm-card-title">
          <span>255 VOXEL MATERIAL PALETTE</span>
          <span class="vx-tm-mono" id="vx-tm-palette-count">${filteredMaterials.length} / 255</span>
        </div>

        <input type="text" class="vx-tm-search-input" id="vx-tm-mat-search" placeholder="Search 255 materials by name or ID (e.g. 45, Asphalt, Neon)..." value="${this.escapeHtml(
          this.paletteSearchQuery
        )}" />

        <div class="vx-tm-cat-chips">
          <button type="button" class="vx-tm-cat-chip ${
            this.selectedPaletteCategory === 'all' ? 'active' : ''
          }" data-tm-matcat="all">All (255)</button>
          ${TERRAIN_MATERIAL_CATEGORIES.map(
            (c) => `
            <button type="button" class="vx-tm-cat-chip ${
              this.selectedPaletteCategory === c.id ? 'active' : ''
            }" data-tm-matcat="${c.id}">
              <span class="vx-tm-cat-dot" style="background:${c.accentHex}"></span>
              ${this.escapeHtml(c.shortLabel)}
            </button>
          `
          ).join('')}
        </div>

        <div class="vx-tm-palette-scroll" id="vx-tm-palette-scroll">
          ${this.renderMaterialSwatchListHtml(filteredMaterials)}
        </div>
      </div>
    `;
  }

  private renderProceduralGeneratorPanel(): string {
    const cfg = this.generatorConfig;
    return `
      <div class="vx-tm-card">
        <div class="vx-tm-card-title">
          <span>PROCEDURAL SIMPLEX WORLD GENERATOR</span>
          <span class="vx-tm-mono">Pure Math</span>
        </div>

        <div class="vx-tm-field-row">
          <span class="vx-tm-label">World Seed</span>
          <div class="vx-tm-seed-group">
            <input type="number" class="vx-tm-num-input" id="vx-tm-seed-input" value="${
              cfg.seed
            }" />
            <button type="button" class="vx-tm-btn" id="vx-tm-btn-rand-seed">Randomize</button>
          </div>
        </div>

        <div class="vx-tm-field-row" style="margin-top:0.45rem;">
          <span class="vx-tm-label">Biome Preset</span>
        </div>
        <div class="vx-tm-grid-2">
          ${(
            [
              { id: 'rolling_hills', label: 'Rolling Hills' },
              { id: 'coastal_cliffs', label: 'Coastal Cliffs & Ocean' },
              { id: 'desert_canyon', label: 'Desert Canyon' },
              { id: 'proving_ground', label: 'Flat Proving Ground' },
            ] as const
          )
            .map(
              (b) => `
            <button type="button" class="vx-tm-seg-btn ${
              cfg.biome === b.id ? 'active' : ''
            }" data-tm-biome="${b.id}">
              ${b.label}
            </button>
          `
            )
            .join('')}
        </div>

        <div class="vx-tm-field-row" style="margin-top:0.5rem;">
          <span class="vx-tm-label">2D/3D Noise Frequency</span>
          <span class="vx-tm-val" id="vx-tm-lbl-freq">${cfg.frequency.toFixed(3)}</span>
        </div>
        <input type="range" class="vx-tm-slider" id="vx-tm-slider-freq" min="0.01" max="0.09" step="0.002" value="${
          cfg.frequency
        }" />

        <div class="vx-tm-field-row" style="margin-top:0.4rem;">
          <span class="vx-tm-label">Fractal Octaves</span>
          <span class="vx-tm-val" id="vx-tm-lbl-oct">${cfg.octaves}</span>
        </div>
        <input type="range" class="vx-tm-slider" id="vx-tm-slider-oct" min="1" max="6" step="1" value="${
          cfg.octaves
        }" />

        <div class="vx-tm-field-row" style="margin-top:0.4rem;">
          <span class="vx-tm-label">Relief Amplitude (vox)</span>
          <span class="vx-tm-val" id="vx-tm-lbl-amp">${cfg.amplitude} vox</span>
        </div>
        <input type="range" class="vx-tm-slider" id="vx-tm-slider-amp" min="2" max="24" step="1" value="${
          cfg.amplitude
        }" />

        <div class="vx-tm-field-row" style="margin-top:0.4rem;">
          <span class="vx-tm-label">3D Cave / Overhang Density</span>
          <span class="vx-tm-val" id="vx-tm-lbl-cave">${Math.round(
            cfg.caveIntensity * 100
          )}%</span>
        </div>
        <input type="range" class="vx-tm-slider" id="vx-tm-slider-cave" min="0" max="0.85" step="0.05" value="${
          cfg.caveIntensity
        }" />

        <div class="vx-tm-field-row" style="margin-top:0.4rem;">
          <span class="vx-tm-label">Sea Level Altitude (Y)</span>
          <span class="vx-tm-val" id="vx-tm-lbl-sea">Y = ${cfg.seaLevel}</span>
        </div>
        <input type="range" class="vx-tm-slider" id="vx-tm-slider-sea" min="0" max="16" step="1" value="${
          cfg.seaLevel
        }" />

        <div class="vx-tm-toggle-row" style="margin-top:0.55rem;">
          <span class="vx-tm-label">Structural Collapse (Flood-Fill)</span>
          <input type="checkbox" id="vx-tm-chk-collapse" ${
            cfg.structuralCollapse ? 'checked' : ''
          } />
        </div>

        <div class="vx-tm-toggle-row">
          <span class="vx-tm-label">Cosmic Horizon vs. World Bounds</span>
          <input type="checkbox" id="vx-tm-chk-horizon" ${
            cfg.cosmicHorizon ? 'checked' : ''
          } />
        </div>

        <div class="vx-tm-gen-actions">
          <button type="button" class="vx-tm-btn-amber-full" id="vx-tm-btn-generate">
            Generate Procedural Terrain (4ms Stream)
          </button>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    // Left Strip Pin Button
    this.container
      .querySelector<HTMLElement>('#vx-tm-pin-left')
      ?.addEventListener('click', () => {
        this.leftStripPinned = !this.leftStripPinned;
        this.render();
      });

    // Right Drawer Pin Toggle
    this.container
      .querySelector<HTMLElement>('#vx-tm-pin-right')
      ?.addEventListener('click', () => {
        this.rightDrawerPinned = !this.rightDrawerPinned;
        this.render();
      });

    // Inspector Section Tabs (Brush | 255 Materials | World Gen)
    this.container.querySelectorAll<HTMLElement>('[data-tm-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = btn.dataset.tmSec as 'brush' | 'palette' | 'generator';
        if (sec) {
          this.activeInspectorSection = sec;
          this.render();
        }
      });
    });

    // Tool Buttons (1..6)
    this.container.querySelectorAll<HTMLElement>('[data-tm-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const toolId = btn.dataset.tmTool as TerrainToolId;
        if (toolId) {
          this.brushSettings.tool = toolId;
          const def = TERRAIN_TOOLS.find((t) => t.id === toolId);
          this.setStatusText(`Active Tool: ${def ? def.label : toolId}`);
          this.syncWireframeCursor(this.lastHit);
          this.render();
        }
      });
    });

    // Mode Buttons (Add | Carve | Paint Surface | Replace ID)
    this.container.querySelectorAll<HTMLElement>('[data-tm-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.tmMode as BrushModeId;
        if (mode) {
          this.brushSettings.mode = mode;
          this.syncWireframeCursor(this.lastHit);
          this.render();
        }
      });
    });

    // Shape Buttons (Sphere | Cube | Cylinder)
    this.container.querySelectorAll<HTMLElement>('[data-tm-shape]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const shape = btn.dataset.tmShape as BrushShapeId;
        if (shape) {
          this.brushSettings.shape = shape;
          this.syncWireframeCursor(this.lastHit);
          this.render();
        }
      });
    });

    // Undo / Redo Buttons
    this.container
      .querySelector<HTMLElement>('#vx-tm-btn-undo')
      ?.addEventListener('click', () => this.performUndo());
    this.container
      .querySelector<HTMLElement>('#vx-tm-btn-redo')
      ?.addEventListener('click', () => this.performRedo());

    // Brush Sliders & Inputs
    this.container
      .querySelector<HTMLInputElement>('#vx-tm-slider-radius')
      ?.addEventListener('input', (e) => {
        const val = parseInt((e.target as HTMLInputElement).value, 10) || 1;
        this.brushSettings.radius = Math.max(1, Math.min(64, val));
        const lbl = this.container.querySelector<HTMLElement>('#vx-tm-lbl-radius');
        if (lbl) lbl.textContent = `${this.brushSettings.radius} vox`;
        this.syncWireframeCursor(this.lastHit);
      });

    this.container
      .querySelector<HTMLInputElement>('#vx-tm-slider-spacing')
      ?.addEventListener('input', (e) => {
        const val = parseFloat((e.target as HTMLInputElement).value) || 0.45;
        this.brushSettings.strokeSpacing = val;
        const lbl = this.container.querySelector<HTMLElement>('#vx-tm-lbl-spacing');
        if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
      });

    this.container
      .querySelector<HTMLInputElement>('#vx-tm-replace-id')
      ?.addEventListener('change', (e) => {
        const val = parseInt((e.target as HTMLInputElement).value, 10) || 1;
        this.brushSettings.replaceTargetId = Math.max(1, Math.min(255, val));
      });

    this.container
      .querySelector<HTMLInputElement>('#vx-tm-flatten-y')
      ?.addEventListener('change', (e) => {
        const val = parseInt((e.target as HTMLInputElement).value, 10);
        this.brushSettings.flattenTargetY = Number.isFinite(val) ? val : -1;
      });

    // 255 Material Palette Category & Search
    this.container.querySelectorAll<HTMLElement>('[data-tm-matcat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.tmMatcat as TerrainMaterialCategoryId | 'all';
        if (cat) {
          this.selectedPaletteCategory = cat;
          this.render();
        }
      });
    });

    const bindPaletteSwatches = () => {
      this.container.querySelectorAll<HTMLElement>('[data-tm-pickmat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = parseInt(btn.dataset.tmPickmat || '1', 10);
          this.brushSettings.materialId = Math.max(1, Math.min(255, id));
          const mat = getTerrainMaterial(this.brushSettings.materialId);
          this.setStatusText(
            `Selected Material #${String(mat.id).padStart(3, '0')} ${mat.name} (Friction ${
              mat.friction
            }, Density ${mat.density})`
          );
          this.render();
        });
      });
    };

    this.container
      .querySelector<HTMLInputElement>('#vx-tm-mat-search')
      ?.addEventListener('input', (e) => {
        this.paletteSearchQuery = (e.target as HTMLInputElement).value;
        const filtered = this.getFilteredMaterials();
        const countEl = this.container.querySelector<HTMLElement>('#vx-tm-palette-count');
        if (countEl) {
          countEl.textContent = `${filtered.length} / 255`;
        }
        const scrollEl = this.container.querySelector<HTMLElement>('#vx-tm-palette-scroll');
        if (scrollEl) {
          scrollEl.innerHTML = this.renderMaterialSwatchListHtml(filtered);
          bindPaletteSwatches();
        }
      });

    bindPaletteSwatches();

    // Procedural Generator Controls
    this.container
      .querySelector<HTMLInputElement>('#vx-tm-seed-input')
      ?.addEventListener('change', (e) => {
        this.generatorConfig.seed = parseInt((e.target as HTMLInputElement).value, 10) || 1337;
      });

    this.container
      .querySelector<HTMLElement>('#vx-tm-btn-rand-seed')
      ?.addEventListener('click', () => {
        this.generatorConfig.seed = Math.floor(1000 + Math.random() * 900000);
        this.render();
      });

    this.container.querySelectorAll<HTMLElement>('[data-tm-biome]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const biome = btn.dataset.tmBiome as TerrainBiomeId;
        if (biome) {
          this.generatorConfig.biome = biome;
          // Trigger immediate generation so user sees the biome preset take effect right away
          generateTerrainImmediate(this.host.world, this.generatorConfig, this.history);
          this.host.remeshDirtyChunks(true);
          this.setStatusText(
            `Generated Biome "${biome}" (Seed ${this.generatorConfig.seed}) into SoA VoxelWorld.`
          );
          this.render();
        }
      });
    });

    this.container
      .querySelector<HTMLInputElement>('#vx-tm-slider-freq')
      ?.addEventListener('input', (e) => {
        this.generatorConfig.frequency = parseFloat((e.target as HTMLInputElement).value) || 0.032;
        const lbl = this.container.querySelector<HTMLElement>('#vx-tm-lbl-freq');
        if (lbl) lbl.textContent = this.generatorConfig.frequency.toFixed(3);
      });

    this.container
      .querySelector<HTMLInputElement>('#vx-tm-slider-oct')
      ?.addEventListener('input', (e) => {
        this.generatorConfig.octaves = parseInt((e.target as HTMLInputElement).value, 10) || 4;
        const lbl = this.container.querySelector<HTMLElement>('#vx-tm-lbl-oct');
        if (lbl) lbl.textContent = String(this.generatorConfig.octaves);
      });

    this.container
      .querySelector<HTMLInputElement>('#vx-tm-slider-amp')
      ?.addEventListener('input', (e) => {
        this.generatorConfig.amplitude = parseInt((e.target as HTMLInputElement).value, 10) || 14;
        const lbl = this.container.querySelector<HTMLElement>('#vx-tm-lbl-amp');
        if (lbl) lbl.textContent = `${this.generatorConfig.amplitude} vox`;
      });

    this.container
      .querySelector<HTMLInputElement>('#vx-tm-slider-cave')
      ?.addEventListener('input', (e) => {
        this.generatorConfig.caveIntensity =
          parseFloat((e.target as HTMLInputElement).value) || 0;
        const lbl = this.container.querySelector<HTMLElement>('#vx-tm-lbl-cave');
        if (lbl) lbl.textContent = `${Math.round(this.generatorConfig.caveIntensity * 100)}%`;
      });

    this.container
      .querySelector<HTMLInputElement>('#vx-tm-slider-sea')
      ?.addEventListener('input', (e) => {
        this.generatorConfig.seaLevel = parseInt((e.target as HTMLInputElement).value, 10) || 5;
        const lbl = this.container.querySelector<HTMLElement>('#vx-tm-lbl-sea');
        if (lbl) lbl.textContent = `Y = ${this.generatorConfig.seaLevel}`;
      });

    this.container
      .querySelector<HTMLInputElement>('#vx-tm-chk-collapse')
      ?.addEventListener('change', (e) => {
        const checked = (e.target as HTMLInputElement).checked;
        this.generatorConfig.structuralCollapse = checked;
        this.brushSettings.structuralCollapse = checked;
      });

    this.container
      .querySelector<HTMLInputElement>('#vx-tm-chk-horizon')
      ?.addEventListener('change', (e) => {
        const checked = (e.target as HTMLInputElement).checked;
        this.generatorConfig.cosmicHorizon = checked;
        if (this.host.setCosmicHorizonMode) {
          this.host.setCosmicHorizonMode(checked);
        }
      });

    this.container
      .querySelector<HTMLElement>('#vx-tm-btn-generate')
      ?.addEventListener('click', () => {
        this.history.beginStroke(`Stream ${this.generatorConfig.biome}`);
        this.chunkStreamer.startStreaming(this.host.world, this.generatorConfig);
        this.tickTimeSlicedGeneration();
        this.history.commitStroke();
      });
  }
}
