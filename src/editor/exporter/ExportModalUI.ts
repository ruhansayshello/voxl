/**
 * ExportModalUI.ts — Zero-Dependency Smart Dependency-Pruning Export Modal UI
 *
 * Displays live byte-size breakdown telemetry ("Engine Kernel · Active Behaviors · Shaders ·
 * Compressed Voxels -> Total Game Size (Saved XX%!)"), Included vs Pruned micro-slice audit,
 * Mode A ("Download Standalone .html"), and Mode B ("Copy Playable #play=... Link").
 */

import type { VoxelWorld } from '../../engine/world/VoxelWorld';
import type { VoxlGameEntity, VoxlGameProject } from '../../engine/maker/SceneRuntime';
import type { BlockWorkspaceGraph } from '../blocks/BlockRegistry';
import { compileWorkspaceToJIT } from '../blocks/BlockCompiler';
import type { VoxelEntityAsset } from '../entity/VoxelEntityModel';
import { packGameAssetsBinary, PackedBinaryBundle } from './BinaryAssetPacker';
import {
  ALL_POSTFX_SHADERS,
  CompiledScratchExportUnit,
  PostFxShaderId,
  RenderExportSettings,
  RequiredFeatureSet,
  scanProjectDependencies,
} from './FeatureDependencyScanner';
import {
  loadRuntimeSliceManifest,
  RuntimeSliceManifest,
} from './ModularRuntimeManifest';
import {
  assembleStandaloneHtml,
  buildShareableUrlHash,
  ShareableUrlHashResult,
  StandaloneHtmlResult,
} from './SmartHtmlAssembler';
import {
  ProjectValidationReport,
  repairMissingAssets,
  validateProject,
} from '../../engine/maker/ProjectReliability';

export interface ExportHostAdapter {
  getProjectName(): string;
  getWorld(): VoxelWorld;
  getPalette(): Record<number, number>;
  getGameProject(): VoxlGameProject;
  getEntityAssets(): VoxelEntityAsset[];
  getScratchGraphs(): Record<string, BlockWorkspaceGraph>;
  getDefaultRenderSettings(): RenderExportSettings;
  onStatusMessage?(msg: string): void;
}

function fmtKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class ExportModalUI {
  private readonly host: ExportHostAdapter;
  private readonly root: HTMLElement;
  private open = false;
  private loading = false;
  private errorText = '';
  private noticeText = '';

  private settings: RenderExportSettings;
  private manifest: RuntimeSliceManifest | null = null;
  private featureSet: RequiredFeatureSet | null = null;
  private bundle: PackedBinaryBundle | null = null;
  private htmlResult: StandaloneHtmlResult | null = null;
  private hashResult: ShareableUrlHashResult | null = null;
  private validationReport: ProjectValidationReport | null = null;

  constructor(host: ExportHostAdapter) {
    this.host = host;
    this.settings = { ...host.getDefaultRenderSettings() };
    this.root = document.createElement('div');
    this.root.className = 'vx-exp-root';
    document.body.appendChild(this.root);
  }

  public destroy(): void {
    this.root.remove();
  }

  public async show(): Promise<void> {
    this.open = true;
    this.settings = { ...this.host.getDefaultRenderSettings() };
    this.noticeText = '';
    this.errorText = '';
    await this.rebuildExportAnalysis();
  }

  public close(): void {
    this.open = false;
    this.root.innerHTML = '';
  }

  private compileAllScratchUnits(
    graphs: Record<string, BlockWorkspaceGraph>
  ): CompiledScratchExportUnit[] {
    const units: CompiledScratchExportUnit[] = [];
    for (const [entityId, graph] of Object.entries(graphs)) {
      const prog = compileWorkspaceToJIT(graph);
      const onStartCode = prog.onStartHandlers.map((h) => h.bodySource);
      const onTickCode = prog.onTickHandlers.map((h) => h.bodySource);
      const onKeyCode: Record<string, string[]> = {};
      for (const [k, list] of prog.onKeyPressedHandlers.entries()) {
        onKeyCode[k] = list.map((h) => h.bodySource);
      }
      const onCollideCode: Record<string, string[]> = {};
      for (const [vid, list] of prog.onCollideTagHandlers.entries()) {
        onCollideCode[String(vid)] = list.map((h) => h.bodySource);
      }
      units.push({ entityId, onStartCode, onTickCode, onKeyCode, onCollideCode });
    }
    return units;
  }

  public async rebuildExportAnalysis(): Promise<void> {
    const isInitial = !this.htmlResult;
    if (isInitial) {
      this.loading = true;
      this.render();
    }
    this.errorText = '';

    try {
      if (!this.manifest) {
        this.manifest = await loadRuntimeSliceManifest();
      }

      const gameProject = this.host.getGameProject();
      const entityAssets = this.host.getEntityAssets();
      const scratchGraphs = this.host.getScratchGraphs();
      const compiledScratch = this.compileAllScratchUnits(scratchGraphs);

      // 0. Pre-Export Project Validation (missing assets, broken Scratch refs, playability)
      this.validationReport = validateProject({
        project: gameProject,
        blockGraphs: scratchGraphs,
      });

      // 1. Static Dependency Pruning Scan
      this.featureSet = scanProjectDependencies({
        projectName: this.host.getProjectName(),
        renderSettings: this.settings,
        gameProject,
        entities: gameProject.entities as VoxlGameEntity[],
        entityAssets,
        scratchGraphs,
        compiledScratch,
      });

      // 2. Pack VoxelWorld Chunks + Entities + Pre-Transpiled Scratch JS with native CompressionStream('deflate-raw')
      this.bundle = await packGameAssetsBinary({
        title: this.host.getProjectName(),
        featureBitmask: this.featureSet.bitmask,
        shaders: this.featureSet.shaders,
        renderSettings: this.settings,
        world: this.host.getWorld(),
        palette: this.host.getPalette(),
        entities: gameProject.entities,
        entityAssets,
        compiledScratch,
      });

      // 3. Assemble Pruned Single-File Offline HTML (Mode A)
      this.htmlResult = assembleStandaloneHtml({
        title: this.host.getProjectName(),
        featureSet: this.featureSet,
        manifest: this.manifest,
        bundle: this.bundle,
      });

      // 4. Build Serverless #play=... URL Hash (Mode B)
      this.hashResult = buildShareableUrlHash(this.featureSet.bitmask, this.bundle);
    } catch (err) {
      this.errorText = (err as Error).message || 'Export analysis failed.';
    } finally {
      this.loading = false;
      this.render();
    }
  }

  private render(): void {
    if (!this.open) {
      this.root.innerHTML = '';
      return;
    }

    const bd = this.htmlResult?.breakdown;
    const includedAudit = this.featureSet?.audit.filter((a) => a.included) || [];
    const prunedAudit = this.featureSet?.audit.filter((a) => !a.included) || [];
    const hashPct = this.hashResult
      ? Math.min(100, Math.round((this.hashResult.payloadBytes / this.hashResult.limitBytes) * 100))
      : 0;

    this.root.innerHTML = `
      <div class="vx-exp-backdrop" id="vx-exp-backdrop">
        <div class="vx-exp-modal" role="dialog" aria-label="Smart Dependency-Pruning Exporter">
          <div class="vx-exp-header">
            <div class="vx-exp-title-group">
              <span class="vx-exp-badge">ZERO-SERVER TREE-SHAKER</span>
              <strong>SMART DEPENDENCY-PRUNING EXPORTER</strong>
            </div>
            <button type="button" class="vx-exp-close-btn" id="vx-exp-close">Close</button>
          </div>

          <div class="vx-exp-body">
            ${
              this.errorText
                ? `<div class="vx-exp-error">${escapeHtml(this.errorText)}</div>`
                : ''
            }
            ${
              this.validationReport
                ? `
              <div class="vx-exp-validation ${
                this.validationReport.errorCount > 0
                  ? 'has-error'
                  : this.validationReport.warningCount > 0
                    ? 'has-warn'
                    : 'passed'
              }">
                <div class="vx-exp-val-head">
                  <strong>${
                    this.validationReport.errorCount > 0
                      ? `Pre-Export Validation: ${this.validationReport.errorCount} error(s) found`
                      : this.validationReport.warningCount > 0
                        ? `Pre-Export Validation: Passed with ${this.validationReport.warningCount} warning(s)`
                        : 'Pre-Export Validation Passed — All assets & scripts verified'
                  }</strong>
                  ${
                    this.validationReport.missingModelIds.length > 0
                      ? `<button type="button" class="vx-bws-btn vx-bws-btn-amber" id="vx-exp-autofix">Auto-Repair Missing Assets</button>`
                      : ''
                  }
                </div>
                ${
                  this.validationReport.issues.length > 0
                    ? `<ul class="vx-exp-val-list">${this.validationReport.issues
                        .slice(0, 4)
                        .map(
                          (i) =>
                            `<li><b>[${i.severity.toUpperCase()}]</b> ${escapeHtml(i.title)} — ${escapeHtml(i.detail)}</li>`
                        )
                        .join('')}</ul>`
                    : ''
                }
              </div>
            `
                : ''
            }
            ${
              this.loading || !bd || !this.featureSet || !this.bundle || !this.hashResult
                ? `<div class="vx-exp-loading">Scanning project dependency graph &amp; compressing voxels with native deflate-raw...</div>`
                : `
              <!-- LIVE SIZE BREAKDOWN TELEMETRY HERO -->
              <div class="vx-exp-hero-banner">
                <div class="vx-exp-hero-top">
                  <div>
                    <div class="vx-exp-hero-label">TOTAL STANDALONE GAME SIZE</div>
                    <div class="vx-exp-hero-size">${fmtKb(bd.totalHtmlBytes)}</div>
                  </div>
                  <div class="vx-exp-saved-pill">SAVED ${bd.savedPercent}% vs UNPRUNED (${fmtKb(bd.unprunedBaselineBytes)})</div>
                </div>
                <div class="vx-exp-summary-line" id="vx-exp-summary-line">${escapeHtml(bd.summaryLine)}</div>

                <div class="vx-exp-metrics-grid">
                  <div class="vx-exp-metric-box">
                    <span>Engine Kernel</span>
                    <strong>${fmtKb(bd.kernelBytes + bd.rendererBytes)}</strong>
                  </div>
                  <div class="vx-exp-metric-box">
                    <span>Active Behaviors</span>
                    <strong>${fmtKb(bd.behaviorsBytes + bd.logicBytes)}</strong>
                  </div>
                  <div class="vx-exp-metric-box">
                    <span>Shaders &amp; Post-FX</span>
                    <strong>${fmtKb(bd.shadersBytes)}</strong>
                  </div>
                  <div class="vx-exp-metric-box">
                    <span>Voxel Solvers</span>
                    <strong>${fmtKb(bd.solversBytes)}</strong>
                  </div>
                  <div class="vx-exp-metric-box">
                    <span>Compressed Voxels</span>
                    <strong>${fmtKb(bd.compressedPayloadBytes)}</strong>
                  </div>
                </div>
              </div>

              <!-- INTERACTIVE BUILD FEATURE TOGGLES (RE-RUNS STATIC TREE-SHAKER LIVE) -->
              <div class="vx-exp-options-row">
                <label class="vx-exp-opt-toggle">
                  <input type="checkbox" id="vx-exp-opt-webgpu" ${this.settings.webgpuEnabled ? 'checked' : ''} />
                  <span>WebGPU</span>
                </label>
                <label class="vx-exp-opt-toggle">
                  <input type="checkbox" id="vx-exp-opt-potato" ${this.settings.potatoAutoFps ? 'checked' : ''} />
                  <span>Potato Auto-FPS</span>
                </label>
                <label class="vx-exp-opt-toggle">
                  <input type="checkbox" id="vx-exp-opt-ortho" ${this.settings.cameraProjection === 'ortho' ? 'checked' : ''} />
                  <span>Ortho Camera</span>
                </label>
                <label class="vx-exp-opt-toggle">
                  <input type="checkbox" id="vx-exp-opt-flood" ${this.settings.terrainFloodFillCollapse ? 'checked' : ''} />
                  <span>Flood-Fill Collapse</span>
                </label>
                <label class="vx-exp-opt-select">
                  <span>ShaderPass:</span>
                  <select id="vx-exp-opt-shader">
                    <option value="">None (Strip Composer)</option>
                    ${ALL_POSTFX_SHADERS.map(
                      (s) =>
                        `<option value="${s}" ${
                          this.settings.activeShaders[0] === s ? 'selected' : ''
                        }>${s}</option>`
                    ).join('')}
                  </select>
                </label>
              </div>

              <!-- INCLUDED VS PRUNED MICRO-SLICE AUDIT -->
              <div class="vx-exp-audit-grid">
                <div class="vx-exp-audit-col">
                  <div class="vx-exp-audit-head included">
                    <span>INCLUDED SLICES (${includedAudit.length})</span>
                    <span class="vx-exp-mono">Bitmask 0x${this.featureSet.bitmask.toString(16).toUpperCase()}</span>
                  </div>
                  <div class="vx-exp-audit-list">
                    ${includedAudit
                      .map((item) => {
                        const sz = this.manifest?.slices[item.id]?.bytes || 0;
                        return `
                          <div class="vx-exp-slice-row included">
                            <div class="vx-exp-slice-top">
                              <strong>${escapeHtml(item.label)}</strong>
                              <span class="vx-exp-mono amber">${fmtKb(sz)}</span>
                            </div>
                            <small>${escapeHtml(item.reason)}</small>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>
                </div>

                <div class="vx-exp-audit-col">
                  <div class="vx-exp-audit-head pruned">
                    <span>PRUNED / STRIPPED (${prunedAudit.length})</span>
                    <span class="vx-exp-mono">0.0 KB Shipped</span>
                  </div>
                  <div class="vx-exp-audit-list">
                    ${prunedAudit
                      .map(
                        (item) => `
                          <div class="vx-exp-slice-row pruned">
                            <div class="vx-exp-slice-top">
                              <strong>${escapeHtml(item.label)}</strong>
                              <span class="vx-exp-mono">0 B</span>
                            </div>
                            <small>${escapeHtml(item.reason)}</small>
                          </div>
                        `
                      )
                      .join('')}
                  </div>
                </div>
              </div>

              <!-- MODE B: SERVERLESS #play=... URL BUDGET BAR -->
              <div class="vx-exp-hash-card">
                <div class="vx-exp-hash-head">
                  <span>MODE B · SERVERLESS <code>#play=...</code> SHAREABLE URL</span>
                  <span class="vx-exp-mono ${this.hashResult.eligible ? 'emerald' : 'amber'}">
                    ${fmtKb(this.hashResult.payloadBytes)} / 24.0 KB (${
                      this.hashResult.eligible ? 'INSTANT LINK READY' : 'OVER 24 KB — USE HTML EXPORT'
                    })
                  </span>
                </div>
                <div class="vx-exp-budget-track">
                  <div class="vx-exp-budget-fill ${
                    this.hashResult.eligible ? 'ok' : 'over'
                  }" style="width:${hashPct}%;"></div>
                </div>
              </div>
              ${this.noticeText ? `<div class="vx-exp-notice">${escapeHtml(this.noticeText)}</div>` : ''}
            `
            }
          </div>

          <div class="vx-exp-footer">
            <div class="vx-exp-footer-meta">
              ${
                this.bundle
                  ? `${this.bundle.chunkCount} RLE chunks · ${this.bundle.solidVoxelCount.toLocaleString()} solid voxels · native deflate-raw`
                  : '100% client-side browser build'
              }
            </div>
            <div class="vx-exp-footer-actions">
              <button type="button" class="vx-exp-btn" id="vx-exp-copy-link" ${
                this.hashResult?.eligible ? '' : 'disabled'
              }>Copy Playable URL</button>
              <button type="button" class="vx-exp-btn" id="vx-exp-launch-hash" ${
                this.hashResult?.eligible ? '' : 'disabled'
              }>Launch #play= Player</button>
              <button type="button" class="vx-exp-btn-primary" id="vx-exp-download-html" ${
                this.htmlResult ? '' : 'disabled'
              }>Export Standalone .html</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.root.querySelector('#vx-exp-close')?.addEventListener('click', () => this.close());
    this.root.querySelector('#vx-exp-autofix')?.addEventListener('click', () => {
      const res = repairMissingAssets(this.host.getGameProject());
      this.noticeText =
        res.repairedCount > 0
          ? `Auto-repaired ${res.repairedCount} missing asset(s). Re-validating export...`
          : 'No assets needed repair.';
      this.host.onStatusMessage?.(this.noticeText);
      void this.rebuildExportAnalysis();
    });
    this.root.querySelector('#vx-exp-backdrop')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement)?.id === 'vx-exp-backdrop') this.close();
    });

    this.root.querySelector<HTMLInputElement>('#vx-exp-opt-webgpu')?.addEventListener('change', (e) => {
      this.settings.webgpuEnabled = (e.target as HTMLInputElement).checked;
      void this.rebuildExportAnalysis();
    });
    this.root.querySelector<HTMLInputElement>('#vx-exp-opt-potato')?.addEventListener('change', (e) => {
      this.settings.potatoAutoFps = (e.target as HTMLInputElement).checked;
      void this.rebuildExportAnalysis();
    });
    this.root.querySelector<HTMLInputElement>('#vx-exp-opt-ortho')?.addEventListener('change', (e) => {
      this.settings.cameraProjection = (e.target as HTMLInputElement).checked
        ? 'ortho'
        : 'perspective';
      void this.rebuildExportAnalysis();
    });
    this.root.querySelector<HTMLInputElement>('#vx-exp-opt-flood')?.addEventListener('change', (e) => {
      this.settings.terrainFloodFillCollapse = (e.target as HTMLInputElement).checked;
      void this.rebuildExportAnalysis();
    });
    this.root.querySelector<HTMLSelectElement>('#vx-exp-opt-shader')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value as PostFxShaderId | '';
      this.settings.activeShaders = val ? [val] : [];
      void this.rebuildExportAnalysis();
    });

    // Mode A: Download Single-File Offline HTML
    this.root.querySelector('#vx-exp-download-html')?.addEventListener('click', () => {
      if (!this.htmlResult) return;
      const blob = new Blob([this.htmlResult.html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = this.htmlResult.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.noticeText = `Downloaded offline standalone game "${this.htmlResult.fileName}" (${fmtKb(
        this.htmlResult.breakdown.totalHtmlBytes
      )}, saved ${this.htmlResult.breakdown.savedPercent}%)!`;
      this.host.onStatusMessage?.(this.noticeText);
      this.render();
    });

    // Mode B: Copy Serverless #play=... URL
    this.root.querySelector('#vx-exp-copy-link')?.addEventListener('click', async () => {
      if (!this.hashResult?.eligible) return;
      try {
        await navigator.clipboard?.writeText(this.hashResult.fullUrl);
        this.noticeText = `Copied serverless #play=... URL (${fmtKb(
          this.hashResult.payloadBytes
        )}) to clipboard!`;
      } catch {
        this.noticeText = `Serverless URL ready (${this.hashResult.urlHash.length} chars) — click "Launch #play= Player" to test live!`;
      }
      this.host.onStatusMessage?.(this.noticeText);
      this.render();
    });

    // Launch Serverless #play=... Player right in current tab
    this.root.querySelector('#vx-exp-launch-hash')?.addEventListener('click', () => {
      if (!this.hashResult?.eligible) return;
      window.location.hash = this.hashResult.urlHash;
      window.location.reload();
    });
  }
}
