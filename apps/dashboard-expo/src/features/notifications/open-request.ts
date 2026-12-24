/**
 * Opens the bell's list from outside the navbar: a tapped "marksheets are ready" notification. The
 * bell may not be on screen yet, so the request waits until one picks it up.
 */
let waiting = false;
const bells = new Set<() => void>();

export function requestNotificationList() {
  waiting = true;
  bells.forEach((open) => open());
}

/** The bell calls this while it is on screen; `open` runs for a waiting request too. */
export function onNotificationListRequest(open: () => void): () => void {
  const take = () => {
    if (!waiting) return;
    waiting = false;
    open();
  };
  bells.add(take);
  take();
  return () => void bells.delete(take);
}
