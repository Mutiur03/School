/**
 * Add / edit subject (mockup "Subjects", form boards). The kind (single, with papers, a paper)
 * is picked first and locked when editing; then name and class, "Paper of" for a paper, how
 * marks are entered (one total, or CQ / MCQ / Practical parts with their pass marks and a total
 * row), who takes it (classes with groups), how it is assessed and its place on the marksheet.
 * Values are checked with the shared subjectFormSchema, the one the server validates with; the
 * errors are put in plain words and counted in a red banner.
 */
import { hasGroups, subjectFormSchema } from '@school/shared-schemas';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch, type Control } from 'react-hook-form';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { useControlTouch } from '@/components/ui/control';
import { Dialog } from '@/components/ui/Dialog';
import { FieldError } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Select } from '@/components/ui/Select';
import { Text } from '@/components/ui/Text';
import { ChoiceChips, ErrorBanner, Labeled } from '@/features/students/popups/parts';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { Subject, SubjectInput, SubjectType } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  breakdownTotals,
  issuesToErrors,
  subjectDefaults,
  toSubjectInput,
  type SubjectFormValues,
} from './form';
import { nextPriority, paperName } from './model';
import { GROUP_CHIPS } from './list/view';

type Name = keyof SubjectFormValues;
export type FieldErrors = Partial<Record<Name, string>>;

/** What the form opens with when adding. */
export interface SubjectPreset {
  kind: SubjectType;
  cls: number | null;
  parentId: number | null;
}

const KINDS: { value: SubjectType; label: string; short: string; hint: string }[] = [
  { value: 'single', label: 'Single subject', short: 'Single', hint: 'One mark, e.g. Mathematics' },
  {
    value: 'main',
    label: 'With papers',
    short: 'With papers',
    hint: 'e.g. Bangla 1st and 2nd paper',
  },
  { value: 'paper', label: 'A paper', short: 'A paper', hint: 'Of a subject with papers' },
];

const PARTS = [
  { label: 'CQ', full: 'cq_mark', pass: 'cq_pass_mark' },
  { label: 'MCQ', full: 'mcq_mark', pass: 'mcq_pass_mark' },
  { label: 'Practical', full: 'practical_mark', pass: 'practical_pass_mark' },
] as const;

/** Schema messages in plain words. */
export function plainError(field: Name, message: string): string {
  if (field === 'name')
    return /required/i.test(message)
      ? 'Give the subject a name.'
      : 'Use letters, numbers and spaces only.';
  if (field === 'class') return 'Pick a class.';
  if (field === 'parent_id') return 'Pick the subject this paper belongs to.';
  if (field === 'full_mark')
    return /sum/i.test(message)
      ? 'Full marks must equal the total of the parts.'
      : 'Full marks must be more than 0.';
  if (field === 'pass_mark')
    return /exceed/i.test(message)
      ? 'Pass marks can’t be more than full marks.'
      : /sum/i.test(message)
        ? 'Pass marks must equal the total of the parts’ pass marks.'
        : 'Type the pass marks.';
  if (field === 'cq_mark' && /at least one/i.test(message))
    return 'Give at least one part some marks.';
  if (field.endsWith('_pass_mark')) return 'A part’s pass mark can’t be more than its marks.';
  return message;
}

// Columns use React Native's numeric flex (basis 0), not NativeWind's flex-1 (basis 0%):
// on Android the 0% basis was sized by content, so a right-aligned number box took the row.
const COL = { flex: 1 } as const;
const COL_WIDE = { flex: 1.4 } as const;
// Full and pass marks: a fixed share of the row, not flex. On Android the right-aligned number
// box still took the row with flex, so each column gets an explicit percent width.
const HALF = { width: '48%' } as const;
// The number box is exactly as wide as its column, whatever Android measures for its text.
const FILL = { width: '100%' } as const;

function NumberField({
  control,
  name,
  label,
  size,
  placeholder,
}: {
  control: Control<SubjectFormValues>;
  name: Name;
  label: string;
  size: 'md' | 'lg';
  placeholder?: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Input
          testID={`subject-${name}`}
          kind="number"
          size={size}
          accessibilityLabel={label}
          placeholder={placeholder}
          value={String(field.value)}
          onChangeText={field.onChange}
          invalid={!!fieldState.error}
          stateIcon={false}
          className="text-right"
          style={FILL}
        />
      )}
    />
  );
}

