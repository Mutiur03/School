/**
 * Fee Structure (mockup "Accounts and fees redesign", Structure): every class with what one
 * student pays in a year (or "Not set"), and the picked class's amounts beside it (tablets: class
 * chips above; phones: the list, then one class). Blank = not charged. Amounts are parsed exactly
 * into paisa. The server replaces the whole class on save; Save shows in a bar with how many fees
 * changed, and leaving with changes asks first. "Copy from <last year>" names the classes that
 * get last year's amounts before it runs.
 * Live data: GET /api/fee-structures?year (all classes), PUT, POST (copy), GET /api/fee-heads.
 */
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Icon } from '@/components/ui/Icon';
import { ChevronRight, Copy, Tag, TriangleAlert } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { plural } from '@/features/admin/errors';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import {
  amountText,
  andList,
  feeYears,
  frequencyLabel,
  inAYear,
  structureChanges,
  structureItems,
  yearTotal,
} from '@/features/fees/model';
import {
  Amount,
  FilterSelect,
  FinanceDialog,
  FinancePage,
  FootBar,
  TableFoot,
  TableHead,
  TableRow,
  type Col,
} from '@/features/finance/kit';
import { useFeeHeads, useFinanceKey } from '@/features/finance/queries';
import { MoneyInput } from '@/features/finance/ui';
import { Card, Pill, StateMessage } from '@/features/platform/kit';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { FeeStructureRow } from '@/lib/api';
import { formatMoney } from '@/lib/money/money';
import { cn } from '@/lib/utils';
import { useLeaveGuard } from '@/navigation/LeaveGuard';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { useApi } from '@/session/ApiProvider';
import { useStepBack } from '@/hooks/useStepBack';

/** From this window width the class list sits beside the amounts; below it, chips above. */
const LIST_MIN = 1200;

const COLS: readonly Col[] = [
  { label: 'Fee', w: 32 },
  { label: 'Charged', w: 22 },
  { label: 'Amount each time', w: 26, right: true },
  { label: 'In a year', w: 20, right: true },
];

const EMPTY_ROWS: FeeStructureRow[] = [];
type Texts = Record<number, string>;
const textsOf = (rows: readonly FeeStructureRow[]): Texts =>
  Object.fromEntries(rows.map((r) => [r.fee_head_id, amountText(r.amount)]));

