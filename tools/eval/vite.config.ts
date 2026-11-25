import { defineConfig } from 'vite';
// Builds the browser-side snapshot collector as one ES module (tools/eval/bundle/collect.js).
export default defineConfig({
  build: { lib: { entry: 'tools/eval/collect.ts', formats: ['es'], fileName: () => 'collect.js' }, outDir: 'tools/eval/bundle', emptyOutDir: true, minify: false },
});
