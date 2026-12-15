/**
 * Add / edit teacher (mockup "Teacher form and pop-ups", boards Add, Add with errors, Edit).
 * One column on phones, two on wider screens. A photo row on top, then Teacher (full name,
 * designation chips with "Other…"), Contact and sign-in (phone, email, address) and Signature.
 * The photo and the signature are kept here and saved with the teacher, so Cancel changes
 * nothing. Errors show after the first press of the main button, in plain words, with a red
 * banner that counts them; an email another teacher signs in with is caught before saving.
 * Edit keeps "Save changes" off until something changes and warns when the email changes.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { teacherFormSchema } from '@school/shared-schemas';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Image, Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { useControlTouch } from '@/components/ui/control';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Camera, Signature } from '@/components/ui/icons';
import { Input, Textarea } from '@/components/ui/Input';
import { usePreview } from '@/components/ui/PhotoField';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { fileUrl } from '@/features/student/components';
import {
  Cell,
  ChoiceChips,
  ErrorBanner,
  Grid,
  Group,
  Labeled,
} from '@/features/students/popups/parts';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { checkTeacherFile, type PickedFile, type TeacherRow } from '@/lib/api';
import { pickFile } from '@/lib/files/pick-file';
import { useApi } from '@/session/ApiProvider';
import { TEACHER_DESIGNATIONS, teacherDefaults, type TeacherFormValues } from '../form';
import { designationLabel } from '../model';
import { fieldError, formBanner, takenEmailText } from './text';

/** keep = leave as saved; a file = the new one; null = remove. */
export type FileChange = 'keep' | PickedFile | null;

export interface TeacherFormResult {
  values: TeacherFormValues;
  photo: FileChange;
  signature: FileChange;
}

const OTHER = '__other__';
type Name = keyof TeacherFormValues;

function usePicked(change: FileChange) {
  return usePreview(change !== 'keep' && change !== null ? change : null);
}

function PhotoRow({
  saved,
  change,
  disabled,
  onChange,
}: {
  saved: string | null;
  change: FileChange;
  disabled: boolean;
  onChange: (c: FileChange) => void;
}) {
  const preview = usePicked(change);
  const shown = change === 'keep' ? saved : change === null ? null : preview;
  const toast = useToast();
  const choose = async () => {
    const f = await pickFile('image/*');
    if (!f) return;
    const bad = checkTeacherFile('image', f);
    if (bad) toast.error(bad);
    else onChange(f);
  };
  return (
    <View className="flex-row items-center gap-3.5">
      <View className="h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-full bg-slate-100">
        {shown ? (
          <Image
            source={{ uri: shown }}
            resizeMode="cover"
            accessibilityLabel="Teacher photo"
            className="h-full w-full"
          />
        ) : (
          <Icon icon={Camera} size={26} rawColor="#64748b" />
        )}
      </View>
      <View className="min-w-0 flex-1 gap-2">
        <View className="flex-row flex-wrap items-center gap-2">
          <Button
            variant="outline"
            label={shown ? 'Change photo' : 'Add photo'}
            onPress={() => void choose()}
            disabled={disabled}
            testID="teacher-form-photo-pick"
          />
          {shown ? (
            <Pressable
              testID="teacher-form-photo-remove"
              accessibilityRole="button"
              disabled={disabled}
              onPress={() => onChange(null)}
              className="min-h-10 justify-center px-2.5"
            >
              <Text weight="semibold" className="text-sm text-[#c10007]">
                Remove
              </Text>
            </Pressable>
          ) : null}
        </View>
        <Text className="text-[13px] leading-[18px] text-slate-500">
          Optional. JPG or PNG, up to 2 MB.
        </Text>
      </View>
    </View>
  );
}

