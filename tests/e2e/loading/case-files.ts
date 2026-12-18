import { readFileSync, statSync } from 'node:fs';
import { expect } from '@playwright/test';
import type { Manifest } from 'vite';
import firstCase from '../../../content/cases/case1.json' with { type: 'json' };
import diorama from '../../../content/dioramas/pump-house.json' with { type: 'json' };

const out = 'tests/e2e/loading/.vite/build';
export const track = new URL(firstCase.storm.trackUrl, 'http://localhost/').pathname;

export function byteSize(path: string) {
  return statSync(out + path).size;
}

export function caseFiles(target: 'release' | 'fixture') {
  const name = target === 'release' ? 'manifest' : 'fixture-manifest';
  const build: Manifest = JSON.parse(readFileSync(`${out}/.vite/${name}.json`, 'utf8'));
  const manifestPath = build[`content/dioramas/${diorama.id}.json`].file;
  const data = new Set(['/' + manifestPath, track]);
  for (const model of diorama.models) {
    for (const url of [model.url, model.breakable?.piecesUrl]) {
      if (url && !url.startsWith('data:')) data.add(new URL(url, 'http://localhost/').pathname);
    }
  }

  function importsOf(roots: string[]) {
    const files = new Set<string>();
    function visit(key: string) {
      if (files.has(key)) return;
      files.add(key);
      build[key].imports?.forEach(visit);
    }
    roots.forEach(visit);
    return files;
  }
  const boot = importsOf(Object.keys(build).filter(key => build[key].isEntry));
  const roots = ['src/physics/rapier.ts', 'src/scene/load-models.ts', 'src/case/lib/catalog.ts', 'src/audio/score.ts'];
  const caseModules = roots.flatMap(root => {
    const keys = Object.keys(build).filter(key => key.startsWith(root));
    expect(keys, root).not.toHaveLength(0);
    return keys;
  });
  // Rapier's chunk fetches its WebAssembly as a separate file.
  const scripts = [...importsOf(caseModules)].filter(key => !boot.has(key)).flatMap(key =>
    [build[key].file, ...(build[key].assets ?? []).filter(file => file.endsWith('.wasm'))].map(file => '/' + file));
  expect(scripts.filter(path => path.endsWith('.wasm'))).toHaveLength(1);
  return { data: [...data], scripts };
}
