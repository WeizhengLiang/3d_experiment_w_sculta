import { mergeConfig } from 'vite';
import game from '../../../vite.config.ts';

export default mergeConfig(game, {
  base: '/',
  build: {
    manifest: '.vite/fixture-manifest.json',
    emptyOutDir: false, copyPublicDir: false,
    outDir: 'tests/e2e/loading/.vite/build',
    rolldownOptions: { input: 'tests/e2e/loading/fixture.html' },
  },
});
