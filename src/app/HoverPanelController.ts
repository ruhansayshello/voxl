/**
 * src/app/HoverPanelController.ts
 *
 * Unified, foolproof hover-intent + grace-period sliding panel controller for
 * every collapsible edge rail in Voxl Studio (World, Terrain, Entity Maker,
 * Animator, Scratch Logic, and Behaviors).
 *
 * Guarantees:
 *  - Clicking regular buttons inside a panel NEVER leaves it stuck open.
 *  - Focusing text inputs / number inputs / <select> dropdowns keeps the panel open
 *    even when a native OS dropdown menu extends outside the panel bounds.
 *  - Dragging sliders or controls inside a panel locks it open until pointerup.
 *  - Moving the cursor 1px off the edge has a 240ms grace period before collapsing.
 *  - Moving quickly over a collapsed rail has an 80ms hover-intent delay so clicking
 *    a collapsed rail icon registers reliably before the icon swaps out.
 *  - Orbiting a 3D canvas, sculpting voxels, or dragging a Scratch block suppresses
 *    accidental edge-panel pop-outs.
 */

export const SLIDING_PANEL_SELECTOR = [
  '.voxl-left-dock',
  '.voxl-right-dock',
  '.voxl-bottom-dock',
  '.vx-bws-body-hoverable .vx-bws-palette',
  '.vx-bws-body-hoverable .vx-bws-inspector',
  '.vx-tm-left-strip',
  '.vx-tm-right-drawer',
  '.vx-em-left-panel',
  '.vx-em-right-panel',
  '.vx-em-timeline-dock',
  '.voxl-fs-workspace-hoverable .voxl-fs-column',
].join(', ');

export interface SlidingPanelStateInput {
  isPinned: boolean;
  isHovered: boolean;
  hasTextOrSelectFocus: boolean;
  hasActivePointerInside: boolean;
  inCloseGrace: boolean;
  isCanvasDragging: boolean;
  isScratchDragSuppressingPanel: boolean;
}

const TEXT_OR_SELECT_INPUT_TYPES = new Set([
  '',
  'text',
  'search',
  'number',
  'email',
  'url',
  'password',
  'tel',
  'range',
  'color',
]);

/**
 * Pure helper: returns true only for form controls where collapsing the panel
 * mid-interaction would break typing, selecting an option, or dragging a slider.
 * Regular `<button>` elements return false so clicking a tool/tab never traps the panel open.
 */
export function isStickyPanelControl(
  tagName: string | null | undefined,
  inputType?: string | null
): boolean {
  const tag = (tagName || '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (inputType || '').toLowerCase();
    return TEXT_OR_SELECT_INPUT_TYPES.has(type);
  }
  return false;
}

/**
 * Pure state machine deciding whether a sliding panel should currently be expanded.
 */
export function shouldSlidingPanelBeOpen(state: SlidingPanelStateInput): boolean {
  if (state.isPinned) return true;
  if (state.isScratchDragSuppressingPanel) return false;
  if (state.hasActivePointerInside) return true;
  if (state.isCanvasDragging) return false;
  if (state.hasTextOrSelectFocus) return true;
  return state.isHovered || state.inCloseGrace;
}

const OPEN_INTENT_MS = 85;
const CLOSE_GRACE_MS = 240;

let controllerInstalled = false;

