/**
 * The notice writer, drawn to the "School app notices" mockup. Phones: a full-screen page of
 * white cards (the notice; who sees it; when; text guardians) with one button at the bottom,
 * then a "Ready to publish?" sheet that turns into the publishing steps. Tablets and laptops: a
 * centred dialog, two columns from a 1000px window (texts on the grey right side), with the
 * review and the steps in a small card on top. Saving runs upload → publish → texts.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { ScrollView } from '@/components/ui/ScrollView';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  CalendarClock,
  Check,
  FileText,
  Globe,
  GraduationCap,
  MessageSquare,
  TriangleAlert,
  XIcon,
  type LucideIcon,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { RadioRows } from '@/components/ui/RadioRows';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { openStoredFile } from '@/features/admin/open-file';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { pickFile } from '@/lib/files/pick-file';
import { cn } from '@/lib/utils';
import { useUploadPercent } from '@/hooks/useUploadPercent';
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
import { pdfName, ToggleChip } from './NoticeParts';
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
  const phone = useBreakpoint() === 'mobile';
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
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
            `${mutationErrorMessage(e, "The PDF didn't upload")}, so nothing was published and no texts went out. Your notice is kept here.`,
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
        `Notice published. Texts sent to ${plural(r.sent, 'guardian')}${r.failed ? `, ${plural(r.failed, 'number')} failed` : ''}.`,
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

  const texting = sendsTexts(current);
  const later = draft.when === 'later';
  const publishLabel = texting
    ? `Publish and text ${plural(cost.withPhone, 'guardian')}`
    : later
      ? 'Schedule notice'
      : editing
        ? 'Save changes'
        : 'Publish notice';
  const nextLabel =
    editing && !texting
      ? busy
        ? 'Saving…'
        : 'Save changes'
      : phone
        ? texting
          ? 'Review: publish and text'
          : later
            ? 'Review and schedule'
            : 'Review and publish'
        : 'Review';
  const pdfSize = file?.size ? ` (${fileSize(file.size)})` : '';
  const title = editing ? 'Edit notice' : 'New notice';

  function pick(f: PickedFile | null) {
    if (f && !isPdf(f)) {
      toast.error('Notice must be a PDF');
      return;
    }
    setFile(f);
    if (f) setRemovePdf(false);
    setFailure(null);
  }
  const choosePdf = () =>
    void pickFile('application/pdf,.pdf').then(
      (f) => f && pick(f),
      () => toast.error("Couldn't open the file"),
    );

  // ---- the fields -------------------------------------------------------------------------

  const pdfRow = file ? (
    <PdfRow
      name={file.name}
      sub={file.size ? fileSize(file.size) : 'PDF'}
      onReplace={choosePdf}
      onRemove={() => pick(null)}
    />
  ) : editing && draft.hasPdf && !removePdf ? (
    <PdfRow
      name={pdfName(editing)}
      sub="Current PDF"
      onOpen={() => void openStoredFile(editing.file ?? editing.download_url)}
      onReplace={choosePdf}
      onRemove={() => setRemovePdf(true)}
    />
  ) : (
    <Pressable
      accessibilityRole="button"
      onPress={choosePdf}
      testID="notice-add-pdf"
      className="border-control hover:bg-muted min-h-12 flex-row items-center justify-center gap-2 rounded-[10px] border border-dashed px-3 active:opacity-70"
    >
      <Icon icon={FileText} size={17} color="mutedForeground" />
      <Text weight="medium" className="text-sm">
        Add a PDF
      </Text>
      <Text color="mutedForeground" className="text-[13px]">
        optional
      </Text>
    </Pressable>
  );

  const noticeFields = (
    <>
      <View className="gap-1.5">
        <Label text="Title" />
        <Input
          value={draft.title}
          onChangeText={(title) => set({ title })}
          placeholder="e.g. School closed on Thursday"
          accessibilityLabel="Title"
          testID="notice-title"
        />
        <FieldError text={errors.title} />
      </View>
      <View className="gap-1.5">
        <Label text="Message" optional />
        <Input
          value={draft.body}
          onChangeText={(body) => set({ body })}
          multiline
          placeholder="Write the notice here. Add a PDF too if there is a full document."
          accessibilityLabel="Message"
          testID="notice-body"
        />
        <FieldError text={errors.content} />
      </View>
      <View className="gap-1.5">
        <Label text="PDF" optional />
        {pdfRow}
      </View>
    </>
  );

  const audienceFields = (
    <>
      <Label text="Who sees it" />
      <AudiencePick
        twoCol={!phone}
        isPublic={draft.is_public}
        onChange={(is_public) => set({ is_public })}
      />
      {!draft.is_public ? (
        <View className="flex-row flex-wrap gap-2">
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
      <FieldError text={errors.audience} />
    </>
  );

  const whenFields = (
    <>
      <Label text="When" />
      <SegmentedControl
        accessibilityLabel="When"
        fill={phone}
        className={phone ? undefined : 'self-start'}
        value={draft.when}
        onChange={(when) => set(when === 'now' ? { when, created_at: '' } : { when })}
        segments={[
          {
            value: 'now',
            label: editing && !isScheduled(editing) ? 'Keep the date' : 'Publish now',
            testID: 'notice-now',
          },
          { value: 'later', label: 'Pick a date', testID: 'notice-later' },
        ]}
      />
      {later ? (
        <>
          <SchedulePicker
            date={draft.created_at}
            time={draft.time}
            onDate={(created_at) => set({ created_at })}
            onTime={(time) => set({ time })}
            invalid={!!errors.date}
          />
          <FieldError text={errors.date} />
          <Text color="mutedForeground" className="text-[13px] leading-[18px]">
            It stays hidden from the website and the app until then. Texts can only go out with a
            notice published now.
          </Text>
        </>
      ) : null}
    </>
  );

  const textOn = draft.textOn && !later;
  const textsFields = (
    <>
      <Switch
        testID="notice-text-on"
        value={textOn}
        disabled={later}
        onChange={(on) =>
          set({
            textOn: on,
            textClasses:
              on && !draft.textClasses.length && !draft.is_public
                ? [...draft.for_classes]
                : draft.textClasses,
            textMessage:
              on && !draft.textMessage ? suggestSms(draft.title, draft.body) : draft.textMessage,
          })
        }
        label="Text guardians"
        description={
          later ? 'Only for a notice published now' : 'A short SMS so families see it today'
        }
      />
      {textOn ? (
        <View className={phone ? 'border-border border-t pt-3.5' : undefined}>
          <TextsFields
            wide={!phone}
            value={texts}
            onChange={(t) =>
              set({ textClasses: t.classes, textSections: t.sections, textMessage: t.message })
            }
            count={count.data}
            balance={balance}
            error={errors.text}
          />
        </View>
      ) : null}
    </>
  );

  // ---- review and progress ----------------------------------------------------------------

  const reviewRows = (
    <View
      testID="notice-review"
      className={cn('border-border border', phone ? 'rounded-[14px]' : 'rounded-[12px]')}
    >
      <ReviewRow
        icon={FileText}
        label="Notice"
        value={draft.title.trim()}
        sub={
          draft.body.trim() && withPdf
            ? `Message and PDF${pdfSize}`
            : withPdf
              ? `PDF only${pdfSize}`
              : 'Message only'
        }
      />
      <ReviewRow
        divider
        icon={draft.is_public ? Globe : GraduationCap}
        label="Who sees it"
        value={draft.is_public ? 'Everyone' : 'Only in the app'}
        sub={draft.is_public ? 'School website and the app' : audienceLabel(draft, classes)}
      />
      <ReviewRow
        divider
        icon={CalendarClock}
        label="When"
        value={
          later
            ? longWhen({ created_at: publishAt(draft) })
            : editing && !isScheduled(editing)
              ? 'Keep the date'
              : 'Now'
        }
        sub={later ? 'Hidden until then' : undefined}
      />
      <ReviewRow
        divider
        icon={MessageSquare}
        label="Texts"
        value={
          texting
            ? `${plural(cost.withPhone, 'guardian')} in ${draft.textClasses.map(classText).join(', ')}`
            : 'No texts'
        }
        sub={
          texting
            ? `${plural(cost.credits, 'credit')}${
                balance !== null
                  ? `, ${Math.max(0, balance - cost.credits).toLocaleString()} left after`
                  : ''
              }. Texts can't be taken back.`
            : undefined
        }
      />
    </View>
  );

  const steps: { key: Phase; label: string; done: boolean; now: boolean; pct?: number }[] = [];
  const order: Phase[] = ['upload', 'publish', 'texts'];
  const at = order.indexOf(phase);
  if (file)
    steps.push({
      key: 'upload',
      label: 'Uploading the PDF',
      done: at > 0 || (uploaded?.file === file && phase !== 'upload'),
      now: at === 0,
      pct: pct ?? undefined,
    });
  steps.push({
    key: 'publish',
    label: later ? 'Scheduling the notice' : 'Publishing the notice',
    done: at > 1,
    now: at === 1,
  });
  steps.push({
    key: 'texts',
    label: texting ? `Texting ${plural(cost.withPhone, 'guardian')}` : 'No texts to send',
    done: !texting && at > 1,
    now: at === 2,
  });

  const progress = (
    <View className="gap-3.5" testID="notice-sending">
      {steps.map((st) => (
        <View key={st.key} className="gap-2">
          <View className="flex-row items-center gap-3">
            <View
              className={cn(
                'h-[22px] w-[22px] items-center justify-center rounded-full',
                st.done
                  ? 'bg-emerald-800'
                  : st.now
                    ? 'border-primary border-2'
                    : 'border-control border-2',
              )}
            >
              {st.done ? <Icon icon={Check} size={14} rawColor="#ffffff" /> : null}
            </View>
            <Text
              weight={st.now ? 'semibold' : 'regular'}
              color={st.done || st.now ? 'foreground' : 'mutedForeground'}
              className="flex-1 text-[15px]"
            >
              {st.label}
            </Text>
            {st.now && st.key === 'upload' && st.pct !== undefined ? (
              <Text tabular color="mutedForeground" className="text-sm">
                {`${Math.round(st.pct)}%`}
              </Text>
            ) : null}
          </View>
          {st.now && st.key === 'upload' && st.pct !== undefined ? (
            <View className="bg-muted ml-[34px] h-1.5 overflow-hidden rounded-full">
              <View className="bg-primary h-full" style={{ width: `${Math.round(st.pct)}%` }} />
            </View>
          ) : null}
        </View>
      ))}
      <Text color="mutedForeground" className="text-[13px] leading-[18px]">
        {phone
          ? "You can leave this screen. It keeps going and tells you when it's done."
          : "You can close this. It keeps going and tells you when it's done."}
      </Text>
    </View>
  );

  const reviewTitle = busy ? (later ? 'Scheduling…' : 'Publishing…') : 'Ready to publish?';
  const reviewButtons = busy ? null : phone ? (
    <View className="gap-1.5">
      <Button
        size="lg"
        label={publishLabel}
        onPress={() => void save()}
        testID="notice-submit"
        className="h-[50px]"
      />
      <Button
        variant="ghost"
        label="Keep editing"
        onPress={() => setReview(false)}
        className="h-[46px]"
      />
    </View>
  ) : (
    <View className="flex-row justify-end gap-2">
      <Button
        variant="outline"
        label="Keep editing"
        onPress={() => setReview(false)}
        className="h-11"
      />
      <Button
        label={publishLabel}
        onPress={() => void save()}
        testID="notice-submit"
        className="h-11"
      />
    </View>
  );
  const reviewOpen = review || (busy && !(editing && !texting));

  const failureBox = failure ? (
    <View
      accessibilityRole="alert"
      testID="notice-failure"
      className="border-destructive/30 bg-destructive/5 flex-row items-start gap-2.5 rounded-[14px] border p-3.5"
    >
      <Icon icon={TriangleAlert} size={18} color="destructive" />
      <Text className="flex-1 text-sm leading-5 text-red-900">{failure}</Text>
      <Button
        size="sm"
        variant="outline"
        label="Retry"
        onPress={() => (check() ? setReview(true) : undefined)}
        className="border-destructive/30"
      />
    </View>
  ) : null;

  // ---- phone ------------------------------------------------------------------------------

  if (phone) {
    return (
      <AnimatedModal
        visible={open}
        onRequestClose={close}
        variant="sheet"
        fullScreen
        scrimOpacity={0}
      >
        <View
          className="bg-background flex-1"
          testID="notice-form"
          style={{ paddingTop: insets.top }}
        >
          <View className="border-border h-14 flex-row items-center gap-1 border-b px-1.5">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close without publishing"
              onPress={close}
              testID="notice-close"
              className="active:bg-muted h-11 w-11 items-center justify-center rounded-full"
            >
              <Icon icon={XIcon} size={22} />
            </Pressable>
            <Text
              weight="semibold"
              accessibilityRole="header"
              className="text-[17px] leading-[22px]"
            >
              {title}
            </Text>
          </View>
          <ScrollView
            className="bg-muted/50 flex-1"
            contentContainerClassName="gap-3 p-3.5"
            keyboardShouldPersistTaps="handled"
          >
            {failureBox}
            <FormCard>{noticeFields}</FormCard>
            <FormCard>{audienceFields}</FormCard>
            <FormCard>{whenFields}</FormCard>
            <FormCard className={later ? 'opacity-50' : undefined}>{textsFields}</FormCard>
          </ScrollView>
          <View
            className="border-border bg-card border-t px-3.5 pt-2.5"
            style={{ paddingBottom: 14 + insets.bottom }}
          >
            <Button
              size="lg"
              label={nextLabel}
              onPress={next}
              disabled={busy}
              testID="notice-next"
              className="h-[50px]"
            />
          </View>
          {reviewOpen ? (
            <View className="absolute inset-0 justify-end">
              <Pressable
                accessibilityLabel="Keep editing"
                onPress={() => !busy && setReview(false)}
                className="absolute inset-0"
                style={{ backgroundColor: 'rgba(2, 6, 23, 0.45)' }}
              />
              <View
                className="bg-card gap-4 rounded-t-[20px] px-4 pt-2"
                style={{ paddingBottom: 18 + insets.bottom }}
              >
                <View className="bg-control h-1 w-10 self-center rounded-full" />
                <Text
                  weight="semibold"
                  accessibilityRole="header"
                  className="text-xl leading-[26px]"
                >
                  {reviewTitle}
                </Text>
                {busy ? progress : reviewRows}
                {reviewButtons}
              </View>
            </View>
          ) : null}
        </View>
      </AnimatedModal>
    );
  }

  // ---- tablet and laptop ------------------------------------------------------------------

  const twoCol = winW >= 1000;
  const cardW = twoCol ? Math.min(980, winW - 96) : winW - 64;
  const cardH = winH - (twoCol ? 96 : 80);
  return (
    <AnimatedModal visible={open} onRequestClose={close} variant="center" scrimOpacity={0.45}>
      <View className="flex-1 items-center" style={{ paddingTop: twoCol ? 48 : 40 }}>
        <Pressable accessibilityLabel="Close" onPress={close} className="absolute inset-0" />
        <View
          testID="notice-form"
          className="bg-card overflow-hidden rounded-[16px]"
          style={{
            width: cardW,
            maxHeight: cardH,
            boxShadow: '0 24px 60px -12px rgba(2, 6, 23, 0.45)',
          }}
        >
          <View className="border-border flex-row items-center gap-3 border-b py-4 pl-6 pr-4">
            <Text
              weight="semibold"
              accessibilityRole="header"
              className="flex-1 text-[19px] leading-6"
            >
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close without publishing"
              onPress={close}
              testID="notice-close"
              className="hover:bg-muted h-10 w-10 items-center justify-center rounded-[10px]"
            >
              <Icon icon={XIcon} size={20} />
            </Pressable>
          </View>
          <ScrollView className="shrink" keyboardShouldPersistTaps="handled">
            <View className={twoCol ? 'flex-row' : undefined}>
              <View className={cn('gap-[18px] px-6 pb-6 pt-5', twoCol && 'flex-[1.25]')}>
                {failureBox}
                {noticeFields}
                <View className="gap-2">{audienceFields}</View>
                <View className="gap-2">{whenFields}</View>
              </View>
              <View
                className={cn(
                  'bg-muted/50 border-border gap-4 px-6 pb-6 pt-5',
                  twoCol ? 'flex-1 border-l' : 'border-t',
                )}
              >
                <View className={later ? 'gap-4 opacity-50' : 'gap-4'}>{textsFields}</View>
              </View>
            </View>
          </ScrollView>
          <View className="border-border flex-row items-center gap-2 border-t px-6 py-3.5">
            <Text color="mutedForeground" tabular className="flex-1 text-[13px]">
              {texting
                ? `${plural(cost.withPhone, 'text')}, ${plural(cost.credits, 'credit')}`
                : 'No texts will go out'}
            </Text>
            <Button
              variant="outline"
              label="Cancel"
              onPress={close}
              disabled={busy}
              className="h-[42px]"
            />
            <Button
              label={nextLabel}
              onPress={next}
              disabled={busy}
              testID="notice-next"
              className="h-[42px]"
            />
          </View>
        </View>
        {reviewOpen ? (
          <View className="absolute inset-0 items-center justify-center p-6">
            <Pressable
              accessibilityLabel="Keep editing"
              onPress={() => !busy && setReview(false)}
              className="absolute inset-0"
              style={{ backgroundColor: 'rgba(2, 6, 23, 0.45)' }}
            />
            <View
              className="bg-card w-full max-w-[480px] gap-4 rounded-[16px] p-6"
              style={{ boxShadow: '0 24px 60px -12px rgba(2, 6, 23, 0.45)' }}
            >
              <Text weight="semibold" accessibilityRole="header" className="text-xl leading-[26px]">
                {reviewTitle}
              </Text>
              {busy ? progress : reviewRows}
              {reviewButtons}
            </View>
          </View>
        ) : null}
      </View>
    </AnimatedModal>
  );
}

const fileSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

function Label({ text, optional }: { text: string; optional?: boolean }) {
  return (
    <Text weight="semibold" className="text-sm">
      {text}
      {optional ? (
        <Text weight="regular" color="mutedForeground" className="text-sm">
          {' '}
          (optional)
        </Text>
      ) : null}
    </Text>
  );
}

function FieldError({ text }: { text?: string }) {
  return text ? (
    <Text color="destructive" className="text-[13px] leading-[18px]">
      {text}
    </Text>
  ) : null;
}

function FormCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <View className={cn('border-border bg-card gap-3 rounded-[14px] border p-3.5', className)}>
      {children}
    </View>
  );
}

function PdfRow({
  name,
  sub,
  onOpen,
  onReplace,
  onRemove,
}: {
  name: string;
  sub: string;
  onOpen?: () => void;
  onReplace: () => void;
  onRemove: () => void;
}) {
  return (
    <View
      className="border-border flex-row items-center gap-3 rounded-[10px] border p-2.5"
      testID="notice-pdf"
    >
      <Pressable
        accessibilityRole={onOpen ? 'link' : undefined}
        accessibilityLabel={onOpen ? `Open ${name}` : undefined}
        disabled={!onOpen}
        onPress={onOpen}
        className="min-w-0 flex-1 flex-row items-center gap-3"
      >
        <View className="h-10 w-[34px] items-center justify-center rounded-[6px] bg-red-100">
          <Text weight="bold" className="text-[10px] text-red-700">
            PDF
          </Text>
        </View>
        <View className="min-w-0 flex-1">
          <Text weight="medium" numberOfLines={1} className="text-sm">
            {name}
          </Text>
          <Text color="mutedForeground" className="text-xs">
            {sub}
          </Text>
        </View>
      </Pressable>
      <Button
        size="sm"
        variant="outline"
        label="Replace"
        onPress={onReplace}
        testID="notice-replace-pdf"
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Remove the PDF"
        onPress={onRemove}
        testID="notice-remove-pdf"
        className="hover:bg-muted h-9 w-9 items-center justify-center rounded-[10px]"
      >
        <Icon icon={XIcon} size={18} color="mutedForeground" />
      </Pressable>
    </View>
  );
}

function AudiencePick({
  isPublic,
  onChange,
  twoCol,
}: {
  isPublic: boolean;
  onChange: (isPublic: boolean) => void;
  twoCol: boolean;
}) {
  const options = [
    {
      value: 'public' as const,
      label: 'Everyone',
      description: 'School website and the app',
      testID: 'notice-public',
    },
    {
      value: 'app' as const,
      label: 'Only in the app',
      description: 'Pick classes or teachers. Not on the website',
      testID: 'notice-app-only',
    },
  ];
  if (!twoCol)
    return (
      <RadioRows
        accessibilityLabel="Who sees it"
        options={options}
        value={isPublic ? 'public' : 'app'}
        onChange={(v) => onChange(v === 'public')}
      />
    );
  return (
    <View
      className="flex-row gap-2"
      accessibilityRole="radiogroup"
      accessibilityLabel="Who sees it"
    >
      {options.map((o) => {
        const on = (o.value === 'public') === isPublic;
        return (
          <Pressable
            key={o.value}
            testID={o.testID}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value === 'public')}
            className={cn(
              'flex-1 flex-row items-start gap-2.5 rounded-[10px] px-3 py-2.5',
              on
                ? 'border-primary bg-muted/50 border-[1.5px]'
                : 'border-border bg-card hover:bg-muted/40 border',
            )}
          >
            <View
              className={cn(
                'mt-0.5 h-[18px] w-[18px] items-center justify-center rounded-full border-2',
                on ? 'border-primary' : 'border-control',
              )}
            >
              {on ? <View className="bg-primary h-2 w-2 rounded-full" /> : null}
            </View>
            <View className="min-w-0 flex-1">
              <Text weight="semibold" className="text-sm">
                {o.label}
              </Text>
              <Text color="mutedForeground" className="text-[13px] leading-[17px]">
                {o.description}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function ReviewRow({
  icon,
  label,
  value,
  sub,
  divider,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  sub?: string;
  divider?: boolean;
}) {
  return (
    <View
      className={cn('flex-row items-start gap-3 px-3.5 py-3', divider && 'border-border border-t')}
    >
      <Icon icon={icon} size={18} color="mutedForeground" />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text weight="semibold" color="mutedForeground" className="text-xs">
          {label}
        </Text>
        <Text weight="medium" numberOfLines={3} className="text-[15px] leading-5">
          {value}
        </Text>
        {sub ? (
          <Text color="mutedForeground" className="text-[13px] leading-[17px]">
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
