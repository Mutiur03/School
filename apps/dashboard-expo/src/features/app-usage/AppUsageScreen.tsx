/**
 * Platform App usage page, built to the approved mockup "School app usage page" (v2): three
 * questions, each with a one-line answer and its card(s).
 *
 *   How many people use it?   28-day bar chart (light bars: Fri and Sat), app vs website today,
 *                             people this week by school
 *   Who installed it?         phones by role, newest installs
 *   Which version are they on? up to date / update waiting / can't open the app, and the people
 *                             who can't open it with the download link to send them
 *
 * Phones (< 768): 2x2 number tiles, one column, a bottom sheet for a person. Tablets and laptops:
 * four tiles in a row; from 900px of content the cards pair up in two columns; a person opens in
 * a 460px dialog. Names show to super admins only (the endpoint is super-admin only).
 */
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView as RNScrollView,
  Share,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import {
  AlertCircle,
  ArrowUp,
  Ban,
  Check,
  Copy,
  Share2,
  XIcon,
  type LucideIcon,
} from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { usePlatformKey } from '@/features/platform/ui';
import { SegPick, useContentWidth } from '@/features/sms/look';
import type { AppPhoneFilter, AppUsagePerson, AppUsageSummary } from '@/lib/api/app-usage';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { usePlatformApi } from '@/session/ApiProvider';
import { useTheme } from '@/theme/ThemeProvider';
import {
  barLabel,
  chartBars,
  initials,
  installAnswer,
  installedWhen,
  isFirstDay,
  lastUsed,
  personFacts,
  personSub,
  shortDate,
  statusBox,
  statusRows,
  unknownNote,
  updatedAgo,
  peopleAnswer,
  versionAnswer,
  type StatusRow,
} from './model';

type Section = 'use' | 'installs' | 'versions';
const STAMP_TICK_MS = 30_000;
/** Native has no clipboard package: the share sheet offers Copy, WhatsApp and Messages. */
const CAN_COPY = Platform.OS === 'web';

// ---------------------------------------------------------------- small parts

function Card({
  children,
  wide,
  className,
  tone = 'plain',
  testID,
}: {
  children: ReactNode;
  wide: boolean;
  className?: string;
  tone?: 'plain' | 'red';
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      className={cn(
        'bg-card rounded-[18px]',
        tone === 'red'
          ? 'border-[1.5px] border-red-200 dark:border-red-900'
          : 'border-border border',
        wide ? 'p-5' : 'p-4',
        className,
      )}
    >
      {children}
    </View>
  );
}

function CardHead({ title, right, wide }: { title: string; right?: ReactNode; wide: boolean }) {
  return (
    <View className="flex-row items-baseline justify-between gap-3">
      <Text weight="semibold" className={wide ? 'text-[16px]' : 'text-[15px]'}>
        {title}
      </Text>
      {right}
    </View>
  );
}

function Muted({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Text className={cn('text-[14px] text-slate-500 dark:text-slate-400', className)}>
      {children}
    </Text>
  );
}

function Question({
  id,
  title,
  answer,
  wide,
}: {
  id: string;
  title: string;
  answer: string;
  wide: boolean;
}) {
  return (
    <View className="gap-1" testID={`app-usage-q-${id}`}>
      <Text
        weight="bold"
        accessibilityRole="header"
        className={wide ? 'text-[24px] leading-[30px]' : 'text-[22px] leading-[28px]'}
      >
        {title}
      </Text>
      <Text
        className={cn(
          'text-slate-600 dark:text-slate-300',
          wide ? 'text-[17px] leading-[24px]' : 'text-[16px] leading-[23px]',
        )}
      >
        {answer}
      </Text>
    </View>
  );
}

/** A thin rounded track filled to `share` (0..1). */
function Track({
  share,
  className,
  fill = 'bg-blue-600',
  track = 'bg-slate-100 dark:bg-slate-800',
}: {
  share: number;
  className?: string;
  fill?: string;
  track?: string;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn('h-2 flex-row overflow-hidden rounded-full', track, className)}
    >
      <View
        className={cn('h-full rounded-full', fill)}
        style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }}
      />
    </View>
  );
}

/** Several parts side by side with 3px gaps (role split, version split). */
function SplitBar({ parts }: { parts: { share: number; className: string }[] }) {
  const shown = parts.filter((p) => p.share > 0);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="h-3 flex-row gap-[3px] overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
    >
      {shown.map((p, i) => (
        <View
          key={i}
          className={cn('h-full', p.className)}
          style={{ flexGrow: p.share, flexBasis: 0 }}
        />
      ))}
    </View>
  );
}

