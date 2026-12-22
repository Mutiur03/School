/**
 * Pieces of the admission and registration settings pages: the notice card, the multi-line text
 * field, the status pill of a class, plain radio lines, the phone's list of sub-pages and the
 * save bar docked under the page.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { BackHandler, Platform, Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { PickFilesButton } from '@/components/ui/FilePicker';
import { Icon } from '@/components/ui/Icon';
import {
  Check,
  ChevronRight,
  Eye,
  FileText,
  Maximize2,
  Trash2,
  TriangleAlert,
  Undo2,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { openStoredFile } from '@/features/admin/open-file';
import { DangerButton, FinanceDialog, FootBar } from '@/features/finance/kit';
import { Card } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { formatBytes, isPdf, type PickedFile } from '@/lib/api';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { fileNameOf } from '../model';

export const PDF_ONLY = 'application/pdf,.pdf';

/** Grey tile with a file icon, the file's name and a line under it. */
export function FileLine({ name, sub }: { name: string; sub: string }) {
  return (
    <View className="min-w-0 flex-row items-center gap-3">
      <View className="h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-slate-100">
        <Icon icon={FileText} size={18} rawColor="#475569" />
      </View>
      <View className="min-w-0 flex-1">
        <Text weight="semibold" numberOfLines={1} className="text-[14px] leading-5">
          {name}
        </Text>
        <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
          {sub}
        </Text>
      </View>
    </View>
  );
}

/** The notice PDF: open, replace or remove the stored one; a picked file waits for Save. */
export function NoticeCard({
  stored,
  picked,
  onPick,
  onRemove,
  testID,
}: {
  stored: string | null | undefined;
  picked: PickedFile | null;
  onPick: (f: PickedFile | null) => void;
  onRemove: () => void;
  testID: string;
}) {
  const toast = useToast();
  const phone = useBreakpoint() === 'mobile';
  const pick = (files: PickedFile[]) => {
    const f = files[0];
    if (!f) return;
    if (isPdf(f)) onPick(f);
    else toast.error('The notice has to be a PDF.');
  };
  const open = async () => {
    if (!(await openStoredFile(stored))) toast.error('Couldn’t open the notice.');
  };
  const line = picked ? (
    <FileLine
      name={picked.name}
      sub={
        stored
          ? `${formatBytes(picked.size)}, replaces the old one when you save`
          : `${formatBytes(picked.size)}, goes on the website when you save`
      }
    />
  ) : stored ? (
    <FileLine name={fileNameOf(stored)} sub="On the website now" />
  ) : (
    <FileLine name="No notice yet" sub="Add a PDF and it shows on the website" />
  );
  return (
    <Card title="Notice" sub="The PDF shown on the website" testID={testID}>
      <View className={cn('gap-3', !phone && 'flex-row items-center')}>
        <View style={phone ? undefined : { flex: 1 }} className="min-w-0">
          {line}
        </View>
        <View className="flex-row flex-wrap gap-2">
          {stored && !picked ? (
            <Button variant="outline" icon={Eye} label="Open" onPress={() => void open()} />
          ) : null}
          <PickFilesButton
            accept={PDF_ONLY}
            variant="outline"
            label={picked ? 'Change' : stored ? 'Replace' : 'Add PDF'}
            onPick={pick}
            testID={`${testID}-pick`}
          />
          {picked ? (
            <Button
              variant="outline"
              icon={Undo2}
              label="Don’t use it"
              onPress={() => onPick(null)}
            />
          ) : stored ? (
            <DangerButton
              icon={Trash2}
              label="Remove"
              onPress={onRemove}
              testID={`${testID}-remove`}
            />
          ) : null}
        </View>
      </View>
    </Card>
  );
}

