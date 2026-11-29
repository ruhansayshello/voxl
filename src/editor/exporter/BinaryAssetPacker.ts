/**
 * BinaryAssetPacker.ts — Zero-Dependency RLE + Native `CompressionStream('deflate-raw')` Packer
 *
 * Packs:
 *  1. Active 1-byte `Uint8Array` VoxelWorld chunks using ultra-compact 1-byte air-run RLE
 *  2. Multi-part `VoxelEntityAsset` grids & color palettes
 *  3. Pre-transpiled Scratch JIT JS functions (`BlockCompiler` output) — 100% stripping
 *     Scratch block positions, SVG path metadata, and editor UI graphs!
 *  4. Compresses the entire binary container natively in-browser via
 *     `CompressionStream('deflate-raw')` (zero external libraries!).
 */

import type { VoxelWorld } from '../../engine/world/VoxelWorld';
import type { VoxlGameEntity } from '../../engine/maker/SceneRuntime';
import type { VoxelEntityAsset } from '../entity/VoxelEntityModel';
import { decodeVoxelsRLE, encodeVoxelsRLE } from '../entity/EntitySerializer';
import type {
  CompiledScratchExportUnit,
  PostFxShaderId,
  RenderExportSettings,
} from './FeatureDependencyScanner';

export interface PackedVoxelChunk {
  cx: number;
  cy: number;
  cz: number;
  sx: number;
  sy: number;
  sz: number;
  /** Compact 1-byte air-run RLE bytes */
  rle: Uint8Array;
}

export interface PackedEntityRecord {
  id: string;
  n: string;
  t: string;
  p: [number, number, number];
  ry: number;
  c: number;
  beh: Array<{ type: string; params: Record<string, number | boolean | string> }>;
}

export interface PackedGamePayload {
  /** Schema version (1) */
  v: 1;
  /** Game title */
  title: string;
  /** Feature bitmask from FeatureDependencyScanner */
  flags: number;
  /** Active Post-FX shaders */
  shaders: PostFxShaderId[];
  /** Render settings */
  render: {
    bg: number;
    potato: 0 | 1;
    ortho: 0 | 1;
    floodFill: 0 | 1;
  };
  /** 1-byte material ID -> 24-bit RGB hex palette table */
  palette: Record<number, number>;
  /** Packed chunk metadata (RLE bytes follow directly in binary stream!) */
  chunks: Array<{ cx: number; cy: number; cz: number; sx: number; sy: number; sz: number; len: number }>;
  /** Packed entities + active behaviors only */
  entities: PackedEntityRecord[];
  /** Pre-transpiled Scratch JIT functions ONLY (no Scratch SVG/AST UI metadata!) */
  scripts: CompiledScratchExportUnit[];
}

export interface PackedBinaryBundle {
  /** Uncompressed raw voxel + metadata byte count (before RLE + deflate) */
  rawUncompressedBytes: number;
  /** Byte count after 1-byte air-run RLE + binary header (before deflate-raw) */
  rleBinaryBytes: number;
  /** Final `deflate-raw` compressed byte array */
  compressedBytes: Uint8Array;
  /** URL-safe Base64 string of `compressedBytes` */
  base64Url: string;
  /** Standard Base64 string for inline HTML `<script type="application/octet-stream">` */
  base64: string;
  /** Number of non-empty chunks packed */
  chunkCount: number;
  /** Total non-air voxels packed */
  solidVoxelCount: number;
}

const MAGIC = [0x56, 0x58, 0x50, 0x4b] as const; // "VXPK"
const B64_STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function uint8ToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out += B64_STD[(n >> 18) & 63];
    out += B64_STD[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64_STD[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64_STD[n & 63] : '=';
  }
  return out;
}

export function base64ToUint8(b64: string): Uint8Array {
  const clean = b64.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/=]/g, '');
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  let pad = 0;
  if (padded.endsWith('==')) pad = 2;
  else if (padded.endsWith('=')) pad = 1;
  const outLen = (padded.length * 3) / 4 - pad;
  const out = new Uint8Array(outLen);
  let o = 0;
  for (let i = 0; i < padded.length; i += 4) {
    const c0 = B64_STD.indexOf(padded[i]);
    const c1 = B64_STD.indexOf(padded[i + 1]);
    const c2 = padded[i + 2] === '=' ? 0 : B64_STD.indexOf(padded[i + 2]);
    const c3 = padded[i + 3] === '=' ? 0 : B64_STD.indexOf(padded[i + 3]);
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (o < outLen) out[o++] = (n >> 16) & 255;
    if (o < outLen) out[o++] = (n >> 8) & 255;
    if (o < outLen) out[o++] = n & 255;
  }
  return out;
}

