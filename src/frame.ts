import { useEffect, useRef } from "react";

const callbacks = new Set<(now: number) => void>();
let running = false;
/** Milliseconds of work in the last frame and in the slowest one, for checking smoothness. */
export const frames = { last: 0, worst: 0 };

function loop(now: number) {
  const before = performance.now();
  for (const callback of callbacks) callback(now);
  frames.last = performance.now() - before;
  frames.worst = Math.max(frames.worst, frames.last);
  if (callbacks.size) requestAnimationFrame(loop);
  else running = false;
}

/** Run a callback on every animation frame, one loop for the whole page. */
export function useFrame(callback: (now: number) => void) {
  const latest = useRef(callback);
  latest.current = callback;
  useEffect(() => {
    const run = (now: number) => latest.current(now);
    callbacks.add(run);
    if (!running) {
      running = true;
      requestAnimationFrame(loop);
    }
    return () => void callbacks.delete(run);
  }, []);
}
