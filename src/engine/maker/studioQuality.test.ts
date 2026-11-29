import test from 'node:test';
import assert from 'node:assert/strict';

import { createDemoVoxelWorld } from '../../demo/worldGenerator';
import { createDefaultGameProject } from './SceneRuntime';
import {
  captureWorldSnapshot,
  copyEntitiesToClipboard,
  DEFAULT_WORLD_SETTINGS,
  deleteEntityBatch,
  pasteEntitiesFromClipboard,
  updateMultiSelection,
  WorldUndoHistory,
} from './WorldUndoHistory';
import {
  createAutomaticBackup,
  inspectCrashRecovery,
  listAutomaticBackups,
  loadAutomaticBackup,
  markSessionActive,
  markSessionCleanExit,
  parseAndRecoverJsonImport,
  repairMissingAssets,
  saveAutosaveSnapshot,
  validateProject,
} from './ProjectReliability';
import { buildStarterTemplate, STARTER_TEMPLATES } from './StarterTemplates';
import {
  analyzeBlockGraph,
  BlockGraphHistory,
  collectVariableInspectorSnapshot,
  getBlockHelpInfo,
  ScratchStepDebugger,
} from '../../editor/blocks/BlockDiagnostics';
import {
  BLOCK_DEFINITIONS,
  BlockWorkspaceGraph,
  createWorkspaceBlock,
} from '../../editor/blocks/BlockRegistry';
import { ScratchRuntimeEngine } from '../../editor/blocks/ScratchRuntimeEngine';
import { StorageLike } from './ProjectSaveStore';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
}

test('WorldUndoHistory: multi-step undo/redo, multi-select, copy/paste, and batch delete', () => {
  const world = createDemoVoxelWorld();
  const project = createDefaultGameProject(world);
  const blockGraphs = new Map<string, BlockWorkspaceGraph>();
  const history = new WorldUndoHistory(10);

  const initialCount = project.entities.length;
  assert.ok(initialCount >= 2);

  // Multi-select two entities
  let sel = updateMultiSelection([], project.entities[0].id, false);
  sel = updateMultiSelection(sel.selectedIds, project.entities[1].id, true);
  assert.equal(sel.selectedIds.length, 2);

  // Snapshot before paste
  history.push(
    captureWorldSnapshot({
      label: 'Paste 2 Objects',
      project,
      blockGraphs,
      selectedEntityIds: sel.selectedIds,
      settings: DEFAULT_WORLD_SETTINGS,
    })
  );

  // Copy & Paste
  const clip = copyEntitiesToClipboard(project, sel.selectedIds, blockGraphs);
  assert.ok(clip && clip.entities.length === 2);
  const pasted = pasteEntitiesFromClipboard(clip!, project, blockGraphs, [3, 0, 3]);
  assert.equal(pasted.length, 2);
  assert.equal(project.entities.length, initialCount + 2);

  // Batch delete pasted
  history.push(
    captureWorldSnapshot({
      label: 'Delete 2 Objects',
      project,
      blockGraphs,
      selectedEntityIds: pasted.map((e) => e.id),
      settings: DEFAULT_WORLD_SETTINGS,
    })
  );
  const deleted = deleteEntityBatch(project, pasted.map((e) => e.id), blockGraphs);
  assert.equal(deleted, 2);
  assert.equal(project.entities.length, initialCount);

  // Undo delete -> restores pasted copies
  const afterUndo1 = history.undo(
    captureWorldSnapshot({
      label: 'Current',
      project,
      blockGraphs,
      selectedEntityIds: [],
      settings: DEFAULT_WORLD_SETTINGS,
    })
  );
  assert.ok(afterUndo1);
  assert.equal(afterUndo1!.entities.length, initialCount + 2);

  // Undo paste -> restores initial state
  const afterUndo2 = history.undo(afterUndo1!);
  assert.ok(afterUndo2);
  assert.equal(afterUndo2!.entities.length, initialCount);

  // Redo paste -> restores pasted copies again
  const afterRedo = history.redo(afterUndo2!);
  assert.ok(afterRedo);
  assert.equal(afterRedo!.entities.length, initialCount + 2);
});

