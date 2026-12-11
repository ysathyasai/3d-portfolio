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

test('project directory uses a native modal and focuses the directory heading', () => {
  assert.match(drawer, /<dialog\s+ref=\{dialogRef\}\s+aria-labelledby="project-grid-drawer-title"/);
  assert.match(drawer, /id="project-grid-drawer-title"\s+ref=\{titleRef\}\s+tabIndex=\{-1\}/);
  assert.match(drawer, /dialog\.showModal\(\);\s*titleRef\.current\?\.focus\(\{ preventScroll: true \}\);/);
});

test('project directory closes natively before dismissing or handing off', () => {
  assert.match(drawer, /dialogRef\.current\?\.close\(\);\s*next\(\);/);
  assert.match(drawer, /onCancel=\{\(event\) => \{\s*event\.preventDefault\(\);\s*closeThen\(onClose\);/);
  assert.match(drawer, /closeThen\(\(\) => onSelectProject\(proj\)\)/);
  assert.match(drawer, /closeThen\(\(\) => onAnalyzeWithAi\(proj\.title\)\)/);
});
