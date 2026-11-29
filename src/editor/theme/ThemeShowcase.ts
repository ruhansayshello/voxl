/**
 * ThemeShowcase.ts — Standalone Visual Verification Harness for VOXL STUDIO Design System
 *
 * Renders every token swatch, spinning conic-border CTA button, interactive VoxUI widget,
 * GPU HoverDock rail (`left`, `right`, `bottom`), and all 9 matte dark-charcoal Scratch
 * block categories across all 5 SVG puzzle shapes side-by-side.
 */

import {
  buildBooleanHexSvgPath,
  buildCBlockSvgPath,
  buildHatSvgPath,
  buildReporterPillSvgPath,
  buildStackSvgPath,
} from '../blocks/BlockWorkspace';
import {
  BLOCK_CATEGORY_LIST,
  BLOCK_SURFACE,
  BlockCategoryId,
  buildCategoryAccentBarSvg,
  buildRecessedSocketMarkup,
  buildSnapGhostPathMarkup,
  buildThemedBlockPathMarkup,
} from './BlockTheme';
import {
  createActionBtn,
  createHoverDock,
  createNumberScrubber,
  createSlider,
  createTelemetryStrip,
  createToggle,
  VOX_ICONS,
} from './VoxUI';

export interface ThemeShowcaseOptions {
  onBackToStudio?: () => void;
}

interface SampleBlockCardSpec {
  category: BlockCategoryId;
  shape: 'HAT' | 'STACK' | 'C_BLOCK' | 'REPORTER' | 'BOOLEAN';
  label: string;
  socketText?: string;
}

const SAMPLE_BLOCKS: readonly SampleBlockCardSpec[] = [
  { category: 'events', shape: 'HAT', label: 'When Key [Space] Pressed' },
  { category: 'voxel', shape: 'STACK', label: 'Carve Voxel Sphere radius', socketText: '4' },
  { category: 'physics', shape: 'STACK', label: 'Apply Upward Impulse vy', socketText: '14' },
  { category: 'motion', shape: 'STACK', label: 'Surge Rig Forward speed', socketText: '18' },
  { category: 'sensing', shape: 'BOOLEAN', label: 'Raycast Hits Voxel < 12m ?' },
  { category: 'control', shape: 'C_BLOCK', label: 'If <Key W Down?> then' },
  { category: 'looks', shape: 'STACK', label: 'Set Shader Preset', socketText: 'Comic' },
  { category: 'operators', shape: 'REPORTER', label: '(Entity Y + 2.5)' },
  { category: 'variables', shape: 'STACK', label: 'Change [score] by', socketText: '10' },
];

const CORE_SWATCHES = [
  { token: '--vx-bg-canvas', hex: '#121417', role: 'Workspace Canvas' },
  { token: '--vx-bg-panel', hex: '#1a1d24', role: 'Floating Panels' },
  { token: '--vx-bg-elevated', hex: '#222630', role: 'Widgets & Inputs' },
  { token: '--vx-border-subtle', hex: '#2a2f3a', role: '1px Iron Borders' },
  { token: '--vx-accent-amber', hex: '#f59e0b', role: 'Industrial Amber' },
];

