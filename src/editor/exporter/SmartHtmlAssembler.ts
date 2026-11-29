/**
 * SmartHtmlAssembler.ts — Single-File Offline HTML Generator & Serverless `#play=...` URL Codec
 *
 * Mode A (`Export .html`):
 *   Assembles a 100% self-contained, zero-dependency, offline-playable `.html` document
 *   containing full-bleed `<canvas>`, touch & keyboard lock, Anti-Freeze Guard, ONLY the
 *   pruned runtime JS slices, and the `deflate-raw` compressed binary game payload.
 *
 * Mode B (`Share Playable Link`):
 *   If compressed payload + 4-byte feature mask is `< 24 KB`, encodes everything directly
 *   into a serverless `#play=<base64url>` URL hash that boots straight into the standalone
 *   lightweight player without loading the editor UI!
 */

import {
  base64ToUint8,
  PackedBinaryBundle,
  STANDALONE_DECOMPRESSION_BOOTSTRAP,
  uint8ToBase64,
  uint8ToBase64Url,
  unpackGameAssetsBinary,
} from './BinaryAssetPacker';
import {
  FeatureFlag,
  PostFxShaderId,
  RequiredFeatureSet,
  RuntimeSliceId,
} from './FeatureDependencyScanner';
import {
  computeExportSizeBreakdown,
  ExportSizeBreakdown,
  loadRuntimeSliceManifest,
  resolveRequiredSlices,
  RuntimeSliceManifest,
} from './ModularRuntimeManifest';

export const PLAYABLE_HASH_LIMIT_BYTES = 24 * 1024; // 24 KB strict URL budget

export interface StandaloneHtmlResult {
  html: string;
  fileName: string;
  breakdown: ExportSizeBreakdown;
  includedSliceIds: RuntimeSliceId[];
}

export interface ShareableUrlHashResult {
  eligible: boolean;
  payloadBytes: number;
  limitBytes: number;
  urlHash: string;
  fullUrl: string;
}

function escapeHtmlTitle(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeFileSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'voxl-game'
  );
}

/**
 * Mode A: Assembles a single, zero-dependency, offline-playable `.html` file containing
 * ONLY the pruned runtime slices + compressed binary voxel payload + native `DecompressionStream`.
 */
export function assembleStandaloneHtml(opts: {
  title: string;
  featureSet: RequiredFeatureSet;
  manifest: RuntimeSliceManifest;
  bundle: PackedBinaryBundle;
}): StandaloneHtmlResult {
  const resolved = resolveRequiredSlices(opts.featureSet, opts.manifest);
  const prunedRuntimeJs = resolved
    .map((s) => s.code)
    .join('\n')
    .replace(/<\/script/gi, '<\\/script');
  const safeTitle = escapeHtmlTitle(opts.title);

  const htmlPrefix = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<title>${safeTitle}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0;-webkit-user-select:none;user-select:none}
