/**
 * ScratchExtensions.ts — Modular Scratch 3.0-Style Extension System for Voxl Studio
 *
 * Keeps the Scratch Logic toolbox clean and approachable by showing only the
 * 7 essential Core categories by default, while allowing creators to add
 * optional domain extensions (Physics, Vehicles, Voxel World, Camera, AI,
 * Audio, UI, Multiplayer, etc.) on demand.
 *
 * Existing projects and templates automatically activate any extension whose
 * blocks appear in the graph so nothing ever breaks or disappears.
 */

import {
  BLOCK_DEFINITIONS,
  BlockDefinition,
  BlockWorkspaceGraph,
  SCRATCH_CATEGORIES,
  ScratchCategoryId,
  ScratchCategoryMeta,
} from './BlockRegistry';

export interface ScratchExtensionMeta {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  color: string;
  categories: readonly ScratchCategoryId[];
  recommendedFor?: string;
}

/**
 * The 7 essential Scratch categories always available in every script.
 */
export const CORE_SCRATCH_CATEGORIES: readonly ScratchCategoryId[] = [
  'events',
  'motion',
  'control',
  'sensing',
  'operators',
  'variables',
  'looks',
] as const;

const CORE_CATEGORY_SET = new Set<ScratchCategoryId>(CORE_SCRATCH_CATEGORIES);

/**
 * Modular Scratch Extensions covering all remaining 17 engine block categories.
 * Every non-core ScratchCategoryId maps to exactly one extension.
 */
export const SCRATCH_EXTENSIONS: readonly ScratchExtensionMeta[] = [
  {
    id: 'physics',
    name: 'Physics & Forces',
    shortLabel: 'PHY',
    description: 'Apply forces, impulses, gravity, torque, explosions, and rigid-body settings.',
    color: '#f43f5e',
    categories: ['physics'],
    recommendedFor: 'Action, Destruction, Platformers',
  },
  {
    id: 'voxel',
    name: 'Voxel World & Terrain',
    shortLabel: 'VOX',
    description: 'Dig, place, damage, and generate voxels, chunks, weather, and procedural worlds.',
    color: '#06b6d4',
    categories: ['voxel', 'procedural'],
    recommendedFor: 'Sandboxes, Building, Mining',
  },
  {
    id: 'vehicle',
    name: 'Vehicles & Racing',
    shortLabel: 'VEH',
    description: 'Tune engine power, steering, drift, suspension, nitro boost, and enter/exit cars.',
    color: '#ef4444',
    categories: ['vehicle'],
    recommendedFor: 'Driving, Racing, Drift Games',
  },
  {
    id: 'camera',
    name: 'Camera & Cinematics',
    shortLabel: 'CAM',
    description: 'Follow targets smoothly, shake camera on impact, change FOV, and screen-to-world rays.',
    color: '#0ea5e9',
    categories: ['camera'],
    recommendedFor: 'All 3D Games',
  },
  {
    id: 'animation',
    name: 'Animation & Timelines',
    shortLabel: 'ANM',
    description: 'Trigger voxel clips, blend poses, rotate body pivots, and sequence cutscenes.',
    color: '#d946ef',
    categories: ['animation', 'timelines'],
    recommendedFor: 'Characters, Cutscenes, Bosses',
  },
  {
    id: 'ui',
    name: 'UI & HUD Builder',
    shortLabel: 'UI',
    description: 'Show notifications, dialogue boxes, buttons, sliders, progress bars, and HUD text.',
    color: '#14b8a6',
    categories: ['ui'],
    recommendedFor: 'Menus, Dialogues, Scoreboards',
  },
  {
    id: 'audio',
    name: 'Audio & Music',
    shortLabel: 'AUD',
    description: 'Play sound effects, background music, pitch shifts, fades, and 3D spatial audio.',
    color: '#eab308',
    categories: ['audio'],
    recommendedFor: 'Juice, Feedback, Atmosphere',
  },
  {
    id: 'scene',
    name: 'Game Flow & Objects',
    shortLabel: 'SCN',
    description: 'Load levels, checkpoints, win/game-over screens, spawning, and object tags.',
    color: '#22c55e',
    categories: ['scene', 'objects'],
    recommendedFor: 'Complete Games, Levels, Waves',
  },
  {
    id: 'ai',
    name: 'NPC AI & Pathfinding',
    shortLabel: 'AI',
    description: 'Patrol routes, chase players, flee hazards, vision cones, and waypoint navigation.',
    color: '#c084fc',
    categories: ['ai'],
    recommendedFor: 'Enemies, Companions, Arenas',
  },
  {
    id: 'particles',
    name: 'Particles & VFX',
    shortLabel: 'VFX',
    description: 'Spawn sparks, smoke, trails, explosions, bloom flashes, and hit effects.',
    color: '#fb923c',
    categories: ['particles'],
    recommendedFor: 'Combat, Boosts, Magic',
  },
  {
    id: 'multiplayer',
    name: 'Multiplayer & P2P',
    shortLabel: 'NET',
    description: 'Create rooms, handle players joining/leaving, and sync variables over the network.',
    color: '#6366f1',
    categories: ['multiplayer'],
    recommendedFor: 'Co-op & Competitive Online',
  },
  {
    id: 'functions',
    name: 'My Blocks (Custom Functions)',
    shortLabel: 'FN',
    description: 'Define reusable custom blocks with parameters and return values.',
    color: '#fb7185',
    categories: ['functions'],
    recommendedFor: 'Clean Reusable Scripts',
  },
  {
    id: 'devtools',
    name: 'Input & Dev Tools',
    shortLabel: 'DEV',
    description: 'Custom input bindings, gamepad axes, console logs, gizmos, and performance checks.',
    color: '#94a3b8',
    categories: ['input', 'debug'],
    recommendedFor: 'Power Users & Debugging',
  },
] as const;

