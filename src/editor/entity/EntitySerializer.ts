/**
 * EntitySerializer.ts — Ultra-Compact RLE + Base64 Voxel Entity Asset Format
 *
 * Packs multi-part 1-byte `Uint8Array` voxel grids using zero-dependency Run-Length Encoding
 * (RLE `[runLength, materialId]` byte pairs) + Base64 so a ~700-block 4x4 Trophy Truck with
 * articulated pivots, keyframe animations, and behaviors saves into ~2-4 KB of clean JSON!
 */

import {
  EntityAnimationClip,
  EntityBehaviorConfig,
  JointAxis,
  JointType,
  VoxelEntityAsset,
  VoxelGridScale,
  VoxelPart,
} from './VoxelEntityModel';

export interface SerializedVoxelPart {
  id: string;
  n: string;
  p: string | null;
  dim: [number, number, number];
  sc: VoxelGridScale;
  off: [number, number, number];
  piv: [number, number, number];
  rot: [number, number, number];
  jt: JointType;
  ja: JointAxis;
  lim: [number, number];
  /** RLE + Base64 encoded 1-byte Uint8Array voxel grid */
  rle: string;
}

export interface SerializedCompactAnim {
  id: string;
  n: string;
  fps: number;
  tf: number;
  lp: 0 | 1;
  tr?: 'smooth' | 'stepped';
  /** Keyframes as `[frame, { partId: [rx, ry, rz] | [rx, ry, rz, px, py, pz] }]` */
  kf: Array<[number, Record<string, number[]>]>;
}

export interface SerializedVoxelEntityJSON {
  v: 1;
  id: string;
  name: string;
  cat: 'vehicle' | 'character' | 'prop';
  sc: VoxelGridScale;
  parts: SerializedVoxelPart[];
  anims: SerializedCompactAnim[];
  beh: EntityBehaviorConfig[];
}

export interface SerializationMetrics {
  jsonBytes: number;
  rawVoxelBytes: number;
  rleCompressedBytes: number;
  compressionRatio: number;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(triplet >> 18) & 63];
    out += B64_CHARS[(triplet >> 12) & 63];
    out += i + 1 < bytes.length ? B64_CHARS[(triplet >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64_CHARS[triplet & 63] : '=';
  }
  return out;
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;
  const outLen = (clean.length * 3) / 4 - pad;
  const out = new Uint8Array(outLen);

  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? 0 : B64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? 0 : B64_CHARS.indexOf(clean[i + 3]);
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (o < outLen) out[o++] = (triplet >> 16) & 255;
    if (o < outLen) out[o++] = (triplet >> 8) & 255;
    if (o < outLen) out[o++] = triplet & 255;
  }
  return out;
}

/**
 * Ultra-Compact Run-Length Encoder for 1-byte `Uint8Array` voxel grids:
 * - Trailing air (0) voxels are omitted (decoder initializes output to zeros).
 * - `0x80 | runLen` (1 byte): run of `1..127` air voxels.
 * - `0x40 | mat` (1 byte): single voxel of material `1..63`.
 * - `[runLen (1..63), mat]` (2 bytes): run of `2..63` voxels of any material `1..255` (or single voxel >= 64).
 */
export function encodeVoxelsRLE(voxels: Uint8Array): Uint8Array {
  let effectiveLen = voxels.length;
  while (effectiveLen > 0 && voxels[effectiveLen - 1] === 0) {
    effectiveLen--;
  }
  if (effectiveLen === 0) return new Uint8Array(0);

  const out: number[] = [];
  let i = 0;
  while (i < effectiveLen) {
    const mat = voxels[i];
    const maxRun = mat === 0 ? 127 : 63;
    let run = 1;
    while (i + run < effectiveLen && voxels[i + run] === mat && run < maxRun) {
      run++;
    }
    if (mat === 0) {
      out.push(0x80 | run);
    } else if (run === 1 && mat <= 63) {
      out.push(0x40 | mat);
    } else {
      out.push(run, mat);
    }
    i += run;
  }
  return new Uint8Array(out);
}

/**
 * Decodes compact RLE bytes back into a flat `Uint8Array` of exact `expectedLength`.
 */
export function decodeVoxelsRLE(rle: Uint8Array, expectedLength: number): Uint8Array {
  const voxels = new Uint8Array(expectedLength);
  let write = 0;
  let i = 0;
  while (i < rle.length && write < expectedLength) {
    const header = rle[i++];
    if ((header & 0x80) !== 0) {
      const airRun = header & 0x7f;
      write = Math.min(expectedLength, write + airRun);
    } else if ((header & 0x40) !== 0) {
      voxels[write++] = header & 0x3f;
    } else {
      const run = header;
      const mat = i < rle.length ? rle[i++] : 0;
      const end = Math.min(expectedLength, write + run);
      for (let k = write; k < end; k++) {
        voxels[k] = mat;
      }
      write = end;
    }
  }
  return voxels;
}

function r3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * Serializes a complete multi-part `VoxelEntityAsset` (voxels + pivots + animations + behaviors)
 * into an ultra-compact ~2-4 KB JSON string + byte-size compression report.
 */
