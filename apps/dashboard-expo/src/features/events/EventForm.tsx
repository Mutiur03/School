/**
 * New / edit event (mockup "Laptop: new event", "Phone: new event", forms redrawn Dec 18):
 * a photo area first ("Add a photo", or the photo with Change), Title, Date and Place (side by
 * side on tablet and laptop, stacked on phones; a date on a weekly off day gets a note but still
 * saves), Details with a 0 / 100 counter and a notice PDF row. The API can't remove a stored
 * photo or file, so editing only offers Change for those.
 */
import { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { FileText, Image as ImageIcon, Info, Plus, XIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { usePreview } from '@/components/ui/PhotoField';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { openStoredFile } from '@/features/admin/open-file';
import { dayName, isOffDay } from '@/features/holidays/model';
import { fileUrl } from '@/features/student/components';
import { Labeled } from '@/features/students/popups/parts';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { uploadLabel, useUploadPercent } from '@/hooks/useUploadPercent';
import type { EventInput, PickedFile, SchoolEvent } from '@/lib/api';
import { pickFile } from '@/lib/files/pick-file';
import { cn } from '@/lib/utils';
import { EVENT_DETAILS_MAX, validateEvent } from './model';

// React Native's numeric flex (basis 0): NativeWind's flex-1 sizes to content on Android.
const COL = { flex: 1 } as const;

const EMPTY: EventInput = {
  title: '',
  date: '',
  details: '',
  location: '',
  image: null,
  file: null,
};

function PhotoArea({
  picked,
  stored,
  phone,
  onPick,
  onClear,
}: {
  picked: PickedFile | null;
  stored: string | null;
  phone: boolean;
  onPick: () => void;
  onClear: () => void;
}) {
  const height = phone ? 150 : 168;
  const preview = usePreview(picked) ?? stored;
  if (preview) {
    return (
      <View className="overflow-hidden rounded-[14px] bg-slate-100" style={{ height }}>
        <Image
          source={{ uri: preview }}
          accessibilityLabel="Event photo"
          resizeMode="cover"
          className="h-full w-full"
        />
        <View className="absolute bottom-2.5 right-2.5 flex-row gap-2">
          {picked ? (
            <Button variant="outline" size="sm" icon={XIcon} label="Remove" onPress={onClear} />
          ) : null}
          <Button
            variant="outline"
            size="sm"
            icon={ImageIcon}
            label="Change photo"
            onPress={onPick}
            testID="event-photo-change"
          />
        </View>
      </View>
    );
  }
  return (
    <Pressable
      testID="event-photo"
      accessibilityRole="button"
      accessibilityLabel="Add a photo, optional"
      onPress={onPick}
      className="items-center justify-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed border-slate-400 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900"
      style={{ height }}
    >
      <View className="h-11 w-11 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-700">
        <Icon icon={ImageIcon} size={22} rawColor="#334155" />
      </View>
      <Text weight="semibold" className="text-[15px] text-slate-700 dark:text-slate-200">
        Add a photo
      </Text>
      <Text className="text-[13px] text-slate-500">Optional · JPG or PNG</Text>
    </Pressable>
  );
}

function NoticeRow({
  picked,
  storedKey,
  onPick,
  onClear,
}: {
  picked: PickedFile | null;
  storedKey: string | null;
  onPick: () => void;
  onClear: () => void;
}) {
  const title = picked ? picked.name : storedKey ? 'Notice attached' : 'Attach notice PDF';
  const sub = picked
    ? 'Uploads when you save'
    : storedKey
      ? 'Tap to replace it'
      : 'Optional · PDF or Word';
  return (
    <View className="flex-row items-center gap-2">
      <Pressable
        testID="event-file"
        accessibilityRole="button"
        accessibilityLabel={
          picked || storedKey ? 'Replace the notice file' : 'Attach notice PDF, optional'
        }
        onPress={onPick}
        className="border-input min-h-14 flex-1 flex-row items-center gap-3 rounded-[12px] border bg-white px-3.5 hover:bg-slate-50 dark:bg-slate-950"
      >
        <View className="h-9 w-9 items-center justify-center rounded-[9px] bg-red-100">
          <Icon icon={FileText} size={18} rawColor="#b91c1c" />
        </View>
        <View className="min-w-0 flex-1">
          <Text weight="semibold" numberOfLines={1} className="text-[15px]">
            {title}
          </Text>
          <Text numberOfLines={1} className="text-[13px] text-slate-500">
            {sub}
          </Text>
        </View>
        <Icon icon={Plus} size={18} rawColor="#64748b" />
      </Pressable>
      {picked ? (
        <Button variant="ghost" icon={XIcon} accessibilityLabel="Remove file" onPress={onClear} />
      ) : storedKey ? (
        <Button
          variant="ghost"
          label="Open"
          accessibilityLabel="Open the current notice"
          onPress={() => void openStoredFile(storedKey)}
        />
      ) : null}
    </View>
  );
}

export function EventForm({
  open,
  editing,
  today,
  offDays,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: SchoolEvent | null;
  today: string;
  offDays: readonly number[];
  busy: boolean;
  onClose: () => void;
  onSave: (input: EventInput) => void;
}) {
  const toast = useToast();
  const pct = useUploadPercent();
  const phone = useBreakpoint() === 'mobile';
  const [form, setForm] = useState<EventInput>(EMPTY);
  const [errors, setErrors] = useState<{ title?: string; date?: string }>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(
      editing
        ? {
            title: editing.title,
            date: editing.date,
            details: editing.details ?? '',
            location: editing.location ?? '',
            image: null,
            file: null,
          }
        : { ...EMPTY },
    );
  }, [open, editing]);

  const set = (patch: Partial<EventInput>) => setForm((f) => ({ ...f, ...patch }));
  const pickPhoto = async () => {
    const f = await pickFile('image/*');
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast.error('Choose a JPG or PNG photo');
    set({ image: f });
  };
  const pickNotice = async () => {
    const f = await pickFile('application/pdf,.pdf,.doc,.docx');
    if (f) set({ file: f });
  };
  const submit = () => {
    const input = { ...form, title: form.title.trim(), location: form.location.trim() };
    const v = validateEvent(input);
    const e = {
      title: v.title ? 'Give the event a title.' : undefined,
      date: v.date ? 'Pick the date.' : undefined,
    };
    setErrors(e);
    if (!e.title && !e.date) onSave(input);
  };

  const offNote = isOffDay(form.date, offDays)
    ? `${dayName(form.date)} is a weekly off day. It still saves.`
    : null;

  const date = (
    <Labeled label="Date" error={errors.date}>
      <DateInput
        testID="event-date"
        label="Date"
        value={form.date}
        invalid={!!errors.date}
        onChange={(d) => set({ date: d })}
      />
      {offNote && !errors.date ? (
        <View className="flex-row items-center gap-1.5">
          <Icon icon={Info} size={14} rawColor="#475569" />
          <Text className="shrink text-[13px] leading-[18px] text-slate-600">{offNote}</Text>
        </View>
      ) : null}
    </Labeled>
  );
  const place = (
    <Labeled label="Place" optional>
      <Input
        testID="event-place"
        accessibilityLabel="Place"
        placeholder="e.g. School field"
        value={form.location}
        onChangeText={(location) => set({ location })}
      />
    </Labeled>
  );

  return (
    <Dialog
      open={open}
      onClose={busy ? () => {} : onClose}
      title={editing ? 'Edit event' : 'New event'}
      description={form.date && form.date < today ? 'Past events list' : 'Upcoming events list'}
      size="xl"
      testID="event-form"
      footer={
        <>
          <Button variant="outline" label="Cancel" onPress={onClose} disabled={busy} />
          <View style={phone ? COL : undefined}>
            <Button
              label={busy ? uploadLabel(pct, 'Saving…') : editing ? 'Save changes' : 'Create event'}
              onPress={submit}
              disabled={busy}
              testID="event-submit"
            />
          </View>
        </>
      }
    >
      <View className="gap-[18px]">
        <PhotoArea
          picked={form.image}
          stored={form.image ? null : fileUrl(editing?.image ?? null)}
          phone={phone}
          onPick={() => void pickPhoto()}
          onClear={() => set({ image: null })}
        />
        <Labeled label="Title" error={errors.title}>
          <Input
            testID="event-title"
            accessibilityLabel="Title"
            placeholder="e.g. Annual sports day"
            value={form.title}
            invalid={!!errors.title}
            onChangeText={(title) => set({ title })}
          />
        </Labeled>
        {phone ? (
          <>
            {date}
            {place}
          </>
        ) : (
          <View className="flex-row items-start gap-3">
            <View className="min-w-0" style={COL}>
              {date}
            </View>
            <View className="min-w-0" style={COL}>
              {place}
            </View>
          </View>
        )}
        <View className="min-w-0 gap-1.5">
          <View className="flex-row items-baseline">
            <Text weight="semibold" className="flex-1 text-sm leading-[18px]">
              Details
              <Text className="text-sm font-normal text-slate-500"> (optional)</Text>
            </Text>
            <Text
              tabular
              className={cn(
                'text-xs',
                form.details.length >= EVENT_DETAILS_MAX ? 'text-red-700' : 'text-slate-500',
              )}
            >
              {`${form.details.length} / ${EVENT_DETAILS_MAX}`}
            </Text>
          </View>
          <Input
            testID="event-details"
            accessibilityLabel="Details"
            placeholder="What happens, and when"
            value={form.details}
            maxLength={EVENT_DETAILS_MAX}
            onChangeText={(details) => set({ details })}
            multiline
            rows={3}
          />
        </View>
        <NoticeRow
          picked={form.file}
          storedKey={form.file ? null : (editing?.file ?? null)}
          onPick={() => void pickNotice()}
          onClear={() => set({ file: null })}
        />
      </View>
    </Dialog>
  );
}
