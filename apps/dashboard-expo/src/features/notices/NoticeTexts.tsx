/**
 * "Text guardians" part of the notice writer, and the same fields in a dialog for a notice that is
 * already published. Counts come from GET /api/sms-logs/student-count (every class the school runs, with
 * section splits); cost uses the shared SMS counter against the credit balance.
 */
import { calculateSMSCount } from '@school/shared-schemas';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { plural } from '@/features/admin/errors';
import { bulkCost } from '@/features/sms/model';
import type { ClassSection, Notice, SmsStudentCount } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import {
  classPhones,
  classTexted,
  classText,
  sectionTexted,
  textedKeys,
  sectionsFor,
  sectionTags,
  smsCounterLine,
  suggestSms,
  textFailure,
  textOutcomeUnknown,
  longDay,
  recipientWhere,
  textRecipients,
  textState,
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
  texted,
  wide,
}: {
  value: TextsValue;
  onChange: (v: TextsValue) => void;
  count: SmsStudentCount | undefined;
  balance: number | null;
  error?: string;
  /** What this notice was already texted to (see `textedKeys`); tiles say so. */
  texted?: ReadonlySet<string>;
  /** Laptop writer: 48px tiles, 10px corners on the cost box. */
  wide?: boolean;
}) {
  const { classes } = useSchoolClasses();
  const cost = textsCost(value, count, balance);
  const allOn = classes.length > 0 && classes.every((c) => value.classes.includes(c));
  const setClasses = (next: number[]) =>
    onChange({
      ...value,
      classes: next,
      sections: value.sections.filter((s) => next.includes(s.class)),
    });
  return (
    <View className="gap-3.5" testID="notice-texts">
      <View className="gap-2">
        <Text weight="semibold" className="text-sm">
          Which classes
        </Text>
        <View className="-m-1 flex-row flex-wrap">
          {classes.map((c) => {
            const done = texted ? classTexted(texted, c, sectionsFor(count, c)) : 'none';
            const phones = count ? classPhones(count, c) : null;
            return (
              <ClassTile
                key={c}
                wide={wide}
                testID={`notice-text-class-${c}`}
                title={classText(c)}
                sub={
                  done === 'all'
                    ? 'Texted'
                    : done === 'some'
                      ? 'Partly texted'
                      : phones === null
                        ? ' '
                        : plural(phones, 'phone')
                }
                on={value.classes.includes(c)}
                onPress={() => setClasses(toggle(value.classes, c).sort((a, b) => a - b))}
              />
            );
          })}
          {classes.length > 1 ? (
            <ClassTile
              all
              wide={wide}
              testID="notice-text-class-all"
              title="All"
              sub={
                count
                  ? plural(
                      classes.reduce((sum, c) => sum + classPhones(count, c), 0),
                      'phone',
                    )
                  : ' '
              }
              on={allOn}
              onPress={() => setClasses(allOn ? [] : [...classes])}
            />
          ) : null}
        </View>
        <Text color="mutedForeground" className="text-[13px] leading-[18px]">
          {texted?.size
            ? 'Classes already texted are marked. Goes to the guardian numbers on file.'
            : 'Goes to the guardian numbers on file.'}
        </Text>
      </View>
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
          <View key={c} className="gap-2">
            <Text weight="semibold" className="text-sm">
              {`${classText(c)} sections`}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {names.map((s) => (
                <ToggleChip
                  key={s}
                  testID={`notice-text-section-${c}-${s}`}
                  label={`Section ${s}${texted && sectionTexted(texted, c, s) ? ' · texted' : ''}`}
                  on={on.includes(s)}
                  onPress={() => toggleSection(s)}
                />
              ))}
            </View>
          </View>
        );
      })}
      <View className="gap-1.5">
        <Text weight="semibold" className="text-sm">
          Text message
        </Text>
        <Input
          value={value.message}
          onChangeText={(message) => onChange({ ...value, message })}
          multiline
          placeholder="A short text guardians get on their phone"
          accessibilityLabel="Text message"
          testID="notice-text-message"
        />
        <Text color="mutedForeground" tabular className="text-[13px] leading-[18px]">
          {value.message
            ? smsCounterLine(value.message, smsCounter)
            : 'Keep it short: one SMS is 160 characters.'}
        </Text>
        {error ? (
          <Text size="sm" color="destructive">
            {error}
          </Text>
        ) : null}
      </View>
      {value.classes.length ? (
        <View
          testID="notice-text-cost"
          className={cn(
            'gap-1.5 border px-3.5 py-3',
            wide ? 'rounded-[10px]' : 'rounded-[12px]',
            cost.tooExpensive
              ? 'border-destructive/30 bg-destructive/5'
              : 'border-border bg-muted/50',
          )}
        >
          <CostRow label="Guardians with a phone" value={cost.withPhone.toLocaleString()} />
          <CostRow label="Credits this will use" value={cost.credits.toLocaleString()} />
          {balance !== null ? (
            <CostRow
              label={
                wide ? `Left after sending (of ${balance.toLocaleString()})` : 'Left after sending'
              }
              value={Math.max(0, balance - cost.credits).toLocaleString()}
              danger={cost.tooExpensive}
            />
          ) : null}
          {cost.tooExpensive ? (
            <Text weight="medium" color="destructive" className="text-[13px] leading-[18px]">
              Not enough credits for this. Pick fewer classes or shorten the text.
            </Text>
          ) : cost.total > cost.withPhone ? (
            <Text color="mutedForeground" className="text-[13px] leading-[18px]">
              {`${plural(cost.total - cost.withPhone, 'student')} have no guardian phone and get no text.`}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function ClassTile({
  title,
  sub,
  on,
  all,
  wide,
  onPress,
  testID,
}: {
  title: string;
  sub: string;
  on: boolean;
  all?: boolean;
  wide?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <View className="w-1/3 p-1">
      <Pressable
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={`${title}, ${sub}`}
        onPress={onPress}
        className={cn(
          'justify-center border px-2.5 py-1.5 active:opacity-80',
          wide ? 'min-h-12 rounded-[8px]' : 'min-h-[52px] rounded-[10px]',
          on
            ? 'border-primary bg-primary'
            : cn('border-control hover:bg-muted', all ? 'bg-muted' : 'bg-card'),
        )}
      >
        <Text
          weight="semibold"
          numberOfLines={1}
          color={on ? 'primaryForeground' : 'foreground'}
          className="text-sm leading-[18px]"
        >
          {title}
        </Text>
        <Text
          numberOfLines={1}
          tabular
          color={on ? 'primaryForeground' : 'mutedForeground'}
          className={cn('text-xs leading-4', on && 'opacity-80')}
        >
          {sub}
        </Text>
      </Pressable>
    </View>
  );
}

function CostRow({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text color="mutedForeground" className="flex-1 text-sm">
        {label}
      </Text>
      <Text
        weight="semibold"
        tabular
        color={danger ? 'destructive' : 'foreground'}
        className="text-sm"
      >
        {value}
      </Text>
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

/** Every text sent about a notice so far. */
function useNoticeTexted(id: number | undefined) {
  const { notices } = useApi();
  const { resolution } = useTenant();
  return useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'notice-texted', id),
    queryFn: ({ signal }) => notices.recipients(id as number, signal),
    enabled: id !== undefined,
  });
}

/** Everyone texted about a notice: student, class, phone and whether it went out. */
export function TextedDialog({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  const q = useNoticeTexted(notice?.id);
  const rows = q.data ?? [];
  const failed = rows.filter((r) => textState(r.status) === 'failed').length;
  return (
    <Dialog
      open={notice !== null}
      onClose={onClose}
      title="Texted guardians"
      description={notice?.title}
      testID="notice-texted-dialog"
      footer={<Button variant="outline" label="Close" onPress={onClose} />}
    >
      {q.isPending ? (
        <Text size="sm" color="mutedForeground">
          Loading…
        </Text>
      ) : q.isError ? (
        <Text size="sm" color="destructive">
          Couldn't load the list.
        </Text>
      ) : rows.length === 0 ? (
        <Text size="sm" color="mutedForeground">
          No list for this notice. Texts sent before lists were kept show only in SMS Management.
        </Text>
      ) : (
        <View className="gap-1">
          <Text size="xs" color="mutedForeground" tabular>
            {`${plural(rows.length, 'text')}${failed ? ` · ${failed} failed` : ''}`}
          </Text>
          {rows.map((r) => {
            const state = textState(r.status);
            return (
              <View
                key={r.id}
                className="border-border flex-row items-center gap-3 border-b py-2"
                testID="notice-texted-row"
              >
                <View className="min-w-0 flex-1">
                  <Text size="sm" weight="medium" numberOfLines={1}>
                    {r.name}
                  </Text>
                  <Text size="xs" color="mutedForeground" numberOfLines={1} tabular>
                    {[recipientWhere(r), r.phone].filter(Boolean).join(' · ')}
                  </Text>
                  {state === 'failed' && r.error ? (
                    <Text size="xs" color="destructive" numberOfLines={2}>
                      {r.error}
                    </Text>
                  ) : null}
                </View>
                <Badge
                  label={state === 'sent' ? 'Sent' : state === 'pending' ? 'Pending' : 'Failed'}
                  variant={state === 'failed' ? 'destructive' : 'outline'}
                />
              </View>
            );
          })}
        </View>
      )}
    </Dialog>
  );
}

/** Warns that this notice was texted before, so a second send is a choice, not an accident. */
function AlreadyTexted({ sms }: { sms: NonNullable<Notice['sms']> }) {
  return (
    <View
      className="mb-3 gap-0.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5"
      testID="notice-already-texted"
    >
      <Text size="sm" weight="semibold" className="text-amber-900">
        {`Already texted ${plural(sms.sent, 'guardian')} on ${longDay({ created_at: sms.at })}`}
      </Text>
      <Text size="xs" className="text-amber-900">
        {sms.failed
          ? `${sms.failed} failed; retry those from SMS Management. Sending again texts everyone a second time.`
          : 'Sending again texts them a second time.'}
      </Text>
    </View>
  );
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
  const sent = useNoticeTexted(notice?.id);
  const texted = textedKeys(sent.data ?? [], notice?.sms ?? null);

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
      toast.error(textFailure(e, "Couldn't send the texts"));
      onDone(notice.id, textOutcomeUnknown(e)); // unknown: they may have gone, so no retry banner
      setBusy(false);
      setConfirm(false);
    } finally {
      for (const k of ['notices', 'notice-texted', 'sms-balance', 'sms-logs', 'sms-usage']) {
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
      {notice?.sms ? <AlreadyTexted sms={notice.sms} /> : null}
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
          texted={texted}
        />
      )}
    </Dialog>
  );
}
