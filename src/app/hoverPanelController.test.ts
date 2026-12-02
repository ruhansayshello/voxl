import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isStickyPanelControl,
  shouldSlidingPanelBeOpen,
} from './HoverPanelController';

test('isStickyPanelControl keeps inputs/selects sticky but never regular buttons', () => {
  assert.equal(isStickyPanelControl('INPUT', 'text'), true);
  assert.equal(isStickyPanelControl('INPUT', 'search'), true);
  assert.equal(isStickyPanelControl('INPUT', 'number'), true);
  assert.equal(isStickyPanelControl('INPUT', 'range'), true);
  assert.equal(isStickyPanelControl('SELECT'), true);
  assert.equal(isStickyPanelControl('TEXTAREA'), true);

  // Regular buttons/checkboxes/divs must NOT stick panels open after click!
  assert.equal(isStickyPanelControl('BUTTON'), false);
  assert.equal(isStickyPanelControl('INPUT', 'checkbox'), false);
  assert.equal(isStickyPanelControl('DIV'), false);
});

test('shouldSlidingPanelBeOpen suppresses edge hover pop-outs during canvas or Scratch block drag', () => {
  assert.equal(
    shouldSlidingPanelBeOpen({
      isPinned: false,
      isHovered: true,
      hasTextOrSelectFocus: false,
      hasActivePointerInside: false,
      inCloseGrace: false,
      isCanvasDragging: true,
      isScratchDragSuppressingPanel: false,
    }),
    false
  );

  assert.equal(
    shouldSlidingPanelBeOpen({
      isPinned: false,
      isHovered: true,
      hasTextOrSelectFocus: true,
      hasActivePointerInside: false,
      inCloseGrace: true,
      isCanvasDragging: false,
      isScratchDragSuppressingPanel: true,
    }),
    false
  );
});

test('shouldSlidingPanelBeOpen keeps panel open when pinned, dragging inside, focused on text/select, or in close grace', () => {
  assert.equal(
    shouldSlidingPanelBeOpen({
      isPinned: true,
      isHovered: false,
      hasTextOrSelectFocus: false,
      hasActivePointerInside: false,
      inCloseGrace: false,
      isCanvasDragging: true,
      isScratchDragSuppressingPanel: true,
    }),
    true
  );

  assert.equal(
    shouldSlidingPanelBeOpen({
      isPinned: false,
      isHovered: false,
      hasTextOrSelectFocus: false,
      hasActivePointerInside: true,
      inCloseGrace: false,
      isCanvasDragging: false,
      isScratchDragSuppressingPanel: false,
    }),
    true
  );

  assert.equal(
    shouldSlidingPanelBeOpen({
      isPinned: false,
      isHovered: false,
      hasTextOrSelectFocus: true,
      hasActivePointerInside: false,
      inCloseGrace: false,
      isCanvasDragging: false,
      isScratchDragSuppressingPanel: false,
    }),
    true
  );

  assert.equal(
    shouldSlidingPanelBeOpen({
      isPinned: false,
      isHovered: false,
      hasTextOrSelectFocus: false,
      hasActivePointerInside: false,
      inCloseGrace: true,
      isCanvasDragging: false,
      isScratchDragSuppressingPanel: false,
    }),
    true
  );
});
