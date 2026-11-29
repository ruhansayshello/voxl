/**
 * WebGPURenderer — Native WebGPU Backend for Voxl
 *
 * Eliminates WebGL2 ANGLE/D3D11 validation overhead and unlocks WGSL compute
 * shaders (GPU frustum culling, indirect draw compaction, and Teardown-style
 * voxel DDA raymarching) while preserving the familiar Voxl Scene/Camera/Mesh
 * API and gracefully falling back to WebGLRenderer via `createBestRenderer()`.
 */

import {
  Color,
  Frustum,
  Matrix4,
  Sphere,
  Vector2,
  Vector3,
  type ColorRepresentation,
} from '../../math';
import type { BufferGeometry } from '../../core/BufferGeometry';
import type { Object3D } from '../../core/Object3D';
import type { Material } from '../../materials/Material';
import type { Scene } from '../../scenes/Scene';
import {
  WebGLRenderer,
  type RenderCameraLike,
  type RenderableObjectLike,
  type WebGLRendererParameters,
} from '../WebGLRenderer';
import {
  GPUBufferUsageFlags,
  WebGPUCompute,
  type GPUBindGroupLike,
  type GPUBufferLike,
  type GPUDeviceLike,
} from './WebGPUCompute';

interface GPUAdapterLike {
  requestDevice(descriptor?: unknown): Promise<GPUDeviceLike | null>;
}

interface GPUNavigatorLike {
  gpu?: {
    requestAdapter(options?: { powerPreference?: 'low-power' | 'high-performance' }): Promise<GPUAdapterLike | null>;
    getPreferredCanvasFormat(): string;
  };
}

interface GPUCanvasContextLike {
  configure(config: {
    device: GPUDeviceLike;
    format: string;
    alphaMode?: 'opaque' | 'premultiplied';
  }): void;
  getCurrentTexture(): { createView(): unknown };
  unconfigure?(): void;
}

interface GPUTextureLike {
  createView(): unknown;
  destroy(): void;
}

interface GPURenderPipelineLike {
  getBindGroupLayout(index: number): { label?: string };
}

interface GPURenderPassEncoderLike {
  setPipeline(pipeline: GPURenderPipelineLike): void;
  setBindGroup(index: number, bindGroup: GPUBindGroupLike): void;
  setVertexBuffer(slot: number, buffer: GPUBufferLike, offset?: number, size?: number): void;
  setIndexBuffer(buffer: GPUBufferLike, indexFormat: 'uint16' | 'uint32', offset?: number, size?: number): void;
  drawIndexed(indexCount: number, instanceCount?: number, firstIndex?: number, baseVertex?: number, firstInstance?: number): void;
  draw(vertexCount: number, instanceCount?: number, firstVertex?: number, firstInstance?: number): void;
  end(): void;
}

export interface WebGPURendererParameters {
  canvas?: HTMLCanvasElement;
  powerPreference?: 'low-power' | 'high-performance';
  antialias?: boolean;
  alpha?: boolean;
  /** Optional injected WebGPU device (useful for headless tests or shared contexts) */
  device?: GPUDeviceLike;
  /** Optional injected WebGPU canvas context */
  context?: GPUCanvasContextLike;
  /** Optional preferred swapchain format (defaults to navigator.gpu.getPreferredCanvasFormat() or 'bgra8unorm') */
  format?: string;
}

export interface WebGPUInfo {
  memory: {
    geometries: number;
    buffers: number;
  };
  render: {
    frame: number;
    calls: number;
    triangles: number;
    culled: number;
  };
  autoReset: boolean;
  reset(): void;
}

/**
 * Built-in WGSL Voxel Surface Pipeline:
 * Supports vertex positions, normals, vertex colors, directional sun + hemisphere
 * sky/ground ambient lighting, and linear distance fog.
 */
