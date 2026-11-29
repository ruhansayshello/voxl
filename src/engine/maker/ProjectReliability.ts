/**
 * ProjectReliability.ts — Autosave, Crash Recovery, Rolling Automatic Backups,
 * Project & Export Validation, Missing Asset Detection/Repair, and Guided JSON Import Recovery.
 *
 * 100% Zero External Dependencies.
 */

import type { VoxelWorld } from '../world/VoxelWorld';
import type { VoxlGameProject } from './SceneRuntime';
import { createEmptyVoxelModel, fillModelBox } from './VoxelModel';
import {
  SavedVoxlGameSnapshot,
  StorageLike,
  createGameSaveSnapshot,
} from './ProjectSaveStore';
import {
  BlockWorkspaceGraph,
  getBlockDefinition,
  isEntityDropdownSocket,
} from '../../editor/blocks/BlockRegistry';

export const VOXL_AUTOSAVE_KEY = 'voxl_studio_autosave_v1';
export const VOXL_BACKUPS_KEY = 'voxl_studio_auto_backups_v1';
export const VOXL_SESSION_DIRTY_KEY = 'voxl_studio_session_dirty_v1';
export const MAX_AUTO_BACKUPS = 8;

export interface AutoBackupEntry {
  backupId: string;
  reason: string;
  createdAt: string;
  snapshot: SavedVoxlGameSnapshot;
}

export interface AutoBackupSummary {
  backupId: string;
  reason: string;
  createdAt: string;
  projectName: string;
  entityCount: number;
  modelCount: number;
  solidVoxelCount: number;
}

export interface CrashRecoveryInfo {
  hasRecovery: boolean;
  wasUncleanExit: boolean;
  autosave: SavedVoxlGameSnapshot | null;
}

export type ValidationSeverity = 'error' | 'warning' | 'info';

export interface ProjectValidationIssue {
  id: string;
  category: 'asset' | 'script' | 'scene' | 'export';
  severity: ValidationSeverity;
  title: string;
  detail: string;
  entityId?: string;
  autoFixable?: boolean;
}

export interface ProjectValidationReport {
  valid: boolean;
  exportReady: boolean;
  errorCount: number;
  warningCount: number;
  missingModelIds: string[];
  brokenEntityRefs: Array<{ entityId: string; blockId: string; target: string }>;
  issues: ProjectValidationIssue[];
  checkedAt: string;
}

export interface JsonImportRecoveryResult<T = unknown> {
  ok: boolean;
  data?: T;
  repaired?: boolean;
  repairNote?: string;
  errorTitle?: string;
  errorDetail?: string;
  suggestion?: string;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return null;
}

// ============================================================================
// 1. AUTOSAVE & CRASH RECOVERY
// ============================================================================

export function markSessionActive(storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(VOXL_SESSION_DIRTY_KEY, JSON.stringify({ active: true, startedAt: new Date().toISOString() }));
  } catch {
    // Ignore quota errors
  }
}

