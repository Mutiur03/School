/**
 * Settings tab of a registration page (mockup "Registration and admission redesign"): the switch
 * that opens the form, the rolls of each section with a printed line, the notice PDF, the papers
 * to attach and the nearby classmate list, all for the picked year. A year without settings yet
 * is created from here. Phones list the parts and open each on a page of its own. The page's
 * frame (header, tabs, year) is the screen's: `frame` draws it around this content.
 * Live data: /api/registration-settings/<variant> (src/lib/api/registration.ts).
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { RefreshCw, TriangleAlert } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/states';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { Note, TableHead, TableRow, type Col } from '@/features/finance/kit';
import { Card, Pill, StateMessage } from '@/features/platform/kit';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { PickedFile, RegConfig, RegSettingsInput } from '@/lib/api';
import { useLeaveGuard } from '@/navigation/LeaveGuard';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { classmatesText, nameLines, rollCount, rollsWarning } from './forms/settings-model';
import {
  AreaField,
  LineField,
  ExpandEditor,
  NoticeCard,
  RadioLines,
  RemoveNoticeDialog,
  SaveBar,
  StepHead,
  StepRow,
} from './forms/settings-ui';
import { fileNameOf } from './model';
import { regFormValues, regSettingsFormSchema } from './registration-model';

const SECTION_COLS: readonly Col[] = [
  { label: 'Section', w: 14 },
  { label: 'Rolls', w: 26 },
  { label: 'Students', w: 15 },
  { label: 'Printed instruction', w: 45 },
];

/** Phones: the part open on its own page (a section's index, or one of the others). */
type Step = number | 'notice' | 'papers' | 'classmates' | null;

export interface SettingsFrame {
  footer: ReactNode;
  /** Phones: one part is open, so the tabs and the year picker are out of the way. */
  step: boolean;
  children: ReactNode;
  refresh: () => void;
  refreshing: boolean;
}

