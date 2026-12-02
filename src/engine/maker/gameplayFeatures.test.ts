import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCK,
  clearWorldToEmpty,
  createDemoVoxelWorld,
  VOXL_DEMO_PALETTE,
} from '../../demo/worldGenerator';
import { buildVoxelChunkGeometry } from '../voxel/VoxelMesher';
import {
  computeCarRelativeMotion,
  computeFollowCameraStep,
  createBehaviorInstance,
  createDefaultGameProject,
  createGameSaveSnapshot,
  deleteSavedGame,
  isSolidWorldVoxel,
  listSavedGames,
  loadGameSlot,
  restoreProjectFromSnapshot,
  saveGameSlot,
  stepEntityBehaviors,
  stepGameProjectRuntime,
  stopEntityAnimation,
  StorageLike,
  triggerEntityAnimation,
} from './index';
import { ScratchRuntimeEngine } from '../../editor/blocks/ScratchRuntimeEngine';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('Follow Camera, Wall Collision Stopping, Invisible Blocks & Save/Load', () => {
  it('crashing into a solid wall or invisible barrier STOPS the entity instead of teleporting onto top of it', () => {
    const world = createDemoVoxelWorld();
    clearWorldToEmpty(world, 'baseplate');

    // Build a 3-block tall stone wall at x = 34, y = 1..3, z = 30..34
    for (let y = 1; y <= 3; y++) {
      for (let z = 30; z <= 34; z++) {
        world.setVoxel(34, y, z, BLOCK.STONE);
      }
    }
    // Build a 2-block tall INVISIBLE BARRIER wall at z = 35, x = 28..33, y = 1..2
    for (let y = 1; y <= 2; y++) {
      for (let x = 28; x <= 33; x++) {
        world.setVoxel(x, y, 35, BLOCK.BARRIER);
      }
    }

    const project = createDefaultGameProject(world);
    const hero = project.entities[0];
    hero.position = [32.0, 1.0, 32.0];
    hero.spawnPosition = [32.0, 1.0, 32.0];
    hero.velocity = [0, 0, 0];
    hero.grounded = true;
    hero.behaviors = [createBehaviorInstance('platformer', { moveSpeed: 10 })];

    // Face the car straight toward the +X stone wall (rotationY = +PI/2 -> forward = (+1, 0)) and press W
    hero.rotationY = Math.PI / 2;
    for (let f = 0; f < 90; f++) {
      stepEntityBehaviors(
        hero,
        1 / 60,
        f / 60,
        { moveX: 0, moveZ: -1, jumpPressed: false, actionPressed: false, keysDown: new Set(['w']) },
        world
      );
    }

    // Must stop BEFORE x = 34 and stay at y = 1 (NEVER teleport onto y = 4!)
    assert.ok(hero.position[0] < 34.0, `Expected hero X < 34, got ${hero.position[0]}`);
    assert.equal(hero.position[1], 1.0, 'Hero must stay on ground y=1 and NOT teleport onto wall');

    // Now face the car straight toward the +Z INVISIBLE BARRIER wall (rotationY = 0 -> forward = (0, +1)) and press W
    hero.rotationY = 0;
    for (let f = 0; f < 90; f++) {
      stepEntityBehaviors(
        hero,
        1 / 60,
        (90 + f) / 60,
        { moveX: 0, moveZ: -1, jumpPressed: false, actionPressed: false, keysDown: new Set(['w']) },
        world
      );
    }

    assert.ok(hero.position[2] < 35.0, `Expected hero Z < 35 (stopped by invisible barrier), got ${hero.position[2]}`);
    assert.equal(hero.position[1], 1.0, 'Hero must NOT teleport onto top of invisible barrier');
  });

  it('diagonal car driving into a wall slides smoothly along the open axis without teleporting', () => {
    const world = createDemoVoxelWorld();
    clearWorldToEmpty(world, 'baseplate');
    // Wall along x = 34
    for (let z = 25; z <= 40; z++) {
      world.setVoxel(34, 1, z, BLOCK.STONE);
      world.setVoxel(34, 2, z, BLOCK.STONE);
    }

    const project = createDefaultGameProject(world);
    const ent = project.entities[0];
    ent.position = [33.5, 1.0, 32.0];
    ent.rotationY = Math.PI / 4; // Facing diagonally (+X, +Z) toward the wall
    ent.velocity = [0, 0, 0];
    ent.behaviors = [createBehaviorInstance('topDown', { moveSpeed: 8 })];

    for (let f = 0; f < 30; f++) {
      stepEntityBehaviors(
        ent,
        1 / 60,
        f / 60,
        { moveX: 0, moveZ: -1, jumpPressed: false, actionPressed: false, keysDown: new Set(['w']) },
        world
      );
    }

    assert.ok(ent.position[0] < 34.0, 'X blocked by wall');
    assert.ok(ent.position[2] > 33.5, 'Z slides smoothly along wall');
    assert.equal(ent.position[1], 1.0, 'TopDown never teleports onto wall');
  });

  it('car-relative WASD drives forward/reverse along the car heading at any angle and steers with A/D (no fixed world direction)', () => {
    const world = createDemoVoxelWorld();
    clearWorldToEmpty(world, 'baseplate');
    const project = createDefaultGameProject(world);
    const car = project.entities[0];
    car.position = [32.0, 1.0, 32.0];
    car.spawnPosition = [32.0, 1.0, 32.0];
    car.velocity = [0, 0, 0];
    car.grounded = true;
    car.behaviors = [createBehaviorInstance('platformer', { moveSpeed: 10, turnRate: 2.5 })];

    // 1. Orient car to an arbitrary diagonal heading (60 deg) and press W:
    // must move strictly along (sin(60°), cos(60°)), NEVER snap to world -Z!
    const angle60 = Math.PI / 3;
    car.rotationY = angle60;
    const startX = car.position[0];
    const startZ = car.position[2];
    for (let f = 0; f < 30; f++) {
      stepEntityBehaviors(
        car,
        1 / 60,
        f / 60,
        { moveX: 0, moveZ: -1, jumpPressed: false, actionPressed: false, keysDown: new Set(['w']) },
        world
      );
    }
    const dxFwd = car.position[0] - startX;
    const dzFwd = car.position[2] - startZ;
    const distFwd = Math.hypot(dxFwd, dzFwd);
    assert.ok(distFwd > 4.0, `Car should drive forward ~5m, moved ${distFwd}`);
    assert.ok(Math.abs(dxFwd / distFwd - Math.sin(angle60)) < 0.02, 'W drives along car +X component');
    assert.ok(Math.abs(dzFwd / distFwd - Math.cos(angle60)) < 0.02, 'W drives along car +Z component');
    assert.ok(Math.abs(car.rotationY - angle60) < 1e-5, 'W keeps car heading unchanged');

    // 2. Press S (reverse): must back up along (-sin(60°), -cos(60°)) WITHOUT flipping rotationY!
    const revStartX = car.position[0];
    const revStartZ = car.position[2];
    for (let f = 0; f < 30; f++) {
      stepEntityBehaviors(
        car,
        1 / 60,
        (30 + f) / 60,
        { moveX: 0, moveZ: 1, jumpPressed: false, actionPressed: false, keysDown: new Set(['s']) },
        world
      );
    }
    const dxRev = car.position[0] - revStartX;
    const dzRev = car.position[2] - revStartZ;
    const distRev = Math.hypot(dxRev, dzRev);
    assert.ok(distRev > 3.0, `Car should reverse ~4m, moved ${distRev}`);
    assert.ok(Math.abs(dxRev / distRev + Math.sin(angle60)) < 0.02, 'S reverses along -car forward X');
    assert.ok(Math.abs(dzRev / distRev + Math.cos(angle60)) < 0.02, 'S reverses along -car forward Z');
    assert.ok(Math.abs(car.rotationY - angle60) < 1e-5, 'S does not flip car heading 180 deg');

    // 3. Steer LEFT with A (+rotationY), then steer RIGHT with D (-rotationY)
    const leftStep = computeCarRelativeMotion(0, { moveX: -1, moveZ: 0 }, 10, 2.5, 0.2);
    assert.ok(leftStep.rotationY > 0.49 && leftStep.rotationY < 0.51, 'A steers car left (+rotationY)');
    const rightStep = computeCarRelativeMotion(0, { moveX: 1, moveZ: 0 }, 10, 2.5, 0.2);
    assert.ok(rightStep.rotationY < -0.49 && rightStep.rotationY > -0.51, 'D steers car right (-rotationY)');

    // 4. Steer right while driving forward, then verify new heading drives along steered vector
    const beforeYaw = car.rotationY;
    for (let f = 0; f < 24; f++) {
      stepEntityBehaviors(
        car,
        1 / 60,
        (60 + f) / 60,
        { moveX: 1, moveZ: -1, jumpPressed: false, actionPressed: false, keysDown: new Set(['w', 'd']) },
        world
      );
    }
    assert.ok(car.rotationY < beforeYaw - 0.8, 'W+D smoothly curves car right relative to current heading');

    // 5. Reversing + A inverts yaw direction naturally like a real car backing left
    const revLeft = computeCarRelativeMotion(0, { moveX: -1, moveZ: 1 }, 10, 2.5, 0.2);
    assert.ok(revLeft.rotationY < -0.49, 'S+A inverts steering naturally while reversing');
  });

  it('Invisible Barrier blocks are solid for physics, meshed in Editor Mode, and hidden (0 vertices) in Play Mode', () => {
    const world = createDemoVoxelWorld();
    clearWorldToEmpty(world, false);
    world.setVoxel(5, 2, 5, BLOCK.BARRIER);

    assert.equal(isSolidWorldVoxel(BLOCK.BARRIER), true, 'BLOCK.BARRIER must be solid for collision');

    // Editor mode: visible in transparent pass
    const editorGeom = buildVoxelChunkGeometry({
      getVoxel: (x, y, z) => world.getVoxel(x, y, z),
      originX: 0,
      originY: 0,
      originZ: 0,
      sizeX: 16,
      sizeY: 16,
      sizeZ: 16,
      palette: VOXL_DEMO_PALETTE,
      transparentPass: true,
    });
    assert.ok((editorGeom.getAttribute('position')?.count ?? 0) > 0, 'Barrier renders in Edit mode');

    // Play mode: invisible (filtered to AIR by mesher callback, still solid in VoxelWorld!)
    const playGeom = buildVoxelChunkGeometry({
      getVoxel: (x, y, z) => {
        const v = world.getVoxel(x, y, z);
        return v === BLOCK.BARRIER ? BLOCK.AIR : v;
      },
      originX: 0,
      originY: 0,
      originZ: 0,
      sizeX: 16,
      sizeY: 16,
      sizeZ: 16,
      palette: VOXL_DEMO_PALETTE,
      transparentPass: true,
    });
    assert.equal(playGeom.getAttribute('position')?.count ?? 0, 0, 'Barrier is 100% invisible in Play mode');
    assert.equal(world.getVoxel(5, 2, 5), BLOCK.BARRIER, 'Barrier stays solid in VoxelWorld during Play mode');
  });

  it('Follow Camera behavior smoothly tracks any entity it is attached to (even non-player props)', () => {
    const world = createDemoVoxelWorld();
    const project = createDefaultGameProject(world);
    const propEnt = project.entities.find((e) => e.tag !== 'player')!;
    propEnt.position = [44, 5, 18];
    propEnt.rotationY = Math.PI / 2;
    propEnt.behaviors.push(
      createBehaviorInstance('followCamera', {
        distance: 12,
        height: 4,
        smoothness: 10,
        lookOffsetY: 2,
        followFacing: 1,
      })
    );

    const cam = {
      targetX: 0,
      targetY: 0,
      targetZ: 0,
      distance: 30,
      pitch: 0.8,
      yaw: 0,
    };

    for (let i = 0; i < 60; i++) {
      const res = computeFollowCameraStep(project.entities, cam, 1 / 60);
      assert.equal(res.trackedEntityId, propEnt.id);
      assert.equal(res.usedFollowBehavior, true);
    }

    assert.ok(Math.abs(cam.targetX - 44) < 0.2, `Expected targetX ~44, got ${cam.targetX}`);
    assert.ok(Math.abs(cam.targetY - 7) < 0.2, `Expected targetY ~7, got ${cam.targetY}`);
    assert.ok(Math.abs(cam.targetZ - 18) < 0.2, `Expected targetZ ~18, got ${cam.targetZ}`);
    assert.ok(Math.abs(cam.distance - Math.hypot(12, 4)) < 0.3);
  });

  it('ProjectSaveStore saves, lists, reloads, and deletes worlds (including invisible barriers, custom models & behaviors)', () => {
    const storage = createMemoryStorage();
    const world = createDemoVoxelWorld();
    clearWorldToEmpty(world, 'baseplate');
    world.setVoxel(25, 1, 25, BLOCK.BARRIER);
    world.setVoxel(26, 1, 25, BLOCK.WOOD);

    const project = createDefaultGameProject(world);
    project.name = 'Castle Escape';
    project.entities[0].behaviors.push(createBehaviorInstance('followCamera', { distance: 14 }));

    const snap = createGameSaveSnapshot({
      name: 'Castle Escape',
      project,
      world,
      showBaseplateGrid: true,
    });

    const saved = saveGameSlot(snap, storage);
    assert.equal(saved.ok, true);
    assert.equal(saved.totalSaves, 1);

    const list = listSavedGames(storage);
    assert.equal(list.length, 1);
    assert.equal(list[0].name, 'Castle Escape');
    assert.equal(list[0].entityCount, project.entities.length);

    // Wipe world and reload from save slot
    const freshWorld = createDemoVoxelWorld();
    clearWorldToEmpty(freshWorld, false);
    assert.equal(freshWorld.getVoxel(25, 1, 25), BLOCK.AIR);

    const loadedSnap = loadGameSlot(saved.saveId, storage);
    assert.ok(loadedSnap);
    const restored = restoreProjectFromSnapshot(loadedSnap, freshWorld);

    assert.equal(restored.project.name, 'Castle Escape');
    assert.equal(restored.showBaseplateGrid, true);
    assert.equal(freshWorld.getVoxel(25, 1, 25), BLOCK.BARRIER, 'Invisible barrier block restored');
    assert.equal(freshWorld.getVoxel(26, 1, 25), BLOCK.WOOD, 'Wood block restored');
    assert.equal(freshWorld.getVoxel(32, 0, 32), BLOCK.METAL, 'Baseplate center restored');
    assert.ok(
      restored.project.entities[0].behaviors.some((b) => b.type === 'followCamera'),
      'Follow Camera behavior restored'
    );

    const del = deleteSavedGame(saved.saveId, storage);
    assert.equal(del.deleted, true);
    assert.equal(listSavedGames(storage).length, 0);
  });

  it('animations NEVER play continuously on their own — they only play when explicitly called from Scratch Logic', () => {
    const world = createDemoVoxelWorld();
    clearWorldToEmpty(world, 'baseplate');
    const project = createDefaultGameProject(world);
    const hero = project.entities[0];
    const model = project.models[hero.modelId];
    assert.ok(model.frames.length >= 3, 'Hero model has multiple animation frames');

    // 1. Editor Mode AND Play Mode without calling Scratch Logic -> zero frame advancement!
    for (let f = 0; f < 60; f++) {
      stepGameProjectRuntime(
        project,
        world,
        1 / 60,
        f / 60,
        f * 16,
        false,
        { moveX: 0, moveZ: 0, jumpPressed: false, actionPressed: false, keysDown: new Set() },
        []
      );
    }
    assert.equal(hero.currentFrame, 0, 'Editor mode must NOT continuously animate entities');

    for (let f = 0; f < 60; f++) {
      stepGameProjectRuntime(
        project,
        world,
        1 / 60,
        f / 60,
        f * 16,
        true,
        { moveX: 0, moveZ: -1, jumpPressed: false, actionPressed: false, keysDown: new Set(['w']) },
        []
      );
    }
    assert.equal(hero.currentFrame, 0, 'Play mode must NOT continuously animate entities without a Scratch call');
    assert.equal(Boolean(hero.animPlaying), false);

    // 2. Call Play Animation Once from Scratch Logic -> plays through frames, then stops cleanly back on frame 0!
    triggerEntityAnimation(hero, model, 'default', { speed: 1.0, loop: false });
    assert.equal(hero.animPlaying, true);

    let sawNonZeroFrame = false;
    for (let f = 0; f < 120; f++) {
      stepGameProjectRuntime(
        project,
        world,
        1 / 60,
        f / 60,
        f * 16,
        true,
        { moveX: 0, moveZ: 0, jumpPressed: false, actionPressed: false, keysDown: new Set() },
        []
      );
      if (hero.currentFrame > 0) sawNonZeroFrame = true;
    }
    assert.equal(sawNonZeroFrame, true, 'Scratch-triggered animation must advance through its frames');
    assert.equal(hero.animPlaying, false, 'One-shot Scratch animation must stop cleanly after finishing');
    assert.equal(hero.currentFrame, 0, 'Completed one-shot animation returns cleanly to frame 0');

    // 3. Call Play Animation Loop from Scratch Logic -> keeps playing until Stop Animation is called
    triggerEntityAnimation(hero, model, 'default', { speed: 1.0, loop: true });
    for (let f = 0; f < 90; f++) {
      stepGameProjectRuntime(
        project,
        world,
        1 / 60,
        f / 60,
        f * 16,
        true,
        { moveX: 0, moveZ: 0, jumpPressed: false, actionPressed: false, keysDown: new Set() },
        []
      );
    }
    assert.equal(hero.animPlaying, true, 'Looping Scratch animation stays active until stopped');
    stopEntityAnimation(hero);
    assert.equal(hero.animPlaying, false);
    assert.equal(hero.currentFrame, 0);
  });

  it('Follow Camera behavior converges monotonically without vibrating when running alongside ScratchRuntimeEngine.tick(dt) with variable frame delta times', () => {
    const world = createDemoVoxelWorld();
    const project = createDefaultGameProject(world);
    const hero = project.entities[0];
    hero.position = [40, 6, 20];
    hero.rotationY = 0; // facing +Z, so desired behind-camera yaw is Math.PI
    hero.behaviors.push(
      createBehaviorInstance('followCamera', {
        distance: 14,
        height: 5,
        smoothness: 8,
      })
    );

    const cameraState = {
      targetX: 32,
      targetY: 13.5,
      targetZ: 36.5,
      distance: 32,
      pitch: 0.42,
      yaw: 0.68,
      fov: 46,
    };

    const rtEngine = new ScratchRuntimeEngine({
      getEntities: () => project.entities,
      getCameraState: () => ({
        x: cameraState.targetX,
        y: cameraState.targetY,
        z: cameraState.targetZ,
        yaw: cameraState.yaw,
        pitch: cameraState.pitch,
        fov: cameraState.fov,
        distance: cameraState.distance,
      }),
      applyCameraState: (cam) => {
        cameraState.yaw = cam.yaw;
        cameraState.pitch = cam.pitch;
        cameraState.distance = cam.distance;
        cameraState.fov = cam.fov;
      },
    });

    const desiredDist = Math.hypot(14, 5);
    const desiredPitch = Math.atan2(5, 14);
    const desiredYaw = Math.PI;
    const variableDts = [0.011, 0.024, 0.013, 0.021, 0.015, 0.018];

    let prevDistGap = Math.abs(cameraState.distance - desiredDist);
    let prevYawGap = Math.abs(desiredYaw - cameraState.yaw);

    for (let f = 0; f < 60; f++) {
      const dt = variableDts[f % variableDts.length];
      // 1. ScratchRuntimeEngine tick runs first every frame (just like VoxlWorkbench.animate)
      rtEngine.tick(dt);
      // 2. Follow Camera behavior step runs next
      const res = computeFollowCameraStep(project.entities, cameraState, dt, {
        preferredEntityId: hero.id,
        scratchFollowEntityId: rtEngine.camera.followEntityId,
      });
      assert.equal(res.trackedEntityId, hero.id);
      assert.equal(res.usedFollowBehavior, true);

      const curDistGap = Math.abs(cameraState.distance - desiredDist);
      const curYawGap = Math.abs(desiredYaw - cameraState.yaw);

      // Distance and yaw error must decrease monotonically on every single frame (zero vibration/rebound!)
      assert.ok(
        curDistGap <= prevDistGap + 1e-9,
        `Frame ${f}: distance vibrated backward (${curDistGap} > ${prevDistGap})`
      );
      assert.ok(
        curYawGap <= prevYawGap + 1e-9,
        `Frame ${f}: yaw vibrated backward (${curYawGap} > ${prevYawGap})`
      );
      prevDistGap = curDistGap;
      prevYawGap = curYawGap;
    }

    assert.ok(Math.abs(cameraState.distance - desiredDist) < 0.05);
    assert.ok(Math.abs(cameraState.pitch - desiredPitch) < 0.02);
    assert.ok(Math.abs(cameraState.yaw - desiredYaw) < 0.05);
    assert.ok(Math.abs(cameraState.targetX - 40) < 0.05);
    assert.ok(Math.abs(cameraState.targetZ - 20) < 0.05);
  });
});

