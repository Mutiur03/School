/**
 * Pieces shared by the admission and registration pages (mockup "Registration and admission
 * redesign"): the photo tile, the status pills, underlined tabs, the menu with a line under each
 * action and the pager at the foot of a list.
 */
import { useState, type ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Search,
  UserRound,
  XIcon,
  type LucideIcon,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Text } from '@/components/ui/Text';
import { Pill } from '@/features/platform/kit';
import { FallbackImage } from '@/features/platform/ui';
import { fileUrl } from '@/features/student/components';
import { ListSheet } from '@/features/students/list/ListSheet';
import { PopoverCard, usePopover } from '@/features/students/list/Popover';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { rangeText } from './model';

/** Passport photo tile (36 × 40 in a row); a grey person when there is none or it fails. */
export function FormPhoto({ photo, width = 36 }: { photo: string | null; width?: number }) {
  const box = { width, height: Math.round(width * 1.1), borderRadius: 8 };
  return (
    <FallbackImage
      uri={fileUrl(photo)}
      accessibilityIgnoresInvertColors
      resizeMode="cover"
      style={box}
      className="shrink-0 bg-slate-200"
      fallback={
        <View style={box} className="shrink-0 items-center justify-center bg-slate-200">
          <Icon icon={UserRound} size={Math.round(width * 0.55)} rawColor="#64748b" />
        </View>
      }
    />
  );
}

/** Confirmed (green, ticked) or Not confirmed (amber). */
export function ConfirmPill({ confirmed }: { confirmed: boolean }) {
  if (!confirmed) return <Pill label="Not confirmed" tone="amber" />;
  return (
    <View className="h-6 flex-row items-center gap-1 self-start rounded-full bg-green-50 px-2.5">
      <Icon icon={Check} size={12} rawColor="#166534" />
      <Text weight="semibold" className="text-[12px] leading-4 text-green-800">
        Confirmed
      </Text>
    </View>
  );
}

/** Beside the page title: whether students can fill the form right now. */
export const OpenPill = ({ open }: { open: boolean }) => (
  // The box lets the title's row centre the pill (a Pill pins itself to the top).
  <View>
    <Pill label={open ? 'Open on the website' : 'Closed'} tone={open ? 'green' : 'grey'} />
  </View>
);

/** Underlined text tabs on a full-width rule. */
export function UnderlineTabs<T extends string>({
  tabs,
  value,
  onChange,
  testID,
}: {
  tabs: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  testID?: string;
}) {
  return (
    <View role="tablist" className="flex-row gap-6 border-b border-slate-200">
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <Pressable
            key={t.id}
            role="tab"
            aria-selected={on}
            testID={testID ? `${testID}-${t.id}` : undefined}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(t.id)}
            className={cn(
              '-mb-px h-11 justify-center border-b-2',
              on ? 'border-slate-900' : 'border-transparent',
            )}
          >
            <Text
              weight="semibold"
              className={cn('text-[15px] leading-5', on ? 'text-slate-900' : 'text-slate-500')}
            >
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface ActionItem {
  icon: LucideIcon;
  label: string;
  /** What it does, when the label alone leaves a question. */
  sub?: string;
  danger?: boolean;
  onPress: () => void;
  testID?: string;
}

/**
 * A menu under its button on wide screens (above it when the button sits low on the page) and a
 * bottom sheet on phones. `trigger` draws the button.
 */
export function ActionMenu({
  title,
  sub,
  items,
  width = 310,
  trigger,
  testID,
}: {
  title: string;
  /** Phones: a grey line under the sheet's title. */
  sub?: string;
  items: readonly ActionItem[];
  width?: number;
  trigger: (open: () => void) => ReactNode;
  testID?: string;
}) {
  const phone = useBreakpoint() === 'mobile';
  const win = useWindowDimensions();
  const pop = usePopover();
  const [sheet, setSheet] = useState(false);
  const run = (it: ActionItem) => {
    pop.close();
    setSheet(false);
    it.onPress();
  };
  const height = items.reduce((h, it) => h + (it.sub ? 64 : 44), 14);
  const above = !!pop.anchor && pop.anchor.y + pop.anchor.h + height + 24 > win.height;
  const rows = items.map((it, i) => (
    <Pressable
      key={it.label}
      testID={it.testID}
      accessibilityRole="menuitem"
      onPress={() => run(it)}
      className={cn(
        'flex-row items-center',
        phone
          ? 'min-h-14 gap-3.5 py-2 active:bg-slate-50'
          : 'min-h-11 gap-3 rounded-[8px] px-3 py-2 hover:bg-slate-50 active:bg-slate-50',
        phone && i > 0 && 'border-t border-slate-100',
      )}
    >
      <Icon icon={it.icon} size={phone ? 20 : 18} rawColor={it.danger ? '#b91c1c' : '#334155'} />
      <View className="min-w-0 flex-1">
        <Text
          weight={phone ? 'medium' : 'semibold'}
          className={cn(
            phone ? 'text-[16px] leading-6' : 'text-[14px] leading-5',
            it.danger ? 'text-red-700' : 'text-slate-900',
          )}
        >
          {it.label}
        </Text>
        {it.sub ? (
          <Text className="text-[13px] leading-[18px] text-slate-500">{it.sub}</Text>
        ) : null}
      </View>
    </Pressable>
  ));
  return (
    <>
      <View ref={pop.ref} collapsable={false}>
        {trigger(phone ? () => setSheet(true) : pop.open)}
      </View>
      {phone ? (
        <ListSheet
          open={sheet}
          onClose={() => setSheet(false)}
          title={title}
          subtitle={sub}
          testID={testID}
          footer={
            <View style={{ flex: 1 }}>
              <Button variant="outline" size="lg" label="Close" onPress={() => setSheet(false)} />
            </View>
          }
        >
          {rows}
        </ListSheet>
      ) : (
        <PopoverCard
          pop={pop}
          width={width}
          align="right"
          above={above}
          label={title}
          role="menu"
          testID={testID}
        >
          {rows}
        </PopoverCard>
      )}
    </>
  );
}

/** Round-cornered icon button: bare in a table row, outlined in a toolbar. */
export function IconButton({
  icon,
  label,
  onPress,
  outlined,
  size = 40,
  disabled,
  testID,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  outlined?: boolean;
  size?: number;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ width: size, height: size }}
      className={cn(
        'shrink-0 items-center justify-center rounded-[10px] hover:bg-slate-100 active:bg-slate-100',
        outlined && 'border border-slate-300 bg-white',
        disabled && 'opacity-50',
      )}
    >
      <Icon icon={icon} size={18} rawColor={outlined ? '#0f172a' : '#334155'} />
    </Pressable>
  );
}

