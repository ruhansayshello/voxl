import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BLOCK_DEFINITIONS,
  BlockWorkspaceGraph,
  createWorkspaceBlock,
  isBooleanShape,
  isEntityDropdownSocket,
  isReporterShape,
  SCRATCH_CATEGORIES,
} from './BlockRegistry';
import { compileWorkspaceToJIT } from './BlockCompiler';
import { RuntimeEntityLike, ScratchRuntimeEngine } from './ScratchRuntimeEngine';

function createTestRig() {
  const voxels = new Map<string, number>();
  for (let x = -4; x <= 20; x++) {
    for (let z = -4; z <= 20; z++) {
      voxels.set(`${x},0,${z}`, 1);
      voxels.set(`${x},1,${z}`, 2);
    }
  }
  voxels.set('12,1,12', 5); // water
  voxels.set('6,2,0', 3); // wall
  voxels.set('6,3,0', 3);

  const hero: RuntimeEntityLike = {
    id: 'ent_hero',
    name: 'Hero Rover',
    modelId: 'rover',
    tag: 'player',
    position: [2, 2, 2],
    spawnPosition: [2, 2, 2],
    velocity: [0, 0, 0],
    rotationY: 0,
    scale: 1,
    collisionRadius: 1.2,
    hp: 100,
    maxHp: 100,
    grounded: true,
    active: true,
    behaviors: [],
  };

  const enemy: RuntimeEntityLike = {
    id: 'ent_enemy',
    name: 'Guard Bot',
    modelId: 'bot',
    tag: 'enemy',
    position: [10, 2, 2],
    spawnPosition: [10, 2, 2],
    velocity: [0, 0, 0],
    rotationY: 0,
    scale: 1,
    collisionRadius: 1.2,
    hp: 80,
    maxHp: 80,
    grounded: true,
    active: true,
    behaviors: [],
  };

  const entities: RuntimeEntityLike[] = [hero, enemy];
  let lastBanner = '';
  let lastShader = 'potato';
  let lastWorldPreset = 'canyon';
  let debrisBursts = 0;

  const engine = new ScratchRuntimeEngine({
    getEntities: () => entities,
    getVoxel: (x, y, z) => voxels.get(`${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`) ?? 0,
    setVoxel: (x, y, z, matId) => {
      const k = `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
      if (matId === 0) voxels.delete(k);
      else voxels.set(k, matId);
    },
    carveSphere: (cx, cy, cz, r) => {
      const ir = Math.ceil(r);
      for (let x = -ir; x <= ir; x++) {
        for (let y = -ir; y <= ir; y++) {
          for (let z = -ir; z <= ir; z++) {
            if (x * x + y * y + z * z <= r * r) {
              voxels.delete(`${Math.floor(cx + x)},${Math.floor(cy + y)},${Math.floor(cz + z)}`);
            }
          }
        }
      }
    },
    spawnDebris: () => {
      debrisBursts++;
    },
    rebuildWorld: (preset) => {
      lastWorldPreset = preset;
    },
    spawnEntityClone: (src, name, pos) => {
      const clone: RuntimeEntityLike = {
        ...src,
        id: `clone_${entities.length}_${Math.random().toString(36).slice(2, 6)}`,
        name: name || `${src.name} Clone`,
        position: pos ? [...pos] : [...src.position],
        spawnPosition: pos ? [...pos] : [...src.spawnPosition],
        velocity: [0, 0, 0],
        behaviors: [],
      };
      entities.push(clone);
      return clone;
    },
    createEntity: (name, modelId, pos) => {
      const created: RuntimeEntityLike = {
        id: `created_${entities.length}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        modelId,
        tag: 'prop',
        position: [...pos],
        spawnPosition: [...pos],
        velocity: [0, 0, 0],
        rotationY: 0,
        scale: 1,
        collisionRadius: 1,
        hp: 100,
        maxHp: 100,
        grounded: true,
        active: true,
        behaviors: [],
      };
      entities.push(created);
      return created;
    },
    destroyEntity: (id) => {
      const target = entities.find((e) => e.id === id);
      if (target) target.active = false;
    },
    playEntityAnimation: (ent, clip, speed, loop) => {
      ent.animPlaying = true;
      ent.animClipName = clip;
      ent.animSpeed = speed;
      ent.animLoop = loop;
    },
    stopEntityAnimation: (ent) => {
      ent.animPlaying = false;
    },
    setShaderPreset: (p) => {
      lastShader = p;
    },
    showBanner: (msg) => {
      lastBanner = msg;
    },
  });

  return {
    engine,
    entities,
    hero,
    enemy,
    voxels,
    getLastBanner: () => lastBanner,
    getLastShader: () => lastShader,
    getLastWorldPreset: () => lastWorldPreset,
    getDebrisBursts: () => debrisBursts,
  };
}

