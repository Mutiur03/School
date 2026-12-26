/**
 * Add / edit student (mockup "Student form and pop-ups", boards Add, Add with errors, Edit).
 * One column on phones, two on wider screens with the name across both. Groups: Student (name,
 * date of birth, religion chips), Class (class, section chips, roll with the next free roll,
 * group chips for 9–12), Parents, Address, and the stipend switch. A photo row sits on top: on
 * add the photo is saved right after the student; on edit it saves at once.
 * Errors show after the first press of the main button, in plain words, with a red banner that
 * counts them. On add, a roll already used in that class and section is caught before sending.
 * Edit keeps "Save changes" off until something changes.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import {
  RELIGION,
  VALID_GROUPS,
  classLabel,
  sentenceCaseAddressInput,
  studentFormSchema,
} from '@school/shared-schemas';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch, type FieldErrors } from 'react-hook-form';
import { ActivityIndicator, Image, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { useControlTouch } from '@/components/ui/control';
import { DateInput } from '@/components/ui/DateInput';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Camera } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { usePreview } from '@/components/ui/PhotoField';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { fileUrl } from '@/features/student/components';
import { needsGroup, studentDefaults, type StudentFormValues } from '@/features/students/form';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { classSectionLabel } from '@/features/school-classes/model';
import { useDebounced } from '@/hooks/useDebounced';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { PickedFile, StudentRow } from '@/lib/api';
import { pickFile } from '@/lib/files/pick-file';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { fixBanner, friendlyError, nextFreeRoll, rollHint, rollTaken } from './model';
import { Cell, ChoiceChips, ErrorBanner, Grid, Group, Labeled } from './parts';

type Name = keyof StudentFormValues;

function PhotoRow({
  url,
  picked,
  initial,
  busy,
  adding,
  onPick,
  onRemove,
}: {
  url: string | null;
  picked: PickedFile | null;
  initial: string;
  busy: boolean;
  adding: boolean;
  onPick: (f: PickedFile) => void;
  onRemove: () => void;
}) {
  const preview = usePreview(picked);
  const shown = preview ?? url;
  const [opening, setOpening] = useState(false);
  const choose = async () => {
    if (busy || opening) return;
    setOpening(true);
    try {
      const f = await pickFile('image/*');
      if (f) onPick(f);
    } finally {
      setOpening(false);
    }
  };
  return (
    <View className="flex-row items-center gap-3.5">
      <View className="h-[76px] w-16 items-center justify-center overflow-hidden rounded-[14px] bg-slate-100">
        {busy ? (
          <ActivityIndicator />
        ) : shown ? (
          <Image
            source={{ uri: shown }}
            resizeMode="cover"
            accessibilityLabel="Student photo"
            className="h-full w-full"
          />
        ) : adding ? (
          <Icon icon={Camera} size={26} rawColor="#64748b" />
        ) : (
          <Text weight="semibold" className="text-[26px] leading-8 text-slate-600">
            {initial}
          </Text>
        )}
      </View>
      <View className="min-w-0 flex-1 gap-2">
        <View className="flex-row flex-wrap gap-2">
          <Button
            variant="outline"
            label={shown ? 'Change photo' : 'Add photo'}
            onPress={() => void choose()}
            disabled={busy || opening}
            testID="student-form-photo-pick"
          />
          {shown ? (
            <Button
              variant="ghost"
              label="Remove"
              onPress={onRemove}
              disabled={busy}
              className="px-2.5"
              testID="student-form-photo-remove"
            />
          ) : null}
        </View>
        <Text className="text-[13px] leading-[18px] text-slate-500">
          {adding
            ? 'Optional. A clear face photo, like a passport photo.'
            : 'Photo changes save right away.'}
        </Text>
      </View>
    </View>
  );
}

export function StudentFormDialog({
  open,
  editing,
  defaultClass,
  defaultSection,
  year,
  busy,
  onClose,
  onSubmit,
  onPhoto,
  photoBusy,
  newPhoto,
  onNewPhoto,
}: {
  open: boolean;
  editing: StudentRow | null;
  /** Add: the class and section the list shows. */
  defaultClass: number | null;
  defaultSection: string | null;
  /** The session new students join. */
  year: number;
  busy: boolean;
  onClose: () => void;
  onSubmit: (values: StudentFormValues) => void;
  onPhoto: (file: PickedFile | null) => void;
  photoBusy: boolean;
  newPhoto: PickedFile | null;
  onNewPhoto: (file: PickedFile | null) => void;
}) {
  const adding = !editing;
  const { students } = useApi();
  const { resolution } = useTenant();
  const { classOptions, realSections } = useSchoolClasses();
  const touch = useControlTouch();
  const phone = useBreakpoint() === 'mobile';
  const size = touch ? 'md' : 'lg';

  const defaults = useMemo(() => {
    const d = studentDefaults(editing, editing ? undefined : (defaultClass ?? undefined));
    if (!editing && defaultClass !== null) {
      const secs = realSections(defaultClass);
      d.section =
        defaultSection && secs.includes(defaultSection)
          ? defaultSection
          : secs.length === 1
            ? (secs[0] ?? '')
            : '';
    }
    return d;
  }, [editing, defaultClass, defaultSection, realSections]);

  const { control, handleSubmit, reset, setValue, getValues, setError, formState } =
    useForm<StudentFormValues>({
      resolver: zodResolver(studentFormSchema),
      defaultValues: defaults,
      mode: 'onSubmit',
      reValidateMode: 'onChange',
    });
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (open) {
      reset(defaults);
      setTried(false);
    }
    // Not on `defaults`: a live change to the class list must not wipe the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when opened, or for another student or class
  }, [open, editing, defaultClass, defaultSection, reset]);

  const cls = useWatch({ control, name: 'class' });
  const section = useWatch({ control, name: 'section' });
  const roll = useWatch({ control, name: 'roll' });
  const clsNum = cls === '' ? null : Number(cls);
  const sections = clsNum === null ? [] : realSections(clsNum);
  useEffect(() => {
    if (!needsGroup(cls)) setValue('group', '');
  }, [cls, setValue]);

  // Add only: the highest roll in the picked class and section, and who has the typed roll.
  const placeReady = adding && clsNum !== null && (sections.length === 0 || !!section);
  const place = clsNum !== null ? classSectionLabel(clsNum, sections.length ? section : null) : '';
  const placeParams = {
    year,
    levels: clsNum !== null ? [clsNum] : [],
    sections: sections.length && section ? [section] : undefined,
  };
  const topQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'students', 'top-roll', placeParams),
    queryFn: ({ signal }) =>
      students.list({ ...placeParams, sort: 'roll', order: 'desc', limit: 1 }, signal),
    enabled: open && placeReady,
    staleTime: 15_000,
  });
  const next = topQ.data ? nextFreeRoll(topQ.data.rows[0]?.roll ?? null) : null;
  const typedRoll = useDebounced(/^\d+$/.test(roll.trim()) ? Number(roll.trim()) : null, 300);
  const holderQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'students', 'roll-holder', {
      ...placeParams,
      typedRoll,
    }),
    queryFn: ({ signal }) =>
      students.list({ ...placeParams, roll: typedRoll ?? undefined, limit: 1 }, signal),
    enabled: open && placeReady && typedRoll !== null,
    staleTime: 15_000,
  });
  const holder = typedRoll !== null ? (holderQ.data?.rows[0] ?? null) : null;
  const takenText =
    holder && typedRoll !== null
      ? rollTaken(typedRoll, place, holder.name, next ?? typedRoll + 1)
      : null;

  const errors = formState.errors;
  const err = (name: Name) => {
    const m = errors[name]?.message;
    return tried && m ? friendlyError(name, String(m)) : null;
  };
  // zod runs its class / religion checks only once the rest passes; check them here too, so
  // every missing field is marked on the first press.
  const extraChecks = () => {
    const v = getValues();
    let n = 0;
    if (!v.religion) {
      setError('religion', { type: 'manual', message: 'Religion is required' });
      n++;
    }
    if (needsGroup(v.class) && !v.group) {
      setError('group', { type: 'manual', message: 'Group is required' });
      n++;
    }
    if (adding && takenText) {
      setError('roll', { type: 'manual', message: takenText });
      n++;
    }
    return n;
  };
  const submit = () => {
    setTried(true);
    void handleSubmit(
      (values) => {
        if (extraChecks() === 0) onSubmit(values);
      },
      (_e: FieldErrors<StudentFormValues>) => {
        extraChecks();
      },
    )();
  };
  const nErr = tried ? Object.keys(errors).length : 0;
  const banner = fixBanner(nErr, adding);
  const rollErr = (() => {
    const m = errors.roll?.message;
    if (!tried || !m) return null;
    return m === takenText ? m : friendlyError('roll', String(m));
  })();

  const text = (
    name: Name,
    label: string,
    o: {
      optional?: boolean;
      hint?: string;
      placeholder?: string;
      phone?: boolean;
      address?: boolean;
      words?: boolean;
    } = {},
  ) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Labeled label={label} optional={o.optional} hint={o.hint} error={err(name)}>
          <Input
            size={size}
            accessibilityLabel={label}
            value={field.value == null ? '' : String(field.value)}
            onChangeText={(t) => field.onChange(o.address ? sentenceCaseAddressInput(t, false) : t)}
            onBlur={field.onBlur}
            ref={field.ref}
            invalid={!!err(name)}
            placeholder={o.placeholder}
            keyboardType={o.phone ? 'phone-pad' : 'default'}
            maxLength={o.phone ? 11 : undefined}
            autoCapitalize={o.words ? 'words' : undefined}
            testID={`student-form-${name}`}
          />
        </Labeled>
      )}
    />
  );

  const title = editing ? `Edit ${editing.name}` : 'Add student';
  const sub = editing
    ? `${classSectionLabel(editing.class, editing.section)} · Roll ${editing.roll}`
    : clsNum !== null
      ? `${place || classLabel(clsNum)} · Session ${year}`
      : `Session ${year}`;

  return (
    <Dialog
      open={open}
      onClose={() => (busy ? undefined : onClose())}
      title={title}
      description={sub}
      size="xl"
      footerLayout="row"
      testID="student-form"
      footer={
        <>
          <Button
            variant="outline"
            size="lg"
            label="Cancel"
            onPress={onClose}
            disabled={busy}
            className={phone ? 'flex-1' : undefined}
          />
          <Button
            size="lg"
            label={busy ? 'Saving…' : editing ? 'Save changes' : 'Add student'}
            onPress={submit}
            disabled={busy || (!!editing && !formState.isDirty)}
            className={phone ? 'flex-1' : undefined}
            testID="student-submit"
          />
        </>
      }
    >
      <View className="gap-6">
        {banner ? <ErrorBanner text={banner} /> : null}
        <PhotoRow
          adding={adding}
          url={editing ? fileUrl(editing.image) : null}
          picked={adding ? newPhoto : null}
          initial={(editing?.name ?? '').trim().charAt(0).toUpperCase()}
          busy={adding ? busy : photoBusy}
          onPick={(f) => (adding ? onNewPhoto(f) : onPhoto(f))}
          onRemove={() => (adding ? onNewPhoto(null) : onPhoto(null))}
        />

        <Group title="Student">
          <Grid>
            <Cell full>
              {text('name', 'Full name', {
                placeholder: 'As on the birth certificate',
                words: true,
              })}
            </Cell>
            <Cell>
              <Controller
                control={control}
                name="dob"
                render={({ field }) => (
                  <Labeled label="Date of birth" error={err('dob')}>
                    <DateInput
                      label="Date of birth"
                      value={field.value}
                      onChange={field.onChange}
                      invalid={!!err('dob')}
                      testID="student-form-dob"
                    />
                  </Labeled>
                )}
              />
            </Cell>
            <Cell>
              <Controller
                control={control}
                name="religion"
                render={({ field }) => (
                  <Labeled label="Religion" error={err('religion')}>
                    <ChoiceChips
                      label="Religion"
                      options={RELIGION.map((r) => ({ value: r, label: r }))}
                      value={field.value || null}
                      onChange={field.onChange}
                      invalid={!!err('religion')}
                      testID="student-form-religion"
                    />
                  </Labeled>
                )}
              />
            </Cell>
          </Grid>
        </Group>

        <Group title="Class">
          <Grid>
            <Cell>
              <Controller
                control={control}
                name="class"
                render={({ field }) => (
                  <Labeled label="Class" error={err('class')}>
                    <Select
                      label="Class"
                      placeholder="Pick the class"
                      value={field.value === '' ? null : field.value}
                      invalid={!!err('class')}
                      onChange={(v) => {
                        field.onChange(v);
                        // Keep the section only if the new class has it.
                        const nextSecs = realSections(Number(v));
                        if (!nextSecs.includes(getValues('section')))
                          setValue('section', nextSecs.length === 1 ? (nextSecs[0] ?? '') : '', {
                            shouldDirty: true,
                          });
                      }}
                      options={classOptions.map((c) => ({
                        value: String(c.value),
                        label: c.label,
                      }))}
                      testID="student-form-class"
                    />
                  </Labeled>
                )}
              />
            </Cell>
            {sections.length ? (
              <Cell>
                <Controller
                  control={control}
                  name="section"
                  render={({ field }) => (
                    <Labeled label="Section" error={err('section')}>
                      <ChoiceChips
                        label="Section"
                        options={sections.map((x) => ({ value: x, label: x }))}
                        value={field.value || null}
                        onChange={field.onChange}
                        invalid={!!err('section')}
                        testID="student-form-section"
                      />
                    </Labeled>
                  )}
                />
              </Cell>
            ) : null}
            <Cell>
              <Controller
                control={control}
                name="roll"
                render={({ field }) => (
                  <Labeled
                    label="Roll"
                    error={rollErr}
                    hint={adding && placeReady && next !== null ? rollHint(place, next) : null}
                  >
                    <Input
                      size={size}
                      accessibilityLabel="Roll"
                      value={field.value}
                      onChangeText={field.onChange}
                      onBlur={field.onBlur}
                      ref={field.ref}
                      invalid={!!rollErr}
                      placeholder={next !== null ? `e.g. ${next}` : undefined}
                      keyboardType="number-pad"
                      maxLength={6}
                      testID="student-form-roll"
                    />
                  </Labeled>
                )}
              />
            </Cell>
            {needsGroup(cls) ? (
              <Cell>
                <Controller
                  control={control}
                  name="group"
                  render={({ field }) => (
                    <Labeled label="Group" error={err('group')}>
                      <ChoiceChips
                        label="Group"
                        options={VALID_GROUPS.map((g) => ({ value: g, label: g }))}
                        value={field.value || null}
                        onChange={field.onChange}
                        invalid={!!err('group')}
                        testID="student-form-group"
                      />
                    </Labeled>
                  )}
                />
              </Cell>
            ) : null}
          </Grid>
        </Group>

        <Group title="Parents">
          <Grid>
            <Cell>{text('father_name', 'Father’s name', { words: true })}</Cell>
            <Cell>
              {text('father_phone', 'Father’s phone', {
                phone: true,
                placeholder: '01XXXXXXXXX',
                hint: 'Used for calls and SMS',
              })}
            </Cell>
            <Cell>{text('mother_name', 'Mother’s name', { words: true })}</Cell>
            <Cell>
              {text('mother_phone', 'Mother’s phone', {
                phone: true,
                placeholder: '01XXXXXXXXX',
                optional: true,
              })}
            </Cell>
          </Grid>
        </Group>

        <Group title="Address">
          <Grid>
            <Cell>{text('village', 'Village', { address: true, optional: true })}</Cell>
            <Cell>{text('post_office', 'Post office', { address: true, optional: true })}</Cell>
            <Cell>{text('upazila', 'Upazila', { address: true, optional: true })}</Cell>
            <Cell>{text('district', 'District', { address: true, optional: true })}</Cell>
          </Grid>
        </Group>

        <Group title="Stipend">
          <Controller
            control={control}
            name="has_stipend"
            render={({ field }) => (
              <View className="min-h-12 justify-center rounded-[12px] border border-slate-200 px-3.5 py-2">
                <Switch
                  value={field.value}
                  onChange={field.onChange}
                  label="Gets a government stipend"
                  testID="student-form-stipend"
                />
              </View>
            )}
          />
        </Group>
      </View>
    </Dialog>
  );
}
