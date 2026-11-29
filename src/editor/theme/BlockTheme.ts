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
  | 'motion'
  | 'control'
  | 'sensing'
  | 'physics'
  | 'variables'
  | 'operators'
  | 'looks'
  | 'animation'
  | 'camera'
  | 'ui'
  | 'audio'
  | 'voxel'
  | 'vehicle'
  | 'multiplayer'
  | 'scene'
  | 'input'
  | 'ai'
  | 'particles'
  | 'debug'
  | 'objects'
  | 'functions'
  | 'timelines'
  | 'procedural';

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
  motion: { id: 'motion', label: 'Motion', shortLabel: 'MOT', stroke: '#3b82f6', tint: 'rgba(59, 130, 246, 0.14)' },
  events: { id: 'events', label: 'Events', shortLabel: 'EVT', stroke: '#f59e0b', tint: 'rgba(245, 158, 11, 0.14)' },
  control: { id: 'control', label: 'Control', shortLabel: 'CTL', stroke: '#a855f7', tint: 'rgba(168, 85, 247, 0.14)' },
  sensing: { id: 'sensing', label: 'Sensing', shortLabel: 'SNS', stroke: '#10b981', tint: 'rgba(16, 185, 129, 0.14)' },
  physics: { id: 'physics', label: 'Physics', shortLabel: 'PHY', stroke: '#f43f5e', tint: 'rgba(244, 63, 94, 0.14)' },
  variables: { id: 'variables', label: 'Variables & Data', shortLabel: 'VAR', stroke: '#f97316', tint: 'rgba(249, 115, 22, 0.14)' },
  operators: { id: 'operators', label: 'Operators', shortLabel: 'OPS', stroke: '#84cc16', tint: 'rgba(132, 204, 22, 0.14)' },
  looks: { id: 'looks', label: 'Appearance', shortLabel: 'MAT', stroke: '#ec4899', tint: 'rgba(236, 72, 153, 0.14)' },
  animation: { id: 'animation', label: 'Animation', shortLabel: 'ANM', stroke: '#d946ef', tint: 'rgba(217, 70, 239, 0.14)' },
  camera: { id: 'camera', label: 'Camera', shortLabel: 'CAM', stroke: '#0ea5e9', tint: 'rgba(14, 165, 233, 0.14)' },
  ui: { id: 'ui', label: 'UI & HUD', shortLabel: 'UI', stroke: '#14b8a6', tint: 'rgba(20, 184, 166, 0.14)' },
  audio: { id: 'audio', label: 'Audio', shortLabel: 'AUD', stroke: '#eab308', tint: 'rgba(234, 179, 8, 0.14)' },
  voxel: { id: 'voxel', label: 'World & Voxel', shortLabel: 'VOX', stroke: '#06b6d4', tint: 'rgba(6, 182, 212, 0.14)' },
  vehicle: { id: 'vehicle', label: 'Vehicle', shortLabel: 'VEH', stroke: '#ef4444', tint: 'rgba(239, 68, 68, 0.14)' },
  multiplayer: { id: 'multiplayer', label: 'Multiplayer', shortLabel: 'NET', stroke: '#6366f1', tint: 'rgba(99, 102, 241, 0.14)' },
  scene: { id: 'scene', label: 'Game & Scene', shortLabel: 'SCN', stroke: '#22c55e', tint: 'rgba(34, 197, 94, 0.14)' },
  input: { id: 'input', label: 'Input', shortLabel: 'INP', stroke: '#38bdf8', tint: 'rgba(56, 189, 248, 0.14)' },
  ai: { id: 'ai', label: 'Advanced AI', shortLabel: 'AI', stroke: '#c084fc', tint: 'rgba(192, 132, 252, 0.14)' },
  particles: { id: 'particles', label: 'Particles & FX', shortLabel: 'VFX', stroke: '#fb923c', tint: 'rgba(251, 146, 60, 0.14)' },
  debug: { id: 'debug', label: 'Debug & Dev', shortLabel: 'DBG', stroke: '#94a3b8', tint: 'rgba(148, 163, 184, 0.14)' },
  objects: { id: 'objects', label: 'Object Mgmt', shortLabel: 'OBJ', stroke: '#2dd4bf', tint: 'rgba(45, 212, 191, 0.14)' },
  functions: { id: 'functions', label: 'Custom Blocks', shortLabel: 'FN', stroke: '#fb7185', tint: 'rgba(251, 113, 133, 0.14)' },
  timelines: { id: 'timelines', label: 'Timelines', shortLabel: 'SEQ', stroke: '#a3e635', tint: 'rgba(163, 230, 53, 0.14)' },
  procedural: { id: 'procedural', label: 'Procedural', shortLabel: 'GEN', stroke: '#facc15', tint: 'rgba(250, 204, 21, 0.14)' },
};

export const BLOCK_CATEGORY_LIST: readonly BlockCategoryThemeSpec[] = [
  BLOCK_CATEGORY_THEME.motion,
  BLOCK_CATEGORY_THEME.events,
  BLOCK_CATEGORY_THEME.control,
  BLOCK_CATEGORY_THEME.sensing,
  BLOCK_CATEGORY_THEME.physics,
  BLOCK_CATEGORY_THEME.variables,
  BLOCK_CATEGORY_THEME.operators,
  BLOCK_CATEGORY_THEME.looks,
  BLOCK_CATEGORY_THEME.animation,
  BLOCK_CATEGORY_THEME.camera,
  BLOCK_CATEGORY_THEME.ui,
  BLOCK_CATEGORY_THEME.audio,
  BLOCK_CATEGORY_THEME.voxel,
  BLOCK_CATEGORY_THEME.vehicle,
  BLOCK_CATEGORY_THEME.multiplayer,
  BLOCK_CATEGORY_THEME.scene,
  BLOCK_CATEGORY_THEME.input,
  BLOCK_CATEGORY_THEME.ai,
  BLOCK_CATEGORY_THEME.particles,
  BLOCK_CATEGORY_THEME.debug,
  BLOCK_CATEGORY_THEME.objects,
  BLOCK_CATEGORY_THEME.functions,
  BLOCK_CATEGORY_THEME.timelines,
  BLOCK_CATEGORY_THEME.procedural,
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