export const VOXEL_SURFACE_WGSL = /* wgsl */ `
struct FrameUniforms {
  viewProj: mat4x4<f32>,
  model: mat4x4<f32>,
  cameraPos: vec4<f32>,      // xyz = camera world pos, w = fogNear
  sunDir: vec4<f32>,         // xyz = normalized sun dir, w = fogFar
  baseColor: vec4<f32>,      // rgb = material tint, a = opacity
  fogColor: vec4<f32>,       // rgb = fog color, a = fogEnabled (0 or 1)
};

@group(0) @binding(0) var<uniform> uFrame: FrameUniforms;

struct VertexInput {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color: vec3<f32>,
};

struct VertexOutput {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldNormal: vec3<f32>,
  @location(1) vertColor: vec3<f32>,
  @location(2) fogDist: f32,
};

@vertex
fn vs_main(in: VertexInput) -> VertexOutput {
  var out: VertexOutput;
  let worldPos = uFrame.model * vec4<f32>(in.position, 1.0);
  out.clipPos = uFrame.viewProj * worldPos;
  let n = (uFrame.model * vec4<f32>(in.normal, 0.0)).xyz;
  let nLen = max(length(n), 1e-5);
  out.worldNormal = n / nLen;
  out.vertColor = in.color;
  out.fogDist = distance(worldPos.xyz, uFrame.cameraPos.xyz);
  return out;
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4<f32> {
  let n = normalize(in.worldNormal);
  let sun = normalize(uFrame.sunDir.xyz);
  let ndotl = max(dot(n, sun), 0.0);
  let hemi = mix(vec3<f32>(0.28, 0.31, 0.36), vec3<f32>(0.48, 0.56, 0.66), n.y * 0.5 + 0.5);
  let albedo = uFrame.baseColor.rgb * in.vertColor;
  var color = albedo * (hemi + vec3<f32>(0.95, 0.90, 0.80) * ndotl);

  if (uFrame.fogColor.a > 0.5) {
    let fogFactor = clamp(
      (in.fogDist - uFrame.cameraPos.w) / max(1.0, uFrame.sunDir.w - uFrame.cameraPos.w),
      0.0,
      1.0
    );
    color = mix(color, uFrame.fogColor.rgb, fogFactor);
  }
  return vec4<f32>(color, uFrame.baseColor.a);
}
`;

interface CachedGeometryGPU {
  vertexBuffer: GPUBufferLike;
  indexBuffer: GPUBufferLike | null;
  indexFormat: 'uint16' | 'uint32';
  indexCount: number;
  vertexCount: number;
  posVersion: number;
  indexVersion: number;
}

const _projScreenMatrix = new Matrix4();
const _frustum = new Frustum();
const _sphere = new Sphere();
const _camPos = new Vector3();

function createFallbackCanvas(): HTMLCanvasElement {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 150;
    return canvas;
  }
  return {
    width: 300,
    height: 150,
    style: { width: '', height: '' },
    getContext: () => null,
  } as unknown as HTMLCanvasElement;
}

/**
 * Checks whether the current runtime exposes the WebGPU API (`navigator.gpu`).
 */
export function isWebGPUSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const gpu = (navigator as unknown as GPUNavigatorLike).gpu;
  return Boolean(gpu && typeof gpu.requestAdapter === 'function');
}

export class WebGPURenderer {
  readonly isWebGPURenderer = true;
  readonly domElement: HTMLCanvasElement;
  readonly info: WebGPUInfo;
  readonly capabilities = {
    isWebGPU: true,
    computeShaders: true,
    indirectDraw: true,
  };

  compute: WebGPUCompute | null = null;
  sunDirection = new Vector3(0.45, 0.82, 0.36).normalize();
  autoClear = true;

  private _device: GPUDeviceLike | null = null;
  private _context: GPUCanvasContextLike | null = null;
  private _format = 'bgra8unorm';
  private _pipeline: GPURenderPipelineLike | null = null;
  private _depthTexture: GPUTextureLike | null = null;
  private _uniformBuffers: GPUBufferLike[] = [];
  private _bindGroups: GPUBindGroupLike[] = [];
  private _geometryCache = new WeakMap<BufferGeometry, CachedGeometryGPU>();
  private _trackedGeometries = new Set<CachedGeometryGPU>();

  private _width: number;
  private _height: number;
  private _pixelRatio = 1;
  private _clearColor = new Color(0x87ceeb);
  private _clearAlpha = 1;
  private _initialized = false;
  private _disposed = false;
  private readonly _params: WebGPURendererParameters;

  // 256-byte aligned uniform payload per draw (48 floats = 192 bytes)
  private readonly _uniformScratch = new Float32Array(48);
  private readonly _drawQueue: RenderableObjectLike[] = [];

