/**
 * blocks.test.ts — Unit Tests for BlockRegistry, SnapEngine, BlockCompiler, WorkspaceSerializer & SVG Paths
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCK_DEFINITIONS,
  BlockWorkspaceGraph,
  buildCollisionTargetOptions,
  createDefaultEntityWorkspaceGraph,
  createWorkspaceBlock,
  detachBlockFromParent,
  doesCollisionTargetMatch,
  formatCollisionTargetLabel,
  TAG_DROPDOWN_OPTIONS,
} from './BlockRegistry';
import {
  applySnapCandidate,
  computeWorkspaceLayout,
  findBestSnapCandidate,
  isSocketCompatible,
} from './SnapEngine';
import {
  compileWorkspaceToJIT,
  VoxlBlockHost,
} from './BlockCompiler';
import {
  decodeWorkspaceFromUrlHash,
  deserializeWorkspace,
  encodeWorkspaceToUrlHash,
  serializeWorkspace,
} from './WorkspaceSerializer';
import {
  buildBooleanHexSvgPath,
  buildCBlockSvgPath,
  buildHatSvgPath,
  buildReporterPillSvgPath,
  buildStackSvgPath,
} from './BlockWorkspace';

function createMockHost(): VoxlBlockHost & {
  craters: number[];
  impulses: number[];
  debris: number[];
  shaders: string[];
  banners: string[];
  playedAnims: Array<{ clip: string; speed: number; loop: boolean }>;
  animPlaying: boolean;
  vars: Record<string, number>;
  grounded: boolean;
} {
  const state = {
    dt: 1 / 60,
    elapsedTime: 1.0,
    craters: [] as number[],
    impulses: [] as number[],
    debris: [] as number[],
    shaders: [] as string[],
    banners: [] as string[],
    playedAnims: [] as Array<{ clip: string; speed: number; loop: boolean }>,
    animPlaying: false,
    vars: { score: 0, crystals: 0, energy: 100 } as Record<string, number>,
    grounded: true,
    applyUpwardImpulse(vy: number) {
      this.impulses.push(vy);
    },
    surgeForward(_speed: number) {},
    translateAxis(_axis: 'X' | 'Y' | 'Z', _delta: number) {},
    carveVoxelSphere(radius: number) {
      this.craters.push(radius);
    },
    spawnDebrisBurst(count: number) {
      this.debris.push(count);
    },
    buildVoxelPillar(_radius: number, _materialId: number) {},
    relocateTargetEntity() {},
    damageChassis(_amount: number) {},
    repairChassis(_amount: number) {},
    playAnimation(clipName: string, speed: number, loop: boolean) {
      this.playedAnims.push({ clip: clipName, speed, loop });
      this.animPlaying = true;
    },
    stopAnimation() {
      this.animPlaying = false;
    },
    setShaderPreset(preset: 'potato' | 'lambert' | 'wireframe') {
      this.shaders.push(preset);
    },
    showHudBanner(message: string) {
      this.banners.push(message);
    },
    isGrounded() {
      return this.grounded;
    },
    isAnimationPlaying() {
      return this.animPlaying;
    },
    isKeyDown(key: string) {
      return key === 'SPACE';
    },
    raycastHitsVoxel(maxDistance: number) {
      return maxDistance >= 5;
    },
    getEntityProperty(prop: 'X' | 'Y' | 'Z' | 'HP' | 'SPEED') {
      return prop === 'HP' ? 85 : 12;
    },
    getRaycastVoxelDistance() {
      return 4.5;
    },
    getVariable(name: string) {
      return this.vars[name] ?? 0;
    },
    setVariable(name: string, value: number) {
      this.vars[name] = value;
    },
    changeVariable(name: string, delta: number) {
      this.vars[name] = (this.vars[name] ?? 0) + delta;
    },
  };
  return state;
}

test('BlockRegistry defines all 5 Scratch shapes and starter graph links nested reporters/booleans', () => {
  const shapes = new Set(Object.values(BLOCK_DEFINITIONS).map((d) => d.shape));
  assert.ok(shapes.has('HAT'));
  assert.ok(shapes.has('STACK'));
  assert.ok(shapes.has('C_BLOCK'));
  assert.ok(shapes.has('REPORTER_NUMBER'));
  assert.ok(shapes.has('BOOLEAN'));

  const graph = createDefaultEntityWorkspaceGraph('player');
  assert.ok(graph.blocks.p_if_hazard, 'Default graph has If C_BLOCK');
  assert.equal(
    graph.blocks.p_if_hazard.inputs.CONDITION.blockId,
    'p_bool_grounded',
    'If C_BLOCK has nested BOOLEAN <Rig Is Grounded?> snapped into CONDITION socket'
  );
  assert.equal(
    graph.blocks.p_crater_hazard.inputs.RADIUS.blockId,
    'p_math_radius',
    'Detonate Voxel Crater block has nested REPORTER_NUMBER (3.5 + 1.0) snapped into RADIUS socket'
  );
});

test('SnapEngine enforces strict socket compatibility and expands sockets when reporters drop in', () => {
  assert.equal(isSocketCompatible('BOOLEAN', 'boolean'), true);
  assert.equal(isSocketCompatible('REPORTER_NUMBER', 'boolean'), false);
  assert.equal(isSocketCompatible('BOOLEAN', 'number'), false);
  assert.equal(isSocketCompatible('REPORTER_NUMBER', 'number'), true);

  const graph: BlockWorkspaceGraph = {
    blocks: {},
    variables: { score: 0 },
    panX: 0,
    panY: 0,
    zoom: 1,
  };

  const crater = createWorkspaceBlock('voxel_carve_sphere', 100, 100, { RADIUS: 4 }, 'b_crater');
  const mathRep = createWorkspaceBlock('op_math', 300, 300, { A: 5, OP: '+', B: 3 }, 'b_math');
  graph.blocks[crater.id] = crater;
  graph.blocks[mathRep.id] = mathRep;

  const layoutBefore = computeWorkspaceLayout(graph);
  const baseWidth = layoutBefore.metrics[crater.id].width;
  const sockX = layoutBefore.metrics[crater.id].sockets.RADIUS.worldX;
  const sockY = layoutBefore.metrics[crater.id].sockets.RADIUS.worldY;

  // Move math reporter within 28px of RADIUS socket
  const cand = findBestSnapCandidate(graph, layoutBefore, mathRep.id, sockX + 6, sockY + 4, 28);
  assert.ok(cand, 'Should detect magnetic socket snap candidate');
  assert.equal(cand.kind, 'socket');
  assert.equal(cand.socketName, 'RADIUS');

  applySnapCandidate(graph, mathRep.id, cand);
  const layoutAfter = computeWorkspaceLayout(graph);
  assert.ok(
    layoutAfter.metrics[crater.id].width > baseWidth,
    'Parent STACK block width automatically expands when a REPORTER_NUMBER is dropped into its socket'
  );

  // Dragging reporter back out restores original width
  detachBlockFromParent(graph, mathRep.id);
  const layoutRestored = computeWorkspaceLayout(graph);
  assert.equal(layoutRestored.metrics[crater.id].width, baseWidth);
});

test('SnapEngine supports middle-of-stack insertion pushing lower blocks down', () => {
  const graph: BlockWorkspaceGraph = {
    blocks: {},
    variables: { score: 0 },
    panX: 0,
    panY: 0,
    zoom: 1,
  };

  const hat = createWorkspaceBlock('event_when_game_starts', 50, 50, {}, 'hat1');
  const first = createWorkspaceBlock('voxel_carve_sphere', 0, 0, { RADIUS: 3 }, 'stack1');
  const inserted = createWorkspaceBlock('motion_apply_impulse', 250, 250, { VY: 12 }, 'stack_mid');

  hat.nextId = first.id;
  first.parentId = hat.id;

  graph.blocks[hat.id] = hat;
  graph.blocks[first.id] = first;
  graph.blocks[inserted.id] = inserted;

  const layout = computeWorkspaceLayout(graph);
  const hatBottomY = layout.metrics[hat.id].worldY + layout.metrics[hat.id].ownHeight;

  const cand = findBestSnapCandidate(graph, layout, inserted.id, 52, hatBottomY + 3, 28);
  assert.ok(cand);
  assert.equal(cand.kind, 'next');
  assert.equal(cand.targetBlockId, hat.id);

  applySnapCandidate(graph, inserted.id, cand);
  assert.equal(hat.nextId, inserted.id, 'Hat now points to inserted block');
  assert.equal(inserted.nextId, first.id, 'Inserted block pushes previous child down below it');
  assert.equal(first.parentId, inserted.id);
});

test('BlockCompiler JIT transpiles HAT stacks, C_BLOCK If, and nested reporters into flat closures', () => {
  const graph = createDefaultEntityWorkspaceGraph('player');
  const program = compileWorkspaceToJIT(graph);

  assert.equal(program.allHandlers.length, 3, 'Default player graph compiles 3 HAT handlers');
  assert.ok(
    program.generatedJsSource.includes('if (ctx.isGrounded())'),
    'Emits native JS if-statement for C_BLOCK If <Rig Is Grounded?>'
  );
  assert.ok(
    program.generatedJsSource.includes('ctx.carveVoxelSphere(((3.5) + (1)))'),
    'Emits inlined math expression for nested REPORTER_NUMBER inside Voxel Crater socket'
  );

  const host = createMockHost();
  const hazardHandlers = program.onCollideTagHandlers.get('enemy') || [];
  assert.equal(hazardHandlers.length, 1);

  hazardHandlers[0].fn(host);
  assert.deepEqual(host.craters, [4.5], '3.5 + 1.0 evaluated to 4.5 voxel crater radius');
  assert.deepEqual(host.impulses, [11.5]);
  assert.deepEqual(host.shaders, ['potato']);
});

test('WorkspaceSerializer round-trips BlockWorkspaceGraph through compact JSON and URL hash', () => {
  const original = createDefaultEntityWorkspaceGraph('player');
  const json = serializeWorkspace(original, false);
  const restored = deserializeWorkspace(json);

  assert.equal(
    Object.keys(restored.blocks).length,
    Object.keys(original.blocks).length,
    'Block count preserved after JSON serialization round-trip'
  );
  assert.equal(
    restored.blocks.p_crater_hazard.inputs.RADIUS.blockId,
    'p_math_radius',
    'Nested reporter link preserved after JSON round-trip'
  );

  const hash = encodeWorkspaceToUrlHash(original);
  const fromHash = decodeWorkspaceFromUrlHash(hash);
  assert.equal(Object.keys(fromHash.blocks).length, Object.keys(original.blocks).length);
});

test('SVG path generators output valid Scratch puzzle paths for all 5 block shapes', () => {
  assert.ok(buildHatSvgPath(180, 42).startsWith('M 0 12 C'));
  assert.ok(buildStackSvgPath(160, 36).includes('L 14 0 l 4 4 l 8 0 l 4 -4'));
  assert.ok(buildCBlockSvgPath(170, 36, 36, true, 36).endsWith('Z'));
  assert.ok(buildReporterPillSvgPath(90, 26).startsWith('M 13 0'));
  assert.ok(buildBooleanHexSvgPath(110, 26).startsWith('M 12 0'));
});

test('BlockCompiler compiles Play Animation, Stop Animation, and Is Animation Playing? Scratch blocks', () => {
  const graph: BlockWorkspaceGraph = {
    blocks: {},
    variables: { score: 0 },
    panX: 0,
    panY: 0,
    zoom: 1,
  };

  const hatE = createWorkspaceBlock('event_when_key_pressed', 20, 20, { KEY: 'E' }, 'h_e');
  const playWave = createWorkspaceBlock(
    'looks_play_animation',
    0,
    0,
    { CLIP: 'Wave', SPEED: 1.5, MODE: 'once' },
    's_play'
  );
  hatE.nextId = playWave.id;
  playWave.parentId = hatE.id;

  const hatF = createWorkspaceBlock('event_when_key_pressed', 300, 20, { KEY: 'F' }, 'h_f');
  const ifAnim = createWorkspaceBlock('control_if', 0, 0, {}, 'c_if_anim');
  const condAnim = createWorkspaceBlock('sensing_is_animating', 0, 0, {}, 'b_is_anim');
  const stopAnim = createWorkspaceBlock('looks_stop_animation', 0, 0, {}, 's_stop');
  hatF.nextId = ifAnim.id;
  ifAnim.parentId = hatF.id;
  ifAnim.inputs.CONDITION.blockId = condAnim.id;
  condAnim.parentId = ifAnim.id;
  ifAnim.substackId = stopAnim.id;
  stopAnim.parentId = ifAnim.id;

  for (const b of [hatE, playWave, hatF, ifAnim, condAnim, stopAnim]) {
    graph.blocks[b.id] = b;
  }

  const program = compileWorkspaceToJIT(graph);
  assert.ok(program.generatedJsSource.includes('ctx.playAnimation(String("Wave"), 1.5, false)'));
  assert.ok(program.generatedJsSource.includes('if (ctx.isAnimationPlaying())'));
  assert.ok(program.generatedJsSource.includes('ctx.stopAnimation()'));

  const host = createMockHost();
  assert.equal(host.isAnimationPlaying(), false);

  (program.onKeyPressedHandlers.get('E') || [])[0].fn(host);
  assert.equal(host.isAnimationPlaying(), true);
  assert.deepEqual(host.playedAnims, [{ clip: 'Wave', speed: 1.5, loop: false }]);

  (program.onKeyPressedHandlers.get('F') || [])[0].fn(host);
  assert.equal(host.isAnimationPlaying(), false);
});

test('Collision dropdown builds dynamic scene entity options with zero hardcoded demo labels', () => {
  const forbiddenDemoLabels = ['Crystal / Crate', 'Cliff Hazard', 'Launch Ramp', 'Player 4x4 Rig'];
  for (const opt of TAG_DROPDOWN_OPTIONS) {
    assert.equal(
      forbiddenDemoLabels.includes(opt.label),
      false,
      `TAG_DROPDOWN_OPTIONS must not hardcode demo label "${opt.label}"`
    );
  }

  const sceneEntities = [
    { id: 'ent_car', name: 'My Turbo Car', tag: 'player' },
    { id: 'ent_wall', name: 'Finish Gate', tag: 'prop' },
    { id: 'ent_coin', name: 'Gold Coin', tag: 'collectible' },
  ];

  const opts = buildCollisionTargetOptions(sceneEntities, 'ent_car', 'entity:ent_wall');
  assert.equal(opts[0].label, 'Finish Gate');
  assert.equal(opts[0].value, 'entity:ent_wall');
  assert.equal(opts[1].label, 'Gold Coin');
  assert.equal(opts[1].value, 'entity:ent_coin');
  assert.equal(
    opts.some((o) => o.value === 'entity:ent_car'),
    false,
    'Active entity is excluded from its own collision dropdown unless selected'
  );
  assert.ok(opts.some((o) => o.value === 'any' && o.label === 'Any Entity'));
  assert.equal(formatCollisionTargetLabel('entity:ent_wall', sceneEntities), 'Finish Gate');
  assert.equal(formatCollisionTargetLabel('any', sceneEntities), 'Any Entity');
  assert.equal(
    formatCollisionTargetLabel('entity:deleted_99', sceneEntities),
    'Missing Entity (deleted_99)'
  );
});

test('doesCollisionTargetMatch and JIT compilation handle specific entities, wildcards, and tags', () => {
  const gate = { id: 'ent_wall', tag: 'prop', name: 'Finish Gate' };
  const rock = { id: 'ent_rock', tag: 'prop', name: 'Boulder' };
  const coin = { id: 'ent_coin', tag: 'collectible', name: 'Gold Coin' };

  // Specific entity target matches ONLY that exact entity, not another prop with the same tag
  assert.equal(doesCollisionTargetMatch('entity:ent_wall', gate), true);
  assert.equal(doesCollisionTargetMatch('entity:ent_wall', rock), false);

  // Wildcard matches any entity
  assert.equal(doesCollisionTargetMatch('any', gate), true);
  assert.equal(doesCollisionTargetMatch('any', coin), true);

  // Generic category tag remains backwards-compatible
  assert.equal(doesCollisionTargetMatch('prop', gate), true);
  assert.equal(doesCollisionTargetMatch('prop', rock), true);
  assert.equal(doesCollisionTargetMatch('prop', coin), false);

  // JIT compiler preserves entity:<id> key in onCollideTagHandlers and executes it
  const graph: BlockWorkspaceGraph = {
    blocks: {},
    variables: { score: 0 },
    panX: 0,
    panY: 0,
    zoom: 1,
  };
  const hat = createWorkspaceBlock(
    'event_when_rig_collides',
    20,
    20,
    { TAG: 'entity:ent_wall' },
    'h_gate'
  );
  const act = createWorkspaceBlock('var_change', 0, 0, { VAR: 'score', VALUE: 250 }, 's_score');
  hat.nextId = act.id;
  act.parentId = hat.id;
  graph.blocks[hat.id] = hat;
  graph.blocks[act.id] = act;

  const program = compileWorkspaceToJIT(graph);
  const handlers = program.onCollideTagHandlers.get('entity:ent_wall') || [];
  assert.equal(handlers.length, 1);

  const host = createMockHost();
  handlers[0].fn(host);
  assert.equal(host.getVariable('score'), 250);

  // Dynamic dropdown label resolver sizes socket width from live entity name
  const layout = computeWorkspaceLayout(graph, (opcode, socketName, val) =>
    opcode === 'event_when_rig_collides' && socketName === 'TAG'
      ? formatCollisionTargetLabel(val, [gate])
      : undefined
  );
  assert.ok(layout.metrics[hat.id].sockets.TAG.width >= 58);
});

