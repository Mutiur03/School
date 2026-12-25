/**
 * Expo Router's <Slot /> with every new page eased in (page-enter.ts decides from where). Used by
 * the root layout and by each role's layout. The page being left is dropped at once, as before:
 * only one page is ever mounted, which the navbar slot and the leave guard rely on.
 */
import { Slot } from 'expo-router';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { View, useWindowDimensions } from 'react-native';
import { navLayoutForWidth } from '@/hooks/nav-layout';
import { PageEnter } from './PageEnter';
import { useNav } from './nav-context';
import { PageMemoryContext, type PageMemory } from './page-memory';
import { pageEnter, routePath } from './page-enter';

const NO_TABS: readonly string[] = [];

function Page({
  id,
  memories,
  path,
  tabs,
  last,
  children,
}: {
  /** The back stack entry; the same again when the user goes back to it. */
  id: string;
  memories: RefObject<Map<string, PageMemory>>;
  path: string;
  tabs: readonly string[];
  last: RefObject<string | null>;
  children: ReactNode;
}) {
  // Decided once, when the page opens.
  const [enter] = useState(() => pageEnter(last.current, path, tabs));
  const [memory] = useState<PageMemory>(() => memories.current.get(id) ?? new Map());
  useEffect(() => {
    memories.current.set(id, memory);
  }, [memories, id, memory]);
  useEffect(() => {
    last.current = path;
  }, [last, path]);
  return (
    <PageMemoryContext.Provider value={memory}>
      <PageEnter enter={enter}>{children}</PageEnter>
    </PageMemoryContext.Provider>
  );
}

function AnimatedSlot({ base, tabs }: { base: string; tabs: readonly string[] }) {
  const last = useRef<string | null>(null);
  const memories = useRef(new Map<string, PageMemory>());
  const screenLayout = useCallback(
    ({ route, children }: { route: { key: string; name: string }; children: ReactNode }) => (
      <Page
        id={route.key}
        memories={memories}
        path={routePath(base, route.name)}
        tabs={tabs}
        last={last}
      >
        {children}
      </Page>
    ),
    [base, tabs],
  );
  // Slot hands its props to React Navigation's builder, which takes `screenLayout`; Expo Router's
  // Slot type just does not list it.
  const props: object = { screenLayout };
  return (
    // Clipped, so a page sliding in never adds a scroll bar.
    <View style={{ flex: 1, overflow: 'hidden' }}>
      <Slot {...props} />
    </View>
  );
}

/** Pages of a role, inside its NavProvider. */
export function PageSlot() {
  const { homeHref, tabs } = useNav();
  const phone = navLayoutForWidth(useWindowDimensions().width) === 'phone';
  // Only phones have the tab bar to move along with.
  const tabPaths = useMemo(() => (phone ? tabs.map((t) => t.href) : NO_TABS), [phone, tabs]);
  return <AnimatedSlot base={homeHref} tabs={tabPaths} />;
}

/** Top level: sign-in screens, and moving between them and a role's app. */
export function RootPageSlot() {
  return <AnimatedSlot base="/" tabs={NO_TABS} />;
}
