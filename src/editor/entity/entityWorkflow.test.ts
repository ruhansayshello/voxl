import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addFlipbookPoseFrame,
  bakeEntityAssetToVoxelModel,
  computeCameraAlignedPoseDrag,
  computeCameraAlignedPositionDrag,
  computeDragPreviewCells,
  computePartLocalComVector,
  createBlankEntityAsset,
  createCustomVoxelPart,
  createEntityBehaviorConfig,
  createNewAnimationClip,
  createQuickPresetPart,
  createVoxelHeroEntity,
  deleteFlipbookPoseFrame,
  deserializeVoxelEntity,
  duplicateVoxelPart,
  ENTITY_VOXEL_PALETTE,
  EntityHistoryStack,
  EntityPoseBuffer,
  EntitySandboxRuntime,
  EntitySculptEngine,
  evaluateAnimationClipIntoPose,
  getOnionSkinFrameTime,
  getPartVoxel,
  mirrorFlipbookPoseFrame,
  serializeVoxelEntity,
  setFlipbookFramePartTransform,
} from './index';
import { createBehaviorInstance } from '../../engine/maker/Behaviors';
import {
  createDefaultGameProject,
  createEmptyGameProject,
  stepGameProjectRuntime,
  triggerEntityAnimation,
} from '../../engine/maker/SceneRuntime';
import { VoxelWorld } from '../../engine/world/VoxelWorld';
import {
  clearWorldToEmpty,
  countSolidVoxels,
  createDemoVoxelWorld,
} from '../../demo/worldGenerator';

test('Simplified Build Mode: Box Drag, Line Drag preview, Paint Color (recolor-only) & 32-color palette', () => {
  assert.equal(ENTITY_VOXEL_PALETTE.length, 32, 'Expected 32-color character & material palette');

  const entity = createBlankEntityAsset('Paintable Hero');
  const body = entity.parts[0];
  body.voxels.fill(0);

  const sculpt = new EntitySculptEngine();
  const history = new EntityHistoryStack();

  // 1. Box Drag fills a 3x2x3 solid prism (18 blocks)
  const boxPlaced = sculpt.applyBoxFill(
    body,
    [2, 1, 2],
    [4, 2, 4],
    18, // Skin Warm
    { x: false, y: false, z: false },
    history
  );
  assert.equal(boxPlaced, 18);
  assert.equal(getPartVoxel(body, 3, 2, 3), 18);
  assert.equal(getPartVoxel(body, 0, 0, 0), 0);

  // 2. Drag preview cells return non-empty 3D preview coordinates for both box and line
  const boxPreview = computeDragPreviewCells(
    entity,
    body,
    'box',
    [2, 1, 2],
    [4, 2, 4],
    { x: false, y: false, z: false }
  );
  assert.equal(boxPreview.length, 18);

  const linePreview = computeDragPreviewCells(
    entity,
    body,
    'line',
    [0, 0, 0],
    [4, 0, 0],
    { x: false, y: false, z: false }
  );
  assert.equal(linePreview.length, 5);

  // 3. Paint Color recolors ONLY existing solid voxels and NEVER creates new blocks on empty air
  const paintAir = sculpt.applyPaintVoxel(
    body,
    0,
    0,
    0,
    25, // Emerald Green
    { x: false, y: false, z: false },
    history
  );
  assert.equal(paintAir, 0, 'Paint tool must never place blocks on air');
  assert.equal(getPartVoxel(body, 0, 0, 0), 0);

  const paintSolid = sculpt.applyPaintVoxel(
    body,
    3,
    2,
    3,
    25,
    { x: false, y: false, z: false },
    history
  );
  assert.equal(paintSolid, 1);
  assert.equal(getPartVoxel(body, 3, 2, 3), 25);

  // Undo restores original Skin Warm color
  history.undo(entity);
  assert.equal(getPartVoxel(body, 3, 2, 3), 18);
});

test('Quick Preset Parts replace messy manual Part Tree offsets', () => {
  const entity = createBlankEntityAsset('Modular Bot');
  assert.equal(entity.parts.length, 1);

  const head = createQuickPresetPart(entity, 'head');
  const armL = createQuickPresetPart(entity, 'arm_l');
  const armR = createQuickPresetPart(entity, 'arm_r');
  entity.parts.push(head, armL, armR);

  assert.equal(head.parentId, entity.parts[0].id);
  assert.ok(head.offset[1] > 0, 'Head should auto-position above root body');
  assert.ok(armL.offset[0] < 0, 'Left arm should auto-position on -X side');
  assert.ok(armR.offset[0] > 0, 'Right arm should auto-position on +X side');
});

