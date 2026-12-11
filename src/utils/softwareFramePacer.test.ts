import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createSoftwareFramePacer} from './softwareFramePacer.ts';

function harness(hasFence = true) {
  const queue = new Map<number, {run: () => void; ms: number}>();
  const fence: WebGLSync = {};
  const released: WebGLSync[] = [];
  const requested: number[] = [];
  let sequence = 0;
  let signal = false;
  let flushes = 0;
  const gl: NonNullable<Parameters<typeof createSoftwareFramePacer>[0]> = {
    SYNC_GPU_COMMANDS_COMPLETE: 37143,
    SYNC_STATUS: 37140,
    UNSIGNALED: 37144,
    fenceSync: (condition, flags) => {
      assert.equal(condition, gl.SYNC_GPU_COMMANDS_COMPLETE);
      assert.equal(flags, 0);
      return hasFence ? fence : null;
    },
    flush: () => { flushes++; },
    getSyncParameter: (sync, property) => {
      assert.equal(sync, fence);
      assert.equal(property, gl.SYNC_STATUS);
      return signal ? 37145 : gl.UNSIGNALED;
    },
    deleteSync: (sync) => { assert.ok(sync); released.push(sync); },
  };
  const pacer = createSoftwareFramePacer(gl, {
    set: (run, ms) => {
      requested.push(ms);
      queue.set(++sequence, {run, ms});
      return sequence;
    },
    clear: (id) => queue.delete(id),
  });
  return {
    pacer, queue, fence, released, requested,
    signal: () => { signal = true; },
    flushes: () => flushes,
    run: () => {
      const item = [...queue.entries()][0];
      assert.ok(item);
      queue.delete(item[0]);
      item[1].run();
    },
  };
}

test('software frame teardown cancels polling and releases an unsignaled fence once', () => {
  const h = harness();
  let frames = 0;
  h.pacer.afterDraw(() => { frames++; });
  h.run();
  const stale = [...h.queue.values()][0].run;
  h.pacer.dispose();
  stale();
  h.pacer.dispose();
  h.pacer.afterDraw(() => { frames++; });

  assert.deepEqual(h.requested, [5, 5]);
  assert.equal(h.queue.size, 0);
  assert.deepEqual(h.released, [h.fence]);
  assert.equal(h.flushes(), 1);
  assert.equal(frames, 0);
});

test('software frame pacing releases a completed fence before the next frame', () => {
  const h = harness();
  let frames = 0;
  h.pacer.afterDraw(() => { frames++; });
  h.pacer.afterDraw(() => assert.fail('must not replace the pending frame'));
  h.signal();
  h.run();

  assert.deepEqual(h.released, [h.fence]);
  assert.deepEqual(h.requested, [5, 85]);
  assert.equal(frames, 0);
  h.run();
  assert.equal(frames, 1);
  h.pacer.dispose();
  assert.equal(h.queue.size, 0);
  assert.deepEqual(h.released, [h.fence]);
});

test('software frame pacing can cancel a deferred frame without a fence', () => {
  const h = harness(false);
  h.pacer.afterDraw(() => assert.fail('disposed frame should not run'));
  assert.deepEqual(h.requested, [85]);
  h.pacer.dispose();
  assert.equal(h.queue.size, 0);
  assert.deepEqual(h.released, []);
  assert.equal(h.flushes(), 0);
});

test('canvas disposes its software frame pacer before releasing the renderer', () => {
  const canvas = readFileSync(new URL('../components/DeveloperUniverseCanvas.tsx', import.meta.url), 'utf8');
  assert.match(canvas, /softwareFramePacer\.afterDraw\(tick\)/);
  assert.match(canvas, /const disposeCanvas = \(\) => \{[\s\S]*?cancelAnimationFrame\(frameId\);\s*softwareFramePacer\?\.dispose\(\);[\s\S]*?renderer\.dispose\(\);/);
});
