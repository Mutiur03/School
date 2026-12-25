/**
 * Runs `start` once the current update is on screen. An animation started earlier spends its
 * first frames, or all of them, waiting for a heavy view (the menu) to be drawn, and then jumps.
 */
export function afterPaint(start: () => void): () => void {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(start);
  });
  return () => cancelAnimationFrame(frame);
}