  constructor(parameters: WebGPURendererParameters = {}) {
    this._params = parameters;
    this.domElement = parameters.canvas ?? createFallbackCanvas();
    this._width = this.domElement.width || 300;
    this._height = this.domElement.height || 150;

    const infoRender = { frame: 0, calls: 0, triangles: 0, culled: 0 };
    const infoMemory = { geometries: 0, buffers: 0 };
    this.info = {
      memory: infoMemory,
      render: infoRender,
      autoReset: true,
      reset() {
        infoRender.calls = 0;
        infoRender.triangles = 0;
        infoRender.culled = 0;
      },
    };
  }

  get isInitialized(): boolean {
    return this._initialized;
  }

  getDevice(): GPUDeviceLike | null {
    return this._device;
  }

  async init(): Promise<boolean> {
    if (this._initialized) return true;
    if (this._disposed) return false;

    const nav = typeof navigator !== 'undefined' ? (navigator as unknown as GPUNavigatorLike) : null;
    let device = this._params.device ?? null;

    if (!device) {
      if (!nav?.gpu || typeof nav.gpu.requestAdapter !== 'function') {
        return false;
      }
      const adapter = await nav.gpu.requestAdapter({
        powerPreference: this._params.powerPreference ?? 'high-performance',
      });
      if (!adapter) return false;
      device = await adapter.requestDevice();
      if (!device) return false;
    }

    const context =
      this._params.context ??
      (typeof this.domElement.getContext === 'function'
        ? (this.domElement.getContext('webgpu') as unknown as GPUCanvasContextLike | null)
        : null);

    if (!context) return false;

    const format =
      this._params.format ??
      (nav?.gpu && typeof nav.gpu.getPreferredCanvasFormat === 'function'
        ? nav.gpu.getPreferredCanvasFormat()
        : 'bgra8unorm');

    context.configure({
      device,
      format,
      alphaMode: this._params.alpha ? 'premultiplied' : 'opaque',
    });

    const shaderModule = device.createShaderModule({
      code: VOXEL_SURFACE_WGSL,
      label: 'voxl-webgpu-surface',
    });

    const pipeline = device.createRenderPipeline({
      label: 'voxl-webgpu-surface-pipeline',
      layout: 'auto',
      vertex: {
        module: shaderModule,
        entryPoint: 'vs_main',
        buffers: [
          {
            arrayStride: 36, // 9 floats: pos(3) + normal(3) + color(3)
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x3' },
              { shaderLocation: 2, offset: 24, format: 'float32x3' },
            ],
          },
        ],
      },
      fragment: {
        module: shaderModule,
        entryPoint: 'fs_main',
        targets: [{ format }],
      },
      primitive: {
        topology: 'triangle-list',
        cullMode: 'back',
        frontFace: 'ccw',
      },
      depthStencil: {
        depthWriteEnabled: true,
        depthCompare: 'less',
        format: 'depth24plus',
      },
    }) as GPURenderPipelineLike;

