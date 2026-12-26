import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { STATIC_PAGES } from './src/content/pages';
import { accounts } from './src/config/accounts';

// A unique id per build. The running app compares it with dist/version.json
// (fetched uncached) and reloads itself when a newer build is live.
const version = (() => {
  try { return execSync('git rev-parse --short HEAD').toString().trim() + '-' + Date.now().toString(36); }
  catch { return Date.now().toString(36); }
})();

// Short label shown in Profile, like "Dec 13, 2026 · 36bcf68".
const buildLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + ' · ' + version.split('-')[0];

const versionFile = (): Plugin => ({
  name: 'version-file',
  apply: 'build',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) }); },
});

// The public address of the site, used in SEO tags, robots.txt, sitemap.xml and
// llms.txt. Set SITE_URL (a GitHub repo variable, passed in by deploy.yml) to
// switch to a custom domain; the app itself uses relative paths and runs anywhere.
const siteUrl = (process.env.SITE_URL || 'https://getswipeforge.com/').replace(/\/?$/, '/');

const siteUrlFiles = (): Plugin => {
  let outDir = 'dist';
  return {
    name: 'site-url',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); },
    transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll('%SITE_URL%', siteUrl) },
    closeBundle() {
      for (const f of ['robots.txt', 'sitemap.xml', 'llms.txt']) {
        const p = resolve(outDir, f);
        if (existsSync(p)) writeFileSync(p, readFileSync(p, 'utf8').replaceAll('%SITE_URL%', siteUrl));
      }
      // Public Help, What's New, Terms and About pages, from the same content the app shows (src/content).
      if (existsSync(outDir)) for (const [f, render] of Object.entries(STATIC_PAGES)) writeFileSync(resolve(outDir, f), render(siteUrl));
    },
  };
};

// Built page only (the dev server needs inline scripts): scripts run only from this site's own files
// (plus Cloudflare's person check, once it has a key), so text
// from other people can never run as code. The JSON-LD block is data, not a script, and isn't affected.
const scriptPolicy = (): Plugin => ({
  name: 'script-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy', content: `script-src 'self'${accounts.captcha.siteKey ? ` ${accounts.captcha.host}` : ''}; object-src 'none'; base-uri 'self'; form-action 'self'` } }],
});

// base './' so the build works from GitHub Pages or any subfolder.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version), __BUILD_LABEL__: JSON.stringify(buildLabel) },
  plugins: [react(), versionFile(), siteUrlFiles(), scriptPolicy()],
});
