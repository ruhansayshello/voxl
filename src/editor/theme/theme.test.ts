/**
 * theme.test.ts — Deterministic Unit Tests for Central Design System & Theme Engine
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BLOCK_CATEGORY_THEME,
  BLOCK_SURFACE,
  buildCategoryAccentBarSvg,
  buildRecessedSocketMarkup,
  buildSnapGhostPathMarkup,
  buildThemedBlockPathMarkup,
  getBlockCategoryColor,
  getBlockSvgStyle,
} from './BlockTheme';
import { clampNumeric, snapNumericStep } from './VoxUI';

test('BlockTheme defines all 9 exact dark-industrial category stroke colors and matte charcoal surfaces with zero glow', () => {
  assert.equal(BLOCK_CATEGORY_THEME.events.stroke, '#f59e0b');
  assert.equal(BLOCK_CATEGORY_THEME.voxel.stroke, '#06b6d4');
  assert.equal(BLOCK_CATEGORY_THEME.physics.stroke, '#f43f5e');
  assert.equal(BLOCK_CATEGORY_THEME.motion.stroke, '#3b82f6');
  assert.equal(BLOCK_CATEGORY_THEME.sensing.stroke, '#10b981');
  assert.equal(BLOCK_CATEGORY_THEME.control.stroke, '#a855f7');
  assert.equal(BLOCK_CATEGORY_THEME.looks.stroke, '#ec4899');
  assert.equal(BLOCK_CATEGORY_THEME.operators.stroke, '#84cc16');
  assert.equal(BLOCK_CATEGORY_THEME.variables.stroke, '#f97316');

  assert.equal(BLOCK_SURFACE.fill, '#181b22');
  assert.equal(BLOCK_SURFACE.fillHover, '#20242e');
  assert.equal(BLOCK_SURFACE.socketFill, '#101217');
  assert.equal(BLOCK_SURFACE.socketStroke, '#2a2f3a');
  assert.equal(BLOCK_SURFACE.strokeWidth, 1.75);

  const rest = getBlockSvgStyle('voxel');
  assert.equal(rest.fill, '#181b22');
  assert.equal(rest.stroke, '#06b6d4');
  assert.equal(rest.strokeWidth, 1.75);
  assert.equal(rest.filter, 'none');

  const hovered = getBlockSvgStyle('physics', { hovered: true });
  assert.equal(hovered.fill, '#20242e');
  assert.equal(hovered.stroke, '#f43f5e');
  assert.equal(hovered.filter, 'none');

  const pathSvg = buildThemedBlockPathMarkup('M0 0 H100 V30 H0 Z', 'sensing');
  assert.ok(pathSvg.includes('fill="#181b22"'));
  assert.ok(pathSvg.includes('stroke="#10b981"'));
  assert.ok(pathSvg.includes('stroke-width="1.75"'));
  assert.equal(pathSvg.includes('drop-shadow'), false);

  const barSvg = buildCategoryAccentBarSvg('control', 5, 6, 20);
  assert.ok(barSvg.includes('width="4"'));
  assert.ok(barSvg.includes('fill="#a855f7"'));

  const sockSvg = buildRecessedSocketMarkup('M0 0 H40 V20 H0 Z');
  assert.ok(sockSvg.includes('fill="#101217"'));
  assert.ok(sockSvg.includes('stroke="#2a2f3a"'));

  const ghostSvg = buildSnapGhostPathMarkup('M0 0 H120 V30 H0 Z');
  assert.ok(ghostSvg.includes('stroke="#f59e0b"'));
  assert.ok(ghostSvg.includes('stroke-width="1.5"'));
  assert.ok(ghostSvg.includes('stroke-dasharray="5 3"'));
  assert.equal(ghostSvg.includes('drop-shadow'), false);
  assert.equal(getBlockCategoryColor('unknown_cat'), '#f59e0b');
});

test('VoxUI numeric clamping and step snapping handle boundaries and decimal steps cleanly', () => {
  assert.equal(clampNumeric(15, 0, 10), 10);
  assert.equal(clampNumeric(-4, 0, 10), 0);
  assert.equal(clampNumeric(Number.NaN, 2, 10), 2);
  assert.equal(snapNumericStep(4.24, 0.5), 4.0);
  assert.equal(snapNumericStep(4.26, 0.5), 4.5);
  assert.equal(snapNumericStep(1.2345, 0.1), 1.2);
});

test('theme.css defines all core studio tokens, Houdini @property conic beam, and data-playing GPU pause rule', () => {
  const cssPath = path.resolve(process.cwd(), 'src/editor/theme/theme.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  const requiredTokens = [
    '--vx-bg-canvas: #121417',
    '--vx-bg-panel: #1a1d24',
    '--vx-bg-elevated: #222630',
    '--vx-bg-hover: #2a303c',
    '--vx-border-subtle: #2a2f3a',
    '--vx-border-strong: #3b4252',
    '--vx-accent-amber: #f59e0b',
    '--vx-accent-amber-dim: rgba(245, 158, 11, 0.16)',
    '--vx-text-primary: #f1f5f9',
    '--vx-text-muted: #94a3b8',
    '@property --vx-beam-angle',
    'conic-gradient(',
    'from var(--vx-beam-angle)',
    "[data-playing='true'] .vx-btn-spin::before",
    'animation-play-state: paused',
    'prefers-reduced-motion: reduce',
    'translate3d(',
  ];

  for (const snippet of requiredTokens) {
    assert.ok(css.includes(snippet), `theme.css must declare "${snippet}"`);
  }
});