export function SubjectFormDialog({
  open,
  editing,
  preset,
  year,
  yearSubjects,
  busy,
  serverErrors,
  onClose,
  onSubmit,
}: {
  open: boolean;
  editing: Subject | null;
  preset: SubjectPreset;
  year: number;
  yearSubjects: readonly Subject[];
  busy: boolean;
  serverErrors: FieldErrors | null;
  onClose: () => void;
  onSubmit: (input: SubjectInput) => void;
}) {
  const mobile = useBreakpoint() === 'mobile';
  const touch = useControlTouch();
  const size = touch ? 'md' : 'lg';
  const { classOptions, label } = useSchoolClasses();
  const [tried, setTried] = useState(false);
  const { control, reset, getValues, setValue, setError, clearErrors, formState } =
    useForm<SubjectFormValues>({ defaultValues: subjectDefaults() });

  useEffect(() => {
    if (!open) return;
    setTried(false);
    if (editing) {
      reset(subjectDefaults(editing));
      return;
    }
    const parent = preset.parentId
      ? (yearSubjects.find((s) => s.id === preset.parentId) ?? null)
      : null;
    const cls = parent?.class ?? preset.cls;
    const d = subjectDefaults(null, cls ?? undefined);
    d.subject_type = preset.kind;
    d.full_mark = '100';
    d.pass_mark = '33';
    for (const p of PARTS) {
      d[p.full] = '';
      d[p.pass] = '';
    }
    if (parent) {
      const papers = yearSubjects.filter((s) => s.parent_id === parent.id).length;
      d.parent_id = String(parent.id);
      d.name = paperName(parent, papers);
      d.group = parent.group ?? '';
    }
    d.priority = cls == null ? '1' : String(nextPriority(yearSubjects, cls, parent?.id ?? null));
    reset(d);
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!serverErrors) return;
    for (const [k, m] of Object.entries(serverErrors)) {
      setError(k as Name, { type: 'server', message: plainError(k as Name, m ?? '') });
    }
  }, [serverErrors, setError]);

  const v = useWatch({ control }) as SubjectFormValues;
  const cls = v.class === '' ? null : Number(v.class);
  const kind = v.subject_type;
  const parts = v.marking_scheme === 'BREAKDOWN';
  const totals = breakdownTotals(v);
  const mains = useMemo(
    () =>
      yearSubjects.filter(
        (s) => s.subject_type === 'main' && s.class === cls && s.id !== editing?.id,
      ),
    [yearSubjects, cls, editing],
  );
  const parent = kind === 'paper' ? mains.find((s) => String(s.id) === v.parent_id) : undefined;
  const clsName = cls == null ? 'the class' : label(cls);
  const errors = formState.errors;
  const errorCount = Object.keys(errors).length;
  const err = (n: Name) => errors[n]?.message ?? null;
  const overPart = PARTS.find((p) => Number(v[p.pass] || 0) > Number(v[p.full] || 0));
  const partError =
    PARTS.some((p) => err(p.pass)) && overPart
      ? `${overPart.label} pass marks (${v[overPart.pass]}) are more than its full marks (${v[overPart.full] || 0}).`
      : (PARTS.flatMap((p) => [err(p.full), err(p.pass)]).find(Boolean) ?? null);

  const priorityHint =
    cls == null
      ? 'Lower comes first.'
      : kind === 'paper'
        ? parent
          ? `Order under ${parent.name}. Next free: ${nextPriority(yearSubjects, cls, parent.id)}.`
          : 'Order under its subject.'
        : `Lower comes first. Next free in ${clsName}: ${nextPriority(yearSubjects, cls)}.`;

  const submit = () => {
    setTried(true);
    clearErrors();
    const input = toSubjectInput(getValues(), year);
    const parsed = subjectFormSchema.safeParse(input);
    if (!parsed.success) {
      const errs = issuesToErrors(parsed.error.issues);
      for (const [k, m] of Object.entries(errs)) {
        setError(k as Name, { type: 'schema', message: plainError(k as Name, m ?? '') });
      }
      return;
    }
    onSubmit(input);
  };

  const title = editing
    ? `Edit ${editing.name}`
    : !editing && preset.parentId && kind === 'paper' && parent
      ? `Add a paper to ${parent.name}`
      : 'Add subject';

  return (
    <Dialog
      open={open}
      onClose={busy ? () => {} : onClose}
      title={title}
      description={`${cls == null ? 'Pick a class' : clsName} · ${year}`}
      size="xl"
      testID="subject-form"
      footer={
        <>
          <Button variant="outline" label="Cancel" onPress={onClose} disabled={busy} />
          <Button
            label={busy ? 'Saving…' : editing ? 'Save changes' : 'Add subject'}
            onPress={submit}
            disabled={busy}
            testID="subject-submit"
          />
        </>
      }
    >
      <View className="gap-5">
        {tried && errorCount ? (
          <ErrorBanner
            text={`Fix ${errorCount} ${errorCount === 1 ? 'thing' : 'things'} before saving.`}
          />
        ) : null}

        {/* Kind */}
        <View className="gap-1.5">
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="Kind of subject"
            className="flex-row gap-2"
          >
            {KINDS.map((k) => {
              const on = k.value === kind;
              const locked = !!editing;
              return (
                <Pressable
                  key={k.value}
                  testID={`subject-kind-${k.value}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on, disabled: locked && !on }}
                  disabled={locked}
                  style={COL}
                  onPress={() => {
                    setValue('subject_type', k.value);
                    if (k.value === 'main') setValue('marking_scheme', 'TOTAL');
                  }}
                  className={cn(
                    'min-w-0 rounded-[12px] border',
                    mobile ? 'min-h-12 items-center justify-center px-1.5' : 'gap-0.5 px-3.5 py-3',
                    on ? 'border-2 border-slate-900 bg-slate-50' : 'border-slate-300 bg-white',
                    locked && !on && 'opacity-45',
                  )}
                >
                  <Text weight="semibold" className="text-center text-sm">
                    {mobile ? k.short : k.label}
                  </Text>
                  {mobile ? null : (
                    <Text className="text-[13px] leading-[18px] text-slate-500">{k.hint}</Text>
                  )}
                </Pressable>
              );
            })}
          </View>
          {mobile ? (
            <Text className="text-[13px] leading-[18px] text-slate-500">
              {KINDS.find((k) => k.value === kind)?.hint}
            </Text>
          ) : null}
        </View>

        {/* Name and class */}
        <View className="flex-row gap-3">
          <View className="min-w-0" style={COL_WIDE}>
            <Labeled label="Name" error={err('name')}>
              <Controller
                control={control}
                name="name"
                render={({ field, fieldState }) => (
                  <Input
                    testID="subject-name"
                    size={size}
                    accessibilityLabel="Name"
                    placeholder="e.g. Physics"
                    value={field.value}
                    onChangeText={field.onChange}
                    invalid={!!fieldState.error}
                  />
                )}
              />
            </Labeled>
          </View>
          <View className="min-w-0" style={COL}>
            <Labeled label="Class" error={err('class')}>
              <Controller
                control={control}
                name="class"
                render={({ field, fieldState }) => (
                  <Select
                    testID="subject-class"
                    label="Class"
                    value={field.value}
                    invalid={!!fieldState.error}
                    onChange={(c) => {
                      field.onChange(c);
                      setValue('parent_id', '');
                      if (!hasGroups(Number(c))) setValue('group', '');
                    }}
                    options={classOptions.map((c) => ({ value: String(c.value), label: c.label }))}
                  />
                )}
              />
            </Labeled>
          </View>
        </View>

        {kind === 'paper' ? (
          <Labeled
            label="Paper of"
            error={err('parent_id')}
            hint={
              parent
                ? `Its marks add up into ${parent.name} on the marksheet.`
                : mains.length
                  ? null
                  : `${clsName} has no subject with papers yet. Add one first.`
            }
          >
            <Controller
              control={control}
              name="parent_id"
              render={({ field, fieldState }) => (
                <Select
                  testID="subject-parent"
                  label="Paper of"
                  value={field.value}
                  invalid={!!fieldState.error}
                  disabled={!mains.length}
                  onChange={(p) => {
                    field.onChange(p);
                    const main = mains.find((s) => String(s.id) === p);
                    if (main) setValue('group', main.group ?? '');
                    if (!editing && cls != null && main)
                      setValue('priority', String(nextPriority(yearSubjects, cls, main.id)));
                  }}
                  options={mains.map((s) => ({ value: String(s.id), label: s.name }))}
                />
              )}
            />
          </Labeled>
        ) : null}

        {kind === 'main' ? (
          <View className="rounded-[12px] bg-slate-50 px-3.5 py-3">
            <Text className="text-[13px] leading-[18px] text-slate-600">
              Full and pass marks add up from its papers. Save it, then add each paper with “+
              Paper”.
            </Text>
          </View>
        ) : (
          <View className="gap-3">
            <Labeled label="How are marks entered?">
              <Controller
                control={control}
                name="marking_scheme"
                render={({ field }) => (
                  <SegmentedControl
                    fill
                    size="lg"
                    accessibilityLabel="How are marks entered?"
                    segments={[
                      { value: 'TOTAL', label: 'One total', testID: 'subject-scheme-total' },
                      { value: 'BREAKDOWN', label: 'In parts', testID: 'subject-scheme-parts' },
                    ]}
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
            </Labeled>
            {parts ? (
              <View className="gap-1.5">
                {/* shrink-0: inside the dialog's column this box must keep its height. */}
                <View
                  testID="subject-parts"
                  className="shrink-0 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
                >
                  <View className="min-h-9 flex-row items-center gap-2 bg-slate-50 px-3">
                    <Text
                      weight="semibold"
                      className="min-w-0 text-xs uppercase text-slate-500"
                      style={COL}
                    >
                      Part
                    </Text>
                    <Text
                      weight="semibold"
                      className="w-[84px] shrink-0 text-right text-xs uppercase text-slate-500"
                    >
                      Full
                    </Text>
                    <Text
                      weight="semibold"
                      className="w-[84px] shrink-0 text-right text-xs uppercase text-slate-500"
                    >
                      Pass
                    </Text>
                  </View>
                  {PARTS.map((p) => (
                    <View
                      key={p.label}
                      className="min-h-[56px] flex-row items-center gap-2 border-t border-slate-100 px-3 py-1.5"
                    >
                      <Text weight="medium" className="min-w-0 text-sm" style={COL}>
                        {p.label}
                      </Text>
                      <View className="w-[84px] shrink-0">
                        <NumberField
                          control={control}
                          name={p.full}
                          label={`${p.label} full marks`}
                          placeholder="0"
                          size={size}
                        />
                      </View>
                      <View className="w-[84px] shrink-0">
                        <NumberField
                          control={control}
                          name={p.pass}
                          label={`${p.label} pass marks`}
                          placeholder="0"
                          size={size}
                        />
                      </View>
                    </View>
                  ))}
                  <View className="min-h-11 flex-row items-center gap-2 border-t border-slate-200 bg-slate-50 px-3">
                    <Text weight="semibold" className="min-w-0 text-sm" style={COL}>
                      Total
                    </Text>
                    <Text
                      weight="bold"
                      tabular
                      className="w-[84px] shrink-0 pr-3 text-right text-sm"
                    >
                      {totals.full}
                    </Text>
                    <Text
                      weight="bold"
                      tabular
                      className="w-[84px] shrink-0 pr-3 text-right text-sm"
                    >
                      {totals.pass}
                    </Text>
                  </View>
                </View>
                {partError || err('full_mark') || err('pass_mark') ? (
                  <FieldError message={partError ?? err('full_mark') ?? err('pass_mark') ?? ''} />
                ) : (
                  <Text className="text-[13px] leading-[18px] text-slate-500">
                    Leave a part at 0 if this subject doesn’t have it. A student must pass every
                    part.
                  </Text>
                )}
              </View>
            ) : (
              <View className="w-full flex-row justify-between">
                <View className="min-w-0" style={HALF}>
                  <Labeled label="Full marks" error={err('full_mark')}>
                    <NumberField
                      control={control}
                      name="full_mark"
                      label="Full marks"
                      placeholder="100"
                      size={size}
                    />
                  </Labeled>
                </View>
                <View className="min-w-0" style={HALF}>
                  <Labeled label="Pass marks" error={err('pass_mark')}>
                    <NumberField
                      control={control}
                      name="pass_mark"
                      label="Pass marks"
                      placeholder="33"
                      size={size}
                    />
                  </Labeled>
                </View>
              </View>
            )}
          </View>
        )}

        {cls != null && hasGroups(cls) && kind !== 'paper' ? (
          <Labeled label="Who takes it?" error={err('group')}>
            <ChoiceChips
              fill={mobile}
              label="Who takes it?"
              testID="subject-group"
              options={[
                { value: '', label: 'Everyone' },
                ...GROUP_CHIPS.map((g) => ({ value: g, label: g })),
              ]}
              value={v.group}
              onChange={(g) => setValue('group', g)}
            />
          </Labeled>
        ) : null}

        <Labeled label="Assessed by">
          <Controller
            control={control}
            name="assessment_type"
            render={({ field }) => (
              <SegmentedControl
                fill
                size="lg"
                accessibilityLabel="Assessed by"
                segments={[
                  { value: 'exam', label: 'Exam based', testID: 'subject-assess-exam' },
                  {
                    value: 'continuous',
                    label: 'Continuous',
                    testID: 'subject-assess-continuous',
                  },
                ]}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
        </Labeled>

        <View className={cn(!mobile && 'max-w-[280px]')}>
          <Labeled label="Place on the marksheet" error={err('priority')} hint={priorityHint}>
            <NumberField
              control={control}
              name="priority"
              label="Place on the marksheet"
              placeholder="1"
              size={size}
            />
          </Labeled>
        </View>
      </View>
    </Dialog>
  );
}
