import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const drawer = readFileSync(new URL('../components/AccessibleProjectGridDrawer.tsx', import.meta.url), 'utf8');

test('project directory category controls wrap and expose the active filter', () => {
  assert.match(drawer, /role="group"\s+aria-label="Project category"\s+className="[^"]*max-w-full flex-wrap/);
  assert.match(drawer, /onClick=\{\(\) => setCategory\(key\)\}\s+aria-pressed=\{category === key\}/);
});

test('project directory announces no matches and clears both filters', () => {
  assert.match(drawer, /role="status"[\s\S]*?No projects match your filters\./);
  assert.match(drawer, /filtered\.length === 0 && \([\s\S]*?setCategory\('all'\);\s+setQuery\(''\);[\s\S]*?Clear filters/);
});
