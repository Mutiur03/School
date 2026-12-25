/**
 * What a page remembers while it waits in the back stack: only one page is mounted at a time, so
 * a list would otherwise reopen at the top with its filters cleared. PageSlot gives every back
 * stack entry its own memory. Going back finds it again; opening the page from the menu makes a
 * new entry, which starts clean.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

export type PageMemory = Map<string, unknown>;
export const PageMemoryContext = createContext<PageMemory | null>(null);

/** useState that is still set after going back to the page: filters, search, page number. */
export function usePageState<T>(
  name: string,
  initial: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  const memory = useContext(PageMemoryContext);
  const key = `state:${name}`;
  const [value, setValue] = useState<T>(() =>
    memory?.has(key)
      ? (memory.get(key) as T)
      : typeof initial === 'function'
        ? (initial as () => T)()
        : initial,
  );
  useEffect(() => {
    memory?.set(key, value);
  }, [memory, key, value]);
  return [value, setValue];
}

/** A ScrollView or a FlatList. */
interface Scroller {
  scrollTo?: (to: { y: number; animated: boolean }) => void;
  scrollToOffset?: (to: { offset: number; animated: boolean }) => void;
}

/** Stop chasing the old place when the rows for it have not come back by then. */
const RESTORE_MS = 3_000;

/**
 * Spread on a vertical ScrollView or FlatList to put it back where it was. `name` tells the
 * scrollers of a page apart (null: remember nothing) and `view` says what is listed (class,
 * search, ...): a place saved for another view is not used. `outer` also gets the ref.
 */
export function useScrollMemory(name: string | null, view = '', outer?: RefObject<unknown>) {
  const memory = useContext(PageMemoryContext);
  const now = useRef({ name, view });
  now.current = { name, view };
  const node = useRef<Scroller | null>(null);
  const goal = useRef<{ y: number; until: number } | null>(null);

  const scrollTo = useCallback((y: number) => {
    const n = node.current;
    if (n?.scrollToOffset) n.scrollToOffset({ offset: y, animated: false });
    else n?.scrollTo?.({ y, animated: false });
  }, []);
  const save = useCallback(
    (y: number) => {
      const { name: n, view: v } = now.current;
      if (n !== null) memory?.set(`scroll:${n}`, { view: v, y });
    },
    [memory],
  );
  /** Aim for the saved place; 0 when there is none. */
  const aim = useCallback(() => {
    const { name: n, view: v } = now.current;
    const saved = memory?.get(`scroll:${n}`) as { view: string; y: number } | undefined;
    const y = n !== null && saved?.view === v ? saved.y : 0;
    goal.current = y > 0 ? { y, until: Date.now() + RESTORE_MS } : null;
    if (y === 0) save(0);
    return y;
  }, [memory, save]);

  const ref = useCallback(
    (n: unknown) => {
      node.current = n as Scroller | null;
      if (outer) outer.current = n;
      if (n) aim();
    },
    [aim, outer],
  );
  // The same scroller now shows another step of the page (a list, then one of its items).
  const shown = useRef(name);
  useEffect(() => {
    if (shown.current === name) return;
    shown.current = name;
    scrollTo(aim());
  }, [name, aim, scrollTo]);

  // Rows arrive in batches: move on with each, until the old place exists.
  const onContentSizeChange = useCallback(() => {
    if (!goal.current) return;
    if (Date.now() > goal.current.until) goal.current = null;
    else scrollTo(goal.current.y);
  }, [scrollTo]);
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { y } = e.nativeEvent.contentOffset;
      if (goal.current) {
        const there = Math.abs(y - goal.current.y) < 2;
        if (!there && Date.now() <= goal.current.until) return;
        goal.current = null;
      }
      save(Math.max(0, y));
    },
    [save],
  );
  const onScrollBeginDrag = useCallback(() => {
    goal.current = null;
  }, []);
  return { ref, onScroll, onContentSizeChange, onScrollBeginDrag, scrollEventThrottle: 32 };
}

/** Lowest list row, in px, and the most rows to draw at once when going back. */
const MIN_ROW = 50;
const MAX_ROWS = 250;

/**
 * useScrollMemory for a FlatList. A FlatList guesses the height of rows it skips, so jumping to
 * the old place would show other rows: when going back it draws every row down to that place.
 * Past MAX_ROWS the place is approximate, which keeps going back quick in very long lists.
 */
export function useListMemory(name: string, view: string, rows = 14) {
  const memory = useContext(PageMemoryContext);
  const [initialNumToRender] = useState(() => {
    const saved = memory?.get(`scroll:${name}`) as { view: string; y: number } | undefined;
    const y = saved?.view === view ? saved.y : 0;
    return Math.min(MAX_ROWS, rows + Math.ceil(y / MIN_ROW));
  });
  return { ...useScrollMemory(name, view), initialNumToRender };
}
