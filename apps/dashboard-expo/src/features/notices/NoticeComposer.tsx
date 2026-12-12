/**
 * The notice writer: title, message, PDF; who sees it (everyone, or only in the app for teachers
 * and/or classes); when (now, or a later day); and, for a notice going out now, texts to
 * guardians. Phones get the full-height sheet, wider screens a two-column dialog. A new notice
 * gets a review step; saving runs upload → publish → texts, with the step on the button.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { FilePicker } from '@/components/ui/FilePicker';
import { XIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { ErrorMessage } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { openStoredFile } from '@/features/admin/open-file';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { useMinWidth } from '@/hooks/useBreakpoint';
import { uploadLabel, useUploadPercent } from '@/hooks/useUploadPercent';
import { isPdf, type ClassSection, type Notice, type NoticePdf, type PickedFile } from '@/lib/api';
import { useApi } from '@/session/ApiProvider';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import {
  audienceLabel,
  draftErrors,
  draftFrom,
  emptyDraft,
  isScheduled,
  longWhen,
  publishAt,
  classText,
  sendsTexts,
  textFailure,
  textOutcomeUnknown,
  suggestSms,
  type DraftErrors,
  type NoticeDraft,
} from './model';
import { ChoiceTile, ToggleChip } from './NoticeParts';
import { SchedulePicker } from './SchedulePicker';
import { textsCost, textsError, TextsFields, useTextCounts } from './NoticeTexts';

type Phase = 'idle' | 'upload' | 'publish' | 'texts';

export interface PublishResult {
  notice: Notice;
  /** null: no texts asked for. */
  texts: { sent: number; failed: number } | 'failed' | null;
  /** The texts that were meant to go, for "Try the texts again". */
  textsDraft?: { classes: number[]; sections: ClassSection[]; message: string };
}