/** 40px search field (44 on phones), as wide as its box. */
export function SearchField({
  value,
  onChange,
  placeholder,
  label,
  testID,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
  testID?: string;
}) {
  const phone = useBreakpoint() === 'mobile';
  return (
    <Input
      kind="search"
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      accessibilityLabel={label}
      testID={testID}
      returnKeyType="search"
      style={{ height: phone ? 44 : 40, borderRadius: 10, fontSize: phone ? 16 : 14 }}
      leading={<Icon icon={Search} size={16} rawColor="#94a3b8" />}
      trailing={
        value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            testID={testID ? `${testID}-clear` : undefined}
            onPress={() => onChange('')}
            hitSlop={8}
            className="h-8 w-8 items-center justify-center rounded-full active:opacity-60"
          >
            <Icon icon={XIcon} size={16} rawColor="#64748b" />
          </Pressable>
        ) : undefined
      }
    />
  );
}

function PageButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'h-10 w-10 items-center justify-center rounded-[10px] border',
        disabled
          ? 'border-slate-200 bg-slate-200'
          : 'border-slate-300 bg-white hover:bg-slate-50 active:bg-slate-50',
      )}
    >
      <Icon icon={icon} size={16} rawColor={disabled ? '#64748b' : '#0f172a'} />
    </Pressable>
  );
}

/** "1 to 50 of 214", and the page buttons when there is more than one page. */
export function Pager({
  page,
  limit,
  total,
  totalPages,
  busy,
  onPage,
}: {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  busy?: boolean;
  onPage: (page: number) => void;
}) {
  return (
    <View className="min-h-[60px] flex-row items-center gap-3 px-5 py-2.5">
      <Text tabular numberOfLines={1} className="min-w-0 flex-1 text-[14px] text-slate-500">
        {rangeText(page, limit, total)}
      </Text>
      {totalPages > 1 ? (
        <>
          <PageButton
            icon={ChevronLeft}
            label="Previous page"
            disabled={page <= 1 || !!busy}
            onPress={() => onPage(page - 1)}
          />
          <Text tabular className="text-[14px] text-slate-700">
            {`${page} of ${totalPages}`}
          </Text>
          <PageButton
            icon={ChevronRight}
            label="Next page"
            disabled={page >= totalPages || !!busy}
            onPress={() => onPage(page + 1)}
          />
        </>
      ) : null}
    </View>
  );
}