function renderSampleBlockSvg(spec: SampleBlockCardSpec): string {
  const w = 264;
  if (spec.shape === 'HAT') {
    const h = 38;
    const d = buildHatSvgPath(w, h);
    return `
      <svg width="${w + 4}" height="${h + 10}" viewBox="-2 -2 ${w + 4} ${h + 10}" role="img" aria-label="${spec.label}">
        ${buildThemedBlockPathMarkup(d, spec.category, { className: 'vx-bws-block-path' })}
        ${buildCategoryAccentBarSvg(spec.category, 6, 15, h - 18)}
        <text x="16" y="27" fill="${BLOCK_SURFACE.textPrimary}" font-size="11.5" font-weight="700" font-family="system-ui, sans-serif">${spec.label}</text>
      </svg>
    `;
  }
  if (spec.shape === 'C_BLOCK') {
    const d = buildCBlockSvgPath(w, 34, 24, false, 0);
    const hexD = buildBooleanHexSvgPath(112, 20);
    return `
      <svg width="${w + 4}" height="82" viewBox="-2 -2 ${w + 4} 82" role="img" aria-label="${spec.label}">
        ${buildThemedBlockPathMarkup(d, spec.category, { className: 'vx-bws-block-path' })}
        ${buildCategoryAccentBarSvg(spec.category, 5, 8, 22)}
        <text x="15" y="22" fill="${BLOCK_SURFACE.textPrimary}" font-size="11.5" font-weight="700" font-family="system-ui, sans-serif">If</text>
        <g transform="translate(32, 7)">
          ${buildRecessedSocketMarkup(hexD)}
          <text x="14" y="13.5" fill="${BLOCK_SURFACE.textMuted}" font-size="10" font-family="ui-monospace, monospace">Key [W] Down?</text>
        </g>
        <text x="152" y="22" fill="${BLOCK_SURFACE.textPrimary}" font-size="11.5" font-weight="700" font-family="system-ui, sans-serif">then</text>
        <g transform="translate(20, 36)">
          ${buildSnapGhostPathMarkup(buildStackSvgPath(220, 22))}
          <text x="14" y="15" fill="#f59e0b" font-size="10" font-weight="700" font-family="ui-monospace, monospace">Magnetic Snap Preview (1.5px flat)</text>
        </g>
      </svg>
    `;
  }
  if (spec.shape === 'BOOLEAN') {
    const h = 28;
    const d = buildBooleanHexSvgPath(w - 16, h);
    return `
      <svg width="${w + 4}" height="${h + 6}" viewBox="-2 -2 ${w + 4} ${h + 6}" role="img" aria-label="${spec.label}">
        ${buildThemedBlockPathMarkup(d, spec.category, { className: 'vx-bws-block-path' })}
        <text x="20" y="18" fill="${BLOCK_SURFACE.textPrimary}" font-size="11" font-weight="700" font-family="system-ui, sans-serif">${spec.label}</text>
      </svg>
    `;
  }
  if (spec.shape === 'REPORTER') {
    const h = 28;
    const d = buildReporterPillSvgPath(w - 30, h);
    return `
      <svg width="${w + 4}" height="${h + 6}" viewBox="-2 -2 ${w + 4} ${h + 6}" role="img" aria-label="${spec.label}">
        ${buildThemedBlockPathMarkup(d, spec.category, { className: 'vx-bws-block-path' })}
        <text x="16" y="18" fill="${BLOCK_SURFACE.textPrimary}" font-size="11" font-weight="700" font-family="ui-monospace, monospace">${spec.label}</text>
      </svg>
    `;
  }

  // STACK block with recessed dark socket
  const h = 34;
  const d = buildStackSvgPath(w, h);
  const pillD = buildReporterPillSvgPath(54, 20);
  return `
    <svg width="${w + 4}" height="${h + 10}" viewBox="-2 -2 ${w + 4} ${h + 10}" role="img" aria-label="${spec.label}">
      ${buildThemedBlockPathMarkup(d, spec.category, { className: 'vx-bws-block-path' })}
      ${buildCategoryAccentBarSvg(spec.category, 5, 7, h - 14)}
      <text x="15" y="21" fill="${BLOCK_SURFACE.textPrimary}" font-size="11.5" font-weight="700" font-family="system-ui, sans-serif">${spec.label}</text>
      ${
        spec.socketText
          ? `<g transform="translate(${w - 64}, 7)">
              ${buildRecessedSocketMarkup(pillD)}
              <text x="27" y="13.5" text-anchor="middle" fill="${BLOCK_SURFACE.textPrimary}" font-size="10.5" font-weight="700" font-family="ui-monospace, monospace">${spec.socketText}</text>
            </g>`
          : ''
      }
    </svg>
  `;
}

/**
 * Mounts the standalone VOXL STUDIO Central Design System & Theme Showcase into `container`.
 * Returns a cleanup callback that destroys all interactive widget handles cleanly.
 */
