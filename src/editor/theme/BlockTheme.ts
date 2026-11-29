/**
 * BlockTheme.ts — Unified Dark-Industrial Scratch Visual Coding Block Theme
 *
 * Enforces:
 *  - Matte dark charcoal/grey block body fill (`#181b22`, `#20242e` hover/drag)
 *  - Dark recessed input sockets (`#101217` fill, `#2a2f3a` stroke)
 *  - Sharp, flat `1.75px` category-colored outlines with ZERO glow/drop-shadow filters
 *  - Optional `4px` left category accent bar on HAT / STACK / C_BLOCK bodies
 *  - Flat `1.5px` dashed `#f59e0b` magnetic snap preview ghost (zero blur)
 */

export type BlockCategoryId =
  | 'events'
  | 'voxel'
  | 'physics'
  | 'motion'
  | 'sensing'
  | 'control'
  | 'looks'
  | 'operators'
  | 'variables';

export interface BlockCategoryThemeSpec {
  readonly id: BlockCategoryId;
  readonly label: string;
  readonly shortLabel: string;
  /** Crisp, non-glowing stroke & category accent color */
  readonly stroke: string;
  /** Subtle low-alpha category tint for active palette indicators */
  readonly tint: string;
}

/**
 * Single source of truth for Scratch block surface tokens.
 * Zero drop-shadow or glow filters anywhere.
 */
export const BLOCK_SURFACE = {
  fill: '#181b22',
  fillHover: '#20242e',
  socketFill: '#101217',
  socketStroke: '#2a2f3a',
  textPrimary: '#f1f5f9',
  textMuted: '#94a3b8',
  strokeWidth: 1.75,
  accentBarWidth: 4,
  snapGhostFill: 'rgba(245, 158, 11, 0.12)',
  snapGhostStroke: '#f59e0b',
  snapGhostStrokeWidth: 1.5,
  snapGhostDashArray: '5 3',
} as const;

export const BLOCK_CATEGORY_THEME: Readonly<Record<BlockCategoryId, BlockCategoryThemeSpec>> = {
  events: {
    id: 'events',
    label: 'Events / Hats',
    shortLabel: 'EVT',
    stroke: '#f59e0b',
    tint: 'rgba(245, 158, 11, 0.14)',
  },
  voxel: {
    id: 'voxel',
    label: 'Voxel World / Terrain',
    shortLabel: 'VOX',
    stroke: '#06b6d4',
    tint: 'rgba(6, 182, 212, 0.14)',
  },
  physics: {
    id: 'physics',
    label: 'Physics & Rigs',
    shortLabel: 'PHY',
    stroke: '#f43f5e',
    tint: 'rgba(244, 63, 94, 0.14)',
  },
  motion: {
    id: 'motion',
    label: 'Motion & Transform',
    shortLabel: 'MOT',
    stroke: '#3b82f6',
    tint: 'rgba(59, 130, 246, 0.14)',
  },
  sensing: {
    id: 'sensing',
    label: 'Sensing & DDA Raycast',
    shortLabel: 'DDA',
    stroke: '#10b981',
    tint: 'rgba(16, 185, 129, 0.14)',
  },
  control: {
    id: 'control',
    label: 'Control (If / Loops)',
    shortLabel: 'CTL',
    stroke: '#a855f7',
    tint: 'rgba(168, 85, 247, 0.14)',
  },
  looks: {
    id: 'looks',
    label: 'Looks / Shaders / FX',
    shortLabel: 'FX',
    stroke: '#ec4899',
    tint: 'rgba(236, 72, 153, 0.14)',
  },
  operators: {
    id: 'operators',
    label: 'Operators & Math',
    shortLabel: 'OPS',
    stroke: '#84cc16',
    tint: 'rgba(132, 204, 22, 0.14)',
  },
  variables: {
    id: 'variables',
    label: 'Variables',
    shortLabel: 'VAR',
    stroke: '#f97316',
    tint: 'rgba(249, 115, 22, 0.14)',
  },
};

