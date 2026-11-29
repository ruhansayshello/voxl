/**
 * CoreBlocksCatalog.ts — Categories 1–8 of VOXL's Complete Scratch Block System
 *
 * 1. Motion (16 blocks)
 * 2. Events (17 blocks)
 * 3. Control (17 blocks)
 * 4. Sensing (21 blocks)
 * 5. Physics (18 blocks)
 * 6. Variables & Data (16 blocks)
 * 7. Operators (23 blocks)
 * 8. Appearance & Materials (19 blocks)
 */

import type { BlockDefinition } from '../BlockRegistry';
import {
  AXIS_OPTS,
  BOOL_OPTS,
  boolSock,
  defBlock,
  drop,
  entDrop,
  KEY_EXTENDED_OPTS,
  lbl,
  MATERIAL_PRESET_OPTS,
  MOUSE_BTN_OPTS,
  num,
  str,
} from './catalogHelpers';

export const CORE_BLOCKS_CATALOG: Record<string, BlockDefinition> = Object.fromEntries([
  // =========================================================================
  // 1. MOTION BLOCKS (16 Essential Blocks)
  // =========================================================================
  defBlock('motion_move_axis', 'motion', 'STACK', [lbl('Move'), drop('AXIS', 'X', AXIS_OPTS), lbl('by'), num('AMOUNT', 1, 0.5)], 'Moves the object along X, Y, or Z.'),
  defBlock('motion_move_forward', 'motion', 'STACK', [lbl('Move Forward by'), num('DIST', 2, 0.5)], 'Moves forward relative to object facing direction.'),
  defBlock('motion_move_backward', 'motion', 'STACK', [lbl('Move Backward by'), num('DIST', 2, 0.5)], 'Moves backward relative to object facing direction.'),
  defBlock('motion_set_position', 'motion', 'STACK', [lbl('Set Position X'), num('X', 32, 0.5), lbl('Y'), num('Y', 12, 0.5), lbl('Z'), num('Z', 32, 0.5)], 'Sets exact world position (X, Y, Z).'),
  defBlock('motion_change_pos_vec', 'motion', 'STACK', [lbl('Change Position by Vec X'), num('DX', 1, 0.5), lbl('Y'), num('DY', 0, 0.5), lbl('Z'), num('DZ', 0, 0.5)], 'Applies a 3D offset vector to world position.'),
  defBlock('motion_glide_to', 'motion', 'STACK', [lbl('Glide to X'), num('X', 32, 0.5), lbl('Y'), num('Y', 14, 0.5), lbl('Z'), num('Z', 36, 0.5), lbl('in'), num('SEC', 1.0, 0.1, 0.05), lbl('s')], 'Smoothly glides object to target world position over duration.'),
  defBlock('motion_point_towards', 'motion', 'STACK', [lbl('Point Towards'), entDrop('TARGET', 'any')], 'Rotates object to face target entity.'),
  defBlock('motion_rotate_axis', 'motion', 'STACK', [lbl('Rotate'), drop('AXIS', 'Y', AXIS_OPTS), lbl('by'), num('DEG', 15, 5), lbl('deg')], 'Rotates object incrementally around X, Y, or Z axis.'),
  defBlock('motion_set_rotation', 'motion', 'STACK', [lbl('Set Rotation X'), num('RX', 0, 5), lbl('Y'), num('RY', 0, 5), lbl('Z'), num('RZ', 0, 5)], 'Sets exact Euler rotation in degrees.'),
  defBlock('motion_look_at_pos', 'motion', 'STACK', [lbl('Look At X'), num('X', 32, 0.5), lbl('Y'), num('Y', 12, 0.5), lbl('Z'), num('Z', 32, 0.5)], 'Rotates object to face an exact 3D coordinate.'),
  defBlock('motion_set_scale', 'motion', 'STACK', [lbl('Set Scale to'), num('SCALE', 1.0, 0.1, 0.05)], 'Sets uniform object scale.'),
  defBlock('motion_change_scale', 'motion', 'STACK', [lbl('Change Scale by'), num('DELTA', 0.2, 0.1)], 'Changes object scale incrementally.'),
  defBlock('motion_set_visible', 'motion', 'STACK', [lbl('Set Visible'), drop('VISIBLE', 'true', BOOL_OPTS)], 'Shows or hides the object.'),
  defBlock('motion_set_parent', 'motion', 'STACK', [lbl('Set Parent to'), entDrop('PARENT', 'any')], 'Attaches this object to another parent object.'),
  defBlock('motion_detach_parent', 'motion', 'STACK', [lbl('Detach From Parent')], 'Removes any parent attachment.'),
  defBlock('motion_get_distance', 'motion', 'REPORTER_NUMBER', [lbl('Distance to'), entDrop('TARGET', 'any')], 'Calculates 3D Euclidean distance to target object.'),

  // =========================================================================
  // 2. EVENTS BLOCKS (17 Essential Triggers — plus legacy HATs preserved)
  // =========================================================================
  defBlock('event_when_game_stops', 'events', 'HAT', [lbl('When Game Stops')], 'Fires once when Play Level stops.'),
  defBlock('event_when_spawn', 'events', 'HAT', [lbl('When Object Spawns')], 'Fires when this object or a clone spawns.'),
  defBlock('event_when_destroyed', 'events', 'HAT', [lbl('When Object Is Destroyed')], 'Fires right before this object is destroyed.'),
  defBlock('event_when_key_released', 'events', 'HAT', [lbl('When Key'), drop('KEY', 'SPACE', KEY_EXTENDED_OPTS), lbl('Released')], 'Fires when the chosen key is released.'),
  defBlock('event_when_mouse_clicked', 'events', 'HAT', [lbl('When Mouse'), drop('BUTTON', 'left', MOUSE_BTN_OPTS), lbl('Clicked')], 'Fires when the mouse button is clicked.'),
  defBlock('event_when_mouse_enters', 'events', 'HAT', [lbl('When Mouse Enters Object')], 'Fires when cursor hovers over this object.'),
  defBlock('event_when_collision_ends', 'events', 'HAT', [lbl('When Collision With'), entDrop('TAG', 'any'), lbl('Ends')], 'Fires when contact with target object ends.'),
  defBlock('event_when_timer_reaches', 'events', 'HAT', [lbl('When Timer Reaches'), num('SEC', 5, 0.5, 0), lbl('s')], 'Fires once when play timer reaches the given seconds.'),
  defBlock('event_when_variable_changes', 'events', 'HAT', [lbl('When Variable'), str('VAR', 'score'), lbl('Changes')], 'Fires whenever the watched variable value changes.'),
  defBlock('event_when_message_received', 'events', 'HAT', [lbl('When Message'), str('MSG', 'start_wave'), lbl('Received')], 'Fires when a matching broadcast message is sent.'),
  defBlock('event_when_player_joins', 'events', 'HAT', [lbl('When Player Joins')], 'Fires when a player joins the multiplayer room.'),
  defBlock('event_when_player_leaves', 'events', 'HAT', [lbl('When Player Leaves')], 'Fires when a player leaves the multiplayer room.'),
  defBlock('event_every_x_seconds', 'events', 'HAT', [lbl('Every'), num('SEC', 2.0, 0.5, 0.1), lbl('Seconds')], 'Fires repeatedly on an interval in seconds.'),

  // =========================================================================
  // 3. CONTROL BLOCKS (17 Essential Flow Blocks)
  // =========================================================================
  defBlock('control_wait', 'control', 'STACK', [lbl('Wait'), num('SEC', 1.0, 0.1, 0), lbl('seconds')], 'Pauses current script execution for X seconds.'),
  defBlock('control_forever', 'control', 'C_BLOCK', [lbl('Forever (Every Tick)')], 'Continuously executes inner blocks on every tick until stopped.'),
  defBlock('control_else_if', 'control', 'C_BLOCK', [lbl('Else If'), boolSock('CONDITION', 1), lbl('then')], 'Conditional branch evaluated after a preceding If block.', { hasSecondSubstack: true, secondMouthLabel: 'Else' }),
  defBlock('control_repeat_until', 'control', 'C_BLOCK', [lbl('Repeat Until'), boolSock('CONDITION', 1)], 'Repeats inner blocks until condition becomes true.'),
  defBlock('control_while', 'control', 'C_BLOCK', [lbl('While'), boolSock('CONDITION', 1), lbl('do')], 'Repeats inner blocks while condition remains true.'),
  defBlock('control_stop_script', 'control', 'STACK', [lbl('Stop This Script')], 'Immediately halts the currently running script.'),
  defBlock('control_stop_all', 'control', 'STACK', [lbl('Stop All Scripts')], 'Halts all active scripts and loops across the game.'),
  defBlock('control_create_clone', 'control', 'STACK', [lbl('Create Clone of'), entDrop('TARGET', 'any')], 'Spawns a live runtime clone of an entity.'),
  defBlock('control_delete_clone', 'control', 'STACK', [lbl('Delete This Clone')], 'Deletes this cloned entity from the scene.'),
  defBlock('control_run_script', 'control', 'STACK', [lbl('Run Script / Message'), str('NAME', 'start_wave')], 'Triggers another script or message handler immediately.'),
  defBlock('control_run_script_wait', 'control', 'STACK', [lbl('Run Script'), str('NAME', 'start_wave'), lbl('and Wait')], 'Runs a named script and waits until it finishes.'),
  defBlock('control_start_parallel', 'control', 'C_BLOCK', [lbl('Start Parallel Script')], 'Runs inner stack concurrently without blocking the current stack.'),
  defBlock('control_break', 'control', 'STACK', [lbl('Break Loop')], 'Exits the innermost Repeat / While loop immediately.'),
  defBlock('control_return', 'control', 'STACK', [lbl('Return From Script')], 'Returns immediately from the current script or function.'),

  // =========================================================================
  // 4. SENSING BLOCKS (21 Essential Sensors)
  // =========================================================================
  defBlock('sensing_touching_object', 'sensing', 'BOOLEAN', [lbl('Is Touching'), entDrop('TARGET', 'any'), lbl('?')], 'True if currently overlapping target entity.'),
  defBlock('sensing_touching_water', 'sensing', 'BOOLEAN', [lbl('Is Touching Water?')], 'True if entity is inside or touching water voxels.'),
  defBlock('sensing_touching_wall', 'sensing', 'BOOLEAN', [lbl('Is Touching Wall?')], 'True if a solid wall voxel is immediately adjacent.'),
  defBlock('sensing_is_visible', 'sensing', 'BOOLEAN', [lbl('Is Object Visible?')], 'True if this object is currently visible.'),
  defBlock('sensing_distance_to_object', 'sensing', 'REPORTER_NUMBER', [lbl('Distance to Object'), entDrop('TARGET', 'any')], 'Returns 3D distance to target object.'),
  defBlock('sensing_direction_to_object', 'sensing', 'REPORTER_NUMBER', [lbl('Direction Towards'), entDrop('TARGET', 'any'), lbl('(deg)')], 'Returns yaw angle in degrees towards target object.'),
  defBlock('sensing_raycast', 'sensing', 'REPORTER_NUMBER', [lbl('Raycast Distance max'), num('DIST', 32, 1, 1)], 'Casts a 3D DDA voxel ray and returns hit distance.'),
  defBlock('sensing_sphere_cast', 'sensing', 'BOOLEAN', [lbl('Sphere Cast radius'), num('RADIUS', 3, 0.5, 0.2), lbl('Hits?')], 'Checks if any entity or solid voxel is within radius.'),
  defBlock('sensing_mouse_pos', 'sensing', 'REPORTER_NUMBER', [lbl('Mouse Position'), drop('AXIS', 'X', [{ label: 'X', value: 'X' }, { label: 'Y', value: 'Y' }])], 'Returns current mouse X or Y pixel coordinate.'),
  defBlock('sensing_camera_pos', 'sensing', 'REPORTER_NUMBER', [lbl('Camera Position'), drop('AXIS', 'X', AXIS_OPTS)], 'Returns active camera X, Y, or Z coordinate.'),
  defBlock('sensing_camera_dir', 'sensing', 'REPORTER_NUMBER', [lbl('Camera Direction'), drop('AXIS', 'X', AXIS_OPTS)], 'Returns active camera forward direction X, Y, or Z.'),
  defBlock('sensing_key_state', 'sensing', 'BOOLEAN', [lbl('Key State'), drop('KEY', 'SPACE', KEY_EXTENDED_OPTS)], 'True while the selected key is held down.'),
  defBlock('sensing_mouse_btn_state', 'sensing', 'BOOLEAN', [lbl('Mouse Button'), drop('BUTTON', 'left', MOUSE_BTN_OPTS), lbl('Down?')], 'True while the selected mouse button is pressed.'),
  defBlock('sensing_get_velocity', 'sensing', 'REPORTER_NUMBER', [lbl('Velocity'), drop('AXIS', 'X', AXIS_OPTS)], 'Returns current velocity component along X, Y, or Z.'),
  defBlock('sensing_get_speed', 'sensing', 'REPORTER_NUMBER', [lbl('Get Speed')], 'Returns total scalar speed of the object.'),
  defBlock('sensing_get_acceleration', 'sensing', 'REPORTER_NUMBER', [lbl('Get Acceleration')], 'Returns instantaneous acceleration magnitude.'),
  defBlock('sensing_get_health', 'sensing', 'REPORTER_NUMBER', [lbl('Get Object Health')], 'Returns current HP of this object.'),
  defBlock('sensing_get_collision_normal', 'sensing', 'REPORTER_NUMBER', [lbl('Collision Normal'), drop('AXIS', 'Y', AXIS_OPTS)], 'Returns last collision surface normal component.'),
  defBlock('sensing_get_surface_material', 'sensing', 'REPORTER_NUMBER', [lbl('Get Surface Material ID')], 'Returns voxel block material ID directly beneath the object.'),
  defBlock('sensing_get_game_time', 'sensing', 'REPORTER_NUMBER', [lbl('Time Since Game Started (s)')], 'Returns elapsed play time in seconds.'),

  // =========================================================================
  // 5. PHYSICS BLOCKS (18 Essential Physics Controls)
  // =========================================================================
  defBlock('physics_add_force', 'physics', 'STACK', [lbl('Add Force X'), num('FX', 0, 1), lbl('Y'), num('FY', 15, 1), lbl('Z'), num('FZ', 0, 1)], 'Applies continuous force vector (F / mass * dt).'),
  defBlock('physics_add_impulse', 'physics', 'STACK', [lbl('Add Impulse X'), num('IX', 0, 1), lbl('Y'), num('IY', 12, 1), lbl('Z'), num('IZ', 0, 1)], 'Applies instant impulse vector (J / mass).'),
  defBlock('physics_set_velocity', 'physics', 'STACK', [lbl('Set Velocity X'), num('VX', 0, 1), lbl('Y'), num('VY', 0, 1), lbl('Z'), num('VZ', 0, 1)], 'Sets exact linear velocity vector.'),
  defBlock('physics_get_velocity', 'physics', 'REPORTER_NUMBER', [lbl('Get Physics Velocity'), drop('AXIS', 'Y', AXIS_OPTS)], 'Reads physics velocity component.'),
  defBlock('physics_set_mass', 'physics', 'STACK', [lbl('Set Mass to'), num('MASS', 1.0, 0.5, 0.05)], 'Sets object mass in kilograms.'),
  defBlock('physics_set_gravity', 'physics', 'STACK', [lbl('Set Gravity to'), num('GRAVITY', 24, 1)], 'Sets object gravity magnitude.'),
  defBlock('physics_apply_torque', 'physics', 'STACK', [lbl('Apply Torque X'), num('TX', 0, 1), lbl('Y'), num('TY', 5, 1), lbl('Z'), num('TZ', 0, 1)], 'Applies rotational torque to angular velocity.'),
  defBlock('physics_set_angular_vel', 'physics', 'STACK', [lbl('Set Angular Velocity X'), num('AX', 0, 0.5), lbl('Y'), num('AY', 2, 0.5), lbl('Z'), num('AZ', 0, 0.5)], 'Sets exact angular velocity (rad/s).'),
  defBlock('physics_set_friction', 'physics', 'STACK', [lbl('Set Friction to'), num('FRICTION', 0.6, 0.1, 0, 1)], 'Sets surface friction coefficient (0–1).'),
  defBlock('physics_set_restitution', 'physics', 'STACK', [lbl('Set Restitution (Bounce) to'), num('BOUNCE', 0.3, 0.1, 0, 1)], 'Sets surface bounciness coefficient (0–1).'),
  defBlock('physics_enable', 'physics', 'STACK', [lbl('Enable Physics Simulation')], 'Enables physics simulation for this object.'),
  defBlock('physics_disable', 'physics', 'STACK', [lbl('Disable Physics (Freeze)')], 'Freezes physics simulation for this object.'),
  defBlock('physics_create_rigidbody', 'physics', 'STACK', [lbl('Create Rigid Body mass'), num('MASS', 2, 0.5, 0.1)], 'Creates and enables a physical rigid body on this object.'),
  defBlock('physics_destroy_rigidbody', 'physics', 'STACK', [lbl('Destroy Rigid Body')], 'Removes rigid body simulation from this object.'),
  defBlock('physics_set_collision_layer', 'physics', 'STACK', [lbl('Set Collision Layer'), num('LAYER', 1, 1, 0, 31)], 'Sets collision layer bitmask for filtering.'),
  defBlock('physics_set_collision_mask', 'physics', 'STACK', [lbl('Set Collision Mask'), num('MASK', 255, 1, 0)], 'Sets collision mask defining which layers can collide.'),
  defBlock('physics_apply_explosion', 'physics', 'STACK', [lbl('Apply Explosion force'), num('FORCE', 18, 1), lbl('radius'), num('RADIUS', 8, 1)], 'Applies radial explosive impulse to all nearby objects.'),
  defBlock('physics_get_kinetic_energy', 'physics', 'REPORTER_NUMBER', [lbl('Get Kinetic Energy')], 'Calculates kinetic energy (0.5 * mass * v^2).'),

  // =========================================================================
  // 6. VARIABLES & DATA BLOCKS (16 Essential Data & List Blocks)
  // =========================================================================
  defBlock('data_create_var', 'variables', 'STACK', [lbl('Create Variable'), str('NAME', 'myVar'), lbl('= '), str('VALUE', '0')], 'Creates a typed variable (number, string, bool, vector, or entity ref).'),
  defBlock('data_set_var', 'variables', 'STACK', [lbl('Set Data Variable'), str('NAME', 'myVar'), lbl('to'), str('VALUE', '10')], 'Sets any custom variable to a number, string, bool, vector, or object ref.'),
  defBlock('data_change_var', 'variables', 'STACK', [lbl('Change Data Variable'), str('NAME', 'myVar'), lbl('by'), num('DELTA', 1, 1)], 'Increments a numeric custom variable.'),
  defBlock('data_get_var', 'variables', 'REPORTER_STRING', [lbl('Get Data Variable'), str('NAME', 'myVar')], 'Reads any custom variable value.'),
  defBlock('data_delete_var', 'variables', 'STACK', [lbl('Delete Variable'), str('NAME', 'myVar')], 'Deletes a custom variable.'),
  defBlock('data_create_list', 'variables', 'STACK', [lbl('Create List'), str('LIST', 'inventory')], 'Creates an empty dynamic list.'),
  defBlock('data_list_add', 'variables', 'STACK', [lbl('Add'), str('ITEM', 'key'), lbl('to List'), str('LIST', 'inventory')], 'Appends an item to a list.'),
  defBlock('data_list_remove', 'variables', 'STACK', [lbl('Remove index'), num('INDEX', 0, 1, 0), lbl('from List'), str('LIST', 'inventory')], 'Removes item at index from a list.'),
  defBlock('data_list_get', 'variables', 'REPORTER_STRING', [lbl('Item'), num('INDEX', 0, 1, 0), lbl('of List'), str('LIST', 'inventory')], 'Gets item at index from a list.'),
  defBlock('data_list_set', 'variables', 'STACK', [lbl('Set item'), num('INDEX', 0, 1, 0), lbl('of List'), str('LIST', 'inventory'), lbl('to'), str('ITEM', 'shield')], 'Replaces an item at index in a list.'),
  defBlock('data_list_contains', 'variables', 'BOOLEAN', [lbl('List'), str('LIST', 'inventory'), lbl('Contains'), str('ITEM', 'key'), lbl('?')], 'True if the list contains the specified item.'),
  defBlock('data_list_length', 'variables', 'REPORTER_NUMBER', [lbl('Length of List'), str('LIST', 'inventory')], 'Returns the number of items in a list.'),
  defBlock('data_list_clear', 'variables', 'STACK', [lbl('Clear List'), str('LIST', 'inventory')], 'Removes all items from a list.'),
  defBlock('data_random_number', 'variables', 'REPORTER_NUMBER', [lbl('Random Data Number'), num('MIN', 1, 1), lbl('to'), num('MAX', 100, 1)], 'Generates a random number between min and max.'),
  defBlock('data_save_var', 'variables', 'STACK', [lbl('Save Variable'), str('NAME', 'score'), lbl('to Storage')], 'Persists variable value to local browser storage.'),
  defBlock('data_load_var', 'variables', 'STACK', [lbl('Load Variable'), str('NAME', 'score'), lbl('from Storage')], 'Loads a previously saved variable from storage.'),

  // =========================================================================
  // 7. OPERATORS BLOCKS (23 Math, Logic, Text & Vector Operators)
  // =========================================================================
  defBlock('op_modulo', 'operators', 'REPORTER_NUMBER', [num('A', 10, 1), lbl('mod'), num('B', 3, 1)], 'Remainder of A divided by B.'),
  defBlock('op_power', 'operators', 'REPORTER_NUMBER', [num('BASE', 2, 1), lbl('^'), num('EXP', 3, 1)], 'Raises BASE to the power of EXP.'),
  defBlock('op_sqrt', 'operators', 'REPORTER_NUMBER', [lbl('sqrt('), num('A', 16, 1), lbl(')')], 'Square root of A.'),
  defBlock('op_abs', 'operators', 'REPORTER_NUMBER', [lbl('abs('), num('A', -5, 1), lbl(')')], 'Absolute value of A.'),
  defBlock('op_round', 'operators', 'REPORTER_NUMBER', [lbl('round('), num('A', 3.6, 0.1), lbl(')')], 'Rounds to nearest integer.'),
  defBlock('op_floor_ceil', 'operators', 'REPORTER_NUMBER', [drop('FN', 'floor', [{ label: 'floor', value: 'floor' }, { label: 'ceil', value: 'ceil' }]), lbl('('), num('A', 3.6, 0.1), lbl(')')], 'Floor or ceiling of A.'),
  defBlock('op_logic', 'operators', 'BOOLEAN', [boolSock('A', 1), drop('OP', 'AND', [{ label: 'AND', value: 'AND' }, { label: 'OR', value: 'OR' }]), boolSock('B', 1)], 'Logical AND / OR of two booleans.'),
  defBlock('op_not', 'operators', 'BOOLEAN', [lbl('NOT'), boolSock('A', 0)], 'Logical negation of boolean.'),
  defBlock('op_join', 'operators', 'REPORTER_STRING', [lbl('Join'), str('A', 'Score: '), lbl('+'), str('B', '100')], 'Concatenates two strings.'),
  defBlock('op_text_len', 'operators', 'REPORTER_NUMBER', [lbl('Length of'), str('TEXT', 'VOXL')], 'Returns character length of text.'),
  defBlock('op_text_contains', 'operators', 'BOOLEAN', [str('TEXT', 'VOXL Engine'), lbl('Contains'), str('SUB', 'VOXL'), lbl('?')], 'True if text contains substring.'),
  defBlock('op_to_number', 'operators', 'REPORTER_NUMBER', [lbl('To Number'), str('TEXT', '42')], 'Converts text or value to a number.'),
  defBlock('op_to_string', 'operators', 'REPORTER_STRING', [lbl('To String'), num('VAL', 42, 1)], 'Converts a value to text.'),
  defBlock('op_min_max', 'operators', 'REPORTER_NUMBER', [drop('FN', 'min', [{ label: 'min', value: 'min' }, { label: 'max', value: 'max' }]), num('A', 5, 1), lbl(','), num('B', 10, 1)], 'Minimum or maximum of two numbers.'),
  defBlock('op_clamp', 'operators', 'REPORTER_NUMBER', [lbl('Clamp'), num('VAL', 15, 1), lbl('min'), num('MIN', 0, 1), lbl('max'), num('MAX', 10, 1)], 'Clamps a value between min and max.'),
  defBlock('op_lerp', 'operators', 'REPORTER_NUMBER', [lbl('Lerp'), num('A', 0, 1), lbl('to'), num('B', 10, 1), lbl('t='), num('T', 0.5, 0.1, 0, 1)], 'Linearly interpolates between A and B.'),
  defBlock('op_trig', 'operators', 'REPORTER_NUMBER', [drop('FN', 'sin', [{ label: 'sin', value: 'sin' }, { label: 'cos', value: 'cos' }, { label: 'tan', value: 'tan' }]), lbl('('), num('DEG', 45, 5), lbl('deg)')], 'Trigonometric sin, cos, or tan (degrees).'),
  defBlock('op_vec_distance', 'operators', 'REPORTER_NUMBER', [lbl('Vec Distance'), str('V1', '0,0,0'), lbl('to'), str('V2', '3,4,0')], 'Euclidean distance between two "x,y,z" vectors.'),
  defBlock('op_vec_dot', 'operators', 'REPORTER_NUMBER', [lbl('Dot Product'), str('V1', '1,0,0'), lbl('·'), str('V2', '1,1,0')], 'Dot product of two "x,y,z" vectors.'),
  defBlock('op_vec_cross', 'operators', 'REPORTER_STRING', [lbl('Cross Product'), str('V1', '1,0,0'), lbl('×'), str('V2', '0,1,0')], 'Cross product "x,y,z" of two 3D vectors.'),

  // =========================================================================
  // 8. APPEARANCE & MATERIALS BLOCKS (19 Essential Material/Render Blocks)
  // =========================================================================
  defBlock('looks_set_material', 'looks', 'STACK', [lbl('Set Material'), drop('MAT', 'matte', MATERIAL_PRESET_OPTS)], 'Assigns material preset to object.'),
  defBlock('looks_set_color', 'looks', 'STACK', [lbl('Set Material Colour'), str('COLOR', '#38bdf8')], 'Sets object tint/albedo color hex.'),
  defBlock('looks_change_color', 'looks', 'STACK', [lbl('Change Colour Hue by'), num('HUE', 30, 10)], 'Shifts material hue by degrees.'),
  defBlock('looks_set_opacity', 'looks', 'STACK', [lbl('Set Opacity to'), num('OPACITY', 0.8, 0.1, 0, 1)], 'Sets material opacity (0–1).'),
  defBlock('looks_set_transparency', 'looks', 'STACK', [lbl('Set Transparency to'), num('TRANS', 0.2, 0.1, 0, 1)], 'Sets material transparency (0=opaque, 1=invisible).'),
  defBlock('looks_set_texture', 'looks', 'STACK', [lbl('Set Texture'), str('TEX', 'voxel_grid')], 'Assigns surface texture preset.'),
  defBlock('looks_set_emission', 'looks', 'STACK', [lbl('Set Emission'), str('COLOR', '#f59e0b'), lbl('strength'), num('STRENGTH', 1.0, 0.1, 0)], 'Sets self-illumination emission color and intensity.'),
  defBlock('looks_set_roughness', 'looks', 'STACK', [lbl('Set Roughness to'), num('VAL', 0.5, 0.1, 0, 1)], 'Sets PBR surface roughness (0–1).'),
  defBlock('looks_set_metallic', 'looks', 'STACK', [lbl('Set Metallic to'), num('VAL', 0.2, 0.1, 0, 1)], 'Sets PBR metallic value (0–1).'),
  defBlock('looks_set_glow', 'looks', 'STACK', [lbl('Set Glow'), drop('ON', 'true', BOOL_OPTS), lbl('intensity'), num('INTENSITY', 1.0, 0.1, 0)], 'Enables or disables object glow effect.'),
  defBlock('looks_set_outline', 'looks', 'STACK', [lbl('Set Outline'), drop('ON', 'true', BOOL_OPTS), lbl('colour'), str('COLOR', '#000000')], 'Toggles comic ink outline around object.'),
  defBlock('looks_set_render_layer', 'looks', 'STACK', [lbl('Set Render Layer'), num('LAYER', 0, 1, 0, 16)], 'Assigns rendering sort layer.'),
  defBlock('looks_set_cast_shadow', 'looks', 'STACK', [lbl('Set Shadow Casting'), drop('ON', 'true', BOOL_OPTS)], 'Controls whether object casts shadows.'),
  defBlock('looks_set_receive_shadow', 'looks', 'STACK', [lbl('Set Shadow Receiving'), drop('ON', 'true', BOOL_OPTS)], 'Controls whether object receives shadows.'),
  defBlock('looks_fade_in', 'looks', 'STACK', [lbl('Fade In over'), num('SEC', 0.8, 0.1, 0.05), lbl('s')], 'Smoothly fades object opacity from 0 to 1.'),
  defBlock('looks_fade_out', 'looks', 'STACK', [lbl('Fade Out over'), num('SEC', 0.8, 0.1, 0.05), lbl('s')], 'Smoothly fades object opacity from current to 0.'),
  defBlock('looks_show_object', 'looks', 'STACK', [lbl('Show Object')], 'Makes object visible.'),
  defBlock('looks_hide_object', 'looks', 'STACK', [lbl('Hide Object')], 'Hides object from view.'),
]);
