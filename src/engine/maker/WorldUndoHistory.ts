/**
 * WorldUndoHistory.ts — Multi-step Undo/Redo History, Clipboard Copy/Paste & Multi-Select Helpers
 *
 * Pure zero-dependency state manager for the Voxl Studio World Editor.
 * Snapshots scene entities, variables, selection, and serialized Scratch graphs
 * so any transform, spawn, duplicate, paste, delete, or behaviour change can be undone/redone.
 */

import type { VoxlGameEntity, VoxlGameProject } from './SceneRuntime';
import type { BlockWorkspaceGraph } from '../../editor/blocks/BlockRegistry';

export const MAX_WORLD_UNDO_STEPS = 40;

export interface WorldProjectSettings {
  gravity: number;
  timeOfDay: 'day' | 'sunset' | 'night';
  autosaveEnabled: boolean;
  autosaveIntervalSec: number;
  showGridOnBaseplate: boolean;
}

export const DEFAULT_WORLD_SETTINGS: WorldProjectSettings = {
  gravity: 28,
  timeOfDay: 'day',
  autosaveEnabled: true,
  autosaveIntervalSec: 30,
  showGridOnBaseplate: false,
};

export interface WorldEditorSnapshot {
  label: string;
  timestamp: number;
  projectName: string;
  entities: VoxlGameEntity[];
  variables: VoxlGameProject['variables'];
  blockGraphs: Record<string, BlockWorkspaceGraph>;
  selectedEntityIds: string[];
  settings: WorldProjectSettings;
}

export interface EntityClipboardPayload {
  copiedAt: number;
  entities: VoxlGameEntity[];
  blockGraphs: Record<string, BlockWorkspaceGraph>;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Captures a deep immutable snapshot of the current World Editor scene state.
 */
export function captureWorldSnapshot(params: {
  label: string;
  project: VoxlGameProject;
  blockGraphs: Map<string, BlockWorkspaceGraph> | Record<string, BlockWorkspaceGraph>;
  selectedEntityIds: readonly string[];
  settings: WorldProjectSettings;
}): WorldEditorSnapshot {
  const graphsObj: Record<string, BlockWorkspaceGraph> = {};
  if (params.blockGraphs instanceof Map) {
    for (const [k, v] of params.blockGraphs.entries()) {
      graphsObj[k] = deepClone(v);
    }
  } else {
    for (const [k, v] of Object.entries(params.blockGraphs)) {
      graphsObj[k] = deepClone(v);
    }
  }

  return {
    label: params.label,
    timestamp: Date.now(),
    projectName: params.project.name,
    entities: deepClone(params.project.entities),
    variables: { ...params.project.variables },
    blockGraphs: graphsObj,
    selectedEntityIds: [...params.selectedEntityIds],
    settings: { ...params.settings },
  };
}

/**
 * Multi-step Undo/Redo ring stack for World Editor operations.
 */
export class WorldUndoHistory {
  private undoStack: WorldEditorSnapshot[] = [];
  private redoStack: WorldEditorSnapshot[] = [];
  private readonly maxSteps: number;

  constructor(maxSteps = MAX_WORLD_UNDO_STEPS) {
    this.maxSteps = Math.max(5, maxSteps);
  }

  public push(snapshot: WorldEditorSnapshot): void {
    this.undoStack.push(deepClone(snapshot));
    while (this.undoStack.length > this.maxSteps) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public getUndoCount(): number {
    return this.undoStack.length;
  }

  public getRedoCount(): number {
    return this.redoStack.length;
  }

  public getLastUndoLabel(): string {
    return this.undoStack.length > 0
      ? this.undoStack[this.undoStack.length - 1].label
      : '';
  }

  public getLastRedoLabel(): string {
    return this.redoStack.length > 0
      ? this.redoStack[this.redoStack.length - 1].label
      : '';
  }

  /**
   * Pops the most recent undo snapshot and pushes `currentState` onto the redo stack.
   */
  public undo(currentState: WorldEditorSnapshot): WorldEditorSnapshot | null {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    this.redoStack.push(deepClone(currentState));
    while (this.redoStack.length > this.maxSteps) {
      this.redoStack.shift();
    }
    return deepClone(prev);
  }

  /**
   * Pops the most recent redo snapshot and pushes `currentState` onto the undo stack.
   */
  public redo(currentState: WorldEditorSnapshot): WorldEditorSnapshot | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push(deepClone(currentState));
    while (this.undoStack.length > this.maxSteps) {
      this.undoStack.shift();
    }
    return deepClone(next);
  }

