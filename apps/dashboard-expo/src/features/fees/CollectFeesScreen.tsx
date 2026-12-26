/**
 * Collect Fees (mockup "Accounts and fees redesign", Collect): 1. find the student, 2. what is
 * due by now comes ticked, with the rest of the year kept apart and what is paid folded away,
 * 3. a confirm with one line per fee, 4. the saved receipt with the search ready for the next
 * student. Laptops collect from a panel on the right, tablets from a bar at the bottom, phones
 * step by step. The receipt PDF opens after collecting.
 *
 * Money safety:
 * - totals are integer paisa from the server's own payable values; the request carries only the
 *   installments (fee_head_id + month): the server prices them again and rejects paid, waived or
 *   duplicate items, a closed year, and (via a unique index) a second collection of the same one;
 * - Collect opens a confirm with the amount and destinations; the confirm and Collect buttons are
 *   disabled while saving and a synchronous single-flight guard drops double taps;
 * - after any outcome the statement is re-read, so a request that timed out but was saved shows
 *   as paid instead of being collected twice.
 * Live data: GET /api/students, GET /api/fee-receipts/statement, GET /api/acc-heads,
 * POST /api/fee-receipts, GET /api/fee-receipts/:id/pdf (admin only, this school from the token).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import {
  Banknote,
  Check,
  ChevronDown,
  ChevronUp,
  Printer,
  Search,
  Share2,
  TriangleAlert,
  Wallet,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import { usePrintReceipt } from '@/features/fees/ReceiptDialog';
import { Initials, StudentFinder, useStudentFinder } from '@/features/fees/StudentFinder';
import {
  collectionSummary,
  destinationText,
  dueKey,
  dueMonth,
  feeLines,
  isYmd,
  monthLabel,
  monthName,
  monthRange,
  receiptInput,
  retainDue,
  settledSummary,
  settledTitle,
  splitDues,
  toggleGroup,
  toggleKey,
  type Collection,
  type Destination,
} from '@/features/fees/model';
import {
  Amount,
  FilterSelect,
  FinanceDialog,
  FinancePage,
  FootBar,
  Note,
  TableHead,
  TableRow,
  TwoLine,
  type Col,
} from '@/features/finance/kit';
import { MONEY_KEYS, useAccHeads, useFinanceKey } from '@/features/finance/queries';
import { formatDay, todayYmd } from '@/features/holidays/model';
import { Card, Dot, StateMessage } from '@/features/platform/kit';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { TickBox } from '@/features/students/list/parts';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { isApiError, type DueRow, type FeeStatement } from '@/lib/api';
import { formatMoney, formatTaka, sumPaisa, type Paisa } from '@/lib/money/money';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { useApi } from '@/session/ApiProvider';
import { useStepBack } from '@/hooks/useStepBack';

/** From this window width the Collect panel sits beside the fees; below it is a bottom bar. */
const PANEL_MIN = 1200;
const ACCOUNT_ISSUE = 'Pick where the money goes';

const COLS: readonly Col[] = [
  { label: '', w: 7 },
  { label: 'Fee', w: 33 },
  { label: 'Month', w: 14 },
  { label: 'Charge', w: 15, right: true },
  { label: 'Waiver', w: 15, right: true },
  { label: 'To pay', w: 16, right: true },
];

interface Saved {
  id: number;
  receipt_no: number | null;
  date: string;
  studentId: number;
  name: string;
  where: string;
  total: Paisa;
  destinations: Destination[];
}

const numberParam = (v: string | undefined) => {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : null;
};