test('2D-Style Flipbook Onion-Skin Animator: +New Animation, +Add Frame, Mirror L/R, Smooth Loop Wrap & Stepped mode', () => {
  const hero = createVoxelHeroEntity();
  const waveClip = createNewAnimationClip('Wave', hero);
  hero.animations.push(waveClip);

  assert.equal(waveClip.id, 'wave');
  assert.equal(waveClip.keyframes.length, 1);
  assert.equal(getOnionSkinFrameTime(waveClip, 0), null, 'Single frame clip has no onion skin yet');

  // Add Frame 2 -> pose arm_r raised up
  const f2 = addFlipbookPoseFrame(waveClip, 0);
  assert.equal(f2, 1);
  assert.equal(getOnionSkinFrameTime(waveClip, 1), 0, 'Frame 2 should show Frame 1 as Onion Skin');
  setFlipbookFramePartTransform(waveClip, 1, 'arm_r', { rot: [-1.4, 0, 0], pos: [0, 0, 0] });

  // Verify smooth auto-tween midpoint between Frame 1 (0) and Frame 2 (-1.4)
  const pose = new EntityPoseBuffer(32);
  pose.bindEntity(hero);
  evaluateAnimationClipIntoPose(hero, waveClip, 6, pose);
  const armRBase = pose.getPartOffset('arm_r');
  assert.ok(
    pose.data[armRBase + 3] < -0.5 && pose.data[armRBase + 3] > -0.9,
    `Expected smooth tween halfway to -1.4, got ${pose.data[armRBase + 3]}`
  );

  // Verify smooth loop wrap-around from Frame 2 (frame 12) back toward Frame 1 (frame 24 -> 0)
  evaluateAnimationClipIntoPose(hero, waveClip, 18, pose);
  assert.ok(
    pose.data[armRBase + 3] < -0.5 && pose.data[armRBase + 3] > -0.9,
    `Expected smooth loop return halfway back to 0, got ${pose.data[armRBase + 3]}`
  );

  // Stepped stop-motion mode holds pose without tweening
  waveClip.transition = 'stepped';
  evaluateAnimationClipIntoPose(hero, waveClip, 6, pose);
  assert.ok(Math.abs(pose.data[armRBase + 3]) < 0.001, 'Stepped mode should hold Frame 1 until Frame 2');

  // Mirror L/R swaps arm_r pose onto arm_l cleanly
  mirrorFlipbookPoseFrame(waveClip, hero, 1);
  assert.ok(Math.abs(waveClip.keyframes[1].parts['arm_l'].rot[0] - -1.4) < 0.01);

  // Serialization preserves transition mode cleanly
  const { json } = serializeVoxelEntity(hero);
  const restored = deserializeVoxelEntity(json);
  const restoredWave = restored.animations.find((c) => c.id === 'wave')!;
  assert.equal(restoredWave.transition, 'stepped');

  // Delete frame safely keeps at least 1 frame
  deleteFlipbookPoseFrame(waveClip, 1);
  assert.equal(waveClip.keyframes.length, 1);
  deleteFlipbookPoseFrame(waveClip, 0);
  assert.equal(waveClip.keyframes.length, 1);
});

