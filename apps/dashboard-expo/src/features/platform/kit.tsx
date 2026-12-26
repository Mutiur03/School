/**
 * Shared pieces of the redesigned super admin pages (mockup "Super admin panel redesign"): one
 * spacing system everywhere. Cards: 12px radius, slate-200 border, a 64px header with a
 * slate-100 rule, 20px inside, footer buttons on the right. Stat tiles, plan pills, filter chips,
 * the "Needs you" row and centred state messages.
 */
import { Children, isValidElement, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { appConfig } from '@/config/env';
import { useMinWidth } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { resolveFileUrl } from '@/tenant/branding';
import type { PlanTone } from './model';
import { FallbackImage } from './ui';

export function Card({
  title,
  sub,
  right,
  footer,
  children,
  flush = false,
  className,
  testID,
}: {
  title?: string;
  sub?: string;
  right?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  /** No 20px padding around the body (lists and tables run edge to edge). */
  flush?: boolean;
  className?: string;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      className={cn('overflow-hidden rounded-[12px] border border-slate-200 bg-white', className)}
    >
      {title ? (
        <View className="min-h-16 flex-row items-center gap-3 border-b border-slate-100 px-5 py-3">
          <View className="min-w-0 flex-1">
            <Text weight="semibold" accessibilityRole="header" className="text-[16px] leading-6">
              {title}
            </Text>
            {sub ? <Text className="text-[13px] leading-5 text-slate-500">{sub}</Text> : null}
          </View>
          {right}
        </View>
      ) : null}
      {children !== undefined ? flush ? children : <View className="p-5">{children}</View> : null}
      {footer ? (
        <View className="flex-row flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-4">
          {footer}
        </View>
      ) : null}
    </View>
  );
}

export const DOT = {
  blue: '#2563eb',
  green: '#16a34a',
  amber: '#f59e0b',
  grey: '#94a3b8',
  red: '#b91c1c',
} as const;

export function Dot({ color }: { color: string }) {
  return <View style={{ width: 8, height: 8, borderRadius: 99, backgroundColor: color }} />;
}

export function Stat({
  label,
  value,
  sub,
  dot,
  loading,
  compact = false,
  wrapSub = false,
  testID,
}: {
  label: string;
  value: string | number;
  sub?: string;
  dot?: string;
  loading?: boolean;
  /** Phone tile: 12px padding, no sub line (unless `wrapSub`). */
  compact?: boolean;
  /** The sub line shows in full, on phones too. */
  wrapSub?: boolean;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={{ flex: 1 }}
      className={cn(
        'min-w-0 rounded-[12px] border border-slate-200 bg-white',
        compact ? 'px-3.5 py-3' : 'px-5 py-4',
      )}
    >
      <View className="flex-row items-center gap-2">
        {dot ? <Dot color={dot} /> : null}
        <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
          {label}
        </Text>
      </View>
      {loading ? (
        <View className="my-1.5 h-7 w-16 rounded-md bg-slate-200" />
      ) : (
        <Text
          weight="bold"
          tabular
          className={cn(compact ? 'text-[24px] leading-8' : 'mt-1 text-[28px] leading-9')}
        >
          {value}
        </Text>
      )}
      {!compact || wrapSub ? (
        <Text
          numberOfLines={wrapSub ? undefined : 1}
          tabular
          className="min-h-[18px] text-[13px] leading-[18px] text-slate-500"
        >
          {loading ? '' : (sub ?? '')}
        </Text>
      ) : null}
    </View>
  );
}

const PILL: Record<PlanTone | 'red' | 'violet', { bg: string; fg: string }> = {
  green: { bg: 'bg-green-50', fg: 'text-green-800' },
  blue: { bg: 'bg-blue-50', fg: 'text-blue-800' },
  amber: { bg: 'bg-amber-50', fg: 'text-amber-800' },
  grey: { bg: 'bg-slate-100', fg: 'text-slate-600' },
  red: { bg: 'bg-red-50', fg: 'text-red-800' },
  violet: { bg: 'bg-violet-50', fg: 'text-violet-800' },
};

export function Pill({
  label,
  tone,
  testID,
}: {
  label: string;
  tone: PlanTone | 'red' | 'violet';
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      className={cn('h-6 justify-center self-start rounded-full px-2.5', PILL[tone].bg)}
    >
      <Text
        weight="semibold"
        numberOfLines={1}
        className={cn('text-[12px] leading-4', PILL[tone].fg)}
      >
        {label}
      </Text>
    </View>
  );
}

export function FilterChips<T extends string>({
  items,
  value,
  onChange,
  square = false,
  testID,
}: {
  items: readonly { id: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  /** 40px with 10px corners, beside a search box (the Students page's filters). */
  square?: boolean;
  testID?: string;
}) {
  return (
    <View testID={testID} accessibilityRole="radiogroup" className="flex-row gap-2">
      {items.map((it) => {
        const on = it.id === value;
        return (
          <Pressable
            key={it.id}
            testID={testID ? `${testID}-${it.id}` : undefined}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(it.id)}
            className={cn(
              'shrink-0 flex-row items-center gap-1.5 border px-3.5',
              square ? 'h-10 rounded-[10px]' : 'h-9 rounded-full',
              on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white hover:bg-slate-50',
            )}
          >
            <Text
              weight="semibold"
              className={cn('text-[14px]', on ? 'text-white' : 'text-slate-900')}
            >
              {it.label}
            </Text>
            {it.count === undefined ? null : (
              <Text tabular className={cn('text-[14px]', on ? 'text-slate-300' : 'text-slate-500')}>
                {it.count}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** A 40px rounded square with the school's short name, when the logo can't show. */
export function Initials({ name, size = 40 }: { name: string; size?: number }) {
  const hues = ['#dbeafe', '#dcfce7', '#fef3c7', '#fce7f3', '#e0e7ff', '#ccfbf1'];
  const hue = hues[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % hues.length];
  const text = name
    .replace(/[^A-Za-z ]/g, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(8, size / 4),
        backgroundColor: hue,
      }}
      className="items-center justify-center"
    >
      <Text weight="bold" style={{ fontSize: Math.max(12, Math.round(size / 3)) }}>
        {text}
      </Text>
    </View>
  );
}

/** Centred message for empty, no-match and error states inside a card. */
export function StateMessage({
  icon,
  tone = 'grey',
  title,
  text,
  action,
  testID,
}: {
  icon: LucideIcon;
  tone?: 'grey' | 'red';
  title: string;
  text?: string;
  action?: ReactNode;
  testID?: string;
}) {
  return (
    <View testID={testID} className="items-center gap-2 px-5 py-14">
      <View
        className={cn(
          'mb-1 h-14 w-14 items-center justify-center rounded-full',
          tone === 'red' ? 'bg-red-50' : 'bg-slate-100',
        )}
      >
        <Icon icon={icon} size={26} rawColor={tone === 'red' ? '#b91c1c' : '#475569'} />
      </View>
      <Text weight="bold" className="text-center text-[18px] leading-[26px]">
        {title}
      </Text>
      {text ? (
        <Text className="max-w-[440px] text-center text-[14px] leading-5 text-slate-500">
          {text}
        </Text>
      ) : null}
      {action ? <View className="mt-2">{action}</View> : null}
    </View>
  );
}

export function Cap({ children, className }: { children: string; className?: string }) {
  return (
    <Text
      weight="semibold"
      className={cn('text-[12px] uppercase leading-4 tracking-[0.5px] text-slate-500', className)}
    >
      {children}
    </Text>
  );
}

/** The school's logo in a rounded square; its initials when there is none or it fails. */
export function Logo({
  logo,
  name,
  size = 40,
}: {
  logo?: string | null;
  name: string;
  size?: number;
}) {
  const r = Math.max(8, size / 4);
  return (
    <FallbackImage
      uri={resolveFileUrl(logo, appConfig.cdnUrl)}
      accessibilityIgnoresInvertColors
      style={{ width: size, height: size, borderRadius: r }}
      className="border border-slate-200"
      fallback={<Initials name={name} size={size} />}
    />
  );
}

/**
 * Form grid: fields in rows of `cols` equal columns (16px apart, 20px between rows), so a
 * short last row keeps the same column widths instead of stretching. One column below 640px.
 */
export function Grid({ cols = 2, children }: { cols?: 2 | 3; children: ReactNode }) {
  const wide = useMinWidth('sm');
  const n = wide ? cols : 1;
  const items = Children.toArray(children).filter(
    (c) => isValidElement(c) || typeof c === 'string',
  );
  const rows: ReactNode[][] = [];
  for (let i = 0; i < items.length; i += n) rows.push(items.slice(i, i + n));
  return (
    <View className="gap-5">
      {rows.map((row, r) => (
        <View key={r} className="flex-row gap-4">
          {Array.from({ length: n }, (_, c) => (
            <View key={c} style={{ flex: 1 }} className="min-w-0">
              {row[c] ?? null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