export function mountThemeShowcase(
  container: HTMLElement,
  opts?: ThemeShowcaseOptions
): () => void {
  const cleanups: Array<() => void> = [];

  const page = document.createElement('div');
  page.className = 'vx-sc-page';

  // --- Top Navigation Bar ---
  const topbar = document.createElement('header');
  topbar.className = 'vx-sc-topbar';

  const brand = document.createElement('div');
  brand.className = 'vx-sc-brand';
  brand.innerHTML = `<span class="vx-sc-brand-accent">VOXL STUDIO</span><span>CENTRAL DESIGN SYSTEM</span>`;

  const telemetry = createTelemetryStrip({
    fps: 60,
    drawCalls: 14,
    voxels: 31169,
    ramMb: 42.4,
  });
  cleanups.push(() => telemetry.destroy());

  const topActions = document.createElement('div');
  topActions.className = 'vx-sc-topbar-actions';

  const backBtn = createActionBtn({
    label: 'Return to Studio',
    onClick: () => {
      if (opts?.onBackToStudio) {
        opts.onBackToStudio();
      } else {
        const u = new URL(window.location.href);
        u.searchParams.delete('showcase');
        window.location.href = u.toString();
      }
    },
  });
  cleanups.push(() => backBtn.destroy());
  topActions.appendChild(backBtn.el);

  topbar.appendChild(brand);
  topbar.appendChild(telemetry.el);
  topbar.appendChild(topActions);
  page.appendChild(topbar);

  // --- Main Content ---
  const main = document.createElement('main');
  main.className = 'vx-sc-main';

  // SECTION 1: Color Tokens + Spinning Conic-Border CTAs (2-column balanced grid)
  const topRow = document.createElement('div');
  topRow.className = 'vx-sc-grid-2';

  // Left Card: Core Studio Color Tokens
  const tokenSection = document.createElement('section');
  tokenSection.className = 'vx-sc-section';
  tokenSection.innerHTML = `
    <div class="vx-sc-section-head">
      <h2 class="vx-sc-section-title">Core Studio Color Tokens</h2>
      <span class="vx-sc-section-sub">Root CSS Custom Properties</span>
    </div>
    <div class="vx-sc-swatch-grid">
      ${CORE_SWATCHES.map(
        (s) => `
        <div class="vx-sc-swatch">
          <div class="vx-sc-swatch-chip" style="background-color: var(${s.token});"></div>
          <span class="vx-sc-swatch-name">${s.role}</span>
          <span class="vx-sc-swatch-hex">${s.hex}</span>
        </div>
      `
      ).join('')}
    </div>
    <div class="vx-sc-live-readout">
      Sans UI: system-ui · Numeric Monospace: <span style="color:var(--vx-accent-amber)">60 FPS · 14.0 ms · [31.5, 12.0, 39.5]</span>
    </div>
  `;

  // Right Card: High-Priority Action Buttons (Spinning Conic Border vs Flat)
  const ctaSection = document.createElement('section');
  ctaSection.className = 'vx-sc-section';
  ctaSection.innerHTML = `
    <div class="vx-sc-section-head">
      <h2 class="vx-sc-section-title">Primary Spinning-Border CTAs</h2>
      <span class="vx-sc-section-sub">Native @property conic-gradient · 3.5s linear · zero reflow</span>
    </div>
  `;

  const ctaStatus = document.createElement('div');
  ctaStatus.className = 'vx-sc-live-readout';
  ctaStatus.id = 'vx-sc-cta-status';
  ctaStatus.textContent = 'Beam state: ACTIVE (3.5s GPU sweep · pauses automatically when data-playing="true")';

  const primaryRow = document.createElement('div');
  primaryRow.className = 'vx-sc-cta-row';

  const playBtn = createActionBtn({
    label: 'PLAY LEVEL',
    iconSvg: VOX_ICONS.play,
    primarySpinBorder: true,
    amberTint: true,
    onClick: () => {
      ctaStatus.textContent = 'Triggered PLAY LEVEL — primary spinning conic border CTA clicked.';
    },
  });
  const exportBtn = createActionBtn({
    label: 'EXPORT GAME',
    iconSvg: VOX_ICONS.export,
    primarySpinBorder: true,
    onClick: () => {
      ctaStatus.textContent = 'Triggered EXPORT GAME — smart dependency-pruning HTML exporter CTA.';
    },
  });
  const compileBtn = createActionBtn({
    label: 'COMPILE & RUN',
    iconSvg: VOX_ICONS.compile,
    primarySpinBorder: true,
    onClick: () => {
      ctaStatus.textContent = 'Triggered COMPILE & RUN — zero-overhead Scratch JIT transpiler CTA.';
    },
  });
  const flatSecondary = createActionBtn({
    label: 'Reset Camera',
    onClick: () => {
      ctaStatus.textContent = 'Triggered standard flat #222630 secondary action button.';
    },
  });
  cleanups.push(
    () => playBtn.destroy(),
    () => exportBtn.destroy(),
    () => compileBtn.destroy(),
    () => flatSecondary.destroy()
  );
  primaryRow.appendChild(playBtn.el);
  primaryRow.appendChild(exportBtn.el);
  primaryRow.appendChild(compileBtn.el);
  primaryRow.appendChild(flatSecondary.el);

  const playModeToggle = createToggle({
    label: 'Simulate Fullscreen Gameplay (sets data-playing="true" to pause GPU border sweep)',
    checked: document.documentElement.dataset.playing === 'true',
    onChange: (playing) => {
      document.documentElement.dataset.playing = playing ? 'true' : 'false';
      ctaStatus.textContent = playing
        ? 'Beam state: PAUSED (data-playing="true" — zero GPU border animation during gameplay)'
        : 'Beam state: ACTIVE (3.5s GPU sweep · pauses automatically when data-playing="true")';
    },
  });
  cleanups.push(() => {
    document.documentElement.dataset.playing = 'false';
    playModeToggle.destroy();
  });

  ctaSection.appendChild(primaryRow);
  ctaSection.appendChild(playModeToggle.el);
  ctaSection.appendChild(ctaStatus);

  topRow.appendChild(tokenSection);
  topRow.appendChild(ctaSection);
  main.appendChild(topRow);

  // SECTION 2: Interactive VoxUI Widget Kit + Live HoverDock Arena
  const midRow = document.createElement('div');
  midRow.className = 'vx-sc-grid-2';

  const widgetSection = document.createElement('section');
  widgetSection.className = 'vx-sc-section';
  widgetSection.innerHTML = `
    <div class="vx-sc-section-head">
      <h2 class="vx-sc-section-title">VoxUI Tactile Widget Kit</h2>
      <span class="vx-sc-section-sub">Zero-GC sliders, switches &amp; Blender-style drag scrubbers</span>
    </div>
  `;

  const widgetCol = document.createElement('div');
  widgetCol.className = 'vx-sc-widgets-col';

  const widgetReadout = document.createElement('div');
  widgetReadout.className = 'vx-sc-live-readout';
  widgetReadout.id = 'vx-sc-widget-readout';

  let brushRadius = 4.0;
  let suspensionStiff = 18.5;
  let floodFillEnabled = true;

  const updateReadout = () => {
    widgetReadout.textContent = `Brush Radius: ${brushRadius.toFixed(1)} vox · Suspension: ${suspensionStiff.toFixed(1)} kN/m · Flood-Fill Collapse: ${floodFillEnabled ? 'ON' : 'OFF'}`;
    telemetry.update({
      voxels: Math.round(31169 + brushRadius * 420),
      drawCalls: Math.round(10 + suspensionStiff * 0.25),
    });
  };

  const radiusSlider = createSlider({
    label: 'Voxel Brush Radius',
    min: 1,
    max: 16,
    step: 0.5,
    value: brushRadius,
    unit: 'vox',
    onChange: (v) => {
      brushRadius = v;
      updateReadout();
    },
  });

  const stiffScrubber = createNumberScrubber({
    label: '4x4 Suspension Stiffness (Drag or Step)',
    value: suspensionStiff,
    step: 0.5,
    min: 2,
    max: 60,
    onChange: (v) => {
      suspensionStiff = v;
      updateReadout();
    },
  });

  const floodToggle = createToggle({
    label: 'DynamicTerrainEntity Flood-Fill Collapse',
    checked: floodFillEnabled,
    onChange: (c) => {
      floodFillEnabled = c;
      updateReadout();
    },
  });

  cleanups.push(
    () => radiusSlider.destroy(),
    () => stiffScrubber.destroy(),
    () => floodToggle.destroy()
  );

  widgetCol.appendChild(radiusSlider.el);
  widgetCol.appendChild(stiffScrubber.el);
  widgetCol.appendChild(floodToggle.el);
  widgetCol.appendChild(widgetReadout);
  updateReadout();
  widgetSection.appendChild(widgetCol);

  // Right Card: Live GPU translate3d HoverDock Arena
  const dockSection = document.createElement('section');
  dockSection.className = 'vx-sc-section';
  dockSection.innerHTML = `
    <div class="vx-sc-section-head">
      <h2 class="vx-sc-section-title">GPU translate3d Hover Docks</h2>
      <span class="vx-sc-section-sub">42px slim rails slide over canvas with zero WebGL resize</span>
    </div>
  `;

  const arena = document.createElement('div');
  arena.className = 'vx-sc-dock-arena vx-dot-grid';

  const centerNote = document.createElement('div');
  centerNote.className = 'vx-sc-dock-center-note';
  centerNote.innerHTML = `
    <strong>Hover Left, Right, or Bottom 42px Rails</strong>
    <span>Uses compositor-only transform: translate3d(...) so the 3D viewport never reflows.</span>
  `;
  arena.appendChild(centerNote);

  const leftBody = document.createElement('div');
  leftBody.className = 'vx-sc-live-readout';
  leftBody.textContent = 'Sculpting Tools: Sphere · Box Leveler · Ramp Builder · Flood Water';

  const rightBody = document.createElement('div');
  rightBody.className = 'vx-sc-live-readout';
  rightBody.textContent = 'Inspector: Player Rig · 4x4 Suspension · Swept AABB · Debris';

  const bottomBody = document.createElement('div');
  bottomBody.className = 'vx-sc-live-readout';
  bottomBody.textContent = 'Keyframe Timeline · Frame 0 / 24 · 12 FPS · Onion Skin ON';

  const leftDock = createHoverDock({
    side: 'left',
    title: 'TOOL RAIL',
    items: [
      { id: 'sculpt', label: 'Voxel Sculpt', iconSvg: VOX_ICONS.cube },
      { id: 'layers', label: 'World Layers', iconSvg: VOX_ICONS.layers },
    ],
    bodyEl: leftBody,
  });
  const rightDock = createHoverDock({
    side: 'right',
    title: 'INSPECTOR',
    items: [{ id: 'props', label: 'Properties', iconSvg: VOX_ICONS.sliders }],
    bodyEl: rightBody,
  });
  const bottomDock = createHoverDock({
    side: 'bottom',
    title: 'TIMELINE',
    items: [{ id: 'tl', label: 'Animator Track', iconSvg: VOX_ICONS.timeline }],
    bodyEl: bottomBody,
  });
  cleanups.push(
    () => leftDock.destroy(),
    () => rightDock.destroy(),
    () => bottomDock.destroy()
  );

  arena.appendChild(leftDock.el);
  arena.appendChild(rightDock.el);
  arena.appendChild(bottomDock.el);
  dockSection.appendChild(arena);

  midRow.appendChild(widgetSection);
  midRow.appendChild(dockSection);
  main.appendChild(midRow);

  // SECTION 3: Scratch-Style Visual Coding Block Theme (All 9 Categories + 5 Shapes, Zero Glow)
  const blockSection = document.createElement('section');
  blockSection.className = 'vx-sc-section';
  blockSection.innerHTML = `
    <div class="vx-sc-section-head">
      <h2 class="vx-sc-section-title">Dark-Industrial Scratch Block Theme (All 9 Categories · Zero Glow)</h2>
      <span class="vx-sc-section-sub">Matte #181b22 fill · #101217 sockets · flat 1.75px category outlines · 1.5px dashed amber snap preview</span>
    </div>
  `;

  const blocksStage = document.createElement('div');
  blocksStage.className = 'vx-sc-blocks-stage vx-dot-grid';

  for (let i = 0; i < SAMPLE_BLOCKS.length; i++) {
    const spec = SAMPLE_BLOCKS[i];
    const catMeta = BLOCK_CATEGORY_LIST.find((c) => c.id === spec.category)!;
    const card = document.createElement('div');
    card.className = 'vx-sc-block-card';
    card.innerHTML = `
      <div class="vx-sc-block-meta">
        <span>${catMeta.label}</span>
        <code style="color:${catMeta.stroke}">${catMeta.stroke}</code>
      </div>
      ${renderSampleBlockSvg(spec)}
    `;
    blocksStage.appendChild(card);
  }

  blockSection.appendChild(blocksStage);
  main.appendChild(blockSection);

  page.appendChild(main);
  container.replaceChildren(page);

  return () => {
    for (let i = cleanups.length - 1; i >= 0; i--) {
      cleanups[i]();
    }
    page.remove();
  };
}