test('Unified Animation Player behavior plays chosen custom clip in Sandbox AND baked World/Play Mode', () => {
  const hero = createVoxelHeroEntity();
  const waveClip = createNewAnimationClip('Wave', hero);
  addFlipbookPoseFrame(waveClip, 0);
  setFlipbookFramePartTransform(waveClip, 1, 'arm_r', { rot: [-1.6, 0, 0], pos: [0, 0, 0] });
  hero.animations.push(waveClip);

  // Attach ONE unified Animation Player behavior pointing to "wave"
  const animPlayer = createEntityBehaviorConfig('animation_player', hero);
  animPlayer.params.clipId = 'wave';
  animPlayer.params.trigger = 'always';
  animPlayer.params.speed = 1.5;
  hero.behaviors.push(animPlayer);

  // 1. Sandbox plays the selected "wave" clip live
  const sandbox = new EntitySandboxRuntime();
  sandbox.start(hero);
  sandbox.step(hero, 0.25, { forward: 0, turn: 0, jumpOrBoost: false });
  assert.equal(sandbox.activeAnimClipId, 'wave');
  assert.ok(sandbox.activeAnimFrame > 0, 'Expected sandbox Animation Player to advance frame');
  sandbox.stopAndRestore(hero);

  // 2. Bake multi-clip VoxelModel and verify World SceneRuntime plays ONLY the selected clip range!
  const baked = bakeEntityAssetToVoxelModel(hero, 'hero_with_wave');
  assert.ok(baked.clips && baked.clips['wave'], 'Expected baked model to include named wave clip');
  assert.ok(baked.clips['walk'], 'Expected baked model to include walk clip');

  const waveRange = baked.clips['wave'];
  assert.ok(waveRange.frameCount >= 2);

  const world = new VoxelWorld();
  const project = createDefaultGameProject(world);
  project.models[baked.id] = baked;
  const worldEnt = project.entities[0];
  worldEnt.modelId = baked.id;
  const worldAnimBeh = createBehaviorInstance('animationPlayer');
  worldAnimBeh.clipId = 'wave';
  worldAnimBeh.params.triggerMode = 0;
  worldAnimBeh.params.speed = 1.5;
  worldEnt.behaviors = [worldAnimBeh];

  // Without a Scratch Logic trigger, World/Play Mode must NEVER auto-play continuously!
  stepGameProjectRuntime(
    project,
    world,
    0.2,
    0.2,
    200,
    true,
    { moveX: 0, moveZ: 0, jumpPressed: false, actionPressed: false, keysDown: new Set() },
    []
  );
  assert.equal(worldEnt.currentFrame, 0, 'Animation must stay at rest pose (0) until called from Scratch Logic');
  assert.equal(Boolean(worldEnt.animPlaying), false);

  // Once Scratch Logic triggers "default" (resolving Animation Player's selected "wave" clip), it plays ONLY inside wave range!
  triggerEntityAnimation(worldEnt, baked, 'default', { speed: 1.5, loop: false });
  stepGameProjectRuntime(
    project,
    world,
    0.1,
    0.3,
    300,
    true,
    { moveX: 0, moveZ: 0, jumpPressed: false, actionPressed: false, keysDown: new Set() },
    []
  );

  assert.ok(
    worldEnt.currentFrame >= waveRange.startFrame &&
      worldEnt.currentFrame < waveRange.startFrame + waveRange.frameCount,
    `Expected World entity currentFrame (${worldEnt.currentFrame}) inside wave range [${waveRange.startFrame}..${waveRange.startFrame + waveRange.frameCount - 1}]`
  );
});

test('Custom Body Parts (+ New Part), Duplicate & Mirror Copy L/R', () => {
  const hero = createVoxelHeroEntity();
  const initialCount = hero.parts.length;

  // Create a custom Wing L attached to Torso on the Left side
  const wingL = createCustomVoxelPart(hero, {
    name: 'Wing L',
    parentId: 'torso',
    shape: 'plate',
    placement: 'left',
    materialId: 22,
  });
  hero.parts.push(wingL);
  assert.equal(hero.parts.length, initialCount + 1);
  assert.equal(wingL.parentId, 'torso');
  assert.ok(wingL.offset[0] < 0, 'Left placement should spawn on -X side of parent');
  assert.ok(wingL.voxels.some((v) => v === 22), 'Custom part should contain starter blocks in chosen color');

  // Create a Sword attached directly to Arm_R
  const sword = createCustomVoxelPart(hero, {
    name: 'Sword',
    parentId: 'arm_r',
    shape: 'blade',
    placement: 'front',
    materialId: 11,
  });
  hero.parts.push(sword);
  assert.equal(sword.parentId, 'arm_r');
  assert.ok(sword.offset[2] > 0, 'Front placement should spawn on +Z side');

  // Mirror Copy L/R flips Wing L to Wing R on the +X side
  const wingR = duplicateVoxelPart(hero, wingL.id, true);
  assert.ok(wingR, 'Expected mirror copy to succeed');
  assert.equal(wingR!.name, 'Wing R');
  assert.ok(wingR!.offset[0] > 0, 'Mirrored copy of left wing should sit on +X side');
  assert.equal(wingR!.parentId, wingL.parentId);

  // Regular Duplicate clones part cleanly
  const swordCopy = duplicateVoxelPart(hero, sword.id, false);
  assert.ok(swordCopy);
  assert.equal(swordCopy!.name, 'Sword Copy');
});

