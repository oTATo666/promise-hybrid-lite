import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const hasJinyanImg = fs.existsSync(path.resolve(__dirname, 'public/jinyan.png'));
const hasXingluoImg = fs.existsSync(path.resolve(__dirname, 'public/xingluo.png'));

export default defineConfig({
  plugins: [react()],
  define: {
    __HAS_JINYAN_IMG__: JSON.stringify(hasJinyanImg),
    __HAS_XINGLUO_IMG__: JSON.stringify(hasXingluoImg),
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
