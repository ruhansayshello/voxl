/**
 * optional-slices.ts — Granular Optional Feature Slice Sources
 *
 * Compiled individually by `scripts/build-runtime-slices.ts` via `esbuild` into minified
 * micro-chunks with ZERO duplicated core kernel symbols (every slice plugs into `window.__VOXL_KERNEL__`).
 */

import type { PostFxShaderId, RuntimeSliceId } from '../../editor/exporter/FeatureDependencyScanner';

const POSTFX_CSS_PRESETS: Record<PostFxShaderId, string> = {
  bloom: 'contrast(1.12) brightness(1.14) saturate(1.25)',
  comic: 'contrast(1.45) saturate(1.35)',
  crt: 'contrast(1.18) brightness(1.04) saturate(1.15)',
  pixel: 'contrast(1.08)',
  vignette: 'contrast(1.08) brightness(0.95)',
  nightvision: 'sepia(1) hue-rotate(70deg) saturate(3.2) contrast(1.25)',
  thermal: 'invert(0.85) hue-rotate(180deg) saturate(3.4) contrast(1.4)',
  glitch: 'hue-rotate(25deg) contrast(1.3) saturate(1.8)',
  chromatic: 'saturate(1.4) contrast(1.12)',
  noir: 'grayscale(1) contrast(1.38)',
  underwater: 'hue-rotate(165deg) saturate(1.5) brightness(0.95)',
  sepia: 'sepia(0.88) contrast(1.08)',
  posterize: 'contrast(1.55) saturate(1.2)',
  sharpen: 'contrast(1.22) brightness(1.02)',
  fog: 'brightness(1.06) contrast(0.92)',
};

