/**
 * Steps open inside a page (one school, a picked student, an open sheet on the web). Every "go
 * back" gesture runs the newest step's own back action before it leaves the page: Android's back,
 * the iOS edge swipe (EdgeSwipe) and the browser's Back. Registered through hooks/useStepBack.
 */
const steps: (() => void)[] = [];

export function pushStepBack(back: () => void): () => void {
  steps.push(back);
  return () => {
    const i = steps.lastIndexOf(back);
    if (i >= 0) steps.splice(i, 1);
  };
}

export const hasStepBack = () => steps.length > 0;

/** Goes one step back; false when no step is open. */
export function runStepBack(): boolean {
  const back = steps.at(-1);
  back?.();
  return !!back;
}
