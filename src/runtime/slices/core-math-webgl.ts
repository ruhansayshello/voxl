/**
 * core-math-webgl.ts — Ultra-Light Standalone Voxl Base Kernel (~10-18 KB minified)
 *
 * Shared core runtime for exported single-file HTML games and serverless `#play=...` links.
 * Provides:
 *  - Zero-allocation Mat4 & Vector3 math
 *  - Pure WebGL2 (with WebGL1 fallback) culled-face voxel chunk renderer + entity renderer
 *  - SoA `VoxelWorld` chunk storage & incremental dirty-chunk remeshing
 *  - Anti-Freeze Guard (frame dt clamp, watchdog stall detector & recovery)
 *  - Touch & Keyboard input lock
 *  - Zero-duplication plugin hooks (`registerBehavior`, `registerShader`, `registerSolver`, `registerScratch`)
 */

export interface KernelEntity {
  id: string;
  name: string;
  tag: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ry: number;
  color: number;
  grounded: boolean;
  active: boolean;
  hp: number;
  behaviors: Array<{ type: string; params: Record<string, number | boolean> }>;
}

export interface KernelWorld {
  chunkSize: number;
  chunks: Map<string, { cx: number; cy: number; cz: number; voxels: Uint8Array; dirty: boolean }>;
  getVoxel(wx: number, wy: number, wz: number): number;
  setVoxel(wx: number, wy: number, wz: number, matId: number): boolean;
  carveSphere(cx: number, cy: number, cz: number, radius: number): number;
}

export interface VoxlRuntimeKernel {
  version: string;
  world: KernelWorld;
  entities: KernelEntity[];
  keys: Set<string>;
  pressed: string[];
  vars: Record<string, number>;
  activeShader: string;
  debris: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; c: number; life: number }>;
  behaviors: Record<string, (ent: KernelEntity, params: Record<string, number | boolean>, dt: number, k: VoxlRuntimeKernel) => void>;
  shaders: Record<string, { cssFilter?: string; tint?: [number, number, number]; scanlines?: boolean; pixelScale?: number; vignette?: number }>;
  solvers: Record<string, (...args: unknown[]) => unknown>;
  scratchBoot: ((scripts: unknown[], k: VoxlRuntimeKernel) => void) | null;
  scratchTick: ((dt: number, k: VoxlRuntimeKernel) => void) | null;
  scratchHasKey?: ((key: string) => boolean) | null;
  camera: {
    yaw: number;
    pitch: number;
    dist: number;
    tx: number;
    ty: number;
    tz: number;
    ortho: boolean;
  };
  palette: Record<number, number>;
  setBanner(msg: string): void;
  setShader(name: string): void;
  spawnDebris(x: number, y: number, z: number, count: number, colorHex?: number): void;
  registerBehavior(type: string, fn: (ent: KernelEntity, params: Record<string, number | boolean>, dt: number, k: VoxlRuntimeKernel) => void): void;
  registerShader(id: string, cfg: { cssFilter?: string; tint?: [number, number, number]; scanlines?: boolean; pixelScale?: number; vignette?: number }): void;
  registerSolver(id: string, fn: (...args: unknown[]) => unknown): void;
  boot(payload: {
    title: string;
    shaders?: string[];
    render?: { bg?: number; potato?: number; ortho?: number; floodFill?: number };
    palette?: Record<number, number>;
    entities?: Array<{ id: string; n: string; t: string; p: [number, number, number]; ry: number; c: number; beh: Array<{ type: string; params: Record<string, number | boolean> }> }>;
    scripts?: unknown[];
  }, chunks: Array<{ cx: number; cy: number; cz: number; sx: number; sy: number; sz: number; voxels: Uint8Array }>): void;
}

declare global {
  interface Window {
    __VOXL_KERNEL__?: VoxlRuntimeKernel;
  }
}

