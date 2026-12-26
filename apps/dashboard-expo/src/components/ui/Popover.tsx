/**
 * Small menu that opens under its button, or above it when there is no room below: every select,
 * filter and row menu on wide screens (phones use bottom sheets). The button is measured on open
 * and the card is placed in a modal layer, so nothing clips it. On the web the arrow keys move
 * through its options (role menuitem or checkbox) and it opens on the chosen one.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { cn } from '@/lib/utils';
import { AnimatedModal } from './AnimatedModal';
import { opensAbove } from './popover-side';
import { Text } from './Text';

type Anchor = { x: number; y: number; w: number; h: number };

export function usePopover() {
  const ref = useRef<View>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const open = () => ref.current?.measureInWindow((x, y, w, h) => setAnchor({ x, y, w, h }));
  const close = () => setAnchor(null);
  return {
    ref,
    anchor,
    isOpen: anchor !== null,
    open,
    close,
    toggle: () => (anchor ? close() : open()),
  };
}

/** Web: arrows, Home and End move the focus; it starts on the search box, or the chosen option. */
function useOptionKeys(ready: boolean) {
  const card = useRef<View>(null);
  useEffect(() => {
    if (!ready || Platform.OS !== 'web') return;
    const root = card.current as unknown as HTMLElement | null;
    if (!root) return;
    const options = () =>
      [...root.querySelectorAll<HTMLElement>('[role=menuitem],[role=checkbox]')].filter(
        (o) => o.getAttribute('aria-disabled') !== 'true',
      );
    const start = setTimeout(() => {
      const chosen = root.querySelector<HTMLElement>('[role=menuitem][aria-selected=true]');
      chosen?.scrollIntoView({ block: 'nearest' });
      (root.querySelector('input') ?? chosen ?? options()[0])?.focus({ preventScroll: true });
    });
    const onKey = (e: KeyboardEvent) => {
      const list = options();
      const at = list.indexOf(document.activeElement as HTMLElement);
      const typing = document.activeElement?.tagName === 'INPUT';
      const to =
        e.key === 'ArrowDown'
          ? Math.min(at + 1, list.length - 1)
          : e.key === 'ArrowUp'
            ? Math.max(at - 1, 0)
            : e.key === 'Home' && !typing
              ? 0
              : e.key === 'End' && !typing
                ? list.length - 1
                : -1;
      if (!list[to]) return;
      e.preventDefault();
      list[to].focus();
    };
    root.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(start);
      root.removeEventListener('keydown', onKey);
    };
  }, [ready]);
  return card;
}

export function PopoverCard({
  pop,
  width,
  align = 'left',
  above,
  maxHeight = Infinity,
  label,
  role = 'listbox',
  children,
  testID,
}: {
  pop: ReturnType<typeof usePopover>;
  width: number;
  /** `right` lines the card's right edge up with the button's. */
  align?: 'left' | 'right';
  /** Prefers opening above the button (the panel's More menu sits at the bottom). */
  above?: boolean;
  /** Caps a long list; it scrolls inside. */
  maxHeight?: number;
  label: string;
  role?: 'listbox' | 'menu';
  children: ReactNode;
  testID?: string;
}) {
  const win = useWindowDimensions();
  const a = pop.anchor;
  // Tallest height seen while open: the first layout is uncapped, later ones may be capped.
  const [height, setHeight] = useState(0);
  if (!a && height) setHeight(0);
  const roomAbove = a ? a.y - 24 : 0;
  const roomBelow = a ? win.height - a.y - a.h - 24 : 0;
  const card = useOptionKeys(height > 0);
  const up = opensAbove(height, roomAbove, roomBelow, above);
  const left = a
    ? Math.max(12, Math.min(align === 'right' ? a.x + a.w - width : a.x, win.width - width - 12))
    : 0;
  return (
    <AnimatedModal visible={!!a} onRequestClose={pop.close} variant="popover" scrimOpacity={0}>
      <Pressable accessibilityLabel="Close menu" className="absolute inset-0" onPress={pop.close} />
      {a ? (
        <View
          ref={card}
          testID={testID}
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            setHeight((prev) => Math.max(prev, h));
          }}
          accessibilityRole={role === 'menu' ? 'menu' : undefined}
          accessibilityLabel={label}
          className="absolute rounded-[12px] border border-slate-200 bg-white p-1.5"
          style={{
            left,
            width,
            ...(up ? { bottom: win.height - a.y + 6 } : { top: a.y + a.h + 6 }),
            maxHeight: Math.min(maxHeight, !height ? win.height - 24 : up ? roomAbove : roomBelow),
            opacity: height ? 1 : 0,
            boxShadow: '0 12px 28px -8px rgba(15, 23, 42, 0.25)',
          }}
        >
          {children}
        </View>
      ) : null}
    </AnimatedModal>
  );
}

/** One option row: 40px, bold and grey-filled when chosen, an optional hint on the right. */
export function PopOption({
  label,
  hint,
  on,
  onPress,
  testID,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={cn(
        'min-h-10 flex-row items-center gap-2 rounded-[8px] px-2.5 hover:bg-slate-50',
        on && 'bg-slate-100 hover:bg-slate-100',
      )}
    >
      <Text weight={on ? 'semibold' : 'regular'} className="flex-1 text-sm">
        {label}
      </Text>
      {hint ? <Text className="text-xs text-slate-500">{hint}</Text> : null}
    </Pressable>
  );
}