export function buildOptionalSliceSources(): Record<Exclude<RuntimeSliceId, 'core-math-webgl'>, string> {
  const map: Record<string, string> = {
    'webgpu-backend': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerSolver('webgpu-init', async () => {
          const gpu = navigator.gpu;
          if (!gpu) return { available: false };
          const adapter = await gpu.requestAdapter();
          const device = adapter ? await adapter.requestDevice() : null;
          return { available: !!device, adapter, device };
        });
      })();
    `,
    'ortho-camera': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerSolver('ortho-proj', (size, aspect, near, far, out) => {
          const r = size * aspect, l = -r, t = size, b = -size;
          out.fill(0);
          out[0] = 2 / (r - l);
          out[5] = 2 / (t - b);
          out[10] = -2 / (far - near);
          out[12] = -(r + l) / (r - l);
          out[13] = -(t + b) / (t - b);
          out[14] = -(far + near) / (far - near);
          out[15] = 1;
        });
      })();
    `,
    'lights-extended': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerSolver('lights-eval', (x, y, z, lights) => {
          let acc = 0.25;
          for (let i = 0; i < lights.length; i++) {
            const L = lights[i];
            const d = Math.hypot(x - L.x, y - L.y, z - L.z) + 0.5;
            acc += (L.intensity || 1) / (1 + d * d * 0.04);
          }
          return Math.min(1.5, acc);
        });
      })();
    `,
    'potato-shader': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerSolver('potato-autofps', (fps) => fps < 45 ? 0.75 : 1.0);
      })();
    `,
    'postfx-composer': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerSolver('postfx-apply', (canvas, presetName, kernel) => {
          const key = String(presetName || '').toLowerCase().replace(/[\\s_-]+/g, '');
          const cfg = kernel.shaders[key];
          canvas.style.filter = cfg && cfg.cssFilter ? cfg.cssFilter : 'none';
          canvas.style.imageRendering = key === 'pixel' ? 'pixelated' : 'auto';
        });
      })();
    `,
    'dda-raycast': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerSolver('dda-raycast', (ox, oy, oz, dx, dy, dz, maxDist) => {
          const len = Math.hypot(dx, dy, dz) || 1;
          dx /= len; dy /= len; dz /= len;
          let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
          const sx = dx >= 0 ? 1 : -1, sy = dy >= 0 ? 1 : -1, sz = dz >= 0 ? 1 : -1;
          const tdx = dx !== 0 ? Math.abs(1 / dx) : 1e9;
          const tdy = dy !== 0 ? Math.abs(1 / dy) : 1e9;
          const tdz = dz !== 0 ? Math.abs(1 / dz) : 1e9;
          let tmx = dx >= 0 ? (x + 1 - ox) * tdx : (ox - x) * tdx;
          let tmy = dy >= 0 ? (y + 1 - oy) * tdy : (oy - y) * tdy;
          let tmz = dz >= 0 ? (z + 1 - oz) * tdz : (oz - z) * tdz;
          let dist = 0;
          while (dist <= maxDist) {
            const id = K.world.getVoxel(x, y, z);
            if (id !== 0) return { x, y, z, id, dist };
            if (tmx < tmy && tmx < tmz) { dist = tmx; tmx += tdx; x += sx; }
            else if (tmy < tmz) { dist = tmy; tmy += tdy; y += sy; }
            else { dist = tmz; tmz += tdz; z += sz; }
          }
          return null;
        });
      })();
    `,
    'terrain-floodfill': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerSolver('terrain-floodfill', (world, cx, cy, cz, kernel) => {
          let collapsed = 0;
          for (let y = cy + 1; y <= cy + 4; y++) {
            for (let z = cz - 2; z <= cz + 2; z++) {
              for (let x = cx - 2; x <= cx + 2; x++) {
                if (world.getVoxel(x, y, z) !== 0 && world.getVoxel(x, y - 1, z) === 0 &&
                    world.getVoxel(x + 1, y, z) === 0 && world.getVoxel(x - 1, y, z) === 0) {
                  world.setVoxel(x, y, z, 0);
                  collapsed++;
                  kernel.spawnDebris(x, y, z, 1, 0x94a3b8);
                }
              }
            }
          }
          return collapsed;
        });
      })();
    `,
    'instanced-debris': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        const MAX_DEBRIS = 140;
        K.registerSolver('instanced-debris-spawn', (kernel, x, y, z, count, colorHex) => {
          for (let i = 0; i < count; i++) {
            if (kernel.debris.length >= MAX_DEBRIS) kernel.debris.shift();
            kernel.debris.push({
              x, y: y + 0.5, z,
              vx: (Math.random() - 0.5) * 10,
              vy: 3.5 + Math.random() * 6,
              vz: (Math.random() - 0.5) * 10,
              c: colorHex || 0xf59e0b,
              life: 2.2 + Math.random(),
            });
          }
        });
        K.registerSolver('instanced-debris-step', (kernel, dt) => {
          for (let i = kernel.debris.length - 1; i >= 0; i--) {
            const d = kernel.debris[i];
            d.life -= dt;
            if (d.life <= 0) { kernel.debris.splice(i, 1); continue; }
            d.vy -= 18 * dt;
            d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
            if (kernel.world.getVoxel(d.x, d.y - 0.2, d.z) !== 0) {
              d.vy = Math.abs(d.vy) * 0.35; d.vx *= 0.72; d.vz *= 0.72;
            }
          }
        });
      })();
    `,
    'behavior-character': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        const stepChar = (ent, params, dt, k) => {
          const spd = Number(params.moveSpeed || params.speed || 9.5);
          const turn = Number(params.turnRate || 2.6);
          const jmp = Number(params.jumpImpulse || params.jumpForce || 12.5);
          const thr = (k.keys.has('w') || k.keys.has('arrowup') ? 1 : 0) - (k.keys.has('s') || k.keys.has('arrowdown') ? 1 : 0);
          const st = (k.keys.has('a') || k.keys.has('arrowleft') ? 1 : 0) - (k.keys.has('d') || k.keys.has('arrowright') ? 1 : 0);
          if (st) {
            const steerSign = thr < -0.05 ? -1 : 1;
            ent.ry += st * steerSign * turn * dt;
          }
          const eff = thr < 0 ? spd * 0.8 : spd;
          const vx = Math.sin(ent.ry) * thr * eff;
          const vz = Math.cos(ent.ry) * thr * eff;
          const nx = ent.x + vx * dt, nz = ent.z + vz * dt;
          if (k.world.getVoxel(nx, ent.y + 0.5, ent.z) === 0) ent.x = nx;
          if (k.world.getVoxel(ent.x, ent.y + 0.5, nz) === 0) ent.z = nz;
          if (k.keys.has(' ') && ent.grounded) { ent.vy = jmp; ent.grounded = false; }
          ent.vy -= Number(params.gravity || 24) * dt;
          const ny = ent.y + ent.vy * dt;
          if (ent.vy <= 0 && k.world.getVoxel(ent.x, ny, ent.z) !== 0) {
            ent.y = Math.floor(ny) + 1; ent.vy = 0; ent.grounded = true;
          } else {
            ent.y = Math.max(1, ny);
            ent.grounded = ent.y <= 1.01;
          }
        };
        K.registerBehavior('platformer', stepChar);
        K.registerBehavior('character_controller', stepChar);
      })();
    `,
    'behavior-vehicle': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        const stepVeh = (ent, params, dt, k) => {
          const top = Number(params.maxSpeed || params.moveSpeed || 15);
          const turn = Number(params.turnRate || 2.6);
          const thr = (k.keys.has('w') || k.keys.has('arrowup') ? 1 : 0) - (k.keys.has('s') || k.keys.has('arrowdown') ? 1 : 0);
          const st = (k.keys.has('a') || k.keys.has('arrowleft') ? 1 : 0) - (k.keys.has('d') || k.keys.has('arrowright') ? 1 : 0);
          const steerSign = thr < -0.05 ? -1 : 1;
          ent.ry += st * steerSign * turn * dt;
          ent.vx += Math.sin(ent.ry) * thr * top * 1.4 * dt;
          ent.vz += Math.cos(ent.ry) * thr * top * 1.4 * dt;
          ent.vx *= 1 - Math.min(0.9, 3.2 * dt);
          ent.vz *= 1 - Math.min(0.9, 3.2 * dt);
          if (k.keys.has(' ') && ent.grounded) { ent.vy = 10; ent.grounded = false; }
          ent.vy -= 22 * dt;
          const nx = ent.x + ent.vx * dt, nz = ent.z + ent.vz * dt;
          if (k.world.getVoxel(nx, ent.y + 0.5, ent.z) === 0) ent.x = nx; else ent.vx = 0;
          if (k.world.getVoxel(ent.x, ent.y + 0.5, nz) === 0) ent.z = nz; else ent.vz = 0;
          const ny = ent.y + ent.vy * dt;
          if (ent.vy <= 0 && k.world.getVoxel(ent.x, ny, ent.z) !== 0) {
            ent.y = Math.floor(ny) + 1; ent.vy = 0; ent.grounded = true;
          } else { ent.y = Math.max(1, ny); }
        };
        K.registerBehavior('topDown', stepVeh);
        K.registerBehavior('topdown', stepVeh);
        K.registerBehavior('wheel_suspension_4x4', stepVeh);
      })();
    `,
    'behavior-buoyancy': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerBehavior('buoyancy_float', (ent, params, dt) => {
          const wl = Number(params.waterlineY || 3.5);
          if (ent.y < wl) {
            ent.vy += Number(params.buoyancyForce || 18) * (wl - ent.y + 0.3) * dt;
            ent.vy *= 1 - Math.min(0.8, Number(params.waterDrag || 0.45) * dt * 4);
          }
        });
        K.registerBehavior('hover', (ent, params, dt) => {
          const amp = Number(params.amplitude || 0.35);
          const spd = Number(params.speed || 2.4);
          ent.y += Math.sin(performance.now() * 0.001 * spd) * amp * dt;
          ent.ry += dt * 1.2;
        });
      })();
    `,
    'behavior-thruster': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerBehavior('thruster', (ent, params, dt, k) => {
          if (!k.keys.has(' ')) return;
          const p = Number(params.thrustForce || 22);
          ent.vy += p * Number(params.verticalLift || 0.6) * dt;
          k.spawnDebris(ent.x, ent.y - 0.2, ent.z, 1, 0xfb923c);
        });
      })();
    `,
    'behavior-patrol': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerBehavior('patrol', (ent, params, dt) => {
          const spd = Number(params.speed || 3);
          const t = performance.now() * 0.001;
          ent.x += Math.cos(t) * spd * dt * 0.5;
          ent.ry = Math.atan2(Math.cos(t), Math.sin(t));
        });
      })();
    `,
    'behavior-collectible': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerBehavior('collectible', (ent, _params, dt, k) => {
          ent.ry += dt * 2.4;
          const p = k.entities.find((e) => e.tag === 'player');
          if (p && Math.hypot(p.x - ent.x, p.y - ent.y, p.z - ent.z) < 2.2) {
            ent.active = false;
            k.vars.score = (k.vars.score || 0) + 100;
            k.spawnDebris(ent.x, ent.y, ent.z, 10, 0x38bdf8);
            k.setBanner('Collected! Score: ' + k.vars.score);
          }
        });
      })();
    `,
    'behavior-destructible': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        const fn = (ent, _params, _dt, k) => {
          if (ent.hp <= 0) {
            ent.active = false;
            k.spawnDebris(ent.x, ent.y, ent.z, 12, ent.color || 0xf59e0b);
          }
        };
        K.registerBehavior('destructible', fn);
        K.registerBehavior('destructible_split', fn);
        K.registerBehavior('debrisOnDestroy', fn);
      })();
    `,
    'scratch-jit-runtime': `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        const tickFns = [];
        const keyMap = new Map();
        const collideList = [];
        let elapsedSec = 0;
        const lastHitMs = new Map();
        const mkCtx = (entId) => {
          const getEnt = () => K.entities.find((e) => e.id === entId);
          return {
            dt: 0.016,
            elapsedTime: 0,
            applyUpwardImpulse: (vy) => { const e = getEnt(); if (e) { e.vy = Number(vy) || 0; e.grounded = false; } },
            surgeForward: (spd) => { const e = getEnt(); if (e) { const s = Number(spd) || 0; e.vx += Math.sin(e.ry) * s; e.vz += Math.cos(e.ry) * s; } },
            translateAxis: (axis, delta) => { const e = getEnt(); const d = Number(delta) || 0; if (!e) return; if (axis === 'X') e.x += d; else if (axis === 'Y') e.y += d; else e.z += d; },
            carveVoxelSphere: (r) => { const e = getEnt(); if (e) K.world.carveSphere(e.x + Math.sin(e.ry) * 2.5, e.y + 1, e.z + Math.cos(e.ry) * 2.5, Number(r) || 2.5); },
            spawnDebrisBurst: (n) => { const e = getEnt(); if (e) K.spawnDebris(e.x, e.y + 0.5, e.z, Number(n) || 12, 0xf59e0b); },
            buildVoxelPillar: (r, matId) => {
              const e = getEnt(); if (!e) return;
              const rad = Math.max(1, Math.min(4, Math.round(Number(r) || 1)));
              const mat = Number(matId) || 3;
              for (let dx = -rad; dx <= rad; dx++) for (let dz = -rad; dz <= rad; dz++) {
                K.world.setVoxel(Math.floor(e.x + dx), Math.floor(e.y - 1), Math.floor(e.z + dz), mat);
              }
            },
            relocateTargetEntity: () => {
              const c = K.entities.find((q) => q.tag === 'collectible' && q.active);
              if (c) { c.x += (Math.random() - 0.5) * 8; c.z += (Math.random() - 0.5) * 8; }
            },
            damageChassis: (amt) => { const e = getEnt(); if (e) e.hp = Math.max(0, e.hp - (Number(amt) || 0)); },
            repairChassis: (amt) => { const e = getEnt(); if (e) e.hp = Math.min(100, e.hp + (Number(amt) || 0)); },
            playAnimation: (clip, speed, loop) => { const e = getEnt(); if (e) { e.animPlaying = true; e.activeAnimClipId = String(clip || 'default'); e.animSpeed = Math.max(0.1, Number(speed) || 1); e.animLoop = Boolean(loop); e.animTime = 0; } },
            stopAnimation: () => { const e = getEnt(); if (e) { e.animPlaying = false; e.activeAnimClipId = null; e.animLoop = false; e.animTime = 0; e.currentFrame = 0; } },
            setShaderPreset: (s) => K.setShader(String(s || 'none')),
            showHudBanner: (m) => K.setBanner(String(m || '')),
            isGrounded: () => Boolean(getEnt()?.grounded),
            isAnimationPlaying: () => Boolean(getEnt()?.animPlaying),
            isKeyDown: (k) => { const lk = String(k || '').toLowerCase(); return lk === 'space' ? K.keys.has(' ') : K.keys.has(lk); },
            raycastHitsVoxel: (dist) => {
              const r = K.solvers['dda-raycast']; const e = getEnt();
              return typeof r === 'function' && e ? !!r(e.x, e.y + 1, e.z, Math.sin(e.ry), -0.15, Math.cos(e.ry), Number(dist) || 12) : false;
            },
            getEntityProperty: (prop) => {
              const e = getEnt(); if (!e) return 0;
              if (prop === 'X') return e.x;
              if (prop === 'Y') return e.y;
              if (prop === 'Z') return e.z;
              if (prop === 'HP') return e.hp;
              if (prop === 'SPEED') return Math.hypot(e.vx, e.vz);
              return 0;
            },
            getRaycastVoxelDistance: () => {
              const r = K.solvers['dda-raycast']; const e = getEnt();
              const h = typeof r === 'function' && e ? r(e.x, e.y + 1, e.z, Math.sin(e.ry), -0.25, Math.cos(e.ry), 64) : null;
              return h ? h.dist : 64;
            },
            getVariable: (n) => K.vars[n] || 0,
            setVariable: (n, v) => { K.vars[n] = Number(v) || 0; },
            changeVariable: (n, d) => { K.vars[n] = (K.vars[n] || 0) + (Number(d) || 0); },
          };
        };
        K.scratchHasKey = (key) => keyMap.has(String(key || '').toUpperCase());
        K.scratchBoot = (scripts) => {
          tickFns.length = 0; keyMap.clear(); collideList.length = 0; lastHitMs.clear(); elapsedSec = 0;
          for (const unit of scripts) {
            const ctx = mkCtx(unit.entityId);
            for (const src of (unit.onStartCode || [])) { try { new Function('ctx', src)(ctx); } catch {} }
            for (const src of (unit.onTickCode || [])) { try { tickFns.push({ fn: new Function('ctx', src), ctx }); } catch {} }
            for (const [k, list] of Object.entries(unit.onKeyCode || {})) {
              const upper = k.toUpperCase();
              const arr = keyMap.get(upper) || [];
              for (const src of list) { try { arr.push({ fn: new Function('ctx', src), ctx }); } catch {} }
              keyMap.set(upper, arr);
            }
            for (const [tag, list] of Object.entries(unit.onCollideCode || {})) {
              for (const src of list) {
                try { collideList.push({ entityId: unit.entityId, tag, fn: new Function('ctx', src), ctx }); } catch {}
              }
            }
          }
        };
        K.scratchTick = (dt) => {
          elapsedSec += dt;
          for (let i = 0; i < tickFns.length; i++) {
            tickFns[i].ctx.dt = dt;
            tickFns[i].ctx.elapsedTime = elapsedSec;
            try { tickFns[i].fn(tickFns[i].ctx); } catch {}
          }
          for (let p = 0; p < K.pressed.length; p++) {
            const list = keyMap.get(K.pressed[p]);
            if (list) for (let j = 0; j < list.length; j++) {
              list[j].ctx.dt = dt;
              list[j].ctx.elapsedTime = elapsedSec;
              try { list[j].fn(list[j].ctx); } catch {}
            }
          }
          if (collideList.length > 0) {
            const now = performance.now();
            for (let i = 0; i < collideList.length; i++) {
              const item = collideList[i];
              const srcEnt = K.entities.find((e) => e.id === item.entityId && e.active);
              if (!srcEnt) continue;
              for (let j = 0; j < K.entities.length; j++) {
                const other = K.entities[j];
                if (!other.active || other.id === srcEnt.id) continue;
                const tgt = String(item.tag || '');
                const hitMatch = tgt === 'any' || tgt === '*' || (tgt.startsWith('entity:') ? other.id === tgt.slice(7) : (other.tag === tgt || other.id === tgt));
                if (!hitMatch) continue;
                if (Math.hypot(srcEnt.x - other.x, srcEnt.y - other.y, srcEnt.z - other.z) <= 2.2) {
                  const pairKey = srcEnt.id + ':' + other.id;
                  if (now - (lastHitMs.get(pairKey) || -9999) >= 450) {
                    lastHitMs.set(pairKey, now);
                    item.ctx.dt = dt;
                    item.ctx.elapsedTime = elapsedSec;
                    try { item.fn(item.ctx); } catch {}
                  }
                }
              }
            }
          }
        };
      })();
    `,
  };

  // Register all 15 individual Post-FX ShaderPass micro-slices
  for (const [shaderId, cssFilter] of Object.entries(POSTFX_CSS_PRESETS)) {
    map[`postfx-${shaderId}`] = `
      (function(){
        const K = window.__VOXL_KERNEL__; if (!K) return;
        K.registerShader('${shaderId}', { cssFilter: '${cssFilter}' });
      })();
    `;
  }

  return map as Record<Exclude<RuntimeSliceId, 'core-math-webgl'>, string>;
}
