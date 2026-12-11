import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const canvas = readFileSync(new URL('../components/DeveloperUniverseCanvas.tsx', import.meta.url), 'utf8');

test('WebGL context loss disposes the canvas before switching to the 2D fallback', () => {
  assert.match(canvas, /function handleContextLost\(\) \{\s*if \(disposed\) return;\s*disposeCanvas\(\);\s*setWebglSupported\(false\);/);
  assert.match(canvas, /addEventListener\('webglcontextlost', handleContextLost\);\s*tick\(\);\s*return disposeCanvas;/);
  assert.match(canvas, /data-testid="webgl-fallback"/);
});

test('WebGL cleanup is idempotent and prevents ticks against a disposed renderer', () => {
  assert.match(canvas, /function tick\(\) \{\s*if \(disposed\) return;/);
  assert.match(canvas, /const disposeCanvas = \(\) => \{\s*if \(disposed\) return;\s*disposed = true;/);
  assert.match(canvas, /removeEventListener\('webglcontextlost', handleContextLost\);[\s\S]*?removeEventListener\('resize', handleResize\);[\s\S]*?renderer\.dispose\(\);\s*renderer\.domElement\.remove\(\);/);
});
