import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The single-file plugin inlines all JS/CSS into dist/index.html,
// so the built app opens with a double click (file://), no server needed.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
});