/** Asks before the stored notice is taken off the website. */
export function RemoveNoticeDialog({
  open,
  what,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  /** "admission notice", "SSC 2029 notice". */
  what: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const size = useBreakpoint() === 'mobile' ? 'lg' : 'default';
  return (
    <FinanceDialog
      open={open}
      onClose={onClose}
      busy={busy}
      width={480}
      testID="confirm-dialog"
      title={`Remove the ${what}?`}
      footer={
        <>
          <Button
            variant="outline"
            size={size}
            label="Keep it"
            disabled={busy}
            onPress={onClose}
            testID="confirm-dialog-cancel"
          />
          <Button
            variant="destructive"
            size={size}
            icon={Trash2}
            label={busy ? 'Removing…' : 'Remove notice'}
            disabled={busy}
            onPress={onConfirm}
            testID="confirm-dialog-confirm"
          />
        </>
      }
    >
      <Text className="text-[15px] leading-[22px] text-slate-700">
        The PDF is deleted and leaves the website right away. This can’t be undone.
      </Text>
    </FinanceDialog>
  );
}

/** Several lines of text bound to the form. */
export function AreaField<T extends FieldValues>({
  control,
  name,
  label,
  hint,
  error,
  placeholder,
  rows = 3,
}: {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  hint?: string;
  error?: string;
  placeholder?: string;
  rows?: number;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} hint={hint} error={fieldState.error?.message ?? error}>
          <View className="flex-row items-start gap-1">
            <View style={{ flex: 1 }}>
              <Input
                multiline
                rows={rows}
                value={field.value == null ? '' : String(field.value)}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                accessibilityLabel={label}
                placeholder={placeholder}
                invalid={!!(fieldState.error ?? error)}
              />
            </View>
            <ExpandEditor
              title={label}
              value={field.value == null ? '' : String(field.value)}
              onChange={field.onChange}
              placeholder={placeholder}
            />
          </View>
        </Field>
      )}
    />
  );
}

/** One line of text bound to the form, with a hint or an error of its own under it. */
export function LineField<T extends FieldValues>({
  control,
  name,
  label,
  hint,
  error,
  placeholder,
  keyboardType,
  expand,
  testID,
}: {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  hint?: string;
  error?: string;
  placeholder?: string;
  keyboardType?: 'number-pad';
  /** A comma list that can outgrow the box: add the larger editor. */
  expand?: boolean;
  testID?: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const wrong = fieldState.error?.message ?? error;
        return (
          <Field label={label} hint={hint} error={wrong}>
            <View className="flex-row items-center gap-1">
              <View style={{ flex: 1 }}>
                <Input
                  ref={field.ref}
                  value={field.value == null ? '' : String(field.value)}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  accessibilityLabel={label}
                  placeholder={placeholder}
                  keyboardType={keyboardType}
                  invalid={!!wrong}
                  testID={testID}
                />
              </View>
              {expand ? (
                <ExpandEditor
                  title={label}
                  value={field.value == null ? '' : String(field.value)}
                  onChange={field.onChange}
                  placeholder={placeholder}
                  list
                />
              ) : null}
            </View>
          </Field>
        );
      }}
    />
  );
}

/**
 * A button that opens a text field in a large editor, so long text can be read and edited whole.
 * It edits the same form value; Done just closes it. `list`: the field is a comma list, so Enter
 * adds a comma instead of a line break.
 */
export function ExpandEditor({
  title,
  value,
  onChange,
  placeholder,
  list,
}: {
  title: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  list?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        icon={Maximize2}
        accessibilityLabel={`Open ${title} in a larger editor`}
        onPress={() => setOpen(true)}
      />
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={
          list ? 'Separate items with commas.' : 'Printed as written, line breaks included.'
        }
        size="xl"
        footer={<Button label="Done" onPress={() => setOpen(false)} />}
      >
        <Input
          value={value}
          onChangeText={(v) => onChange(list ? v.replace(/\s*\n\s*/g, ', ') : v)}
          accessibilityLabel={title}
          placeholder={placeholder}
          multiline
          rows={10}
          autoFocus
        />
      </Dialog>
    </>
  );
}