test('ProjectReliability: autosave, crash recovery, rolling backups, validation & auto-repair', () => {
  const storage = createMemoryStorage();
  const world = createDemoVoxelWorld();
  const project = createDefaultGameProject(world);

  // Simulate unclean crash after autosave
  markSessionActive(storage);
  const autoRes = saveAutosaveSnapshot(
    { project, world, showBaseplateGrid: false },
    storage
  );
  assert.equal(autoRes.ok, true);

  const crashInfo = inspectCrashRecovery(storage);
  assert.equal(crashInfo.hasRecovery, true);
  assert.equal(crashInfo.wasUncleanExit, true);
  assert.ok(crashInfo.autosave);

  markSessionCleanExit(storage);
  assert.equal(inspectCrashRecovery(storage).wasUncleanExit, false);

  // Rolling automatic backups
  const b1 = createAutomaticBackup({ reason: 'Before Template Switch', project, world, showBaseplateGrid: false }, storage);
  const b2 = createAutomaticBackup({ reason: 'Manual Save', project, world, showBaseplateGrid: false }, storage);
  assert.equal(b1.ok, true);
  assert.equal(b2.totalBackups, 2);
  const listed = listAutomaticBackups(storage);
  assert.equal(listed.length, 2);
  assert.equal(listed[0].reason, 'Manual Save');
  assert.ok(loadAutomaticBackup(b1.backupId, storage));

  // Missing asset detection + broken Scratch reference detection
  const brokenModelId = 'deleted_model_xyz';
  project.entities[0].modelId = brokenModelId;
  const hat = createWorkspaceBlock('event_when_rig_collides', 20, 20, { TAG: 'NonExistentBoss' }, 'h1');
  const graphs: Record<string, BlockWorkspaceGraph> = {
    [project.entities[0].id]: {
      blocks: { h1: hat },
      variables: { score: 0 },
      panX: 0,
      panY: 0,
      zoom: 1,
    },
  };

  const report = validateProject({ project, blockGraphs: graphs, solidVoxelCount: 500 });
  assert.equal(report.valid, false);
  assert.ok(report.missingModelIds.includes(brokenModelId));
  assert.equal(report.brokenEntityRefs.length, 1);
  assert.equal(report.brokenEntityRefs[0].target, 'NonExistentBoss');

  // Auto-repair missing model asset
  const repair = repairMissingAssets(project);
  assert.ok(repair.repairedCount >= 1);
  assert.ok(project.models[brokenModelId]);
  assert.ok(project.models[brokenModelId].frames.length >= 1);
});

test('ProjectReliability: guided JSON import recovery cleans formatting and reports clear errors', () => {
  // Recovers markdown fences + trailing comma
  const messy = '```json\n{"v": 1, "blocks": {},}\n```';
  const recovered = parseAndRecoverJsonImport<{ v: number }>(messy);
  assert.equal(recovered.ok, true);
  assert.equal(recovered.repaired, true);
  assert.equal(recovered.data?.v, 1);

  // Fails gracefully with clear guidance on broken JSON
  const broken = '{"v": 1, "blocks": {';
  const failed = parseAndRecoverJsonImport(broken);
  assert.equal(failed.ok, false);
  assert.ok(failed.errorTitle && failed.errorTitle.includes('Invalid JSON'));
  assert.ok(failed.suggestion && failed.suggestion.includes('untouched'));
});

test('StarterTemplates: all 6 starter templates build playable worlds & scripts cleanly', () => {
  assert.equal(STARTER_TEMPLATES.length, 6);
  for (const meta of STARTER_TEMPLATES) {
    const world = createDemoVoxelWorld();
    const res = buildStarterTemplate(meta.id, world);
    assert.ok(res.project.name.length > 0);
    assert.ok(res.chunkCoords.length > 0);
    if (meta.id === 'platformer' || meta.id === 'racing' || meta.id === 'arena') {
      assert.ok(res.project.entities.length >= 2, `${meta.id} should have playable entities`);
      assert.ok(Object.keys(res.blockGraphs).length >= 1, `${meta.id} should include starter Scratch scripts`);
      const validation = validateProject({
        project: res.project,
        blockGraphs: res.blockGraphs,
        solidVoxelCount: 100,
      });
      assert.equal(validation.errorCount, 0, `${meta.id} template must pass validation with 0 errors`);
    }
  }
});

