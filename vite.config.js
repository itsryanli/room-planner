import { rm } from 'node:fs/promises';
import { defineConfig } from 'vite';

export default defineConfig({
  // relative URLs, so the build works at any path, such as https://name.github.io/room-planner/
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  plugins: [
    {
      // public/rooms/local holds private rooms: never ship them
      name: 'leave-out-private-rooms',
      apply: 'build',
      closeBundle: () => rm('dist/rooms/local', { recursive: true, force: true }),
    },
  ],
});
