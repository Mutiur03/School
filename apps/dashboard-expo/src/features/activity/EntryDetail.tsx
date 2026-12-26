/**
 * One entry: who, when, on what and from about where, then the old and new values when it has
 * them. Wide screens: a 680px dialog. Phones: a full screen with back.
 */
import type { ActivityChange, ActivityEntry, ActivityItem } from '@school/shared-schemas';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ChevronLeft, ChevronRight } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { FinanceDialog, Note, TableHead, TableRow, type Col } from '@/features/finance/kit';
import { Card, FilterChips } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import { EntryTile, schoolName } from './ActivityParts';
import {
  changeTabs,
  dayText,
  detailOf,
  deviceText,
  failedAdvice,
  failedText,
  placeText,
  today,
  triesText,
  whenText,
  whoOf,
  type ChangeTab,
} from './model';
import { useActivityKey } from './queries';

const PLACE_NOTE =
  'Place comes from the internet connection. On mobile data the city can be wrong.';
const NO_PLACE_NOTE = 'The internet connection gave no place for this one.';

function facts(item: ActivityItem, platform: boolean, phone: boolean): [string, string][] {
  const who = whoOf(item);
  return [
    item.action === 'failed' ? ['Tries', triesText(item)] : ['Who', `${who.name}, ${who.role}`],
    ['When', whenText(item, !phone)],
    ['Device', deviceText(item)],
    ['Place, approximate', placeText(item)],
    ...(platform ? ([['School', schoolName(item)]] as [string, string][]) : []),
    ...(platform && item.ip ? ([['IP address', item.ip]] as [string, string][]) : []),
  ];
}

