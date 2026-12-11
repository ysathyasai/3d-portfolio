import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const icon = readFileSync(new URL('../../public/favicon.ico', import.meta.url));
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

test('portfolio favicon is a compact ICO with correctly sized PNG frames', () => {
  assert.ok(icon.length <= 16 * 1024, `favicon grew to ${icon.length} bytes`);
  assert.equal(icon.readUInt16LE(0), 0);
  assert.equal(icon.readUInt16LE(2), 1);

  const sizes = [16, 32, 48, 64];
  assert.equal(icon.readUInt16LE(4), sizes.length);
  let frameOffset = 6 + sizes.length * 16;
  for (const [i, size] of sizes.entries()) {
    const entry = 6 + i * 16;
    assert.equal(icon[entry], size);
    assert.equal(icon[entry + 1], size);
    assert.equal(icon.readUInt32LE(entry + 12), frameOffset);

    const frameSize = icon.readUInt32LE(entry + 8);
    assert.ok(frameSize >= 24 && frameOffset + frameSize <= icon.length);
    assert.deepEqual(icon.subarray(frameOffset, frameOffset + 8), pngSignature);
    assert.equal(icon.toString('ascii', frameOffset + 12, frameOffset + 16), 'IHDR');
    assert.equal(icon.readUInt32BE(frameOffset + 16), size);
    assert.equal(icon.readUInt32BE(frameOffset + 20), size);
    frameOffset += frameSize;
  }
  assert.equal(frameOffset, icon.length);
});

test('repository and deployed favicon copies match', () => {
  assert.deepEqual(readFileSync(new URL('../../favicon.ico', import.meta.url)), icon);
});
