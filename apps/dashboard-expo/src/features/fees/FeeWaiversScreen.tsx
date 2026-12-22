/**
 * Fee Waivers (mockup "Accounts and fees redesign", Waivers): students who pay less, what it
 * covers, by how much and why. The form finds the student by name or phone and says what the
 * waiver does to their fees before saving ("Tuition Fee goes from 600.00 to 450.00 each month").
 * Amounts and percentages are parsed exactly (≤ 2 decimals, percent ≤ 100, as the server
 * validates). Editing keeps the student, as the server requires. Save can't be sent twice and
 * removing asks first.
 * Live data: GET/POST/PATCH/DELETE /api/fee-waivers, GET /api/fee-heads, GET /api/students,
 * GET /api/fee-receipts/statement (for the preview).
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Pencil, Plus, Search, Trash2, TriangleAlert, User, XIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { RowMenu } from '@/components/ui/RowMenu';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import {
  amountText,
  feeYears,
  finderQuery,
  waiverInput,
  waiverPreview,
  waiverValueLabel,
} from '@/features/fees/model';
import {
  DangerButton,
  FilterSelect,
  FinanceDialog,
  FinancePage,
  ListRow,
  MENU_BUTTON,
  Note,
  TableHead,
  TableRow,
  TwoLine,
  type Col,
} from '@/features/finance/kit';
import { useFeeHeads, useFinanceKey } from '@/features/finance/queries';
import { MoneyInput } from '@/features/finance/ui';
import { Card, StateMessage } from '@/features/platform/kit';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useDebounced } from '@/hooks/useDebounced';
import type { FeeWaiver, FeeWaiverInput } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

const COLS: readonly Col[] = [
  { label: 'Student', w: 28 },
  { label: 'Applies to', w: 20 },
  { label: 'Pays less by', w: 16, right: true },
  { label: 'Reason', w: 28 },
  { label: '', w: 8, right: true },
];
const CHANGED = [['fee-waivers'], ['fee-statement'], ['fee-dues']] as const;

interface Picked {
  id: number;
  text: string;
}

export function FeeWaiversScreen() {
  const { fees } = useApi();
  const key = useFinanceKey();
  const flight = useSingleFlight();
  const phone = useBreakpoint() === 'mobile';
  const [year, setYear] = useState(new Date().getFullYear());
  const q = useQuery({ queryKey: key('fee-waivers', year), queryFn: () => fees.waivers({ year }) });
  const heads = useFeeHeads();
  const waivable = (heads.data ?? []).filter((h) => h.is_waivable);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FeeWaiver | null>(null);
  const [student, setStudent] = useState<Picked | null>(null);
  const [headId, setHeadId] = useState(0);
  const [percent, setPercent] = useState(true);
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  /** Errors show after the first press on save. */
  const [tried, setTried] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<FeeWaiver | null>(null);

  const studentId = editing ? editing.student_id : (student?.id ?? null);
  const formYear = editing ? editing.year : year;
  const input = waiverInput({
    studentId,
    year: formYear,
    feeHeadId: headId || null,
    percent,
    value,
    note,
  });
  // The value alone, so its own message doesn't wait for a student.
  const valueCheck = waiverInput({
    studentId: 1,
    year: formYear,
    feeHeadId: null,
    percent,
    value,
    note: '',
  });
  const valueError =
    !valueCheck.ok && (tried || value !== '') && value !== ''
      ? valueCheck.error
      : tried && value === ''
        ? percent
          ? 'Enter a percent'
          : 'Enter an amount'
        : undefined;
  const statement = useQuery({
    queryKey: key('fee-statement', studentId ?? 0, formYear),
    queryFn: () => fees.statement(studentId!, formYear),
    enabled: open && studentId !== null,
  });
  const preview =
    input.ok && statement.data
      ? waiverPreview({
          rows: statement.data.rows,
          waivable: new Set(waivable.map((h) => h.id)),
          next: { fee_head_id: headId || null, percent, value: input.input.value },
          old: editing,
        })
      : undefined;

  const create = useAdminMutation({
    mutationFn: (v: FeeWaiverInput) => fees.createWaiver(v),
    invalidate: CHANGED,
    success: 'Waiver added.',
    failure: 'Failed to add the waiver.',
    onSuccess: () => setOpen(false),
  });
  const update = useAdminMutation({
    mutationFn: (v: { id: number; input: FeeWaiverInput }) => fees.updateWaiver(v.id, v.input),
    invalidate: CHANGED,
    success: 'Waiver saved.',
    failure: 'Failed to save the waiver.',
    onSuccess: () => setOpen(false),
  });
  const saving = create.isPending || update.isPending;
  const remove = useAdminMutation({
    mutationFn: (id: number) => fees.deleteWaiver(id),
    invalidate: CHANGED,
    success: 'Waiver removed.',
    failure: 'Failed to remove the waiver.',
    onSuccess: () => {
      setDeleteTarget(null);
      setOpen(false);
    },
  });

  const openForm = (w: FeeWaiver | null) => {
    setEditing(w);
    setStudent(null);
    setHeadId(w?.fee_head_id ?? 0);
    setPercent(w ? w.percent : true);
    setValue(w ? amountText(w.value) : '');
    setNote(w?.note ?? '');
    setTried(false);
    setOpen(true);
  };
  const submit = () => {
    setTried(true);
    if (!input.ok) return;
    const target = editing;
    void flight
      .run(() =>
        target
          ? update.mutateAsync({ id: target.id, input: input.input })
          : create.mutateAsync(input.input),
      )
      .catch(() => undefined);
  };

  const waivers = q.data ?? [];
  const covers = (w: FeeWaiver) => w.fee_head?.name ?? 'All fees';
  const session = (
    <FilterSelect
      label="Session"
      testID="fee-year"
      value={year}
      onChange={setYear}
      options={feeYears().map((y) => ({ value: y, label: String(y) }))}
      className="w-[150px]"
    />
  );

  return (
    <FinancePage
      title="Fee waivers"
      description="Students who pay less. It comes off every fee it covers."
      actions={
        <>
          {session}
          <Button
            icon={Plus}
            label="Add waiver"
            onPress={() => openForm(null)}
            testID="add-waiver"
          />
        </>
      }
      fab={
        waivers.length
          ? { label: 'Add waiver', onPress: () => openForm(null), testID: 'add-waiver' }
          : undefined
      }
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      {phone ? <View className="flex-row">{session}</View> : null}
      {q.isError && !q.data ? (
        <Card>
          <StateMessage
            icon={TriangleAlert}
            tone="red"
            title="Couldn't load the waivers"
            text={q.error.message}
            action={<Button label="Try again" onPress={() => void q.refetch()} />}
          />
        </Card>
      ) : q.isPending ? (
        <Card flush>
          {[0, 1, 2, 3].map((i) => (
            <View
              key={i}
              className={cn('h-16 justify-center px-5', i > 0 && 'border-t border-slate-100')}
            >
              <Skeleton height={18} />
            </View>
          ))}
        </Card>
      ) : waivers.length === 0 ? (
        <Card>
          <StateMessage
            icon={User}
            title={`No waivers in ${year}`}
            text="Everyone pays the full amount. Add a waiver for a student who pays less."
            action={<Button icon={Plus} label="Add waiver" onPress={() => openForm(null)} />}
          />
        </Card>
      ) : phone ? (
        <Card flush testID="fee-waivers">
          {waivers.map((w, i) => (
            <ListRow
              key={w.id}
              first={i === 0}
              title={w.student?.name ?? '–'}
              sub={`${covers(w)}${w.note ? ` · ${w.note}` : ''}`}
              right={
                <Text weight="semibold" tabular className="text-[15px]">
                  {waiverValueLabel(w)}
                </Text>
              }
              onPress={() => openForm(w)}
            />
          ))}
        </Card>
      ) : (
        <Card flush testID="fee-waivers">
          <TableHead cols={COLS} />
          {waivers.map((w) => (
            <TableRow
              key={w.id}
              testID="fee-waivers-row"
              cols={COLS}
              height={64}
              onPress={() => openForm(w)}
              cells={[
                <TwoLine
                  key="s"
                  title={w.student?.name ?? '–'}
                  sub={w.student ? `ID ${w.student.login_id}` : undefined}
                />,
                covers(w),
                <Text key="v" weight="semibold" tabular className="text-[14px]">
                  {waiverValueLabel(w)}
                </Text>,
                w.note ?? '–',
                <RowMenu
                  key="m"
                  title={w.student?.name ?? 'Waiver'}
                  buttonClassName={MENU_BUTTON}
                  items={[
                    { icon: Pencil, label: 'Edit', onPress: () => openForm(w) },
                    {
                      icon: Trash2,
                      label: 'Remove waiver',
                      destructive: true,
                      onPress: () => setDeleteTarget(w),
                    },
                  ]}
                />,
              ]}
            />
          ))}
        </Card>
      )}

      <FinanceDialog
        open={open && deleteTarget === null}
        onClose={() => setOpen(false)}
        busy={saving}
        phoneFull
        title={editing ? 'Edit waiver' : 'Add waiver'}
        sub={`For ${formYear}`}
        testID="waiver-form"
        footer={
          <>
            {phone ? null : (
              <Button
                variant="outline"
                label="Cancel"
                onPress={() => setOpen(false)}
                disabled={saving}
              />
            )}
            <Button
              size={phone ? 'lg' : 'default'}
              label={saving ? 'Saving…' : editing ? 'Save changes' : 'Add waiver'}
              onPress={submit}
              disabled={saving}
              testID="waiver-submit"
            />
          </>
        }
      >
        {editing ? (
          <Field
            label="Student"
            hint="To move a waiver to another student, remove it and add a new one."
          >
            <Text weight="medium" className="text-[15px] leading-[22px]">
              {`${editing.student?.name ?? '–'} · ID ${editing.student?.login_id ?? '–'}`}
            </Text>
          </Field>
        ) : (
          <StudentField
            key={String(open)}
            year={year}
            value={student}
            onChange={setStudent}
            error={tried && !student ? 'Pick a student' : undefined}
          />
        )}
        <Field label="Applies to" hint="“All fees” covers every fee that allows waivers.">
          <Select
            label="Applies to"
            value={headId}
            onChange={setHeadId}
            options={[
              { value: 0, label: 'All fees' },
              ...waivable.map((h) => ({ value: h.id, label: h.name })),
            ]}
            testID="waiver-head"
          />
        </Field>
        <View className="flex-row gap-4">
          <Field label="Pays less by" className="flex-1">
            <SegmentedControl<'percent' | 'fixed'>
              fill
              size="sm"
              accessibilityLabel="Pays less by"
              value={percent ? 'percent' : 'fixed'}
              onChange={(v) => setPercent(v === 'percent')}
              segments={[
                { value: 'percent', label: 'Percent' },
                { value: 'fixed', label: 'Amount' },
              ]}
            />
          </Field>
          <Field
            label={percent ? 'Percent' : 'Amount each time'}
            required
            error={valueError}
            className="flex-1"
          >
            <MoneyInput
              value={value}
              onChange={setValue}
              label={percent ? 'Percent' : 'Amount each time'}
              invalid={!!valueError}
              placeholder={percent ? '0 to 100' : '0.00'}
              testID="waiver-value"
            />
          </Field>
        </View>
        <Field label="Reason (optional)">
          <Input
            value={note}
            onChangeText={setNote}
            placeholder="Sibling, teacher's child…"
            maxLength={255}
            accessibilityLabel="Reason"
          />
        </Field>
        {preview ? (
          <Note text={preview} testID="waiver-preview" />
        ) : preview === null ? (
          <Note
            tone="warn"
            text={`${headId ? (waivable.find((h) => h.id === headId)?.name ?? 'This fee') : 'No fee that allows waivers'} is not charged to this student in ${formYear}, so this changes nothing yet.`}
          />
        ) : null}
        {phone && editing ? (
          <DangerButton
            icon={Trash2}
            label="Remove waiver"
            onPress={() => setDeleteTarget(editing)}
          />
        ) : null}
      </FinanceDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove this waiver?"
        message={`${deleteTarget?.student?.name ?? 'This student'}'s unpaid fees go back to the full amount. Fees already paid stay as they are.`}
        confirmLabel={remove.isPending ? 'Removing…' : 'Remove waiver'}
        busy={remove.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() =>
          deleteTarget &&
          void flight.run(() => remove.mutateAsync(deleteTarget.id)).catch(() => undefined)
        }
      />
    </FinancePage>
  );
}

