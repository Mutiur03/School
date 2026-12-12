/** Stored read-notice ids (pure helpers for read-state.ts). */

/** Older ids drop off; unread only counts the last 30 days anyway. */
export const READ_KEEP = 300;

export function parseReadIds(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n) && n > 0) : [];
  } catch {
    return [];
  }
}

/** Newest marks last; keeps the last `READ_KEEP`. */
export function addReadIds(current: Iterable<number>, add: readonly number[]): number[] {
  const list = [...current].filter((id) => !add.includes(id));
  return [...list, ...add].slice(-READ_KEEP);
}
