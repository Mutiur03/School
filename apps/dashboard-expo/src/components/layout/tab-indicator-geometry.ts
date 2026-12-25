/** Shared geometry for the bottom-tab pill: 56x32, 8px from the top (the tab's `pt-2`). */
export const PILL = { top: 8, width: 56, height: 32 } as const;

/** Left offset that centres the pill under tab `index`. */
export function pillX(index: number, count: number, width: number): number {
  const tabWidth = width / count;
  return index * tabWidth + (tabWidth - PILL.width) / 2;
}
