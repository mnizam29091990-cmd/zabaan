import path from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

function healthEndpointPlugin(): Plugin {
  const handleHealth = (
    req: { method?: string; url?: string },
    res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b: string) => void },
    next: () => void,
  ) => {
    const pathname = (req.url ?? '').split('?')[0];
    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/api/health') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(req.method === 'HEAD' ? '' : JSON.stringify({ status: 'ok' }));
      return;
    }
    next();
  };
  return {
    name: 'zabaan-api-health',
    configureServer(server) {
      server.middlewares.use(handleHealth);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handleHealth);
    },
  };
}

// Replit sets PORT and BASE_PATH for its preview proxy. Everywhere else
// (local machines, Docker) the app needs no environment variables at all.
const onReplit = process.env.REPL_ID !== undefined;
const rawPort = process.env.PORT ?? '3000';
const port = Number(rawPort);

if (!Number.isInteger(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH ?? '/';

// Replit-only dev tooling is loaded lazily and only inside a Replit dev
// session, so production and Docker builds never depend on it.
const replitDevPlugins =
  onReplit && process.env.NODE_ENV !== 'production'
    ? [
        await import('@replit/vite-plugin-runtime-error-modal').then((m) =>
          m.default(),
        ),
        await import('@replit/vite-plugin-cartographer').then((m) =>
          m.cartographer({
            root: path.resolve(import.meta.dirname, '..'),
          }),
        ),
        await import('@replit/vite-plugin-dev-banner').then((m) =>
          m.devBanner(),
        ),
      ]
    : [];

export default defineConfig({
  base: basePath,
  plugins: [healthEndpointPlugin(), react(), tailwindcss(), ...replitDevPlugins],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@assets': path.resolve(
        import.meta.dirname,
        '..',
        '..',
        'attached_assets',
      ),
    },
    dedupe: ['react', 'react-dom'],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist/public'),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: '0.0.0.0',
    allowedHosts: true,
    fs: {
      strict: true,
    },
  },
  preview: {
    port,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