test('Camera-Aligned 3D Animation Drag is never inverted across Front/Back/Side views and limb types', () => {
  const hero = createVoxelHeroEntity();
  const armR = hero.parts.find((p) => p.id === 'arm_r')!;
  const comArm = computePartLocalComVector(armR);
  assert.ok(comArm[1] < -0.1, 'Hanging arm center-of-mass should hang below shoulder pivot');

  const cross = (
    a: [number, number, number],
    b: [number, number, number]
  ): [number, number, number] => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a: [number, number, number], b: [number, number, number]) =>
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  const views: Array<{ name: string; right: [number, number, number]; up: [number, number, number] }> = [
    { name: 'Front', right: [1, 0, 0], up: [0, 1, 0] },
    { name: 'Back', right: [-1, 0, 0], up: [0, 1, 0] },
    { name: 'RightSide', right: [0, 0, -1], up: [0, 1, 0] },
    { name: 'LeftSide', right: [0, 0, 1], up: [0, 1, 0] },
  ];

  // 1. Dragging RIGHT (dx > 0) ALWAYS moves hanging arm tip along +camRight from EVERY camera side!
  for (const v of views) {
    const rotRight = computeCameraAlignedPoseDrag(armR, [0, 0, 0], 25, 0, v.right, v.up);
    const vel = cross(rotRight, comArm);
    assert.ok(
      dot(vel, v.right) > 0,
      `${v.name} view: dragging RIGHT must move limb tip in +camRight, got dot=${dot(vel, v.right)}`
    );

    const rotLeft = computeCameraAlignedPoseDrag(armR, [0, 0, 0], -25, 0, v.right, v.up);
    const velLeft = cross(rotLeft, comArm);
    assert.ok(
      dot(velLeft, v.right) < 0,
      `${v.name} view: dragging LEFT must move limb tip in -camRight, got dot=${dot(velLeft, v.right)}`
    );
  }

  // 2. Front view: dragging UP (dy < 0) swings hanging arm forward & UP (-rx); dragging DOWN reverses (+rx)
  const rotUpFront = computeCameraAlignedPoseDrag(armR, [0, 0, 0], 0, -30, [1, 0, 0], [0, 1, 0]);
  assert.ok(rotUpFront[0] < -0.2, `Dragging UP on hanging arm should pitch forward/up (rx < 0), got ${rotUpFront[0]}`);
  const rotDownFront = computeCameraAlignedPoseDrag(armR, [0, 0, 0], 0, 30, [1, 0, 0], [0, 1, 0]);
  assert.ok(rotDownFront[0] > 0.2, `Dragging DOWN on hanging arm should pitch down/back (rx > 0), got ${rotDownFront[0]}`);

  // 3. Sideways Wing & Rear Tail: dragging UP (dy < 0) strictly lifts tip upward (+Y)!
  const rightWing = createCustomVoxelPart(hero, {
    name: 'Wing R',
    parentId: 'torso',
    shape: 'plate',
    placement: 'right',
  });
  const comWing = computePartLocalComVector(rightWing);
  const wingUp = computeCameraAlignedPoseDrag(rightWing, [0, 0, 0], 0, -25, [1, 0, 0], [0, 1, 0]);
  assert.ok(dot(cross(wingUp, comWing), [0, 1, 0]) > 0, 'Dragging UP on right wing must flap wing UP');

  const tail = createCustomVoxelPart(hero, {
    name: 'Tail',
    parentId: 'torso',
    shape: 'limb',
    placement: 'back',
  });
  const comTail = computePartLocalComVector(tail);
  const tailUp = computeCameraAlignedPoseDrag(tail, [0, 0, 0], 0, -25, [1, 0, 0], [0, 1, 0]);
  assert.ok(dot(cross(tailUp, comTail), [0, 1, 0]) > 0, 'Dragging UP on tail must lift tail UP');

  // 4. Pitched isometric Entity Maker default camera (yaw=0.72, pitch=0.36):
  // camUp is tilted slightly backward (-0.23, 0.94, -0.26); dragging UP must STILL pitch arm forward/up (rx < 0)!
  const isoRight: [number, number, number] = [0.75, 0, -0.66];
  const isoUp: [number, number, number] = [-0.23, 0.94, -0.26];
  const isoDragUp = computeCameraAlignedPoseDrag(armR, [0, 0, 0], 0, -60, isoRight, isoUp);
  assert.ok(
    isoDragUp[0] < -0.3,
    `Pitched iso camera: dragging UP must swing hanging arm forward/up (rx < 0), got ${isoDragUp[0]}`
  );
  const isoDragRight = computeCameraAlignedPoseDrag(armR, [0, 0, 0], 40, 0, isoRight, isoUp);
  assert.ok(
    dot(cross(isoDragRight, comArm), isoRight) > 0,
    'Pitched iso camera: dragging RIGHT must move hanging arm tip toward +isoRight'
  );

  // 5. Move drag mode: dragging right moves +camRight, dragging up moves +camUp
  const movedRightUp = computeCameraAlignedPositionDrag([0, 0, 0], 40, -40, [1, 0, 0], [0, 1, 0]);
  assert.ok(movedRightUp[0] > 0 && movedRightUp[1] > 0, 'Move drag right+up must move +X and +Y');
});

