import { createServer } from 'vite';

// Keep the asset research page independently previewable without changing the game's entry point.
const server = await createServer({
  configFile: 'vite.config.ts',
  server: { host: '0.0.0.0', port: 5174, strictPort: true, allowedHosts: true },
  plugins: [{
    name: 'character-lab-entry',
    configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        if (req.url === '/') { res.statusCode = 302; res.setHeader('Location', '/character-lab.html'); res.end(); }
        else next();
      });
    },
  }],
});
await server.listen();
server.printUrls();