export function NoticeComposer({
  open,
  editing,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: Notice | null;
  onClose: () => void;
  onSaved: (r: PublishResult) => void;
}) {
  const { notices } = useApi();
  const { resolution } = useTenant();
  const queryClient = useQueryClient();
  const toast = useToast();
  const pct = useUploadPercent();
  const wide = useMinWidth('md');
  const [draft, setDraft] = useState<NoticeDraft>(emptyDraft);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [removePdf, setRemovePdf] = useState(false);
  /** Key of a PDF already uploaded in this session, so a retry does not upload it again. */
  const [uploaded, setUploaded] = useState<{ file: PickedFile; key: string } | null>(null);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [review, setReview] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const { classes } = useSchoolClasses();
  const { count, balance } = useTextCounts(open && draft.textOn);
  const busy = phase !== 'idle';

  useEffect(() => {
    if (!open) return;
    setDraft(editing ? draftFrom(editing) : emptyDraft());
    setFile(null);
    setRemovePdf(false);
    setUploaded(null);
    setErrors({});
    setFailure(null);
    setReview(false);
    setPhase('idle');
  }, [open, editing]);

  const set = (patch: Partial<NoticeDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const texts = {
    classes: draft.textClasses,
    sections: draft.textSections,
    message: draft.textMessage,
  };
  const cost = textsCost(texts, count.data, balance);
  const withPdf = !!file || (!!editing && draft.hasPdf && !removePdf);
  const current = { ...draft, hasPdf: withPdf };

  const close = () => {
    if (!busy) onClose();
  };
  const check = () => {
    const e = draftErrors(current);
    if (!e.text && sendsTexts(current)) e.text = textsError(texts, cost);
    setErrors(e);
    return Object.values(e).every((v) => !v);
  };

  const save = async () => {
    setFailure(null);
    let pdf: NoticePdf = removePdf ? 'remove' : 'keep';
    if (file) {
      if (uploaded?.file === file) pdf = { key: uploaded.key };
      else {
        setPhase('upload');
        try {
          const key = await notices.uploadPdf(file);
          setUploaded({ file, key });
          pdf = { key };
        } catch (e) {
          setPhase('idle');
          setReview(false);
          setFailure(
            `${mutationErrorMessage(e, "The PDF didn't upload")}. Your notice is kept here; try again.`,
          );
          return;
        }
      }
    }
    setPhase('publish');
    const input = {
      title: draft.title,
      body: draft.body,
      created_at:
        draft.when === 'later'
          ? publishAt(draft)
          : editing && isScheduled(editing)
            ? new Date().toISOString()
            : '',
      is_public: draft.is_public,
      for_teachers: draft.for_teachers,
      for_classes: draft.for_classes,
    };
    let saved: Notice;
    try {
      saved = editing
        ? await notices.update(editing.id, input, pdf)
        : await notices.create(input, pdf);
    } catch (e) {
      setPhase('idle');
      setReview(false);
      setFailure(
        mutationErrorMessage(
          e,
          editing ? "Couldn't save the notice" : "Couldn't publish the notice",
        ),
      );
      return;
    }
    const invalidate = (k: string) =>
      void queryClient.invalidateQueries({ queryKey: privateQueryKey(resolution.tenantKey, k) });
    invalidate('notices');
    invalidate('dashboard');
    if (!sendsTexts(current)) {
      setPhase('idle');
      toast.success(
        editing
          ? 'Notice saved'
          : draft.when === 'later'
            ? `Notice scheduled for ${longWhen(saved)}`
            : 'Notice published',
      );
      onSaved({ notice: saved, texts: null });
      return;
    }
    setPhase('texts');
    try {
      const r = await notices.text(saved.id, texts);
      toast.success(
        `Notice published. Texted ${plural(r.sent, 'guardian')}${r.failed ? `; ${r.failed} failed` : ''}`,
      );
      onSaved({ notice: saved, texts: r });
    } catch (e) {
      toast.error(`Notice published. ${textFailure(e, 'The texts did not go out.')}`);
      // Unknown outcome: they may have gone out, so no retry banner; the Texted line tells.
      onSaved(
        textOutcomeUnknown(e)
          ? { notice: saved, texts: null }
          : { notice: saved, texts: 'failed', textsDraft: texts },
      );
    } finally {
      setPhase('idle');
      for (const k of ['notices', 'sms-balance', 'sms-logs', 'sms-usage']) invalidate(k);
    }
  };

  const next = () => {
    if (!check()) return;
    if (editing && !sendsTexts(current)) void save();
    else setReview(true);
  };

  const label =
    phase === 'upload'
      ? uploadLabel(pct, 'Uploading PDF…')
      : phase === 'publish'
        ? draft.when === 'later'
          ? 'Scheduling…'
          : 'Publishing…'
        : phase === 'texts'
          ? 'Texting guardians…'
          : draft.when === 'later'
            ? 'Schedule notice'
            : sendsTexts(current)
              ? `Publish and text ${plural(cost.withPhone, 'guardian')}`
              : editing
                ? 'Save changes'
                : 'Publish notice';

  const left = (
    <View className="min-w-0 gap-4 md:flex-1">
      <Field label="Title" required error={errors.title}>
        <Input
          value={draft.title}
          onChangeText={(title) => set({ title })}
          placeholder="e.g. School closed on Thursday"
          accessibilityLabel="Title"
          testID="notice-title"
        />
      </Field>
      <Field label="Message" error={errors.content}>
        <Input
          value={draft.body}
          onChangeText={(body) => set({ body })}
          multiline
          placeholder="Write the notice here. Add a PDF too if there is a full document."
          accessibilityLabel="Message"
          testID="notice-body"
        />
      </Field>
      <Field label="PDF" hint="Optional when the notice has a message.">
        {editing && draft.hasPdf && !removePdf && !file ? (
          <View className="gap-2">
            <FilePicker
              label="PDF"
              accept="application/pdf,.pdf"
              value={null}
              onChange={(f) => pick(f)}
              currentLabel="Current PDF"
              onOpenCurrent={() => void openStoredFile(editing.file ?? editing.download_url)}
            />
            <Button
              variant="ghost"
              size="sm"
              icon={XIcon}
              label="Remove the PDF"
              onPress={() => setRemovePdf(true)}
              className="self-start"
            />
          </View>
        ) : (
          <FilePicker
            label="PDF"
            accept="application/pdf,.pdf"
            value={file}
            onChange={(f) => pick(f)}
          />
        )}
      </Field>
    </View>
  );

  function pick(f: PickedFile | null) {
    if (f && !isPdf(f)) {
      toast.error('Notice must be a PDF');
      return;
    }
    setFile(f);
    setFailure(null);
  }

  const right = (
    <View className="min-w-0 gap-4 md:flex-1">
      <Field label="Who sees it" error={errors.audience}>
        <View className="flex-row flex-wrap gap-2">
          <ChoiceTile
            testID="notice-public"
            title="Everyone"
            hint="App and school website"
            on={draft.is_public}
            onPress={() => set({ is_public: true })}
          />
          <ChoiceTile
            testID="notice-app-only"
            title="Only in the app"
            hint="Teachers or classes you pick"
            on={!draft.is_public}
            onPress={() => set({ is_public: false })}
          />
        </View>
        {!draft.is_public ? (
          <View className="mt-1 flex-row flex-wrap gap-2">
            <ToggleChip
              testID="notice-for-teachers"
              label="Teachers"
              on={draft.for_teachers}
              onPress={() => set({ for_teachers: !draft.for_teachers })}
            />
            {classes.map((c) => (
              <ToggleChip
                key={c}
                testID={`notice-for-class-${c}`}
                label={classText(c)}
                on={draft.for_classes.includes(c)}
                onPress={() =>
                  set({
                    for_classes: draft.for_classes.includes(c)
                      ? draft.for_classes.filter((x) => x !== c)
                      : [...draft.for_classes, c].sort((a, b) => a - b),
                  })
                }
              />
            ))}
          </View>
        ) : null}
      </Field>
      <Field label="When" error={errors.date}>
        <View className="flex-row flex-wrap gap-2">
          <ChoiceTile
            testID="notice-now"
            title={editing && !isScheduled(editing) ? 'Keep the date' : 'Now'}
            on={draft.when === 'now'}
            onPress={() => set({ when: 'now', created_at: '' })}
          />
          <ChoiceTile
            testID="notice-later"
            title="Pick a date"
            hint="It stays hidden until then"
            on={draft.when === 'later'}
            onPress={() => set({ when: 'later' })}
          />
        </View>
        {draft.when === 'later' ? (
          <SchedulePicker
            date={draft.created_at}
            time={draft.time}
            onDate={(created_at) => set({ created_at })}
            onTime={(time) => set({ time })}
            invalid={!!errors.date}
          />
        ) : null}
      </Field>
      <View className="border-border gap-3 rounded-lg border p-3">
        <Checkbox
          testID="notice-text-on"
          checked={draft.textOn && draft.when === 'now'}
          disabled={draft.when === 'later'}
          onChange={(textOn) =>
            set({
              textOn,
              textClasses:
                textOn && !draft.textClasses.length && !draft.is_public
                  ? [...draft.for_classes]
                  : draft.textClasses,
              textMessage:
                textOn && !draft.textMessage
                  ? suggestSms(draft.title, draft.body)
                  : draft.textMessage,
            })
          }
          label="Text guardians too"
          description={
            draft.when === 'later'
              ? 'Texts go out with notices published now. Text a scheduled notice once it is out.'
              : 'A text message to guardians’ phones. It uses SMS credits.'
          }
        />
        {draft.textOn && draft.when === 'now' ? (
          <TextsFields
            value={texts}
            onChange={(t) =>
              set({ textClasses: t.classes, textSections: t.sections, textMessage: t.message })
            }
            count={count.data}
            balance={balance}
            error={errors.text}
          />
        ) : null}
      </View>
    </View>
  );

  const reviewBody = (
    <View className="gap-3" testID="notice-review">
      <Row label="Title" value={draft.title.trim()} />
      <Row
        label="Message"
        value={draft.body.trim() ? draft.body.trim() : 'No message, the PDF only'}
      />
      <Row label="PDF" value={file ? file.name : withPdf ? 'Current PDF' : 'None'} />
      <Row
        label="Who sees it"
        value={
          draft.is_public
            ? 'Everyone, in the app and on the school website'
            : `Only in the app: ${audienceLabel(draft, classes)}`
        }
      />
      <Row
        label="When"
        value={draft.when === 'later' ? `On ${longWhen({ created_at: publishAt(draft) })}` : 'Now'}
      />
      {sendsTexts(current) ? (
        <Row
          label="Texts"
          value={`${plural(cost.withPhone, 'guardian')} · ${plural(cost.credits, 'credit')}. Texts can't be taken back once sent.`}
        />
      ) : null}
    </View>
  );

  return (
    <Dialog
      open={open}
      onClose={close}
      size={wide ? 'full' : 'lg'}
      title={review ? 'Check and publish' : editing ? 'Edit notice' : 'New notice'}
      testID="notice-form"
      footer={
        review ? (
          <>
            <Button
              variant="outline"
              label="Back"
              onPress={() => setReview(false)}
              disabled={busy}
            />
            <Button
              label={label}
              onPress={() => void save()}
              disabled={busy}
              testID="notice-submit"
            />
          </>
        ) : (
          <>
            <Button variant="outline" label="Cancel" onPress={close} disabled={busy} />
            <Button
              label={editing && !sendsTexts(current) ? label : 'Review'}
              onPress={next}
              disabled={busy}
              testID="notice-next"
            />
          </>
        )
      }
    >
      {failure ? <ErrorMessage message={failure} /> : null}
      {review ? (
        reviewBody
      ) : (
        <View className="gap-4 md:flex-row md:gap-6">
          {left}
          {right}
        </View>
      )}
    </Dialog>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className="border-border gap-0.5 border-b pb-2">
      <Text size="xs" color="mutedForeground" weight="medium">
        {label}
      </Text>
      <Text size="sm" numberOfLines={4}>
        {value}
      </Text>
    </View>
  );
}
