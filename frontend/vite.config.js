import { defineConfig } from 'vite';

const api = {
  target: process.env.BILLETTERIE_API_URL ?? 'http://localhost:8080',
  rewrite: (path) => path.replace(/^\/api/, ''),
};

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/api/assistant': { target: process.env.BILLETTERIE_API_URL ?? 'http://localhost:8080' },
      '/api/concerts': api,
      '/api/artistes': api,
      '/api/videos': api,
      '/api/achats': api,
      '/api/auth': api,
      '/api/admin': api,
      '/api/favoris': api,
      '/api/notifications': api,
    },
  },
});