function Avatar({ name, tone, size = 40 }: { name: string; tone: 'blue' | 'red'; size?: number }) {
  return (
    <View
      className={cn(
        'shrink-0 items-center justify-center rounded-full',
        tone === 'red' ? 'bg-red-50 dark:bg-red-950' : 'bg-blue-50 dark:bg-blue-950',
      )}
      style={{ width: size, height: size }}
    >
      <Text
        weight="semibold"
        className={cn(
          size >= 52 ? 'text-[17px]' : size >= 48 ? 'text-[16px]' : 'text-[14px]',
          tone === 'red' ? 'text-red-800 dark:text-red-300' : 'text-blue-800 dark:text-blue-300',
        )}
      >
        {initials(name)}
      </Text>
    </View>
  );
}

function PersonRow({
  p,
  right,
  tone,
  first,
  wide,
  onPress,
  tall,
  testID,
}: {
  p: AppUsagePerson;
  /** false: the 60px rows of the laptop "can't open" card. */
  tall?: boolean;
  right: string;
  tone: 'blue' | 'red';
  first?: boolean;
  wide: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${p.name}, ${personSub(p)}, ${right}`}
      onPress={onPress}
      testID={testID}
      className={cn(
        tall === false ? 'min-h-[60px]' : 'min-h-16',
        'flex-row items-center py-2',
        wide
          ? 'hover:bg-accent active:bg-accent -mx-2 gap-3.5 rounded-[10px] px-2'
          : 'active:bg-accent gap-3',
        !first && 'border-t border-slate-100 dark:border-slate-800',
      )}
    >
      <Avatar name={p.name} tone={tone} />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text weight="medium" numberOfLines={1} className="text-[16px]">
          {p.name}
        </Text>
        <Muted>{personSub(p)}</Muted>
      </View>
      <Muted>{right}</Muted>
    </Pressable>
  );
}

function DarkButton({
  label,
  icon,
  onPress,
  className,
  testID,
}: {
  label: string;
  icon?: LucideIcon;
  onPress: () => void;
  className?: string;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      testID={testID}
      className={cn(
        'bg-primary hover:bg-primary/90 active:bg-primary/90 flex-row items-center justify-center gap-2 rounded-[12px]',
        className,
      )}
    >
      {icon ? <Icon icon={icon} size={18} color="primaryForeground" /> : null}
      <Text weight="semibold" color="primaryForeground" className="text-[16px]">
        {label}
      </Text>
    </Pressable>
  );
}

function LinkButton({
  label,
  onPress,
  className,
  testID,
}: {
  label: string;
  onPress: () => void;
  className?: string;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      testID={testID}
      className={cn('items-center justify-center', className)}
    >
      <Text weight="semibold" className="text-[15px] text-blue-600 dark:text-blue-400">
        {label}
      </Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------- tiles

function Tiles({
  s,
  phone,
  big,
  onJump,
}: {
  s: AppUsageSummary;
  phone: boolean;
  big: boolean;
  onJump: (to: Section) => void;
}) {
  const first = isFirstDay(s);
  const tiles: { v: string; l: string; to: Section; red?: boolean; soon?: boolean }[] = [
    { v: String(s.totals.phones), l: 'phones have the app', to: 'installs' },
    { v: String(s.totals.peopleToday), l: 'people used it today', to: 'use' },
    first
      ? { v: 'Soon', l: 'new installs, counted from today', to: 'installs', soon: true }
      : { v: String(s.totals.newThisMonth), l: 'new installs this month', to: 'installs' },
    first
      ? { v: 'Soon', l: "can't open the app, shown once they open it", to: 'versions', soon: true }
      : {
          v: String(s.totals.cantOpen),
          l: "can't open the app",
          to: 'versions',
          red: s.totals.cantOpen > 0,
        },
  ];
  return (
    <View className={cn('flex-row flex-wrap', phone ? 'gap-3' : 'gap-4')} testID="app-usage-tiles">
      {tiles.map((t) => (
        <Pressable
          key={t.l}
          accessibilityRole="link"
          accessibilityLabel={`${t.v} ${t.l}`}
          onPress={() => onJump(t.to)}
          className={cn(
            'rounded-[18px] border',
            t.red
              ? 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40'
              : 'border-border bg-card',
            phone ? 'gap-1 p-4' : big ? 'gap-1.5 p-5' : 'gap-1.5 p-4',
          )}
          // Two per row on phones, four on wider screens (gap 12 / 16).
          style={{ flexBasis: phone ? '46%' : '22%', flexGrow: 1 }}
        >
          <Text
            weight="bold"
            tabular
            className={cn(
              'tracking-[-0.5px]',
              phone
                ? 'text-[34px] leading-[40px]'
                : big
                  ? 'text-[40px] leading-[46px]'
                  : 'text-[32px] leading-[37px]',
              t.soon ? 'text-slate-400' : t.red ? 'text-red-700 dark:text-red-400' : undefined,
            )}
          >
            {t.v}
          </Text>
          <Text className="text-[15px] leading-5 text-slate-700 dark:text-slate-300">{t.l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- section 1

function UseChart({ s, wide }: { s: AppUsageSummary; wide: boolean }) {
  const { bars, avg } = useMemo(() => chartBars(s, wide ? 0 : 0.03), [s, wide]);
  const [sel, setSel] = useState<number | null>(null);
  const cur = sel ?? bars.length - 1;
  const picked = bars[cur];
  const label = picked ? barLabel(picked, s.today) : null;
  const total = s.totals.appToday + s.totals.webToday;
  return (
    <Card wide={wide} className={wide ? 'gap-3.5' : 'gap-3 pt-[18px]'} testID="app-usage-chart">
      <CardHead title="People per day" wide={wide} right={<Muted>Last 4 weeks</Muted>} />
      {label ? (
        <Text
          className={cn('text-slate-700 dark:text-slate-300', wide ? 'text-[15px]' : 'text-[14px]')}
        >
          <Text weight="semibold" className={wide ? 'text-[15px]' : 'text-[14px]'}>
            {label.title}
          </Text>
          {` · ${label.value}`}
        </Text>
      ) : null}
      <View
        role="group"
        aria-label="People per day, last 4 weeks. Choose a bar for its number."
        className={cn(
          'relative flex-row items-end',
          wide ? 'h-[180px] gap-1' : 'h-[140px] gap-[3px]',
        )}
      >
        {avg !== null ? (
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            // A zero-height box with a dashed outline: Android only dashes a border on all sides.
            className="absolute left-0 right-0 h-0 border-slate-400"
            style={{ bottom: `${avg * 100}%`, borderWidth: 0.75, borderStyle: 'dashed' }}
          />
        ) : null}
        {bars.map((b, i) => {
          const on = i === cur;
          return (
            <Pressable
              key={b.day}
              accessibilityRole="button"
              accessibilityLabel={b.aria}
              accessibilityState={{ selected: on }}
              onPress={() => setSel(i)}
              className="h-full min-w-0 flex-1 justify-end"
              testID={`app-usage-bar-${b.day}`}
            >
              <View
                className={cn(
                  'w-full',
                  wide ? 'rounded-[5px]' : 'rounded-[4px]',
                  on ? 'bg-blue-900' : b.off ? 'bg-blue-200 dark:bg-blue-900/50' : 'bg-blue-600',
                )}
                style={{ height: `${b.h * 100}%` }}
              />
            </Pressable>
          );
        })}
      </View>
      <View className="flex-row justify-between gap-2">
        <Text className="text-[13px] text-slate-500">{bars[0] ? shortDate(bars[0].day) : ''}</Text>
        <Text className="shrink text-center text-[13px] text-slate-500" numberOfLines={1}>
          {wide
            ? 'Light bars: Fri and Sat, school closed · Dashed line: usual school day'
            : 'Dashed line: usual day'}
        </Text>
        <Text className="text-[13px] text-slate-500">Today</Text>
      </View>
      <View
        className={cn(
          'border-t border-slate-100 dark:border-slate-800',
          wide ? 'flex-row items-center gap-3.5 pt-3.5' : 'gap-2 pt-3',
        )}
      >
        <Track
          share={total ? s.totals.appToday / total : 0}
          track="bg-blue-100 dark:bg-blue-950"
          className={wide ? 'w-40 shrink-0' : undefined}
        />
        <Text
          className={cn(
            'text-slate-700 dark:text-slate-300',
            wide ? 'flex-1 text-[15px]' : 'text-[14px] leading-5',
          )}
        >
          Today <Text weight="bold">{s.totals.appToday}</Text> used the phone app and{' '}
          <Text weight="bold">{s.totals.webToday}</Text> used the website.
          {wide ? '' : ' Light bars are Fridays and Saturdays, when school is closed.'}
        </Text>
      </View>
    </Card>
  );
}

function BySchool({ s, wide }: { s: AppUsageSummary; wide: boolean }) {
  const top = Math.max(1, ...s.schools.map((x) => x.peopleThisWeek));
  return (
    <Card wide={wide} className="gap-1" testID="app-usage-schools">
      <View className="pb-1.5">
        <CardHead title="By school" wide={wide} right={<Muted>people this week</Muted>} />
      </View>
      {s.schools.map((x) => (
        <View key={x.id} className="gap-1.5 py-2.5">
          <View className="flex-row items-baseline justify-between gap-2">
            <Text weight="medium" className="shrink text-[15px]" numberOfLines={1}>
              {x.name}
            </Text>
            <Text
              weight="bold"
              tabular
              className={cn('text-[16px]', x.peopleThisWeek ? undefined : 'text-slate-400')}
            >
              {x.peopleThisWeek ? x.peopleThisWeek : 'No one yet'}
            </Text>
          </View>
          <Track share={x.peopleThisWeek / top} />
        </View>
      ))}
    </Card>
  );
}

// ---------------------------------------------------------------- section 2

function Roles({ s, wide }: { s: AppUsageSummary; wide: boolean }) {
  const rows = [
    { l: 'Students', v: s.roles.student, c: 'bg-blue-600' },
    { l: 'Teachers', v: s.roles.teacher, c: 'bg-blue-300' },
    { l: 'Admins', v: s.roles.admin, c: 'bg-blue-100 dark:bg-blue-900' },
  ];
  if (!wide) {
    return (
      <Card wide={false} className="flex-row gap-2" testID="app-usage-roles">
        {rows.map((r, i) => (
          <View
            key={r.l}
            className={cn(
              'flex-1 gap-0.5',
              i > 0 && 'border-l border-slate-100 pl-3 dark:border-slate-800',
            )}
          >
            <Text weight="bold" tabular className="text-[24px] leading-[30px]">
              {r.v}
            </Text>
            <Text className="text-[14px] text-slate-600 dark:text-slate-400">{r.l}</Text>
          </View>
        ))}
      </Card>
    );
  }
  const all = rows.reduce((a, r) => a + r.v, 0) || 1;
  return (
    <Card wide className="gap-4" testID="app-usage-roles">
      <Text weight="semibold" className="text-[16px]">
        Phones by role
      </Text>
      <SplitBar parts={rows.map((r) => ({ share: r.v / all, className: r.c }))} />
      {rows.map((r) => (
        <View key={r.l} className="flex-row items-center gap-3 py-1">
          <View className={cn('h-3 w-3 rounded-[4px]', r.c)} />
          <Text className="flex-1 text-[16px]">{r.l}</Text>
          <Text weight="bold" tabular className="text-[20px]">
            {r.v}
          </Text>
        </View>
      ))}
      <Muted className="border-t border-slate-100 pt-3 leading-5 dark:border-slate-800">
        A person with two phones counts twice.
      </Muted>
    </Card>
  );
}

function Newest({
  s,
  wide,
  onOpen,
  onAll,
}: {
  s: AppUsageSummary;
  wide: boolean;
  onOpen: (p: AppUsagePerson) => void;
  onAll: () => void;
}) {
  const all = `See all ${s.totals.phones} phone${s.totals.phones === 1 ? '' : 's'}`;
  return (
    <Card wide={wide} className={wide ? 'px-5 py-3' : 'px-4 py-2'} testID="app-usage-newest">
      <View
        className={cn('flex-row items-center justify-between', wide ? 'pb-1 pt-2' : 'pb-1 pt-2')}
      >
        <Text weight="semibold" className={wide ? 'text-[16px]' : 'text-[15px]'}>
          Newest installs
        </Text>
        {wide ? <LinkButton label={all} onPress={onAll} className="min-h-10 px-1" /> : null}
      </View>
      {s.newest.length === 0 ? (
        <Muted className="py-3">No phones yet.</Muted>
      ) : (
        s.newest.map((p, i) => (
          <PersonRow
            key={p.id}
            p={p}
            right={installedWhen(p.firstSeenAt, s.today)}
            tone="blue"
            first={i === 0}
            wide={wide}
            onPress={() => onOpen(p)}
            testID={`app-usage-new-${p.id}`}
          />
        ))
      )}
      {!wide ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAll}
          testID="app-usage-all"
          className="border-border active:bg-accent bg-card mb-2 mt-1 min-h-12 items-center justify-center rounded-[12px] border"
        >
          <Text weight="semibold" className="text-[15px]">
            {all}
          </Text>
        </Pressable>
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------- section 3

const STATUS_LOOK: Record<
  StatusRow['key'],
  { icon: LucideIcon; bg: string; fg: string; bar: string }
> = {
  upToDate: {
    icon: Check,
    bg: 'bg-green-100 dark:bg-green-950',
    fg: '#15803d',
    bar: 'bg-green-600',
  },
  updateWaiting: {
    icon: ArrowUp,
    bg: 'bg-amber-100 dark:bg-amber-950',
    fg: '#b45309',
    bar: 'bg-amber-500',
  },
  cantOpen: { icon: Ban, bg: 'bg-red-100 dark:bg-red-950', fg: '#b91c1c', bar: 'bg-red-600' },
};

function Versions({ s, wide }: { s: AppUsageSummary; wide: boolean }) {
  const rows = statusRows(s);
  const note = unknownNote(s);
  return (
    <Card wide={wide} className="gap-1.5" testID="app-usage-versions">
      <View className={wide ? 'mb-2' : 'mb-1.5'}>
        <SplitBar
          parts={rows.map((r) => ({ share: r.share, className: STATUS_LOOK[r.key].bar }))}
        />
      </View>
      {rows.map((r, i) => {
        const look = STATUS_LOOK[r.key];
        return (
          <View
            key={r.key}
            className={cn(
              'flex-row items-center',
              wide ? 'gap-3.5 py-3' : 'gap-3 py-2.5',
              i > 0 && 'border-t border-slate-100 dark:border-slate-800',
            )}
            testID={`app-usage-status-${r.key}`}
          >
            <View
              className={cn('shrink-0 items-center justify-center rounded-full', look.bg)}
              style={{ width: wide ? 40 : 36, height: wide ? 40 : 36 }}
            >
              <Icon icon={look.icon} size={wide ? 20 : 18} rawColor={look.fg} />
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
              <Text weight="semibold" className="text-[16px]">
                {r.label}
              </Text>
              <Muted className="leading-[19px]">{r.note}</Muted>
            </View>
            <Text
              weight="bold"
              tabular
              className={cn(
                wide ? 'text-[24px]' : 'text-[22px]',
                r.n === 0
                  ? 'text-slate-400'
                  : r.key === 'cantOpen'
                    ? 'text-red-700 dark:text-red-400'
                    : undefined,
              )}
            >
              {r.n}
            </Text>
          </View>
        );
      })}
      {note ? (
        <Muted
          className={cn(
            'border-t border-slate-100 leading-5 dark:border-slate-800',
            wide ? 'pt-2.5' : 'pt-2',
          )}
        >
          {note}
        </Muted>
      ) : null}
    </Card>
  );
}

function useSendLink(url: string | null) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const send = async () => {
    if (!url) {
      toast.error("There's no download link yet.");
      return;
    }
    if (CAN_COPY) {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        toast.success('Download link copied.');
      } catch {
        toast.error("Couldn't copy the link.");
      }
      return;
    }
    await Share.share({ message: url }).catch(() => undefined);
  };
  const label = CAN_COPY
    ? copied
      ? 'Link copied'
      : 'Copy the download link'
    : 'Send the download link';
  return { send, label, icon: CAN_COPY ? Copy : Share2 };
}

function Blocked({
  s,
  wide,
  onOpen,
  onAll,
  link,
}: {
  s: AppUsageSummary;
  wide: boolean;
  onOpen: (p: AppUsagePerson) => void;
  onAll: () => void;
  link: ReturnType<typeof useSendLink>;
}) {
  const n = s.totals.cantOpen;
  const waiting = s.versions.updateWaiting;
  const helper = CAN_COPY
    ? 'Paste it in WhatsApp or a text to them.'
    : 'Send it by WhatsApp or a text.';
  const allLabel = wide
    ? `See all ${n}`
    : waiting
      ? `See all ${n}, and the ${waiting} waiting to update`
      : `See all ${n}`;
  return (
    <Card wide={wide} tone="red" className="gap-1" testID="app-usage-blocked">
      <Text weight="semibold" className={wide ? 'text-[18px]' : 'text-[17px]'}>
        {n === 1 ? "This person can't open the app" : `These ${n} can't open the app`}
      </Text>
      <Text
        className={cn(
          'pb-1.5 text-slate-600 dark:text-slate-300',
          wide ? 'text-[15px] leading-[21px]' : 'text-[14px] leading-5',
        )}
      >
        Their version is too old. Send them the download link so they can reinstall.
      </Text>
      {s.cantOpen.map((p) => (
        <PersonRow
          key={p.id}
          p={p}
          right={lastUsed(p.lastSeenAt, s.today)}
          tone="red"
          wide={wide}
          tall={!wide}
          onPress={() => onOpen(p)}
          testID={`app-usage-blocked-${p.id}`}
        />
      ))}
      {wide ? (
        <>
          <View className="flex-row flex-wrap items-center gap-3 pt-3">
            <DarkButton
              label={link.label}
              icon={link.icon}
              onPress={() => void link.send()}
              className="min-h-12 px-5"
              testID="app-usage-copy"
            />
            <LinkButton
              label={allLabel}
              onPress={onAll}
              className="min-h-12 px-3"
              testID="app-usage-blocked-all"
            />
          </View>
          <Text className="pt-1 text-[13px] text-slate-500">{helper}</Text>
        </>
      ) : (
        <>
          <DarkButton
            label={link.label}
            icon={link.icon}
            onPress={() => void link.send()}
            className="mt-2 min-h-[52px]"
            testID="app-usage-copy"
          />
          <Text className="pt-1 text-center text-[13px] text-slate-500">{helper}</Text>
          <LinkButton
            label={allLabel}
            onPress={onAll}
            className="min-h-11"
            testID="app-usage-blocked-all"
          />
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- person view

function PersonView({
  p,
  today,
  phone,
  onClose,
  link,
}: {
  p: AppUsagePerson | null;
  today: string;
  phone: boolean;
  onClose: () => void;
  link: ReturnType<typeof useSendLink>;
}) {
  const insets = useSafeAreaInsets();
  const { shadows } = useTheme();
  const last = useRef(p);
  if (p) last.current = p;
  const shown = p ?? last.current;
  if (!shown) return null;
  const box = statusBox(shown.status);
  const red = shown.status === 'cantOpen';
  const boxTone =
    shown.status === 'cantOpen'
      ? [
          'bg-red-50 dark:bg-red-950/50',
          'text-red-800 dark:text-red-300',
          'text-red-900 dark:text-red-200',
        ]
      : shown.status === 'updateWaiting'
        ? [
            'bg-amber-50 dark:bg-amber-950/50',
            'text-amber-800 dark:text-amber-300',
            'text-amber-900 dark:text-amber-200',
          ]
        : shown.status === 'upToDate'
          ? [
              'bg-green-50 dark:bg-green-950/50',
              'text-green-800 dark:text-green-300',
              'text-green-900 dark:text-green-200',
            ]
          : ['bg-muted', 'text-foreground', 'text-slate-600 dark:text-slate-300'];
  const canSend = shown.status === 'cantOpen' || shown.status === 'updateWaiting';
  const facts = personFacts(shown, today);
  const body = (
    <>
      <View className={cn('flex-row items-center', phone ? 'gap-3' : 'gap-3.5')}>
        <Avatar name={shown.name} tone={red ? 'red' : 'blue'} size={phone ? 48 : 52} />
        <View className="min-w-0 flex-1">
          <Text
            weight="semibold"
            numberOfLines={1}
            className={phone ? 'text-[19px]' : 'text-[20px]'}
          >
            {shown.name}
          </Text>
          <Text className="text-[15px] text-slate-500 dark:text-slate-400">{personSub(shown)}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          className="hover:bg-accent active:bg-accent h-11 w-11 items-center justify-center rounded-[10px]"
        >
          <Icon icon={XIcon} size={20} color="mutedForeground" />
        </Pressable>
      </View>
      <View className={cn('gap-1 rounded-[14px] px-4 py-3.5', boxTone[0])}>
        <Text weight="semibold" className={cn('text-[16px]', boxTone[1])}>
          {box.title}
        </Text>
        <Text
          className={cn(phone ? 'text-[14px] leading-5' : 'text-[15px] leading-[21px]', boxTone[2])}
        >
          {box.body}
        </Text>
      </View>
      <View>
        {facts.map((f, i) => (
          <View
            key={f.l}
            className={cn(
              'flex-row justify-between gap-3 py-3',
              i > 0 && 'border-t border-slate-100 dark:border-slate-800',
            )}
          >
            <Text className="text-[15px] text-slate-500 dark:text-slate-400">{f.l}</Text>
            <Text weight="medium" className="shrink text-right text-[15px]">
              {f.v}
            </Text>
          </View>
        ))}
      </View>
    </>
  );
  return (
    <AnimatedModal visible={!!p} onRequestClose={onClose} variant={phone ? 'sheet' : 'center'}>
      <View className={cn('flex-1', phone ? 'justify-end' : 'items-center justify-center p-6')}>
        <Pressable accessibilityLabel="Close" className="absolute inset-0" onPress={onClose} />
        <View
          accessibilityViewIsModal
          aria-label={shown.name}
          testID="app-usage-person"
          className={cn(
            'bg-card w-full',
            phone
              ? 'gap-4 rounded-t-[22px] px-5 pt-2'
              : 'max-w-[460px] gap-[18px] rounded-[20px] p-6',
          )}
          style={{ boxShadow: shadows.popover, paddingBottom: phone ? 28 + insets.bottom : 24 }}
        >
          {phone ? (
            <View className="items-center">
              <View className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
            </View>
          ) : null}
          {body}
          {phone ? (
            canSend ? (
              <DarkButton
                label={link.label}
                onPress={() => void link.send()}
                className="min-h-[52px]"
              />
            ) : null
          ) : (
            <View className="flex-row justify-end gap-2.5">
              <Pressable
                accessibilityRole="button"
                onPress={onClose}
                className="border-border bg-card hover:bg-accent min-h-12 items-center justify-center rounded-[12px] border px-[18px]"
              >
                <Text weight="semibold" className="text-[16px]">
                  Close
                </Text>
              </Pressable>
              {canSend ? (
                <DarkButton
                  label={link.label}
                  onPress={() => void link.send()}
                  className="min-h-12 px-5"
                />
              ) : null}
            </View>
          )}
        </View>
      </View>
    </AnimatedModal>
  );
}

// ---------------------------------------------------------------- phone list ("See all")

const FILTERS: { value: AppPhoneFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'cantOpen', label: "Can't open" },
  { value: 'updateWaiting', label: 'Waiting' },
  { value: 'upToDate', label: 'Up to date' },
  { value: 'unknown', label: 'Not known' },
];

function PhoneList({
  open,
  initial,
  today,
  wide,
  onClose,
  onOpen,
}: {
  open: boolean;
  initial: AppPhoneFilter;
  today: string;
  wide: boolean;
  onClose: () => void;
  onOpen: (p: AppUsagePerson) => void;
}) {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const [filter, setFilter] = useState<AppPhoneFilter>(initial);
  useEffect(() => {
    if (open) setFilter(initial);
  }, [open, initial]);
  const q = useQuery({
    queryKey: key('app-usage', 'phones', filter),
    queryFn: ({ signal }) => platform.appPhones(filter, signal),
    enabled: open,
    staleTime: 60_000,
  });
  const rows = q.data ?? [];
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Phones with the app"
      size="xl"
      testID="app-usage-phones"
    >
      <View style={{ marginHorizontal: -2 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <SegPick
            options={FILTERS}
            value={filter}
            onChange={setFilter}
            label="Show"
            testID="app-usage-filter"
          />
        </ScrollView>
      </View>
      {q.isLoading ? (
        <Muted className="py-4">Loading…</Muted>
      ) : q.isError ? (
        <Muted className="py-4">Couldn't load the phones. Close and try again.</Muted>
      ) : rows.length === 0 ? (
        <Muted className="py-4">No phones here.</Muted>
      ) : (
        <View>
          {rows.map((p, i) => (
            <PersonRow
              key={p.id}
              p={p}
              right={lastUsed(p.lastSeenAt, today)}
              tone={p.status === 'cantOpen' ? 'red' : 'blue'}
              first={i === 0}
              wide={wide}
              onPress={() => onOpen(p)}
            />
          ))}
        </View>
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------- loading and error

function Loading({ phone }: { phone: boolean }) {
  const block = 'rounded-[18px] bg-slate-200 dark:bg-slate-800';
  return (
    <View
      aria-busy
      accessibilityLabel="Loading app usage"
      className={cn('gap-3', phone ? 'px-5 py-6' : 'p-8')}
      testID="app-usage-loading"
    >
      <View className="h-4 w-3/5 rounded-[6px] bg-slate-200 dark:bg-slate-800" />
      <View className={cn('flex-row flex-wrap', phone ? 'gap-3' : 'gap-4')}>
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            className={cn(block, 'h-[108px]')}
            style={{ flexBasis: phone ? '46%' : '22%', flexGrow: 1 }}
          />
        ))}
      </View>
      <View className="mt-6 h-6 w-[70%] rounded-[6px] bg-slate-200 dark:bg-slate-800" />
      <View className={cn(block, 'h-[260px]')} />
    </View>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <View role="alert" className="items-center gap-3 px-8 pt-24" testID="app-usage-error">
      <View className="h-14 w-14 items-center justify-center rounded-full bg-red-50 dark:bg-red-950">
        <Icon icon={AlertCircle} size={26} rawColor="#b91c1c" />
      </View>
      <Text weight="semibold" className="text-center text-[20px]">
        Couldn't load app usage
      </Text>
      <Text className="text-center text-[15px] leading-[22px] text-slate-600 dark:text-slate-300">
        Check your connection, then try again.
      </Text>
      <DarkButton
        label="Try again"
        onPress={onRetry}
        className="mt-2 min-h-12 px-6"
        testID="app-usage-retry"
      />
    </View>
  );
}

// ---------------------------------------------------------------- screen

export function AppUsageScreen() {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const { width: win } = useWindowDimensions();
  const phone = win < 768;
  const { width: cw, onLayout } = useContentWidth();
  // Laptop layout (two columns, roomier tiles) once the page column has 900px inside its padding.
  const two = !phone && cw - 64 >= 900;
  const q = useQuery({
    queryKey: key('app-usage'),
    queryFn: ({ signal }) => platform.appUsage(signal),
    staleTime: 60_000,
  });
  const s = q.data;

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), STAMP_TICK_MS);
    return () => clearInterval(t);
  }, []);
  const stamp = s ? `All schools · ${updatedAgo(s.updatedAt, now)}` : 'All schools';

  const scroll = useRef<RNScrollView | null>(null);
  const tops = useRef<Record<Section, number>>({ use: 0, installs: 0, versions: 0 });
  const at = (k: Section) => (e: LayoutChangeEvent) => {
    tops.current[k] = e.nativeEvent.layout.y;
  };
  // Section tops are measured inside the padded content, so add the top padding back.
  const padTop = phone ? 20 : two ? 32 : 24;
  const jump = (k: Section) =>
    scroll.current?.scrollTo({ y: Math.max(0, tops.current[k] + padTop - 8), animated: true });

  const [person, setPerson] = useState<AppUsagePerson | null>(null);
  const [list, setList] = useState<{ open: boolean; filter: AppPhoneFilter }>({
    open: false,
    filter: 'all',
  });
  const link = useSendLink(s?.downloadUrl ?? null);
  const openFromList = (p: AppUsagePerson) => {
    setList((l) => ({ ...l, open: false }));
    setPerson(p);
  };

  const pad = phone
    ? { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 32 }
    : two
      ? { paddingHorizontal: 32, paddingTop: 32, paddingBottom: 48 }
      : { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 40 };
  const gap = phone ? 'gap-10' : 'gap-12';
  const pair = two ? 'flex-row items-start gap-4' : 'gap-4';
  const first = s ? isFirstDay(s) : false;

  return (
    <View className="bg-background flex-1" onLayout={onLayout} testID="app-usage-screen">
      {!phone ? <NavbarSlot note={stamp} /> : null}
      {q.isLoading ? (
        <Loading phone={phone} />
      ) : q.isError || !s ? (
        <Failed onRetry={() => void q.refetch()} />
      ) : (
        <RNScrollView
          ref={scroll}
          contentContainerStyle={pad}
          refreshControl={
            <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />
          }
        >
          <View className={cn('w-full max-w-[1184px] self-center', gap)}>
            <View className={phone ? 'gap-3.5' : 'gap-4'}>
              {phone ? <Text className="text-[14px] text-slate-500">{stamp}</Text> : null}
              {first ? (
                <View
                  role="status"
                  className="rounded-[14px] bg-blue-50 px-4 py-3.5 dark:bg-blue-950/50"
                >
                  <Text className="text-[15px] leading-[22px] text-blue-900 dark:text-blue-200">
                    Counting started today. Daily numbers and versions fill in as people open the
                    new app.
                  </Text>
                </View>
              ) : null}
              <Tiles s={s} phone={phone} big={two} onJump={jump} />
            </View>

            <View
              onLayout={at('use')}
              className={phone ? 'gap-3.5' : 'gap-4'}
              testID="app-usage-use"
            >
              <Question
                id="use"
                title="How many people use it?"
                answer={peopleAnswer(s)}
                wide={!phone}
              />
              <View className={pair}>
                <View className={two ? 'min-w-0' : undefined} style={two ? { flex: 3 } : undefined}>
                  <UseChart s={s} wide={!phone} />
                </View>
                <View className={two ? 'min-w-0' : undefined} style={two ? { flex: 2 } : undefined}>
                  <BySchool s={s} wide={!phone} />
                </View>
              </View>
            </View>

            <View
              onLayout={at('installs')}
              className={phone ? 'gap-3.5' : 'gap-4'}
              testID="app-usage-installs"
            >
              <Question
                id="installs"
                title="Who installed it?"
                answer={installAnswer(s)}
                wide={!phone}
              />
              <View className={pair}>
                <View className={two ? 'min-w-0 flex-1' : undefined}>
                  <Roles s={s} wide={!phone} />
                </View>
                <View className={two ? 'min-w-0 flex-1' : undefined}>
                  <Newest
                    s={s}
                    wide={!phone}
                    onOpen={setPerson}
                    onAll={() => setList({ open: true, filter: 'all' })}
                  />
                </View>
              </View>
            </View>

            <View
              onLayout={at('versions')}
              className={phone ? 'gap-3.5' : 'gap-4'}
              testID="app-usage-versions-section"
            >
              <Question
                id="versions"
                title="Which version are they on?"
                answer={versionAnswer(s)}
                wide={!phone}
              />
              <View className={pair}>
                <View className={two ? 'min-w-0 flex-1' : undefined}>
                  <Versions s={s} wide={!phone} />
                </View>
                {!first && s.totals.cantOpen > 0 ? (
                  <View className={two ? 'min-w-0 flex-1' : undefined}>
                    <Blocked
                      s={s}
                      wide={!phone}
                      onOpen={setPerson}
                      onAll={() => setList({ open: true, filter: 'cantOpen' })}
                      link={link}
                    />
                  </View>
                ) : null}
              </View>
            </View>

            <Text
              className={cn(
                'text-slate-500',
                phone ? 'text-[13px] leading-[19px]' : 'text-[14px] leading-5',
              )}
            >
              Counts phones and tablets that signed in to the app. Names show only to super admins.
              Phone numbers and IP addresses are never shown.
            </Text>
          </View>
        </RNScrollView>
      )}
      <PersonView
        p={person}
        today={s?.today ?? ''}
        phone={phone}
        onClose={() => setPerson(null)}
        link={link}
      />
      <PhoneList
        open={list.open}
        initial={list.filter}
        today={s?.today ?? ''}
        wide={!phone}
        onClose={() => setList((l) => ({ ...l, open: false }))}
        onOpen={openFromList}
      />
    </View>
  );
}
