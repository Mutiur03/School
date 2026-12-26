/** The page's pinned save bar on a school: each section reports its unsaved edits to it. */
import { useEffect, useRef } from 'react';

export interface SaveBarState {
  changes: number;
  creating: boolean;
  busy: boolean;
  label: string;
  submit: () => void;
  discard: () => void;
}

/** Tint of a field that differs from what is saved. */
export const CHANGED = 'border-amber-500 bg-amber-50';

/** Shows the bar while `changes` is above 0, and clears it when the section closes. */
export function useSaveBar(
  onBar: ((bar: SaveBarState | null) => void) | undefined,
  changes: number,
  busy: boolean,
  actions: Pick<SaveBarState, 'submit' | 'discard'>,
) {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    onBar?.(
      changes
        ? {
            changes,
            creating: false,
            busy,
            label: busy ? 'Saving…' : 'Save changes',
            submit: () => latest.current.submit(),
            discard: () => latest.current.discard(),
          }
        : null,
    );
  }, [onBar, changes, busy]);
  useEffect(() => () => onBar?.(null), [onBar]);
}
