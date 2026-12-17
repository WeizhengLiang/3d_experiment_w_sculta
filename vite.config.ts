import content from './content/strings/en.json' with { type: 'json' };
import { gzipSync } from 'node:zlib';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

function reportTitleSize(): Plugin {
  return {
    name: 'title-js-size',
    enforce: 'post',
    writeBundle(_, bundle) {
      const visited = new Set<string>();
      let bytes = 0;
      let compressed = 0;
      function count(file: string) {
        const chunk = bundle[file];
        if (visited.has(file) || chunk?.type !== 'chunk') return;
        visited.add(file);
        if (chunk.moduleIds.some(id => /node_modules\/(?:@dimforge\/rapier[^/]*|tone)\//.test(id))) {
          throw new Error('Rapier and Tone.js must load after the title via dynamic import.');
        }
        bytes += Buffer.byteLength(chunk.code);
        compressed += gzipSync(chunk.code).length;
        chunk.imports.forEach(count);
      }
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && chunk.isEntry) count(chunk.fileName);
      }
      console.info(`First-load JavaScript: ${(bytes / 1000).toFixed(1)} kB (${(compressed / 1000).toFixed(1)} kB gzip)`);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [preact(), reportTitleSize()],
  define: {
    // Manifest validation needs the keys at boot. The language-specific values
    // travel separately so each player downloads only their chosen case text.
    __CONTENT_STRING_IDS__: JSON.stringify(Object.keys(content)),
    __BUILD_ID__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 12) ?? `local-${Date.now().toString(36)}`),
  },
});
