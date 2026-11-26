import { defineConfig } from 'vite';
// Builds the theme audit as one ES module (tools/audit/bundle/audit.js) to import in a browser tab.
export default defineConfig({
  build: { lib: { entry: 'tools/audit/themes.ts', formats: ['es'], fileName: () => 'audit.js' }, outDir: 'tools/audit/bundle', emptyOutDir: true, minify: false },
});