test('Auto-expanding VoxelPart sculpting removes modeling size limits and Undo/Redo restores dimensions & pivot', () => {
  const hero = createVoxelHeroEntity();
  const armR = hero.parts.find((p) => p.id === 'arm_r')!;
  const origSizeX = armR.sizeX;
  const origSizeY = armR.sizeY;
  const origSizeZ = armR.sizeZ;
  const origPivot: [number, number, number] = [...armR.pivot];

  // Record original local position of an existing solid voxel relative to pivot
  const origMat = getPartVoxel(armR, 1, 2, 1);
  assert.ok(origMat !== 0, 'Expected existing voxel at (1,2,1) in arm_r');
  const worldRelBefore: [number, number, number] = [
    1 - armR.pivot[0],
    2 - armR.pivot[1],
    1 - armR.pivot[2],
  ];

  const sculpt = new EntitySculptEngine();
  const history = new EntityHistoryStack();

  // 1. Place a single voxel OUTSIDE negative & positive bounds (-2, -1, 5)
  const placed = sculpt.applySingleVoxel(
    armR,
    -2,
    -1,
    5,
    18,
    { x: false, y: false, z: false },
    history
  );
  assert.equal(placed, 1, 'Expected voxel outside initial part grid to succeed via auto-expand');
  assert.equal(armR.sizeX, origSizeX + 2);
  assert.equal(armR.sizeY, origSizeY + 1);
  assert.equal(armR.sizeZ, 6);
  // Original voxel must stay locked at identical pivot-relative coordinates!
  assert.equal(getPartVoxel(armR, 1 + 2, 2 + 1, 1), origMat);
  assert.equal(armR.pivot[0], origPivot[0] + 2);
  assert.equal(armR.pivot[1], origPivot[1] + 1);
  assert.equal(1 + 2 - armR.pivot[0], worldRelBefore[0]);
  assert.equal(2 + 1 - armR.pivot[1], worldRelBefore[1]);

  // 2. Box Drag stretching beyond positive bounds auto-expands cleanly
  const boxCount = sculpt.applyBoxFill(
    armR,
    [armR.sizeX - 1, 0, 0],
    [armR.sizeX + 2, 1, 1],
    22,
    { x: false, y: false, z: false },
    history
  );
  assert.ok(boxCount >= 8, 'Expected Box Drag beyond bounds to place all blocks');
  assert.equal(armR.sizeX, origSizeX + 5);

  // 3. Undo twice restores exact original dimensions, pivot, and voxels
  history.undo(hero);
  assert.equal(armR.sizeX, origSizeX + 2);
  history.undo(hero);
  assert.equal(armR.sizeX, origSizeX);
  assert.equal(armR.sizeY, origSizeY);
  assert.equal(armR.sizeZ, origSizeZ);
  assert.deepEqual(armR.pivot, origPivot);
  assert.equal(getPartVoxel(armR, 1, 2, 1), origMat);

  // 4. Redo re-applies auto-expansion cleanly
  history.redo(hero);
  assert.equal(armR.sizeX, origSizeX + 2);
  assert.equal(armR.pivot[0], origPivot[0] + 2);
});

