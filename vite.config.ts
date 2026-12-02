import path from 'path';
import { defineConfig } from 'vite';
import { voxlRuntimeSlicesPlugin } from './scripts/viteRuntimeSlicesPlugin';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [voxlRuntimeSlicesPlugin()],
    resolve: {
      alias: [
        {
          find: '@',
          replacement: path.resolve(import.meta.dirname, '.'),
        },
        {
          find: '@voxl',
          replacement: path.resolve(import.meta.dirname, 'src/engine/index.ts'),
        },
        {
          find: /^three$/,
          replacement: path.resolve(import.meta.dirname, 'src/engine/index.ts'),
        },
      ],
    },
    worker: {
      format: 'es' as const,
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      strictPort: true,
      allowedHosts: true as const,
      cors: true,
      hmr: process.env.DISABLE_HMR === 'true' ? (false as const) : { clientPort: 443 },
      ws: process.env.DISABLE_HMR === 'true' ? (false as const) : undefined,
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      warmup: {
        clientFiles: ['./src/main.ts', './src/app/VoxlWorkbench.ts', './src/index.css'],
      },
    },
    preview: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
    },
  };
});
