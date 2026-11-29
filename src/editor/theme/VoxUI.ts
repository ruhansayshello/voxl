/**
 * VoxUI.ts — Zero-Dependency, Zero-GC Industrial UI Widget Factory Kit
 *
 * Provides typed vanilla DOM primitives built on `theme.css` tokens:
 *  - `createActionBtn` (standard flat `#222630` or refined spinning conic-border CTA)
 *  - `createSlider` (amber fill track + monospace numeric readout/input)
 *  - `createToggle` (compact switch with amber active thumb)
 *  - `createNumberScrubber` (Blender-style drag-to-scrub numeric input + `- / +` steppers)
 *  - `createHoverDock` (slim 42px icon rail sliding via GPU `translate3d` over the canvas)
 *  - `createTelemetryStrip` (compact monospace readouts for FPS, Draw Calls, Voxels, RAM)
 */

export const VOX_ICONS = {
  play: `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.8v10.4L13.2 8 4 2.8z"/></svg>`,
  export: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v7.5"/><path d="M5 5.5 8 2.5l3 3"/><path d="M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2"/></svg>`,
  compile: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 4.5 2 8l3.5 3.5"/><path d="M10.5 4.5 14 8l-3.5 3.5"/><path d="M9 3 7 13"/></svg>`,
  cube: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M8 2 13.5 5v6L8 14l-5.5-3V5L8 2z"/><path d="M8 8v6M8 8l5.5-3M8 8 2.5 5"/></svg>`,
  sliders: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/><circle cx="6" cy="4" r="1.5" fill="currentColor"/><circle cx="10.5" cy="8" r="1.5" fill="currentColor"/><circle cx="5" cy="12" r="1.5" fill="currentColor"/></svg>`,
  layers: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2 14 5.5 8 8.8 2 5.5 8 2.2z"/><path d="m2 8.8 6 3.3 6-3.3"/><path d="m2 11.6 6 2.8 6-2.8"/></svg>`,
  timeline: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2 4h12M2 8h12M2 12h12"/><rect x="4" y="2.8" width="2.4" height="2.4" fill="currentColor"/><rect x="9" y="6.8" width="2.4" height="2.4" fill="currentColor"/><rect x="6" y="10.8" width="2.4" height="2.4" fill="currentColor"/></svg>`,
} as const;

