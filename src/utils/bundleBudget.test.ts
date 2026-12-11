import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPortfolioBundle } from '../../scripts/check-portfolio-bundle.mjs';

const webgl = 'src/components/DeveloperUniverseCanvas.tsx';
const lab = 'src/components/AiArchitectureLabModal.tsx';
function fixture() {
  return {
    'index.html': { file: 'assets/main.js', isEntry: true, imports: ['vendor', 'lib'], dynamicImports: [webgl, lab] },
    vendor: { file: 'assets/vendor.js', imports: ['lib'] },
    lib: { file: 'assets/lib.js', imports: [] as string[] },
    [webgl]: { file: 'assets/webgl.js', isDynamicEntry: true },
    [lab]: { file: 'assets/lab.js', isDynamicEntry: true },
  };
}
test("bundle budget includes static imports only and counts each script once", () => {
  const read: string[] = [];
  const result = checkPortfolioBundle(fixture(), (file: string) => { read.push(file); return 100; });
  assert.deepEqual(result, { initialBytes: 300, initialScripts: 3 });
  assert.deepEqual(read.sort(), ['assets/lib.js', 'assets/main.js', 'assets/vendor.js']);
});
test("bundle budget rejects WebGL and AI Lab if pulled into initial imports", () => {
  for (const key of [webgl, lab]) {
    const manifest = fixture();
    manifest.lib.imports = [key];
    assert.throws(() => checkPortfolioBundle(manifest, () => 100), /Expected a deferred chunk/);
  }
});
test("bundle budget rejects an entry above the byte limit", () => {
  assert.deepEqual(checkPortfolioBundle(fixture(), () => 150_000), { initialBytes: 450_000, initialScripts: 3 });
  assert.throws(() => checkPortfolioBundle(fixture(), () => 150_001), /budget is 450000/);
});
