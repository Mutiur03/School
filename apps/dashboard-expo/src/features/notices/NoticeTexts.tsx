/**
 * "Text guardians" part of the notice writer, and the same fields in a dialog for a notice that is
 * already published. Counts come from GET /api/sms-logs/student-count (every class the school runs, with
 * section splits); cost uses the shared SMS counter against the credit balance.
 */
import { calculateSMSCount } from '@school/shared-schemas';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { bulkCost } from '@/features/sms/model';
import type { ClassSection, Notice, SmsStudentCount } from '@/lib/api';
import { useApi } from '@/session/ApiProvider';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import {
  classPhones,
  classText,
  costLine,
  sectionsFor,
  sectionTags,
  smsCounterLine,
  suggestSms,
  textRecipients,
} from './model';
import { ToggleChip } from './NoticeParts';

export const smsCounter = calculateSMSCount;

/** Counts for every class once; chips and totals are worked out on the device. */
export function useTextCounts(enabled: boolean) {
  const { sms } = useApi();
  const { resolution } = useTenant();
  const { classes } = useSchoolClasses();
  const count = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-student-count', 'notices', classes.join()),
    queryFn: ({ signal }) => sms.studentCount(classes, signal),
    enabled: enabled && classes.length > 0,
    staleTime: 60_000,
  });
  const balance = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-balance'),
    queryFn: ({ signal }) => sms.balance(signal),
    enabled,
    staleTime: 60_000,
  });
  return { count, balance: balance.data?.estimatedSms ?? null };
}

export interface TextsValue {
  classes: number[];
  sections: ClassSection[];
  message: string;
}

/** What a send would cost and whether it can go. */
export function textsCost(
  v: TextsValue,
  count: SmsStudentCount | undefined,
  balance: number | null,
) {
  const people = textRecipients(count, v.classes, v.sections);
  const cost = bulkCost(people.withPhone, v.message.trim(), smsCounter, balance);
  return { ...people, ...cost };
}

const toggle = <T,>(list: readonly T[], v: T) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

