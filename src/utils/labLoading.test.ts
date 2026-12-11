import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');

test("AI lab code is dynamically loaded only after the first opening", () => {
  assert.doesNotMatch(app, /import\s+\{\s*AiArchitectureLabModal\s*\}\s+from/);
  assert.match(app, /lazy\(\(\) =>\s*import\('\.\/components\/AiArchitectureLabModal'\)/);
  assert.match(app, /aiLabRequested && \(/);
  const open = app.slice(app.indexOf('const handleOpenAiLab'), app.indexOf('const handleCycleQuality'));
  assert.match(open, /setAiLabRequested\(true\)/);
  assert.match(open, /setAiLabOpen\(true\)/);
});

test("AI lab loading can be canceled without resetting later modal state", () => {
  assert.match(app, /fallback=\{aiLabOpen \? \(/);
  assert.match(app, /role="status">Loading AI Architecture Lab/);
  assert.match(app, /onClick=\{\(\) => setAiLabOpen\(false\)\}/);
  assert.match(app, /isOpen=\{aiLabOpen\}/);
  assert.match(app, /<AiLabLoadBoundary isOpen=\{aiLabOpen\}/);
  assert.match(app, /Refresh the page to try again/);
  assert.doesNotMatch(app, /setAiLabRequested\(false\)/);
});
