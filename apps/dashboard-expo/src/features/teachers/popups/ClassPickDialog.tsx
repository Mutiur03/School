/**
 * "Make {name} a class teacher" (mockup "Teacher form and pop-ups", board Class pick): every
 * class and section of the school in bands, each with its class teacher now (or "No class
 * teacher" in amber), one to pick, and a line on what happens: blue when the class has nobody,
 * amber when someone stops being its class teacher.
 */
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Text } from '@/components/ui/Text';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { takeOverText, type ClassChoice } from '../model';

const keyOf = (c: ClassChoice) => `${c.cls}-${c.section}`;

export function ClassPickDialog({
  open,
  teacherId,
  name,
  year,
  groups,
  busy,
  onClose,
  onPick,
}: {
  open: boolean;
  teacherId: number;
  name: string;
  year: number;
  groups: readonly { label: string; choices: ClassChoice[] }[];
  busy: boolean;
  onClose: () => void;
  onPick: (c: ClassChoice) => void;
}) {
  const phone = useBreakpoint() === 'mobile';
  const [picked, setPicked] = useState<ClassChoice | null>(null);
  useEffect(() => {
    if (open) setPicked(null);
  }, [open]);

  return (
    <Dialog
      open={open}
      onClose={() => (busy ? undefined : onClose())}
      title={`Make ${name} a class teacher`}
      description={`Session ${year}. Pick one class.`}
      size="lg"
      footerLayout="row"
      testID="teacher-class-pick"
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
            label={
              busy
                ? 'Saving…'
                : picked
                  ? `Make class teacher of ${picked.label}`
                  : 'Make class teacher'
            }
            onPress={() => picked && onPick(picked)}
            disabled={busy || !picked}
            className={phone ? 'flex-1' : undefined}
            testID="teacher-class-pick-confirm"
          />
        </>
      }
    >
      <View className="gap-3.5">
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Class"
          className="overflow-hidden rounded-[14px] border border-slate-200"
        >
          {groups.map((g) => (
            <View key={g.label}>
              <Text
                weight="semibold"
                accessibilityRole="header"
                className="border-b border-slate-200 bg-slate-50 px-3.5 pb-1.5 pt-2.5 text-xs uppercase tracking-wider text-slate-500"
              >
                {g.label}
              </Text>
              {g.choices.map((c) => {
                const on = !!picked && keyOf(picked) === keyOf(c);
                const mine = c.teacher?.id === teacherId;
                return (
                  <Pressable
                    key={keyOf(c)}
                    testID={`class-pick-${keyOf(c)}`}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on, disabled: mine }}
                    accessibilityLabel={`${c.label}, ${c.teacher ? c.teacher.name : 'no class teacher'}`}
                    disabled={mine || busy}
                    onPress={() => setPicked(c)}
                    className={cn(
                      'min-h-[52px] flex-row items-center gap-3 border-b border-slate-100 px-3.5 py-1.5',
                      on ? 'bg-slate-50' : 'bg-white',
                      mine && 'opacity-50',
                    )}
                  >
                    <View
                      className={cn(
                        'h-[22px] w-[22px] rounded-full bg-white',
                        on ? 'border-[7px] border-slate-900' : 'border-2 border-slate-400',
                      )}
                    />
                    <Text weight="medium" className="flex-1 text-[15px]">
                      {c.label}
                    </Text>
                    <Text
                      numberOfLines={1}
                      className={cn(
                        'max-w-[55%] text-[13px]',
                        c.teacher ? 'text-slate-500' : 'text-[#973c00]',
                      )}
                    >
                      {c.teacher ? c.teacher.name : 'No class teacher'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        {picked ? (
          <View
            accessibilityRole="text"
            accessibilityLiveRegion="polite"
            className={cn(
              'rounded-[14px] border px-3.5 py-3',
              picked.teacher ? 'border-[#fee685] bg-amber-50' : 'border-[#bedbff] bg-[#eff6ff]',
            )}
          >
            <Text
              className={cn(
                'text-sm leading-5',
                picked.teacher ? 'text-[#7b3306]' : 'text-[#1c398e]',
              )}
            >
              {takeOverText(picked, name)}
            </Text>
          </View>
        ) : null}
      </View>
    </Dialog>
  );
}
