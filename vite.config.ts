import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  // The optional studio server opens directly to the viewer; normal game servers are unchanged.
  plugins: mode === 'studio' ? [{
    name: 'studio-home',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url === '/' || req.url?.startsWith('/?')) req.url = '/asset-studio.html' + req.url.slice(1);
        next();
      });
    },
  }] : [],
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 850,
    rollupOptions: {
      input: { main: 'index.html', characterLab: 'character-lab.html', assetStudio: 'asset-studio.html' },
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
}));
