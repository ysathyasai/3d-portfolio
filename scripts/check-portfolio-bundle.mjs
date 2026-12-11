import { readFileSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const MAX_INITIAL_JS_BYTES = 450_000;
const DEFERRED = [
  'src/components/DeveloperUniverseCanvas.tsx',
  'src/components/AiArchitectureLabModal.tsx',
];

export function checkPortfolioBundle(manifest, getSize) {
  if (!manifest['index.html']?.isEntry) throw new Error('Missing portfolio entry');
  const visited = new Set();
  const scripts = new Set();
  function visit(key) {
    if (visited.has(key)) return;
    visited.add(key);
    const record = manifest[key];
    if (!record || typeof record.file !== 'string') throw new Error('Missing manifest file: ' + key);
    if (record.file.endsWith('.js')) scripts.add(record.file);
    for (const imported of record.imports ?? []) visit(imported);
  }
  visit('index.html');

  for (const key of DEFERRED) {
    const record = manifest[key];
    if (!record?.isDynamicEntry || visited.has(key) || scripts.has(record.file)) {
      throw new Error('Expected a deferred chunk outside initial imports: ' + key);
    }
  }
  const initialBytes = [...scripts].reduce((sum, file) => sum + getSize(file), 0);
  if (initialBytes > MAX_INITIAL_JS_BYTES) {
    throw new Error('Initial JavaScript is ' + initialBytes + ' bytes; budget is ' + MAX_INITIAL_JS_BYTES);
  }
  return { initialBytes, initialScripts: scripts.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const dist = resolve('dist');
  const manifest = JSON.parse(readFileSync(resolve(dist, '.vite/manifest.json'), 'utf8'));
  const summary = checkPortfolioBundle(manifest, (file) => {
    const filename = resolve(dist, file);
    if (!filename.startsWith(dist + sep)) throw new Error('Manifest file outside dist');
    return statSync(filename).size;
  });
  console.log('Portfolio initial JS: ' + summary.initialBytes + ' bytes across ' + summary.initialScripts +
    ' script(s); WebGL and AI Lab chunks deferred.');
}
