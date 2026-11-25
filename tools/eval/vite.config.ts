import { defineConfig } from 'vite';
// Builds the browser-side snapshot collector as one ES module (tools/eval/bundle/collect.js).
export default defineConfig({
  build: { lib: { entry: 'tools/eval/browser.ts', formats: ['es'], fileName: () => 'eval.js' }, outDir: 'tools/eval/bundle', emptyOutDir: true, minify: false },
});
