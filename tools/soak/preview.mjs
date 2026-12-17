import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';

// Each run owns its release bundle and port, including when other tests run concurrently.
export async function startPreview(dsn = '') {
  const outDir = await mkdtemp(join(tmpdir(), 'salt-soak-'));
  try {
    const config = {
      mode: 'production',
      logLevel: 'warn',
      define: {
        'import.meta.env.VITE_ERROR_DSN': JSON.stringify(dsn),
        'import.meta.env.VITE_TEST_HOOKS': '"0"',
      },
      build: { outDir, emptyOutDir: true },
    };
    await build(config);
    const server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } });
    return {
      url: server.resolvedUrls.local[0],
      async close() {
        await server.close();
        await rm(outDir, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await rm(outDir, { recursive: true, force: true });
    throw error;
  }
}