export function RegistrationSettings({
  cfg,
  year,
  ready,
  frame,
}: {
  cfg: RegConfig;
  year: string;
  /** The page knows its year (the latest settings have loaded). */
  ready: boolean;
  frame: (f: SettingsFrame) => ReactNode;
}) {
  const { registration } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const phone = useBreakpoint() === 'mobile';
  const { realSections } = useSchoolClasses();
  const classSections = realSections(cfg.programClass);
  const className = `Class ${cfg.programClass}`;
  const [notice, setNotice] = useState<PickedFile | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [step, setStep] = useState<Step>(null);
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'registration', cfg.variant, 'settings', year),
    queryFn: ({ signal }) => registration.settings(cfg, year, signal),
    enabled: ready,
  });
  const { control, handleSubmit, reset, getValues, formState } = useForm<RegSettingsInput>({
    resolver: zodResolver(regSettingsFormSchema),
    defaultValues: regFormValues(q.data, year, classSections),
    mode: 'onBlur',
  });
  useEffect(() => setStep(null), [year]);
  const values = useWatch({ control }) as RegSettingsInput;
  const rows = values.sections;
  const noSections = rows.length === 1 && !rows[0]!.section;
  const source = values.classmates_source;
  const dirty = formState.isDirty || notice !== null;
  const loadedYear = useRef<string | null>(null);
  useEffect(() => {
    // A live refetch must not wipe what is being typed; another year always loads.
    if (dirty && loadedYear.current === year) return;
    if (q.data) {
      loadedYear.current = year;
      reset(regFormValues(q.data, year, classSections));
    }
    setNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when new settings arrive
  }, [q.data, year, classSections, reset]);
  useLeaveGuard(dirty, {
    title: 'Leave without saving?',
    message: 'Your registration settings changes have not been saved.',
  });

  const s = q.data;
  const exists = !!s?.exists;
  const save = useAdminMutation({
    mutationFn: (v: RegSettingsInput) =>
      // Save under the year being edited (the header's picker).
      registration.saveSettings(cfg, { ...v, year }, notice, s?.notice ?? null),
    invalidate: [['registration', cfg.variant, 'settings']],
    success: () => (exists ? 'Settings saved.' : `${cfg.yearText(year)} settings created.`),
    failure: 'Couldn’t save the settings.',
    onSuccess: () => {
      reset(getValues()); // saved: no longer dirty, so the refetched settings load
      setNotice(null);
      setStep(null);
    },
  });
  const removeNotice = useAdminMutation({
    mutationFn: () => registration.removeNotice(cfg, year),
    invalidate: [['registration', cfg.variant, 'settings']],
    success: 'Notice removed.',
    failure: 'Couldn’t remove the notice.',
    onSuccess: () => setRemoveOpen(false),
  });
  const submit = () =>
    void handleSubmit(
      (v) => save.mutate(v),
      (errors) => {
        const at = Array.isArray(errors.sections) ? errors.sections.findIndex(Boolean) : -1;
        if (phone && at >= 0) setStep(at);
        toast.error('Write the rolls as a range, like 01-50.');
      },
    )();
  const discard = () => {
    reset(regFormValues(s, year, classSections));
    setNotice(null);
  };

  const someRolls = rows.some((r) => r.rolls.trim());
  const rollsHint = (i: number) => {
    const n = rollCount(rows[i]?.rolls ?? '');
    return n ? `${n.toLocaleString()} students can register` : 'A range, like 01-50';
  };

  const topCard = (
    <Card flush>
      <View className="px-5 py-3.5">
        <Controller
          control={control}
          name="reg_open"
          render={({ field }) => (
            <Switch
              value={field.value}
              onChange={field.onChange}
              label="Accept registrations"
              description={
                field.value
                  ? s?.reg_open
                    ? 'Students can fill the form on the website now.'
                    : 'Students can fill the form on the website when you save.'
                  : s?.reg_open
                    ? 'The website shows “Closed” when you save.'
                    : 'The website shows “Closed”.'
              }
              testID="reg-open"
            />
          )}
        />
      </View>
    </Card>
  );

  const rollsField = (i: number) => (
    <LineField
      control={control}
      name={`sections.${i}.rolls`}
      label="Rolls"
      placeholder="01-50"
      hint={rollsHint(i)}
      expand
      testID={`reg-rolls-${i}`}
    />
  );
  const instructionField = (i: number) => (
    <AreaField
      control={control}
      name={`sections.${i}.instruction`}
      label="Printed instruction"
      placeholder="Add an instruction"
      hint={noSections ? 'Printed on the form.' : 'Printed for this section only.'}
      rows={phone ? 3 : 2}
    />
  );
  const sectionsCard = noSections ? (
    <Card title={`${className} rolls`} sub="This class has no sections, so there is one roll range">
      <View className="flex-row gap-4">
        <View className="w-[280px]">{rollsField(0)}</View>
        <View style={{ flex: 1 }}>{instructionField(0)}</View>
      </View>
    </Card>
  ) : (
    <Card
      title={`${className} sections`}
      sub="Rolls a student can pick, and what is printed for that section"
      flush
      testID="reg-sections"
    >
      <TableHead cols={SECTION_COLS} />
      {rows.map((r, i) => {
        const n = rollCount(r.rolls);
        return (
          <TableRow
            key={r.section}
            cols={SECTION_COLS}
            height={64}
            cells={[
              <Text key="s" weight="semibold" className="text-[15px] leading-[22px]">
                {r.section}
              </Text>,
              <Controller
                key="r"
                control={control}
                name={`sections.${i}.rolls`}
                render={({ field, fieldState }) => (
                  <View className="w-full gap-1">
                    <View className="flex-row items-center gap-1">
                      <View style={{ flex: 1 }}>
                        <Input
                          ref={field.ref}
                          value={field.value}
                          onChangeText={field.onChange}
                          onBlur={field.onBlur}
                          accessibilityLabel={`Section ${r.section} rolls`}
                          placeholder="01-50"
                          invalid={!!fieldState.error || (someRolls && !field.value.trim())}
                          stateIcon={false}
                          testID={`reg-rolls-${i}`}
                        />
                      </View>
                      <ExpandEditor
                        title={`Section ${r.section} rolls`}
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="01-39, 41-50"
                        list
                      />
                    </View>
                    {fieldState.error ? (
                      <Text className="text-[12px] leading-4 text-red-700">
                        {fieldState.error.message}
                      </Text>
                    ) : null}
                  </View>
                )}
              />,
              n ? (
                n.toLocaleString()
              ) : r.rolls.trim() ? (
                '–'
              ) : (
                <Text key="n" weight="semibold" className="text-[14px] leading-5 text-amber-800">
                  No rolls
                </Text>
              ),
              <Controller
                key="i"
                control={control}
                name={`sections.${i}.instruction`}
                render={({ field }) => (
                  <View className="w-full flex-row items-center gap-1">
                    <View style={{ flex: 1 }}>
                      <Input
                        ref={field.ref}
                        value={field.value}
                        onChangeText={field.onChange}
                        onBlur={field.onBlur}
                        accessibilityLabel={`Section ${r.section} printed instruction`}
                        placeholder="Add an instruction"
                        // Instructions are sentences: a one-line box would cut them off.
                        multiline
                        rows={2}
                      />
                    </View>
                    <ExpandEditor
                      title={`Section ${r.section} printed instruction`}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Add an instruction"
                    />
                  </View>
                )}
              />,
            ]}
          />
        );
      })}
    </Card>
  );

  const noticeCard = (
    <NoticeCard
      stored={s?.notice}
      picked={notice}
      onPick={setNotice}
      onRemove={() => setRemoveOpen(true)}
      testID="reg-notice"
    />
  );
  const papers = (
    <AreaField
      control={control}
      name="attachment_instruction"
      label="Papers to attach"
      placeholder="For example: birth certificate copy, 2 photos"
      hint="Printed on the form."
      rows={phone ? 5 : 3}
    />
  );
  const enrolled = s?.classmates_source === 'default' ? nameLines(s.classmates).length : 0;
  const ownNames = nameLines(values.classmates).length;
  const classmates = (
    <View className="gap-2">
      {phone ? null : (
        <Text size="sm" weight="medium">
          Nearby classmate list
        </Text>
      )}
      <Controller
        control={control}
        name="classmates_source"
        render={({ field }) => (
          <RadioLines
            label="Nearby classmate list"
            value={field.value}
            onChange={field.onChange}
            options={[
              {
                value: 'default',
                label: `Use the ${className} student list`,
                sub: enrolled
                  ? `${enrolled.toLocaleString()} names, kept up to date by itself`
                  : 'Kept up to date by itself',
                testID: 'reg-classmates-default',
              },
              { value: 'custom', label: 'Write my own list', testID: 'reg-classmates-custom' },
            ]}
          />
        )}
      />
      {source === 'custom' ? (
        <AreaField
          control={control}
          name="classmates"
          label="Names"
          placeholder={'আব্দুল করিম\nরহিম উদ্দিন'}
          hint={`One name on each line.${ownNames ? ` ${ownNames.toLocaleString()} ${ownNames === 1 ? 'name' : 'names'}.` : ''}`}
          rows={phone ? 8 : 4}
        />
      ) : null}
    </View>
  );

  const warning = rollsWarning(
    noSections ? [{ section: className, rolls: rows[0]!.rolls }] : rows,
    values.reg_open,
  );
  const warn = warning ? <Note tone="warn" text={warning} testID="reg-warning" /> : null;
  const saveLabel = exists ? 'Save settings' : 'Create settings';
  const onStep = phone && step !== null;
  const footer = !s ? null : onStep ? (
    <SaveBar
      single
      text=""
      label={saveLabel}
      busy={save.isPending}
      disabled={!dirty && exists}
      onSave={submit}
      testID="reg"
    />
  ) : dirty || !exists ? (
    <SaveBar
      text={
        exists ? 'You have changes that aren’t saved' : `${cfg.yearText(year)} is not created yet`
      }
      label={saveLabel}
      busy={save.isPending}
      onSave={submit}
      onDiscard={dirty ? discard : undefined}
      testID="reg"
    />
  ) : null;

  const stepSub = `${className} settings, ${cfg.yearText(year)}`;
  const body = q.isError ? (
    <Card flush>
      <StateMessage
        icon={TriangleAlert}
        title="Couldn’t load the settings"
        text="Check your internet, then try again. Nothing is lost."
        action={<Button icon={RefreshCw} label="Try again" onPress={() => void q.refetch()} />}
      />
    </Card>
  ) : q.isPending ? (
    <Card>
      <View className="gap-5 py-1">
        <Skeleton height={18} width="40%" />
        <Skeleton height={44} width="60%" />
        <Skeleton height={44} width="60%" />
      </View>
    </Card>
  ) : onStep ? (
    <>
      <StepHead
        title={
          typeof step === 'number'
            ? noSections
              ? `${className} rolls`
              : `Section ${rows[step]?.section ?? ''}`
            : step === 'notice'
              ? 'Notice'
              : step === 'papers'
                ? 'Papers to attach'
                : 'Nearby classmate list'
        }
        sub={stepSub}
        onBack={() => setStep(null)}
      />
      {step === 'notice' ? (
        noticeCard
      ) : (
        <Card flush>
          <View className="gap-4 p-4">
            {typeof step === 'number' ? (
              <>
                {rollsField(step)}
                {instructionField(step)}
              </>
            ) : step === 'papers' ? (
              papers
            ) : (
              classmates
            )}
          </View>
        </Card>
      )}
    </>
  ) : phone ? (
    <>
      {dirty || !exists ? <NavbarSlot hideTabs /> : null}
      {warn}
      {topCard}
      <View className="gap-2">
        <Text weight="bold" accessibilityRole="header" className="text-[16px] leading-6">
          {noSections ? `${className} rolls` : `${className} sections`}
        </Text>
        <Card flush>
          {rows.map((r, i) => {
            const n = rollCount(r.rolls);
            return (
              <StepRow
                key={r.section}
                first={i === 0}
                title={noSections ? 'Rolls' : `Section ${r.section}`}
                sub={
                  n
                    ? `${r.rolls.trim()}, ${n.toLocaleString()} students`
                    : r.rolls.trim() || 'Nobody can register yet'
                }
                right={r.rolls.trim() ? undefined : <Pill label="No rolls" tone="amber" />}
                onPress={() => setStep(i)}
                testID={`reg-step-${i}`}
              />
            );
          })}
        </Card>
      </View>
      <Card flush>
        <StepRow
          first
          title="Notice"
          sub={notice?.name ?? (s?.notice ? fileNameOf(s.notice) : 'No notice yet')}
          onPress={() => setStep('notice')}
          testID="reg-step-notice"
        />
        <StepRow
          title="Papers to attach"
          sub={values.attachment_instruction.replace(/\s*\n\s*/g, ', ') || 'Nothing yet'}
          onPress={() => setStep('papers')}
          testID="reg-step-papers"
        />
        <StepRow
          title="Nearby classmate list"
          sub={classmatesText(values, className)}
          onPress={() => setStep('classmates')}
          testID="reg-step-classmates"
        />
      </Card>
    </>
  ) : (
    <>
      {warn}
      {topCard}
      {sectionsCard}
      {noticeCard}
      <Card title="On the form">
        <View className="flex-row gap-4">
          <View style={{ flex: 1 }}>{papers}</View>
          <View style={{ flex: 1 }}>{classmates}</View>
        </View>
      </Card>
    </>
  );

  return (
    <>
      {frame({
        footer,
        step: onStep,
        children: <View className={phone ? 'gap-4' : 'gap-6'}>{body}</View>,
        refresh: () => void q.refetch(),
        refreshing: q.isRefetching,
      })}
      <RemoveNoticeDialog
        open={removeOpen}
        what={`${cfg.yearText(year)} notice`}
        busy={removeNotice.isPending}
        onClose={() => setRemoveOpen(false)}
        onConfirm={() => removeNotice.mutate(undefined)}
      />
    </>
  );
}