/** Type a name or phone, pick from up to six matches; the pick shows with a ✕ to change it. */
function StudentField({
  year,
  value,
  onChange,
  error,
}: {
  year: number;
  value: Picked | null;
  onChange: (s: Picked | null) => void;
  error?: string;
}) {
  const { students } = useApi();
  const { label } = useSchoolClasses();
  const key = useFinanceKey();
  const [text, setText] = useState('');
  const query = finderQuery(useDebounced(text, 250), null);
  const q = useQuery({
    queryKey: key('fee-finder', year, 'waiver', query),
    queryFn: ({ signal }) =>
      students.list({ year, page: 1, limit: 6, search: query!.search }, signal),
    enabled: !value && query !== null,
    staleTime: 30_000,
  });
  const rows = q.data?.rows ?? [];
  return (
    <Field label="Student" required error={error}>
      <Input
        value={value ? value.text : text}
        onChangeText={setText}
        editable={!value}
        readOnly={!!value}
        kind="search"
        invalid={!!error}
        placeholder="Student name, father's name or phone"
        accessibilityLabel="Student"
        testID="waiver-student"
        leading={<Icon icon={Search} size={16} rawColor="#64748b" />}
        trailing={
          value ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change student"
              hitSlop={8}
              onPress={() => {
                onChange(null);
                setText('');
              }}
              className="h-8 w-8 items-center justify-center rounded-full active:opacity-60"
            >
              <Icon icon={XIcon} size={16} rawColor="#64748b" />
            </Pressable>
          ) : undefined
        }
      />
      {value || query === null ? null : (
        <View className="overflow-hidden rounded-[10px] border border-slate-200">
          {q.isPending ? (
            <View className="p-3">
              <Skeleton height={18} />
            </View>
          ) : rows.length === 0 ? (
            <Text className="px-3 py-3 text-[14px] text-slate-500">
              {q.isError ? q.error.message : 'No student found. Check the spelling.'}
            </Text>
          ) : (
            rows.map((s, i) => {
              const where = `${label(s.class, s.section)} · Roll ${s.roll}`;
              return (
                <Pressable
                  key={s.id}
                  testID={`waiver-hit-${s.id}`}
                  accessibilityRole="button"
                  onPress={() => onChange({ id: s.id, text: `${s.name} · ${where}` })}
                  className={cn(
                    'min-h-11 flex-row items-center gap-3 px-3 py-2 hover:bg-slate-50 active:bg-slate-50',
                    i > 0 && 'border-t border-slate-100',
                  )}
                >
                  <Text weight="medium" numberOfLines={1} className="min-w-0 flex-1 text-[14px]">
                    {s.name}
                  </Text>
                  <Text numberOfLines={1} className="text-[13px] text-slate-500">
                    {where}
                  </Text>
                </Pressable>
              );
            })
          )}
        </View>
      )}
    </Field>
  );
}
