/**
 * scripts/build-runtime-slices.ts — Pre-Compiler for Granular Minified Runtime Micro-Chunks
 *
 * Uses `esbuild` (pure dev-time tool, zero runtime deps) to compile `core-math-webgl.ts`
 * and every optional feature slice into a static JSON chunk map at:
 *   `public/runtime-slices/manifest.json`
 *
 * Loaded on-demand ONLY when the user clicks "Export Standalone HTML" or "Share Playable Link".
 */

import fs from 'node:fs';
import path from 'node:path';
import { build, transform } from 'esbuild';
import { buildOptionalSliceSources } from '../src/runtime/slices/optional-slices';

export interface CompiledRuntimeSliceEntry {
  id: string;
  code: string;
  bytes: number;
}

export interface CompiledRuntimeManifestFile {
  version: 1;
  generatedAt: string;
  totalUnprunedBytes: number;
  slices: Record<string, CompiledRuntimeSliceEntry>;
}

export async function compileAllRuntimeSlices(rootDir: string): Promise<CompiledRuntimeManifestFile> {
  const kernelEntry = path.resolve(rootDir, 'src/runtime/slices/core-math-webgl.ts');

  // 1. Bundle & minify Base Kernel (`core-math-webgl`) with strict tree-shaking
  const kernelRes = await build({
    entryPoints: [kernelEntry],
    bundle: true,
    minify: true,
    treeShaking: true,
    format: 'iife',
    target: 'es2022',
    write: false,
  });

  const kernelCode = kernelRes.outputFiles[0].text.trim();
  const slices: Record<string, CompiledRuntimeSliceEntry> = {
    'core-math-webgl': {
      id: 'core-math-webgl',
      code: kernelCode,
      bytes: Buffer.byteLength(kernelCode, 'utf8'),
    },
  };

  // 2. Minify each optional feature slice independently (zero shared-kernel code duplication!)
  const optionalSources = buildOptionalSliceSources();
  for (const [id, rawSrc] of Object.entries(optionalSources)) {
    const min = await transform(rawSrc, {
      loader: 'js',
      minify: true,
      target: 'es2022',
    });
    const code = min.code.trim();
    slices[id] = {
      id,
      code,
      bytes: Buffer.byteLength(code, 'utf8'),
    };
  }

  let totalUnprunedBytes = 0;
  for (const entry of Object.values(slices)) {
    totalUnprunedBytes += entry.bytes;
  }

  const manifest: CompiledRuntimeManifestFile = {
    version: 1,
    generatedAt: new Date().toISOString(),
    totalUnprunedBytes,
    slices,
  };

  const outDir = path.resolve(rootDir, 'public/runtime-slices');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest), 'utf8');

  return manifest;
}

// Execute directly when invoked via `tsx scripts/build-runtime-slices.ts`
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const rootDir = path.resolve(import.meta.dirname, '..');
  compileAllRuntimeSlices(rootDir)
    .then((manifest) => {
      const count = Object.keys(manifest.slices).length;
      const kernelKb = (manifest.slices['core-math-webgl'].bytes / 1024).toFixed(2);
      const totalKb = (manifest.totalUnprunedBytes / 1024).toFixed(2);
      console.log(
        `[voxl-slices] Compiled ${count} runtime micro-slices (Base Kernel: ${kernelKb} KB, Full Unpruned: ${totalKb} KB) -> public/runtime-slices/manifest.json`
      );
    })
    .catch((err) => {
      console.error('[voxl-slices] Failed to compile runtime slices:', err);
      process.exit(1);
    });
}
