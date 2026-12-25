import type { StyleProp, ViewStyle } from 'react-native';

export const SLIDE_MS = 200;

export interface SlideProps {
  x: number;
  width: number;
  top?: number;
  bottom?: number;
  height?: number;
  /** Look of the marker (colour, corners). */
  className?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Place of the chosen item in a row, added up from the item widths: on web a layout event only
 * reports a new size, so an item pushed along by its neighbour would keep an old x. null until
 * every width needed is known.
 */
export function slideBox(
  widths: Readonly<Record<string, number>>,
  ids: readonly string[],
  value: string,
  gap: number,
  pad = 0,
): { x: number; width: number } | null {
  let x = pad;
  for (const id of ids) {
    const width = widths[id];
    if (width === undefined) return null;
    if (id === value) return { x, width };
    x += width + gap;
  }
  return null;
}
