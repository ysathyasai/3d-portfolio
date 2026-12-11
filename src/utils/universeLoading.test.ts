import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');

test("portfolio defers WebGL code until a guided or explore view needs it", () => {
  assert.match(app, /import type \{ Interactive3DSelection \} from '\.\/components\/DeveloperUniverseCanvas';/);
  assert.match(app, /lazy\(\(\) =>\s*import\('\.\/components\/DeveloperUniverseCanvas'\)/);
  assert.match(app, /const showUniverse = introDismissed && !quickViewOpen;/);
  assert.match(app, /useState<boolean>\(initialRoute.skipIntro\)/);
});

test("portfolio keeps its canvas mounted after first use and guards load failures", () => {
  assert.match(app, /if \(showUniverse\) setUniverseRequested\(true\)/);
  assert.doesNotMatch(app, /setUniverseRequested\(false\)/);
  assert.match(app, /\(showUniverse \|\| universeRequested\) && \(/);
  assert.match(app, /<UniverseLoadBoundary>[\s\S]*<Suspense[\s\S]*<DeveloperUniverseCanvas/);
  assert.match(app, /The 3D scene could not load/);
});

test("portfolio keeps its welcome and quick dossier outside the lazy canvas", () => {
  const sceneEnd = app.indexOf('</UniverseLoadBoundary>');
  assert.ok(sceneEnd > 0);
  assert.ok(app.indexOf('Skip to Quick Dossier', sceneEnd) > sceneEnd);
  assert.ok(app.indexOf('<RecruiterQuickViewModal', sceneEnd) > sceneEnd);
});