function Facts({ rows, cols }: { rows: [string, string][]; cols: 2 | 4 }) {
  const lines: [string, string][][] = [];
  for (let i = 0; i < rows.length; i += cols) lines.push(rows.slice(i, i + cols));
  return (
    <View className="gap-3.5">
      {lines.map((line, i) => (
        <View key={i} className="flex-row gap-3">
          {Array.from({ length: cols }, (_, c) => (
            <View key={c} style={{ flex: 1 }} className="min-w-0 gap-0.5">
              {line[c] ? (
                <>
                  <Text className="text-[13px] leading-[18px] text-slate-500">{line[c][0]}</Text>
                  <Text
                    selectable
                    weight="medium"
                    className={cols === 2 ? 'text-[15px] leading-5' : 'text-[14px] leading-5'}
                  >
                    {line[c][1]}
                  </Text>
                </>
              ) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const PEOPLE_COLS: readonly Col[] = [
  { label: 'Roll', w: 11 },
  { label: 'Student', w: 35 },
  { label: 'Part', w: 24 },
  { label: 'Before', w: 15, right: true },
  { label: 'After', w: 15, right: true },
];
const FIRST_COLS: readonly Col[] = [
  { label: 'Roll', w: 11 },
  { label: 'Student', w: 38 },
  { label: 'Part', w: 34 },
  { label: 'Entry', w: 17, right: true },
];
/** First attendance of the day: the status is all there is to say. */
const STATUS_COLS: readonly Col[] = [
  { label: 'Roll', w: 11 },
  { label: 'Student', w: 60 },
  { label: 'Status', w: 29, right: true },
];
const VALUE_COLS: readonly Col[] = [
  { label: 'What', w: 34 },
  { label: 'Before', w: 33 },
  { label: 'After', w: 33 },
];
const ONE_COLS: readonly Col[] = [
  { label: 'What', w: 34 },
  { label: 'Value', w: 66 },
];

const none = (v: string | null) => v ?? 'None';
const strong = (v: string | null) => (
  <Text key="v" weight="semibold" className="text-[14px] leading-5">
    {none(v)}
  </Text>
);
const old = (v: string | null) => (
  <Text key="o" className="text-[14px] leading-5 text-slate-500">
    {none(v)}
  </Text>
);

/** Wide screens: a plain table, edge to edge in the dialog. */
function WideChanges({ tab }: { tab: ChangeTab }) {
  const first = tab.id === 'first';
  const status = first && tab.people && tab.rows.every((r) => r.label === r.after);
  const cols = tab.people
    ? status
      ? STATUS_COLS
      : first
        ? FIRST_COLS
        : PEOPLE_COLS
    : first
      ? ONE_COLS
      : VALUE_COLS;
  const cells = (r: ActivityChange): ReactNode[] =>
    tab.people
      ? [
          r.roll === undefined ? '–' : String(r.roll),
          <Text key="n" weight="semibold" numberOfLines={1} className="text-[14px] leading-5">
            {r.who ?? '–'}
          </Text>,
          ...(status ? [] : [r.label]),
          ...(first ? [strong(r.after)] : [old(r.before), strong(r.after)]),
        ]
      : [r.label, ...(first ? [strong(r.after)] : [old(r.before), strong(r.after)])];
  return (
    <View testID="activity-changes">
      <TableHead cols={cols} />
      {tab.rows.map((r, i) => (
        <TableRow key={i} cols={cols} cells={cells(r)} height={48} />
      ))}
    </View>
  );
}

function Box({ label, value, after }: { label: string; value: string | null; after?: boolean }) {
  return (
    <View
      style={{ flex: 1 }}
      className={cn(
        'min-w-0 gap-0.5 rounded-[10px] border px-3 py-2.5',
        after ? 'border-slate-400 bg-white' : 'border-slate-200 bg-slate-50',
      )}
    >
      <Text className="text-[12px] leading-4 text-slate-500">{label}</Text>
      <Text
        weight={after ? 'semibold' : 'regular'}
        className={cn('text-[16px] leading-6', !after && 'text-slate-700')}
      >
        {none(value)}
      </Text>
    </View>
  );
}

/** Phones: a line per student, or a before and after pair per value. */
function PhoneChanges({ tab }: { tab: ChangeTab }) {
  const first = tab.id === 'first';
  return (
    <View testID="activity-changes">
      {tab.rows.map((r, i) =>
        tab.people || first ? (
          <View
            key={i}
            className="min-h-[49px] flex-row items-center gap-3 border-t border-slate-100 px-4 py-2.5"
          >
            <View style={{ flex: 1 }} className="min-w-0">
              <Text weight="medium" className="text-[15px] leading-[22px]">
                {r.who ?? r.label}
              </Text>
              {r.who && r.label !== r.after ? (
                <Text className="text-[13px] leading-[18px] text-slate-500">
                  {[r.roll === undefined ? null : `Roll ${r.roll}`, r.label]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              ) : null}
            </View>
            {first ? null : (
              <>
                <Text className="text-[14px] text-slate-500">{none(r.before)}</Text>
                <Icon icon={ChevronRight} size={16} rawColor="#64748b" />
              </>
            )}
            {r.who && r.label === r.after ? (
              <Text className="text-[14px] text-slate-500">
                {r.roll === undefined ? r.after : `Roll ${r.roll}`}
              </Text>
            ) : (
              <Text weight="semibold" className="shrink text-right text-[15px] leading-5">
                {none(r.after)}
              </Text>
            )}
          </View>
        ) : (
          <View key={i} className="gap-2 border-t border-slate-100 px-4 py-3.5">
            <Text weight="semibold" className="text-[14px] leading-5">
              {r.label}
            </Text>
            <View className="flex-row items-center gap-2">
              <Box label="Before" value={r.before} />
              <Icon icon={ChevronRight} size={18} rawColor="#64748b" />
              <Box label="After" value={r.after} after />
            </View>
          </View>
        ),
      )}
    </View>
  );
}

const COUNT_COLOR: Record<string, string> = { Present: '#166534', Absent: '#b91c1c' };

function Counts({ counts }: { counts: { label: string; value: number }[] }) {
  return (
    <View className="flex-row gap-3" testID="activity-counts">
      {counts.map((c) => (
        <View key={c.label} style={{ flex: 1 }} className="min-w-0">
          <Text className="text-[13px] leading-[18px] text-slate-500">{c.label}</Text>
          <Text
            weight="bold"
            tabular
            className="text-[22px] leading-[30px]"
            style={COUNT_COLOR[c.label] && c.value ? { color: COUNT_COLOR[c.label] } : undefined}
          >
            {c.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Heading and line over a list, or the two chips when an entry has both lists. */
function listHead(tab: ChangeTab, item: ActivityItem): { title: string; sub?: string } {
  if (tab.id === 'changed') return { title: 'What changed' };
  if (item.area === 'attendance') {
    const same = tab.rows.every((r) => r.after === tab.rows[0]!.after);
    return {
      title: same ? (tab.rows[0]!.after ?? '') : 'Not present',
      sub: 'First save of the day, so there are no old values.',
    };
  }
  return { title: 'What was saved', sub: 'Saved for the first time, so there are no old values.' };
}

function Changes({ entry, phone }: { entry: ActivityEntry; phone: boolean }) {
  const tabs = changeTabs(entry.changes);
  const [picked, setPicked] = useState<ChangeTab['id']>('changed');
  const tab = tabs.find((t) => t.id === picked) ?? tabs[0];
  const counts = entry.changes?.counts ?? [];
  const more = entry.changes?.more ?? 0;
  if (!tab && !counts.length) return null;

  const head = tab ? listHead(tab, entry) : null;
  const top =
    tabs.length > 1 && tab ? (
      <FilterChips
        testID="activity-tabs"
        value={tab.id}
        onChange={setPicked}
        items={tabs.map((t) => ({ id: t.id, label: `${t.label} ${t.rows.length}` }))}
      />
    ) : head ? (
      <View>
        <Text weight="semibold" className="text-[16px] leading-6">
          {head.title}
        </Text>
        {head.sub ? (
          <Text className="text-[13px] leading-[18px] text-slate-500">{head.sub}</Text>
        ) : null}
      </View>
    ) : null;
  const rest = more ? (
    <Text className="border-t border-slate-100 px-4 py-3 text-[13px] text-slate-500">
      {`And ${more} more, not listed here.`}
    </Text>
  ) : null;

  if (phone) {
    return (
      <>
        {counts.length ? (
          <Card flush>
            <View className="p-4">
              <Counts counts={counts} />
            </View>
          </Card>
        ) : null}
        {tab ? (
          <Card flush>
            <View className="px-4 py-3">{top}</View>
            <PhoneChanges tab={tab} />
            {rest}
          </Card>
        ) : null}
      </>
    );
  }
  return (
    <View className="-mx-5 -mb-5 border-t border-slate-200">
      {counts.length ? (
        <View className="border-b border-slate-100 px-5 py-3.5">
          <Counts counts={counts} />
        </View>
      ) : null}
      {tab ? (
        <>
          <View className="px-5 py-3.5">{top}</View>
          <WideChanges tab={tab} />
          {rest}
        </>
      ) : null}
    </View>
  );
}

export function EntryDetail({
  item,
  platform,
  onClose,
}: {
  item: ActivityItem | null;
  platform: boolean;
  onClose: () => void;
}) {
  const { activity } = useApi();
  const key = useActivityKey();
  const phone = useBreakpoint() === 'mobile';
  const insets = useSafeAreaInsets();
  // Keep the last entry on screen while the dialog closes.
  const last = useRef(item);
  if (item) last.current = item;
  const e = item ?? last.current;
  const q = useQuery({
    queryKey: key('entry', e?.id),
    queryFn: ({ signal }) => activity.one(e!.id, signal),
    enabled: !!item,
    staleTime: 60_000,
  });
  if (!e) return null;

  const failed = e.action === 'failed';
  const sub = failed ? failedText(e) : detailOf(e);
  const advice = failedAdvice(e, platform);
  const hint = (
    <Text className="text-[13px] leading-[18px] text-slate-500">
      {e.location ? PLACE_NOTE : NO_PLACE_NOTE}
    </Text>
  );
  const below = (
    <>
      {advice ? <Note tone="warn" text={advice} /> : null}
      {failed ? (
        <Text className="text-[13px] leading-[18px] text-slate-500">
          Passwords that people type are never saved here.
        </Text>
      ) : null}
      {q.data ? (
        <Changes key={e.id} entry={q.data} phone={phone} />
      ) : q.isError ? (
        <Note
          tone="error"
          text="Couldn’t load what changed."
          action={
            <Button
              size="sm"
              variant="outline"
              label="Try again"
              onPress={() => void q.refetch()}
            />
          }
        />
      ) : (
        <Skeleton height={48} className="rounded-[10px]" />
      )}
    </>
  );

  if (!phone) {
    return (
      <FinanceDialog
        open={item !== null}
        onClose={onClose}
        width={680}
        testID="activity-entry"
        title={e.title}
        sub={sub || undefined}
        lead={<EntryTile item={e} size={44} />}
      >
        <Facts rows={facts(e, platform, false)} cols={4} />
        {hint}
        {below}
      </FinanceDialog>
    );
  }
  return (
    <AnimatedModal visible={item !== null} onRequestClose={onClose} variant="sheet" fullScreen>
      <View
        className="bg-white"
        style={{ flex: 1, paddingTop: insets.top }}
        testID="activity-entry"
      >
        <View className="h-14 flex-row items-center gap-1 border-b border-slate-200 bg-white pl-1.5 pr-4">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            testID="activity-back"
            onPress={onClose}
            className="h-11 w-11 items-center justify-center rounded-lg active:bg-slate-100"
          >
            <Icon icon={ChevronLeft} size={22} rawColor="#0f172a" />
          </Pressable>
          <View style={{ flex: 1 }} className="min-w-0">
            <Text
              weight="semibold"
              accessibilityRole="header"
              className="text-[17px] leading-[22px]"
            >
              Activity entry
            </Text>
            <Text numberOfLines={1} className="text-[12px] leading-4 text-slate-500">
              {dayText(today(Date.parse(e.at)), today(), true)}
            </Text>
          </View>
        </View>
        <ScrollView
          style={{ flex: 1 }}
          className="bg-slate-50"
          contentContainerClassName="gap-4 p-4"
        >
          <Card flush>
            <View className="gap-3.5 p-4">
              <View className="flex-row gap-3">
                <EntryTile item={e} size={44} />
                <View style={{ flex: 1 }} className="min-w-0">
                  <Text weight="semibold" className="text-[18px] leading-6">
                    {e.title}
                  </Text>
                  {sub ? <Text className="text-[14px] leading-5 text-slate-500">{sub}</Text> : null}
                </View>
              </View>
              <Facts rows={facts(e, platform, true)} cols={2} />
              {hint}
            </View>
          </Card>
          {below}
          <View style={{ height: insets.bottom }} />
        </ScrollView>
      </View>
    </AnimatedModal>
  );
}