const EXT_BY_ID = new Map<string, ScratchExtensionMeta>();
const EXT_BY_CATEGORY = new Map<ScratchCategoryId, ScratchExtensionMeta>();

for (const ext of SCRATCH_EXTENSIONS) {
  EXT_BY_ID.set(ext.id, ext);
  for (const cat of ext.categories) {
    EXT_BY_CATEGORY.set(cat, ext);
  }
}

export function isCoreScratchCategory(categoryId: ScratchCategoryId): boolean {
  return CORE_CATEGORY_SET.has(categoryId);
}

export function getExtensionById(extensionId: string): ScratchExtensionMeta | undefined {
  return EXT_BY_ID.get(extensionId);
}

export function getExtensionForCategory(
  categoryId: ScratchCategoryId
): ScratchExtensionMeta | undefined {
  return EXT_BY_CATEGORY.get(categoryId);
}

export function getExtensionBlockCount(extensionId: string): number {
  const ext = EXT_BY_ID.get(extensionId);
  if (!ext) return 0;
  const catSet = new Set<ScratchCategoryId>(ext.categories);
  let count = 0;
  for (const def of Object.values(BLOCK_DEFINITIONS)) {
    if (catSet.has(def.category)) count++;
  }
  return count;
}

/**
 * Detects which optional extensions are actively referenced by existing blocks in a graph.
 */
export function detectUsedExtensionsInGraph(graph: BlockWorkspaceGraph): string[] {
  const used = new Set<string>();
  for (const blk of Object.values(graph.blocks || {})) {
    const def = BLOCK_DEFINITIONS[blk.opcode];
    if (!def) continue;
    const ext = EXT_BY_CATEGORY.get(def.category);
    if (ext) used.add(ext.id);
  }
  return Array.from(used);
}

/**
 * Returns the complete set of enabled extension IDs for a graph:
 * explicitly enabled extensions + any extension used by blocks already on canvas.
 */
export function getEffectiveEnabledExtensions(graph: BlockWorkspaceGraph): string[] {
  const set = new Set<string>(graph.enabledExtensions || []);
  for (const usedId of detectUsedExtensionsInGraph(graph)) {
    set.add(usedId);
  }
  return Array.from(set);
}

/**
 * Returns the ordered list of ScratchCategoryMeta visible in the toolbox rail:
 * the 7 Core categories first, followed by categories from enabled extensions.
 */
