/**
 * EngineBlocksCatalog.ts — Categories 9–16 of VOXL's Complete Scratch Block System
 *
 * 9. Animation (20 blocks)
 * 10. Camera (16 blocks)
 * 11. UI (23 blocks)
 * 12. Audio (20 blocks)
 * 13. World & Voxel (24 blocks)
 * 14. Vehicle (22 blocks)
 * 15. Multiplayer (21 blocks)
 * 16. Game & Scene (20 blocks)
 */

import type { BlockDefinition } from '../BlockRegistry';
import {
  AXIS_OPTS,
  BOOL_OPTS,
  CAMERA_MODE_OPTS,
  defBlock,
  drop,
  entDrop,
  lbl,
  MUSIC_PRESET_OPTS,
  num,
  SOUND_PRESET_OPTS,
  str,
  STRUCTURE_PRESET_OPTS,
  WEATHER_OPTS,
} from './catalogHelpers';

export const ENGINE_BLOCKS_CATALOG: Record<string, BlockDefinition> = Object.fromEntries([
  // =========================================================================
  // 9. ANIMATION BLOCKS (20 Pivot/Keyframe Animator Blocks)
  // =========================================================================
  defBlock('anim_play', 'animation', 'STACK', [lbl('Play Animation'), str('CLIP', 'default')], 'Starts playing the chosen animation clip.'),
  defBlock('anim_stop', 'animation', 'STACK', [lbl('Stop Animation')], 'Stops animation playback and resets to rest pose.'),
  defBlock('anim_pause', 'animation', 'STACK', [lbl('Pause Animation')], 'Pauses animation at the current frame.'),
  defBlock('anim_resume', 'animation', 'STACK', [lbl('Resume Animation')], 'Resumes a paused animation.'),
  defBlock('anim_set_speed', 'animation', 'STACK', [lbl('Set Animation Speed to'), num('SPEED', 1.5, 0.1, 0.05)], 'Sets playback speed multiplier.'),
  defBlock('anim_set_frame', 'animation', 'STACK', [lbl('Set Animation Frame to'), num('FRAME', 0, 1, 0)], 'Jumps immediately to the specified animation frame.'),
  defBlock('anim_next_frame', 'animation', 'STACK', [lbl('Go To Next Frame')], 'Steps forward by one animation frame.'),
  defBlock('anim_prev_frame', 'animation', 'STACK', [lbl('Go To Previous Frame')], 'Steps backward by one animation frame.'),
  defBlock('anim_loop', 'animation', 'STACK', [lbl('Loop Animation'), str('CLIP', 'default')], 'Plays animation clip continuously in a loop.'),
  defBlock('anim_play_once', 'animation', 'STACK', [lbl('Play Animation Once'), str('CLIP', 'default')], 'Plays animation clip once and stops on the final frame.'),
  defBlock('anim_blend', 'animation', 'STACK', [lbl('Blend From'), str('FROM', 'idle'), lbl('to'), str('TO', 'run'), lbl('in'), num('SEC', 0.3, 0.05, 0)], 'Smoothly blends between two animation clips.'),
  defBlock('anim_set_pivot_rot', 'animation', 'STACK', [lbl('Set Pivot'), str('PART', 'root'), lbl('Rot X'), num('RX', 0, 5), lbl('Y'), num('RY', 0, 5), lbl('Z'), num('RZ', 0, 5)], 'Sets exact Euler rotation on a body part pivot.'),
  defBlock('anim_rotate_pivot_by', 'animation', 'STACK', [lbl('Rotate Pivot'), str('PART', 'root'), drop('AXIS', 'Y', AXIS_OPTS), lbl('by'), num('DEG', 15, 5)], 'Rotates a body part pivot incrementally.'),
  defBlock('anim_set_pivot_pos', 'animation', 'STACK', [lbl('Set Pivot'), str('PART', 'root'), lbl('Pos X'), num('X', 0, 0.2), lbl('Y'), num('Y', 0, 0.2), lbl('Z'), num('Z', 0, 0.2)], 'Sets local offset position of a body part pivot.'),
  defBlock('anim_move_pivot_by', 'animation', 'STACK', [lbl('Move Pivot'), str('PART', 'root'), drop('AXIS', 'Y', AXIS_OPTS), lbl('by'), num('DELTA', 0.2, 0.1)], 'Moves a body part pivot incrementally.'),
  defBlock('anim_set_state', 'animation', 'STACK', [lbl('Set Animation State to'), str('STATE', 'idle')], 'Transitions entity animation state machine.'),
  defBlock('anim_when_finishes', 'animation', 'HAT', [lbl('When Animation'), str('CLIP', 'default'), lbl('Finishes')], 'Fires when a one-shot animation clip completes.'),
  defBlock('anim_when_frame_reached', 'animation', 'HAT', [lbl('When Animation Frame'), num('FRAME', 2, 1, 0), lbl('Reached')], 'Fires when playback enters the target frame.'),
  defBlock('anim_get_current', 'animation', 'REPORTER_STRING', [lbl('Get Current Animation')], 'Returns the name of the currently active animation.'),
  defBlock('anim_get_duration', 'animation', 'REPORTER_NUMBER', [lbl('Get Animation Duration (s)')], 'Returns total duration of the active animation in seconds.'),

  // =========================================================================
  // 10. CAMERA BLOCKS (16 Camera Controls)
  // =========================================================================
  defBlock('cam_set_active', 'camera', 'STACK', [lbl('Set Active Camera'), str('CAM', 'main')], 'Switches active camera by ID.'),
  defBlock('cam_follow_object', 'camera', 'STACK', [lbl('Camera Follow'), entDrop('TARGET', 'any')], 'Attaches follow camera to target entity.'),
  defBlock('cam_stop_following', 'camera', 'STACK', [lbl('Stop Camera Following')], 'Detaches camera from its follow target.'),
  defBlock('cam_look_at_object', 'camera', 'STACK', [lbl('Camera Look At'), entDrop('TARGET', 'any')], 'Aims active camera at target entity.'),
  defBlock('cam_set_position', 'camera', 'STACK', [lbl('Set Camera Pos X'), num('X', 32, 1), lbl('Y'), num('Y', 24, 1), lbl('Z'), num('Z', 56, 1)], 'Moves active camera to exact world coordinates.'),
  defBlock('cam_set_rotation', 'camera', 'STACK', [lbl('Set Camera Yaw'), num('YAW', 0, 5), lbl('Pitch'), num('PITCH', 25, 5)], 'Sets camera yaw and pitch angles in degrees.'),
  defBlock('cam_set_fov', 'camera', 'STACK', [lbl('Set Camera FOV to'), num('FOV', 60, 5, 20, 120)], 'Sets vertical camera field of view in degrees.'),
  defBlock('cam_zoom', 'camera', 'STACK', [lbl('Zoom Camera by'), num('DELTA', -4, 1)], 'Zooms camera distance in (negative) or out (positive).'),
  defBlock('cam_shake', 'camera', 'STACK', [lbl('Shake Camera intensity'), num('INTENSITY', 0.8, 0.1, 0), lbl('for'), num('SEC', 0.4, 0.1, 0.05), lbl('s')], 'Triggers decaying screen shake effect.'),
  defBlock('cam_smooth_move', 'camera', 'STACK', [lbl('Smooth Move Camera X'), num('X', 32, 1), lbl('Y'), num('Y', 20, 1), lbl('Z'), num('Z', 48, 1), lbl('in'), num('SEC', 1.2, 0.1, 0.05), lbl('s')], 'Smoothly eases camera to new world position.'),
  defBlock('cam_set_distance', 'camera', 'STACK', [lbl('Set Camera Distance'), num('DIST', 14, 1, 2, 120)], 'Sets follow/orbit camera distance.'),
  defBlock('cam_set_offset', 'camera', 'STACK', [lbl('Set Camera Offset X'), num('OX', 0, 0.5), lbl('Y'), num('OY', 4, 0.5), lbl('Z'), num('OZ', 0, 0.5)], 'Sets follow camera offset from target.'),
  defBlock('cam_enable_collision', 'camera', 'STACK', [lbl('Camera Collision'), drop('ON', 'true', BOOL_OPTS)], 'Prevents camera from clipping through solid voxel terrain.'),
  defBlock('cam_set_mode', 'camera', 'STACK', [lbl('Set Camera Mode'), drop('MODE', 'third_person', CAMERA_MODE_OPTS)], 'Switches camera mode (3rd person, 1st person, top-down, orbit, fixed).'),
  defBlock('cam_screen_to_world', 'camera', 'REPORTER_STRING', [lbl('Screen To World X'), num('SX', 720, 10), lbl('Y'), num('SY', 450, 10)], 'Projects 2D screen coordinates into a 3D "x,y,z" world point.'),
  defBlock('cam_world_to_screen', 'camera', 'REPORTER_STRING', [lbl('World To Screen X'), num('WX', 32, 1), lbl('Y'), num('WY', 12, 1), lbl('Z'), num('WZ', 32, 1)], 'Projects a 3D world position to 2D "x,y" screen coordinates.'),

  // =========================================================================
  // 11. UI BLOCKS (23 Dynamic UI & HUD Blocks)
  // =========================================================================
  defBlock('ui_show_element', 'ui', 'STACK', [lbl('Show UI Element'), str('ID', 'hud_title')], 'Shows or creates a UI overlay element.'),
  defBlock('ui_hide_element', 'ui', 'STACK', [lbl('Hide UI Element'), str('ID', 'hud_title')], 'Hides a UI overlay element.'),
  defBlock('ui_set_text', 'ui', 'STACK', [lbl('Set UI'), str('ID', 'hud_title'), lbl('Text'), str('TEXT', 'Lap 1 / 3')], 'Sets visible text content of a UI element.'),
  defBlock('ui_set_image', 'ui', 'STACK', [lbl('Set UI'), str('ID', 'hud_icon'), lbl('Image'), str('SRC', 'star')], 'Sets image or icon badge of a UI element.'),
  defBlock('ui_set_color', 'ui', 'STACK', [lbl('Set UI'), str('ID', 'hud_title'), lbl('Colour'), str('COLOR', '#f59e0b')], 'Sets foreground/accent color of a UI element.'),
  defBlock('ui_set_opacity', 'ui', 'STACK', [lbl('Set UI'), str('ID', 'hud_title'), lbl('Opacity'), num('OPACITY', 1.0, 0.1, 0, 1)], 'Sets opacity of a UI element.'),
  defBlock('ui_set_position', 'ui', 'STACK', [lbl('Set UI'), str('ID', 'hud_title'), lbl('Pos X'), num('X', 24, 10), lbl('Y'), num('Y', 24, 10)], 'Sets 2D screen position (px) of a UI element.'),
  defBlock('ui_set_size', 'ui', 'STACK', [lbl('Set UI'), str('ID', 'hud_title'), lbl('W'), num('W', 180, 10), lbl('H'), num('H', 40, 10)], 'Sets width and height (px) of a UI element.'),
  defBlock('ui_set_progress', 'ui', 'STACK', [lbl('Set Progress Bar'), str('ID', 'hp_bar'), lbl('to'), num('VALUE', 75, 5, 0, 100), lbl('%')], 'Updates or creates a HUD progress bar (0–100%).'),
  defBlock('ui_enable_button', 'ui', 'STACK', [lbl('Enable UI Button'), str('ID', 'btn_boost')], 'Enables an interactive UI button.'),
  defBlock('ui_disable_button', 'ui', 'STACK', [lbl('Disable UI Button'), str('ID', 'btn_boost')], 'Disables an interactive UI button.'),
  defBlock('ui_set_slider', 'ui', 'STACK', [lbl('Set Slider'), str('ID', 'vol_slider'), lbl('to'), num('VALUE', 50, 5, 0, 100)], 'Sets numeric value of a UI slider.'),
  defBlock('ui_set_input', 'ui', 'STACK', [lbl('Set Input Field'), str('ID', 'player_name'), lbl('to'), str('VALUE', 'Player 1')], 'Sets value of a UI text input field.'),
  defBlock('ui_when_button_clicked', 'ui', 'HAT', [lbl('When UI Button'), str('ID', 'btn_boost'), lbl('Clicked')], 'Fires when the named UI button is clicked.'),
  defBlock('ui_when_slider_changed', 'ui', 'HAT', [lbl('When Slider'), str('ID', 'vol_slider'), lbl('Changed')], 'Fires when the named UI slider changes value.'),
  defBlock('ui_when_hovered', 'ui', 'HAT', [lbl('When UI Element'), str('ID', 'btn_boost'), lbl('Hovered')], 'Fires when pointer hovers the named UI element.'),
  defBlock('ui_when_selected', 'ui', 'HAT', [lbl('When UI Element'), str('ID', 'player_name'), lbl('Selected')], 'Fires when the named UI element receives focus/selection.'),
  defBlock('ui_open_menu', 'ui', 'STACK', [lbl('Open Menu'), str('MENU', 'pause_menu')], 'Opens a named in-game UI menu.'),
  defBlock('ui_close_menu', 'ui', 'STACK', [lbl('Close Menu'), str('MENU', 'pause_menu')], 'Closes the named in-game UI menu.'),
  defBlock('ui_show_notification', 'ui', 'STACK', [lbl('Show Notification'), str('TEXT', 'Checkpoint Reached!')], 'Displays a toast notification banner in Play Mode.'),
  defBlock('ui_display_dialogue', 'ui', 'STACK', [lbl('Display Dialogue'), str('SPEAKER', 'Guide'), lbl(':'), str('TEXT', 'Drive to the beacon!')], 'Displays an RPG/NPC dialogue box with speaker name.'),
  defBlock('ui_update_hud', 'ui', 'STACK', [lbl('Update HUD'), str('KEY', 'objective'), lbl('='), str('VALUE', 'Find 3 Crystals')], 'Updates a live HUD status readout.'),
  defBlock('ui_set_cursor_visible', 'ui', 'STACK', [lbl('Set Cursor Visible'), drop('VISIBLE', 'true', BOOL_OPTS)], 'Shows or hides the mouse cursor during play.'),

  // =========================================================================
  // 12. AUDIO BLOCKS (20 Procedural Web Audio & Spatial Audio Blocks)
  // =========================================================================
  defBlock('audio_play_sound', 'audio', 'STACK', [lbl('Play Sound'), drop('SOUND', 'jump', SOUND_PRESET_OPTS)], 'Plays a built-in Web Audio sound effect.'),
  defBlock('audio_stop_sound', 'audio', 'STACK', [lbl('Stop Sound'), drop('SOUND', 'jump', SOUND_PRESET_OPTS)], 'Stops an active sound channel.'),
  defBlock('audio_pause_sound', 'audio', 'STACK', [lbl('Pause Sound'), drop('SOUND', 'jump', SOUND_PRESET_OPTS)], 'Pauses a playing sound channel.'),
  defBlock('audio_resume_sound', 'audio', 'STACK', [lbl('Resume Sound'), drop('SOUND', 'jump', SOUND_PRESET_OPTS)], 'Resumes a paused sound channel.'),
  defBlock('audio_play_music', 'audio', 'STACK', [lbl('Play Music'), drop('TRACK', 'adventure', MUSIC_PRESET_OPTS)], 'Starts procedural background music track.'),
  defBlock('audio_stop_music', 'audio', 'STACK', [lbl('Stop Music')], 'Stops background music playback.'),
  defBlock('audio_set_volume', 'audio', 'STACK', [lbl('Set Volume to'), num('VOL', 0.8, 0.1, 0, 1)], 'Sets master audio volume (0–1).'),
  defBlock('audio_change_volume', 'audio', 'STACK', [lbl('Change Volume by'), num('DELTA', 0.1, 0.1)], 'Adjusts master audio volume incrementally.'),
  defBlock('audio_fade_in', 'audio', 'STACK', [lbl('Fade Audio In over'), num('SEC', 1.0, 0.1, 0.05), lbl('s')], 'Smoothly fades audio volume up.'),
  defBlock('audio_fade_out', 'audio', 'STACK', [lbl('Fade Audio Out over'), num('SEC', 1.0, 0.1, 0.05), lbl('s')], 'Smoothly fades audio volume down to silence.'),
  defBlock('audio_set_pitch', 'audio', 'STACK', [lbl('Set Pitch to'), num('PITCH', 1.0, 0.1, 0.2, 3.0)], 'Sets playback pitch multiplier.'),
  defBlock('audio_set_looping', 'audio', 'STACK', [lbl('Set Audio Looping'), drop('LOOP', 'true', BOOL_OPTS)], 'Enables or disables looping for audio playback.'),
  defBlock('audio_set_spatial', 'audio', 'STACK', [lbl('Set Spatial Audio'), drop('ON', 'true', BOOL_OPTS)], 'Enables 3D distance attenuation for audio.'),
  defBlock('audio_set_position', 'audio', 'STACK', [lbl('Set Audio Pos X'), num('X', 32, 1), lbl('Y'), num('Y', 12, 1), lbl('Z'), num('Z', 32, 1)], 'Sets 3D world position of the spatial audio source.'),
  defBlock('audio_set_max_distance', 'audio', 'STACK', [lbl('Set Max Hearing Distance'), num('DIST', 40, 2, 1)], 'Sets maximum distance at which spatial audio is audible.'),
  defBlock('audio_play_at_object', 'audio', 'STACK', [lbl('Play Sound'), drop('SOUND', 'explosion', SOUND_PRESET_OPTS), lbl('at'), entDrop('TARGET', 'any')], 'Plays a spatial sound at the target object position.'),
  defBlock('audio_play_at_pos', 'audio', 'STACK', [lbl('Play Sound'), drop('SOUND', 'coin', SOUND_PRESET_OPTS), lbl('at X'), num('X', 32, 1), lbl('Y'), num('Y', 12, 1), lbl('Z'), num('Z', 32, 1)], 'Plays a spatial sound at world coordinates.'),
  defBlock('audio_when_finishes', 'audio', 'HAT', [lbl('When Audio'), drop('SOUND', 'jump', SOUND_PRESET_OPTS), lbl('Finishes')], 'Fires when the chosen sound effect finishes playing.'),
  defBlock('audio_mute', 'audio', 'STACK', [lbl('Mute Audio')], 'Mutes all audio output.'),
  defBlock('audio_unmute', 'audio', 'STACK', [lbl('Unmute Audio')], 'Unmutes audio output.'),

  // =========================================================================
  // 13. WORLD & VOXEL BLOCKS (24 VOXL-Specific Terrain/Voxel Blocks)
  // =========================================================================
  defBlock('world_generate_world', 'voxel', 'STACK', [lbl('Generate World preset'), drop('PRESET', 'island', [{ label: 'Sky Island', value: 'island' }, { label: 'Flat Grass', value: 'flat' }, { label: 'Baseplate', value: 'baseplate' }])], 'Regenerates the voxel world using a preset.'),
  defBlock('world_generate_terrain', 'voxel', 'STACK', [lbl('Generate Terrain amp'), num('AMP', 6, 1, 1, 20)], 'Generates procedural voxel terrain heightfield.'),
  defBlock('world_set_seed', 'voxel', 'STACK', [lbl('Set World Seed'), num('SEED', 1337, 1)], 'Sets deterministic RNG seed for world/terrain generation.'),
  defBlock('world_load_chunk', 'voxel', 'STACK', [lbl('Load Chunk CX'), num('CX', 0, 1), lbl('CY'), num('CY', 0, 1), lbl('CZ'), num('CZ', 0, 1)], 'Marks chunk coordinates as active/loaded.'),
  defBlock('world_unload_chunk', 'voxel', 'STACK', [lbl('Unload Chunk CX'), num('CX', 0, 1), lbl('CY'), num('CY', 0, 1), lbl('CZ'), num('CZ', 0, 1)], 'Unloads chunk coordinates from active set.'),
  defBlock('world_get_voxel', 'voxel', 'REPORTER_NUMBER', [lbl('Get Voxel at X'), num('X', 32, 1), lbl('Y'), num('Y', 8, 1), lbl('Z'), num('Z', 32, 1)], 'Reads voxel block ID at integer world coordinates.'),
  defBlock('world_set_voxel', 'voxel', 'STACK', [lbl('Set Voxel X'), num('X', 32, 1), lbl('Y'), num('Y', 10, 1), lbl('Z'), num('Z', 32, 1), lbl('to ID'), num('MAT', 3, 1, 0, 16)], 'Places a voxel material ID at world coordinates.'),
  defBlock('world_remove_voxel', 'voxel', 'STACK', [lbl('Remove Voxel at X'), num('X', 32, 1), lbl('Y'), num('Y', 10, 1), lbl('Z'), num('Z', 32, 1)], 'Removes (sets to air) the voxel at coordinates.'),
  defBlock('world_damage_voxel', 'voxel', 'STACK', [lbl('Damage Voxel X'), num('X', 32, 1), lbl('Y'), num('Y', 10, 1), lbl('Z'), num('Z', 32, 1), lbl('dmg'), num('DMG', 50, 10)], 'Applies structural damage to a voxel (destroys when HP <= 0).'),
  defBlock('world_replace_voxel', 'voxel', 'STACK', [lbl('Replace Voxel ID'), num('FROM', 1, 1), lbl('with'), num('TO', 8, 1), lbl('radius'), num('RADIUS', 4, 1)], 'Replaces matching voxels around this entity.'),
  defBlock('world_get_voxel_mat', 'voxel', 'REPORTER_NUMBER', [lbl('Get Voxel Material at X'), num('X', 32, 1), lbl('Y'), num('Y', 8, 1), lbl('Z'), num('Z', 32, 1)], 'Returns material ID of voxel at position.'),
  defBlock('world_set_terrain_height', 'voxel', 'STACK', [lbl('Set Terrain Height at X'), num('X', 32, 1), lbl('Z'), num('Z', 32, 1), lbl('to Y'), num('Y', 10, 1, 1, 32)], 'Raises or lowers voxel column to exact height.'),
  defBlock('world_create_structure', 'voxel', 'STACK', [lbl('Create Structure'), drop('TYPE', 'tower', STRUCTURE_PRESET_OPTS), lbl('at X'), num('X', 32, 1), lbl('Y'), num('Y', 10, 1), lbl('Z'), num('Z', 32, 1)], 'Builds a multi-voxel structure at coordinates.'),
  defBlock('world_spawn_model', 'voxel', 'STACK', [lbl('Spawn Voxel Model'), str('MODEL', 'starter_crate'), lbl('at X'), num('X', 32, 1), lbl('Y'), num('Y', 12, 1), lbl('Z'), num('Z', 32, 1)], 'Spawns a new entity instance from a voxel model.'),
  defBlock('world_destroy_model', 'voxel', 'STACK', [lbl('Destroy Voxel Model'), entDrop('TARGET', 'any')], 'Destroys target entity instance from the world.'),
  defBlock('world_explode_at', 'voxel', 'STACK', [lbl('Explode at X'), num('X', 32, 1), lbl('Y'), num('Y', 10, 1), lbl('Z'), num('Z', 32, 1), lbl('radius'), num('RADIUS', 4, 0.5)], 'Carves voxel crater and blasts debris at exact coordinates.'),
  defBlock('world_set_water_level', 'voxel', 'STACK', [lbl('Set Water Level to Y'), num('Y', 4, 1, 0, 24)], 'Sets global water elevation level.'),
  defBlock('world_get_terrain_height', 'voxel', 'REPORTER_NUMBER', [lbl('Get Terrain Height at X'), num('X', 32, 1), lbl('Z'), num('Z', 32, 1)], 'Returns highest solid voxel Y at (X, Z).'),
  defBlock('world_detect_surface', 'voxel', 'BOOLEAN', [lbl('Detect Solid Surface at X'), num('X', 32, 1), lbl('Z'), num('Z', 32, 1)], 'True if a solid terrain surface exists at (X, Z).'),
  defBlock('world_modify_terrain', 'voxel', 'STACK', [lbl('Modify Terrain delta'), num('DELTA', 2, 1), lbl('radius'), num('RADIUS', 3, 1)], 'Raises or carves terrain around the entity.'),
  defBlock('world_get_chunk_coords', 'voxel', 'REPORTER_STRING', [lbl('Get Chunk Coords at X'), num('X', 32, 1), lbl('Y'), num('Y', 10, 1), lbl('Z'), num('Z', 32, 1)], 'Returns chunk coordinate string "cx,cy,cz".'),
  defBlock('world_set_gravity', 'voxel', 'STACK', [lbl('Set World Gravity'), num('GRAVITY', 24, 1)], 'Sets global gravity for all entities.'),
  defBlock('world_set_time', 'voxel', 'STACK', [lbl('Set World Time (0–24h)'), num('HOUR', 12, 1, 0, 24)], 'Sets world time-of-day lighting hour.'),
  defBlock('world_set_weather', 'voxel', 'STACK', [lbl('Set Weather'), drop('WEATHER', 'clear', WEATHER_OPTS)], 'Changes world weather preset.'),

  // =========================================================================
  // 14. VEHICLE BLOCKS (22 VOXL Specialty Vehicle Blocks)
  // =========================================================================
  defBlock('veh_set_engine_power', 'vehicle', 'STACK', [lbl('Set Engine Power'), num('POWER', 18, 1, 0)], 'Sets vehicle engine acceleration power.'),
  defBlock('veh_set_max_speed', 'vehicle', 'STACK', [lbl('Set Vehicle Max Speed'), num('SPEED', 22, 1, 1)], 'Sets vehicle top speed.'),
  defBlock('veh_set_steer_angle', 'vehicle', 'STACK', [lbl('Set Steering Angle'), num('DEG', 35, 5, 5, 75), lbl('deg')], 'Sets max wheel steering angle.'),
  defBlock('veh_set_steer_sens', 'vehicle', 'STACK', [lbl('Set Steering Sensitivity'), num('SENS', 2.4, 0.2, 0.2)], 'Sets steering turn speed sensitivity.'),
  defBlock('veh_set_brake_power', 'vehicle', 'STACK', [lbl('Set Brake Power'), num('BRAKE', 16, 1, 0)], 'Sets braking deceleration strength.'),
  defBlock('veh_set_susp_stiffness', 'vehicle', 'STACK', [lbl('Set Suspension Stiffness'), num('STIFF', 24, 1, 1)], 'Sets vehicle suspension spring stiffness.'),
  defBlock('veh_set_susp_damping', 'vehicle', 'STACK', [lbl('Set Suspension Damping'), num('DAMP', 4.5, 0.5, 0)], 'Sets vehicle suspension damping.'),
  defBlock('veh_apply_handbrake', 'vehicle', 'STACK', [lbl('Apply Handbrake'), drop('ON', 'true', BOOL_OPTS)], 'Engages or releases vehicle handbrake.'),
  defBlock('veh_set_wheel_friction', 'vehicle', 'STACK', [lbl('Set Wheel Friction'), num('FRIC', 0.85, 0.05, 0, 2)], 'Sets tire friction coefficient.'),
  defBlock('veh_set_wheel_traction', 'vehicle', 'STACK', [lbl('Set Wheel Traction'), num('TRAC', 0.9, 0.05, 0, 2)], 'Sets lateral tire grip/traction.'),
  defBlock('veh_get_wheel_speed', 'vehicle', 'REPORTER_NUMBER', [lbl('Get Wheel Speed')], 'Returns current wheel angular speed.'),
  defBlock('veh_get_rpm', 'vehicle', 'REPORTER_NUMBER', [lbl('Get Engine RPM')], 'Returns simulated engine RPM (800–7500).'),
  defBlock('veh_get_speed', 'vehicle', 'REPORTER_NUMBER', [lbl('Get Vehicle Speed')], 'Returns forward/ground speed of vehicle.'),
  defBlock('veh_get_direction', 'vehicle', 'REPORTER_NUMBER', [lbl('Get Vehicle Direction (deg)')], 'Returns vehicle heading yaw in degrees.'),
  defBlock('veh_get_grounded', 'vehicle', 'BOOLEAN', [lbl('Is Vehicle Grounded?')], 'True if vehicle wheels are touching ground.'),
  defBlock('veh_set_engine_enabled', 'vehicle', 'STACK', [lbl('Set Engine Enabled'), drop('ON', 'true', BOOL_OPTS)], 'Turns vehicle engine on or off.'),
  defBlock('veh_apply_boost', 'vehicle', 'STACK', [lbl('Apply Vehicle Boost'), num('BOOST', 14, 1)], 'Applies forward turbo boost impulse along vehicle facing.'),
  defBlock('veh_reset', 'vehicle', 'STACK', [lbl('Reset Vehicle')], 'Resets vehicle upright at spawn position with zero velocity.'),
  defBlock('veh_enter', 'vehicle', 'STACK', [lbl('Enter Vehicle'), entDrop('TARGET', 'any')], 'Seats player into target vehicle and enables driving controls.'),
  defBlock('veh_exit', 'vehicle', 'STACK', [lbl('Exit Vehicle')], 'Exits current vehicle back to on-foot control.'),
  defBlock('veh_attach_controller', 'vehicle', 'STACK', [lbl('Attach Vehicle Controller')], 'Attaches drivable vehicle controller to this entity.'),
  defBlock('veh_detach_controller', 'vehicle', 'STACK', [lbl('Detach Vehicle Controller')], 'Detaches vehicle controller from this entity.'),

  // =========================================================================
  // 15. MULTIPLAYER BLOCKS (21 P2P & Explicit Local vs Synced State Blocks)
  // =========================================================================
  defBlock('net_get_player_count', 'multiplayer', 'REPORTER_NUMBER', [lbl('Get Player Count')], 'Returns total connected players in room.'),
  defBlock('net_get_local_player', 'multiplayer', 'REPORTER_STRING', [lbl('Get Local Player ID')], 'Returns local player peer ID.'),
  defBlock('net_get_remote_players', 'multiplayer', 'REPORTER_STRING', [lbl('Get Remote Players')], 'Returns comma-separated list of remote peer IDs.'),
  defBlock('net_send_message', 'multiplayer', 'STACK', [lbl('Send Net Message'), str('CHANNEL', 'chat'), lbl('data'), str('DATA', 'Hello!')], 'Sends a P2P message over the active room channel.'),
  defBlock('net_receive_message', 'multiplayer', 'REPORTER_STRING', [lbl('Last Received Message on'), str('CHANNEL', 'chat')], 'Reads the latest received payload for a channel.'),
  defBlock('net_broadcast_event', 'multiplayer', 'STACK', [lbl('Broadcast Event'), str('EVENT', 'round_start')], 'Broadcasts a named event to local & remote peers.'),
  defBlock('net_sync_variable', 'multiplayer', 'STACK', [lbl('Sync Network Variable'), str('VAR', 'score')], 'Explicitly marks and broadcasts a variable for network sync (local vars stay local).'),
  defBlock('net_sync_position', 'multiplayer', 'STACK', [lbl('Sync Object Position')], 'Broadcasts current entity position to remote peers.'),
  defBlock('net_sync_rotation', 'multiplayer', 'STACK', [lbl('Sync Object Rotation')], 'Broadcasts current entity rotation to remote peers.'),
  defBlock('net_spawn_object', 'multiplayer', 'STACK', [lbl('Spawn Network Object'), str('NAME', 'net_crate'), lbl('at X'), num('X', 32, 1), lbl('Y'), num('Y', 12, 1), lbl('Z'), num('Z', 32, 1)], 'Spawns a synchronized networked entity across peers.'),
  defBlock('net_destroy_object', 'multiplayer', 'STACK', [lbl('Destroy Network Object'), str('ID', 'net_crate')], 'Destroys a networked entity across peers.'),
  defBlock('net_set_ownership', 'multiplayer', 'STACK', [lbl('Set Object Owner to'), str('PEER', 'local')], 'Assigns network authority owner of this object.'),
  defBlock('net_transfer_ownership', 'multiplayer', 'STACK', [lbl('Transfer Ownership to'), str('PEER', 'peer_2')], 'Transfers network authority of this object to another peer.'),
  defBlock('net_check_connection', 'multiplayer', 'BOOLEAN', [lbl('Is Connected to Room?')], 'True if currently connected to a multiplayer room.'),
  defBlock('net_get_ping', 'multiplayer', 'REPORTER_NUMBER', [lbl('Get Network Ping (ms)')], 'Returns measured peer round-trip latency in ms.'),
  defBlock('net_disconnect_player', 'multiplayer', 'STACK', [lbl('Disconnect Player'), str('PEER', 'peer_2')], 'Disconnects a remote peer from the room.'),
  defBlock('net_create_room', 'multiplayer', 'STACK', [lbl('Create Room'), str('ROOM', 'voxl-room-1')], 'Creates and hosts a P2P multiplayer room.'),
  defBlock('net_join_room', 'multiplayer', 'STACK', [lbl('Join Room'), str('ROOM', 'voxl-room-1')], 'Joins an existing P2P multiplayer room.'),
  defBlock('net_leave_room', 'multiplayer', 'STACK', [lbl('Leave Current Room')], 'Leaves the active multiplayer room.'),

  // =========================================================================
  // 16. GAME & SCENE BLOCKS (20 Essential Game Loop & State Blocks)
  // =========================================================================
  defBlock('scene_load', 'scene', 'STACK', [lbl('Load Scene'), str('SCENE', 'level_1')], 'Loads a named scene.'),
  defBlock('scene_change', 'scene', 'STACK', [lbl('Change Scene to'), str('SCENE', 'level_2')], 'Transitions to a new scene.'),
  defBlock('scene_reload', 'scene', 'STACK', [lbl('Reload Current Scene')], 'Reloads the active scene from initial state.'),
  defBlock('scene_restart_game', 'scene', 'STACK', [lbl('Restart Game')], 'Restarts the entire game (resets score, HP, positions).'),
  defBlock('scene_pause_game', 'scene', 'STACK', [lbl('Pause Game')], 'Pauses simulation and timers.'),
  defBlock('scene_resume_game', 'scene', 'STACK', [lbl('Resume Game')], 'Resumes simulation from pause.'),
  defBlock('scene_set_time_scale', 'scene', 'STACK', [lbl('Set Time Scale to'), num('SCALE', 0.5, 0.1, 0, 4)], 'Controls slow-motion / fast-forward time multiplier.'),
  defBlock('scene_get_dt', 'scene', 'REPORTER_NUMBER', [lbl('Get Delta Time (s)')], 'Returns current frame delta time in seconds.'),
  defBlock('scene_get_fps', 'scene', 'REPORTER_NUMBER', [lbl('Get Current FPS')], 'Returns instantaneous frames per second.'),
  defBlock('scene_set_spawn_point', 'scene', 'STACK', [lbl('Set Spawn Point X'), num('X', 32, 1), lbl('Y'), num('Y', 12, 1), lbl('Z'), num('Z', 32, 1)], 'Sets player respawn coordinates.'),
  defBlock('scene_respawn_player', 'scene', 'STACK', [lbl('Respawn Player')], 'Teleports player to active checkpoint/spawn point and restores HP.'),
  defBlock('scene_set_game_mode', 'scene', 'STACK', [lbl('Set Game Mode'), drop('MODE', 'adventure', [{ label: 'Adventure', value: 'adventure' }, { label: 'Racing', value: 'racing' }, { label: 'Sandbox', value: 'sandbox' }, { label: 'Survival', value: 'survival' }])], 'Switches active game mode ruleset.'),
  defBlock('scene_get_current', 'scene', 'REPORTER_STRING', [lbl('Get Current Scene Name')], 'Returns the active scene name.'),
  defBlock('scene_save_game', 'scene', 'STACK', [lbl('Save Game to Slot'), str('SLOT', 'quicksave')], 'Saves current game state to persistent storage.'),
  defBlock('scene_load_game', 'scene', 'STACK', [lbl('Load Game from Slot'), str('SLOT', 'quicksave')], 'Loads saved game state from storage.'),
  defBlock('scene_reset_game', 'scene', 'STACK', [lbl('Reset Game State')], 'Clears variables, progress, and resets all entities.'),
  defBlock('scene_set_checkpoint', 'scene', 'STACK', [lbl('Set Checkpoint X'), num('X', 32, 1), lbl('Y'), num('Y', 12, 1), lbl('Z'), num('Z', 32, 1)], 'Updates active checkpoint respawn position.'),
  defBlock('scene_game_over', 'scene', 'STACK', [lbl('Trigger Game Over'), str('REASON', 'You Crashed!')], 'Triggers Game Over screen and pauses gameplay.'),
  defBlock('scene_victory', 'scene', 'STACK', [lbl('Trigger Victory'), str('MESSAGE', 'You Win!')], 'Triggers Victory celebration screen.'),
  defBlock('scene_change_level', 'scene', 'STACK', [lbl('Change Level to #'), num('LEVEL', 2, 1, 1)], 'Advances or switches to level number.'),
]);
