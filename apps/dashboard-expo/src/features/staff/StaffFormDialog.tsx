/**
 * Add / edit staff (mockup "Staff list", boards Add with mistakes, Edit and phone Add). Name, the
 * designation chips (the usual ones, then any the school uses, then Other…), Phone and Email side
 * by side, Address, and the photo at the bottom. Name and phone are needed; the rest can come
 * later. The photo is kept here and saved with the person, so Cancel changes nothing. Errors show
 * after the first press of the main button, in plain words, checked with the shared
 * staffFormSchema (the server runs the same one).
 */
import { staffFormSchema } from '@school/shared-schemas';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Image, Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { useControlTouch } from '@/components/ui/control';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Camera } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { usePreview } from '@/components/ui/PhotoField';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { fileUrl } from '@/features/student/components';
import { Cell, ChoiceChips, Grid, Labeled } from '@/features/students/popups/parts';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { checkTeacherFile, type PickedFile, type StaffInput, type StaffRow } from '@/lib/api';
import { pickFile } from '@/lib/files/pick-file';
import { issuesToErrors, staffDefaults, toStaffInput, type StaffFormValues } from './model';

/** keep = leave as saved; a file = the new one; null = remove. */
export type PhotoChange = 'keep' | PickedFile | null;

export interface StaffFormResult {
  input: StaffInput;
  photo: PhotoChange;
}

const OTHER = '__other__';
type Name = keyof StaffFormValues;

/** The schema's message for a field, in the words the mockup uses. */
export function staffFieldError(name: Name, message: string): string {
  const empty = / is required$/.test(message);
  switch (name) {
    case 'name':
      return empty ? 'Write the staff member’s name.' : 'Use letters, spaces and dots only';
    case 'phone':
      return 'Phone must be 11 digits and start with 01';
    case 'email':
      return /^Enter a valid/.test(message) ? 'Write a full email, like name@gmail.com.' : message;
    case 'designation':
      return 'Start the designation with a letter.';
    case 'address':
      return 'Use letters, numbers and common punctuation in the address.';
  }
}

export const STAFF_EMAIL_IN_USE = 'Another staff member already uses this email';

function PhotoBox({
  saved,
  change,
  disabled,
  onChange,
}: {
  saved: string | null;
  change: PhotoChange;
  disabled: boolean;
  onChange: (c: PhotoChange) => void;
}) {
  const preview = usePreview(change !== 'keep' && change !== null ? change : null);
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
    <Labeled label="Photo" optional>
      {shown ? (
        <View className="flex-row flex-wrap items-center gap-3 rounded-[12px] border border-slate-200 p-3">
          <Image
            source={{ uri: shown }}
            resizeMode="cover"
            accessibilityLabel="Staff photo"
            className="h-16 w-16 rounded-full bg-slate-100"
          />
          <View className="min-w-[120px] flex-1">
            <Text weight="semibold" className="text-sm">
              {change === 'keep' ? 'Current photo' : 'New photo'}
            </Text>
            <Text className="text-[13px] leading-[18px] text-slate-500">
              {change === 'keep' ? 'Shown on the school website' : 'Saves when you save'}
            </Text>
          </View>
          <View className="flex-row items-center gap-1">
            <Button
              variant="outline"
              icon={Camera}
              label="Change"
              onPress={() => void choose()}
              disabled={disabled}
              testID="staff-form-photo-pick"
            />
            <Pressable
              testID="staff-form-photo-remove"
              accessibilityRole="button"
              disabled={disabled}
              onPress={() => onChange(change === 'keep' || !saved ? null : 'keep')}
              className="min-h-10 justify-center px-2.5"
            >
              <Text weight="semibold" className="text-sm text-[#b91c1c]">
                Remove
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable
          testID="staff-form-photo-pick"
          accessibilityRole="button"
          disabled={disabled}
          onPress={() => void choose()}
          className="flex-row items-center gap-3.5 rounded-[12px] border-[1.5px] border-dashed border-slate-300 bg-slate-50 p-3.5 active:opacity-80"
        >
          <View className="h-14 w-14 items-center justify-center rounded-full bg-slate-200">
            <Icon icon={Camera} size={22} rawColor="#64748b" />
          </View>
          <View className="min-w-0 flex-1">
            <Text weight="semibold" className="text-sm">
              Choose a photo
            </Text>
            <Text className="text-[13px] leading-[18px] text-slate-500">
              Square works best · shown on the school website
            </Text>
          </View>
        </Pressable>
      )}
    </Labeled>
  );
}

