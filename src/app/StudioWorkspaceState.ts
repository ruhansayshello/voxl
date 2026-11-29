/**
 * StudioWorkspaceState.ts — Pure State Helpers for Consolidated 4-Tab Navigation,
 * Beginner vs. Pro Layout Mode, and Ctrl+K Quick Command Palette Search.
 */

export type StudioExperienceMode = 'beginner' | 'pro';

export type StudioWorkspaceModeId =
  | 'scene'
  | 'terrain'
  | 'builder'
  | 'scratch'
  | 'behaviors'
  | 'animator';

export type TopLevelStudioTab = 'world' | 'assets' | 'logic' | 'behaviors';

export interface TopLevelTabDef {
  id: TopLevelStudioTab;
  label: string;
  defaultWorkspace: StudioWorkspaceModeId;
  summary: string;
}

export const TOP_LEVEL_STUDIO_TABS: readonly TopLevelTabDef[] = [
  {
    id: 'world',
    label: 'World',
    defaultWorkspace: 'scene',
    summary: '3D Scene Editor & Terrain Sculpting',
  },
  {
    id: 'assets',
    label: 'Assets',
    defaultWorkspace: 'builder',
    summary: '3D Entity Maker & Keyframe Animator',
  },
  {
    id: 'logic',
    label: 'Logic',
    defaultWorkspace: 'scratch',
    summary: 'Visual Scratch Blocks & Extensions',
  },
  {
    id: 'behaviors',
    label: 'Behaviors',
    defaultWorkspace: 'behaviors',
    summary: 'Attachable Game Behaviours & Controls',
  },
] as const;

/**
 * Maps any internal 6-mode workspace ID to its parent 4-tab top navigation item.
 */
export function getTopLevelTabForWorkspace(mode: StudioWorkspaceModeId): TopLevelStudioTab {
  if (mode === 'scene' || mode === 'terrain') return 'world';
  if (mode === 'builder' || mode === 'animator') return 'assets';
  if (mode === 'scratch') return 'logic';
  return 'behaviors';
}

const EXPERIENCE_MODE_STORAGE_KEY = 'voxl_studio_experience_mode_v1';

export function loadStudioExperienceMode(): StudioExperienceMode {
  try {
    const raw = window.localStorage.getItem(EXPERIENCE_MODE_STORAGE_KEY);
    if (raw === 'pro' || raw === 'beginner') return raw;
  } catch {
    // Ignore storage errors in restricted environments
  }
  return 'beginner';
}

export function saveStudioExperienceMode(mode: StudioExperienceMode): void {
  try {
    window.localStorage.setItem(EXPERIENCE_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export type CommandPaletteCategory =
  | 'Action'
  | 'Workspace'
  | 'Object'
  | 'Template'
  | 'Behaviour'
  | 'Extension';

export interface StudioCommandItem {
  id: string;
  title: string;
  subtitle?: string;
  category: CommandPaletteCategory;
  shortcut?: string;
  keywords?: string[];
  run: () => void;
}

/**
 * Deterministic ranked search for the Ctrl+K Quick Command Palette.
 */
export function searchStudioCommands(
  query: string,
  items: readonly StudioCommandItem[],
  limit = 18
): StudioCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items.slice(0, limit);

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ item: StudioCommandItem; score: number }> = [];

  for (const item of items) {
    const title = item.title.toLowerCase();
    const sub = (item.subtitle || '').toLowerCase();
    const cat = item.category.toLowerCase();
    const kw = (item.keywords || []).join(' ').toLowerCase();
    const haystack = `${title} ${sub} ${cat} ${kw}`;

    let allMatch = true;
    for (const tok of tokens) {
      if (!haystack.includes(tok)) {
        allMatch = false;
        break;
      }
    }
    if (!allMatch) continue;

    let score = 10;
    if (title === q) score += 100;
    else if (title.startsWith(q)) score += 60;
    else if (title.includes(q)) score += 35;
    if (cat === q) score += 20;
    if (kw.includes(q)) score += 15;
    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
  return scored.slice(0, limit).map((s) => s.item);
}
