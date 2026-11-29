/**
 * AdvancedBlocksCatalog.ts — Categories 17–24 of VOXL's Complete Scratch Block System
 *
 * 17. Input (15 blocks)
 * 18. Advanced AI (18 blocks)
 * 19. Particles & Effects (16 blocks)
 * 20. Debugging & Developer (17 blocks)
 * 21. Object Management (13 blocks)
 * 22. Custom Functions & Reusable Behaviours (10 blocks)
 * 23. Timelines & Sequences (10 blocks)
 * 24. Randomisation & Procedural Generation (10 blocks)
 */

import type { BlockDefinition } from '../BlockRegistry';
import {
  BOOL_OPTS,
  boolSock,
  COMPONENT_PRESET_OPTS,
  defBlock,
  drop,
  entDrop,
  KEY_EXTENDED_OPTS,
  lbl,
  MOUSE_BTN_OPTS,
  num,
  PARTICLE_PRESET_OPTS,
  str,
  STRUCTURE_PRESET_OPTS,
} from './catalogHelpers';

export const ADVANCED_BLOCKS_CATALOG: Record<string, BlockDefinition> = Object.fromEntries([
  // =========================================================================
  // 17. INPUT BLOCKS (15 Essential Input Controls)
  // =========================================================================
  defBlock('input_key_pressed', 'input', 'BOOLEAN', [lbl('Is Key'), drop('KEY', 'SPACE', KEY_EXTENDED_OPTS), lbl('Pressed This Frame?')], 'True on the exact frame the key is pressed.'),
  defBlock('input_key_held', 'input', 'BOOLEAN', [lbl('Is Key'), drop('KEY', 'W', KEY_EXTENDED_OPTS), lbl('Held?')], 'True while the key is held down.'),
  defBlock('input_key_released', 'input', 'BOOLEAN', [lbl('Is Key'), drop('KEY', 'SPACE', KEY_EXTENDED_OPTS), lbl('Released?')], 'True on the exact frame the key is released.'),
  defBlock('input_mouse_xy', 'input', 'REPORTER_NUMBER', [lbl('Get Mouse'), drop('AXIS', 'X', [{ label: 'X', value: 'X' }, { label: 'Y', value: 'Y' }])], 'Returns current mouse X or Y coordinate.'),
  defBlock('input_mouse_move', 'input', 'REPORTER_NUMBER', [lbl('Get Mouse Delta'), drop('AXIS', 'X', [{ label: 'dX', value: 'X' }, { label: 'dY', value: 'Y' }])], 'Returns mouse pointer movement delta this frame.'),
  defBlock('input_mouse_wheel', 'input', 'REPORTER_NUMBER', [lbl('Get Mouse Wheel Delta')], 'Returns scroll wheel delta this frame.'),
  defBlock('input_mouse_btn', 'input', 'BOOLEAN', [lbl('Is Mouse'), drop('BUTTON', 'left', MOUSE_BTN_OPTS), lbl('Pressed?')], 'True while chosen mouse button is pressed.'),
  defBlock('input_gamepad_axis', 'input', 'REPORTER_NUMBER', [lbl('Controller Axis'), num('AXIS', 0, 1, 0, 3)], 'Reads connected gamepad analog stick axis (-1 to 1).'),
  defBlock('input_gamepad_btn', 'input', 'BOOLEAN', [lbl('Controller Button'), num('BTN', 0, 1, 0, 16), lbl('Pressed?')], 'True if connected gamepad button is pressed.'),
  defBlock('input_touch_pos', 'input', 'REPORTER_NUMBER', [lbl('Touch Position'), drop('AXIS', 'X', [{ label: 'X', value: 'X' }, { label: 'Y', value: 'Y' }])], 'Returns active touch X or Y coordinate.'),
  defBlock('input_screen_touched', 'input', 'BOOLEAN', [lbl('Is Screen Touched?')], 'True if a touch pointer is active on screen.'),
  defBlock('input_set_mapping', 'input', 'STACK', [lbl('Map Action'), str('ACTION', 'Jump'), lbl('to Key'), drop('KEY', 'SPACE', KEY_EXTENDED_OPTS)], 'Binds a named input action to a keyboard key.'),
  defBlock('input_set_enabled', 'input', 'STACK', [lbl('Set Input Enabled'), drop('ON', 'true', BOOL_OPTS)], 'Enables or disables player input processing.'),
  defBlock('input_get_action', 'input', 'BOOLEAN', [lbl('Is Input Action'), str('ACTION', 'Jump'), lbl('Active?')], 'True if the mapped input action is currently active.'),
  defBlock('input_when_action_triggered', 'input', 'HAT', [lbl('When Input Action'), str('ACTION', 'Jump'), lbl('Triggered')], 'Fires whenever the mapped input action triggers.'),

  // =========================================================================
  // 18. ADVANCED AI BLOCKS (18 Autonomous Agent Blocks)
  // =========================================================================
  defBlock('ai_move_towards', 'ai', 'STACK', [lbl('AI Move Towards'), entDrop('TARGET', 'any'), lbl('speed'), num('SPEED', 5, 0.5)], 'Steers this entity directly toward target entity.'),
  defBlock('ai_follow_object', 'ai', 'STACK', [lbl('AI Follow'), entDrop('TARGET', 'any'), lbl('keep dist'), num('DIST', 3, 0.5)], 'Continuously follows target while maintaining follow distance.'),
  defBlock('ai_flee_from', 'ai', 'STACK', [lbl('AI Flee From'), entDrop('TARGET', 'any'), lbl('speed'), num('SPEED', 6, 0.5)], 'Steers rapidly away from target entity.'),
  defBlock('ai_patrol_points', 'ai', 'STACK', [lbl('AI Patrol X1'), num('X1', 24, 1), lbl('Z1'), num('Z1', 24, 1), lbl('to X2'), num('X2', 40, 1), lbl('Z2'), num('Z2', 40, 1), lbl('spd'), num('SPEED', 4, 0.5)], 'Patrols back and forth between two world points.'),
  defBlock('ai_find_nearest_object', 'ai', 'REPORTER_STRING', [lbl('Find Nearest Object')], 'Returns entity reference ("entity:<id>") of nearest other entity.'),
  defBlock('ai_find_nearest_enemy', 'ai', 'REPORTER_STRING', [lbl('Find Nearest Enemy')], 'Returns entity reference of nearest entity tagged enemy.'),
  defBlock('ai_set_target', 'ai', 'STACK', [lbl('Set AI Target to'), entDrop('TARGET', 'any')], 'Assigns active AI target entity.'),
  defBlock('ai_clear_target', 'ai', 'STACK', [lbl('Clear AI Target')], 'Clears active AI target and stops pursuit.'),
  defBlock('ai_look_at_target', 'ai', 'STACK', [lbl('AI Look At Target')], 'Rotates entity to face its current AI target.'),
  defBlock('ai_detect_obstacles', 'ai', 'BOOLEAN', [lbl('AI Obstacle Ahead within'), num('DIST', 3.5, 0.5), lbl('vox?')], 'True if a solid obstacle is detected ahead via DDA raycast.'),
  defBlock('ai_move_to_pos', 'ai', 'STACK', [lbl('AI Move To X'), num('X', 32, 1), lbl('Y'), num('Y', 12, 1), lbl('Z'), num('Z', 32, 1), lbl('spd'), num('SPEED', 5, 0.5)], 'Moves agent smoothly toward target coordinates.'),
  defBlock('ai_set_state', 'ai', 'STACK', [lbl('Set AI State to'), str('STATE', 'patrol')], 'Sets the entity AI state machine label.'),
  defBlock('ai_switch_state', 'ai', 'STACK', [lbl('Switch AI State to'), str('STATE', 'chase')], 'Switches AI state and logs state transition.'),
  defBlock('ai_wait_for_target', 'ai', 'STACK', [lbl('AI Wait Until Target Within'), num('DIST', 10, 1)], 'Holds agent idle until target enters range.'),
  defBlock('ai_attack_target', 'ai', 'STACK', [lbl('AI Attack Target for'), num('DMG', 10, 1), lbl('HP')], 'Deals damage to the current AI target if in range.'),
  defBlock('ai_take_cover', 'ai', 'STACK', [lbl('AI Take Cover From'), entDrop('TARGET', 'any')], 'Moves agent away and seeks nearest solid cover.'),
  defBlock('ai_random_movement', 'ai', 'STACK', [lbl('AI Wander radius'), num('RADIUS', 6, 1), lbl('speed'), num('SPEED', 3.5, 0.5)], 'Picks a random nearby point and moves toward it.'),
  defBlock('ai_choose_waypoint', 'ai', 'REPORTER_STRING', [lbl('Choose Random Waypoint radius'), num('RADIUS', 10, 1)], 'Returns a random navigable "x,y,z" waypoint coordinate.'),

  // =========================================================================
  // 19. PARTICLES & EFFECTS BLOCKS (16 VFX Emitter Blocks)
  // =========================================================================
  defBlock('vfx_spawn_particles', 'particles', 'STACK', [lbl('Spawn Particles'), drop('TYPE', 'sparks', PARTICLE_PRESET_OPTS), lbl('count'), num('COUNT', 16, 2, 1, 100)], 'Spawns a burst of 3D particles at entity position.'),
  defBlock('vfx_destroy_particles', 'particles', 'STACK', [lbl('Destroy All Particles')], 'Clears all active particles and emitters.'),
  defBlock('vfx_set_count', 'particles', 'STACK', [lbl('Set Particle Count'), num('COUNT', 24, 2, 1, 200)], 'Configures default particle burst count.'),
  defBlock('vfx_set_lifetime', 'particles', 'STACK', [lbl('Set Particle Lifetime'), num('SEC', 1.2, 0.1, 0.1)], 'Configures particle lifetime in seconds.'),
  defBlock('vfx_set_velocity', 'particles', 'STACK', [lbl('Set Particle Speed'), num('SPEED', 6, 0.5, 0)], 'Configures initial outward particle speed.'),
  defBlock('vfx_set_size', 'particles', 'STACK', [lbl('Set Particle Size'), num('SIZE', 0.25, 0.05, 0.05)], 'Configures 3D particle cube size.'),
  defBlock('vfx_set_color', 'particles', 'STACK', [lbl('Set Particle Colour'), str('COLOR', '#f59e0b')], 'Configures particle color hex.'),
  defBlock('vfx_set_gravity', 'particles', 'STACK', [lbl('Set Particle Gravity'), num('GRAV', -14, 1)], 'Configures vertical gravity acting on particles.'),
  defBlock('vfx_set_emission_rate', 'particles', 'STACK', [lbl('Set Emission Rate'), num('RATE', 12, 1, 0), lbl('/s')], 'Sets continuous particles emitted per second.'),
  defBlock('vfx_create_explosion', 'particles', 'STACK', [lbl('Create Explosion Effect scale'), num('SCALE', 1.5, 0.5, 0.2)], 'Triggers orange/red fiery explosion particle burst.'),
  defBlock('vfx_create_smoke', 'particles', 'STACK', [lbl('Create Smoke Puff count'), num('COUNT', 12, 2)], 'Spawns rising grey smoke particles.'),
  defBlock('vfx_create_sparks', 'particles', 'STACK', [lbl('Create Sparks count'), num('COUNT', 16, 2)], 'Spawns fast bright metallic spark particles.'),
  defBlock('vfx_create_dust', 'particles', 'STACK', [lbl('Create Dust Cloud count'), num('COUNT', 10, 2)], 'Spawns earthy ground dust particles.'),
  defBlock('vfx_create_splash', 'particles', 'STACK', [lbl('Create Water Splash count'), num('COUNT', 14, 2)], 'Spawns blue water droplet splash particles.'),
  defBlock('vfx_create_trail', 'particles', 'STACK', [lbl('Create Motion Trail colour'), str('COLOR', '#38bdf8')], 'Enables continuous particle trail behind object.'),
  defBlock('vfx_attach_effect', 'particles', 'STACK', [lbl('Attach Effect'), drop('TYPE', 'sparks', PARTICLE_PRESET_OPTS), lbl('to'), entDrop('TARGET', 'any')], 'Attaches a continuous particle emitter to target entity.'),

  // =========================================================================
  // 20. DEBUGGING & DEVELOPER BLOCKS (17 Dev Diagnostics Blocks)
  // =========================================================================
  defBlock('dbg_print', 'debug', 'STACK', [lbl('Print Message'), str('MSG', 'Hello VOXL!')], 'Logs an info message to the Scratch debug console.'),
  defBlock('dbg_warn', 'debug', 'STACK', [lbl('Log Warning'), str('MSG', 'Low energy!')], 'Logs a warning entry to the debug console.'),
  defBlock('dbg_error', 'debug', 'STACK', [lbl('Log Error'), str('MSG', 'Missing target!')], 'Logs an error entry to the debug console.'),
  defBlock('dbg_draw_line', 'debug', 'STACK', [lbl('Draw Debug Line from'), str('A', '0,0,0'), lbl('to'), str('B', '10,5,10'), lbl('col'), str('COLOR', '#22c55e')], 'Draws a debug wireframe line segment in world space.'),
  defBlock('dbg_draw_sphere', 'debug', 'STACK', [lbl('Draw Debug Sphere r='), num('RADIUS', 2, 0.5), lbl('col'), str('COLOR', '#38bdf8')], 'Draws a debug wireframe sphere around entity.'),
  defBlock('dbg_draw_box', 'debug', 'STACK', [lbl('Draw Debug Box size'), num('SIZE', 2, 0.5), lbl('col'), str('COLOR', '#f59e0b')], 'Draws a debug bounding box around entity.'),
  defBlock('dbg_show_fps', 'debug', 'STACK', [lbl('Show FPS Overlay'), drop('ON', 'true', BOOL_OPTS)], 'Toggles live FPS debug overlay.'),
  defBlock('dbg_show_pos', 'debug', 'STACK', [lbl('Show Object Position'), drop('ON', 'true', BOOL_OPTS)], 'Displays live XYZ coordinate overlay for this object.'),
  defBlock('dbg_show_vel', 'debug', 'STACK', [lbl('Show Velocity Vector'), drop('ON', 'true', BOOL_OPTS)], 'Displays live velocity debug readout.'),
  defBlock('dbg_show_colliders', 'debug', 'STACK', [lbl('Show Collision Shapes'), drop('ON', 'true', BOOL_OPTS)], 'Toggles collision radius/shape debug visualization.'),
  defBlock('dbg_set_mode', 'debug', 'STACK', [lbl('Set Debug Mode'), drop('ON', 'true', BOOL_OPTS)], 'Enables or disables global studio debug mode.'),
  defBlock('dbg_assert', 'debug', 'STACK', [lbl('Assert'), boolSock('CONDITION', 1), lbl('msg'), str('MSG', 'Assertion failed')], 'Logs an assertion error if condition evaluates to false.'),
  defBlock('dbg_start_profiler', 'debug', 'STACK', [lbl('Start Profiler'), str('LABEL', 'ai_step')], 'Starts a high-resolution performance timer.'),
  defBlock('dbg_stop_profiler', 'debug', 'STACK', [lbl('Stop Profiler'), str('LABEL', 'ai_step')], 'Stops profiler timer and records elapsed milliseconds.'),
  defBlock('dbg_get_memory', 'debug', 'REPORTER_NUMBER', [lbl('Get Memory Usage (MB)')], 'Returns estimated JS heap memory usage in MB.'),
  defBlock('dbg_breakpoint', 'debug', 'STACK', [lbl('Breakpoint'), str('LABEL', 'bp_1')], 'Records breakpoint snapshot and pauses when debug mode is on.'),
  defBlock('dbg_watch_var', 'debug', 'STACK', [lbl('Watch Variable'), str('VAR', 'score')], 'Pins a variable to the live debug watch table.'),

  // =========================================================================
  // 21. OBJECT MANAGEMENT BLOCKS (13 Entity & Component Lifecycle Blocks)
  // =========================================================================
  defBlock('obj_create', 'objects', 'STACK', [lbl('Create Object named'), str('NAME', 'NewCrate'), lbl('at X'), num('X', 32, 1), lbl('Y'), num('Y', 12, 1), lbl('Z'), num('Z', 32, 1)], 'Creates a brand-new entity in the active scene.'),
  defBlock('obj_duplicate', 'objects', 'STACK', [lbl('Duplicate Object'), entDrop('TARGET', 'any')], 'Duplicates an existing scene entity.'),
  defBlock('obj_destroy', 'objects', 'STACK', [lbl('Destroy Object'), entDrop('TARGET', 'any')], 'Removes target entity from the scene.'),
  defBlock('obj_find_by_name', 'objects', 'REPORTER_STRING', [lbl('Find Object By Name'), str('NAME', 'Player Rig')], 'Returns entity reference matching name (or empty string).'),
  defBlock('obj_find_by_tag', 'objects', 'REPORTER_STRING', [lbl('Find Objects By Tag'), str('TAG', 'collectible')], 'Returns comma-separated entity refs matching tag.'),
  defBlock('obj_get_children', 'objects', 'REPORTER_STRING', [lbl('Get Child Objects')], 'Returns comma-separated child entity IDs attached to this object.'),
  defBlock('obj_get_parent', 'objects', 'REPORTER_STRING', [lbl('Get Parent Object')], 'Returns parent entity reference (or empty string).'),
  defBlock('obj_set_tag', 'objects', 'STACK', [lbl('Set Object Tag to'), drop('TAG', 'prop', [{ label: 'player', value: 'player' }, { label: 'enemy', value: 'enemy' }, { label: 'collectible', value: 'collectible' }, { label: 'prop', value: 'prop' }])], 'Changes this entity tag category.'),
  defBlock('obj_exists', 'objects', 'BOOLEAN', [lbl('Does Object'), entDrop('TARGET', 'any'), lbl('Exist?')], 'True if the referenced entity is active in the scene.'),
  defBlock('obj_get_component', 'objects', 'REPORTER_STRING', [lbl('Get Component'), drop('COMP', 'vehicle', COMPONENT_PRESET_OPTS)], 'Returns active status/JSON summary of a component on this entity.'),
  defBlock('obj_toggle_component', 'objects', 'STACK', [lbl('Set Component'), drop('COMP', 'vehicle', COMPONENT_PRESET_OPTS), lbl('enabled'), drop('ON', 'true', BOOL_OPTS)], 'Enables or disables a component/behavior on this entity.'),
  defBlock('obj_add_component', 'objects', 'STACK', [lbl('Add Component'), drop('COMP', 'patrol', COMPONENT_PRESET_OPTS)], 'Attaches a behavior or custom component to this entity.'),
  defBlock('obj_remove_component', 'objects', 'STACK', [lbl('Remove Component'), drop('COMP', 'patrol', COMPONENT_PRESET_OPTS)], 'Removes a behavior or custom component from this entity.'),

  // =========================================================================
  // 22. CUSTOM FUNCTIONS & REUSABLE BEHAVIOURS (10 Modular Logic Blocks)
  // =========================================================================
  defBlock('fn_define_block', 'functions', 'HAT', [lbl('Define Custom Block'), str('NAME', 'superJump')], 'Defines a reusable custom block function.'),
  defBlock('fn_call_block', 'functions', 'STACK', [lbl('Call Custom Block'), str('NAME', 'superJump')], 'Invokes a defined custom block immediately.'),
  defBlock('fn_call_block_wait', 'functions', 'STACK', [lbl('Call Custom Block'), str('NAME', 'superJump'), lbl('and Wait')], 'Invokes a custom block and awaits its completion.'),
  defBlock('fn_return_value', 'functions', 'STACK', [lbl('Return Value'), str('VALUE', '0')], 'Sets the return value of the current custom block and returns.'),
  defBlock('fn_pass_param', 'functions', 'STACK', [lbl('Pass Parameter'), str('KEY', 'power'), lbl('='), str('VALUE', '15')], 'Sets a named parameter before calling a custom block.'),
  defBlock('fn_set_default_param', 'functions', 'STACK', [lbl('Set Default Param'), str('KEY', 'power'), lbl('='), str('VALUE', '10')], 'Sets a default parameter value if not supplied by caller.'),
  defBlock('fn_create_behaviour', 'functions', 'STACK', [lbl('Create Reusable Behaviour'), str('NAME', 'BouncyProp')], 'Registers a named reusable behaviour blueprint.'),
  defBlock('fn_attach_behaviour', 'functions', 'STACK', [lbl('Attach Behaviour'), str('NAME', 'BouncyProp'), lbl('to'), entDrop('TARGET', 'any')], 'Attaches a reusable behaviour to target entity.'),
  defBlock('fn_remove_behaviour', 'functions', 'STACK', [lbl('Remove Behaviour'), str('NAME', 'BouncyProp'), lbl('from'), entDrop('TARGET', 'any')], 'Detaches a reusable behaviour from target entity.'),
  defBlock('fn_inherit_behaviour', 'functions', 'STACK', [lbl('Behaviour'), str('CHILD', 'SuperBouncy'), lbl('Inherits'), str('PARENT', 'BouncyProp')], 'Inherits rules and defaults from a parent reusable behaviour.'),

  // =========================================================================
  // 23. TIMELINES & SEQUENCES (10 Cutscene & Choreographed Event Blocks)
  // =========================================================================
  defBlock('tl_start', 'timelines', 'STACK', [lbl('Start Timeline'), str('NAME', 'intro_cutscene')], 'Starts a named timeline from t=0.'),
  defBlock('tl_stop', 'timelines', 'STACK', [lbl('Stop Timeline'), str('NAME', 'intro_cutscene')], 'Stops and resets a timeline.'),
  defBlock('tl_pause', 'timelines', 'STACK', [lbl('Pause Timeline'), str('NAME', 'intro_cutscene')], 'Pauses a running timeline at its current timestamp.'),
  defBlock('tl_add_event', 'timelines', 'STACK', [lbl('Add Timeline Event'), str('NAME', 'intro_cutscene'), lbl('at'), num('SEC', 1.5, 0.1, 0), lbl('s ->'), str('EVENT', 'cue_camera')], 'Schedules a named cue event on a timeline timestamp.'),
  defBlock('tl_wait_until_event', 'timelines', 'STACK', [lbl('Wait Until Event'), str('EVENT', 'cue_camera')], 'Pauses script until the named timeline/broadcast event fires.'),
  defBlock('tl_play_sequence', 'timelines', 'STACK', [lbl('Play Sequence'), str('SEQ', 'victory_pan'), lbl('dur'), num('DUR', 2.0, 0.5, 0.1), lbl('s')], 'Plays a scripted sequence for the given duration.'),
  defBlock('tl_play_sequence_wait', 'timelines', 'STACK', [lbl('Play Sequence'), str('SEQ', 'victory_pan'), lbl('dur'), num('DUR', 2.0, 0.5, 0.1), lbl('s and Wait')], 'Plays a sequence and waits until it finishes.'),
  defBlock('tl_set_speed', 'timelines', 'STACK', [lbl('Set Sequence'), str('SEQ', 'victory_pan'), lbl('Speed'), num('SPEED', 1.5, 0.1, 0.1)], 'Sets playback speed multiplier for a timeline/sequence.'),
  defBlock('tl_loop_sequence', 'timelines', 'STACK', [lbl('Loop Sequence'), str('SEQ', 'victory_pan'), drop('LOOP', 'true', BOOL_OPTS)], 'Toggles looping mode on a sequence.'),
  defBlock('tl_when_sequence_finishes', 'timelines', 'HAT', [lbl('When Sequence'), str('SEQ', 'victory_pan'), lbl('Finishes')], 'Fires when the named sequence completes.'),

  // =========================================================================
  // 24. RANDOMISATION & PROCEDURAL GENERATION (10 Procedural Blocks)
  // =========================================================================
  defBlock('proc_random_pos', 'procedural', 'REPORTER_STRING', [lbl('Random Position radius'), num('RADIUS', 12, 1, 1)], 'Generates a random "x,y,z" position within radius of origin.'),
  defBlock('proc_random_rot', 'procedural', 'REPORTER_NUMBER', [lbl('Random Rotation (0–360 deg)')], 'Generates a random yaw rotation in degrees.'),
  defBlock('proc_random_scale', 'procedural', 'REPORTER_NUMBER', [lbl('Random Scale'), num('MIN', 0.6, 0.1), lbl('to'), num('MAX', 1.8, 0.1)], 'Generates a random uniform scale multiplier.'),
  defBlock('proc_random_color', 'procedural', 'REPORTER_STRING', [lbl('Random Colour Hex')], 'Generates a vibrant random hex color string.'),
  defBlock('proc_random_from_list', 'procedural', 'REPORTER_STRING', [lbl('Random Item From List'), str('LIST', 'inventory')], 'Picks a random element from a named list.'),
  defBlock('proc_spawn_around', 'procedural', 'STACK', [lbl('Spawn'), entDrop('TARGET', 'any'), lbl('Around Pos X'), num('X', 32, 1), lbl('Z'), num('Z', 32, 1), lbl('dist'), num('DIST', 6, 1)], 'Clones and spawns an entity around a world point.'),
  defBlock('proc_spawn_in_radius', 'procedural', 'STACK', [lbl('Spawn'), num('COUNT', 3, 1, 1, 20), lbl('of'), entDrop('TARGET', 'any'), lbl('in radius'), num('RADIUS', 8, 1)], 'Spawns multiple clones randomly distributed in a radius.'),
  defBlock('proc_random_path', 'procedural', 'STACK', [lbl('Generate Random Path steps'), num('STEPS', 12, 1, 2, 48), lbl('mat'), num('MAT', 8, 1)], 'Builds a winding procedural voxel path from entity position.'),
  defBlock('proc_structure', 'procedural', 'STACK', [lbl('Generate Procedural'), drop('TYPE', 'tower', STRUCTURE_PRESET_OPTS), lbl('seed'), num('SEED', 42, 1)], 'Builds a seeded procedural voxel structure near the entity.'),
  defBlock('proc_terrain_seed', 'procedural', 'STACK', [lbl('Generate Terrain Seed'), num('SEED', 2026, 1), lbl('amp'), num('AMP', 6, 1)], 'Generates deterministic procedural terrain from a numeric seed.'),
]);