export function CollectFeesScreen() {
  const { fees } = useApi();
  const { label } = useSchoolClasses();
  const key = useFinanceKey();
  const qc = useQueryClient();
  const toast = useToast();
  const flight = useSingleFlight();
  const router = useRouter();
  const print = usePrintReceipt();
  const phone = useBreakpoint() === 'mobile';
  const panel = useWindowDimensions().width >= PANEL_MIN;
  // Fee reports and waivers link straight to one student: /fees/collect?student=7&year=2026.
  const params = useLocalSearchParams<{ student?: string; year?: string }>();
  const [year, setYear] = useState(numberParam(params.year) ?? new Date().getFullYear());
  const [studentId, setStudentId] = useState<number | null>(numberParam(params.student));
  const [date, setDate] = useState(todayYmd());
  const [payHeadId, setPayHeadId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  /** null until the statement is in: then everything due by now starts ticked. */
  const [picks, setPicks] = useState<Set<string> | null>(null);
  const [accountMissing, setAccountMissing] = useState(false);
  const [options, setOptions] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const finder = useStudentFinder(year);

  const heads = useAccHeads();
  const cashBank = useMemo(
    () => (heads.data ?? []).filter((h) => h.is_cash_bank && h.is_active),
    [heads.data],
  );
  const statement = useQuery({
    queryKey: key('fee-statement', studentId ?? 0, year),
    queryFn: () => fees.statement(studentId!, year),
    enabled: studentId !== null,
  });
  const st = statement.data;
  const upto = dueMonth(year);
  const groups = useMemo(() => splitDues(st?.rows ?? [], upto), [st, upto]);
  // First load ticks what is due by now; a reload (after collecting, or someone else collecting)
  // drops ticks that are no longer due.
  useEffect(() => {
    if (st) setPicks((p) => (p ? retainDue(p, st.rows) : new Set(groups.now.map(dueKey))));
  }, [st, groups]);

  const picked = picks ?? new Set<string>();
  // The only cash/bank account needs no picking.
  const payHead =
    cashBank.find((h) => h.id === payHeadId) ?? (cashBank.length === 1 ? cashBank[0]! : null);
  const summary = collectionSummary(st?.rows ?? [], picked, payHead);

  const refreshMoney = () => {
    for (const parts of MONEY_KEYS) void qc.invalidateQueries({ queryKey: key(...parts) });
  };
  const collect = useMutation({ mutationFn: fees.collect });
  const busy = collect.isPending || flight.busy;

  const pick = (id: number | null) => {
    setStudentId(id);
    setPicks(null);
    setNote('');
    setAccountMissing(false);
    if (id !== null) setSaved(null);
  };

  const ask = () => {
    if (!st) return;
    if (summary.needsPayHead && !payHead) {
      setAccountMissing(true);
      if (!panel && !phone) setOptions(true);
      return;
    }
    if (summary.issue) return toast.error(summary.issue);
    if (!isYmd(date)) return toast.error('Enter the collection date');
    setOptions(false);
    setConfirming(true);
  };

  const confirm = async () => {
    if (!st || summary.issue) return;
    const input = receiptInput({
      studentId: st.student.id,
      year,
      date,
      payHeadId: payHead?.id ?? null,
      note,
      collection: summary,
    });
    try {
      const receipt = await flight.run(() => collect.mutateAsync(input));
      if (!receipt) return; // a second tap while the first was saving
      setConfirming(false);
      setSaved({
        ...receipt,
        date,
        studentId: st.student.id,
        name: st.student.name,
        where: `${label(st.enrollment.class, st.enrollment.section)} · Roll ${st.enrollment.roll}`,
        total: summary.total,
        destinations: summary.destinations,
      });
      pick(null);
      finder.clear();
      await print({ ...receipt, name: st.student.name });
    } catch (e) {
      setConfirming(false);
      toast.error(
        isApiError(e) && e.isTransport
          ? 'No reply from the server. The fees may have been collected: check the list below (it has been reloaded) or Fee Receipts before trying again.'
          : mutationErrorMessage(e, 'Failed to collect fees.'),
      );
    } finally {
      refreshMoney();
    }
  };

  const pickAccount = (id: number) => {
    setPayHeadId(id);
    setAccountMissing(false);
  };
  const form = {
    date,
    setDate,
    note,
    setNote,
    accounts: cashBank,
    noAccounts: heads.isSuccess && cashBank.length === 0,
    accountId: payHead?.id ?? null,
    pickAccount,
    accountMissing,
    summary,
    onAddAccounts: () => router.push('/accounts/heads'),
  };
  const ready = !!st && st.rows.some((r) => r.status === 'due');
  const nTicked = summary.picked.length;
  const collectLabel = `Collect ${formatTaka(summary.total)}`;
  const collectButton = (cls?: string) => (
    <Button
      size="lg"
      icon={Banknote}
      label={panel || phone ? collectLabel : 'Collect'}
      disabled={nTicked === 0 || busy}
      onPress={ask}
      testID="fee-collect"
      className={cls}
    />
  );

  const footer =
    !ready || panel ? null : phone ? (
      <FootBar testID="fee-bar">
        <View className="gap-2.5">
          <View className="flex-row gap-2">
            <FilterSelect
              label="In"
              testID="fee-pay-head"
              value={payHead?.id ?? 0}
              onChange={(id) => (id ? pickAccount(id) : undefined)}
              options={[
                { value: 0, label: 'Pick account' },
                ...cashBank.map((h) => ({ value: h.id, label: h.name })),
              ]}
              className={cn('min-w-0 flex-1', accountMissing && 'border-red-600')}
            />
            <View className="w-[168px]">
              <DateInput
                prefix="Date"
                label="Date"
                value={date}
                onChange={setDate}
                testID="fee-date"
              />
            </View>
          </View>
          {accountMissing ? (
            <Text className="text-[13px] leading-[18px] text-red-700">{ACCOUNT_ISSUE}</Text>
          ) : null}
          {collectButton()}
        </View>
      </FootBar>
    ) : (
      <FootBar testID="fee-bar">
        <View className="flex-row items-center gap-3">
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
              {`${plural(nTicked, 'fee')} · ${payHead?.name ?? 'No account picked'}, ${formatDay(date)}`}
            </Text>
            <Text weight="bold" tabular className="text-[20px] leading-7">
              {formatTaka(summary.total)}
            </Text>
          </View>
          <Button
            size="lg"
            variant="outline"
            label="Account and date"
            onPress={() => setOptions(true)}
            testID="fee-options"
          />
          {collectButton('w-40')}
        </View>
      </FootBar>
    );

  useStepBack(phone && studentId !== null ? () => pick(null) : undefined);

  const className = st ? label(st.enrollment.class) : '';
  return (
    <FinancePage
      title="Collect fees"
      scrollKey={studentId === null ? 'search' : `student-${studentId}`}
      description="Find the student, tick what they are paying, then collect."
      onRefresh={studentId !== null ? () => void statement.refetch() : undefined}
      refreshing={statement.isRefetching}
      footer={footer}
    >
      {phone && studentId !== null ? (
        <NavbarSlot
          back={{ label: 'Back to search', onPress: () => pick(null) }}
          heading={{
            title: st?.student.name ?? 'Collect fees',
            sub: st
              ? `${label(st.enrollment.class, st.enrollment.section)} · Roll ${st.enrollment.roll}`
              : undefined,
          }}
          hideTabs
        />
      ) : null}

      {studentId === null ? (
        saved && phone ? (
          <SavedPhone
            saved={saved}
            onOpen={() => void print(saved)}
            onShare={() => void print(saved, 'share')}
            onNext={() => setSaved(null)}
          />
        ) : (
          <>
            {saved ? (
              <SavedCard
                saved={saved}
                onPrint={() => void print(saved)}
                onBack={() => pick(saved.studentId)}
              />
            ) : null}
            <StudentFinder
              f={finder}
              year={year}
              onYear={setYear}
              onPick={(s) => pick(s.id)}
              idleTitle={saved ? 'Next student' : undefined}
            />
          </>
        )
      ) : !st ? (
        <Card>
          {statement.isError ? (
            <StateMessage
              icon={TriangleAlert}
              tone="red"
              title="Couldn't load the fees"
              text={statement.error.message}
              action={
                <View className="flex-row gap-2">
                  <Button variant="outline" label="Change student" onPress={() => pick(null)} />
                  <Button label="Try again" onPress={() => void statement.refetch()} />
                </View>
              }
            />
          ) : (
            <View className="gap-4">
              <Skeleton height={24} width="40%" />
              <Skeleton height={18} width="60%" />
              <Skeleton height={120} />
            </View>
          )}
        </Card>
      ) : (
        <View className={cn(panel && 'flex-row items-start gap-6')}>
          <View
            className={cn('min-w-0', phone ? 'gap-3' : 'gap-6')}
            style={panel ? { flex: 1 } : undefined}
          >
            <StudentSummary
              st={st}
              sub={`${label(st.enrollment.class, st.enrollment.section)} · Roll ${st.enrollment.roll}${
                st.student.father_name ? ` · Father: ${st.student.father_name}` : ''
              }`}
              dueNow={sumPaisa(groups.now, (r) => r.payable)}
              later={sumPaisa(groups.later, (r) => r.payable)}
              phone={phone}
              onChange={() => pick(null)}
              bare={st.rows.length === 0}
            />
            {st.rows.length === 0 ? (
              <Card>
                <StateMessage
                  icon={Wallet}
                  testID="fee-none"
                  title={`${className} has no fees for ${year}`}
                  text={`Set what ${className} pays first. Then come back to collect.`}
                  action={
                    <Button
                      label={`Set ${className} fees`}
                      onPress={() =>
                        router.push({
                          pathname: '/fees/structure',
                          params: { class: String(st.enrollment.class), year: String(year) },
                        })
                      }
                    />
                  }
                />
              </Card>
            ) : (
              <>
                <FeeGroup
                  testID="fee-dues"
                  title="Due now"
                  sub={
                    upto === 12
                      ? `Everything for ${year}`
                      : upto === 0
                        ? `One-off fees for ${year}`
                        : `Up to ${monthName(upto)}`
                  }
                  rows={groups.now}
                  picked={picked}
                  setPicked={setPicks}
                  disabled={busy}
                  phone={phone}
                  head
                  emptyText={
                    ready
                      ? 'Nothing is due now. Tick a fee below to pay ahead.'
                      : `All fees for ${year} are paid.`
                  }
                />
                {groups.later.length ? (
                  <FeeGroup
                    testID="fee-later"
                    title="Rest of the year"
                    sub={`${monthRange(
                      groups.later.map((r) => r.month),
                      true,
                    )}. Tick these to pay ahead.`}
                    rows={groups.later}
                    picked={picked}
                    setPicked={setPicks}
                    disabled={busy}
                    phone={phone}
                    folded={phone}
                  />
                ) : null}
                {groups.settled.length ? <Settled rows={groups.settled} phone={phone} /> : null}
              </>
            )}
          </View>
          {panel && ready ? (
            <Card title="Collect" className="w-[344px]" testID="fee-panel">
              <View className="gap-4">
                <View>
                  <Text className="text-[13px] leading-[18px] text-slate-500">
                    {`${plural(nTicked, 'fee')} ticked`}
                  </Text>
                  <Text weight="bold" tabular className="text-[28px] leading-9" testID="fee-total">
                    {formatTaka(summary.total)}
                  </Text>
                </View>
                <CollectFields {...form} />
                <View className="gap-3">
                  {collectButton()}
                  <Text className="text-center text-[13px] leading-[18px] text-slate-500">
                    The receipt opens for printing.
                  </Text>
                </View>
              </View>
            </Card>
          ) : null}
        </View>
      )}

      <FinanceDialog
        open={options && !panel}
        onClose={() => setOptions(false)}
        title="Account and date"
        width={440}
        footer={<Button label="Done" onPress={() => setOptions(false)} />}
      >
        <CollectFields {...form} />
      </FinanceDialog>

      <FinanceDialog
        open={confirming && !!st}
        onClose={() => setConfirming(false)}
        busy={busy}
        width={480}
        testID="confirm-dialog"
        title={`${collectLabel}?`}
        sub={
          st
            ? `${st.student.name} · ${label(st.enrollment.class, st.enrollment.section)} · Roll ${st.enrollment.roll}`
            : ''
        }
        footer={
          <>
            <Button
              variant="outline"
              size={phone ? 'lg' : 'default'}
              label="Cancel"
              testID="confirm-dialog-cancel"
              disabled={busy}
              onPress={() => setConfirming(false)}
            />
            <Button
              size={phone ? 'lg' : 'default'}
              label={busy ? 'Collecting…' : collectLabel}
              testID="confirm-dialog-confirm"
              disabled={busy}
              onPress={() => void confirm()}
            />
          </>
        }
      >
        <View className="gap-1">
          {feeLines(summary.picked).map((l) => (
            <Line key={l.label} label={l.label} value={l.amount} />
          ))}
          <View className="my-1.5 h-px bg-slate-200" />
          <Line label="Total" value={summary.total} total />
        </View>
        <Text className="text-[14px] leading-5 text-slate-700" testID="fee-destinations">
          {`${destinationText(summary.destinations)}, dated ${formatDay(date)}.`}
        </Text>
        {phone ? <Remarks value={note} onChange={setNote} /> : null}
      </FinanceDialog>
    </FinancePage>
  );
}

function Line({ label, value, total }: { label: string; value: Paisa; total?: boolean }) {
  return (
    <View className="min-h-7 flex-row items-center gap-3">
      <Text
        weight={total ? 'bold' : 'regular'}
        className={cn(
          'min-w-0 flex-1',
          total ? 'text-[16px] leading-6' : 'text-[14px] leading-5 text-slate-700',
        )}
      >
        {label}
      </Text>
      <Text
        tabular
        weight={total ? 'bold' : 'medium'}
        className={total ? 'text-[16px] leading-6' : 'text-[14px] leading-5'}
      >
        {formatMoney(value)}
      </Text>
    </View>
  );
}

function Remarks({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Remarks (optional)">
      <Input
        value={value}
        onChangeText={onChange}
        placeholder="Cheque number, who paid…"
        maxLength={255}
        accessibilityLabel="Remarks"
        testID="fee-remarks"
      />
    </Field>
  );
}

/** Received in, date, remarks and where the money goes (laptop panel and tablet dialog). */
function CollectFields({
  date,
  setDate,
  note,
  setNote,
  accounts,
  noAccounts,
  accountId,
  pickAccount,
  accountMissing,
  summary,
  onAddAccounts,
}: {
  date: string;
  setDate: (v: string) => void;
  note: string;
  setNote: (v: string) => void;
  accounts: readonly { id: number; name: string }[];
  noAccounts: boolean;
  accountId: number | null;
  pickAccount: (id: number) => void;
  accountMissing: boolean;
  summary: Collection;
  onAddAccounts: () => void;
}) {
  return (
    <>
      {noAccounts ? (
        <Note
          tone="warn"
          title="No cash or bank account yet"
          text="Add where the money goes, like Cash in hand, before collecting."
          action={<Button size="sm" variant="outline" label="Add" onPress={onAddAccounts} />}
        />
      ) : summary.needsPayHead || summary.picked.length === 0 ? (
        <Field label="Received in" required error={accountMissing ? ACCOUNT_ISSUE : undefined}>
          <Select
            label="Received in"
            value={accountId}
            onChange={pickAccount}
            invalid={accountMissing}
            placeholder="Pick cash or bank"
            options={accounts.map((h) => ({ value: h.id, label: h.name }))}
            testID="fee-pay-head"
          />
        </Field>
      ) : null}
      <Field label="Date">
        <DateInput label="Date" value={date} onChange={setDate} testID="fee-date" />
      </Field>
      <Remarks value={note} onChange={setNote} />
      {summary.destinations.length ? (
        <View className="gap-0.5 rounded-[10px] bg-slate-50 px-3.5 py-3" testID="fee-where">
          <Text weight="semibold" className="text-[13px] leading-[18px] text-slate-700">
            Where the money goes
          </Text>
          {summary.destinations.map((d) => (
            <View key={`${d.id}`} className="min-h-7 flex-row items-center gap-3">
              <Text
                numberOfLines={1}
                className="min-w-0 flex-1 text-[14px] leading-5 text-slate-700"
              >
                {d.name}
              </Text>
              <Amount value={d.amount} strong />
            </View>
          ))}
        </View>
      ) : null}
    </>
  );
}

function StudentSummary({
  st,
  sub,
  dueNow,
  later,
  phone,
  bare,
  onChange,
}: {
  st: FeeStatement;
  sub: string;
  dueNow: Paisa;
  later: Paisa;
  phone: boolean;
  /** Name only: a class with no fees has nothing to add up. */
  bare: boolean;
  onChange: () => void;
}) {
  if (phone) {
    if (bare) return null;
    return (
      <View className="flex-row gap-2" testID="fee-student">
        {(
          [
            ['Due now', dueNow, '#b91c1c'],
            ['Rest of year', later, '#94a3b8'],
          ] as const
        ).map(([l, v, dot]) => (
          <View
            key={l}
            style={{ flex: 1 }}
            className="gap-0.5 rounded-[12px] border border-slate-200 bg-white px-3.5 py-3"
          >
            <View className="flex-row items-center gap-1.5">
              <Dot color={dot} />
              <Text className="text-[13px] leading-[18px] text-slate-500">{l}</Text>
            </View>
            <Text weight="bold" tabular className="text-[18px] leading-[26px]">
              {formatMoney(v)}
            </Text>
          </View>
        ))}
      </View>
    );
  }
  return (
    <Card flush testID="fee-student">
      <View className="flex-row items-center gap-4 px-5 py-4">
        <Initials name={st.student.name} size={48} />
        <View className="min-w-0 flex-1">
          <Text weight="bold" numberOfLines={1} className="text-[18px] leading-[26px]">
            {st.student.name}
          </Text>
          <Text numberOfLines={1} className="text-[14px] leading-5 text-slate-500">
            {sub}
          </Text>
        </View>
        <Button
          variant="outline"
          label="Change student"
          onPress={onChange}
          testID="fee-change-student"
        />
      </View>
      {bare ? null : (
        <View className="flex-row border-t border-slate-100">
          {(
            [
              ['Paid this year', st.totals.paid],
              ['Waived', st.totals.waiver],
              ['Due now', dueNow],
              ['Rest of the year', later],
            ] as const
          ).map(([l, v], i) => (
            <View
              key={l}
              style={{ flex: 1 }}
              className={cn('gap-0.5 px-5 py-3', i > 0 && 'border-l border-slate-100')}
            >
              <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
                {l}
              </Text>
              <Text
                weight="bold"
                tabular
                numberOfLines={1}
                className={cn('text-[18px] leading-[26px]', i === 2 && v > 0 && 'text-red-700')}
              >
                {formatMoney(v)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

function LinkButton({
  label,
  icon,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  icon?: typeof ChevronDown;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      icon={icon}
      label={label}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      className="-mr-2 px-2"
    />
  );
}

/** A card of unpaid fees with a tick on each row and "Tick all" / "Untick all". */
function FeeGroup({
  title,
  sub,
  rows,
  picked,
  setPicked,
  disabled,
  phone,
  head,
  folded = false,
  emptyText,
  testID,
}: {
  title: string;
  sub: string;
  rows: readonly DueRow[];
  picked: ReadonlySet<string>;
  setPicked: (next: Set<string>) => void;
  disabled: boolean;
  phone: boolean;
  /** Column headings (the first table on the page). */
  head?: boolean;
  /** Phones: start closed, opened with "Show". */
  folded?: boolean;
  emptyText?: string;
  testID: string;
}) {
  const [open, setOpen] = useState(!folded);
  const all = rows.length > 0 && rows.every((r) => picked.has(dueKey(r)));
  const toggleAll = (
    <LinkButton
      label={all ? 'Untick all' : 'Tick all'}
      disabled={disabled || rows.length === 0}
      onPress={() => setPicked(toggleGroup(picked, rows))}
      testID={testID === 'fee-dues' ? 'fee-select-all' : `${testID}-all`}
    />
  );
  const rowLabel = (r: DueRow) =>
    `${r.fee_head}${r.month ? ` ${monthLabel(r.month)}` : ''}, ${formatMoney(r.payable)}`;
  const nothing = (
    <Text className="px-5 py-5 text-[14px] leading-5 text-slate-500">{emptyText ?? ''}</Text>
  );

  if (phone) {
    const list = rows.map((r, i) => {
      const on = picked.has(dueKey(r));
      return (
        <Pressable
          key={dueKey(r)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: on, disabled }}
          accessibilityLabel={rowLabel(r)}
          disabled={disabled}
          onPress={() => setPicked(toggleKey(picked, dueKey(r)))}
          className={cn(
            'min-h-[52px] flex-row items-center gap-3 px-4 py-1.5 active:bg-slate-50',
            (i > 0 || folded) && 'border-t border-slate-100',
          )}
        >
          <TickBox on={on} size={20} />
          <View className="min-w-0 flex-1">
            <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-[22px]">
              {`${r.fee_head}${r.month ? ` · ${monthLabel(r.month)}` : ''}`}
            </Text>
            {r.waiver > 0 ? (
              <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
                {`${formatMoney(r.charge)} less ${formatMoney(r.waiver)} waiver`}
              </Text>
            ) : null}
          </View>
          <Amount value={r.payable} strong className="text-[15px]" />
        </Pressable>
      );
    });
    if (folded) {
      return (
        <Card flush testID={testID}>
          <View className="min-h-14 flex-row items-center gap-3 pl-4 pr-5">
            <Text weight="semibold" className="min-w-0 flex-1 text-[15px]">
              {title}
            </Text>
            {open ? (
              toggleAll
            ) : (
              <Text className="text-[13px] text-slate-500">{plural(rows.length, 'fee')}</Text>
            )}
            <LinkButton
              label={open ? 'Hide' : 'Show'}
              icon={open ? ChevronUp : ChevronDown}
              onPress={() => setOpen(!open)}
              testID={`${testID}-toggle`}
            />
          </View>
          {open ? list : null}
        </Card>
      );
    }
    return (
      <View className="gap-2">
        <View className="min-h-8 flex-row items-center gap-2 pr-2">
          <Text weight="semibold" className="min-w-0 flex-1 text-[14px] leading-5">
            {`${title}, ${sub.charAt(0).toLowerCase()}${sub.slice(1)}`}
          </Text>
          {rows.length ? toggleAll : null}
        </View>
        <Card flush testID={testID}>
          {rows.length ? list : nothing}
        </Card>
      </View>
    );
  }

  return (
    <Card flush title={title} sub={sub} right={rows.length ? toggleAll : null} testID={testID}>
      {rows.length === 0 ? (
        nothing
      ) : (
        <>
          {head ? <TableHead cols={COLS} /> : null}
          {rows.map((r, i) => {
            const on = picked.has(dueKey(r));
            return (
              <TableRow
                key={dueKey(r)}
                cols={COLS}
                height={52}
                first={i === 0}
                checked={on}
                disabled={disabled}
                label={rowLabel(r)}
                onPress={() => setPicked(toggleKey(picked, dueKey(r)))}
                cells={[
                  <TickBox key="t" on={on} size={20} />,
                  <TwoLine
                    key="f"
                    title={r.fee_head}
                    sub={r.deposit ? `Goes to ${r.deposit.name}` : undefined}
                  />,
                  r.month ? monthLabel(r.month) : 'Once',
                  <Amount key="c" value={r.charge} muted />,
                  <Amount key="w" value={r.waiver} muted dash />,
                  <Amount key="p" value={r.payable} strong />,
                ]}
              />
            );
          })}
        </>
      )}
    </Card>
  );
}

/** "16 paid  January to July, Session Fee": folded, "Show" lists them with their receipts. */
function Settled({ rows, phone }: { rows: readonly DueRow[]; phone: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Card flush testID="fee-settled">
      <View className={cn('min-h-14 flex-row items-center gap-3 pr-5', phone ? 'pl-4' : 'pl-5')}>
        <Icon icon={Check} size={18} rawColor="#166534" />
        <Text weight="semibold" className={cn('text-[15px]', phone && 'min-w-0 flex-1')}>
          {settledTitle(rows)}
        </Text>
        {phone ? null : (
          <Text numberOfLines={1} className="min-w-0 flex-1 text-[14px] text-slate-500">
            {settledSummary(rows)}
          </Text>
        )}
        <LinkButton
          label={open ? 'Hide' : 'Show'}
          icon={open ? ChevronUp : ChevronDown}
          onPress={() => setOpen(!open)}
          testID="fee-settled-toggle"
        />
      </View>
      {open
        ? rows.map((r) => (
            <View
              key={dueKey(r)}
              className={cn(
                'min-h-11 flex-row items-center gap-3 border-t border-slate-100 py-1.5',
                phone ? 'px-4' : 'px-5',
              )}
            >
              <Text numberOfLines={1} className="min-w-0 flex-1 text-[14px] text-slate-700">
                {`${r.fee_head}${r.month ? ` · ${monthLabel(r.month)}` : ''}`}
              </Text>
              <Text className="text-[13px] text-slate-500">
                {r.status === 'waived'
                  ? 'Waived'
                  : r.receipt_no
                    ? `Receipt #${r.receipt_no}`
                    : 'Paid'}
              </Text>
              <View className="w-24">
                <Amount value={r.status === 'waived' ? r.waiver : r.paid_amount} muted />
              </View>
            </View>
          ))
        : null}
    </Card>
  );
}

const savedTitle = (s: Saved) => (s.receipt_no ? `Receipt #${s.receipt_no} saved` : 'Fees saved');

function DoneMark({ size }: { size: 48 | 56 }): ReactNode {
  return (
    <View
      className="items-center justify-center rounded-full bg-green-100"
      style={{ width: size, height: size }}
    >
      <Icon icon={Check} size={size / 2} rawColor="#166534" />
    </View>
  );
}

function SavedCard({
  saved,
  onPrint,
  onBack,
}: {
  saved: Saved;
  onPrint: () => void;
  onBack: () => void;
}) {
  return (
    <Card testID="fee-saved">
      <View className="flex-row flex-wrap items-center gap-4">
        <DoneMark size={48} />
        <View className="min-w-[240px] flex-1">
          <Text weight="bold" accessibilityRole="header" className="text-[18px] leading-[26px]">
            {savedTitle(saved)}
          </Text>
          <Text className="text-[14px] leading-5 text-slate-500">
            {[
              `${saved.name} paid ${formatTaka(saved.total)}`,
              ...saved.destinations.map((d) => `${d.name} ${formatMoney(d.amount)}`),
            ].join(' · ')}
          </Text>
        </View>
        <View className="flex-row gap-2">
          <Button variant="outline" icon={Printer} label="Print again" onPress={onPrint} />
          <Button
            variant="outline"
            label={`Back to ${saved.name.split(' ')[0]}`}
            onPress={onBack}
            testID="fee-saved-back"
          />
        </View>
      </View>
    </Card>
  );
}

function SavedPhone({
  saved,
  onOpen,
  onShare,
  onNext,
}: {
  saved: Saved;
  onOpen: () => void;
  onShare: () => void;
  onNext: () => void;
}) {
  useStepBack(onNext);
  return (
    <>
      <NavbarSlot
        back={{ label: 'Close', onPress: onNext }}
        heading={{ title: 'Collect fees', sub: formatDay(saved.date) }}
        hideTabs
      />
      <Card flush testID="fee-saved">
        <View className="items-center gap-3 px-4 py-7">
          <DoneMark size={56} />
          <Text
            weight="bold"
            accessibilityRole="header"
            className="text-center text-[18px] leading-[26px]"
          >
            {savedTitle(saved)}
          </Text>
          <Text weight="bold" tabular className="text-[28px] leading-9">
            {formatTaka(saved.total)}
          </Text>
          <Text className="text-center text-[14px] leading-5 text-slate-500">
            {`${saved.name} · ${saved.where}`}
          </Text>
        </View>
        <View className="gap-2 border-t border-slate-100 p-4">
          <Button size="lg" icon={Printer} label="Open receipt" onPress={onOpen} />
          <Button
            size="lg"
            variant="outline"
            icon={Share2}
            label={Platform.OS === 'web' ? 'Download receipt' : 'Share receipt'}
            onPress={onShare}
          />
          <Button
            size="lg"
            variant="outline"
            icon={Search}
            label="Next student"
            onPress={onNext}
            testID="fee-next"
          />
        </View>
      </Card>
    </>
  );
}