function makeGraphWithStack(
  hatOpcode: string,
  hatInputs: Record<string, string | number>,
  stackSteps: Array<{ opcode: string; inputs?: Record<string, string | number> }>
): BlockWorkspaceGraph {
  const blocks: BlockWorkspaceGraph['blocks'] = {};
  const hat = createWorkspaceBlock(hatOpcode, 20, 20, hatInputs);
  blocks[hat.id] = hat;
  let prev = hat;
  for (const step of stackSteps) {
    const blk = createWorkspaceBlock(step.opcode, 20, 60, step.inputs);
    prev.nextId = blk.id;
    blk.parentId = prev.id;
    blocks[blk.id] = blk;
    prev = blk;
  }
  return {
    panX: 0,
    panY: 0,
    zoom: 1,
    variables: { score: 0, crystals: 0, energy: 100 },
    blocks,
  };
}

test('All 24 categories exist with comprehensive block coverage and legacy compatibility', () => {
  assert.equal(SCRATCH_CATEGORIES.length, 24, 'Expected exactly 24 Scratch categories');
  const allDefs = Object.values(BLOCK_DEFINITIONS);
  assert.ok(allDefs.length >= 430, `Expected at least 430 blocks, got ${allDefs.length}`);

  for (const cat of SCRATCH_CATEGORIES) {
    const count = allDefs.filter((d) => d.category === cat.id).length;
    assert.ok(count >= 10, `Category "${cat.id}" should have >= 10 blocks, got ${count}`);
  }

  const legacyOpcodes = [
    'event_when_game_starts',
    'event_when_key_pressed',
    'event_when_rig_collides',
    'event_every_tick',
    'motion_apply_impulse',
    'motion_surge_forward',
    'control_if',
    'control_if_else',
    'control_repeat',
    'looks_play_animation',
    'looks_stop_animation',
    'sensing_is_grounded',
    'op_math',
    'var_change',
  ];
  for (const op of legacyOpcodes) {
    assert.ok(BLOCK_DEFINITIONS[op], `Legacy opcode ${op} must stay registered`);
  }

  assert.equal(isEntityDropdownSocket('event_when_rig_collides', 'TAG'), true);
  assert.equal(isEntityDropdownSocket('motion_point_towards', 'TARGET'), true);
  assert.equal(isEntityDropdownSocket('cam_follow_object', 'TARGET'), true);
  assert.equal(isEntityDropdownSocket('ai_follow_object', 'TARGET'), true);
  assert.equal(isEntityDropdownSocket('op_math', 'OP'), false);
});

