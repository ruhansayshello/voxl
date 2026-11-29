import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCK_DEFINITIONS,
  createWorkspaceBlock,
  SCRATCH_CATEGORIES,
  BlockWorkspaceGraph,
} from './BlockRegistry';
import {
  addExtensionToGraph,
  CORE_SCRATCH_CATEGORIES,
  detectUsedExtensionsInGraph,
  findDisabledExtensionMatches,
  getEffectiveEnabledExtensions,
  getExtensionBlockCount,
  getExtensionForCategory,
  getVisibleCategoriesForGraph,
  isCoreScratchCategory,
  removeExtensionFromGraph,
  SCRATCH_EXTENSIONS,
} from './ScratchExtensions';
import {
  getTopLevelTabForWorkspace,
  searchStudioCommands,
  StudioCommandItem,
  TOP_LEVEL_STUDIO_TABS,
} from '../../app/StudioWorkspaceState';

function makeEmptyGraph(): BlockWorkspaceGraph {
  return {
    blocks: {},
    variables: { score: 0 },
    panX: 0,
    panY: 0,
    zoom: 1,
  };
}

test('ScratchExtensions: every category & all 440 blocks belong to Core or exactly one Extension', () => {
  for (const cat of SCRATCH_CATEGORIES) {
    const inCore = isCoreScratchCategory(cat.id);
    const ext = getExtensionForCategory(cat.id);
    assert.ok(
      inCore !== Boolean(ext),
      `Category "${cat.id}" must belong exclusively to Core or one Extension`
    );
  }

  let totalBlocksCovered = 0;
  for (const def of Object.values(BLOCK_DEFINITIONS)) {
    if (isCoreScratchCategory(def.category) || getExtensionForCategory(def.category)) {
      totalBlocksCovered++;
    }
  }
  assert.equal(totalBlocksCovered, Object.keys(BLOCK_DEFINITIONS).length);

  for (const ext of SCRATCH_EXTENSIONS) {
    assert.ok(
      getExtensionBlockCount(ext.id) > 0,
      `Extension "${ext.id}" must expose at least 1 block`
    );
  }
});

test('ScratchExtensions: fresh graph shows only 7 Core categories, auto-detects used extensions, and supports add/remove', () => {
  const g = makeEmptyGraph();
  const initialCats = getVisibleCategoriesForGraph(g);
  assert.equal(initialCats.length, CORE_SCRATCH_CATEGORIES.length);
  assert.equal(initialCats.length, 7);

  // Add Vehicle extension on demand
  assert.equal(addExtensionToGraph(g, 'vehicle'), true);
  assert.equal(addExtensionToGraph(g, 'vehicle'), false); // idempotent
  assert.ok(getVisibleCategoriesForGraph(g).some((c) => c.id === 'vehicle'));

  // Removing unused Vehicle extension succeeds
  const remOk = removeExtensionFromGraph(g, 'vehicle');
  assert.equal(remOk.removed, true);
  assert.ok(!getVisibleCategoriesForGraph(g).some((c) => c.id === 'vehicle'));

  // Placing a Vehicle block auto-activates Vehicle extension and protects it from removal
  const boostBlk = createWorkspaceBlock('veh_apply_boost', 40, 40, { BOOST: 15 }, 'b1');
  g.blocks[boostBlk.id] = boostBlk;
  assert.deepEqual(detectUsedExtensionsInGraph(g), ['vehicle']);
  assert.ok(getEffectiveEnabledExtensions(g).includes('vehicle'));
  assert.ok(getVisibleCategoriesForGraph(g).some((c) => c.id === 'vehicle'));

  const remBlocked = removeExtensionFromGraph(g, 'vehicle');
  assert.equal(remBlocked.removed, false);
  assert.ok(remBlocked.reason && remBlocked.reason.includes('Vehicles'));
});

test('ScratchExtensions: searching disabled blocks surfaces 1-click extension install hints', () => {
  const g = makeEmptyGraph();
  const hints = findDisabledExtensionMatches('boost', g);
  assert.ok(hints.some((h) => h.extension.id === 'vehicle'));

  // Once enabled, it should no longer show as a disabled hint
  addExtensionToGraph(g, 'vehicle');
  const afterHints = findDisabledExtensionMatches('boost', g);
  assert.ok(!afterHints.some((h) => h.extension.id === 'vehicle'));
});

test('StudioWorkspaceState: 4-tab mapping and Ctrl+K command palette ranked search', () => {
  assert.equal(TOP_LEVEL_STUDIO_TABS.length, 4);
  assert.equal(getTopLevelTabForWorkspace('scene'), 'world');
  assert.equal(getTopLevelTabForWorkspace('terrain'), 'world');
  assert.equal(getTopLevelTabForWorkspace('builder'), 'assets');
  assert.equal(getTopLevelTabForWorkspace('animator'), 'assets');
  assert.equal(getTopLevelTabForWorkspace('scratch'), 'logic');
  assert.equal(getTopLevelTabForWorkspace('behaviors'), 'behaviors');

  const commands: StudioCommandItem[] = [
    { id: '1', title: 'Terrain Sculpt', category: 'Workspace', keywords: ['brush', 'dig'], run: () => {} },
    { id: '2', title: 'Sky Obby Platformer', category: 'Template', keywords: ['jump'], run: () => {} },
    { id: '3', title: 'Drift Racer', category: 'Object', keywords: ['car', 'player'], run: () => {} },
    { id: '4', title: 'Add Vehicles & Racing Extension', category: 'Extension', keywords: ['car'], run: () => {} },
  ];

  const carResults = searchStudioCommands('car', commands);
  assert.equal(carResults.length, 2);
  const exact = searchStudioCommands('terrain', commands);
  assert.equal(exact[0]?.id, '1');
});
