import { resolve } from 'node:path';
// Builds trace.ts as one browser module. The app's store is stubbed out, so nothing here can touch saved decks, accounts or logs.
export default {
  publicDir: false,
  plugins: [{ name: 'no-store', enforce: 'pre', resolveId: (id: string) => (/state\/(store|account)$|supabase/.test(id) ? '\0stub' : undefined), load: (id: string) => (id === '\0stub' ? 'export const useStore = () => ({}); export const useDeck = () => undefined; export const createClient = () => ({}); export default {};' : undefined) }],
  build: { lib: { entry: resolve(__dirname, 'trace.ts'), formats: ['es'], fileName: () => 'trace.js' }, outDir: resolve(__dirname, 'trace-bundle'), emptyOutDir: true, minify: true, rollupOptions: { output: { inlineDynamicImports: true } } },
};
