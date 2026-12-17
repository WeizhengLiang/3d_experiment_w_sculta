import content from './content/strings/en.json' with { type: 'json' };
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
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

/**
 * Rapier's browser build imports its .wasm file as an ES module. Replace that with an init()
 * that fetches the file, like the Node build's (see src/physics/rapier.ts). Vite's own support
 * names all 902 WebAssembly exports in about 70 kB of JavaScript, and its top-level await makes
 * Rolldown split the title bundle into more chunks.
 */
function rapierWasm(): Plugin {
  const load = 'import * as wasm from "./rapier_wasm3d_bg.wasm";';
  const start = '__wbg_set_wasm(wasm);';
  return {
    name: 'rapier-wasm',
    transform: {
      filter: { id: /\/@dimforge\/rapier3d-deterministic\/rapier_wasm3d\.js(?:\?|$)/ },
      async handler(code, id) {
        if (!code.includes(load) || !code.includes(start)) throw new Error('Rapier no longer loads its WebAssembly as expected.');
        const binary = await readFile(new URL('rapier_wasm3d_bg.wasm', pathToFileURL(id.replace(/\?.*/, ''))));
        const imports = WebAssembly.Module.imports(await WebAssembly.compile(binary));
        if (imports.some(({ module }) => module !== './rapier_wasm3d_bg.js')) {
          throw new Error('Rapier\'s WebAssembly imports from an unexpected module.');
        }
        // Name each import. A namespace object would put Rolldown's runtime in one more chunk.
        const names = imports.map(({ name }) => name).join(', ');
        return code
          .replace(load, `import initWasm from "./rapier_wasm3d_bg.wasm?init";\nimport { ${names} } from "./rapier_wasm3d_bg.js";`)
          .replace(start, `export async function init() {\n  __wbg_set_wasm((await initWasm({ "./rapier_wasm3d_bg.js": { ${names} } })).exports);\n}`);
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [preact(), rapierWasm(), reportTitleSize()],
  // A prebundled copy of Rapier's glue would not be the copy that its WebAssembly calls back into.
  optimizeDeps: { exclude: ['@dimforge/rapier3d-deterministic'] },
  define: {
    // Manifest validation needs the keys at boot. The language-specific values
    // travel separately so each player downloads only their chosen case text.
    __CONTENT_STRING_IDS__: JSON.stringify(Object.keys(content)),
    __BUILD_ID__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 12) ?? `local-${Date.now().toString(36)}`),
  },
});