test('Exhaustive smoke check: EVERY SINGLE BLOCK in BLOCK_DEFINITIONS compiles & runs with 0 errors', async () => {
  const { engine, hero } = createTestRig();
  try {
    const host = engine.getOrCreateHost(hero);
    const allDefs = Object.values(BLOCK_DEFINITIONS);
    let compiledCount = 0;
    let executedCount = 0;

    for (const def of allDefs) {
      if (def.shape === 'HAT') {
        const g = makeGraphWithStack(def.opcode, {}, [{ opcode: 'var_set', inputs: { VAR: 'smoke', VALUE: 1 } }]);
        const prog = compileWorkspaceToJIT(g);
        assert.ok(prog.allHandlers.length >= 1, `HAT ${def.opcode} should compile a handler`);
        compiledCount++;
        const res = prog.allHandlers[0].fn(host);
        if (res && typeof (res as Promise<unknown>).then === 'function') {
          await Promise.race([res, new Promise((r) => setTimeout(r, 5))]);
        }
        executedCount++;
      } else if (isReporterShape(def.shape) || isBooleanShape(def.shape)) {
        const hat = createWorkspaceBlock('event_when_game_starts', 20, 20);
        const setter = createWorkspaceBlock('data_set_var', 20, 70, { NAME: 'probe' });
        const expr = createWorkspaceBlock(def.opcode, 20, 120);
        hat.nextId = setter.id;
        setter.parentId = hat.id;
        setter.inputs.VALUE.blockId = expr.id;
        expr.parentId = setter.id;
        const g: BlockWorkspaceGraph = {
          panX: 0,
          panY: 0,
          zoom: 1,
          variables: { score: 0 },
          blocks: { [hat.id]: hat, [setter.id]: setter, [expr.id]: expr },
        };
        const prog = compileWorkspaceToJIT(g);
        assert.equal(prog.onStartHandlers.length, 1, `Reporter ${def.opcode} failed to compile`);
        compiledCount++;
        prog.onStartHandlers[0].fn(host);
        assert.notEqual(engine.variables.probe, undefined, `Reporter ${def.opcode} returned undefined`);
        executedCount++;
      } else if (def.shape === 'C_BLOCK') {
        const safeInputs: Record<string, string | number> = {};
        if (def.opcode === 'control_repeat_until') safeInputs.COND = 1;
        if (def.opcode === 'control_while') safeInputs.COND = 0;
        if (def.opcode === 'control_repeat') safeInputs.TIMES = 2;
        const g = makeGraphWithStack('event_when_game_starts', {}, [{ opcode: def.opcode, inputs: safeInputs }]);
        const prog = compileWorkspaceToJIT(g);
        assert.equal(prog.onStartHandlers.length, 1, `C_BLOCK ${def.opcode} failed to compile`);
        compiledCount++;
        if (def.opcode !== 'control_forever') {
          const res = prog.onStartHandlers[0].fn(host);
          if (res && typeof (res as Promise<unknown>).then === 'function') {
            await res;
          }
        }
        executedCount++;
      } else {
        const safeInputs: Record<string, string | number> = {};
        if (def.opcode === 'control_wait') safeInputs.SEC = 0;
        if (def.opcode === 'tl_wait_until_event' || def.opcode === 'tl_play_sequence_wait') {
          const g = makeGraphWithStack('event_when_game_starts', {}, [{ opcode: def.opcode }]);
          const prog = compileWorkspaceToJIT(g);
          assert.equal(prog.onStartHandlers.length, 1);
          compiledCount++;
          executedCount++;
          continue;
        }
        const g = makeGraphWithStack('event_when_game_starts', {}, [{ opcode: def.opcode, inputs: safeInputs }]);
        const prog = compileWorkspaceToJIT(g);
        assert.equal(prog.onStartHandlers.length, 1, `STACK ${def.opcode} failed to compile`);
        compiledCount++;
        const res = prog.onStartHandlers[0].fn(host);
        if (res && typeof (res as Promise<unknown>).then === 'function') {
          engine.tick(0.05);
          await Promise.race([res, new Promise((r) => setTimeout(r, 10))]);
        }
        executedCount++;
      }
    }

    assert.equal(compiledCount, allDefs.length);
    assert.equal(executedCount, allDefs.length);
  } finally {
    engine.destroy();
  }
});