export function TextsFields({
  value,
  onChange,
  count,
  balance,
  error,
}: {
  value: TextsValue;
  onChange: (v: TextsValue) => void;
  count: SmsStudentCount | undefined;
  balance: number | null;
  error?: string;
}) {
  const { classes } = useSchoolClasses();
  const cost = textsCost(value, count, balance);
  return (
    <View className="gap-3" testID="notice-texts">
      <Field label="Classes">
        <View className="flex-row flex-wrap gap-2">
          {classes.map((c) => (
            <ToggleChip
              key={c}
              testID={`notice-text-class-${c}`}
              label={count ? `${classText(c)} · ${classPhones(count, c)}` : classText(c)}
              on={value.classes.includes(c)}
              onPress={() => {
                const classes = toggle(value.classes, c).sort((a, b) => a - b);
                onChange({
                  ...value,
                  classes,
                  sections: value.sections.filter((s) => classes.includes(s.class)),
                });
              }}
            />
          ))}
        </View>
      </Field>
      {value.classes.map((c) => {
        const names = sectionsFor(count, c);
        if (names.length < 2) return null;
        // No entries means every section, so show them all ticked; unticking leaves one out.
        const picked = value.sections.filter((s) => s.class === c).map((s) => s.section);
        const on = picked.length ? picked : names;
        const toggleSection = (s: string) => {
          const next = on.includes(s) ? on.filter((x) => x !== s) : [...on, s];
          if (!next.length) return; // at least one section stays
          const rest = value.sections.filter((x) => x.class !== c);
          onChange({
            ...value,
            sections:
              next.length === names.length
                ? rest
                : [...rest, ...next.map((section) => ({ class: c, section }))],
          });
        };
        return (
          <Field
            key={c}
            label={`${classText(c)} sections`}
            hint="Untick a section to leave it out."
          >
            <View className="flex-row flex-wrap gap-2">
              {names.map((s) => (
                <ToggleChip
                  key={s}
                  testID={`notice-text-section-${c}-${s}`}
                  label={`Section ${s}`}
                  on={on.includes(s)}
                  onPress={() => toggleSection(s)}
                />
              ))}
            </View>
          </Field>
        );
      })}
      <Field label="Text message" error={error}>
        <Input
          value={value.message}
          onChangeText={(message) => onChange({ ...value, message })}
          multiline
          placeholder="A short text guardians get on their phone"
          accessibilityLabel="Text message"
          testID="notice-text-message"
        />
      </Field>
      <View className="gap-0.5">
        {value.message ? (
          <Text size="xs" color="mutedForeground" tabular>
            {smsCounterLine(value.message, smsCounter)}
          </Text>
        ) : null}
        {value.classes.length ? (
          <Text
            size="xs"
            weight="medium"
            color={cost.tooExpensive ? 'destructive' : 'foreground'}
            tabular
            testID="notice-text-cost"
          >
            {cost.tooExpensive
              ? `Not enough credits: ${cost.credits.toLocaleString()} needed, ${balance?.toLocaleString()} left`
              : costLine(cost.withPhone, cost.credits, balance)}
          </Text>
        ) : null}
        {value.classes.length && cost.total > cost.withPhone ? (
          <Text size="xs" color="mutedForeground">
            {`${plural(cost.total - cost.withPhone, 'student')} have no guardian phone and get no text.`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function textsError(v: TextsValue, cost: ReturnType<typeof textsCost>) {
  if (!v.classes.length) return 'Pick at least one class';
  if (!v.message.trim()) return 'Write the text message';
  if (cost.withPhone === 0) return 'No guardian phone numbers in these classes';
  if (cost.tooExpensive) return 'Not enough SMS credits';
  return undefined;
}

/** Text guardians about a notice that is already out (also the retry after a failed send). */
export function TextGuardiansDialog({
  notice,
  onClose,
  onDone,
}: {
  notice: Notice | null;
  onClose: () => void;
  onDone: (id: number, ok: boolean) => void;
}) {
  const { notices } = useApi();
  const { resolution } = useTenant();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { count, balance } = useTextCounts(notice !== null);
  const [value, setValue] = useState<TextsValue | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const v = value ?? {
    classes: notice?.is_public ? [] : [...(notice?.for_classes ?? [])],
    sections: [],
    message: notice ? suggestSms(notice.title, notice.body ?? '') : '',
  };
  const cost = textsCost(v, count.data, balance);

  const close = () => {
    if (busy) return;
    setValue(null);
    setConfirm(false);
    setError(undefined);
    onClose();
  };
  const send = async () => {
    if (!notice) return;
    setBusy(true);
    try {
      const r = await notices.text(notice.id, v);
      toast.success(
        r.failed
          ? `Texted ${plural(r.sent, 'guardian')}; ${r.failed} failed`
          : `Texted ${plural(r.sent, 'guardian')}`,
      );
      onDone(notice.id, true);
      setBusy(false);
      setValue(null);
      setConfirm(false);
      onClose();
    } catch (e) {
      toast.error(mutationErrorMessage(e, "Couldn't send the texts"));
      onDone(notice.id, false);
      setBusy(false);
      setConfirm(false);
    } finally {
      for (const k of ['notices', 'sms-balance', 'sms-logs', 'sms-usage']) {
        void queryClient.invalidateQueries({ queryKey: privateQueryKey(resolution.tenantKey, k) });
      }
    }
  };
  const next = () => {
    const e = textsError(v, cost);
    setError(e);
    if (!e) setConfirm(true);
  };

  return (
    <Dialog
      open={notice !== null}
      onClose={close}
      title={confirm ? 'Send these texts?' : 'Text guardians'}
      description={notice?.title}
      testID="notice-text-dialog"
      footer={
        confirm ? (
          <>
            <Button
              variant="outline"
              label="Back"
              onPress={() => setConfirm(false)}
              disabled={busy}
            />
            <Button
              label={busy ? 'Sending…' : `Text ${plural(cost.withPhone, 'guardian')}`}
              onPress={() => void send()}
              disabled={busy}
              testID="notice-text-send"
            />
          </>
        ) : (
          <>
            <Button variant="outline" label="Cancel" onPress={close} />
            <Button label="Review" onPress={next} testID="notice-text-review" />
          </>
        )
      }
    >
      {confirm ? (
        <View className="gap-2">
          <Text size="sm">
            {`${plural(cost.withPhone, 'guardian')} in ${v.classes.map(classText).join(', ')}${
              v.sections.length ? ` (${sectionTags(v.sections)})` : ''
            } get this text. It uses ${plural(cost.credits, 'credit')}.`}
          </Text>
          <View className="bg-muted rounded-lg p-3">
            <Text size="sm" selectable>
              {v.message.trim()}
            </Text>
          </View>
          <Text size="xs" color="mutedForeground">
            Texts can't be taken back once sent.
          </Text>
        </View>
      ) : (
        <TextsFields
          value={v}
          onChange={setValue}
          count={count.data}
          balance={balance}
          error={error}
        />
      )}
    </Dialog>
  );
}