export function FeeStructureScreen() {
  const { fees } = useApi();
  const key = useFinanceKey();
  const flight = useSingleFlight();
  const router = useRouter();
  const { label, classes: schoolClasses } = useSchoolClasses();
  const phone = useBreakpoint() === 'mobile';
  const list = useWindowDimensions().width >= LIST_MIN;
  // Collect fees links here for a class with no fees: /fees/structure?class=5&year=2026.
  const params = useLocalSearchParams<{ class?: string; year?: string }>();
  const [year, setYear] = useState(Number(params.year) || new Date().getFullYear());
  const [picked, setPicked] = useState<number | null>(
    params.class !== undefined && Number.isInteger(Number(params.class))
      ? Number(params.class)
      : null,
  );
  /** What is typed for the open class; null = as saved. */
  const [draft, setDraft] = useState<Texts | null>(null);
  const [copying, setCopying] = useState(false);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);

  const headsQ = useFeeHeads();
  const q = useQuery({
    queryKey: key('fee-structure', year),
    queryFn: () => fees.structures(year),
  });
  const lastYear = useQuery({
    queryKey: key('fee-structure', year - 1),
    queryFn: () => fees.structures(year - 1),
    enabled: copying,
  });
  const all = q.data ?? EMPTY_ROWS;
  const rowsOf = (c: number) => all.filter((r) => r.class === c);
  const totalOf = (c: number) =>
    yearTotal(
      rowsOf(c).map((r) => ({ frequency: r.fee_head?.frequency ?? 'once', amount: r.amount })),
    );
  // The school's classes, plus any other class that has fees this year.
  const classes = useMemo(
    () => [...new Set([...schoolClasses, ...all.map((r) => r.class)])].sort((a, b) => a - b),
    [schoolClasses, all],
  );
  const cls = picked ?? (phone ? null : (classes[0] ?? null));
  const withFees = classes.filter((c) => rowsOf(c).length > 0);

  const saved = cls === null ? EMPTY_ROWS : rowsOf(cls);
  const heads = [...(headsQ.data ?? [])]
    .filter((h) => h.is_active || saved.some((r) => r.fee_head_id === h.id))
    .sort((a, b) => a.sort_order - b.sort_order);
  const texts = draft ?? textsOf(saved);
  const { items, errors } = structureItems(heads, texts);
  const wrong = heads.filter((h) => errors[h.id]);
  const changes = draft ? structureChanges(saved, items) + wrong.length : 0;
  const dirty = changes > 0;
  const amountOf = (id: number) => items.find((i) => i.fee_head_id === id)?.amount;
  const total = yearTotal(
    heads.flatMap((h) => {
      const amount = amountOf(h.id);
      return amount === undefined ? [] : [{ frequency: h.frequency, amount }];
    }),
  );
  const name = cls === null ? '' : label(cls);

  useLeaveGuard(dirty, {
    title: 'Leave without saving?',
    message: `The changes to ${name} are not saved.`,
  });
  useEffect(() => setDraft(null), [cls, year]);
  /** Runs now, or after "Leave without saving?" when there are changes. */
  const go = (fn: () => void) => (dirty ? setLeaving(() => fn) : fn());
  useStepBack(phone && picked !== null ? () => go(() => setPicked(null)) : undefined);

  const save = useAdminMutation<void>({
    mutationFn: () => fees.saveStructure({ year, cls: cls!, items }),
    invalidate: [['fee-structure'], ['fee-statement'], ['fee-dues']],
    success: `${name} fees saved.`,
    failure: 'Failed to save the fees.',
  });
  const busy = save.isPending;
  const submit = () =>
    void flight
      .run(async () => {
        await save.mutateAsync();
        await q.refetch();
        setDraft(null);
      })
      .catch(() => undefined);

  // Copy: classes with no fees this year that had them last year.
  const last = [...new Set((lastYear.data ?? EMPTY_ROWS).map((r) => r.class))].sort(
    (a, b) => a - b,
  );
  const toCopy = last.filter((c) => !withFees.includes(c));
  const copy = useAdminMutation<void, { copied: number }>({
    mutationFn: () => fees.copyStructure(year - 1, year),
    invalidate: [['fee-structure'], ['fee-statement'], ['fee-dues']],
    success: `${andList(toCopy.map((c) => label(c)))} got the ${year - 1} amounts.`,
    failure: 'Failed to copy the fees.',
    onSuccess: () => setCopying(false),
  });

  const session = (
    <FilterSelect
      label="Session"
      testID="fee-year"
      value={year}
      onChange={(y) => go(() => setYear(y))}
      options={feeYears().map((y) => ({ value: y, label: String(y) }))}
      className={phone ? 'w-[150px]' : 'w-[150px]'}
    />
  );
  const copyButton = (
    <Button
      variant="outline"
      icon={Copy}
      label={`Copy from ${year - 1}`}
      disabled={busy}
      onPress={() => go(() => setCopying(true))}
      testID="copy-structure"
      className={phone ? 'flex-1' : undefined}
    />
  );

  const loading = q.isPending || headsQ.isPending;
  const error =
    (q.isError && !q.data && q.error) || (headsQ.isError && !headsQ.data && headsQ.error);
  const saveLabel = busy ? 'Saving…' : `Save ${name} fees`;
  const setText = (id: number, t: string) => setDraft({ ...texts, [id]: t });
  // a render function, not a component: a nested component would remount and drop focus
  const input = (id: number, head: string) => (
    <MoneyInput
      value={texts[id] ?? ''}
      onChange={(t) => setText(id, t)}
      label={`${head} amount`}
      placeholder="Not charged"
      invalid={!!errors[id]}
      editable={!busy}
      testID={`amount-${id}`}
    />
  );
  const inYear = (h: (typeof heads)[number]) => {
    const a = amountOf(h.id);
    return a === undefined ? null : inAYear(h.frequency, a);
  };

  const footer =
    phone && picked !== null && !loading && heads.length ? (
      <FootBar>
        <Button
          size="lg"
          label={saveLabel}
          disabled={!dirty || busy || wrong.length > 0}
          onPress={submit}
          testID="save-structure"
        />
      </FootBar>
    ) : !phone && dirty ? (
      <FootBar testID="structure-unsaved">
        <View className="flex-row items-center gap-3">
          <Text weight="semibold" numberOfLines={1} className="min-w-0 flex-1 text-[14px]">
            {wrong.length
              ? `Fix ${andList(wrong.map((h) => h.name))} to save`
              : `${plural(changes, 'change')} to ${name}, not saved`}
          </Text>
          <Button variant="outline" label="Undo" disabled={busy} onPress={() => setDraft(null)} />
          <Button
            label={saveLabel}
            disabled={busy || wrong.length > 0}
            onPress={submit}
            testID="save-structure"
          />
        </View>
      </FootBar>
    ) : null;

  const noHeads = (
    <Card>
      <StateMessage
        icon={Tag}
        title="Add your fees first"
        text="Amounts go on the fees you charge, like Tuition Fee. Add those, then come back here."
        action={<Button label="Add fees" onPress={() => router.push('/fees/heads')} />}
      />
    </Card>
  );
  const waiting = (
    <Card className={list ? 'flex-1' : undefined}>
      <View className="gap-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} height={24} />
        ))}
      </View>
    </Card>
  );

  const phoneList = (
    <>
      <View className="flex-row gap-2">
        {session}
        {copyButton}
      </View>
      <Card flush testID="fee-classes">
        {classes.map((c, i) => {
          const has = rowsOf(c).length > 0;
          return (
            <Pressable
              key={c}
              testID={`fee-class-${c}`}
              accessibilityRole="button"
              onPress={() => setPicked(c)}
              className={cn(
                'min-h-[60px] flex-row items-center gap-3 px-4 py-2.5 active:bg-slate-50',
                i > 0 && 'border-t border-slate-100',
              )}
            >
              <View className="min-w-0 flex-1">
                <Text weight="semibold" className="text-[15px] leading-[22px]">
                  {label(c)}
                </Text>
                <Text tabular className="text-[13px] leading-[18px] text-slate-500">
                  {has ? `${formatMoney(totalOf(c))} a year` : 'No fees yet'}
                </Text>
              </View>
              {has ? (
                <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
              ) : (
                <View>
                  <Pill label="Not set" tone="amber" />
                </View>
              )}
            </Pressable>
          );
        })}
      </Card>
    </>
  );

  const phoneClass = (
    <>
      <NavbarSlot
        back={{ label: 'All classes', onPress: () => go(() => setPicked(null)) }}
        heading={{
          title: `${name} fees`,
          sub: wrong.length
            ? `${year} · without ${andList(wrong.map((h) => h.name))} until fixed`
            : String(year),
        }}
        hideTabs
      />
      <Card flush testID="fee-structure">
        {heads.map((h, i) => (
          <View
            key={h.id}
            className={cn(
              'min-h-[68px] flex-row items-center gap-3 px-4 py-2.5',
              i > 0 && 'border-t border-slate-100',
            )}
          >
            <View className="min-w-0 flex-1">
              <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-[22px]">
                {h.name}
              </Text>
              <Text className="text-[13px] leading-[18px] text-slate-500">
                {`${frequencyLabel(h.frequency)}${h.is_active ? '' : ' · Off'}`}
              </Text>
              {errors[h.id] ? (
                <Text className="text-[12px] leading-4 text-red-700">{errors[h.id]}</Text>
              ) : null}
            </View>
            <View className="w-[132px]">{input(h.id, h.name)}</View>
          </View>
        ))}
      </Card>
      <View className="flex-row items-center gap-2 px-1">
        <Text className="flex-1 text-[14px] text-slate-500">One student in a year</Text>
        <Text weight="bold" tabular className="text-[18px] leading-[26px]">
          {formatMoney(total)}
        </Text>
      </View>
    </>
  );

  const amounts = (
    <Card
      flush
      testID="fee-structure"
      className={list ? 'flex-1' : undefined}
      title={name}
      sub={`What one student pays in ${year}`}
      right={
        <Text weight="bold" tabular className="text-[16px]">
          {`Year total ${formatMoney(total)}`}
        </Text>
      }
    >
      <TableHead cols={COLS} />
      {heads.map((h) => (
        <TableRow
          key={h.id}
          cols={COLS}
          height={60}
          cells={[
            <View key="n" className="min-w-0 max-w-full flex-row items-center gap-2">
              <Text weight="semibold" numberOfLines={1} className="shrink text-[14px] leading-5">
                {h.name}
              </Text>
              {h.is_active ? null : <Pill label="Off" tone="grey" />}
            </View>,
            <Text key="f" numberOfLines={1} className="text-[14px] text-slate-500">
              {frequencyLabel(h.frequency)}
            </Text>,
            <View key="a" className="w-full gap-0.5">
              {input(h.id, h.name)}
              {errors[h.id] ? (
                <Text className="text-right text-[12px] leading-4 text-red-700">
                  {errors[h.id]}
                </Text>
              ) : null}
            </View>,
            inYear(h) === null ? (
              <Text key="y" className="text-[14px] text-slate-400">
                –
              </Text>
            ) : (
              <Amount key="y" value={inYear(h)!} strong />
            ),
          ]}
        />
      ))}
      <TableFoot
        cols={COLS}
        cells={['One student in a year', '', '', <Amount key="t" value={total} strong />]}
      />
    </Card>
  );

  return (
    <FinancePage
      title="Fee structure"
      scrollKey={phone && picked !== null ? `class-${picked}` : 'list'}
      description="What each class pays in a session."
      actions={
        <>
          {session}
          {copyButton}
        </>
      }
      footer={footer}
      onRefresh={dirty ? undefined : () => void q.refetch()}
      refreshing={q.isRefetching}
    >
      {error ? (
        <Card>
          <StateMessage
            icon={TriangleAlert}
            tone="red"
            title="Couldn't load the fee structure"
            text={error.message}
            action={
              <Button
                label="Try again"
                onPress={() => {
                  void q.refetch();
                  void headsQ.refetch();
                }}
              />
            }
          />
        </Card>
      ) : loading ? (
        waiting
      ) : heads.length === 0 ? (
        noHeads
      ) : phone ? (
        picked === null ? (
          phoneList
        ) : (
          phoneClass
        )
      ) : list ? (
        <View className="flex-row items-start gap-6">
          <Card
            flush
            className="w-[320px]"
            title="Classes"
            sub={`${withFees.length} of ${classes.length} have fees`}
            testID="fee-classes"
          >
            {classes.map((c, i) => {
              const on = c === cls;
              return (
                <Pressable
                  key={c}
                  testID={`fee-class-${c}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => (on ? undefined : go(() => setPicked(c)))}
                  className={cn(
                    'h-12 flex-row items-center gap-3 px-5',
                    i > 0 && 'border-t border-slate-100',
                    on ? 'bg-slate-100' : 'bg-white hover:bg-slate-50',
                  )}
                >
                  <Text
                    weight={on ? 'semibold' : 'medium'}
                    className="min-w-0 flex-1 text-[14px] leading-5"
                  >
                    {label(c)}
                  </Text>
                  {rowsOf(c).length ? (
                    <Amount value={totalOf(c)} className="text-slate-700" />
                  ) : (
                    <View>
                      <Pill label="Not set" tone="amber" />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </Card>
          {amounts}
        </View>
      ) : (
        <>
          <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
            {classes.map((c) => {
              const on = c === cls;
              return (
                <Pressable
                  key={c}
                  testID={`fee-class-${c}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => (on ? undefined : go(() => setPicked(c)))}
                  className={cn(
                    'h-9 justify-center rounded-full border px-3.5',
                    on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
                  )}
                >
                  <Text weight="semibold" className={cn('text-[14px]', on && 'text-white')}>
                    {label(c)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {amounts}
        </>
      )}

      <FinanceDialog
        open={copying}
        onClose={() => setCopying(false)}
        busy={copy.isPending}
        width={480}
        testID="copy-dialog"
        title={`Copy fees from ${year - 1}?`}
        footer={
          <>
            <Button
              variant="outline"
              label="Cancel"
              disabled={copy.isPending}
              onPress={() => setCopying(false)}
            />
            <Button
              label={copy.isPending ? 'Copying…' : 'Copy fees'}
              disabled={copy.isPending || toCopy.length === 0}
              testID="copy-confirm"
              onPress={() => void flight.run(() => copy.mutateAsync()).catch(() => undefined)}
            />
          </>
        }
      >
        {lastYear.isPending ? (
          <Skeleton height={20} />
        ) : lastYear.isError ? (
          <Text className="text-[14px] leading-5 text-red-700">{lastYear.error.message}</Text>
        ) : toCopy.length === 0 ? (
          <Text className="text-[14px] leading-5 text-slate-700">
            {last.length === 0
              ? `No class has fees in ${year - 1}, so there is nothing to copy.`
              : `Every class that had fees in ${year - 1} already has fees for ${year}.`}
          </Text>
        ) : (
          <>
            <Text className="text-[14px] leading-5 text-slate-700">
              {`${andList(toCopy.map((c) => label(c)))} ${toCopy.length === 1 ? 'has' : 'have'} no fees for ${year}, so ${toCopy.length === 1 ? 'it gets its' : 'they get their'} ${year - 1} amounts.`}
            </Text>
            {withFees.length ? (
              <Text className="text-[14px] leading-5 text-slate-700">
                {withFees.length === 1
                  ? 'The class that already has fees stays as it is.'
                  : `The ${withFees.length} classes that already have fees stay as they are.`}
              </Text>
            ) : null}
          </>
        )}
      </FinanceDialog>
      <ConfirmDialog
        open={leaving !== null}
        title="Leave without saving?"
        message={`The changes to ${name} are not saved.`}
        confirmLabel="Leave"
        onClose={() => setLeaving(null)}
        onConfirm={() => {
          const next = leaving;
          setLeaving(null);
          setDraft(null);
          next?.();
        }}
      />
    </FinancePage>
  );
}