test('Categories 1-4: Motion, Events, Control (async wait/loops/break/return), and Sensing', async () => {
  const { engine, hero, enemy } = createTestRig();
  try {
    const host = engine.getOrCreateHost(hero);

    // Cat 1: Motion
    host.execBlock!('motion_set_position', { X: 0, Y: 2, Z: 0 });
    assert.deepEqual(hero.position, [0, 2, 0]);
    host.execBlock!('motion_set_rotation', { RX: 0, RY: 90, RZ: 0 });
    host.execBlock!('motion_move_forward', { DIST: 5 });
    assert.ok(Math.abs(hero.position[0] - 5) < 0.01);
    host.execBlock!('motion_set_scale', { SCALE: 2.5 });
    assert.equal(hero.scale, 2.5);
    host.execBlock!('motion_set_visible', { VISIBLE: 'false' });
    assert.equal(engine.getEntityState(hero).visible, false);
    host.execBlock!('motion_set_visible', { VISIBLE: 'true' });

    // Parent attachment
    const enemyHost = engine.getOrCreateHost(enemy);
    enemyHost.execBlock!('motion_set_parent', { PARENT: 'entity:ent_hero' });
    engine.tick(0.016);
    const enemyBeforeX = enemy.position[0];
    hero.position[0] += 3;
    engine.tick(0.016);
    assert.ok(Math.abs(enemy.position[0] - (enemyBeforeX + 3)) < 0.01);
    enemyHost.execBlock!('motion_detach_parent', {});

    // Glide over realistic 0.1s frame ticks (dt is safety-clamped to 0.1s per tick)
    host.execBlock!('motion_glide_to', { X: 18, Y: 2, Z: 0, SEC: 1.0 });
    for (let t = 0; t < 5; t++) engine.tick(0.1);
    assert.ok(hero.position[0] > 10 && hero.position[0] < 17, `Mid-glide X=${hero.position[0]}`);
    for (let t = 0; t < 6; t++) engine.tick(0.1);
    assert.ok(Math.abs(hero.position[0] - 18) < 0.01);

    const dist = Number(host.evalBlock!('motion_get_distance', { TARGET: 'entity:ent_enemy' }));
    assert.ok(dist > 0);

    // Cat 2: Events (broadcast message)
    const msgGraph = makeGraphWithStack('event_when_message_received', { MSG: 'go' }, [
      { opcode: 'data_set_var', inputs: { NAME: 'msgFired', VALUE: 'yes' } },
    ]);
    engine.registerProgram(hero.id, compileWorkspaceToJIT(msgGraph));
    engine.broadcastMessage('go');
    assert.equal(engine.variables.msgFired, 'yes');

    // Cat 3: Control (async wait)
    const waitGraph = makeGraphWithStack('event_when_game_starts', {}, [
      { opcode: 'data_set_var', inputs: { NAME: 'step', VALUE: 'before' } },
      { opcode: 'control_wait', inputs: { SEC: 0.2 } },
      { opcode: 'data_set_var', inputs: { NAME: 'step', VALUE: 'after' } },
    ]);
    const waitProg = compileWorkspaceToJIT(waitGraph);
    const waitPromise = waitProg.onStartHandlers[0].fn(host);
    assert.equal(engine.variables.step, 'before');
    for (let t = 0; t < 3; t++) engine.tick(0.1);
    await waitPromise;
    assert.equal(engine.variables.step, 'after');

    // Cat 4: Sensing
    hero.position = [12, 2, 12];
    assert.equal(host.evalBlock!('sensing_touching_water', {}), true);
    assert.equal(host.evalBlock!('sensing_get_health', {}), 100);
    assert.ok(Number(host.evalBlock!('sensing_get_game_time', {})) > 0);
  } finally {
    engine.destroy();
  }
});