html,body{width:100%;height:100%;overflow:hidden;background:#121417;font-family:system-ui,-apple-system,sans-serif;touch-action:none}
#voxl-canvas{display:block;width:100vw;height:100vh}
#voxl-hud-banner{position:fixed;top:12px;left:50%;transform:translateX(-50%);padding:6px 14px;background:rgba(18,20,23,.88);border:1px solid #2a2f3a;border-radius:6px;color:#fde68a;font:600 12px/1.3 ui-monospace,monospace;pointer-events:none;z-index:10;white-space:nowrap}
#voxl-touch-pad{position:fixed;bottom:16px;left:16px;right:16px;display:none;justify-content:space-between;pointer-events:none;z-index:12}
.vx-tbtn{pointer-events:auto;width:54px;height:54px;border-radius:8px;border:1px solid #2a2f3a;background:rgba(24,27,32,.86);color:#f59e0b;font:800 12px ui-monospace,monospace}
@media(pointer:coarse){#voxl-touch-pad{display:flex}}
</style>
</head>
<body>
<canvas id="voxl-canvas"></canvas>
<div id="voxl-hud-banner">Booting ${safeTitle}...</div>
<div id="voxl-touch-pad">
  <div style="display:flex;gap:8px">
    <button class="vx-tbtn" data-k="a">L</button>
    <button class="vx-tbtn" data-k="w">FWD</button>
    <button class="vx-tbtn" data-k="s">REV</button>
    <button class="vx-tbtn" data-k="d">R</button>
  </div>
  <div style="display:flex;gap:8px">
    <button class="vx-tbtn" data-k=" ">JMP</button>
    <button class="vx-tbtn" data-k="e">TNT</button>
  </div>
</div>
<script id="voxl-payload" type="application/octet-stream">${opts.bundle.base64}</script>
<script>
`;

  const htmlSuffix = `
${STANDALONE_DECOMPRESSION_BOOTSTRAP}
(async()=>{
try{
const b64=document.getElementById('voxl-payload').textContent.trim();
const {payload,chunks}=await __voxlUnpack(b64);
document.querySelectorAll('.vx-tbtn').forEach(b=>{
const k=b.getAttribute('data-k');
b.addEventListener('pointerdown',e=>{e.preventDefault();window.__VOXL_KERNEL__?.keys.add(k)});
b.addEventListener('pointerup',e=>{e.preventDefault();window.__VOXL_KERNEL__?.keys.delete(k)});
});
window.__VOXL_KERNEL__.boot(payload,chunks);
}catch(err){
document.getElementById('voxl-hud-banner').textContent='Boot Error: '+err.message;
}
})();
</script>
</body>
</html>`;

  const html = htmlPrefix + prunedRuntimeJs + htmlSuffix;
  const htmlWrapperBytes =
    htmlPrefix.length - opts.bundle.base64.length + htmlSuffix.length;

  const breakdown = computeExportSizeBreakdown({
    featureSet: opts.featureSet,
    resolvedSlices: resolved,
    compressedPayloadBytes: opts.bundle.compressedBytes.length,
    htmlWrapperBytes,
    rawUncompressedAssetsBytes: opts.bundle.rawUncompressedBytes,
  });

  return {
    html,
    fileName: `${safeFileSlug(opts.title)}.html`,
    breakdown,
    includedSliceIds: resolved.map((s) => s.id),
  };
}

/**
 * Mode B: Encodes `[version=1, flagsUint32LE (4 bytes), ...compressedPayloadBytes]` into a
 * compact serverless `#play=<base64url>` URL hash when total size is `< 24 KB`.
 */
export function buildShareableUrlHash(
  featureBitmask: number,
  bundle: PackedBinaryBundle,
  baseOriginHref?: string
): ShareableUrlHashResult {
  const frame = new Uint8Array(5 + bundle.compressedBytes.length);
  frame[0] = 1;
  const dv = new DataView(frame.buffer);
  dv.setUint32(1, featureBitmask >>> 0, true);
  frame.set(bundle.compressedBytes, 5);

  const encoded = uint8ToBase64Url(frame);
  const urlHash = `#play=${encoded}`;
  const eligible = frame.length < PLAYABLE_HASH_LIMIT_BYTES;
  const cleanOrigin = (
    baseOriginHref || (typeof window !== 'undefined' ? window.location.href.split('#')[0] : '')
  ).split('#')[0];

  return {
    eligible,
    payloadBytes: frame.length,
    limitBytes: PLAYABLE_HASH_LIMIT_BYTES,
    urlHash,
    fullUrl: `${cleanOrigin}${urlHash}`,
  };
}

/**
 * Decodes a `#play=<base64url>` hash back into its `featureBitmask` and compressed binary payload.
 */
export function decodeShareableUrlHash(hash: string): {
  version: number;
  featureBitmask: number;
  compressedBytes: Uint8Array;
} | null {
  const idx = hash.indexOf('#play=');
  if (idx < 0) return null;
  const b64 = hash.slice(idx + 6).trim();
  if (!b64) return null;

  const frame = base64ToUint8(b64);
  if (frame.length < 6 || frame[0] !== 1) return null;

  const dv = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  const featureBitmask = dv.getUint32(1, true);
  const compressedBytes = frame.subarray(5);
  return { version: frame[0], featureBitmask, compressedBytes };
}

/**
 * Maps a decoded 32-bit `FeatureFlag` bitmask + active shader list back into exact slice IDs
 * so the serverless `#play=...` player loads ONLY the pruned micro-slices!
 */
export function sliceIdsFromBitmask(
  bitmask: number,
  shaders: PostFxShaderId[]
): RuntimeSliceId[] {
  const ids: RuntimeSliceId[] = ['core-math-webgl'];
  if (bitmask & FeatureFlag.WEBGPU_BACKEND) ids.push('webgpu-backend');
  if (bitmask & FeatureFlag.ORTHO_CAMERA) ids.push('ortho-camera');
  if (bitmask & FeatureFlag.LIGHTS_EXTENDED) ids.push('lights-extended');
  if (bitmask & FeatureFlag.POTATO_SHADER) ids.push('potato-shader');
  if (bitmask & FeatureFlag.POSTFX_COMPOSER) ids.push('postfx-composer');
  for (let i = 0; i < shaders.length; i++) {
    ids.push(`postfx-${shaders[i]}`);
  }
  if (bitmask & FeatureFlag.DDA_RAYCAST) ids.push('dda-raycast');
  if (bitmask & FeatureFlag.TERRAIN_FLOODFILL) ids.push('terrain-floodfill');
  if (bitmask & FeatureFlag.INSTANCED_DEBRIS) ids.push('instanced-debris');
  if (bitmask & FeatureFlag.BEHAVIOR_CHARACTER) ids.push('behavior-character');
  if (bitmask & FeatureFlag.BEHAVIOR_VEHICLE) ids.push('behavior-vehicle');
  if (bitmask & FeatureFlag.BEHAVIOR_BUOYANCY) ids.push('behavior-buoyancy');
  if (bitmask & FeatureFlag.BEHAVIOR_THRUSTER) ids.push('behavior-thruster');
  if (bitmask & FeatureFlag.BEHAVIOR_PATROL) ids.push('behavior-patrol');
  if (bitmask & FeatureFlag.BEHAVIOR_COLLECTIBLE) ids.push('behavior-collectible');
  if (bitmask & FeatureFlag.BEHAVIOR_DESTRUCTIBLE) ids.push('behavior-destructible');
  if (bitmask & FeatureFlag.SCRATCH_JIT_RUNTIME) ids.push('scratch-jit-runtime');
  return ids;
}

/**
 * Lightweight Serverless `#play=...` Player Bootloader!
 * Called at the very top of `src/main.ts` before mounting the editor — if the URL contains
 * `#play=...`, boots ONLY the pruned game slices inside a sandboxed `<iframe sandbox="allow-scripts">`
 * (opaque origin, isolated from Studio localStorage/DOM) without loading the editor UI!
 */
export function bootPlayableHashIfPresent(root: HTMLElement): boolean {
  if (typeof window === 'undefined') return false;
  const decoded = decodeShareableUrlHash(window.location.hash);
  if (!decoded) return false;

  root.innerHTML = `
    <div style="position:fixed;inset:0;background:#121417;overflow:hidden;">
      <iframe
        id="voxl-sandbox-player"
        sandbox="allow-scripts"
        title="VOXL Standalone Player"
        style="display:block;width:100vw;height:100vh;border:0;background:#121417;"
      ></iframe>
      <div id="voxl-hud-banner" style="position:fixed;top:12px;left:50%;transform:translateX(-50%);padding:6px 14px;background:rgba(18,20,23,.9);border:1px solid #2a2f3a;border-radius:6px;color:#fde68a;font:600 12px/1.3 ui-monospace,monospace;pointer-events:none;z-index:10;">
        Unpacking serverless #play= voxel game...
      </div>
      <button type="button" id="voxl-exit-hash-player" style="position:fixed;top:12px;right:14px;padding:6px 12px;background:#181b20;border:1px solid #f59e0b;border-radius:5px;color:#f59e0b;font:700 11px ui-monospace,monospace;cursor:pointer;z-index:15;">
        Open in VOXL Studio
      </button>
    </div>
  `;

  document.getElementById('voxl-exit-hash-player')?.addEventListener('click', () => {
    window.location.hash = '';
    window.location.reload();
  });

  (async () => {
    try {
      const [{ payload }, manifest] = await Promise.all([
        unpackGameAssetsBinary(decoded.compressedBytes),
        loadRuntimeSliceManifest(),
      ]);

      const neededSlices = sliceIdsFromBitmask(decoded.featureBitmask, payload.shaders || []);
      const assembled = assembleStandaloneHtml({
        title: payload.title || 'Voxl Game',
        featureSet: {
          bitmask: decoded.featureBitmask,
          slices: neededSlices,
          shaders: payload.shaders || [],
          audit: [],
        },
        manifest,
        bundle: {
          rawUncompressedBytes: decoded.compressedBytes.length,
          rleBinaryBytes: decoded.compressedBytes.length,
          compressedBytes: decoded.compressedBytes,
          base64: uint8ToBase64(decoded.compressedBytes),
          base64Url: uint8ToBase64Url(decoded.compressedBytes),
          chunkCount: payload.chunks.length,
          solidVoxelCount: 0,
        },
      });

      const iframe = document.getElementById('voxl-sandbox-player') as HTMLIFrameElement | null;
      const banner = document.getElementById('voxl-hud-banner');
      if (iframe) {
        iframe.srcdoc = assembled.html;
      }
      if (banner) {
        banner.remove();
      }
    } catch (err) {
      const banner = document.getElementById('voxl-hud-banner');
      if (banner) {
        banner.textContent = `Serverless Player Error: ${(err as Error).message}`;
      }
    }
  })();

  return true;
}
