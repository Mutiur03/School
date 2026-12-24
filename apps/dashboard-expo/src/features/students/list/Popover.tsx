/**
 * Small menu that opens under its button, or above it when there is no room below: Session,
 * Group, 4th subject and Sort on wide screens, and the More menu in the student panel. The button
 * is measured on open and the card is placed in a modal layer, so nothing clips it.
 */
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { opensAbove } from './popover-side';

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

export function PopoverCard({
  pop,
  width,
  align = 'left',
  above,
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
  const up = opensAbove(height, roomAbove, roomBelow, above);
  const left = a
    ? Math.max(12, Math.min(align === 'right' ? a.x + a.w - width : a.x, win.width - width - 12))
    : 0;
  return (
    <AnimatedModal visible={!!a} onRequestClose={pop.close} variant="popover" scrimOpacity={0}>
      <Pressable accessibilityLabel="Close menu" className="absolute inset-0" onPress={pop.close} />
      {a ? (
        <View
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
            maxHeight: !height ? win.height - 24 : up ? roomAbove : roomBelow,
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