function SignatureField({
  saved,
  change,
  disabled,
  onChange,
}: {
  saved: string | null;
  change: FileChange;
  disabled: boolean;
  onChange: (c: FileChange) => void;
}) {
  const preview = usePicked(change);
  const shown = change === 'keep' ? saved : change === null ? null : preview;
  const toast = useToast();
  const choose = async () => {
    const f = await pickFile('image/*');
    if (!f) return;
    const bad = checkTeacherFile('signature', f);
    if (bad) toast.error(bad);
    else onChange(f);
  };
  return (
    <Labeled
      label="Signature"
      optional
      hint="Prints on marksheets. A photo of the signature on white paper works. Up to 1 MB."
    >
      {shown ? (
        <View className="flex-row items-center gap-3">
          <View className="h-[72px] flex-1 items-center justify-center rounded-[12px] border border-slate-200 p-1.5">
            <Image
              source={{ uri: shown }}
              resizeMode="contain"
              accessibilityLabel="Saved signature"
              className="h-full w-full"
            />
          </View>
          <View className="gap-1">
            <Button
              variant="outline"
              label="Change"
              onPress={() => void choose()}
              disabled={disabled}
              testID="teacher-form-signature-pick"
            />
            <Pressable
              testID="teacher-form-signature-remove"
              accessibilityRole="button"
              disabled={disabled}
              onPress={() => onChange(null)}
              className="min-h-9 items-center justify-center px-2.5"
            >
              <Text weight="semibold" className="text-sm text-[#c10007]">
                Remove
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable
          testID="teacher-form-signature-pick"
          accessibilityRole="button"
          disabled={disabled}
          onPress={() => void choose()}
          className="min-h-[72px] flex-row items-center justify-center gap-2.5 rounded-[12px] border-2 border-dashed border-slate-300 bg-slate-50 active:opacity-80"
        >
          <Icon icon={Signature} size={20} rawColor="#475569" />
          <Text weight="semibold" className="text-[15px]">
            Add a photo of the signature
          </Text>
        </Pressable>
      )}
    </Labeled>
  );
}

