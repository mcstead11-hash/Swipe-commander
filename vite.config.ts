import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build works from GitHub Pages or any subfolder.
export default defineConfig({ base: './', plugins: [react()] });