test('Unlimited 6-axis animation: tilted limb quaternion drag never inverts + unlimited Move & Depth drag', () => {
  const hero = createVoxelHeroEntity();
  const armR = hero.parts.find((p) => p.id === 'arm_r')!;
  const comArm = computePartLocalComVector(armR);

  // Helper: rotate a 3D vector by Euler XYZ (matching Three/Voxl rotation order 'XYZ': M = Rx * Ry * Rz)
  const rotateXYZ = (
    v: [number, number, number],
    rot: [number, number, number]
  ): [number, number, number] => {
    const [rx, ry, rz] = rot;
    let [x, y, z] = v;
    // Rz first
    const cz = Math.cos(rz), sz = Math.sin(rz);
    [x, y] = [x * cz - y * sz, x * sz + y * cz];
    // Ry second
    const cy = Math.cos(ry), sy = Math.sin(ry);
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    // Rx third
    const cx = Math.cos(rx), sx = Math.sin(rx);
    [y, z] = [y * cx - z * sx, y * sx + z * cx];
    return [x, y, z];
  };

  // Start with arm ALREADY tilted forward 90° (-PI/2 around X, pointing +Z!)
  const tiltedBase: [number, number, number] = [-Math.PI / 2, 0, 0];
  const tipBefore = rotateXYZ(comArm, tiltedBase);
  assert.ok(tipBefore[2] > 0.1, 'Tilted arm tip should point forward (+Z)');

  // Dragging UP (dy < 0) on this already-tilted arm must move its world tip UP (+Y)!
  const afterDragUp = computeCameraAlignedPoseDrag(
    armR,
    tiltedBase,
    0,
    -45,
    [1, 0, 0],
    [0, 1, 0]
  );
  const tipAfterUp = rotateXYZ(comArm, afterDragUp);
  assert.ok(
    tipAfterUp[1] > tipBefore[1] + 0.05,
    `Tilted arm dragged UP must lift tip +Y (before=${tipBefore[1].toFixed(3)}, after=${tipAfterUp[1].toFixed(3)})`
  );

  // Dragging RIGHT (dx > 0) on this already-tilted arm must move its world tip RIGHT (+X)!
  const afterDragRight = computeCameraAlignedPoseDrag(
    armR,
    tiltedBase,
    45,
    0,
    [1, 0, 0],
    [0, 1, 0]
  );
  const tipAfterRight = rotateXYZ(comArm, afterDragRight);
  assert.ok(
    tipAfterRight[0] > tipBefore[0] + 0.05,
    `Tilted arm dragged RIGHT must swing tip +X (before=${tipBefore[0].toFixed(3)}, after=${tipAfterRight[0].toFixed(3)})`
  );

  // Unlimited Move drag: large drags exceed old ±1.5m cap cleanly and depthDrag moves along camForward
  const farMove = computeCameraAlignedPositionDrag([0, 0, 0], 600, -400, [1, 0, 0], [0, 1, 0]);
  assert.ok(farMove[0] > 2.5, `Expected unlimited +X move > 2.5m (3.0m), got ${farMove[0]}`);
  assert.ok(farMove[1] > 1.8, `Expected unlimited +Y move > 1.8m (2.0m), got ${farMove[1]}`);

  const depthMove = computeCameraAlignedPositionDrag(
    [0, 0, 0],
    0,
    -250,
    [1, 0, 0],
    [0, 1, 0],
    0.008,
    true,
    [0, 0, -1]
  );
  assert.ok(depthMove[2] < -1.8, `Expected unlimited depth move along camForward (-Z), got ${depthMove[2]}`);
});

test('New Empty Project & Flat Starter Floor helpers clear world and remove all demo entities', () => {
  const emptyProj = createEmptyGameProject('My Blank World');
  assert.equal(emptyProj.name, 'My Blank World');
  assert.equal(emptyProj.entities.length, 0);
  assert.equal(Object.keys(emptyProj.models).length, 0);
  assert.equal(emptyProj.variables.score, 0);

  const world = createDemoVoxelWorld();
  clearWorldToEmpty(world, false);
  assert.equal(countSolidVoxels(world), 0, 'Empty blank world must contain 0 solid voxels');

  clearWorldToEmpty(world, true);
  assert.equal(countSolidVoxels(world), 64 * 64 * 2, 'Flat starter floor must fill 2 clean layers (64x64x2)');
  assert.equal(world.getVoxel(32, 0, 32), 3, 'Bottom layer should be stone');
  assert.equal(world.getVoxel(32, 1, 32), 1, 'Top layer should be grass');
  assert.equal(world.getVoxel(32, 2, 32), 0, 'Above flat floor must be empty air');
});