export function TeacherFormDialog({
  open,
  editing,
  place,
  busy,
  onClose,
  onDirtyClose,
  onSubmit,
  emailError,
}: {
  open: boolean;
  editing: TeacherRow | null;
  /** "Ten A" when the teacher being edited is a class teacher this year. */
  place: string | null;
  busy: boolean;
  /** Closes with nothing changed. */
  onClose: () => void;
  /** Close asked for with unsaved changes (shows Leave without saving). */
  onDirtyClose: () => void;
  onSubmit: (r: TeacherFormResult) => void;
  /** The server turned the email down (another account has it). */
  emailError?: string | null;
}) {
  const adding = !editing;
  const { teachers } = useApi();
  const touch = useControlTouch();
  const phone = useBreakpoint() === 'mobile';
  const size = touch ? 'md' : 'lg';
  const defaults = useMemo(() => teacherDefaults(editing), [editing]);
  const fixed = (TEACHER_DESIGNATIONS as readonly string[]).includes(defaults.designation);

  const { control, handleSubmit, reset, setError, clearErrors, formState, setValue } =
    useForm<TeacherFormValues>({
      resolver: zodResolver(teacherFormSchema),
      defaultValues: defaults,
      mode: 'onSubmit',
      reValidateMode: 'onChange',
    });
  const [tried, setTried] = useState(false);
  const [checking, setChecking] = useState(false);
  const [desPick, setDesPick] = useState<string | null>(null);
  const [photo, setPhoto] = useState<FileChange>('keep');
  const [signature, setSignature] = useState<FileChange>('keep');
  useEffect(() => {
    if (!open) return;
    reset(defaults);
    setTried(false);
    setPhoto('keep');
    setSignature('keep');
    setDesPick(defaults.designation ? (fixed ? defaults.designation : OTHER) : null);
  }, [open, defaults, fixed, reset]);

  useEffect(() => {
    if (open && emailError) {
      setTried(true);
      setError('email', { type: 'manual', message: emailError });
    }
  }, [open, emailError, setError]);

  const email = useWatch({ control, name: 'email' });
  const emailChanged =
    !!editing && email.trim().toLowerCase() !== editing.email.trim().toLowerCase();
  const filesChanged = photo !== 'keep' || signature !== 'keep';
  const dirty = formState.isDirty || filesChanged;
  const working = busy || checking;

  const errors = formState.errors;
  const err = (n: Name) => {
    const m = errors[n]?.message;
    return tried && m ? fieldError(n, String(m)) : null;
  };
  const nErr = tried ? Object.keys(errors).length : 0;
  const banner = formBanner(nErr, adding);

  const submit = () => {
    setTried(true);
    void handleSubmit(async (values) => {
      if (adding || emailChanged) {
        setChecking(true);
        try {
          const [t] = await teachers.checkEmails([values.email.trim().toLowerCase()]);
          if (t) {
            setError('email', { type: 'manual', message: takenEmailText(t) });
            return;
          }
        } catch {
          // The server checks again when saving; go on.
        } finally {
          setChecking(false);
        }
      }
      clearErrors();
      onSubmit({ values, photo, signature });
    })();
  };
  const close = () => {
    if (working) return;
    if (dirty) onDirtyClose();
    else onClose();
  };

  const text = (
    n: Name,
    label: string,
    o: {
      placeholder?: string;
      hint?: string | null;
      hintWarn?: boolean;
      kind?: 'name' | 'email' | 'phone';
      area?: boolean;
    } = {},
  ) => (
    <Controller
      control={control}
      name={n}
      render={({ field }) => {
        const Field = o.area ? Textarea : Input;
        return (
          <Labeled label={label} error={err(n)} hint={o.hintWarn ? null : o.hint}>
            <Field
              size={size}
              kind={o.kind}
              accessibilityLabel={label}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              ref={field.ref}
              invalid={!!err(n)}
              placeholder={o.placeholder}
              maxLength={o.kind === 'phone' ? 11 : undefined}
              testID={`teacher-form-${n}`}
            />
            {o.hintWarn && o.hint && !err(n) ? (
              <Text className="text-[13px] leading-[18px] text-[#973c00]">{o.hint}</Text>
            ) : null}
          </Labeled>
        );
      }}
    />
  );

  const title = editing ? `Edit ${editing.name}` : 'Add teacher';
  const sub = editing
    ? [designationLabel(editing.designation), place ? `Class teacher of ${place}` : null]
        .filter(Boolean)
        .join(' · ')
    : 'You get their password after you add them.';

  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      description={sub}
      size="xl"
      footerLayout="row"
      testID="teacher-form"
      footer={
        <>
          <Button
            variant="outline"
            size="lg"
            label="Cancel"
            onPress={close}
            disabled={working}
            className={phone ? 'flex-1' : undefined}
          />
          <Button
            size="lg"
            label={working ? 'Saving…' : editing ? 'Save changes' : 'Add teacher'}
            onPress={submit}
            disabled={working || (!!editing && !dirty)}
            className={phone ? 'flex-1' : undefined}
            testID="teacher-submit"
          />
        </>
      }
    >
      <View className="gap-5">
        {banner ? <ErrorBanner text={banner} /> : null}
        <PhotoRow
          saved={editing ? fileUrl(editing.image) : null}
          change={photo}
          disabled={working}
          onChange={setPhoto}
        />

        <Group title="Teacher">
          <Grid>
            <Cell full>
              {text('name', 'Full name', { placeholder: 'e.g. Sabina Yasmin', kind: 'name' })}
            </Cell>
            <Cell full>
              <Controller
                control={control}
                name="designation"
                render={({ field }) => (
                  <Labeled label="Designation" error={err('designation')}>
                    <View className="gap-2">
                      <ChoiceChips
                        label="Designation"
                        options={[
                          ...TEACHER_DESIGNATIONS.map((d) => ({ value: d as string, label: d })),
                          { value: OTHER, label: 'Other…' },
                        ]}
                        value={desPick}
                        onChange={(d) => {
                          setDesPick(d);
                          if (d === OTHER) {
                            setValue('designation', fixed ? '' : defaults.designation, {
                              shouldDirty: true,
                              shouldValidate: tried,
                            });
                          } else field.onChange(d);
                        }}
                        invalid={!!err('designation') && desPick !== OTHER}
                        testID="teacher-form-designation"
                      />
                      {desPick === OTHER ? (
                        <Input
                          size={size}
                          accessibilityLabel="Other designation"
                          placeholder="Write the designation"
                          value={field.value}
                          onChangeText={field.onChange}
                          onBlur={field.onBlur}
                          invalid={!!err('designation')}
                          autoFocus={!field.value}
                          testID="teacher-form-designation-other"
                        />
                      ) : null}
                    </View>
                  </Labeled>
                )}
              />
            </Cell>
          </Grid>
        </Group>

        <Group title="Contact and sign-in">
          <Grid>
            <Cell>{text('phone', 'Phone', { placeholder: '01XXXXXXXXX', kind: 'phone' })}</Cell>
            <Cell>
              {text('email', 'Email', {
                placeholder: 'name@gmail.com',
                kind: 'email',
                hint:
                  editing && emailChanged
                    ? `${editing.name} signs in with this new email from now on. Tell them before you save.`
                    : 'They sign in with this email.',
                hintWarn: !!editing && emailChanged,
              })}
            </Cell>
            <Cell full>
              {text('address', 'Address', {
                placeholder: 'Village, upazila, district',
                area: true,
              })}
            </Cell>
          </Grid>
        </Group>

        <Group title="Signature">
          <SignatureField
            saved={editing ? fileUrl(editing.signature) : null}
            change={signature}
            disabled={working}
            onChange={setSignature}
          />
        </Group>
      </View>
    </Dialog>
  );
}
