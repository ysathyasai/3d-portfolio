import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const modal = readFileSync(new URL('../components/ProjectDetailModal.tsx', import.meta.url), 'utf8');

test('project details use a labelled native modal with a focusable heading', () => {
  assert.match(modal, /<dialog\s+ref=\{dialogRef\}\s+aria-labelledby="project-modal-title"/);
  assert.match(modal, /id="project-modal-title"\s+ref=\{titleRef\}\s+tabIndex=\{-1\}/);
  assert.match(modal, /dialog\.showModal\(\);\s*titleRef\.current\?\.focus\(\{ preventScroll: true \}\);\s*return \(\) => dialog\.close\(\);/);
  assert.match(modal, /\}, \[isOpen\]\);/);
});

test('project details route native cancel and only backdrop clicks to close', () => {
  assert.match(modal, /onCancel=\{\(event\) => \{\s*event\.preventDefault\(\);\s*dismiss\(\);/);
  assert.match(modal, /if \(event\.target === event\.currentTarget\) dismiss\(\);/);
  assert.match(modal, /const dismiss = \(\) => \{\s*[^\n]*\n\s*dialogRef\.current\?\.close\(\);\s*onClose\(\);/);
  assert.doesNotMatch(modal, /window\.addEventListener\('keydown'/);
});
