import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolvePublicAvatar(baseName: string): string {
  for (const ext of ['png', 'jpg', 'jpeg']) {
    const candidate = path.resolve(__dirname, `public/${baseName}.${ext}`);
    if (fs.existsSync(candidate)) {
      return `/${baseName}.${ext}`;
    }
  }
  return '';
}

const jinyanAvatarUrl = resolvePublicAvatar('jinyan');
const xingluoAvatarUrl = resolvePublicAvatar('xingluo');

export default defineConfig({
  plugins: [react()],
  define: {
    __JINYAN_AVATAR_URL__: JSON.stringify(jinyanAvatarUrl),
    __XINGLUO_AVATAR_URL__: JSON.stringify(xingluoAvatarUrl),
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