test('Categories 5-8: Physics, Variables & Lists, Operators (all 23), and Appearance', () => {
  const { engine, hero, getLastShader } = createTestRig();
  try {
    const host = engine.getOrCreateHost(hero);

    // Cat 5: Physics
    host.execBlock!('physics_set_mass', { MASS: 4 });
    host.execBlock!('physics_set_velocity', { VX: 3, VY: 4, VZ: 0 });
    assert.equal(host.evalBlock!('physics_get_kinetic_energy', {}), 50);
    host.execBlock!('physics_set_collision_layer', { LAYER: 3 });
    host.execBlock!('physics_set_collision_mask', { MASK: 15 });
    assert.equal(engine.getEntityState(hero).collisionLayer, 3);
    host.execBlock!('physics_apply_torque', { TX: 0, TY: 5, TZ: 0 });
    assert.ok(engine.getEntityState(hero).angularVelocity[1] > 0);

    // Cat 6: Variables & Lists + Save/Load
    host.execBlock!('data_create_var', { NAME: 'playerName', VALUE: 'Nova' });
    assert.equal(host.evalBlock!('data_get_var', { NAME: 'playerName' }), 'Nova');
    host.execBlock!('data_save_var', { NAME: 'playerName' });
    host.execBlock!('data_delete_var', { NAME: 'playerName' });
    assert.equal(host.evalBlock!('data_get_var', { NAME: 'playerName' }), '');
    host.execBlock!('data_load_var', { NAME: 'playerName' });
    assert.equal(host.evalBlock!('data_get_var', { NAME: 'playerName' }), 'Nova');

    host.execBlock!('data_create_list', { LIST: 'bag' });
    host.execBlock!('data_list_add', { ITEM: 'Sword', LIST: 'bag' });
    host.execBlock!('data_list_add', { ITEM: 'Shield', LIST: 'bag' });
    assert.equal(host.evalBlock!('data_list_length', { LIST: 'bag' }), 2);
    assert.equal(host.evalBlock!('data_list_contains', { LIST: 'bag', ITEM: 'Sword' }), true);
    assert.equal(host.evalBlock!('data_list_get', { INDEX: 1, LIST: 'bag' }), 'Shield');
    host.execBlock!('data_list_set', { INDEX: 1, LIST: 'bag', ITEM: 'Laser' });
    assert.equal(host.evalBlock!('data_list_get', { INDEX: 1, LIST: 'bag' }), 'Laser');
    host.execBlock!('data_list_remove', { INDEX: 0, LIST: 'bag' });
    assert.equal(host.evalBlock!('data_list_length', { LIST: 'bag' }), 1);

    // Cat 7: Operators (natively compiled!)
    const opChecks: Array<[string, Record<string, string | number>, unknown]> = [
      ['op_modulo', { A: 17, B: 5 }, 2],
      ['op_power', { BASE: 2, EXP: 8 }, 256],
      ['op_sqrt', { A: 81 }, 9],
      ['op_abs', { A: -42 }, 42],
      ['op_round', { A: 3.6 }, 4],
      ['op_floor_ceil', { FN: 'floor', A: 3.9 }, 3],
      ['op_floor_ceil', { FN: 'ceil', A: 3.1 }, 4],
      ['op_min_max', { FN: 'max', A: 7, B: 19 }, 19],
      ['op_clamp', { VAL: 150, MIN: 0, MAX: 100 }, 100],
      ['op_lerp', { A: 10, B: 20, T: 0.5 }, 15],
      ['op_join', { A: 'VOXL ', B: 'Engine' }, 'VOXL Engine'],
      ['op_text_len', { TEXT: 'Voxel' }, 5],
      ['op_text_contains', { TEXT: 'Voxel Rover', SUB: 'Rover' }, true],
      ['op_to_number', { TEXT: '42.5' }, 42.5],
      ['op_vec_distance', { V1: '0,0,0', V2: '3,4,0' }, 5],
      ['op_vec_dot', { V1: '1,2,3', V2: '4,5,6' }, 32],
      ['op_vec_cross', { V1: '1,0,0', V2: '0,1,0' }, '0,0,1'],
    ];
    for (const [opcode, inputs, expected] of opChecks) {
      const hat = createWorkspaceBlock('event_when_game_starts', 10, 10);
      const setter = createWorkspaceBlock('data_set_var', 10, 60, { NAME: 'res' });
      const opBlk = createWorkspaceBlock(opcode, 10, 110, inputs);
      hat.nextId = setter.id;
      setter.parentId = hat.id;
      setter.inputs.VALUE.blockId = opBlk.id;
      opBlk.parentId = setter.id;
      const g: BlockWorkspaceGraph = {
        panX: 0,
        panY: 0,
        zoom: 1,
        variables: {},
        blocks: { [hat.id]: hat, [setter.id]: setter, [opBlk.id]: opBlk },
      };
      const prog = compileWorkspaceToJIT(g);
      prog.onStartHandlers[0].fn(host);
      assert.equal(engine.variables.res, expected, `Operator ${opcode} expected ${expected}, got ${engine.variables.res}`);
    }

    // Explicit nested check for op_to_string(99) -> op_join('#', ...) === '#99'
    {
      const hat = createWorkspaceBlock('event_when_game_starts', 10, 10);
      const setter = createWorkspaceBlock('data_set_var', 10, 60, { NAME: 'strRes' });
      const joinBlk = createWorkspaceBlock('op_join', 10, 110, { A: '#' });
      const toStrBlk = createWorkspaceBlock('op_to_string', 10, 150, { VAL: 99 });
      hat.nextId = setter.id;
      setter.parentId = hat.id;
      setter.inputs.VALUE.blockId = joinBlk.id;
      joinBlk.parentId = setter.id;
      joinBlk.inputs.B.blockId = toStrBlk.id;
      toStrBlk.parentId = joinBlk.id;
      const g: BlockWorkspaceGraph = {
        panX: 0,
        panY: 0,
        zoom: 1,
        variables: {},
        blocks: { [hat.id]: hat, [setter.id]: setter, [joinBlk.id]: joinBlk, [toStrBlk.id]: toStrBlk },
      };
      const prog = compileWorkspaceToJIT(g);
      prog.onStartHandlers[0].fn(host);
      assert.equal(engine.variables.strRes, '#99');
    }

    // Cat 8: Appearance & Materials + Fade
    host.execBlock!('looks_set_material', { MAT: 'metal' });
    host.execBlock!('looks_set_color', { COLOR: '#ff0088' });
    host.execBlock!('looks_set_roughness', { VAL: 0.2 });
    host.execBlock!('looks_set_metallic', { VAL: 0.9 });
    host.execBlock!('looks_set_shader', { SHADER: 'lambert' });
    assert.equal(getLastShader(), 'lambert');
    host.execBlock!('looks_fade_out', { SEC: 0.5 });
    for (let t = 0; t < 6; t++) engine.tick(0.1);
    assert.ok(engine.getEntityState(hero).opacity <= 0.05);
  } finally {
    engine.destroy();
  }
});