(function initVoxlBaseKernel() {
  const CHUNK_SIZE = 16;
  const chunks = new Map<string, { cx: number; cy: number; cz: number; voxels: Uint8Array; dirty: boolean }>();
  const keyOf = (cx: number, cy: number, cz: number) => `${cx},${cy},${cz}`;

  const getVoxel = (wx: number, wy: number, wz: number): number => {
    const ix = Math.floor(wx), iy = Math.floor(wy), iz = Math.floor(wz);
    const cx = Math.floor(ix / CHUNK_SIZE);
    const cy = Math.floor(iy / CHUNK_SIZE);
    const cz = Math.floor(iz / CHUNK_SIZE);
    const ch = chunks.get(keyOf(cx, cy, cz));
    if (!ch) return 0;
    const lx = ix - cx * CHUNK_SIZE;
    const ly = iy - cy * CHUNK_SIZE;
    const lz = iz - cz * CHUNK_SIZE;
    return ch.voxels[lx + lz * CHUNK_SIZE + ly * CHUNK_SIZE * CHUNK_SIZE] || 0;
  };

  const setVoxel = (wx: number, wy: number, wz: number, matId: number): boolean => {
    const ix = Math.floor(wx), iy = Math.floor(wy), iz = Math.floor(wz);
    const cx = Math.floor(ix / CHUNK_SIZE);
    const cy = Math.floor(iy / CHUNK_SIZE);
    const cz = Math.floor(iz / CHUNK_SIZE);
    const ch = chunks.get(keyOf(cx, cy, cz));
    if (!ch) return false;
    const lx = ix - cx * CHUNK_SIZE;
    const ly = iy - cy * CHUNK_SIZE;
    const lz = iz - cz * CHUNK_SIZE;
    const idx = lx + lz * CHUNK_SIZE + ly * CHUNK_SIZE * CHUNK_SIZE;
    if (ch.voxels[idx] === matId) return false;
    ch.voxels[idx] = matId & 255;
    ch.dirty = true;
    const markNeighbor = (ncx: number, ncy: number, ncz: number) => {
      const n = chunks.get(keyOf(ncx, ncy, ncz));
      if (n) n.dirty = true;
    };
    if (lx === 0) markNeighbor(cx - 1, cy, cz);
    else if (lx === CHUNK_SIZE - 1) markNeighbor(cx + 1, cy, cz);
    if (ly === 0) markNeighbor(cx, cy - 1, cz);
    else if (ly === CHUNK_SIZE - 1) markNeighbor(cx, cy + 1, cz);
    if (lz === 0) markNeighbor(cx, cy, cz - 1);
    else if (lz === CHUNK_SIZE - 1) markNeighbor(cx, cy, cz + 1);
    return true;
  };

  const world: KernelWorld = {
    chunkSize: CHUNK_SIZE,
    chunks,
    getVoxel,
    setVoxel,
    carveSphere(cx: number, cy: number, cz: number, radius: number): number {
      const r = Math.max(1, Math.min(8, Math.round(radius)));
      const r2 = r * r;
      let carved = 0;
      for (let dy = -r; dy <= r; dy++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (dx * dx + dy * dy + dz * dz <= r2) {
              if (getVoxel(cx + dx, cy + dy, cz + dz) !== 0) {
                if (setVoxel(cx + dx, cy + dy, cz + dz, 0)) carved++;
              }
            }
          }
        }
      }
      if (carved > 0) {
        kernel.spawnDebris(cx, cy, cz, Math.min(28, carved), 0xf59e0b);
        const floodFn = kernel.solvers['terrain-floodfill'];
        if (typeof floodFn === 'function') {
          floodFn(world, Math.floor(cx), Math.floor(cy), Math.floor(cz), kernel);
        }
      }
      return carved;
    },
  };

  // Minimal 4x4 column-major matrix math
  const mat4Perspective = (fovRad: number, aspect: number, near: number, far: number, out: Float32Array) => {
    const f = 1.0 / Math.tan(fovRad * 0.5);
    const nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
  };

  const mat4LookAt = (ex: number, ey: number, ez: number, tx: number, ty: number, tz: number, out: Float32Array) => {
    let zx = ex - tx, zy = ey - ty, zz = ez - tz;
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;
    let xx = zz, xy = 0, xz = -zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xz /= len;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * ex + xy * ey + xz * ez);
    out[13] = -(yx * ex + yy * ey + yz * ez);
    out[14] = -(zx * ex + zy * ey + zz * ez);
    out[15] = 1;
  };

  const mat4Mul = (a: Float32Array, b: Float32Array, out: Float32Array) => {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
  };

  const DIRS: ReadonlyArray<[number, number, number, number, number[][]]> = [
    [1, 0, 0, 0.82, [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]],
    [-1, 0, 0, 0.72, [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]]],
    [0, 1, 0, 1.0, [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]]],
    [0, -1, 0, 0.55, [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
    [0, 0, 1, 0.9, [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
    [0, 0, -1, 0.65, [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]],
  ];

  const pushBox = (verts: number[], x: number, y: number, z: number, sx: number, sy: number, sz: number, hex: number) => {
    const r = ((hex >> 16) & 255) / 255;
    const g = ((hex >> 8) & 255) / 255;
    const b = (hex & 255) / 255;
    const ox = x - sx * 0.5, oy = y, oz = z - sz * 0.5;
    for (let f = 0; f < 6; f++) {
      const sh = DIRS[f][3];
      const fv = DIRS[f][4];
      const cr = r * sh, cg = g * sh, cb = b * sh;
      const tri = [0, 1, 2, 0, 2, 3];
      for (let t = 0; t < 6; t++) {
        const c = fv[tri[t]];
        verts.push(ox + c[0] * sx, oy + c[1] * sy, oz + c[2] * sz, cr, cg, cb);
      }
    }
  };

  let bannerEl: HTMLElement | null = null;
  let canvasEl: HTMLCanvasElement | null = null;

  const kernel: VoxlRuntimeKernel = {
    version: '1.0.0',
    world,
    entities: [],
    keys: new Set<string>(),
    pressed: [],
    vars: { score: 0, crystals: 0, energy: 100 },
    activeShader: 'none',
    debris: [],
    behaviors: {},
    shaders: {},
    solvers: {},
    scratchBoot: null,
    scratchTick: null,
    camera: { yaw: 0.7, pitch: 0.45, dist: 28, tx: 24, ty: 12, tz: 24, ortho: false },
    palette: {
      1: 0x5c9e47, 2: 0x8b6b4a, 3: 0x6b7280, 4: 0xd4b483,
      5: 0x2563eb, 6: 0xd49a4a, 7: 0x38bdf8, 8: 0xef4444,
    },
    setBanner(msg: string) {
      if (bannerEl) bannerEl.textContent = msg;
    },
    setShader(name: string) {
      kernel.activeShader = name;
      const fn = kernel.solvers['postfx-apply'];
      if (typeof fn === 'function' && canvasEl) {
        fn(canvasEl, name, kernel);
      } else if (canvasEl) {
        canvasEl.style.filter = 'none';
      }
    },
    spawnDebris(x: number, y: number, z: number, count: number, colorHex = 0xf59e0b) {
      const fn = kernel.solvers['instanced-debris-spawn'];
      if (typeof fn === 'function') {
        fn(kernel, x, y, z, count, colorHex);
      }
    },
    registerBehavior(type, fn) {
      kernel.behaviors[type] = fn;
    },
    registerShader(id, cfg) {
      kernel.shaders[id] = cfg;
    },
    registerSolver(id, fn) {
      kernel.solvers[id] = fn;
    },
    boot(payload, unpackedChunks) {
      chunks.clear();
      if (payload.palette) {
        for (const [k, v] of Object.entries(payload.palette)) {
          kernel.palette[Number(k)] = Number(v);
        }
      }
      for (let i = 0; i < unpackedChunks.length; i++) {
        const c = unpackedChunks[i];
        chunks.set(keyOf(c.cx, c.cy, c.cz), {
          cx: c.cx, cy: c.cy, cz: c.cz, voxels: c.voxels, dirty: true,
        });
      }

      kernel.entities = (payload.entities || []).map((e) => ({
        id: e.id, name: e.n, tag: e.t,
        x: e.p[0], y: e.p[1], z: e.p[2],
        vx: 0, vy: 0, vz: 0, ry: e.ry || 0, color: e.c || 0xd49a4a,
        grounded: false, active: true, hp: 100, behaviors: e.beh || [],
      }));

      const player = kernel.entities.find((e) => e.tag === 'player') || kernel.entities[0];
      if (player) {
        kernel.camera.tx = player.x;
        kernel.camera.ty = player.y + 1.5;
        kernel.camera.tz = player.z;
      }
      kernel.camera.ortho = payload.render?.ortho === 1;

      canvasEl = document.getElementById('voxl-canvas') as HTMLCanvasElement;
      bannerEl = document.getElementById('voxl-hud-banner');
      if (!canvasEl) return;

      const gl = (canvasEl.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true }) ||
        canvasEl.getContext('webgl', { antialias: true, preserveDrawingBuffer: true })) as WebGLRenderingContext | null;
      if (!gl) {
        kernel.setBanner('WebGL context unavailable on this device.');
        return;
      }
      const glRenderer = String(gl.getParameter(gl.RENDERER) || '');
      const isSwGl = /swiftshader|llvmpipe|software|basic render/i.test(glRenderer);

      // Keyboard & Touch Input Lock
      const lockKeys = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ']);
      window.addEventListener('keydown', (ev) => {
        const k = ev.key.toLowerCase();
        if (lockKeys.has(k)) ev.preventDefault();
        if (!kernel.keys.has(k)) kernel.pressed.push(k === ' ' ? 'SPACE' : k.toUpperCase());
        kernel.keys.add(k);
        if (k === 'e' && player && !(kernel.scratchHasKey && kernel.scratchHasKey('E'))) {
          world.carveSphere(player.x + Math.sin(player.ry) * 3, player.y + 1, player.z + Math.cos(player.ry) * 3, 2.5);
          kernel.setBanner('Crater Blast carved voxel terrain!');
        }
      }, { passive: false });
      window.addEventListener('keyup', (ev) => kernel.keys.delete(ev.key.toLowerCase()));

      let drag = false, lx = 0, ly = 0;
      canvasEl.addEventListener('pointerdown', (ev) => { drag = true; lx = ev.clientX; ly = ev.clientY; });
      window.addEventListener('pointermove', (ev) => {
        if (!drag) return;
        kernel.camera.yaw -= (ev.clientX - lx) * 0.008;
        kernel.camera.pitch = Math.max(0.15, Math.min(1.4, kernel.camera.pitch + (ev.clientY - ly) * 0.007));
        lx = ev.clientX; ly = ev.clientY;
      });
      window.addEventListener('pointerup', () => { drag = false; });
      canvasEl.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        kernel.camera.dist = Math.max(8, Math.min(72, kernel.camera.dist + ev.deltaY * 0.02));
      }, { passive: false });

      // Compile tiny core vertex-colored WebGL shader
      const vsSrc = `attribute vec3 aPos;attribute vec3 aCol;uniform mat4 uVP;varying vec3 vCol;void main(){vCol=aCol;gl_Position=uVP*vec4(aPos,1.0);}`;
      const fsSrc = `precision mediump float;varying vec3 vCol;void main(){gl_FragColor=vec4(vCol,1.0);}`;
      const mkSh = (type: number, src: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      };
      const prog = gl.createProgram()!;
      gl.attachShader(prog, mkSh(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(prog, mkSh(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(prog);
      gl.useProgram(prog);

      const aPos = gl.getAttribLocation(prog, 'aPos');
      const aCol = gl.getAttribLocation(prog, 'aCol');
      const uVP = gl.getUniformLocation(prog, 'uVP');

      const chunkBufs = new Map<string, { buf: WebGLBuffer; count: number }>();
      const dynBuf = gl.createBuffer()!;

      const rebuildDirtyChunks = () => {
        for (const [k, ch] of chunks.entries()) {
          if (!ch.dirty) continue;
          ch.dirty = false;
          const v: number[] = [];
          const ox = ch.cx * CHUNK_SIZE, oy = ch.cy * CHUNK_SIZE, oz = ch.cz * CHUNK_SIZE;
          for (let y = 0; y < CHUNK_SIZE; y++) {
            for (let z = 0; z < CHUNK_SIZE; z++) {
              for (let x = 0; x < CHUNK_SIZE; x++) {
                const mat = ch.voxels[x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE];
                if (mat === 0) continue;
                const hex = kernel.palette[mat] ?? 0x8b95a5;
                const r = ((hex >> 16) & 255) / 255;
                const g = ((hex >> 8) & 255) / 255;
                const b = (hex & 255) / 255;
                for (let f = 0; f < 6; f++) {
                  const d = DIRS[f];
                  if (getVoxel(ox + x + d[0], oy + y + d[1], oz + z + d[2]) !== 0) continue;
                  const sh = d[3];
                  const fv = d[4];
                  const cr = r * sh, cg = g * sh, cb = b * sh;
                  const tri = [0, 1, 2, 0, 2, 3];
                  for (let t = 0; t < 6; t++) {
                    const c = fv[tri[t]];
                    v.push(ox + x + c[0], oy + y + c[1], oz + z + c[2], cr, cg, cb);
                  }
                }
              }
            }
          }
          let rec = chunkBufs.get(k);
          if (!rec) {
            rec = { buf: gl.createBuffer()!, count: 0 };
            chunkBufs.set(k, rec);
          }
          gl.bindBuffer(gl.ARRAY_BUFFER, rec.buf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
          rec.count = v.length / 6;
        }
      };

      // Boot optional Scratch JIT & Initial Shader Pass
      if (kernel.scratchBoot && payload.scripts) {
        kernel.scratchBoot(payload.scripts, kernel);
      }
      if (payload.shaders && payload.shaders.length > 0) {
        kernel.setShader(payload.shaders[0]);
      }

      const bgHex = payload.render?.bg ?? 0x7ab2e0;
      const bgR = ((bgHex >> 16) & 255) / 255;
      const bgG = ((bgHex >> 8) & 255) / 255;
      const bgB = (bgHex & 255) / 255;

      const proj = new Float32Array(16);
      const view = new Float32Array(16);
      const vp = new Float32Array(16);

      const resize = () => {
        if (!canvasEl) return;
        const dpr = Math.min(window.devicePixelRatio || 1, payload.render?.potato ? 1 : 1.5);
        canvasEl.width = Math.max(1, Math.floor(window.innerWidth * dpr));
        canvasEl.height = Math.max(1, Math.floor(window.innerHeight * dpr));
        gl.viewport(0, 0, canvasEl.width, canvasEl.height);
      };
      resize();
      window.addEventListener('resize', resize);

      // Anti-Freeze Guard: clamps dt <= 0.05s & recovers gracefully if any frame stalls
      let lastTime = performance.now();
      let stallFrames = 0;
      const loop = (now: number) => {
        const rawDt = (now - lastTime) * 0.001;
        lastTime = now;
        if (rawDt > 0.4) {
          stallFrames++;
          if (stallFrames > 6) {
            kernel.setBanner('Anti-Freeze Guard stabilized frame spike.');
            stallFrames = 0;
          }
        }
        const dt = Math.min(0.05, Math.max(0.001, rawDt));

        // Step active entity behaviors (pruned to ONLY what this game uses)
        for (let i = 0; i < kernel.entities.length; i++) {
          const ent = kernel.entities[i];
          if (!ent.active) continue;
          for (let b = 0; b < ent.behaviors.length; b++) {
            const beh = ent.behaviors[b];
            const fn = kernel.behaviors[beh.type] || kernel.behaviors[beh.type.toLowerCase()];
            if (fn) fn(ent, beh.params, dt, kernel);
          }
        }

        // Step compiled Scratch JIT scripts if included
        if (kernel.scratchTick) kernel.scratchTick(dt, kernel);

        // Step FIFO debris recycler if included
        const debrisStep = kernel.solvers['instanced-debris-step'];
        if (typeof debrisStep === 'function') debrisStep(kernel, dt);

        kernel.pressed.length = 0;
        rebuildDirtyChunks();

        if (player) {
          kernel.camera.tx += (player.x - kernel.camera.tx) * Math.min(1, dt * 6);
          kernel.camera.ty += (player.y + 1.5 - kernel.camera.ty) * Math.min(1, dt * 6);
          kernel.camera.tz += (player.z - kernel.camera.tz) * Math.min(1, dt * 6);
        }

        const aspect = (canvasEl?.width || 1) / Math.max(1, canvasEl?.height || 1);
        const orthoFn = kernel.solvers['ortho-proj'];
        if (kernel.camera.ortho && typeof orthoFn === 'function') {
          orthoFn(kernel.camera.dist * 0.65, aspect, 0.1, 220, proj);
        } else {
          mat4Perspective(0.95, aspect, 0.1, 220, proj);
        }

        const cp = Math.cos(kernel.camera.pitch);
        const ex = kernel.camera.tx + kernel.camera.dist * cp * Math.sin(kernel.camera.yaw);
        const ey = kernel.camera.ty + kernel.camera.dist * Math.sin(kernel.camera.pitch);
        const ez = kernel.camera.tz + kernel.camera.dist * cp * Math.cos(kernel.camera.yaw);
        mat4LookAt(ex, ey, ez, kernel.camera.tx, kernel.camera.ty, kernel.camera.tz, view);
        mat4Mul(proj, view, vp);

        gl.enable(gl.DEPTH_TEST);
        gl.clearColor(bgR, bgG, bgB, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(uVP, false, vp);

        for (const rec of chunkBufs.values()) {
          if (rec.count === 0) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, rec.buf);
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 24, 0);
          gl.enableVertexAttribArray(aCol);
          gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, 24, 12);
          gl.drawArrays(gl.TRIANGLES, 0, rec.count);
        }

        // Dynamic Entities + Debris Cubes
        const dyn: number[] = [];
        for (let i = 0; i < kernel.entities.length; i++) {
          const e = kernel.entities[i];
          if (!e.active) continue;
          const w = e.tag === 'player' ? 1.5 : 1.0;
          const h = e.tag === 'player' ? 1.2 : 1.1;
          pushBox(dyn, e.x, e.y, e.z, w, h, e.tag === 'player' ? 2.2 : 1.0, e.color);
        }
        for (let i = 0; i < kernel.debris.length; i++) {
          const d = kernel.debris[i];
          pushBox(dyn, d.x, d.y, d.z, 0.35, 0.35, 0.35, d.c);
        }
        if (dyn.length > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dyn), gl.DYNAMIC_DRAW);
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 24, 0);
          gl.enableVertexAttribArray(aCol);
          gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, 24, 12);
          gl.drawArrays(gl.TRIANGLES, 0, dyn.length / 6);
        }

        if (isSwGl) {
          setTimeout(() => requestAnimationFrame(loop), 45);
        } else {
          requestAnimationFrame(loop);
        }
      };

      kernel.setBanner(`${payload.title} · WASD Move · SPACE Jump · E Blast · Drag Orbit`);
      requestAnimationFrame(loop);
    },
  };

  window.__VOXL_KERNEL__ = kernel;
})();
