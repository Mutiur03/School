/**
 * "Set 4th subject for a class" (mockup "Student form and pop-ups", boards 4th subject and No
 * optional subjects). Class chips (Nine to Twelve, the ones the school has), group chips with
 * how many students each has, then one box of round options: each optional subject with "31 of
 * 48 have it now", plus "No 4th subject". A blue line says what will change before the button,
 * which names the count ("Set for 48 students"). One step: no second confirm.
 * Counts: GET /api/marks/fourth-subjects/counts. Set: PATCH /api/marks/fourth-subjects.
 */
import { VALID_GROUPS } from '@school/shared-schemas';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Text } from '@/components/ui/Text';
import { fourthSubjectChoices } from '@/features/students/fourth-subject';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { Subject } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { shortClass } from '../list/model';
import { fourthPreview, groupNumbers, noSubjectsText, setLabel, subjectHint } from './model';
import { ChoiceChips, Labeled } from './parts';

const NONE = -1;

export function FourthSubjectDialog({
  open,
  onClose,
  year,
  classes,
  initialClass,
  initialGroup,
  subjects,
  busy,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  year: number;
  /** The school's classes that study in groups (9–12). */
  classes: readonly number[];
  initialClass: number | null;
  initialGroup: string | null;
  subjects: readonly Subject[];
  busy: boolean;
  onApply: (v: { cls: number; group: string; subjectId: number | null }) => void;
}) {
  const { students } = useApi();
  const { resolution } = useTenant();
  const phone = useBreakpoint() === 'mobile';
  const [cls, setCls] = useState<number | null>(null);
  const [group, setGroup] = useState<string>(VALID_GROUPS[0]);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setCls(
      initialClass !== null && classes.includes(initialClass) ? initialClass : (classes[0] ?? null),
    );
    setGroup(
      initialGroup && (VALID_GROUPS as readonly string[]).includes(initialGroup)
        ? initialGroup
        : VALID_GROUPS[0],
    );
    setPicked(null);
    // Not on `classes`: it is a new array on every render of the page behind.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when opened
  }, [open, initialClass, initialGroup]);

  const countsQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'students', 'fourth-counts', { cls, year }),
    queryFn: ({ signal }) => students.fourthSubjectCounts(cls ?? 0, year, signal),
    enabled: open && cls !== null,
    staleTime: 15_000,
  });
  const counts = useMemo(() => countsQ.data ?? [], [countsQ.data]);
  const choices = cls !== null ? fourthSubjectChoices(subjects, cls, group, year) : [];
  const { total } = groupNumbers(counts, group);
  const have =
    picked === null ? 0 : groupNumbers(counts, group, picked === NONE ? null : picked).have;
  const pickedName = picked === NONE ? null : (choices.find((c) => c.id === picked)?.name ?? null);
  const loading = countsQ.isPending && cls !== null;

  const options = choices.length
    ? [
        ...choices.map((c) => ({
          id: c.id,
          label: c.name,
          hint: subjectHint(groupNumbers(counts, group, c.id).have, total),
        })),
        { id: NONE, label: 'No 4th subject', hint: 'Clears it for everyone in the group' },
      ]
    : [];

  return (
    <Dialog
      open={open}
      onClose={() => (busy ? undefined : onClose())}
      title="Set 4th subject for a class"
      description={`Session ${year}. Changes every student in the class and group you pick.`}
      footerLayout="row"
      testID="bulk-fourth-dialog"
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
            label={busy ? 'Setting…' : setLabel(total, picked !== null)}
            disabled={picked === null || busy || total === 0 || cls === null}
            onPress={() =>
              cls !== null &&
              picked !== null &&
              onApply({ cls, group, subjectId: picked === NONE ? null : picked })
            }
            className={phone ? 'flex-1' : undefined}
            testID="bulk-fourth-apply"
          />
        </>
      }
    >
      <View className="gap-5">
        <Labeled label="Class">
          <ChoiceChips
            label="Class"
            options={classes.map((c) => ({ value: c, label: `Class ${shortClass(c)}` }))}
            value={cls}
            onChange={(c) => {
              setCls(c);
              setPicked(null);
            }}
            testID="bulk-fourth-class"
          />
        </Labeled>
        <Labeled label="Group">
          <ChoiceChips
            label="Group"
            options={VALID_GROUPS.map((g) => ({
              value: g,
              label: g,
              count: countsQ.data ? groupNumbers(counts, g).total : undefined,
            }))}
            value={group}
            onChange={(g) => {
              setGroup(g);
              setPicked(null);
            }}
            testID="bulk-fourth-group"
          />
        </Labeled>

        {cls === null ? null : loading ? (
          <ActivityIndicator className="py-6" />
        ) : !options.length ? (
          <View className="rounded-[14px] border border-slate-200 bg-slate-50 p-3.5">
            <Text className="text-sm leading-5 text-slate-700">
              {noSubjectsText(cls, group, year)}
            </Text>
          </View>
        ) : (
          <Labeled label="4th subject">
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="4th subject"
              className="overflow-hidden rounded-[14px] border border-slate-200"
            >
              {options.map((o, i) => {
                const on = picked === o.id;
                return (
                  <Pressable
                    key={o.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    onPress={() => setPicked(o.id)}
                    testID={`bulk-fourth-subject-${o.id === NONE ? 'none' : o.id}`}
                    className={cn(
                      'min-h-[52px] flex-row items-center gap-3 px-3.5 py-2',
                      i > 0 && 'border-t border-slate-100',
                      on ? 'bg-slate-50' : 'bg-white',
                    )}
                  >
                    <View
                      className={cn(
                        'h-[22px] w-[22px] rounded-full bg-white',
                        on ? 'border-[7px] border-slate-900' : 'border-2 border-slate-400',
                      )}
                    />
                    <View className="min-w-0 flex-1">
                      <Text weight="medium" className="text-[15px] leading-5">
                        {o.label}
                      </Text>
                      <Text className="text-[13px] leading-[18px] text-slate-500">{o.hint}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </Labeled>
        )}

        {picked !== null && cls !== null ? (
          <View className="rounded-[14px] border border-[#bedbff] bg-[#eff6ff] px-3.5 py-3">
            <Text className="text-sm leading-5 text-[#1c398e]">
              {fourthPreview({ cls, group, total, subject: pickedName, have })}
            </Text>
          </View>
        ) : null}
      </View>
    </Dialog>
  );
}