export function getVisibleCategoriesForGraph(graph: BlockWorkspaceGraph): ScratchCategoryMeta[] {
  const enabledExts = new Set<string>(getEffectiveEnabledExtensions(graph));
  const byId = new Map<ScratchCategoryId, ScratchCategoryMeta>();
  for (const c of SCRATCH_CATEGORIES) byId.set(c.id, c);

  const result: ScratchCategoryMeta[] = [];
  for (const coreId of CORE_SCRATCH_CATEGORIES) {
    const meta = byId.get(coreId);
    if (meta) result.push(meta);
  }
  for (const ext of SCRATCH_EXTENSIONS) {
    if (!enabledExts.has(ext.id)) continue;
    for (const catId of ext.categories) {
      const meta = byId.get(catId);
      if (meta && !result.some((r) => r.id === meta.id)) {
        result.push(meta);
      }
    }
  }
  return result;
}

export function getVisibleCategoryIdSet(graph: BlockWorkspaceGraph): Set<ScratchCategoryId> {
  return new Set(getVisibleCategoriesForGraph(graph).map((c) => c.id));
}

/**
 * Adds an extension to the graph (idempotent). Returns true if newly added.
 */
export function addExtensionToGraph(graph: BlockWorkspaceGraph, extensionId: string): boolean {
  if (!EXT_BY_ID.has(extensionId)) return false;
  const current = new Set<string>(getEffectiveEnabledExtensions(graph));
  const existed = current.has(extensionId);
  current.add(extensionId);
  graph.enabledExtensions = Array.from(current);
  return !existed;
}

/**
 * Removes an extension from the graph if none of its blocks are currently placed on canvas.
 */
export function removeExtensionFromGraph(
  graph: BlockWorkspaceGraph,
  extensionId: string
): { removed: boolean; reason?: string } {
  const used = new Set(detectUsedExtensionsInGraph(graph));
  if (used.has(extensionId)) {
    const ext = EXT_BY_ID.get(extensionId);
    return {
      removed: false,
      reason: `Cannot remove "${ext?.name || extensionId}" while blocks from it are used on the canvas.`,
    };
  }
  const current = (graph.enabledExtensions || []).filter((id) => id !== extensionId);
  graph.enabledExtensions = current;
  return { removed: true };
}

export interface DisabledExtensionSearchHint {
  extension: ScratchExtensionMeta;
  matchCount: number;
  sampleBlockLabels: string[];
}

function blockMatchesQuery(def: BlockDefinition, q: string): boolean {
  if (def.opcode.toLowerCase().includes(q)) return true;
  if (def.category.toLowerCase().includes(q)) return true;
  if (def.tooltip.toLowerCase().includes(q)) return true;
  const text = def.tokens
    .map((t) => (t.kind === 'label' ? t.text || '' : t.socketName || ''))
    .join(' ')
    .toLowerCase();
  return text.includes(q);
}

/**
 * When a user searches in the Scratch block flyout, also reports matches inside
 * not-yet-added extensions so they can enable the extension with a single click.
 */
export function findDisabledExtensionMatches(
  query: string,
  graph: BlockWorkspaceGraph
): DisabledExtensionSearchHint[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const enabled = new Set(getEffectiveEnabledExtensions(graph));
  const hints: DisabledExtensionSearchHint[] = [];

  for (const ext of SCRATCH_EXTENSIONS) {
    if (enabled.has(ext.id)) continue;
    const catSet = new Set<ScratchCategoryId>(ext.categories);
    let matchCount = 0;
    const sampleBlockLabels: string[] = [];

    const extNameMatches =
      ext.name.toLowerCase().includes(q) || ext.description.toLowerCase().includes(q);

    for (const def of Object.values(BLOCK_DEFINITIONS)) {
      if (!catSet.has(def.category)) continue;
      if (extNameMatches || blockMatchesQuery(def, q)) {
        matchCount++;
        if (sampleBlockLabels.length < 3) {
          const lbl = def.tokens
            .map((t) => (t.kind === 'label' ? t.text || '' : `[${t.socketName}]`))
            .join(' ')
            .trim();
          sampleBlockLabels.push(lbl || def.opcode);
        }
      }
    }

    if (matchCount > 0) {
      hints.push({ extension: ext, matchCount, sampleBlockLabels });
    }
  }

  return hints.sort((a, b) => b.matchCount - a.matchCount);
}
