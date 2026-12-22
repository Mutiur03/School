/**
 * Settings tab of a registration page: per-year settings (open switch, section roll ranges, notice
 * PDF, instructions, classmates list).
 * Live data: /api/registration-settings/<variant> (src/lib/api/registration.ts).
 */
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch, type Control, type FieldPath } from 'react-hook-form';
import { View } from 'react-native';
import { ActionBar } from '@/components/ui/ActionBar';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Field, FieldRow, FormSection } from '@/components/ui/Field';
import { FilePicker } from '@/components/ui/FilePicker';
import { Trash2 } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { SectionCard } from '@/components/ui/SectionCard';
import { Select } from '@/components/ui/Select';
import { ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { openStoredFile } from '@/features/admin/open-file';
import { TextField } from '@/features/admin/TextField';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { isPdf, type PickedFile, type RegConfig, type RegSettingsInput } from '@/lib/api';
import { useLeaveGuard } from '@/navigation/LeaveGuard';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { fileNameOf, regYearOptions } from './model';
import { regFormValues, regSettingsFormSchema } from './registration-model';

function Area({
  control,
  name,
  label,
  hint,
  placeholder,
}: {
  control: Control<RegSettingsInput>;
  name: FieldPath<RegSettingsInput>;
  label: string;
  hint?: string;
  placeholder?: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} hint={hint} error={fieldState.error?.message}>
          <Input
            value={String(field.value ?? '')}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            accessibilityLabel={label}
            placeholder={placeholder}
            multiline
            numberOfLines={4}
            rows={4}
          />
        </Field>
      )}
    />
  );
}