export function markSessionCleanExit(storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(VOXL_SESSION_DIRTY_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function saveAutosaveSnapshot(
  params: {
    project: VoxlGameProject;
    world: VoxelWorld;
    showBaseplateGrid: boolean;
    blockGraphs?: Record<string, unknown>;
  },
  storage: StorageLike | null = getDefaultStorage()
): { ok: boolean; savedAt: string } {
  const snapshot = createGameSaveSnapshot({
    id: 'autosave_latest',
    name: params.project.name || 'Untitled Project',
    project: params.project,
    world: params.world,
    showBaseplateGrid: params.showBaseplateGrid,
    blockGraphs: params.blockGraphs,
  });
  if (!storage) return { ok: false, savedAt: snapshot.savedAt };
  try {
    storage.setItem(VOXL_AUTOSAVE_KEY, JSON.stringify(snapshot));
    return { ok: true, savedAt: snapshot.savedAt };
  } catch {
    return { ok: false, savedAt: snapshot.savedAt };
  }
}

export function loadAutosaveSnapshot(
  storage: StorageLike | null = getDefaultStorage()
): SavedVoxlGameSnapshot | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(VOXL_AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedVoxlGameSnapshot;
    if (!parsed || typeof parsed.name !== 'string' || !Array.isArray(parsed.worldRle)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearAutosaveSnapshot(storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(VOXL_AUTOSAVE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Checks whether a previous browser tab exited unexpectedly while an autosave exists.
 */
export function inspectCrashRecovery(
  storage: StorageLike | null = getDefaultStorage()
): CrashRecoveryInfo {
  if (!storage) return { hasRecovery: false, wasUncleanExit: false, autosave: null };
  const autosave = loadAutosaveSnapshot(storage);
  let wasUncleanExit = false;
  try {
    wasUncleanExit = Boolean(storage.getItem(VOXL_SESSION_DIRTY_KEY));
  } catch {
    wasUncleanExit = false;
  }
  return {
    hasRecovery: Boolean(autosave),
    wasUncleanExit,
    autosave,
  };
}

// ============================================================================
// 2. AUTOMATIC ROLLING BACKUPS
// ============================================================================

function readAllBackups(storage: StorageLike | null): AutoBackupEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(VOXL_BACKUPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is AutoBackupEntry =>
        Boolean(b && typeof b.backupId === 'string' && b.snapshot && Array.isArray(b.snapshot.worldRle))
    );
  } catch {
    return [];
  }
}

function writeAllBackups(storage: StorageLike | null, list: AutoBackupEntry[]): boolean {
  if (!storage) return false;
  try {
    storage.setItem(VOXL_BACKUPS_KEY, JSON.stringify(list));
    return true;
  } catch {
    // If localStorage is tight, trim oldest half and retry once
    try {
      storage.setItem(VOXL_BACKUPS_KEY, JSON.stringify(list.slice(0, Math.max(1, Math.floor(list.length / 2)))));
      return true;
    } catch {
      return false;
    }
  }
}

export function createAutomaticBackup(
  params: {
    reason: string;
    project: VoxlGameProject;
    world: VoxelWorld;
    showBaseplateGrid: boolean;
    blockGraphs?: Record<string, unknown>;
  },
  storage: StorageLike | null = getDefaultStorage()
): { ok: boolean; backupId: string; totalBackups: number } {
  const backupId = `bkp_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`;
  const snapshot = createGameSaveSnapshot({
    id: backupId,
    name: params.project.name || 'Untitled Project',
    project: params.project,
    world: params.world,
    showBaseplateGrid: params.showBaseplateGrid,
    blockGraphs: params.blockGraphs,
  });

  const entry: AutoBackupEntry = {
    backupId,
    reason: params.reason,
    createdAt: snapshot.savedAt,
    snapshot,
  };

  const backups = readAllBackups(storage);
  backups.unshift(entry);
  while (backups.length > MAX_AUTO_BACKUPS) {
    backups.pop();
  }
  const ok = writeAllBackups(storage, backups);
  return { ok, backupId, totalBackups: backups.length };
}

export function listAutomaticBackups(
  storage: StorageLike | null = getDefaultStorage()
): AutoBackupSummary[] {
  return readAllBackups(storage).map((b) => ({
    backupId: b.backupId,
    reason: b.reason,
    createdAt: b.createdAt,
    projectName: b.snapshot.name,
    entityCount: b.snapshot.meta?.entityCount ?? b.snapshot.entities?.length ?? 0,
    modelCount: b.snapshot.meta?.modelCount ?? Object.keys(b.snapshot.models || {}).length,
    solidVoxelCount: b.snapshot.meta?.solidVoxelCount ?? 0,
  }));
}

export function loadAutomaticBackup(
  backupId: string,
  storage: StorageLike | null = getDefaultStorage()
): AutoBackupEntry | null {
  return readAllBackups(storage).find((b) => b.backupId === backupId) ?? null;
}

// ============================================================================
// 3. PROJECT VALIDATION, MISSING ASSET DETECTION & AUTO-REPAIR
// ============================================================================

const BUILTIN_ENTITY_KEYWORDS = new Set([
  'ANY',
  'SELF',
  'PLAYER',
  'ENEMY',
  'GROUND',
  'WALL',
  'WATER',
  'HAZARD',
  'COLLECTIBLE',
  'NONE',
  '',
]);

/**
 * Runs a full diagnostic & pre-export validation pass over the project, models, entities, and Scratch graphs.
 */
export function validateProject(params: {
  project: VoxlGameProject;
  blockGraphs: Map<string, BlockWorkspaceGraph> | Record<string, BlockWorkspaceGraph>;
  solidVoxelCount?: number;
}): ProjectValidationReport {
  const { project } = params;
  const issues: ProjectValidationIssue[] = [];
  const missingModelSet = new Set<string>();
  const brokenEntityRefs: Array<{ entityId: string; blockId: string; target: string }> = [];

  const entityIds = new Set<string>();
  const entityNamesLower = new Set<string>();
  const entityTagsLower = new Set<string>();

  for (const ent of project.entities) {
    entityNamesLower.add(ent.name.trim().toLowerCase());
    if (ent.tag) entityTagsLower.add(ent.tag.trim().toLowerCase());
  }

  // 1. Check project structure & entities
  if (!project.name || !project.name.trim()) {
    issues.push({
      id: 'proj_unnamed',
      category: 'scene',
      severity: 'warning',
      title: 'Project has no title',
      detail: 'Give your game a name in Project Settings before exporting.',
    });
  }

  if (project.entities.length === 0) {
    issues.push({
      id: 'scene_empty_entities',
      category: 'export',
      severity: 'warning',
      title: 'No objects in the scene',
      detail: 'Add at least one voxel model or player character so the exported game has interactive content.',
    });
  }

  if (typeof params.solidVoxelCount === 'number' && params.solidVoxelCount === 0) {
    issues.push({
      id: 'scene_empty_world',
      category: 'export',
      severity: 'warning',
      title: 'Terrain has 0 solid blocks',
      detail: 'Entities with gravity will fall indefinitely without a baseplate or terrain blocks.',
    });
  }

  for (const ent of project.entities) {
    if (entityIds.has(ent.id)) {
      issues.push({
        id: `dup_id_${ent.id}`,
        category: 'scene',
        severity: 'error',
        title: `Duplicate object ID "${ent.id}"`,
        detail: `Two objects share the internal ID "${ent.id}", which can cause unexpected behaviour.`,
        entityId: ent.id,
        autoFixable: true,
      });
    }
    entityIds.add(ent.id);

    // Missing model asset check
    const model = project.models[ent.modelId];
    if (!model) {
      missingModelSet.add(ent.modelId);
      issues.push({
        id: `missing_model_${ent.id}`,
        category: 'asset',
        severity: 'error',
        title: `Missing voxel model "${ent.modelId}"`,
        detail: `Object "${ent.name}" references model "${ent.modelId}", which is missing from the Asset Library.`,
        entityId: ent.id,
        autoFixable: true,
      });
    } else if (!model.frames || model.frames.length === 0) {
      issues.push({
        id: `empty_model_frames_${ent.modelId}`,
        category: 'asset',
        severity: 'error',
        title: `Model "${model.name}" has 0 frames`,
        detail: 'Every voxel model needs at least 1 frame to render in 3D.',
        entityId: ent.id,
        autoFixable: true,
      });
    }

    // Out-of-bounds spawn warning
    const [x, y, z] = ent.position;
    if (x < -8 || x > 72 || y < -8 || y > 48 || z < -8 || z > 72) {
      issues.push({
        id: `oob_${ent.id}`,
        category: 'scene',
        severity: 'warning',
        title: `"${ent.name}" is outside world bounds`,
        detail: `Position (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) is far outside the 64x32x64 world grid.`,
        entityId: ent.id,
      });
    }
  }

  // 2. Scan all Scratch block graphs for missing references & detached scripts
  const graphEntries: Array<[string, BlockWorkspaceGraph]> =
    params.blockGraphs instanceof Map
      ? Array.from(params.blockGraphs.entries())
      : Object.entries(params.blockGraphs);

  for (const [ownerId, graph] of graphEntries) {
    const owner = project.entities.find((e) => e.id === ownerId);
    if (!owner) continue;
    const ownerModel = project.models[owner.modelId];
    const validClipNames = new Set(
      Object.values(ownerModel?.clips || {}).map((c) => c.name.trim().toLowerCase())
    );

    const blocks = Object.values(graph.blocks || {});
    for (const blk of blocks) {
      const def = getBlockDefinition(blk.opcode);
      if (!def) {
        issues.push({
          id: `unknown_opcode_${ownerId}_${blk.id}`,
          category: 'script',
          severity: 'error',
          title: `Unknown Scratch block "${blk.opcode}"`,
          detail: `Object "${owner.name}" contains an unrecognized block opcode.`,
          entityId: ownerId,
        });
        continue;
      }

      // Check entity dropdown references
      for (const tok of def.tokens) {
        if (tok.kind !== 'socket' || !tok.socketName) continue;
        const inp = blk.inputs[tok.socketName];
        if (!inp || inp.blockId) continue;

        if (isEntityDropdownSocket(blk.opcode, tok.socketName)) {
          const val = String(inp.literal ?? '').trim();
          const upper = val.toUpperCase();
          if (
            val &&
            !BUILTIN_ENTITY_KEYWORDS.has(upper) &&
            !entityIds.has(val) &&
            !entityNamesLower.has(val.toLowerCase()) &&
            !entityTagsLower.has(val.toLowerCase())
          ) {
            brokenEntityRefs.push({ entityId: ownerId, blockId: blk.id, target: val });
            issues.push({
              id: `missing_ref_${ownerId}_${blk.id}_${tok.socketName}`,
              category: 'script',
              severity: 'error',
              title: `Missing object reference "${val}"`,
              detail: `In "${owner.name}"'s Scratch script, block "${blk.opcode}" targets "${val}" which no longer exists in the scene.`,
              entityId: ownerId,
            });
          }
        }

        // Check animation clip reference if the model defines clips
        if (
          (blk.opcode === 'anim_play' ||
            blk.opcode === 'anim_play_once' ||
            blk.opcode === 'anim_loop' ||
            blk.opcode === 'play_animation_once') &&
          (tok.socketName === 'CLIP' || tok.socketName === 'NAME') &&
          validClipNames.size > 0
        ) {
          const clipVal = String(inp.literal ?? '').trim().toLowerCase();
          if (clipVal && clipVal !== 'default' && !validClipNames.has(clipVal)) {
            issues.push({
              id: `missing_clip_${ownerId}_${blk.id}`,
              category: 'script',
              severity: 'warning',
              title: `Animation clip "${inp.literal}" not found on "${owner.name}"`,
              detail: `Available clips: ${Object.values(ownerModel?.clips || {}).map((c) => c.name).join(', ')}.`,
              entityId: ownerId,
            });
          }
        }
      }
    }
  }

  // 3. Export playability hint (player / controllable object)
  const hasControllable = project.entities.some(
    (e) =>
      e.tag === 'player' ||
      e.behaviors.some(
        (b) => b.enabled && (b.type === 'platformer' || b.type === 'topDown')
      )
  );
  if (project.entities.length > 0 && !hasControllable) {
    issues.push({
      id: 'export_no_player',
      category: 'export',
      severity: 'info',
      title: 'No player-controlled object detected',
      detail: 'Attach a Platformer, Top-Down, or Vehicle behaviour if you want WASD controls in Play Mode.',
    });
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    valid: errorCount === 0,
    exportReady: errorCount === 0,
    errorCount,
    warningCount,
    missingModelIds: Array.from(missingModelSet),
    brokenEntityRefs,
    issues,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Automatically repairs missing voxel models, empty frames, and duplicate entity IDs so projects stay loadable.
 */
export function repairMissingAssets(project: VoxlGameProject): {
  repairedCount: number;
  summary: string[];
} {
  const summary: string[] = [];
  let repairedCount = 0;

  // 1. Deduplicate entity IDs
  const seen = new Set<string>();
  for (const ent of project.entities) {
    if (seen.has(ent.id)) {
      const oldId = ent.id;
      let suffix = 2;
      while (seen.has(`${oldId}_${suffix}`)) suffix++;
      ent.id = `${oldId}_${suffix}`;
      repairedCount++;
      summary.push(`Renamed duplicate object ID "${oldId}" -> "${ent.id}".`);
    }
    seen.add(ent.id);
  }

  // 2. Recreate any missing models as visible amber placeholder cubes so meshes render safely
  for (const ent of project.entities) {
    const existing = project.models[ent.modelId];
    if (!existing) {
      const modelId = ent.modelId || `recovered_model_${repairedCount + 1}`;
      ent.modelId = modelId;
      const fallback = createEmptyVoxelModel(modelId, `${ent.name} (Recovered)`, 6, 6, 6, 0.25);
      fillModelBox(fallback, 0, 1, 0, 1, 4, 4, 4, 2);
      project.models[modelId] = fallback;
      repairedCount++;
      summary.push(`Created recovered placeholder model "${modelId}" for "${ent.name}".`);
    } else if (!existing.frames || existing.frames.length === 0) {
      existing.frames = [new Uint8Array(existing.width * existing.height * existing.depth)];
      fillModelBox(existing, 0, 0, 0, 0, Math.min(3, existing.width - 1), Math.min(3, existing.height - 1), Math.min(3, existing.depth - 1), 2);
      repairedCount++;
      summary.push(`Restored empty frame on model "${existing.name}".`);
    }
  }

  return { repairedCount, summary };
}

// ============================================================================
// 4. GUIDED FAILED-IMPORT JSON RECOVERY
// ============================================================================

/**
 * Safely parses user-pasted JSON with automatic common-mistake cleanup (code fences, trailing commas)
 * and returns clear, human-friendly recovery hints when parsing still fails.
 */
export function parseAndRecoverJsonImport<T = unknown>(
  rawText: string
): JsonImportRecoveryResult<T> {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      errorTitle: 'Nothing to import',
      errorDetail: 'The JSON input is empty.',
      suggestion: 'Paste a saved Voxl Scratch or Project JSON block and try again.',
    };
  }

  // First try direct strict parse
  try {
    return { ok: true, data: JSON.parse(trimmed) as T, repaired: false };
  } catch (firstErr) {
    // Attempt safe cleanup: strip ```json fences, smart quotes, and trailing commas before } or ]
    const cleaned = trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/,\s*([}\]])/g, '$1')
      .trim();

    try {
      const recovered = JSON.parse(cleaned) as T;
      return {
        ok: true,
        data: recovered,
        repaired: true,
        repairNote: 'Automatically cleaned formatting issues (markdown fences, smart quotes, or trailing commas).',
      };
    } catch {
      const rawMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      const posMatch = rawMsg.match(/position\s+(\d+)/i);
      let locationHint = '';
      if (posMatch) {
        const idx = Number(posMatch[1]);
        const before = trimmed.slice(0, idx);
        const line = before.split('\n').length;
        const col = idx - before.lastIndexOf('\n');
        locationHint = ` near line ${line}, column ${col}`;
      }
      return {
        ok: false,
        errorTitle: `Invalid JSON syntax${locationHint}`,
        errorDetail: rawMsg,
        suggestion:
          'Check for a missing closing brace "}" or bracket "]", unquoted keys, or truncated paste text. Your current workspace was left untouched.',
      };
    }
  }
}