export function installFoolproofHoverPanels(): () => void {
  if (typeof document === 'undefined' || controllerInstalled) {
    return () => {};
  }
  controllerInstalled = true;

  const openTimers = new WeakMap<HTMLElement, number>();
  const closeTimers = new WeakMap<HTMLElement, number>();

  let hoveredPanel: HTMLElement | null = null;
  let activePointerPanel: HTMLElement | null = null;
  let isCanvasDragging = false;

  const clearOpenTimer = (panel: HTMLElement) => {
    const id = openTimers.get(panel);
    if (id !== undefined) {
      window.clearTimeout(id);
      openTimers.delete(panel);
    }
  };

  const clearCloseTimer = (panel: HTMLElement) => {
    const id = closeTimers.get(panel);
    if (id !== undefined) {
      window.clearTimeout(id);
      closeTimers.delete(panel);
    }
  };

  const findPanel = (node: EventTarget | null): HTMLElement | null => {
    if (!(node instanceof Element)) return null;
    return node.closest<HTMLElement>(SLIDING_PANEL_SELECTOR);
  };

  const hasStickyFocus = (panel: HTMLElement): boolean => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !panel.contains(active)) return false;
    const inputType = active instanceof HTMLInputElement ? active.type : undefined;
    return isStickyPanelControl(active.tagName, inputType);
  };

  const isScratchDragActiveForPanel = (panel: HTMLElement): boolean => {
    const bwsBody = panel.closest('.vx-bws-body');
    return Boolean(bwsBody && bwsBody.classList.contains('vx-bws-dragging-active'));
  };

  const openPanelNow = (panel: HTMLElement) => {
    clearOpenTimer(panel);
    clearCloseTimer(panel);
    if (isScratchDragActiveForPanel(panel) && !panel.classList.contains('pinned')) {
      panel.classList.remove('vx-panel-open');
      return;
    }
    panel.classList.add('vx-panel-open');
  };

  const schedulePanelClose = (panel: HTMLElement) => {
    clearOpenTimer(panel);
    if (panel.classList.contains('pinned')) return;
    if (activePointerPanel === panel) return;
    if (hasStickyFocus(panel)) return;
    clearCloseTimer(panel);
    const tid = window.setTimeout(() => {
      closeTimers.delete(panel);
      if (!panel.isConnected) return;
      const keepOpen = shouldSlidingPanelBeOpen({
        isPinned: panel.classList.contains('pinned'),
        isHovered: hoveredPanel === panel,
        hasTextOrSelectFocus: hasStickyFocus(panel),
        hasActivePointerInside: activePointerPanel === panel,
        inCloseGrace: false,
        isCanvasDragging,
        isScratchDragSuppressingPanel: isScratchDragActiveForPanel(panel),
      });
      if (!keepOpen) {
        panel.classList.remove('vx-panel-open');
      }
    }, CLOSE_GRACE_MS);
    closeTimers.set(panel, tid);
  };

  const closeAllUnpinnedOpenPanels = (except: HTMLElement | null = null) => {
    document.querySelectorAll<HTMLElement>('.vx-panel-open').forEach((panel) => {
      if (panel === except) return;
      if (panel.classList.contains('pinned')) return;
      if (activePointerPanel === panel) return;
      if (hasStickyFocus(panel)) return;
      clearOpenTimer(panel);
      clearCloseTimer(panel);
      panel.classList.remove('vx-panel-open');
    });
  };

  const onPointerMove = (e: PointerEvent) => {
    if (isCanvasDragging) {
      hoveredPanel = null;
      return;
    }

    const panel = findPanel(e.target);

    // Ensure ANY open unpinned panel that is not currently hovered gets scheduled to close
    // (immune to DOM replacement from innerHTML re-renders such as Scratch category switching).
    document.querySelectorAll<HTMLElement>('.vx-panel-open').forEach((openPanel) => {
      if (openPanel !== panel) {
        schedulePanelClose(openPanel);
      }
    });

    if (panel !== hoveredPanel) {
      const prev = hoveredPanel;
      hoveredPanel = panel;

      if (prev && prev.isConnected && prev !== panel) {
        schedulePanelClose(prev);
      }

      if (panel) {
        clearCloseTimer(panel);
        if (isScratchDragActiveForPanel(panel) && !panel.classList.contains('pinned')) {
          return;
        }
        if (panel.classList.contains('vx-panel-open') || panel.classList.contains('pinned')) {
          return;
        }
        clearOpenTimer(panel);
        const tid = window.setTimeout(() => {
          openTimers.delete(panel);
          if (!panel.isConnected) return;
          if (hoveredPanel !== panel || isCanvasDragging) return;
          if (isScratchDragActiveForPanel(panel) && !panel.classList.contains('pinned')) return;
          panel.classList.add('vx-panel-open');
        }, OPEN_INTENT_MS);
        openTimers.set(panel, tid);
      }
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    const panel = findPanel(e.target);
    if (panel) {
      // Clicking a Scratch flyout item starts a block drag — don't lock the palette open!
      const isFlyoutBlock =
        e.target instanceof Element && Boolean(e.target.closest('[data-flyout-opcode]'));
      if (isFlyoutBlock) {
        activePointerPanel = null;
        if (!panel.classList.contains('pinned')) {
          clearOpenTimer(panel);
          clearCloseTimer(panel);
          panel.classList.remove('vx-panel-open');
        }
        return;
      }

      activePointerPanel = panel;
      openPanelNow(panel);
      return;
    }

    // Clicking outside any sliding panel: close any open unpinned panels immediately
    closeAllUnpinnedOpenPanels(null);

    // If starting a drag on a 3D canvas or Scratch workspace viewport, suppress edge hover pop-outs
    if (
      e.target instanceof Element &&
      Boolean(
        e.target.closest('canvas, #vx-bws-viewport, .voxl-viewport-wrap, .vx-em-viewport')
      )
    ) {
      isCanvasDragging = true;
      document.body.classList.add('vx-canvas-dragging');
    }
  };

  const onPointerUpOrCancel = () => {
    const prevActive = activePointerPanel;
    activePointerPanel = null;

    if (isCanvasDragging) {
      isCanvasDragging = false;
      document.body.classList.remove('vx-canvas-dragging');
    }

    if (prevActive && prevActive.isConnected && hoveredPanel !== prevActive) {
      schedulePanelClose(prevActive);
    }
  };

  const onFocusIn = (e: FocusEvent) => {
    const panel = findPanel(e.target);
    if (!panel) return;
    if (e.target instanceof HTMLElement) {
      const inputType = e.target instanceof HTMLInputElement ? e.target.type : undefined;
      if (isStickyPanelControl(e.target.tagName, inputType)) {
        openPanelNow(panel);
      }
    }
  };

  const onFocusOut = (e: FocusEvent) => {
    const panel = findPanel(e.target);
    if (!panel) return;
    window.setTimeout(() => {
      if (!panel.isConnected) return;
      if (hoveredPanel !== panel && !hasStickyFocus(panel) && activePointerPanel !== panel) {
        schedulePanelClose(panel);
      }
    }, 30);
  };

  const onDocumentMouseLeave = () => {
    hoveredPanel = null;
    document.querySelectorAll<HTMLElement>('.vx-panel-open').forEach((openPanel) => {
      schedulePanelClose(openPanel);
    });
  };

  document.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
  document.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointerup', onPointerUpOrCancel, true);
  window.addEventListener('pointercancel', onPointerUpOrCancel, true);
  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('focusout', onFocusOut, true);
  document.documentElement.addEventListener('mouseleave', onDocumentMouseLeave);

  return () => {
    controllerInstalled = false;
    document.removeEventListener('pointermove', onPointerMove, true);
    document.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('pointerup', onPointerUpOrCancel, true);
    window.removeEventListener('pointercancel', onPointerUpOrCancel, true);
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('focusout', onFocusOut, true);
    document.documentElement.removeEventListener('mouseleave', onDocumentMouseLeave);
  };
}
