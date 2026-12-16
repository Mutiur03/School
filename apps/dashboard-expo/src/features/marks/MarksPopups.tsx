/**
 * Marks entry pop-ups (mockup boards "Switch subject", "Leave", "Published", "Can't save",
 * "Partly saved", "Not saved"). Phones: a centred card with stacked buttons, and bottom sheets
 * for the ones with a list of students. Tablets and laptops: a 460px dialog with the buttons in
 * a row on the right.
 */
import { Pressable, View } from 'react-native';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { ListSheet, SheetButton } from '@/features/students/list/ListSheet';
import { cn } from '@/lib/utils';
import type { ListLine } from './view';

export interface PopupButton {
  label: string;
  onPress: () => void;
  primary?: boolean;
  danger?: boolean;
  /** With `danger`: a filled red button (Results' "Hide results"). */
  solid?: boolean;
  testID?: string;
}

const buttonBox = (b: PopupButton) =>
  b.primary
    ? 'bg-slate-900'
    : b.danger && b.solid
      ? 'bg-[#c10007]'
      : b.danger
        ? 'border border-[#ffc9c9] bg-white'
        : 'border border-slate-300 bg-white';
const buttonFg = (b: PopupButton) =>
  b.primary || (b.danger && b.solid) ? '#ffffff' : b.danger ? '#c10007' : '#0f172a';

const TONE = {
  red: { bg: '#fef2f2', fg: '#c10007' },
  amber: { bg: '#fffbeb', fg: '#973c00' },
  grey: { bg: '#f1f5f9', fg: '#475569' },
} as const;
type Tone = keyof typeof TONE;

function WideButton({ b }: { b: PopupButton }) {
  return (
    <Pressable
      testID={b.testID}
      accessibilityRole="button"
      onPress={b.onPress}
      className={cn(
        'min-h-11 items-center justify-center rounded-[12px] px-4 active:opacity-80',
        buttonBox(b),
      )}
    >
      <Text weight="semibold" className="text-sm" style={{ color: buttonFg(b) }}>
        {b.label}
      </Text>
    </Pressable>
  );
}

function Tile({ icon, tone }: { icon: LucideIcon; tone: Tone }) {
  return (
    <View
      aria-hidden
      className="h-10 w-10 items-center justify-center rounded-[12px]"
      style={{ backgroundColor: TONE[tone].bg }}
    >
      <Icon icon={icon} size={20} rawColor={TONE[tone].fg} />
    </View>
  );
}

function Lines({ lines, wide }: { lines: readonly ListLine[]; wide: boolean }) {
  return (
    <View>
      {lines.map((l, i) => (
        <View
          key={`${l.roll ?? 'x'}-${i}`}
          className={cn(
            'flex-row items-center gap-2.5 border-b border-slate-100',
            wide ? 'min-h-12' : 'min-h-14',
          )}
        >
          <Text weight="semibold" tabular className="w-7 text-right text-sm text-slate-500">
            {l.roll ?? ''}
          </Text>
          <View className="min-w-0 flex-1 py-1.5">
            <Text weight="semibold" numberOfLines={1} className={wide ? 'text-sm' : 'text-[15px]'}>
              {l.name}
            </Text>
            <Text className="text-[13px] leading-[18px] text-[#c10007]">{l.text}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Centred card: phones stack the buttons (main one on top), wider screens put them in a row. */
function Card({
  wide,
  open,
  onClose,
  children,
  testID,
}: {
  wide: boolean;
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  testID?: string;
}) {
  return (
    <AnimatedModal visible={open} variant="center" scrimOpacity={0.45} onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center" style={{ padding: wide ? 24 : 20 }}>
        <Pressable accessibilityLabel="Close" className="absolute inset-0" onPress={onClose} />
        <View
          testID={testID}
          accessibilityViewIsModal
          accessibilityRole="alert"
          className="w-full rounded-[16px] bg-white"
          style={{
            maxWidth: wide ? 460 : undefined,
            paddingHorizontal: wide ? 24 : 20,
            paddingTop: wide ? 22 : 20,
            paddingBottom: 20,
            boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.35)',
          }}
        >
          {children}
        </View>
      </View>
    </AnimatedModal>
  );
}

export function MarksDialog({
  wide,
  open,
  onClose,
  title,
  text,
  buttons,
  children,
  testID,
}: {
  wide: boolean;
  open: boolean;
  onClose: () => void;
  title: string;
  text: string;
  buttons: PopupButton[];
  /** Drawn under the text (Results' list of missing marks). */
  children?: React.ReactNode;
  testID?: string;
}) {
  return (
    <Card wide={wide} open={open} onClose={onClose} testID={testID}>
      <Text weight="semibold" accessibilityRole="header" className="text-lg leading-6">
        {title}
      </Text>
      <Text className="mt-1.5 text-[15px] leading-[21px] text-slate-600">{text}</Text>
      {children}
      {wide ? (
        <View className="mt-5 flex-row flex-wrap justify-end gap-2">
          {[...buttons].reverse().map((b) => (
            <WideButton key={b.label} b={b} />
          ))}
        </View>
      ) : (
        <View className="mt-4 gap-2">
          {buttons.map((b) => (
            <Pressable
              key={b.label}
              testID={b.testID}
              accessibilityRole="button"
              onPress={b.onPress}
              className={cn(
                'min-h-12 items-center justify-center rounded-[12px] px-4 active:opacity-80',
                buttonBox(b),
              )}
            >
              <Text weight="semibold" className="text-[15px]" style={{ color: buttonFg(b) }}>
                {b.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </Card>
  );
}

/** A pop-up with an icon, one sentence and a list of students (phones: a bottom sheet). */
export function MarksListPopup({
  wide,
  open,
  onClose,
  tone,
  icon,
  title,
  text,
  lines,
  buttons,
  testID,
}: {
  wide: boolean;
  open: boolean;
  onClose: () => void;
  tone: Tone;
  icon: LucideIcon;
  title: string;
  text: string;
  lines: readonly ListLine[];
  buttons: PopupButton[];
  testID?: string;
}) {
  const head = (
    <View className="flex-row gap-3">
      <Tile icon={icon} tone={tone} />
      <View className="min-w-0 flex-1">
        <Text weight="semibold" accessibilityRole="header" className="text-lg leading-6">
          {title}
        </Text>
        <Text className="mt-0.5 text-[15px] leading-[21px] text-slate-600">{text}</Text>
      </View>
    </View>
  );
  if (!wide) {
    return (
      <ListSheet
        open={open}
        onClose={onClose}
        header={head}
        testID={testID}
        footer={buttons.map((b) => (
          <SheetButton
            key={b.label}
            label={b.label}
            primary={b.primary}
            danger={b.danger}
            grow
            onPress={b.onPress}
            testID={b.testID}
          />
        ))}
      >
        <Lines lines={lines} wide={false} />
      </ListSheet>
    );
  }
  return (
    <Card wide open={open} onClose={onClose} testID={testID}>
      {head}
      {lines.length ? (
        <ScrollView className="mt-3 max-h-[320px]">
          <Lines lines={lines} wide />
        </ScrollView>
      ) : null}
      <View className="mt-5 flex-row flex-wrap justify-end gap-2">
        {buttons.map((b) => (
          <WideButton key={b.label} b={b} />
        ))}
      </View>
    </Card>
  );
}
