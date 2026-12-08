import { mergeConfig } from 'vite';
import game from '../../../vite.config.ts';

export default mergeConfig(game, {
  build: { rolldownOptions: { input: ['index.html', 'tests/e2e/audio/fixture.html'] } },
});
