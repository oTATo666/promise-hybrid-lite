import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolvePublicAvatar(baseName: string): string {
  const candidates = [
    `avatar-${baseName}.png`,
    `avatar-${baseName}.jpg`,
    `avatar-${baseName}.jpeg`,
    `${baseName}.png`,
    `${baseName}.jpg`,
    `${baseName}.jpeg`,
  ];
  for (const fileName of candidates) {
    if (fs.existsSync(path.resolve(__dirname, `public/${fileName}`))) {
      return `/${fileName}`;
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