test('BlockDiagnostics: error highlighting, 440-block help, Scratch undo/redo, step debugger & variable inspector', async () => {
  // 1. Every single registered block has help info with description + example
  for (const def of Object.values(BLOCK_DEFINITIONS)) {
    const help = getBlockHelpInfo(def.opcode);
    assert.ok(help, `Missing help for ${def.opcode}`);
    assert.ok(help!.description.length > 3);
    assert.ok(help!.example.length > 10);
  }

  // 2. Analyze block graph catches missing entity references & disconnected stacks
  const hat = createWorkspaceBlock('event_when_game_starts', 20, 20, undefined, 'hat1');
  const setVar = createWorkspaceBlock('var_set', 20, 80, { VAR: 'score', VALUE: 42 }, 'set1');
  hat.nextId = setVar.id;
  setVar.parentId = hat.id;

  const badRef = createWorkspaceBlock('cam_follow_object', 20, 140, { TARGET: 'GhostEntity' }, 'bad1');
  setVar.nextId = badRef.id;
  badRef.parentId = setVar.id;

  const graph: BlockWorkspaceGraph = {
    blocks: { hat1: hat, set1: setVar, bad1: badRef },
    variables: { score: 0 },
    panX: 0,
    panY: 0,
    zoom: 1,
  };

  const diags = analyzeBlockGraph(graph, { entityNames: ['Player Rig', 'Beacon'] });
  assert.ok(diags.has('bad1'));
  assert.equal(diags.get('bad1')![0].severity, 'error');

  // 3. BlockGraphHistory Undo/Redo
  const hist = new BlockGraphHistory();
  hist.push('Add block', graph);
  delete graph.blocks.bad1;
  setVar.nextId = null;
  const undone = hist.undo(graph);
  assert.ok(undone && undone.graph.blocks.bad1);
  const redone = hist.redo(undone!.graph);
  assert.ok(redone && !redone.graph.blocks.bad1);

  // 4. Step-Through Debugger & Live Variable Inspector
  const world = createDemoVoxelWorld();
  const project = createDefaultGameProject(world);
  const runtime = new ScratchRuntimeEngine({
    getEntities: () => project.entities,
    getCameraState: () => ({
      x: 32,
      y: 18,
      z: 48,
      distance: 20,
      yaw: 0,
      pitch: 0.5,
      fov: 60,
    }),
  });

  const host = runtime.getOrCreateHost(project.entities[0]);
  const dbg = new ScratchStepDebugger();
  dbg.loadHat(graph, 'hat1');
  assert.equal(dbg.steps.length, 1);

  const stepRes = await dbg.stepOnce(graph, host);
  assert.equal(stepRes.executedBlockId, 'set1');
  assert.equal(host.getVariable('score'), 42);

  // Also test variable inspector snapshot with global, local, list, and synced vars
  runtime.customParams.stamina = 75;
  runtime.lists.inventory = ['sword', 'shield'];
  runtime.multiplayer.syncedVariableNames.add('matchRound');
  runtime.multiplayer.networkedVariables.matchRound = 3;

  const vars = collectVariableInspectorSnapshot({
    runtime,
    entityId: project.entities[0].id,
    projectGlobals: { ...project.variables },
    graphVariables: graph.variables,
  });
  assert.ok(vars.globals.some((g) => g.name === 'score' && g.value === '42'));
  assert.ok(vars.locals.some((l) => l.name === 'stamina' && l.value === '75'));
  assert.ok(vars.lists.some((l) => l.name === 'inventory' && l.length === 2));
  assert.ok(vars.networkSynced.some((n) => n.name === 'matchRound' && n.value === '3'));
});
