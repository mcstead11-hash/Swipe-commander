import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';

// A unique id per build. The running app compares it with dist/version.json
// (fetched uncached) and reloads itself when a newer build is live.
const version = (() => {
  try { return execSync('git rev-parse --short HEAD').toString().trim() + '-' + Date.now().toString(36); }
  catch { return Date.now().toString(36); }
})();

const versionFile = (): Plugin => ({
  name: 'version-file',
  apply: 'build',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) }); },
});

// base './' so the build works from GitHub Pages or any subfolder.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react(), versionFile()],
});