export function uint8ToBase64Url(bytes: Uint8Array): string {
  return uint8ToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Compresses bytes natively in browser or Node 22+ using `CompressionStream('deflate-raw')`.
 */
export async function compressDeflateRaw(input: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  writer.write(new Uint8Array(input.buffer, input.byteOffset, input.byteLength) as BufferSource);
  writer.close();
  const ab = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Decompresses `deflate-raw` bytes natively using `DecompressionStream('deflate-raw')`.
 */
export async function decompressDeflateRaw(input: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(new Uint8Array(input.buffer, input.byteOffset, input.byteLength) as BufferSource);
  writer.close();
  const ab = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(ab);
}

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Extracts active `Uint8Array` chunks from a `VoxelWorld` SoA slab table into compact
 * non-empty `16x16x16` sub-chunks (`lx + lz * 16 + ly * 256`) matching `core-math-webgl.ts`.
 * Completely empty air sub-chunks are omitted (0 bytes shipped).
 */
export function extractWorldChunksRLE(
  world: VoxelWorld,
  maxSubChunks = 48
): { chunks: PackedVoxelChunk[]; rawVoxelBytes: number; solidVoxelCount: number } {
  const packed: PackedVoxelChunk[] = [];
  let rawVoxelBytes = 0;
  let solidVoxelCount = 0;

  const SUB = 16;
  const subBuf = new Uint8Array(SUB * SUB * SUB);
  const cxLen = world.chunkX;
  const cyLen = world.chunkY;
  const czLen = world.chunkZ;

  for (let slot = 0; slot < world.chunkVoxels.length && packed.length < maxSubChunks; slot++) {
    const slab = world.chunkVoxels[slot];
    if (!slab || slab.length === 0) continue;

    const baseWx = world.chunkWorldX[slot];
    const baseWy = world.chunkWorldY[slot];
    const baseWz = world.chunkWorldZ[slot];
    const effectiveY = Math.min(cyLen, Math.floor(slab.length / (cxLen * czLen)));
    if (effectiveY <= 0) continue;

    // Partition active slab into 16x16x16 sub-chunks, skipping all-air volumes
    for (let sy0 = 0; sy0 < effectiveY && packed.length < maxSubChunks; sy0 += SUB) {
      for (let sz0 = 0; sz0 < czLen && packed.length < maxSubChunks; sz0 += SUB) {
        for (let sx0 = 0; sx0 < cxLen && packed.length < maxSubChunks; sx0 += SUB) {
          let subSolids = 0;
          subBuf.fill(0);

          const maxLy = Math.min(SUB, effectiveY - sy0);
          const maxLz = Math.min(SUB, czLen - sz0);
          const maxLx = Math.min(SUB, cxLen - sx0);

          for (let ly = 0; ly < maxLy; ly++) {
            const wyLocal = sy0 + ly;
            const dstYOff = ly * SUB * SUB;
            for (let lz = 0; lz < maxLz; lz++) {
              const wzLocal = sz0 + lz;
              const srcBase = cxLen * (wyLocal + cyLen * wzLocal);
              const dstZOff = dstYOff + lz * SUB;
              for (let lx = 0; lx < maxLx; lx++) {
                const mat = slab[srcBase + sx0 + lx];
                if (mat !== 0) {
                  subBuf[dstZOff + lx] = mat;
                  subSolids++;
                }
              }
            }
          }

          if (subSolids === 0) continue;

          solidVoxelCount += subSolids;
          rawVoxelBytes += subBuf.length;
          const rle = encodeVoxelsRLE(subBuf);
          packed.push({
            cx: Math.floor((baseWx + sx0) / SUB),
            cy: Math.floor((baseWy + sy0) / SUB),
            cz: Math.floor((baseWz + sz0) / SUB),
            sx: SUB,
            sy: SUB,
            sz: SUB,
            rle,
          });
        }
      }
    }
  }

  return { chunks: packed, rawVoxelBytes, solidVoxelCount };
}

/**
 * Packs voxel world chunks, entity definitions, palettes, and pre-transpiled Scratch JIT JS
 * into the `VXPK` binary format and compresses it via `CompressionStream('deflate-raw')`.
 *
 * Binary Container Layout (`VXPK`):
 *  - Bytes 0..3 : Magic `"VXPK"`
 *  - Bytes 4..7 : Uint32 LE `headerJsonByteLength`
 *  - Bytes 8..8+H-1 : UTF-8 JSON header (`PackedGamePayload`)
 *  - Remaining bytes : Concatenated raw RLE byte arrays for each chunk in `payload.chunks`
 */
export async function packGameAssetsBinary(opts: {
  title: string;
  featureBitmask: number;
  shaders: PostFxShaderId[];
  renderSettings: RenderExportSettings;
  world: VoxelWorld;
  palette: Record<number, number>;
  entities: VoxlGameEntity[];
  entityAssets?: VoxelEntityAsset[];
  compiledScratch: CompiledScratchExportUnit[];
  bgHex?: number;
}): Promise<PackedBinaryBundle> {
  const { chunks, rawVoxelBytes, solidVoxelCount } = extractWorldChunksRLE(opts.world);

  // Strip disabled behaviors and editor-only fields; keep only compact runtime descriptors
  const packedEntities: PackedEntityRecord[] = opts.entities.map((e) => ({
    id: e.id,
    n: e.name,
    t: e.tag,
    p: [r2(e.position[0]), r2(e.position[1]), r2(e.position[2])],
    ry: r2(e.rotationY),
    c: e.tag === 'player' ? 0xd49a4a : e.tag === 'collectible' ? 0x38bdf8 : e.tag === 'enemy' ? 0xef4444 : 0x94a3b8,
    beh: e.behaviors
      .filter((b) => b.enabled)
      .map((b) => ({
        type: b.type,
        params: { ...b.params },
      })),
  }));

  // Also include multi-part VoxelEntityAssets behaviors if not already represented
  if (opts.entityAssets && opts.entityAssets.length > 0 && packedEntities.length === 0) {
    for (let i = 0; i < opts.entityAssets.length; i++) {
      const a = opts.entityAssets[i];
      packedEntities.push({
        id: a.id,
        n: a.name,
        t: a.category === 'vehicle' ? 'player' : a.category,
        p: [16, 10, 16],
        ry: 0,
        c: 0xd49a4a,
        beh: a.behaviors
          .filter((b) => b.enabled)
          .map((b) => ({ type: b.type, params: { ...b.params } })),
      });
    }
  }

  // Keep ONLY non-empty pre-transpiled JS code units (zero Scratch SVG/block metadata!)
  const cleanScripts = opts.compiledScratch.filter(
    (s) =>
      s.onStartCode.length > 0 ||
      s.onTickCode.length > 0 ||
      Object.keys(s.onKeyCode).length > 0 ||
      Object.keys(s.onCollideCode).length > 0
  );

  const headerObj: PackedGamePayload = {
    v: 1,
    title: opts.title,
    flags: opts.featureBitmask >>> 0,
    shaders: opts.shaders,
    render: {
      bg: opts.bgHex ?? 0x7ab2e0,
      potato: opts.renderSettings.potatoAutoFps ? 1 : 0,
      ortho: opts.renderSettings.cameraProjection === 'ortho' ? 1 : 0,
      floodFill: opts.renderSettings.terrainFloodFillCollapse ? 1 : 0,
    },
    palette: opts.palette,
    chunks: chunks.map((c) => ({
      cx: c.cx,
      cy: c.cy,
      cz: c.cz,
      sx: c.sx,
      sy: c.sy,
      sz: c.sz,
      len: c.rle.length,
    })),
    entities: packedEntities,
    scripts: cleanScripts,
  };

  const encoder = new TextEncoder();
  const headerBytes = encoder.encode(JSON.stringify(headerObj));

  let totalRleLen = 0;
  for (let i = 0; i < chunks.length; i++) totalRleLen += chunks[i].rle.length;

  const container = new Uint8Array(8 + headerBytes.length + totalRleLen);
  container[0] = MAGIC[0];
  container[1] = MAGIC[1];
  container[2] = MAGIC[2];
  container[3] = MAGIC[3];

  const dv = new DataView(container.buffer);
  dv.setUint32(4, headerBytes.length, true);
  container.set(headerBytes, 8);

  let offset = 8 + headerBytes.length;
  for (let i = 0; i < chunks.length; i++) {
    container.set(chunks[i].rle, offset);
    offset += chunks[i].rle.length;
  }

  const compressedBytes = await compressDeflateRaw(container);

  return {
    rawUncompressedBytes: rawVoxelBytes + headerBytes.length,
    rleBinaryBytes: container.length,
    compressedBytes,
    base64: uint8ToBase64(compressedBytes),
    base64Url: uint8ToBase64Url(compressedBytes),
    chunkCount: chunks.length,
    solidVoxelCount,
  };
}

/**
 * Unpacks a `deflate-raw` compressed `VXPK` binary buffer back into decoded `Uint8Array` chunks
 * and structured `PackedGamePayload` metadata (used for round-trip verification & `#play=` booting).
 */
export async function unpackGameAssetsBinary(compressed: Uint8Array): Promise<{
  payload: PackedGamePayload;
  decodedChunks: Array<{ cx: number; cy: number; cz: number; sx: number; sy: number; sz: number; voxels: Uint8Array }>;
}> {
  const raw = await decompressDeflateRaw(compressed);
  if (
    raw.length < 8 ||
    raw[0] !== MAGIC[0] ||
    raw[1] !== MAGIC[1] ||
    raw[2] !== MAGIC[2] ||
    raw[3] !== MAGIC[3]
  ) {
    throw new Error('Invalid VXPK binary game payload header.');
  }

  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const headerLen = dv.getUint32(4, true);
  if (headerLen === 0 || headerLen > 2 * 1024 * 1024 || 8 + headerLen > raw.length) {
    throw new Error('Invalid VXPK header length.');
  }

  const decoder = new TextDecoder();
  const payload = JSON.parse(
    decoder.decode(raw.subarray(8, 8 + headerLen))
  ) as PackedGamePayload;

  if (!payload || !Array.isArray(payload.chunks) || payload.chunks.length > 256) {
    throw new Error('Invalid VXPK chunk table.');
  }

  const decodedChunks: Array<{
    cx: number;
    cy: number;
    cz: number;
    sx: number;
    sy: number;
    sz: number;
    voxels: Uint8Array;
  }> = [];

  let cursor = 8 + headerLen;
  for (let i = 0; i < payload.chunks.length; i++) {
    const meta = payload.chunks[i];
    if (
      !Number.isInteger(meta.sx) ||
      !Number.isInteger(meta.sy) ||
      !Number.isInteger(meta.sz) ||
      meta.sx < 1 ||
      meta.sx > 64 ||
      meta.sy < 1 ||
      meta.sy > 64 ||
      meta.sz < 1 ||
      meta.sz > 64
    ) {
      throw new Error('Invalid VXPK chunk dimensions.');
    }
    if (!Number.isInteger(meta.len) || meta.len < 0 || cursor + meta.len > raw.length) {
      throw new Error('VXPK chunk RLE slice exceeds payload bounds.');
    }
    const rleSlice = raw.subarray(cursor, cursor + meta.len);
    cursor += meta.len;
    const voxels = decodeVoxelsRLE(rleSlice, meta.sx * meta.sy * meta.sz);
    decodedChunks.push({
      cx: meta.cx,
      cy: meta.cy,
      cz: meta.cz,
      sx: meta.sx,
      sy: meta.sy,
      sz: meta.sz,
      voxels,
    });
  }

  return { payload, decodedChunks };
}

/**
 * Tiny zero-dependency native `DecompressionStream('deflate-raw')` bootstrapper
 * embedded directly into the exported standalone `.html` file!
 */
export const STANDALONE_DECOMPRESSION_BOOTSTRAP = `async function __voxlUnpack(b64){
const bin=atob(b64),u8=new Uint8Array(bin.length);
for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);
const ds=new DecompressionStream('deflate-raw'),w=ds.writable.getWriter();
w.write(u8);w.close();
const raw=new Uint8Array(await new Response(ds.readable).arrayBuffer());
if(raw.length<8||raw[0]!==86||raw[1]!==88||raw[2]!==80||raw[3]!==75)throw new Error('Invalid VXPK header');
const dv=new DataView(raw.buffer),hLen=dv.getUint32(4,true);
if(hLen===0||hLen>2097152||8+hLen>raw.length)throw new Error('Invalid VXPK header size');
const payload=JSON.parse(new TextDecoder().decode(raw.subarray(8,8+hLen)));
if(!payload||!Array.isArray(payload.chunks)||payload.chunks.length>256)throw new Error('Invalid VXPK chunks');
const chunks=[];let off=8+hLen;
for(const m of payload.chunks){
if(m.sx<1||m.sx>64||m.sy<1||m.sy>64||m.sz<1||m.sz>64||m.len<0||off+m.len>raw.length)throw new Error('Invalid VXPK chunk bounds');
const rle=raw.subarray(off,off+m.len);off+=m.len;
const vox=new Uint8Array(m.sx*m.sy*m.sz);let wr=0,i=0;
while(i<rle.length&&wr<vox.length){
const h=rle[i++];
if(h&128)wr=Math.min(vox.length,wr+(h&127));
else if(h&64)vox[wr++]=h&63;
else{const run=h,mat=rle[i++]||0,end=Math.min(vox.length,wr+run);for(let k=wr;k<end;k++)vox[k]=mat;wr=end;}
}
chunks.push({cx:m.cx,cy:m.cy,cz:m.cz,sx:m.sx,sy:m.sy,sz:m.sz,voxels:vox});
}
return {payload,chunks};
}`;