export function clampNumeric(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function snapNumericStep(value: number, step: number, precision = 3): number {
  const s = step > 0 ? step : 1;
  const snapped = Math.round(value / s) * s;
  const p = Math.pow(10, precision);
  return Math.round(snapped * p) / p;
}

// ============================================================================
// 1. Action Button (`createActionBtn`)
// ============================================================================

export interface ActionBtnOptions {
  label: string;
  iconSvg?: string;
  primarySpinBorder?: boolean;
  amberTint?: boolean;
  title?: string;
  disabled?: boolean;
  ariaLabel?: string;
  onClick?: (ev: MouseEvent) => void;
}

export interface ActionBtnHandle {
  readonly el: HTMLButtonElement;
  setLabel(label: string): void;
  setDisabled(disabled: boolean): void;
  setSpinPaused(paused: boolean): void;
  destroy(): void;
}

export function createActionBtn(opts: ActionBtnOptions): ActionBtnHandle {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = opts.primarySpinBorder
    ? opts.amberTint
      ? 'vx-btn vx-btn-spin vx-btn-spin-amber'
      : 'vx-btn vx-btn-spin'
    : 'vx-btn';
  if (opts.title) btn.title = opts.title;
  if (opts.ariaLabel) btn.setAttribute('aria-label', opts.ariaLabel);
  if (opts.disabled) btn.disabled = true;

  if (opts.iconSvg) {
    const iconSpan = document.createElement('span');
    iconSpan.className = 'vx-btn-icon';
    iconSpan.innerHTML = opts.iconSvg;
    btn.appendChild(iconSpan);
  }

  const labelSpan = document.createElement('span');
  labelSpan.textContent = opts.label;
  btn.appendChild(labelSpan);

  const onClick = opts.onClick;
  if (onClick) {
    btn.addEventListener('click', onClick);
  }

  return {
    el: btn,
    setLabel(next: string) {
      if (labelSpan.textContent !== next) labelSpan.textContent = next;
    },
    setDisabled(disabled: boolean) {
      btn.disabled = disabled;
    },
    setSpinPaused(paused: boolean) {
      btn.dataset.playing = paused ? 'true' : 'false';
    },
    destroy() {
      if (onClick) btn.removeEventListener('click', onClick);
      btn.remove();
    },
  };
}

// ============================================================================
// 2. Slider (`createSlider`)
// ============================================================================

export interface SliderOptions {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  unit?: string;
  onChange?: (value: number) => void;
}

export interface SliderHandle {
  readonly el: HTMLDivElement;
  getValue(): number;
  setValue(next: number, emit?: boolean): void;
  destroy(): void;
}

export function createSlider(opts: SliderOptions): SliderHandle {
  const step = opts.step ?? 1;
  const precision = step < 1 ? Math.min(4, String(step).split('.')[1]?.length || 2) : 0;
  let current = clampNumeric(opts.value, opts.min, opts.max);

  const root = document.createElement('div');
  root.className = 'vx-slider';

  const head = document.createElement('div');
  head.className = 'vx-slider-head';

  const lbl = document.createElement('label');
  lbl.className = 'vx-slider-label';
  lbl.textContent = opts.label;

  const numWrap = document.createElement('div');
  numWrap.className = 'vx-slider-num-wrap';

  const numInput = document.createElement('input');
  numInput.type = 'number';
  numInput.className = 'vx-slider-num';
  numInput.min = String(opts.min);
  numInput.max = String(opts.max);
  numInput.step = String(step);
  numInput.setAttribute('aria-label', `${opts.label} value`);
  numWrap.appendChild(numInput);

  if (opts.unit) {
    const unitEl = document.createElement('span');
    unitEl.className = 'vx-slider-unit';
    unitEl.textContent = opts.unit;
    numWrap.appendChild(unitEl);
  }

  head.appendChild(lbl);
  head.appendChild(numWrap);

  const range = document.createElement('input');
  range.type = 'range';
  range.className = 'vx-slider-range';
  range.min = String(opts.min);
  range.max = String(opts.max);
  range.step = String(step);
  range.setAttribute('aria-label', opts.label);

  root.appendChild(head);
  root.appendChild(range);

  const syncDom = () => {
    const pct = opts.max > opts.min ? ((current - opts.min) / (opts.max - opts.min)) * 100 : 0;
    range.style.setProperty('--vx-pct', `${pct.toFixed(2)}%`);
    range.value = String(current);
    numInput.value = precision > 0 ? current.toFixed(precision) : String(Math.round(current));
  };

  const commit = (raw: number, emit: boolean) => {
    const clamped = clampNumeric(snapNumericStep(raw, step, Math.max(precision, 3)), opts.min, opts.max);
    if (clamped === current && !emit) return;
    current = clamped;
    syncDom();
    if (emit) opts.onChange?.(current);
  };

  const onRangeInput = () => commit(Number(range.value), true);
  const onNumChange = () => commit(Number(numInput.value), true);

  range.addEventListener('input', onRangeInput);
  numInput.addEventListener('change', onNumChange);
  syncDom();

  return {
    el: root,
    getValue: () => current,
    setValue(next: number, emit = false) {
      commit(next, emit);
    },
    destroy() {
      range.removeEventListener('input', onRangeInput);
      numInput.removeEventListener('change', onNumChange);
      root.remove();
    },
  };
}

// ============================================================================
// 3. Toggle (`createToggle`)
// ============================================================================

export interface ToggleOptions {
  label: string;
  checked: boolean;
  onChange?: (checked: boolean) => void;
}

export interface ToggleHandle {
  readonly el: HTMLDivElement;
  isChecked(): boolean;
  setChecked(checked: boolean, emit?: boolean): void;
  destroy(): void;
}

export function createToggle(opts: ToggleOptions): ToggleHandle {
  let state = Boolean(opts.checked);

  const root = document.createElement('div');
  root.className = 'vx-toggle';

  const labelEl = document.createElement('span');
  labelEl.className = 'vx-toggle-label';
  labelEl.textContent = opts.label;

  const track = document.createElement('button');
  track.type = 'button';
  track.role = 'switch';
  track.className = 'vx-toggle-track';
  track.setAttribute('aria-label', opts.label);
  track.setAttribute('aria-checked', state ? 'true' : 'false');

  const thumb = document.createElement('span');
  thumb.className = 'vx-toggle-thumb';
  track.appendChild(thumb);

  root.appendChild(labelEl);
  root.appendChild(track);

  const applyState = (next: boolean, emit: boolean) => {
    state = next;
    track.setAttribute('aria-checked', state ? 'true' : 'false');
    if (emit) opts.onChange?.(state);
  };

  const onToggleClick = () => applyState(!state, true);
  root.addEventListener('click', onToggleClick);

  return {
    el: root,
    isChecked: () => state,
    setChecked(checked: boolean, emit = false) {
      applyState(checked, emit);
    },
    destroy() {
      root.removeEventListener('click', onToggleClick);
      root.remove();
    },
  };
}

// ============================================================================
// 4. Number Scrubber (`createNumberScrubber`)
// ============================================================================

export interface NumberScrubberOptions {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  precision?: number;
  onChange?: (value: number) => void;
}

export interface NumberScrubberHandle {
  readonly el: HTMLDivElement;
  getValue(): number;
  setValue(next: number, emit?: boolean): void;
  destroy(): void;
}

export function createNumberScrubber(opts: NumberScrubberOptions): NumberScrubberHandle {
  const step = opts.step ?? 0.1;
  const min = opts.min ?? -10000;
  const max = opts.max ?? 10000;
  const precision =
    opts.precision ?? (step < 1 ? Math.min(3, String(step).split('.')[1]?.length || 2) : 0);
  let current = clampNumeric(opts.value, min, max);

  const root = document.createElement('div');
  root.className = 'vx-scrubber';

  const labelEl = document.createElement('span');
  labelEl.className = 'vx-scrubber-label';
  labelEl.title = 'Drag horizontally to scrub value';
  labelEl.textContent = opts.label;

  const box = document.createElement('div');
  box.className = 'vx-scrubber-box';

  const decBtn = document.createElement('button');
  decBtn.type = 'button';
  decBtn.className = 'vx-scrubber-step';
  decBtn.setAttribute('aria-label', `Decrease ${opts.label}`);
  decBtn.textContent = '-';

  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.className = 'vx-scrubber-input';
  input.setAttribute('aria-label', opts.label);

  const incBtn = document.createElement('button');
  incBtn.type = 'button';
  incBtn.className = 'vx-scrubber-step';
  incBtn.setAttribute('aria-label', `Increase ${opts.label}`);
  incBtn.textContent = '+';

  box.appendChild(decBtn);
  box.appendChild(input);
  box.appendChild(incBtn);
  root.appendChild(labelEl);
  root.appendChild(box);

  const renderVal = (displayPrecision = precision) => {
    input.value =
      displayPrecision > 0 ? current.toFixed(displayPrecision) : String(Math.round(current));
  };

  const commit = (next: number, emit: boolean, snapStep = step, displayPrecision = precision) => {
    const val = clampNumeric(
      snapNumericStep(next, snapStep, Math.max(displayPrecision, 4)),
      min,
      max
    );
    current = val;
    renderVal(displayPrecision);
    if (emit) opts.onChange?.(current);
  };

  const onDec = () => commit(current - step, true);
  const onInc = () => commit(current + step, true);
  const onInputChange = () => {
    const parsed = parseFloat(input.value);
    if (Number.isFinite(parsed)) {
      commit(parsed, true);
    } else {
      renderVal();
    }
  };

  let dragging = false;
  let startX = 0;
  let startVal = 0;

  const onPointerMove = (ev: PointerEvent) => {
    if (!dragging) return;
    const dx = ev.clientX - startX;
    const fine = ev.shiftKey;
    const effectiveStep = fine ? step * 0.2 : step;
    const finePrecision = fine ? Math.min(4, precision + 1) : precision;
    const stepsMoved = Math.trunc(dx / 4);
    commit(startVal + stepsMoved * effectiveStep, true, effectiveStep, finePrecision);
  };

  const onPointerUp = () => {
    if (!dragging) return;
    dragging = false;
    box.classList.remove('scrubbing');
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
  };

  const beginScrub = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    if (ev.target === input && document.activeElement === input) return;
    dragging = true;
    startX = ev.clientX;
    startVal = current;
    box.classList.add('scrubbing');
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  decBtn.addEventListener('click', onDec);
  incBtn.addEventListener('click', onInc);
  input.addEventListener('change', onInputChange);
  labelEl.addEventListener('pointerdown', beginScrub);
  input.addEventListener('pointerdown', beginScrub);
  renderVal();

  return {
    el: root,
    getValue: () => current,
    setValue(next: number, emit = false) {
      commit(next, emit);
    },
    destroy() {
      decBtn.removeEventListener('click', onDec);
      incBtn.removeEventListener('click', onInc);
      input.removeEventListener('change', onInputChange);
      labelEl.removeEventListener('pointerdown', beginScrub);
      input.removeEventListener('pointerdown', beginScrub);
      onPointerUp();
      root.remove();
    },
  };
}

// ============================================================================
// 5. Hover Dock (`createHoverDock`) — 42px GPU translate3d Sliding Rail
// ============================================================================

export type HoverDockSide = 'left' | 'right' | 'bottom';

export interface HoverDockItem {
  id: string;
  label: string;
  iconSvg: string;
  onSelect?: () => void;
}

export interface HoverDockOptions {
  side: HoverDockSide;
  title: string;
  items: HoverDockItem[];
  bodyEl?: HTMLElement;
  initiallyPinned?: boolean;
}

export interface HoverDockHandle {
  readonly el: HTMLElement;
  readonly contentEl: HTMLDivElement;
  setPinned(pinned: boolean): void;
  setActiveItem(id: string): void;
  destroy(): void;
}

export function createHoverDock(opts: HoverDockOptions): HoverDockHandle {
  let pinned = Boolean(opts.initiallyPinned);
  let activeId = opts.items[0]?.id ?? '';

  const aside = document.createElement('aside');
  aside.className = `vx-hover-dock vx-hover-dock--${opts.side}${pinned ? ' pinned' : ''}`;
  aside.setAttribute('aria-label', opts.title);

  const rail = document.createElement('div');
  rail.className = 'vx-dock-rail';

  const btnMap = new Map<string, HTMLButtonElement>();
  for (let i = 0; i < opts.items.length; i++) {
    const item = opts.items[i];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `vx-dock-rail-btn${item.id === activeId ? ' active' : ''}`;
    b.title = item.label;
    b.setAttribute('aria-label', item.label);
    b.innerHTML = item.iconSvg;
    b.addEventListener('click', () => {
      setActiveItem(item.id);
      item.onSelect?.();
    });
    btnMap.set(item.id, b);
    rail.appendChild(b);
  }

  const content = document.createElement('div');
  content.className = 'vx-dock-content';

  const header = document.createElement('div');
  header.className = 'vx-dock-header';

  const titleEl = document.createElement('span');
  titleEl.className = 'vx-dock-title';
  titleEl.textContent = opts.title;

  const pinBtn = document.createElement('button');
  pinBtn.type = 'button';
  pinBtn.className = `vx-dock-pin-btn${pinned ? ' active' : ''}`;
  pinBtn.textContent = pinned ? 'PINNED' : 'PIN';
  pinBtn.addEventListener('click', () => setPinned(!pinned));

  header.appendChild(titleEl);
  header.appendChild(pinBtn);
  content.appendChild(header);

  if (opts.bodyEl) {
    content.appendChild(opts.bodyEl);
  }

  aside.appendChild(rail);
  aside.appendChild(content);

  function setPinned(next: boolean) {
    pinned = next;
    aside.classList.toggle('pinned', pinned);
    pinBtn.classList.toggle('active', pinned);
    pinBtn.textContent = pinned ? 'PINNED' : 'PIN';
  }

  function setActiveItem(id: string) {
    activeId = id;
    for (const [k, btn] of btnMap.entries()) {
      btn.classList.toggle('active', k === activeId);
    }
  }

  return {
    el: aside,
    contentEl: content,
    setPinned,
    setActiveItem,
    destroy() {
      aside.remove();
    },
  };
}

// ============================================================================
// 6. Telemetry Strip (`createTelemetryStrip`) — Zero-GC Monospace Readouts
// ============================================================================

export interface TelemetryMetrics {
  fps: number;
  drawCalls: number;
  voxels: number;
  ramMb: number;
}

export interface TelemetryStripHandle {
  readonly el: HTMLDivElement;
  update(metrics: Partial<TelemetryMetrics>): void;
  destroy(): void;
}

export function createTelemetryStrip(initial?: Partial<TelemetryMetrics>): TelemetryStripHandle {
  const root = document.createElement('div');
  root.className = 'vx-telemetry-strip';
  root.setAttribute('aria-label', 'Engine Telemetry');

  const makeItem = (keyText: string, accent = false) => {
    const item = document.createElement('div');
    item.className = 'vx-telemetry-item';
    const k = document.createElement('span');
    k.className = 'vx-telemetry-key';
    k.textContent = keyText;
    const v = document.createElement('span');
    v.className = accent ? 'vx-telemetry-val amber' : 'vx-telemetry-val';
    item.appendChild(k);
    item.appendChild(v);
    root.appendChild(item);
    return v;
  };

  const fpsVal = makeItem('FPS', true);
  const dcVal = makeItem('DRAW');
  const voxVal = makeItem('VOXELS');
  const ramVal = makeItem('RAM');

  // Cached primitives prevent redundant string allocations / DOM writes per frame
  let lastFps = -1;
  let lastDc = -1;
  let lastVox = -1;
  let lastRam = -1;

  const update = (m: Partial<TelemetryMetrics>) => {
    if (typeof m.fps === 'number') {
      const n = Math.round(m.fps);
      if (n !== lastFps) {
        lastFps = n;
        fpsVal.textContent = String(n);
      }
    }
    if (typeof m.drawCalls === 'number') {
      const n = Math.round(m.drawCalls);
      if (n !== lastDc) {
        lastDc = n;
        dcVal.textContent = String(n);
      }
    }
    if (typeof m.voxels === 'number') {
      const n = Math.round(m.voxels);
      if (n !== lastVox) {
        lastVox = n;
        voxVal.textContent = n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n);
      }
    }
    if (typeof m.ramMb === 'number') {
      const n = Math.round(m.ramMb * 10) / 10;
      if (n !== lastRam) {
        lastRam = n;
        ramVal.textContent = `${n.toFixed(1)} MB`;
      }
    }
  };

  update({
    fps: initial?.fps ?? 60,
    drawCalls: initial?.drawCalls ?? 14,
    voxels: initial?.voxels ?? 31169,
    ramMb: initial?.ramMb ?? 42.0,
  });

  return {
    el: root,
    update,
    destroy() {
      root.remove();
    },
  };
}
