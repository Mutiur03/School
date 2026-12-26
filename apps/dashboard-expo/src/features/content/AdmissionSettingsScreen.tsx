/**
 * Admission settings (mockup "Registration and admission redesign"): the switch that opens the
 * form, the year and the classes; what each class's students pick from (user IDs, lists, serial
 * numbers) with a warning when something is missing; the notice PDF; and the text printed on every
 * form. Phones list the parts and open each on a page of its own. Nothing is saved before Save.
 * Validated with the shared admissionSettingsSchema (the server runs the same schema).
 * Live data: GET/PUT /api/admission-settings, DELETE /api/admission-settings/notice, POST /api/admission-settings/upload-url.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import {
  admissionSettingsDefaultValues,
  admissionSettingsSchema,
  type AdmissionSettingsData,
  type AdmissionSettingsFormInput,
} from '@school/shared-schemas';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Check, ChevronDown, ChevronRight, RefreshCw, TriangleAlert } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { Note } from '@/features/finance/kit';
import { Cap, Card, StateMessage } from '@/features/platform/kit';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { TickBox } from '@/features/students/list/parts';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { AdmissionClassSetting, AdmissionSettings, PickedFile } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useLeaveGuard } from '@/navigation/LeaveGuard';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import {
  admissionWarning,
  classGap,
  csv,
  idsText,
  serialText,
  type ClassGap,
} from './forms/settings-model';
import {
  AreaField,
  GapPill,
  LineField,
  NoticeCard,
  RemoveNoticeDialog,
  SaveBar,
  StepHead,
  StepRow,
} from './forms/settings-ui';
import { fileNameOf, namedClasses, toggleClassList } from './model';

type Values = AdmissionSettingsFormInput;
/** Phones: the part open on its own page (a class number, the notice or the printed text). */
type Step = number | 'notice' | 'printed' | null;

const toForm = (s: AdmissionSettings | null | undefined): Values =>
  s
    ? { ...admissionSettingsDefaultValues, ...s.values, notice_key: null }
    : { ...admissionSettingsDefaultValues };

const GAP_PILL = { lists: 'List missing', serials: 'Serials missing' } as const;
const isOn = (v: Values['admission_open']) => v === true || v === 'true';