export function serializeVoxelEntity(entity: VoxelEntityAsset): {
  json: string;
  metrics: SerializationMetrics;
} {
  let rawVoxelBytes = 0;
  let rleCompressedBytes = 0;

  const parts: SerializedVoxelPart[] = entity.parts.map((part) => {
    rawVoxelBytes += part.voxels.length;
    const rle = encodeVoxelsRLE(part.voxels);
    rleCompressedBytes += rle.length;
    return {
      id: part.id,
      n: part.name,
      p: part.parentId,
      dim: [part.sizeX, part.sizeY, part.sizeZ],
      sc: part.voxelScale,
      off: [r3(part.offset[0]), r3(part.offset[1]), r3(part.offset[2])],
      piv: [r3(part.pivot[0]), r3(part.pivot[1]), r3(part.pivot[2])],
      rot: [r3(part.restRotation[0]), r3(part.restRotation[1]), r3(part.restRotation[2])],
      jt: part.jointType,
      ja: part.jointAxis,
      lim: [part.minLimit, part.maxLimit],
      rle: bytesToBase64(rle),
    };
  });

  const anims: SerializedCompactAnim[] = entity.animations.map((clip) => ({
    id: clip.id,
    n: clip.name,
    fps: clip.fps,
    tf: clip.totalFrames,
    lp: clip.loop ? 1 : 0,
    ...(clip.transition === 'stepped' ? { tr: 'stepped' as const } : {}),
    kf: clip.keyframes.map((k) => {
      const pMap: Record<string, number[]> = {};
      for (const [pid, tr] of Object.entries(k.parts)) {
        const hasPos = tr.pos[0] !== 0 || tr.pos[1] !== 0 || tr.pos[2] !== 0;
        pMap[pid] = hasPos
          ? [r3(tr.rot[0]), r3(tr.rot[1]), r3(tr.rot[2]), r3(tr.pos[0]), r3(tr.pos[1]), r3(tr.pos[2])]
          : [r3(tr.rot[0]), r3(tr.rot[1]), r3(tr.rot[2])];
      }
      return [k.frame, pMap];
    }),
  }));

  const payload: SerializedVoxelEntityJSON = {
    v: 1,
    id: entity.id,
    name: entity.name,
    cat: entity.category,
    sc: entity.gridScale,
    parts,
    anims,
    beh: entity.behaviors,
  };

  const json = JSON.stringify(payload);
  return {
    json,
    metrics: {
      jsonBytes: json.length,
      rawVoxelBytes,
      rleCompressedBytes,
      compressionRatio:
        rleCompressedBytes > 0 ? Math.round((rawVoxelBytes / rleCompressedBytes) * 10) / 10 : 1,
    },
  };
}

/**
 * Deserializes a compact RLE + Base64 JSON string back into a live `VoxelEntityAsset`.
 */
export function deserializeVoxelEntity(json: string): VoxelEntityAsset {
  const parsed = JSON.parse(json) as SerializedVoxelEntityJSON;
  if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.parts)) {
    throw new Error('Invalid VOXL Entity JSON format (expected v1 schema).');
  }

  const parts: VoxelPart[] = parsed.parts.map((sp) => {
    const [sizeX, sizeY, sizeZ] = sp.dim;
    const expectedLen = sizeX * sizeY * sizeZ;
    const rleBytes = base64ToBytes(sp.rle);
    const voxels = decodeVoxelsRLE(rleBytes, expectedLen);
    return {
      id: sp.id,
      name: sp.n,
      parentId: sp.p,
      sizeX,
      sizeY,
      sizeZ,
      voxels,
      voxelScale: sp.sc,
      offset: [sp.off[0], sp.off[1], sp.off[2]],
      pivot: [sp.piv[0], sp.piv[1], sp.piv[2]],
      restRotation: [sp.rot[0], sp.rot[1], sp.rot[2]],
      jointType: sp.jt,
      jointAxis: sp.ja,
      minLimit: sp.lim[0],
      maxLimit: sp.lim[1],
      visible: true,
      dirty: true,
    };
  });

  const animations: EntityAnimationClip[] = Array.isArray(parsed.anims)
    ? parsed.anims.map((ca) => ({
        id: ca.id,
        name: ca.n,
        fps: ca.fps,
        totalFrames: ca.tf,
        loop: ca.lp === 1,
        transition: ca.tr === 'stepped' ? 'stepped' : 'smooth',
        keyframes: ca.kf.map(([frame, pMap]) => {
          const kParts: Record<string, { rot: [number, number, number]; pos: [number, number, number] }> = {};
          for (const [pid, arr] of Object.entries(pMap)) {
            kParts[pid] = {
              rot: [arr[0] || 0, arr[1] || 0, arr[2] || 0],
              pos: [arr[3] || 0, arr[4] || 0, arr[5] || 0],
            };
          }
          return { frame, parts: kParts };
        }),
      }))
    : [];

  return {
    id: parsed.id,
    name: parsed.name,
    category: parsed.cat || 'vehicle',
    gridScale: parsed.sc || 0.1,
    parts,
    animations,
    behaviors: Array.isArray(parsed.beh) ? parsed.beh : [],
  };
}