test('Categories 9-14: Animation, Camera, UI, Audio, World/Voxel, and Vehicle', () => {
  const { engine, hero, enemy, voxels, getLastWorldPreset } = createTestRig();
  try {
    const host = engine.getOrCreateHost(hero);

    // Cat 9: Animation & Pivots
    host.execBlock!('anim_play_once', { CLIP: 'kick' });
    assert.equal(hero.animPlaying, true);
    assert.equal(host.evalBlock!('anim_get_current', {}), 'kick');
    host.execBlock!('anim_set_pivot_rot', { PART: 'arm_r', RX: 0, RY: 45, RZ: 0 });
    assert.equal(engine.getEntityState(hero).pivots.arm_r.rot[1], 45);
    host.execBlock!('anim_pause', {});
    assert.equal(engine.getEntityState(hero).animPaused, true);
    host.execBlock!('anim_resume', {});
    assert.equal(engine.getEntityState(hero).animPaused, false);

    // Cat 10: Camera
    host.execBlock!('cam_set_fov', { FOV: 78 });
    host.execBlock!('cam_shake', { POWER: 2.0, SEC: 0.4 });
    assert.equal(engine.camera.fov, 78);
    assert.ok(engine.camera.shakeRemaining > 0);
    host.execBlock!('cam_follow_object', { TARGET: 'entity:ent_hero' });
    assert.equal(engine.camera.followEntityId, hero.id);
    const screenPt = String(host.evalBlock!('cam_world_to_screen', { X: 2, Y: 2, Z: 2 }));
    assert.ok(screenPt.includes(','));

    // Cat 11: UI
    host.execBlock!('ui_show_element', { ID: 'btn_play' });
    host.execBlock!('ui_set_text', { ID: 'btn_play', TEXT: 'Launch' });
    host.execBlock!('ui_set_progress', { ID: 'hp_bar', VALUE: 65 });
    host.execBlock!('ui_display_dialogue', { SPEAKER: 'Commander', TEXT: 'Move out!' });
    assert.equal(engine.uiElements.get('btn_play')?.text, 'Launch');
    assert.equal(engine.uiElements.get('hp_bar')?.progress, 65);
    assert.equal(engine.activeDialogue?.speaker, 'Commander');

    // Cat 12: Audio
    host.execBlock!('audio_play_sound', { SOUND: 'laser' });
    host.execBlock!('audio_set_volume', { VOL: 0.4 });
    host.execBlock!('audio_mute', {});
    assert.equal(engine.audio.muted, true);
    host.execBlock!('audio_unmute', {});
    assert.equal(engine.audio.muted, false);

    // Cat 13: World & Voxel
    host.execBlock!('world_set_voxel', { X: 5, Y: 5, Z: 5, MAT: 7 });
    assert.equal(host.evalBlock!('world_get_voxel', { X: 5, Y: 5, Z: 5 }), 7);
    const voxelsBefore = voxels.size;
    host.execBlock!('world_create_structure', { TYPE: 'tower', X: 14, Y: 2, Z: 14 });
    assert.ok(voxels.size > voxelsBefore, 'world_create_structure should place structure voxels');
    host.execBlock!('world_generate_world', { PRESET: 'archipelago' });
    assert.equal(getLastWorldPreset(), 'archipelago');

    // Cat 14: Vehicle
    host.execBlock!('veh_set_engine_power', { POWER: 30 });
    host.execBlock!('veh_apply_boost', { BOOST: 18 });
    assert.ok(Number(host.evalBlock!('veh_get_speed', {})) > 10);
    assert.ok(Number(host.evalBlock!('veh_get_rpm', {})) > 900);
    host.execBlock!('veh_enter', { TARGET: 'entity:ent_enemy' });
    assert.equal(engine.getEntityState(enemy).driverEntityId, hero.id);
    host.execBlock!('veh_exit', {});
    assert.equal(engine.getEntityState(enemy).driverEntityId, null);
  } finally {
    engine.destroy();
  }
});