  public clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}

// ============================================================================
// MULTI-SELECT & CLIPBOARD COPY/PASTE HELPERS
// ============================================================================

/**
 * Toggles an entity ID inside a multi-selection list cleanly while maintaining a primary ID.
 */
export function updateMultiSelection(
  currentIds: readonly string[],
  clickedId: string,
  additive: boolean
): { selectedIds: string[]; primaryId: string } {
  if (!clickedId) {
    return { selectedIds: [], primaryId: '' };
  }
  if (!additive) {
    return { selectedIds: [clickedId], primaryId: clickedId };
  }
  const exists = currentIds.includes(clickedId);
  if (exists) {
    const next = currentIds.filter((id) => id !== clickedId);
    return {
      selectedIds: next,
      primaryId: next[next.length - 1] ?? '',
    };
  }
  const next = [...currentIds, clickedId];
  return { selectedIds: next, primaryId: clickedId };
}

/**
 * Copies the selected entities (and their associated Scratch block graphs) into an immutable clipboard payload.
 */
export function copyEntitiesToClipboard(
  project: VoxlGameProject,
  selectedIds: readonly string[],
  blockGraphs: Map<string, BlockWorkspaceGraph>
): EntityClipboardPayload | null {
  const idSet = new Set(selectedIds);
  const picked = project.entities.filter((e) => idSet.has(e.id));
  if (picked.length === 0) return null;

  const graphs: Record<string, BlockWorkspaceGraph> = {};
  for (const ent of picked) {
    const g = blockGraphs.get(ent.id);
    if (g) graphs[ent.id] = deepClone(g);
  }

  return {
    copiedAt: Date.now(),
    entities: deepClone(picked),
    blockGraphs: graphs,
  };
}

/**
 * Pastes entities from a clipboard payload into `project`, assigning unique IDs, non-overlapping names,
 * a small horizontal offset, and cloned Scratch block graphs.
 */
export function pasteEntitiesFromClipboard(
  payload: EntityClipboardPayload,
  project: VoxlGameProject,
  blockGraphs: Map<string, BlockWorkspaceGraph>,
  offset: [number, number, number] = [2.0, 0, 2.0]
): VoxlGameEntity[] {
  const existingIds = new Set(project.entities.map((e) => e.id));
  const created: VoxlGameEntity[] = [];

  for (let i = 0; i < payload.entities.length; i++) {
    const src = payload.entities[i];
    const clone = deepClone(src);

    let newId = `${src.id}_copy_${Date.now().toString(36)}_${i}`;
    let bump = 1;
    while (existingIds.has(newId)) {
      newId = `${src.id}_copy_${bump++}`;
    }
    existingIds.add(newId);

    clone.id = newId;
    clone.name = src.name.endsWith(' Copy') ? `${src.name} ${created.length + 2}` : `${src.name} Copy`;
    clone.position = [
      Math.max(2, Math.min(62, src.position[0] + offset[0])),
      src.position[1] + offset[1],
      Math.max(2, Math.min(62, src.position[2] + offset[2])),
    ];
    clone.spawnPosition = [...clone.position];
    clone.velocity = [0, 0, 0];
    clone.lastCollisionByEntityId = {};

    project.entities.push(clone);
    created.push(clone);

    const srcGraph = payload.blockGraphs[src.id];
    if (srcGraph) {
      blockGraphs.set(newId, deepClone(srcGraph));
    }
  }

  return created;
}

/**
 * Deletes a batch of entity IDs from `project` and cleans up their Scratch graphs.
 */
export function deleteEntityBatch(
  project: VoxlGameProject,
  idsToDelete: readonly string[],
  blockGraphs: Map<string, BlockWorkspaceGraph>
): number {
  const removeSet = new Set(idsToDelete);
  const before = project.entities.length;
  project.entities = project.entities.filter((e) => !removeSet.has(e.id));
  for (const id of removeSet) {
    blockGraphs.delete(id);
  }
  return before - project.entities.length;
}
