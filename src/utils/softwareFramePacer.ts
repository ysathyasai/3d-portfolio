type FenceContext = Pick<WebGL2RenderingContext,
  'fenceSync' | 'getSyncParameter' | 'deleteSync' | 'flush'
  | 'SYNC_GPU_COMMANDS_COMPLETE' | 'SYNC_STATUS' | 'UNSIGNALED'>;

type FrameTimers = {
  set: (callback: () => void, ms: number) => number;
  clear: (id: number) => void;
};

/** Software WebGL waits for the last draw to complete before scheduling another frame. */
export function createSoftwareFramePacer(gl: FenceContext | null, timers: FrameTimers) {
  let pending: WebGLSync | null = null;
  let timer: number | undefined;
  let disposed = false;

  function releaseFence() {
    if (!pending) return;
    const fence = pending;
    pending = null;
    gl?.deleteSync(fence);
  }

  function schedule(callback: () => void, ms: number) {
    timer = timers.set(() => {
      timer = undefined;
      if (!disposed) callback();
    }, ms);
  }

  function afterDraw(next: () => void) {
    if (disposed || timer !== undefined) return;
    pending = gl && typeof gl.fenceSync === 'function'
      ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      : null;
    if (!gl || !pending) {
      schedule(next, 85);
      return;
    }
    gl.flush();
    function poll() {
      if (gl && pending && gl.getSyncParameter(pending, gl.SYNC_STATUS) === gl.UNSIGNALED) {
        schedule(poll, 5);
        return;
      }
      releaseFence();
      schedule(next, 85);
    }
    schedule(poll, 5);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (timer !== undefined) {
      timers.clear(timer);
      timer = undefined;
    }
    releaseFence();
  }

  return {afterDraw, dispose};
}