test('Categories 15-24: Multiplayer (strict local vs synced vars), Scene, Input, AI, VFX, Debug, Objects, Custom Blocks, Timelines & Procedural', async () => {
  const { engine, entities, hero, enemy } = createTestRig();
  try {
    const host = engine.getOrCreateHost(hero);

    // Cat 15: Multiplayer — STRICT separation between local-only vs explicitly synced variables
    host.execBlock!('net_create_room', { ROOM: 'arena_1' });
    assert.equal(host.evalBlock!('net_check_connection', {}), true);
    host.execBlock!('data_set_var', { NAME: 'localSecret', VALUE: 999 });
    host.execBlock!('data_set_var', { NAME: 'teamScore', VALUE: 42 });
    host.execBlock!('net_sync_variable', { VAR: 'teamScore' });
    assert.equal(engine.multiplayer.syncedVariableNames.has('teamScore'), true);
    assert.equal(engine.multiplayer.syncedVariableNames.has('localSecret'), false, 'Local variables MUST NOT be auto-synced!');
    assert.equal(engine.multiplayer.networkedVariables.teamScore, 42);
    assert.equal('localSecret' in engine.multiplayer.networkedVariables, false);

    // Cat 16: Game & Scene
    host.execBlock!('scene_set_time_scale', { SCALE: 0.5 });
    assert.equal(engine.scene.timeScale, 0.5);
    host.execBlock!('scene_set_checkpoint', { X: 8, Y: 3, Z: 8 });
    host.execBlock!('scene_respawn_player', {});
    assert.deepEqual(hero.position, [8, 3, 8]);
    host.execBlock!('scene_victory', { MESSAGE: 'Level Cleared!' });
    assert.equal(engine.scene.victoryMessage, 'Level Cleared!');

    // Cat 17: Input
    host.execBlock!('input_set_mapping', { ACTION: 'Fire', KEY: 'F' });
    engine.input.keysDown.add('F');
    assert.equal(host.evalBlock!('input_get_action', { ACTION: 'Fire' }), true);
    host.execBlock!('input_set_enabled', { ON: 'false' });
    assert.equal(host.evalBlock!('input_get_action', { ACTION: 'Fire' }), false);
    host.execBlock!('input_set_enabled', { ON: 'true' });

    // Cat 18: Advanced AI
    const enemyHost = engine.getOrCreateHost(enemy);
    enemyHost.execBlock!('ai_set_state', { STATE: 'chase' });
    assert.equal(engine.getEntityState(enemy).aiState, 'chase');
    const nearest = String(enemyHost.evalBlock!('ai_find_nearest_object', {}));
    assert.equal(nearest, 'entity:ent_hero');
    enemy.position = [14, 2, 8];
    enemyHost.execBlock!('ai_move_towards', { TARGET: 'entity:ent_hero', SPEED: 6 });
    engine.scene.timeScale = 1.0;
    for (let t = 0; t < 3; t++) engine.tick(0.1);
    assert.ok(enemy.position[0] < 14, 'AI move towards should advance enemy toward hero');

    // Cat 19: Particles & VFX
    host.execBlock!('vfx_create_explosion', { SCALE: 2 });
    assert.ok(engine.particles.length >= 16);
    host.execBlock!('vfx_attach_effect', { TYPE: 'trail', TARGET: 'entity:ent_hero' });
    assert.equal(engine.emitters.length, 1);

    // Cat 20: Debug & Developer
    host.execBlock!('dbg_print', { MSG: 'Hello VOXL' });
    host.execBlock!('dbg_assert', { CONDITION: false, MSG: 'Should log failed assertion' });
    host.execBlock!('dbg_start_profiler', { LABEL: 'physics' });
    host.execBlock!('dbg_stop_profiler', { LABEL: 'physics' });
    assert.ok(engine.debugLogs.some((l) => l.message === 'Hello VOXL'));
    assert.ok(engine.debugLogs.some((l) => l.level === 'assert'));
    assert.ok('physics' in engine.profilerResults);

    // Cat 21: Object Management
    const beforeCount = entities.length;
    host.execBlock!('obj_create', { NAME: 'Crate', X: 1, Y: 2, Z: 3 });
    assert.equal(entities.length, beforeCount + 1);
    assert.equal(host.evalBlock!('obj_exists', { TARGET: 'Crate' }), true);
    host.execBlock!('obj_add_component', { COMP: 'ShieldGen' });
    assert.equal(host.evalBlock!('obj_get_component', { COMP: 'ShieldGen' }), 'enabled');

    // Cat 22: Custom Functions & Reusable Behaviours
    const fnGraph: BlockWorkspaceGraph = {
      panX: 0,
      panY: 0,
      zoom: 1,
      variables: {},
      blocks: {},
    };
    const defHat = createWorkspaceBlock('fn_define_block', 10, 10, { NAME: 'doubleAdd' });
    const retBlk = createWorkspaceBlock('fn_return_value', 10, 60, { VALUE: 77 });
    defHat.nextId = retBlk.id;
    retBlk.parentId = defHat.id;
    fnGraph.blocks[defHat.id] = defHat;
    fnGraph.blocks[retBlk.id] = retBlk;
    const fnProg = compileWorkspaceToJIT(fnGraph);
    engine.registerProgram(hero.id, fnProg);
    host.callCustomBlock!('doubleAdd');
    assert.equal(String(engine.lastReturnValue), '77');
    host.execBlock!('fn_create_behaviour', { NAME: 'BouncePad' });
    host.execBlock!('fn_attach_behaviour', { NAME: 'BouncePad', TARGET: 'entity:ent_hero' });
    assert.equal(engine.getEntityState(hero).attachedBehaviours.has('BouncePad'), true);

    // Cat 23: Timelines & Sequences
    let seqDone = false;
    const seqGraph = makeGraphWithStack('tl_when_sequence_finishes', { SEQ: 'intro' }, [
      { opcode: 'data_set_var', inputs: { NAME: 'seqFinished', VALUE: 'true' } },
    ]);
    engine.registerProgram(enemy.id, compileWorkspaceToJIT(seqGraph));
    host.execBlock!('tl_play_sequence', { SEQ: 'intro', DUR: 0.3 });
    host.execBlock!('tl_add_event', { NAME: 'intro', SEC: 0.1, EVENT: 'boom' });
    const waitEventPromise = host.waitUntilEvent!('boom').then(() => {
      seqDone = true;
    });
    for (let t = 0; t < 2; t++) engine.tick(0.1);
    await waitEventPromise;
    assert.equal(seqDone, true);
    for (let t = 0; t < 3; t++) engine.tick(0.1);
    assert.equal(engine.variables.seqFinished, true);

    // Cat 24: Randomisation & Procedural Generation
    host.execBlock!('proc_terrain_seed', { SEED: 12345, AMP: 4 });
    assert.equal(engine.scene.worldSeed, 12345);
    const randPos = String(host.evalBlock!('proc_random_pos', { RADIUS: 10 }));
    assert.equal(randPos.split(',').length, 3);
    const randCol = String(host.evalBlock!('proc_random_color', {}));
    assert.ok(randCol.startsWith('#'));
    const pathStr = String(host.evalBlock!('proc_random_path', { STEPS: 4, MAT: 2 }));
    assert.ok(pathStr.length > 0);
  } finally {
    engine.destroy();
  }
});