export function StaffFormDialog({
  open,
  editing,
  choices,
  busy,
  emailError,
  onClose,
  onSubmit,
}: {
  open: boolean;
  editing: StaffRow | null;
  /** Designation chips: the usual ones, then any other the school uses. */
  choices: readonly string[];
  busy: boolean;
  /** The server turned the email down (another staff member has it). */
  emailError?: string | null;
  onClose: () => void;
  onSubmit: (r: StaffFormResult) => void;
}) {
  const touch = useControlTouch();
  const phone = useBreakpoint() === 'mobile';
  const size = touch ? 'md' : 'lg';
  const defaults = useMemo(() => staffDefaults(editing), [editing]);
  const listed = choices.includes(defaults.designation);
  const { control, handleSubmit, reset, setError, clearErrors, formState, setValue, getValues } =
    useForm<StaffFormValues>({ defaultValues: defaults });
  const [tried, setTried] = useState(false);
  const [desPick, setDesPick] = useState<string | null>(null);
  const [photo, setPhoto] = useState<PhotoChange>('keep');

  useEffect(() => {
    if (!open) return;
    reset(defaults);
    setTried(false);
    setPhoto('keep');
    setDesPick(defaults.designation ? (listed ? defaults.designation : OTHER) : null);
  }, [open, defaults, listed, reset]);

  useEffect(() => {
    if (open && emailError) {
      setTried(true);
      setError('email', { type: 'manual', message: emailError });
    }
  }, [open, emailError, setError]);

  const validate = (values: StaffFormValues) => {
    const parsed = staffFormSchema.safeParse(values);
    clearErrors();
    if (parsed.success) return parsed.data;
    for (const [k, m] of Object.entries(issuesToErrors(parsed.error.issues)))
      setError(k as Name, { type: 'manual', message: staffFieldError(k as Name, m) });
    return null;
  };

  const submit = () => {
    setTried(true);
    void handleSubmit((values) => {
      const data = validate(values);
      if (!data) return;
      onSubmit({ input: toStaffInput(data), photo });
    })();
  };

  const err = (n: Name) => {
    const m = formState.errors[n]?.message;
    return tried && m ? String(m) : null;
  };
  const recheck = () => {
    if (tried) validate(getValues());
  };

  const text = (
    n: Name,
    label: string,
    o: { placeholder?: string; kind?: 'name' | 'email' | 'phone'; optional?: boolean } = {},
  ) => (
    <Controller
      control={control}
      name={n}
      render={({ field }) => (
        <Labeled label={label} optional={o.optional} error={err(n)}>
          <Input
            size={size}
            kind={o.kind}
            accessibilityLabel={label}
            value={field.value}
            onChangeText={(t) => {
              field.onChange(t);
              recheck();
            }}
            onBlur={field.onBlur}
            ref={field.ref}
            invalid={!!err(n)}
            placeholder={o.placeholder}
            maxLength={o.kind === 'phone' ? 11 : undefined}
            testID={`staff-form-${n}`}
          />
        </Labeled>
      )}
    />
  );

  const label = busy ? 'Saving…' : editing ? 'Save changes' : 'Add staff';
  return (
    <Dialog
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={editing ? `Edit ${editing.name}` : 'Add staff'}
      description={editing ? undefined : 'Name and phone are needed. The rest can come later.'}
      size="xl"
      footerLayout="row"
      testID="staff-form"
      footer={
        phone ? (
          <Button
            size="lg"
            label={label}
            onPress={submit}
            disabled={busy}
            className="flex-1"
            testID="staff-submit"
          />
        ) : (
          <>
            <Button variant="outline" size="lg" label="Cancel" onPress={onClose} disabled={busy} />
            <Button
              size="lg"
              label={label}
              onPress={submit}
              disabled={busy}
              testID="staff-submit"
            />
          </>
        )
      }
    >
      <View className="gap-3.5">
        {text('name', 'Name', { placeholder: 'Full name', kind: 'name' })}
        <Controller
          control={control}
          name="designation"
          render={({ field }) => (
            <Labeled label="Designation" optional error={err('designation')}>
              <View className="gap-2">
                <ChoiceChips
                  label="Designation"
                  options={[
                    ...choices.map((d) => ({ value: d, label: d })),
                    { value: OTHER, label: 'Other…' },
                  ]}
                  value={desPick}
                  onChange={(d) => {
                    if (d === desPick) {
                      setDesPick(null);
                      setValue('designation', '', { shouldDirty: true });
                    } else {
                      setDesPick(d);
                      setValue(
                        'designation',
                        d === OTHER ? (listed ? '' : defaults.designation) : d,
                        {
                          shouldDirty: true,
                        },
                      );
                    }
                    recheck();
                  }}
                  testID="staff-form-designation"
                />
                {desPick === OTHER ? (
                  <Input
                    size={size}
                    accessibilityLabel="Other designation"
                    placeholder="Write the designation"
                    value={field.value}
                    onChangeText={(t) => {
                      field.onChange(t);
                      recheck();
                    }}
                    invalid={!!err('designation')}
                    autoFocus={!field.value}
                    testID="staff-form-designation-other"
                  />
                ) : null}
              </View>
            </Labeled>
          )}
        />
        <Grid>
          <Cell>{text('phone', 'Phone', { placeholder: '01XXXXXXXXX', kind: 'phone' })}</Cell>
          <Cell>
            {text('email', 'Email', {
              placeholder: 'name@example.com',
              kind: 'email',
              optional: true,
            })}
          </Cell>
        </Grid>
        {text('address', 'Address', { placeholder: 'Area, city', optional: true })}
        <PhotoBox
          saved={editing ? fileUrl(editing.image) : null}
          change={photo}
          disabled={busy}
          onChange={setPhoto}
        />
      </View>
    </Dialog>
  );
}
