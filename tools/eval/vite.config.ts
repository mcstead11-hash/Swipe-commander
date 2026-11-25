import { defineConfig } from 'vite';
// Builds the browser-side snapshot collector as one ES module (tools/eval/dist/collect.js).
export default defineConfig({
  build: { lib: { entry: 'tools/eval/collect.ts', formats: ['es'], fileName: () => 'collect.js' }, outDir: 'tools/eval/dist', emptyOutDir: true, minify: false },
});