    this._device = device;
    this._context = context;
    this._format = format;
    this._pipeline = pipeline;
    this.compute = new WebGPUCompute(device);
    this._recreateDepthTexture();
    this._initialized = true;
    return true;
  }

  private _recreateDepthTexture(): void {
    if (!this._device) return;
    if (this._depthTexture) {
      this._depthTexture.destroy();
      this._depthTexture = null;
    }
    const w = Math.max(1, Math.floor(this._width * this._pixelRatio));
    const h = Math.max(1, Math.floor(this._height * this._pixelRatio));
    this._depthTexture = this._device.createTexture({
      size: [w, h, 1],
      format: 'depth24plus',
      usage: 0x10, // GPUTextureUsage.RENDER_ATTACHMENT
      label: 'voxl-webgpu-depth',
    }) as GPUTextureLike;
  }

  setPixelRatio(value: number): void {
    if (!Number.isFinite(value) || value <= 0) return;
    this._pixelRatio = value;
    this.setSize(this._width, this._height, false);
  }

  getPixelRatio(): number {
    return this._pixelRatio;
  }

  setSize(width: number, height: number, updateStyle = true): void {
    this._width = Math.max(1, Math.floor(width));
    this._height = Math.max(1, Math.floor(height));
    const bufferW = Math.max(1, Math.floor(this._width * this._pixelRatio));
    const bufferH = Math.max(1, Math.floor(this._height * this._pixelRatio));
    this.domElement.width = bufferW;
    this.domElement.height = bufferH;
    if (updateStyle && this.domElement.style) {
      this.domElement.style.width = `${this._width}px`;
      this.domElement.style.height = `${this._height}px`;
    }
    if (this._initialized) {
      this._recreateDepthTexture();
    }
  }

  getSize(target: Vector2): Vector2 {
    return target.set(this._width, this._height);
  }

  setClearColor(color: ColorRepresentation, alpha = 1): void {
    this._clearColor.set(color);
    this._clearAlpha = alpha;
  }

  private _ensureUniformSlot(slot: number): { buffer: GPUBufferLike; bindGroup: GPUBindGroupLike } {
    if (slot < this._uniformBuffers.length) {
      return {
        buffer: this._uniformBuffers[slot],
        bindGroup: this._bindGroups[slot],
      };
    }
    const device = this._device!;
    const pipeline = this._pipeline!;
    const buffer = device.createBuffer({
      size: 256,
      usage: GPUBufferUsageFlags.UNIFORM | GPUBufferUsageFlags.COPY_DST,
      label: `voxl-webgpu-uniform-${slot}`,
    });
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer } }],
      label: `voxl-webgpu-bg-${slot}`,
    });
    this._uniformBuffers.push(buffer);
    this._bindGroups.push(bindGroup);
    this.info.memory.buffers++;
    return { buffer, bindGroup };
  }

  private _uploadGeometry(geometry: BufferGeometry): CachedGeometryGPU | null {
    const posAttr = geometry.attributes.position;
    if (!posAttr || posAttr.count === 0) return null;

    const existing = this._geometryCache.get(geometry);
    const idxAttr = geometry.index;
    const idxVer = idxAttr ? idxAttr.version : -1;
    if (existing && existing.posVersion === posAttr.version && existing.indexVersion === idxVer) {
      return existing;
    }

    if (existing) {
      existing.vertexBuffer.destroy();
      existing.indexBuffer?.destroy();
      this._trackedGeometries.delete(existing);
    }

    const device = this._device!;
    const count = posAttr.count;
    const normAttr = geometry.attributes.normal;
    const colorAttr = geometry.attributes.color;

    // Interleave pos(3) + normal(3) + color(3) into tightly packed Float32Array
    const interleaved = new Float32Array(count * 9);
    const posArr = posAttr.array;
    const normArr = normAttr?.array;
    const colorArr = colorAttr?.array;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const o = i * 9;
      interleaved[o] = posArr[i3];
      interleaved[o + 1] = posArr[i3 + 1];
      interleaved[o + 2] = posArr[i3 + 2];

      if (normArr) {
        interleaved[o + 3] = normArr[i3];
        interleaved[o + 4] = normArr[i3 + 1];
        interleaved[o + 5] = normArr[i3 + 2];
      } else {
        interleaved[o + 3] = 0;
        interleaved[o + 4] = 1;
        interleaved[o + 5] = 0;
      }

      if (colorArr) {
        interleaved[o + 6] = colorArr[i3];
        interleaved[o + 7] = colorArr[i3 + 1];
        interleaved[o + 8] = colorArr[i3 + 2];
      } else {
        interleaved[o + 6] = 1;
        interleaved[o + 7] = 1;
        interleaved[o + 8] = 1;
      }
    }

    const vertexBuffer = device.createBuffer({
      size: Math.max(16, (interleaved.byteLength + 3) & ~3),
      usage: GPUBufferUsageFlags.VERTEX | GPUBufferUsageFlags.COPY_DST,
      label: 'voxl-webgpu-vbo',
    });
    device.queue.writeBuffer(vertexBuffer, 0, interleaved);
    this.info.memory.buffers++;

    let indexBuffer: GPUBufferLike | null = null;
    let indexFormat: 'uint16' | 'uint32' = 'uint16';
    let indexCount = 0;

    if (idxAttr && idxAttr.count > 0) {
      indexCount = idxAttr.count;
      const isUint32 = idxAttr.array instanceof Uint32Array;
      indexFormat = isUint32 ? 'uint32' : 'uint16';
      const typedIdx = isUint32
        ? (idxAttr.array as Uint32Array)
        : idxAttr.array instanceof Uint16Array
          ? idxAttr.array
          : new Uint16Array(idxAttr.array);
      const byteSize = Math.max(4, (typedIdx.byteLength + 3) & ~3);
      indexBuffer = device.createBuffer({
        size: byteSize,
        usage: GPUBufferUsageFlags.INDEX | GPUBufferUsageFlags.COPY_DST,
        label: 'voxl-webgpu-ibo',
      });
      if (typedIdx.byteLength === byteSize) {
        device.queue.writeBuffer(indexBuffer, 0, typedIdx);
      } else {
        // Pad to 4-byte alignment required by WebGPU writeBuffer
        const padded = new Uint8Array(byteSize);
        padded.set(new Uint8Array(typedIdx.buffer, typedIdx.byteOffset, typedIdx.byteLength));
        device.queue.writeBuffer(indexBuffer, 0, padded);
      }
      this.info.memory.buffers++;
    }

    const record: CachedGeometryGPU = {
      vertexBuffer,
      indexBuffer,
      indexFormat,
      indexCount,
      vertexCount: count,
      posVersion: posAttr.version,
      indexVersion: idxVer,
    };
    this._geometryCache.set(geometry, record);
    this._trackedGeometries.add(record);
    this.info.memory.geometries = this._trackedGeometries.size;
    return record;
  }

  private _collectMeshes(object: Object3D): void {
    if (!object.visible) return;
    const renderable = object as RenderableObjectLike;
    if (renderable.isMesh && renderable.geometry && renderable.material) {
      if (object.frustumCulled) {
        const geo = renderable.geometry;
        if (geo.boundingSphere === null) geo.computeBoundingSphere();
        if (geo.boundingSphere !== null) {
          _sphere.copy(geo.boundingSphere).applyMatrix4(object.matrixWorld);
          if (!_frustum.intersectsSphere(_sphere)) {
            this.info.render.culled++;
            return;
          }
        }
      }
      this._drawQueue.push(renderable);
    }
    const children = object.children;
    for (let i = 0; i < children.length; i++) {
      this._collectMeshes(children[i]);
    }
  }

  render(scene: Scene, camera: RenderCameraLike): void {
    if (!this._initialized || !this._device || !this._context || !this._pipeline || !this._depthTexture) {
      return;
    }

    if (this.info.autoReset) {
      this.info.reset();
    }
    this.info.render.frame++;

    if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
    if (camera.parent === null && camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();

    _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMatrix);
    _camPos.setFromMatrixPosition(camera.matrixWorld);

    this._drawQueue.length = 0;
    this._collectMeshes(scene);

    const bgColor =
      scene.background && (scene.background as Color).isColor
        ? (scene.background as Color)
        : this._clearColor;

    const fog = scene.fog as { color?: Color; near?: number; far?: number } | null;
    const fogEnabled = fog && fog.color ? 1 : 0;
    const fogNear = fog?.near ?? 50;
    const fogFar = fog?.far ?? 300;
    const fogR = fog?.color?.r ?? bgColor.r;
    const fogG = fog?.color?.g ?? bgColor.g;
    const fogB = fog?.color?.b ?? bgColor.b;

    const encoder = this._device.createCommandEncoder({ label: 'voxl-webgpu-frame' });
    const colorView = this._context.getCurrentTexture().createView();
    const depthView = this._depthTexture.createView();

    const pass = encoder.beginRenderPass({
      label: 'voxl-webgpu-main-pass',
      colorAttachments: [
        {
          view: colorView,
          clearValue: {
            r: bgColor.r,
            g: bgColor.g,
            b: bgColor.b,
            a: this._clearAlpha,
          },
          loadOp: this.autoClear ? 'clear' : 'load',
          storeOp: 'store',
        },
      ],
      depthStencilAttachment: {
        view: depthView,
        depthClearValue: 1.0,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    }) as GPURenderPassEncoderLike;

    pass.setPipeline(this._pipeline);

    const u = this._uniformScratch;
    const vp = _projScreenMatrix.elements;
    for (let j = 0; j < 16; j++) u[j] = vp[j];

    for (let i = 0; i < this._drawQueue.length; i++) {
      const mesh = this._drawQueue[i];
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
        | (Material & { color?: Color; opacity?: number })
        | undefined;
      if (!mat || !mat.visible) continue;

      const gpuGeo = this._uploadGeometry(mesh.geometry!);
      if (!gpuGeo) continue;

      const m = mesh.matrixWorld.elements;
      for (let j = 0; j < 16; j++) u[16 + j] = m[j];

      u[32] = _camPos.x;
      u[33] = _camPos.y;
      u[34] = _camPos.z;
      u[35] = fogNear;

      u[36] = this.sunDirection.x;
      u[37] = this.sunDirection.y;
      u[38] = this.sunDirection.z;
      u[39] = fogFar;

      u[40] = mat.color ? mat.color.r : 1;
      u[41] = mat.color ? mat.color.g : 1;
      u[42] = mat.color ? mat.color.b : 1;
      u[43] = mat.opacity ?? 1;

      u[44] = fogR;
      u[45] = fogG;
      u[46] = fogB;
      u[47] = fogEnabled;

      const slot = this._ensureUniformSlot(i);
      this._device.queue.writeBuffer(slot.buffer, 0, u);

      pass.setBindGroup(0, slot.bindGroup);
      pass.setVertexBuffer(0, gpuGeo.vertexBuffer);

      const instances = mesh.isInstancedMesh ? Math.max(0, mesh.count ?? 0) : 1;
      if (instances === 0) continue;

      if (gpuGeo.indexBuffer && gpuGeo.indexCount > 0) {
        pass.setIndexBuffer(gpuGeo.indexBuffer, gpuGeo.indexFormat);
        pass.drawIndexed(gpuGeo.indexCount, instances, 0, 0, 0);
        this.info.render.triangles += Math.floor((gpuGeo.indexCount / 3) * instances);
      } else {
        pass.draw(gpuGeo.vertexCount, instances, 0, 0);
        this.info.render.triangles += Math.floor((gpuGeo.vertexCount / 3) * instances);
      }
      this.info.render.calls++;
    }

    pass.end();
    this._device.queue.submit([encoder.finish()]);
    this._drawQueue.length = 0;
  }

  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    this._initialized = false;
    this.compute?.dispose();
    this.compute = null;
    for (const rec of this._trackedGeometries) {
      rec.vertexBuffer.destroy();
      rec.indexBuffer?.destroy();
    }
    this._trackedGeometries.clear();
    for (const buf of this._uniformBuffers) {
      buf.destroy();
    }
    this._uniformBuffers.length = 0;
    this._bindGroups.length = 0;
    this._depthTexture?.destroy();
    this._depthTexture = null;
    this._context?.unconfigure?.();
    this._context = null;
    this._device = null;
    this._pipeline = null;
  }
}

