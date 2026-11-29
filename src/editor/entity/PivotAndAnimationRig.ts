/**
 * PivotAndAnimationRig.ts — Zero-Weight-Paint Pivot Animator & Friendly Joint Pin Handles
 *
 * Evaluates smooth keyframe interpolation across `Idle`, `Walk`, `Jump`, `Attack` clips
 * using pre-allocated `Float32Array` pose buffers (zero per-frame heap allocations).
 * Generates friendly visual Pivot Pin & Axle/Hinge direction handle descriptors
 * (no confusing Unity RGB gimbal spaghetti).
 */

import {
  EntityAnimationClip,
  EntityKeyframeTransform,
  JointAxis,
  JointType,
  VoxelEntityAsset,
  VoxelPart,
} from './VoxelEntityModel';

export interface PivotPinVisualDescriptor {
  partId: string;
  jointType: JointType;
  jointAxis: JointAxis;
  /** World-space position of the pivot pin */
  position: [number, number, number];
  /** Unit vector showing the mechanical axle/hinge rotation axis */
  axisDir: [number, number, number];
  /** Visual accent color hex */
  colorHex: number;
  isSelected: boolean;
}

/**
 * Reusable zero-allocation pose output buffer for up to `maxParts` voxel parts.
 * Stride per part = 6 floats: `[posX, posY, posZ, rotX, rotY, rotZ]`.
 */
export class EntityPoseBuffer {
  public readonly maxParts: number;
  public readonly data: Float32Array;
  public readonly partIndexMap = new Map<string, number>();

  constructor(maxParts = 64) {
    this.maxParts = maxParts;
    this.data = new Float32Array(maxParts * 6);
  }

  public bindEntity(entity: VoxelEntityAsset): void {
    this.partIndexMap.clear();
    this.data.fill(0);
    for (let i = 0; i < entity.parts.length && i < this.maxParts; i++) {
      this.partIndexMap.set(entity.parts[i].id, i);
    }
  }

  public clear(): void {
    this.data.fill(0);
  }

  public getPartOffset(partId: string): number {
    const idx = this.partIndexMap.get(partId);
    return idx === undefined ? -1 : idx * 6;
  }
}