/** "Ready", or what is missing. */
export function GapPill({ text }: { text: string | null }) {
  return (
    <View
      className={cn(
        'h-6 flex-row items-center gap-1 self-start rounded-full px-2.5',
        text ? 'bg-amber-50' : 'bg-green-50',
      )}
    >
      <Icon icon={text ? TriangleAlert : Check} size={12} rawColor={text ? '#92400e' : '#166534'} />
      <Text
        weight="semibold"
        numberOfLines={1}
        className={cn('text-[12px] leading-4', text ? 'text-amber-800' : 'text-green-800')}
      >
        {text ?? 'Ready'}
      </Text>
    </View>
  );
}

/** Radio lines without boxes: a ring, a label and a grey line. */
export function RadioLines<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string; sub?: string; testID?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="gap-1">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={o.testID}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(o.value)}
            className="min-h-11 flex-row items-center gap-3 active:opacity-70"
          >
            <View
              className={cn(
                'h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 bg-white',
                on ? 'border-slate-900' : 'border-slate-400',
              )}
            >
              {on ? <View className="h-2.5 w-2.5 rounded-full bg-slate-900" /> : null}
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-[15px] leading-[22px]">{o.label}</Text>
              {o.sub ? (
                <Text className="text-[13px] leading-[18px] text-slate-500">{o.sub}</Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Phones: a row that opens one part of the settings on a page of its own. */
export function StepRow({
  title,
  sub,
  right,
  first,
  onPress,
  testID,
}: {
  title: string;
  sub: string;
  right?: ReactNode;
  first?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      className={cn(
        'min-h-16 flex-row items-center gap-1.5 px-4 py-2.5 active:bg-slate-50',
        !first && 'border-t border-slate-100',
      )}
    >
      <View className="min-w-0 flex-1">
        <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-[22px]">
          {title}
        </Text>
        <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
          {sub}
        </Text>
      </View>
      {right}
      <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
    </Pressable>
  );
}

/** Phones, one step in: the bar's back arrow and title; Android's back button goes back too. */
export function StepHead({
  title,
  sub,
  onBack,
}: {
  title: string;
  sub: string;
  onBack: () => void;
}) {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => back.remove();
  });
  return (
    <NavbarSlot
      back={{ label: 'All settings', onPress: onBack }}
      heading={{ title, sub }}
      hideTabs
    />
  );
}

/** Docked under the page while something isn't saved (on a phone's sub-page, always). */
export function SaveBar({
  text,
  label,
  busy,
  disabled,
  single,
  onSave,
  onDiscard,
  testID,
}: {
  text: string;
  label: string;
  busy: boolean;
  disabled?: boolean;
  /** Only the main button, full width (a phone's sub-page). */
  single?: boolean;
  onSave: () => void;
  /** Leave out when there is nothing to go back to. */
  onDiscard?: () => void;
  testID: string;
}) {
  const phone = useBreakpoint() === 'mobile';
  const save = (
    <Button
      size={phone ? 'lg' : 'default'}
      label={busy ? 'Saving…' : label}
      onPress={onSave}
      disabled={busy || disabled}
      testID={`${testID}-save`}
    />
  );
  if (single) return <FootBar testID={`${testID}-unsaved`}>{save}</FootBar>;
  return (
    <FootBar testID={`${testID}-unsaved`}>
      <View className={cn('w-full max-w-7xl self-center', phone ? 'gap-2.5' : null)}>
        <View className="flex-row items-center gap-3">
          <Text weight="semibold" style={{ flex: 1 }} className="min-w-0 text-[14px] leading-5">
            {text}
          </Text>
          {onDiscard ? (
            <Button variant="ghost" label="Discard" onPress={onDiscard} disabled={busy} />
          ) : null}
          {phone ? null : save}
        </View>
        {phone ? save : null}
      </View>
    </FootBar>
  );
}
