import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [{
    name: 'release-preview-cache',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        // The local release host serves files as-is and caches its asset directory.
        req.headers['accept-encoding'] = 'identity';
        const path = new URL(req.url, 'http://localhost').pathname;
        res.setHeader('Cache-Control', path.includes('/assets/') && !path.endsWith('.html')
          ? 'public, max-age=31536000, immutable' : 'no-cache');
        next();
      });
    },
  }],
});