function clampJointAngleRad(part: VoxelPart, rad: number): number {
  if (part.jointType === 'WheelAxle' || part.jointType === 'Fixed') {
    return rad;
  }
  const minRad = (part.minLimit * Math.PI) / 180;
  const maxRad = (part.maxLimit * Math.PI) / 180;
  return Math.max(minRad, Math.min(maxRad, rad));
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Zero-allocation keyframe clip evaluator: writes interpolated `[posX, posY, posZ, rotX, rotY, rotZ]`
 * deltas directly into `outPose.data` for every part in `entity`.
 * Supports smooth auto-tweening (including smooth wrap-around back to Frame 1 when `loop` is on)
 * as well as `stepped` stop-motion mode.
 */
export function evaluateAnimationClipIntoPose(
  entity: VoxelEntityAsset,
  clip: EntityAnimationClip | null,
  frameTime: number,
  outPose: EntityPoseBuffer
): void {
  outPose.clear();
  if (!clip || clip.keyframes.length === 0) return;

  const total = Math.max(1, clip.totalFrames);
  const f = clip.loop
    ? ((frameTime % total) + total) % total
    : Math.max(0, Math.min(total, frameTime));

  const kfs = clip.keyframes;
  let prevKf = kfs[0];
  let nextKf = kfs[kfs.length - 1];
  let rawAlpha = 0;

  if (kfs.length === 1) {
    prevKf = kfs[0];
    nextKf = kfs[0];
    rawAlpha = 0;
  } else if (f >= kfs[kfs.length - 1].frame) {
    prevKf = kfs[kfs.length - 1];
    if (clip.loop && total > prevKf.frame) {
      // Smoothly tween from the last pose card back into Pose 1
      nextKf = kfs[0];
      rawAlpha = (f - prevKf.frame) / Math.max(1e-5, total - prevKf.frame);
    } else {
      nextKf = prevKf;
      rawAlpha = 0;
    }
  } else if (f <= kfs[0].frame) {
    prevKf = kfs[0];
    nextKf = kfs[0];
    rawAlpha = 0;
  } else {
    for (let i = 0; i < kfs.length - 1; i++) {
      if (f >= kfs[i].frame && f <= kfs[i + 1].frame) {
        prevKf = kfs[i];
        nextKf = kfs[i + 1];
        const span = nextKf.frame - prevKf.frame;
        rawAlpha = span > 1e-5 ? (f - prevKf.frame) / span : 0;
        break;
      }
    }
  }

  const alpha = clip.transition === 'stepped' ? 0 : smoothstep(rawAlpha);

  for (let i = 0; i < entity.parts.length; i++) {
    const part = entity.parts[i];
    const base = outPose.getPartOffset(part.id);
    if (base < 0) continue;

    const a = prevKf.parts[part.id];
    const b = nextKf.parts[part.id];
    if (!a && !b) continue;

    const apx = a ? a.pos[0] : 0;
    const apy = a ? a.pos[1] : 0;
    const apz = a ? a.pos[2] : 0;
    const arx = a ? a.rot[0] : 0;
    const ary = a ? a.rot[1] : 0;
    const arz = a ? a.rot[2] : 0;

    const bpx = b ? b.pos[0] : 0;
    const bpy = b ? b.pos[1] : 0;
    const bpz = b ? b.pos[2] : 0;
    const brx = b ? b.rot[0] : 0;
    const bry = b ? b.rot[1] : 0;
    const brz = b ? b.rot[2] : 0;

    outPose.data[base] = apx + (bpx - apx) * alpha;
    outPose.data[base + 1] = apy + (bpy - apy) * alpha;
    outPose.data[base + 2] = apz + (bpz - apz) * alpha;

    let rx = arx + (brx - arx) * alpha;
    let ry = ary + (bry - ary) * alpha;
    let rz = arz + (brz - arz) * alpha;

    if (part.jointAxis === 'X') rx = clampJointAngleRad(part, rx);
    if (part.jointAxis === 'Y') ry = clampJointAngleRad(part, ry);
    if (part.jointAxis === 'Z') rz = clampJointAngleRad(part, rz);

    outPose.data[base + 3] = rx;
    outPose.data[base + 4] = ry;
    outPose.data[base + 5] = rz;
  }
}

/**
 * Inserts or updates a part's keyframe transform at `frame` in `clip`, keeping keyframes sorted.
 */
export function setPartKeyframe(
  clip: EntityAnimationClip,
  frame: number,
  partId: string,
  transform: EntityKeyframeTransform
): void {
  const f = Math.max(0, Math.min(clip.totalFrames, Math.round(frame)));
  let kf = clip.keyframes.find((k) => k.frame === f);
  if (!kf) {
    kf = { frame: f, parts: {} };
    clip.keyframes.push(kf);
    clip.keyframes.sort((a, b) => a.frame - b.frame);
  }
  kf.parts[partId] = {
    rot: [transform.rot[0], transform.rot[1], transform.rot[2]],
    pos: [transform.pos[0], transform.pos[1], transform.pos[2]],
  };
}

export const FLIPBOOK_FRAME_STRIDE = 12;

function cloneKeyframeParts(
  parts: Record<string, EntityKeyframeTransform>
): Record<string, EntityKeyframeTransform> {
  const out: Record<string, EntityKeyframeTransform> = {};
  for (const [pid, tr] of Object.entries(parts)) {
    out[pid] = {
      rot: [tr.rot[0], tr.rot[1], tr.rot[2]],
      pos: [tr.pos[0], tr.pos[1], tr.pos[2]],
    };
  }
  return out;
}

/**
 * Evenly spaces all flipbook pose cards so smooth tweening flows at a steady pace
 * from Frame 1 -> Frame 2 -> ... and loops cleanly back into Frame 1 when `loop` is enabled.
 */
export function rebalanceFlipbookClip(clip: EntityAnimationClip): void {
  if (clip.keyframes.length === 0) {
    clip.keyframes.push({ frame: 0, parts: {} });
  }
  for (let i = 0; i < clip.keyframes.length; i++) {
    clip.keyframes[i].frame = i * FLIPBOOK_FRAME_STRIDE;
  }
  const count = clip.keyframes.length;
  clip.totalFrames = clip.loop
    ? Math.max(FLIPBOOK_FRAME_STRIDE, count * FLIPBOOK_FRAME_STRIDE)
    : Math.max(FLIPBOOK_FRAME_STRIDE, (count - 1) * FLIPBOOK_FRAME_STRIDE);
}

/**
 * Creates a brand-new named flipbook animation clip starting with Frame 1 at the rest pose.
 */
export function createNewAnimationClip(
  name: string,
  entity: VoxelEntityAsset
): EntityAnimationClip {
  const cleanName = name.trim() || `Anim ${entity.animations.length + 1}`;
  const baseId =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'anim';
  let id = baseId;
  let suffix = 2;
  while (entity.animations.some((c) => c.id === id)) {
    id = `${baseId}_${suffix++}`;
  }

  const rootPart = entity.parts[0];
  const startParts: Record<string, EntityKeyframeTransform> = {};
  if (rootPart) {
    startParts[rootPart.id] = { rot: [0, 0, 0], pos: [0, 0, 0] };
  }

  return {
    id,
    name: cleanName,
    fps: 18,
    totalFrames: FLIPBOOK_FRAME_STRIDE,
    loop: true,
    transition: 'smooth',
    keyframes: [{ frame: 0, parts: startParts }],
  };
}

/**
 * Appends a new flipbook pose card cloned from `sourceFrameIdx` (defaults to the last card)
 * so the creator can immediately pose the new frame right over the Onion Skin of the previous frame.
 */
export function addFlipbookPoseFrame(
  clip: EntityAnimationClip,
  sourceFrameIdx?: number
): number {
  const srcIdx =
    sourceFrameIdx !== undefined && sourceFrameIdx >= 0 && sourceFrameIdx < clip.keyframes.length
      ? sourceFrameIdx
      : clip.keyframes.length - 1;
  const src = clip.keyframes[srcIdx];
  const nextParts = src ? cloneKeyframeParts(src.parts) : {};
  clip.keyframes.push({
    frame: clip.keyframes.length * FLIPBOOK_FRAME_STRIDE,
    parts: nextParts,
  });
  rebalanceFlipbookClip(clip);
  return clip.keyframes.length - 1;
}

/**
 * Inserts a duplicate of pose card `frameIdx` right after it.
 */
export function duplicateFlipbookPoseFrame(clip: EntityAnimationClip, frameIdx: number): number {
  const idx = Math.max(0, Math.min(clip.keyframes.length - 1, frameIdx));
  const src = clip.keyframes[idx];
  const copy = {
    frame: 0,
    parts: src ? cloneKeyframeParts(src.parts) : {},
  };
  clip.keyframes.splice(idx + 1, 0, copy);
  rebalanceFlipbookClip(clip);
  return idx + 1;
}

/**
 * Removes pose card `frameIdx` (always preserving at least 1 starting pose).
 */
export function deleteFlipbookPoseFrame(clip: EntityAnimationClip, frameIdx: number): number {
  if (clip.keyframes.length <= 1) return 0;
  const idx = Math.max(0, Math.min(clip.keyframes.length - 1, frameIdx));
  clip.keyframes.splice(idx, 1);
  rebalanceFlipbookClip(clip);
  return Math.max(0, Math.min(clip.keyframes.length - 1, idx));
}

/**
 * Mirrors left/right part poses on pose card `frameIdx` (e.g., `arm_l` <-> `arm_r`, `leg_l` <-> `leg_r`)
 * for instant walk/run opposite-step poses.
 */
export function mirrorFlipbookPoseFrame(
  clip: EntityAnimationClip,
  entity: VoxelEntityAsset,
  frameIdx: number
): void {
  const kf = clip.keyframes[frameIdx];
  if (!kf) return;
  const partIds = new Set(entity.parts.map((p) => p.id));
  const orig = cloneKeyframeParts(kf.parts);
  const swapped = new Set<string>();

  const findCounterpart = (id: string): string | null => {
    const pairs: Array<[RegExp, string]> = [
      [/_l($|_)/, '_r$1'],
      [/_r($|_)/, '_l$1'],
      [/_fl($|_)/, '_fr$1'],
      [/_fr($|_)/, '_fl$1'],
      [/_rl($|_)/, '_rr$1'],
      [/_rr($|_)/, '_rl$1'],
    ];
    for (const [re, rep] of pairs) {
      if (re.test(id)) {
        const cand = id.replace(re, rep);
        if (cand !== id && partIds.has(cand)) return cand;
      }
    }
    return null;
  };

  for (const part of entity.parts) {
    if (swapped.has(part.id)) continue;
    const other = findCounterpart(part.id);
    if (other && !swapped.has(other)) {
      const a = orig[part.id] || { rot: [0, 0, 0], pos: [0, 0, 0] };
      const b = orig[other] || { rot: [0, 0, 0], pos: [0, 0, 0] };
      kf.parts[part.id] = {
        rot: [b.rot[0], -b.rot[1], -b.rot[2]],
        pos: [-b.pos[0], b.pos[1], b.pos[2]],
      };
      kf.parts[other] = {
        rot: [a.rot[0], -a.rot[1], -a.rot[2]],
        pos: [-a.pos[0], a.pos[1], a.pos[2]],
      };
      swapped.add(part.id);
      swapped.add(other);
    } else if (orig[part.id]) {
      const a = orig[part.id];
      kf.parts[part.id] = {
        rot: [a.rot[0], -a.rot[1], -a.rot[2]],
        pos: [-a.pos[0], a.pos[1], a.pos[2]],
      };
    }
  }
}

/**
 * Updates a single part's rotation/position directly on pose card `frameIdx`.
 */
export function setFlipbookFramePartTransform(
  clip: EntityAnimationClip,
  frameIdx: number,
  partId: string,
  transform: EntityKeyframeTransform
): void {
  const kf = clip.keyframes[frameIdx];
  if (!kf) return;
  kf.parts[partId] = {
    rot: [transform.rot[0], transform.rot[1], transform.rot[2]],
    pos: [transform.pos[0], transform.pos[1], transform.pos[2]],
  };
}

/**
 * Returns the exact frame number to display as the Onion Skin ghost behind pose card `activeFrameIdx`.
 */
export function getOnionSkinFrameTime(
  clip: EntityAnimationClip | null,
  activeFrameIdx: number
): number | null {
  if (!clip || clip.keyframes.length < 2) return null;
  if (activeFrameIdx > 0 && activeFrameIdx < clip.keyframes.length) {
    return clip.keyframes[activeFrameIdx - 1].frame;
  }
  if (activeFrameIdx === 0 && clip.loop) {
    return clip.keyframes[clip.keyframes.length - 1].frame;
  }
  return null;
}

/**
 * Computes friendly Pivot Pin & Axle/Hinge direction arrow descriptors for rendering in 3D.
 */
export function buildPivotPinDescriptors(
  entity: VoxelEntityAsset,
  selectedPartId: string
): PivotPinVisualDescriptor[] {
  const out: PivotPinVisualDescriptor[] = [];

  for (let i = 0; i < entity.parts.length; i++) {
    const p = entity.parts[i];
    // Walk parent rest offsets
    let wx = 0;
    let wy = 0;
    let wz = 0;
    let curr: VoxelPart | undefined = p;
    let guard = 0;
    while (curr && guard < 16) {
      wx += curr.offset[0];
      wy += curr.offset[1];
      wz += curr.offset[2];
      curr = curr.parentId ? entity.parts.find((item) => item.id === curr!.parentId) : undefined;
      guard++;
    }

    const axisDir: [number, number, number] =
      p.jointAxis === 'X' ? [1, 0, 0] : p.jointAxis === 'Y' ? [0, 1, 0] : [0, 0, 1];

    let colorHex = 0x94a3b8; // Fixed
    if (p.jointType === 'WheelAxle') colorHex = 0xf59e0b; // Amber axle
    else if (p.jointType === 'Hinge') colorHex = 0x06b6d4; // Cyan hinge
    else if (p.jointType === 'BallPivot') colorHex = 0x10b981; // Emerald ball joint
    else if (p.jointType === 'Slider') colorHex = 0xa855f7; // Violet piston slider

    out.push({
      partId: p.id,
      jointType: p.jointType,
      jointAxis: p.jointAxis,
      position: [wx, wy, wz],
      axisDir,
      colorHex: p.id === selectedPartId ? 0xfbbf24 : colorHex,
      isSelected: p.id === selectedPartId,
    });
  }

  return out;
}

/**
 * Computes a body part's solid voxel center-of-mass vector relative to its pivot (in meters).
 */
export function computePartLocalComVector(part: VoxelPart): [number, number, number] {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let count = 0;
  const { sizeX, sizeY, sizeZ, voxels, pivot, voxelScale } = part;
  for (let z = 0; z < sizeZ; z++) {
    for (let y = 0; y < sizeY; y++) {
      const row = (z * sizeY + y) * sizeX;
      for (let x = 0; x < sizeX; x++) {
        if (voxels[row + x] !== 0) {
          sx += (x + 0.5 - pivot[0]) * voxelScale;
          sy += (y + 0.5 - pivot[1]) * voxelScale;
          sz += (z + 0.5 - pivot[2]) * voxelScale;
          count++;
        }
      }
    }
  }
  if (count === 0) return [0, 0, 0];
  return [sx / count, sy / count, sz / count];
}

function rotateVecByEulerXYZ(
  v: [number, number, number],
  rot: [number, number, number]
): [number, number, number] {
  // Matches Object3D / Three.js Euler('XYZ'): M = Rx * Ry * Rz (apply Rz, then Ry, then Rx)
  let [x, y, z] = v;
  const [rx, ry, rz] = rot;
  if (rz !== 0) {
    const cz = Math.cos(rz);
    const sz = Math.sin(rz);
    const nx = x * cz - y * sz;
    const ny = x * sz + y * cz;
    x = nx;
    y = ny;
  }
  if (ry !== 0) {
    const cy = Math.cos(ry);
    const sy = Math.sin(ry);
    const nx = x * cy + z * sy;
    const nz = -x * sy + z * cy;
    x = nx;
    z = nz;
  }
  if (rx !== 0) {
    const cx = Math.cos(rx);
    const sx = Math.sin(rx);
    const ny = y * cx - z * sx;
    const nz = y * sx + z * cx;
    y = ny;
    z = nz;
  }
  return [x, y, z];
}

function cross3(
  a: [number, number, number],
  b: [number, number, number]
): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize3(v: [number, number, number]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-6) return [0, 0, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}

type Quat4 = [number, number, number, number]; // [x, y, z, w]

function quatMultiply(a: Quat4, b: Quat4): Quat4 {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function quatFromAxisAngle(axis: [number, number, number], angleRad: number): Quat4 {
  const half = angleRad * 0.5;
  const s = Math.sin(half);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(half)];
}

function eulerXYZToQuat(rot: [number, number, number]): Quat4 {
  // Matches Object3D / Three.js Euler('XYZ'): q = qX * qY * qZ
  const cx = Math.cos(rot[0] * 0.5);
  const sx = Math.sin(rot[0] * 0.5);
  const cy = Math.cos(rot[1] * 0.5);
  const sy = Math.sin(rot[1] * 0.5);
  const cz = Math.cos(rot[2] * 0.5);
  const sz = Math.sin(rot[2] * 0.5);
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}

function quatToEulerXYZ(q: Quat4): [number, number, number] {
  // Exact extraction for Euler('XYZ') from unit quaternion
  const [x, y, z, w] = q;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;

  const m11 = 1 - (yy + zz);
  const m12 = xy - wz;
  const m13 = xz + wy;
  const m22 = 1 - (xx + zz);
  const m23 = yz - wx;
  const m32 = yz + wx;
  const m33 = 1 - (xx + yy);

  const ry = Math.asin(Math.max(-1, Math.min(1, m13)));
  let rx = 0;
  let rz = 0;
  if (Math.abs(m13) < 0.9999999) {
    rx = Math.atan2(-m23, m33);
    rz = Math.atan2(-m12, m11);
  } else {
    rx = Math.atan2(m32, m22);
    rz = 0;
  }
  return [rx, ry, rz];
}

/**
 * Computes natural, camera-aligned 3D limb rotation from screen drag deltas (dx, dy)
 * using true world-space quaternion composition (`qNext = qDelta * qBase`) with NO angle clamps:
 * - Dragging UP (dy < 0) ALWAYS lifts/tilts the part UP on screen (even when already tilted!).
 * - Dragging DOWN (dy > 0) ALWAYS lowers/tilts the part DOWN on screen.
 * - Dragging RIGHT (dx > 0) ALWAYS moves/turns the part RIGHT on screen.
 * - Dragging LEFT (dx < 0) ALWAYS moves/turns the part LEFT on screen.
 */
export function computeCameraAlignedPoseDrag(
  part: VoxelPart,
  baseRot: [number, number, number],
  dx: number,
  dy: number,
  camRight: [number, number, number],
  _camUp: [number, number, number],
  sensitivity = 0.014
): [number, number, number] {
  const dRight = dx * sensitivity; // > 0 when dragging mouse RIGHT
  const dUp = -dy * sensitivity; // > 0 when dragging mouse UP

  const rightN = normalize3(camRight);
  const horizRightRaw = normalize3([camRight[0], 0, camRight[2]]);
  const horizRight: [number, number, number] =
    Math.hypot(horizRightRaw[0], horizRightRaw[1], horizRightRaw[2]) > 0.1
      ? horizRightRaw
      : rightN;
  const worldUp: [number, number, number] = [0, 1, 0];

  const localCom = computePartLocalComVector(part);
  const posedCom = rotateVecByEulerXYZ(localCom, baseRot);
  const comLen = Math.hypot(posedCom[0], posedCom[1], posedCom[2]);

  let axisH: [number, number, number];
  let axisV: [number, number, number];

  if (comLen < 0.03 || (part.jointAxis === 'Y' && posedCom[1] / comLen > 0.45)) {
    axisH = worldUp;
    axisV = [-horizRight[0], -horizRight[1], -horizRight[2]];
  } else {
    const r: [number, number, number] = [
      posedCom[0] / comLen,
      posedCom[1] / comLen,
      posedCom[2] / comLen,
    ];

    const rawH = cross3(r, horizRight);
    const lenH = Math.hypot(rawH[0], rawH[1], rawH[2]);
    axisH = lenH > 0.25 ? [rawH[0] / lenH, rawH[1] / lenH, rawH[2] / lenH] : worldUp;

    const rawV = cross3(r, worldUp);
    const lenV = Math.hypot(rawV[0], rawV[1], rawV[2]);
    axisV =
      lenV > 0.25
        ? [rawV[0] / lenV, rawV[1] / lenV, rawV[2] / lenV]
        : [-horizRight[0], -horizRight[1], -horizRight[2]];
  }

  const qBase = eulerXYZToQuat(baseRot);
  const qH = quatFromAxisAngle(axisH, dRight);
  const qV = quatFromAxisAngle(axisV, dUp);
  const qNext = quatMultiply(qV, quatMultiply(qH, qBase));
  return quatToEulerXYZ(qNext);
}

/**
 * Computes unlimited, camera-aligned 3D position translation across all 3 axes (no distance clamp!):
 * - Dragging right moves along +camRight
 * - Dragging up moves along +camUp
 * - Optional depth drag (Shift+Drag) moves along +camForward (forward/back)
 */
export function computeCameraAlignedPositionDrag(
  basePos: [number, number, number],
  dx: number,
  dy: number,
  camRight: [number, number, number],
  camUp: [number, number, number],
  metersPerPixel = 0.005,
  depthDrag = false,
  camForward?: [number, number, number]
): [number, number, number] {
  const rightN = normalize3(camRight);
  const upN = normalize3(camUp);
  const mr = dx * metersPerPixel;
  const mu = -dy * metersPerPixel;

  if (depthDrag) {
    const fwdN = camForward
      ? normalize3(camForward)
      : normalize3(cross3(upN, rightN));
    return [
      basePos[0] + rightN[0] * mr + fwdN[0] * mu,
      basePos[1] + rightN[1] * mr + fwdN[1] * mu,
      basePos[2] + rightN[2] * mr + fwdN[2] * mu,
    ];
  }

  return [
    basePos[0] + rightN[0] * mr + upN[0] * mu,
    basePos[1] + rightN[1] * mr + upN[1] * mu,
    basePos[2] + rightN[2] * mr + upN[2] * mu,
  ];
}