export function AdmissionSettingsScreen() {
  const { admission } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const phone = useBreakpoint() === 'mobile';
  const { classes: schoolClasses, label } = useSchoolClasses();
  const [notice, setNotice] = useState<PickedFile | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [step, setStep] = useState<Step>(null);
  /** The class open in the table; undefined = the first one that isn't ready. */
  const [openClass, setOpenClass] = useState<number | null | undefined>(undefined);
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'admission', 'settings'),
    queryFn: ({ signal }) => admission.settings(signal),
  });
  const { control, handleSubmit, reset, getValues, formState } = useForm<
    Values,
    unknown,
    AdmissionSettingsData
  >({
    resolver: zodResolver(admissionSettingsSchema),
    defaultValues: toForm(q.data),
    mode: 'onBlur',
  });
  useEffect(() => {
    // A live refetch must not wipe what is being typed.
    if (q.data !== undefined && !formState.isDirty) reset(toForm(q.data));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when new settings arrive
  }, [q.data, reset]);
  const classList = useWatch({ control, name: 'class_list' }) ?? '';
  const live = (useWatch({ control, name: 'class_settings' }) ?? {}) as Record<
    string,
    AdmissionClassSetting | undefined
  >;
  const accepting = isOn(useWatch({ control, name: 'admission_open' }));
  const instruction = useWatch({ control, name: 'instruction' });
  const ingikar = useWatch({ control, name: 'ingikar' });
  const picked = namedClasses(classList);
  const classes = schoolClasses.filter((c) => picked.has(c));
  const gaps = classes.map((c) => ({ name: label(c), gap: classGap(live[c]) }));
  // From the saved settings, so the row doesn't close while its missing list is being typed.
  const firstGap = classes.find((c) => classGap(q.data?.values.class_settings[c]) !== null);
  const shownClass = openClass === undefined ? (firstGap ?? null) : openClass;

  const dirty = formState.isDirty || notice !== null;
  useLeaveGuard(dirty, {
    title: 'Leave without saving?',
    message: 'Your admission settings changes have not been saved.',
  });

  const s = q.data;
  const save = useAdminMutation({
    mutationFn: (v: AdmissionSettingsData) => admission.saveSettings(v, notice),
    invalidate: [['admission', 'settings']],
    success: 'Settings saved.',
    failure: 'Couldn’t save the settings.',
    onSuccess: () => {
      reset(getValues()); // saved: no longer dirty, so the refetched settings load
      setNotice(null);
      setStep(null);
    },
  });
  const removeNotice = useAdminMutation({
    mutationFn: () => admission.removeNotice(),
    invalidate: [['admission', 'settings']],
    success: 'Notice removed.',
    failure: 'Couldn’t remove the notice.',
    onSuccess: () => setRemoveOpen(false),
  });
  const submit = () =>
    void handleSubmit(
      (v) => save.mutate(v),
      () => {
        setStep(null);
        toast.error('Check the admission year.');
      },
    )();
  const discard = () => {
    reset(toForm(q.data));
    setNotice(null);
  };

  const classFields = (c: number, gap: ClassGap) => {
    const ids = csv(live[c]?.user_id).length;
    const lists = (
      <LineField
        control={control}
        name={`class_settings.${c}.list_type`}
        label="Lists"
        expand
        placeholder="For example: Merit list, Waiting list"
        hint="Separate them with commas"
        error={
          gap === 'lists' ? `${label(c)} students can’t finish the form without a list.` : undefined
        }
        testID={`admission-lists-${c}`}
      />
    );
    const serials = (
      <LineField
        control={control}
        name={`class_settings.${c}.serial_no`}
        label="Serial numbers"
        expand
        placeholder="For example: 1-120"
        hint="A range, or numbers with commas"
        error={
          gap === 'serials'
            ? `${label(c)} students can’t finish the form without a serial number.`
            : undefined
        }
        testID={`admission-serials-${c}`}
      />
    );
    return (
      <View className="gap-4">
        <AreaField
          control={control}
          name={`class_settings.${c}.user_id`}
          label="User IDs"
          hint={
            ids
              ? `Separate them with commas. ${idsText(live[c]?.user_id)}.`
              : 'Separate them with commas. Left empty, a student can type any ID.'
          }
          rows={phone ? 4 : 2}
        />
        {phone ? (
          <>
            {lists}
            {serials}
          </>
        ) : (
          <View className="flex-row gap-4">
            <View style={{ flex: 1 }}>{lists}</View>
            <View style={{ flex: 1 }}>{serials}</View>
          </View>
        )}
        <AreaField
          control={control}
          name={`class_settings.${c}.attachment_instruction`}
          label="Papers to attach"
          hint="Printed on the form the student downloads."
          rows={2}
        />
      </View>
    );
  };

  const noticeCard = (
    <NoticeCard
      stored={s?.notice}
      picked={notice}
      onPick={setNotice}
      onRemove={() => setRemoveOpen(true)}
      testID="admission-notice"
    />
  );
  const printedFields = [
    <AreaField
      key="i"
      control={control}
      name="instruction"
      label="Instruction"
      placeholder="What to bring, where and by when"
      rows={phone ? 5 : 3}
    />,
    <AreaField
      key="p"
      control={control}
      name="ingikar"
      label="Student’s pledge (অঙ্গীকারনামা)"
      rows={phone ? 5 : 3}
    />,
  ];

  const topCard = (
    <Card flush>
      <View className="px-5 py-3.5">
        <Controller
          control={control}
          name="admission_open"
          render={({ field }) => (
            <Switch
              value={isOn(field.value)}
              onChange={field.onChange}
              label="Accept admission forms"
              description={
                accepting
                  ? s?.open
                    ? 'The form is open on the website now.'
                    : 'The form opens on the website when you save.'
                  : s?.open
                    ? 'The website shows “Closed” when you save. Results and the notice stay visible.'
                    : 'The website shows “Closed”. Results and the notice stay visible.'
              }
              testID="admission-open"
            />
          )}
        />
      </View>
      <View className="gap-5 border-t border-slate-100 p-5">
        <View className={phone ? undefined : 'w-[180px]'}>
          <LineField
            control={control}
            name="admission_year"
            label="Admission year"
            placeholder="2027"
            keyboardType="number-pad"
            testID="admission-year"
          />
        </View>
        <Controller
          control={control}
          name="class_list"
          render={({ field }) => (
            <Field label="Classes taking admission" hint="These are the classes your school has.">
              <View className="flex-row flex-wrap gap-2">
                {schoolClasses.map((c) => {
                  const on = picked.has(c);
                  return (
                    <Pressable
                      key={c}
                      testID={`admission-class-${c}`}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={label(c)}
                      onPress={() =>
                        field.onChange(toggleClassList(field.value ?? '', schoolClasses, c, !on))
                      }
                      className={cn(
                        'flex-row items-center gap-2 rounded-[10px] border px-3.5',
                        phone ? 'h-11' : 'h-10',
                        on
                          ? 'border-slate-900 bg-slate-100'
                          : 'border-slate-300 bg-white hover:bg-slate-50',
                      )}
                    >
                      <TickBox on={on} size={20} />
                      <Text weight="semibold" className="text-[14px]">
                        {label(c)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Field>
          )}
        />
      </View>
    </Card>
  );

  const none = (
    <Text className="px-5 py-5 text-[14px] leading-5 text-slate-500">
      Tick a class above first.
    </Text>
  );
  const classCard = (
    <Card
      title="What each class needs"
      sub="A student picks from these on the form"
      flush
      testID="admission-classes"
    >
      <View className="h-10 flex-row items-center gap-3 bg-slate-50 px-5">
        <Cap className="w-[110px]">Class</Cap>
        <Cap className="w-[88px]">User IDs</Cap>
        <Cap className="min-w-0 flex-1">Lists</Cap>
        <Cap className="w-[96px]">Serials</Cap>
        <Cap className="w-[172px]">Status</Cap>
      </View>
      {classes.length ? null : none}
      {classes.map((c, i) => {
        const row = live[c];
        const gap = gaps[i]!.gap;
        const on = shownClass === c;
        return (
          <View key={c} className="border-t border-slate-100">
            <Pressable
              testID={`admission-class-row-${c}`}
              accessibilityRole="button"
              accessibilityState={{ expanded: on }}
              accessibilityLabel={`${label(c)}, ${gap ? GAP_PILL[gap] : 'ready'}`}
              onPress={() => setOpenClass(on ? null : c)}
              className="min-h-14 flex-row items-center gap-3 px-5 py-2 hover:bg-slate-50 active:bg-slate-50"
            >
              <Text weight="semibold" className="w-[110px] text-[15px] leading-[22px]">
                {label(c)}
              </Text>
              <Text className="w-[88px] text-[14px] leading-5 text-slate-700">
                {idsText(row?.user_id)}
              </Text>
              <Text
                numberOfLines={1}
                weight={gap === 'lists' ? 'semibold' : 'regular'}
                className={cn(
                  'min-w-0 flex-1 text-[14px] leading-5',
                  gap === 'lists' ? 'text-amber-800' : 'text-slate-700',
                )}
              >
                {csv(row?.list_type).join(', ') || 'Not set'}
              </Text>
              <Text
                numberOfLines={1}
                className={cn(
                  'w-[96px] text-[14px] leading-5',
                  serialText(row?.serial_no) ? 'text-slate-700' : 'text-amber-800',
                )}
              >
                {serialText(row?.serial_no) || 'Not set'}
              </Text>
              <View className="w-[142px]">
                <GapPill text={gap ? GAP_PILL[gap] : null} />
              </View>
              <Icon icon={on ? ChevronDown : ChevronRight} size={18} rawColor="#94a3b8" />
            </Pressable>
            {on ? (
              <View className="border-t border-slate-100 bg-slate-50 px-5 pb-5 pt-4">
                {classFields(c, gap)}
              </View>
            ) : null}
          </View>
        );
      })}
    </Card>
  );

  const warning = classes.length
    ? admissionWarning(gaps, accepting)
    : q.data
      ? 'No class takes admission yet, so nobody can fill the form. Tick at least one.'
      : null;
  const saveLabel = s ? 'Save settings' : 'Create settings';
  const onStep = phone && step !== null;
  const footer = onStep ? (
    <SaveBar
      single
      text=""
      label={saveLabel}
      busy={save.isPending}
      disabled={!dirty}
      onSave={submit}
      testID="admission"
    />
  ) : dirty ? (
    <SaveBar
      text="You have changes that aren’t saved"
      label={saveLabel}
      busy={save.isPending}
      onSave={submit}
      onDiscard={discard}
      testID="admission"
    />
  ) : null;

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
        <Skeleton height={44} width={180} />
        <Skeleton height={40} width="70%" />
      </View>
    </Card>
  ) : onStep ? (
    <>
      <StepHead
        title={
          typeof step === 'number'
            ? label(step)
            : step === 'notice'
              ? 'Notice'
              : 'Printed on every form'
        }
        sub="Admission settings"
        onBack={() => setStep(null)}
      />
      {step === 'notice' ? (
        noticeCard
      ) : (
        <Card flush>
          <View className="gap-4 p-4">
            {typeof step === 'number' ? classFields(step, classGap(live[step])) : printedFields}
          </View>
        </Card>
      )}
    </>
  ) : phone ? (
    <>
      {dirty ? <NavbarSlot hideTabs /> : null}
      {warning ? <Note tone="warn" text={warning} testID="admission-warning" /> : null}
      {topCard}
      <View className="gap-2">
        <Text weight="bold" accessibilityRole="header" className="text-[16px] leading-6">
          What each class needs
        </Text>
        <Card flush>
          {classes.length ? null : none}
          {classes.map((c, i) => {
            const gap = gaps[i]!.gap;
            return (
              <StepRow
                key={c}
                first={i === 0}
                title={label(c)}
                sub={`${idsText(live[c]?.user_id)}, ${csv(live[c]?.list_type).join(', ') || 'no list yet'}`}
                right={
                  gap ? (
                    <View className="h-6 justify-center rounded-full bg-amber-50 px-2.5">
                      <Text weight="semibold" className="text-[12px] leading-4 text-amber-800">
                        {GAP_PILL[gap]}
                      </Text>
                    </View>
                  ) : (
                    <Icon icon={Check} size={18} rawColor="#166534" />
                  )
                }
                onPress={() => setStep(c)}
                testID={`admission-class-row-${c}`}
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
          testID="admission-step-notice"
        />
        <StepRow
          title="Printed on every form"
          sub={
            instruction && ingikar
              ? 'Instruction and pledge'
              : instruction
                ? 'Instruction, no pledge yet'
                : ingikar
                  ? 'Pledge, no instruction yet'
                  : 'Nothing yet'
          }
          onPress={() => setStep('printed')}
          testID="admission-step-printed"
        />
      </Card>
    </>
  ) : (
    <>
      {warning ? <Note tone="warn" text={warning} testID="admission-warning" /> : null}
      {topCard}
      {classCard}
      {noticeCard}
      <Card title="Printed on every form">
        <View className="flex-row gap-4">
          {printedFields.map((f, i) => (
            <View key={i} style={{ flex: 1 }}>
              {f}
            </View>
          ))}
        </View>
      </Card>
    </>
  );

  return (
    <PageLayout
      title="Admission settings"
      description="What the website form asks for and prints."
      hideHeader={phone}
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
      footer={footer}
      dockFooter
    >
      <View className={phone ? 'gap-4' : 'gap-6'}>{body}</View>
      <RemoveNoticeDialog
        open={removeOpen}
        what="admission notice"
        busy={removeNotice.isPending}
        onClose={() => setRemoveOpen(false)}
        onConfirm={() => removeNotice.mutate(undefined)}
      />
    </PageLayout>
  );
}