export interface CreateBestRendererOptions extends WebGLRendererParameters {
  /** Attempt WebGPU first and fall back to WebGL2 if unavailable (default: true) */
  preferWebGPU?: boolean;
  /** Optional injected WebGPU device/context for testing */
  webgpuDevice?: GPUDeviceLike;
  webgpuContext?: GPUCanvasContextLike;
}

export type BestRendererResult =
  | { backend: 'webgpu'; renderer: WebGPURenderer }
  | { backend: 'webgl2'; renderer: WebGLRenderer };

/**
 * Automatically selects the highest-performance graphics backend supported by
 * the browser: initializes WebGPU when `preferWebGPU` is enabled and available,
 * and seamlessly falls back to WebGLRenderer (WebGL2) otherwise.
 */
export async function createBestRenderer(
  options: CreateBestRendererOptions = {},
): Promise<BestRendererResult> {
  const preferWebGPU = options.preferWebGPU !== false;
  if (preferWebGPU && (options.webgpuDevice || isWebGPUSupported())) {
    try {
      const gpuRenderer = new WebGPURenderer({
        canvas: options.canvas,
        powerPreference:
          options.powerPreference === 'low-power' ? 'low-power' : 'high-performance',
        antialias: options.antialias,
        alpha: options.alpha,
        device: options.webgpuDevice,
        context: options.webgpuContext,
      });
      const ok = await gpuRenderer.init();
      if (ok) {
        return { backend: 'webgpu', renderer: gpuRenderer };
      }
      gpuRenderer.dispose();
    } catch {
      // Fall through cleanly to WebGL2
    }
  }

  return {
    backend: 'webgl2',
    renderer: new WebGLRenderer(options),
  };
}
