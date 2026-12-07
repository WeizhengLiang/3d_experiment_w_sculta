import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

test('release files contain no test hook', async () => {
  const entries = await readdir('dist', { recursive: true, withFileTypes: true });
  assert.ok(entries.some(entry => entry.name === 'index.html'));
  assert.ok(entries.some(entry => entry.name.endsWith('.js')));
  for (const entry of entries.filter(entry => entry.isFile())) {
    const path = join(entry.parentPath, entry.name);
    assert.ok(!(await readFile(path)).includes('__salt'), path);
  }
});
