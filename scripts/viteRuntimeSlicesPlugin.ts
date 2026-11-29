/**
 * scripts/viteRuntimeSlicesPlugin.ts — Vite / Rollup Build Plugin for Granular Runtime Slices
 *
 * Ensures `public/runtime-slices/manifest.json` is automatically compiled during `vite build`
 * (and ready during `vite dev`) so the client-side browser exporter always fetches fresh,
 * tree-shaken micro-chunks with zero backend server!
 */

import path from 'node:path';
import type { Plugin } from 'vite';
import { compileAllRuntimeSlices } from './build-runtime-slices';

export function voxlRuntimeSlicesPlugin(): Plugin {
  let rootDir = process.cwd();
  return {
    name: 'voxl-runtime-slices-plugin',
    configResolved(config) {
      rootDir = config.root || path.resolve(import.meta.dirname, '..');
    },
    async buildStart() {
      await compileAllRuntimeSlices(rootDir);
    },
  };
}