export const BLOCK_CATEGORY_LIST: readonly BlockCategoryThemeSpec[] = [
  BLOCK_CATEGORY_THEME.events,
  BLOCK_CATEGORY_THEME.voxel,
  BLOCK_CATEGORY_THEME.physics,
  BLOCK_CATEGORY_THEME.motion,
  BLOCK_CATEGORY_THEME.sensing,
  BLOCK_CATEGORY_THEME.control,
  BLOCK_CATEGORY_THEME.looks,
  BLOCK_CATEGORY_THEME.operators,
  BLOCK_CATEGORY_THEME.variables,
];

export interface BlockPathVisualStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  filter: 'none';
}

export function getBlockCategoryTheme(category: string): BlockCategoryThemeSpec {
  const key = category as BlockCategoryId;
  return BLOCK_CATEGORY_THEME[key] ?? BLOCK_CATEGORY_THEME.events;
}

export function getBlockCategoryColor(category: string): string {
  return getBlockCategoryTheme(category).stroke;
}

/**
 * Computes exact SVG `<path>` attributes for any Scratch block in rest, hover, or drag state.
 * Strictly enforces matte `#181b22` fill (`#20242e` active) and flat `1.75px` non-glowing stroke.
 */
export function getBlockSvgStyle(
  category: string,
  state?: { hovered?: boolean; dragged?: boolean }
): BlockPathVisualStyle {
  const theme = getBlockCategoryTheme(category);
  const elevated = Boolean(state?.hovered || state?.dragged);
  return {
    fill: elevated ? BLOCK_SURFACE.fillHover : BLOCK_SURFACE.fill,
    stroke: theme.stroke,
    strokeWidth: BLOCK_SURFACE.strokeWidth,
    filter: 'none',
  };
}

/**
 * Applies the dark-industrial matte theme directly onto a live SVG `<path>` element.
 */
export function applyBlockPathTheme(
  pathEl: SVGPathElement,
  category: string,
  state?: { hovered?: boolean; dragged?: boolean }
): void {
  const style = getBlockSvgStyle(category, state);
  pathEl.setAttribute('fill', style.fill);
  pathEl.setAttribute('stroke', style.stroke);
  pathEl.setAttribute('stroke-width', String(style.strokeWidth));
  pathEl.setAttribute('stroke-linejoin', 'round');
  pathEl.style.filter = 'none';
}

/**
 * Builds the subtle `4px` left category accent bar for `HAT`, `STACK`, and `C_BLOCK` SVG bodies.
 */
export function buildCategoryAccentBarSvg(
  category: string,
  x: number,
  y: number,
  height: number
): string {
  const stroke = getBlockCategoryColor(category);
  const clampedH = Math.max(8, height);
  return `<rect x="${x}" y="${y}" width="${BLOCK_SURFACE.accentBarWidth}" height="${clampedH}" rx="1.5" fill="${stroke}" />`;
}

/**
 * Generates an inline SVG `<path>` markup string styled strictly via `BlockTheme`.
 */
export function buildThemedBlockPathMarkup(
  pathD: string,
  category: string,
  opts?: { className?: string; hovered?: boolean; dragged?: boolean }
): string {
  const style = getBlockSvgStyle(category, opts);
  const cls = opts?.className ? ` class="${opts.className}"` : '';
  return `<path${cls} d="${pathD}" fill="${style.fill}" stroke="${style.stroke}" stroke-width="${style.strokeWidth}" stroke-linejoin="round" />`;
}

/**
 * Generates a dark recessed boolean/reporter socket `<path>` markup string (`#101217` / `#2a2f3a`).
 */
export function buildRecessedSocketMarkup(pathD: string): string {
  return `<path d="${pathD}" fill="${BLOCK_SURFACE.socketFill}" stroke="${BLOCK_SURFACE.socketStroke}" stroke-width="1.2" />`;
}

/**
 * Generates the flat, zero-blur magnetic snap preview ghost outline (`1.5px` dashed `#f59e0b`).
 */
export function buildSnapGhostPathMarkup(pathD: string): string {
  return `<path d="${pathD}" fill="${BLOCK_SURFACE.snapGhostFill}" stroke="${BLOCK_SURFACE.snapGhostStroke}" stroke-width="${BLOCK_SURFACE.snapGhostStrokeWidth}" stroke-dasharray="${BLOCK_SURFACE.snapGhostDashArray}" stroke-linejoin="round" />`;
}