export function RegistrationSettingsCard({
  cfg,
  year,
  baseYear,
  onYear,
  onUseLatest,
  onBar,
}: {
  cfg: RegConfig;
  year: string;
  baseYear: number;
  onYear: (y: string) => void;
  onUseLatest: () => void;
  onBar: (bar: ReactNode) => void;
}) {
  const { registration } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const [notice, setNotice] = useState<PickedFile | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'registration', cfg.variant, 'settings', year),
    queryFn: ({ signal }) => registration.settings(cfg, year, signal),
  });
  const { realSections, label: classText } = useSchoolClasses();
  const classSections = realSections(cfg.programClass);
  const { control, handleSubmit, reset, formState } = useForm<RegSettingsInput>({
    resolver: zodResolver(regSettingsFormSchema),
    defaultValues: regFormValues(q.data, year, classSections),
    mode: 'onBlur',
  });
  const rows = useWatch({ control, name: 'sections' });
  useEffect(() => {
    if (q.data) reset(regFormValues(q.data, year, classSections));
    setNotice(null);
  }, [q.data, year, classSections, reset]);
  const sectionName = (s: string) => (s ? `Section ${s}` : 'No section');
  const source = useWatch({ control, name: 'classmates_source' });
  const dirty = formState.isDirty || notice !== null;
  useLeaveGuard(dirty, {
    title: 'Leave without saving?',
    message: 'Your registration settings changes have not been saved.',
  });
  const exists = !!q.data?.exists;

  const save = useAdminMutation({
    mutationFn: (v: RegSettingsInput) =>
      // Save under the year being edited (the year field is the header picker).
      registration.saveSettings(cfg, { ...v, year }, notice, q.data?.notice ?? null),
    invalidate: [['registration', cfg.variant, 'settings']],
    success: () => (exists ? 'Settings saved' : 'Settings created'),
    failure: 'Failed to save settings',
    onSuccess: () => setNotice(null),
  });
  const removeNotice = useAdminMutation({
    mutationFn: () => registration.removeNotice(cfg, year),
    invalidate: [['registration', cfg.variant, 'settings']],
    success: 'Notice deleted successfully',
    failure: 'Failed to delete notice',
    onSuccess: () => setRemoveOpen(false),
  });
  const pick = (f: PickedFile | null) => {
    if (f && !isPdf(f)) {
      toast.error('Notice must be a PDF');
      return;
    }
    setNotice(f);
  };
  const submit = () =>
    void handleSubmit(
      (v) => save.mutate(v),
      () => toast.error('Fix the highlighted fields'),
    )();
  const discard = () => {
    reset(regFormValues(q.data, year, classSections));
    setNotice(null);
  };

  // The bar lives in the page footer; the ref keeps its buttons on the latest handlers.
  const actions = useRef({ submit, discard });
  actions.current = { submit, discard };
  const pending = save.isPending;
  useEffect(() => {
    onBar(
      dirty || !exists ? (
        <ActionBar label={dirty ? 'Unsaved settings' : 'Not created yet'} testID="reg-unsaved">
          {dirty ? (
            <Button
              variant="ghost"
              size="sm"
              label="Discard"
              onPress={() => actions.current.discard()}
              disabled={pending}
            />
          ) : null}
          <Button
            size="sm"
            label={pending ? 'Saving…' : exists ? 'Save settings' : 'Create settings'}
            onPress={() => actions.current.submit()}
            disabled={pending}
            testID="reg-save"
          />
        </ActionBar>
      ) : null,
    );
  }, [dirty, exists, pending, onBar]);
  useEffect(() => () => onBar(null), [onBar]);

  return (
    <SectionCard
      title="Registration settings"
      description={cfg.settingsDesc}
      headerAction={
        <View className="flex-row items-center gap-2">
          <Select
            label={cfg.yearLabel}
            value={year}
            options={regYearOptions(baseYear, [year], true).map((y) => ({
              value: String(y),
              label: cfg.yearText(y),
            }))}
            onChange={onYear}
            testID="reg-settings-year"
          />
          {year !== String(baseYear) ? (
            <Button variant="ghost" size="sm" label="Use latest" onPress={onUseLatest} />
          ) : null}
        </View>
      }
    >
      {q.isError ? (
        <ErrorState
          title="Couldn't load settings"
          message={q.error.message}
          onRetry={() => void q.refetch()}
        />
      ) : q.isPending ? (
        <Skeleton height={240} />
      ) : (
        <View className="gap-6">
          {!exists ? (
            <Text size="sm" color="mutedForeground">
              {`No settings for ${cfg.yearText(year)} yet. Fill in the fields and create them.`}
            </Text>
          ) : null}
          <Controller
            control={control}
            name="reg_open"
            render={({ field }) => (
              <Checkbox
                boxed
                checked={field.value}
                onChange={field.onChange}
                label="Accept registrations"
                description="Students can submit the form while this is on."
                testID="reg-open"
              />
            )}
          />
          <FormSection title={`${classText(cfg.programClass)} sections`}>
            {rows.map((r, i) => (
              <FieldRow key={r.section}>
                <TextField
                  control={control}
                  name={`sections.${i}.rolls`}
                  label={`${sectionName(r.section)} roll range`}
                  placeholder="01-50"
                />
                <Area
                  control={control}
                  name={`sections.${i}.instruction`}
                  label={`${sectionName(r.section)} instruction`}
                />
              </FieldRow>
            ))}
          </FormSection>
          <FormSection title="Notice">
            {q.data?.notice ? (
              <View className="flex-row flex-wrap items-center gap-2">
                <Text size="sm" className="min-w-0 flex-1" numberOfLines={1}>
                  {fileNameOf(q.data.notice)}
                </Text>
                <Button
                  variant="outline"
                  size="sm"
                  icon={Trash2}
                  label="Remove"
                  onPress={() => setRemoveOpen(true)}
                />
              </View>
            ) : null}
            <FilePicker
              label="Notice PDF"
              accept="application/pdf,.pdf"
              value={notice}
              onChange={pick}
              currentLabel={q.data?.notice ? 'Current notice' : undefined}
              onOpenCurrent={q.data?.notice ? () => void openStoredFile(q.data!.notice) : undefined}
            />
          </FormSection>
          <FormSection title="Instructions">
            <Area control={control} name="attachment_instruction" label="Attachments" />
          </FormSection>
          <FormSection title="Classmates list">
            <Controller
              control={control}
              name="classmates_source"
              render={({ field }) => (
                <Field
                  label="Source"
                  hint={field.value === 'default' ? cfg.enrollmentHint : 'Type the names yourself.'}
                >
                  <Select
                    label="Source"
                    value={field.value}
                    options={[
                      { value: 'default', label: 'Enrollment list' },
                      { value: 'custom', label: 'Custom list' },
                    ]}
                    onChange={field.onChange}
                  />
                </Field>
              )}
            />
            {source === 'custom' ? (
              <Area
                control={control}
                name="classmates"
                label="Names"
                hint="Separate names with commas."
                placeholder="আব্দুল করিম, রহিম উদ্দিন, সালমা খাতুন"
              />
            ) : null}
          </FormSection>
        </View>
      )}
      <ConfirmDialog
        open={removeOpen}
        title="Remove notice?"
        message={`Delete the ${cfg.yearText(year)} notice PDF? It disappears from the registration page.`}
        confirmLabel="Remove notice"
        busy={removeNotice.isPending}
        onClose={() => setRemoveOpen(false)}
        onConfirm={() => removeNotice.mutate(undefined)}
      />
    </SectionCard>
  );
}
