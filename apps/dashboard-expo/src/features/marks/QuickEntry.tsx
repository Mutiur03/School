/**
 * One by one entry on a phone (mockup row "One by one entry"): one student at a time, a big
 * number pad, the boxes of the subject's parts, and a Next button that says where it goes.
 * Marks typed here are the list's draft, so ✕ keeps them on the list with the save bar; "Save N"
 * in the header saves part way. Order of the boxes and the notes are in ./quick.ts.
 */
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Icon } from '@/components/ui/Icon';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  XIcon,
} from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import type { MarksV } from './MarksEntryScreen';
import { DarkToast, INK, MUTED, RED, Spinner } from './parts';
import {
  back,
  fieldOver,
  goNext,
  nextLabel,
  pressKey,
  quickNote,
  quickStart,
  skip,
  type QuickContext,
  type QuickOrder,
  type QuickState,
} from './quick';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', '⌫'] as const;

const NOTE = {
  info: { bg: '#f8fafc', border: '#e2e8f0', fg: '#475569', icon: Info },
  over: { bg: '#fef2f2', border: '#ffc9c9', fg: RED, icon: AlertTriangle },
  warn: { bg: '#fffbeb', border: '#fee685', fg: '#7b3306', icon: AlertTriangle },
} as const;

export function QuickEntry({ v }: { v: MarksV }) {
  const insets = useSafeAreaInsets();
  const rows = v.allRows;
  const cols = v.cols;
  const [s, setS] = useState<QuickState>(() =>
    quickStart(Math.min(v.quick.start, Math.max(0, rows.length - 1))),
  );
  const index = Math.min(s.index, Math.max(0, rows.length - 1));
  const row = rows[index];
  const ctx: QuickContext = useMemo(
    () => ({ cols, count: rows.length, texts: row?.texts ?? [] }),
    [cols, rows.length, row?.texts],
  );
  if (!row || !v.subject) return null;

  const N = rows.length;
  const over = fieldOver(ctx, s.field);
  const note = quickNote({ ...s, index }, ctx, {
    roll: row.roll,
    first: rows[0]!.roll,
    last: rows[N - 1]!.roll,
  });
  const N_ = NOTE[note.tone];
  const subject = v.subject;
  const totalFull = subject.full_mark;
  const press = (key: string) => {
    v.setCell(row.studentId, s.field, pressKey(row.texts[s.field] ?? '', key));
    if (s.warned) setS((x) => ({ ...x, warned: false }));
  };
  const setOrder = (order: QuickOrder) => setS((x) => ({ ...x, order, field: 0, warned: false }));
  const saveLabel = v.saving ? 'Saving…' : v.unsaved > 0 ? `Save ${v.unsaved}` : 'Saved';
  const canSave = v.unsaved > 0 && !v.saving && !over;
  const meta = [
    row.tags.split(' · ')[0] && subject.group ? row.tags.split(' · ')[0] : '',
    row.tone === 'empty'
      ? 'no marks yet'
      : row.tone === 'saved'
        ? 'has saved marks, you can change them'
        : 'changed, not saved yet',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <AnimatedModal
      visible
      variant="sheet"
      fullScreen
      scrimOpacity={0}
      onRequestClose={v.closeQuick}
    >
      <View
        testID="marks-quick"
        accessibilityViewIsModal
        className="flex-1 bg-white"
        style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      >
        {/* Header */}
        <View className="h-14 flex-row items-center gap-2 border-b border-slate-200 pl-1 pr-3">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to the list"
            onPress={v.closeQuick}
            className="h-11 w-11 items-center justify-center rounded-[12px] active:bg-slate-100"
            testID="marks-quick-close"
          >
            <Icon icon={XIcon} size={22} rawColor={INK} />
          </Pressable>
          <View className="min-w-0 flex-1">
            <Text weight="semibold" numberOfLines={1} className="text-[17px] leading-[22px]">
              {subject.name}
            </Text>
            <Text numberOfLines={1} className="text-xs text-slate-500">
              {`${v.classShort} · Roll ${row.roll} · ${index + 1} of ${N}`}
            </Text>
          </View>
          <Pressable
            testID="marks-quick-save"
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave, busy: v.saving }}
            disabled={!canSave}
            onPress={() => v.save()}
            className={cn(
              'min-h-10 flex-row items-center gap-1.5 rounded-[10px] border px-3',
              v.unsaved > 0 ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
              over && 'opacity-45',
            )}
          >
            {v.saving ? <Spinner /> : null}
            <Text
              weight="semibold"
              className="text-sm"
              style={{ color: v.unsaved > 0 ? '#ffffff' : MUTED }}
            >
              {saveLabel}
            </Text>
          </Pressable>
        </View>
        <View className="h-1 bg-slate-200">
          <View className="h-1 bg-[#2563eb]" style={{ width: `${((index + 1) / N) * 100}%` }} />
        </View>

        {s.done ? (
          <View className="flex-1 items-center justify-center gap-3 px-6">
            <View className="h-16 w-16 items-center justify-center rounded-full bg-[#ecfdf5]">
              <Icon icon={Check} size={30} rawColor="#047857" />
            </View>
            <Text weight="semibold" accessibilityRole="header" className="text-center text-xl">
              You reached the last roll
            </Text>
            <Text className="text-center text-[15px] leading-[21px] text-slate-600">
              {`${v.counts.entered} of ${N} students have ${subject.name} marks.`}
              {v.unsaved > 0
                ? ` ${v.unsaved} ${v.unsaved === 1 ? 'is' : 'are'} new or changed and not saved yet.`
                : ' All of them are saved.'}
            </Text>
            <View className="mt-3 w-full gap-2">
              {v.unsaved > 0 ? (
                <Pressable
                  testID="marks-quick-done-save"
                  accessibilityRole="button"
                  disabled={v.saving}
                  onPress={() => v.save()}
                  className="min-h-14 flex-row items-center justify-center gap-2 rounded-[12px] bg-slate-900 active:opacity-80"
                >
                  {v.saving ? <Spinner /> : null}
                  <Text weight="semibold" className="text-base text-white">
                    {v.saving
                      ? 'Saving…'
                      : `Save marks for ${v.unsaved} student${v.unsaved === 1 ? '' : 's'}`}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={v.closeQuick}
                className="min-h-[52px] items-center justify-center rounded-[12px] border border-slate-300 bg-white active:bg-slate-50"
              >
                <Text weight="semibold" className="text-[15px]">
                  Check the list first
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            {cols.length > 1 ? (
              <View className="flex-row items-center gap-2 px-3 pt-3">
                <Text weight="semibold" className="w-[46px] text-[13px] text-slate-500">
                  Order
                </Text>
                <View accessibilityRole="radiogroup" className="flex-1 flex-row gap-2">
                  {(
                    [
                      ['student', 'Student by student'],
                      ['type', 'One type at a time'],
                    ] as const
                  ).map(([key, text]) => {
                    const on = s.order === key;
                    return (
                      <Pressable
                        key={key}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        onPress={() => setOrder(key)}
                        className={cn(
                          'min-h-10 flex-1 items-center justify-center rounded-[10px] border px-1',
                          on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
                        )}
                      >
                        <Text
                          weight="semibold"
                          numberOfLines={1}
                          className={cn('text-[13px]', on ? 'text-white' : 'text-slate-900')}
                        >
                          {text}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* Student */}
            <View className="flex-row items-center gap-2 px-3 pb-2 pt-3">
              <StepButton
                side="left"
                disabled={index === 0 || over}
                onPress={() => setS((x) => back({ ...x, index }, ctx))}
              />
              <View className="min-w-0 flex-1 items-center">
                <Text className="text-[13px] text-slate-500">Roll {row.roll}</Text>
                <Text
                  weight="bold"
                  numberOfLines={1}
                  accessibilityRole="header"
                  className="text-xl leading-[26px]"
                >
                  {row.name}
                </Text>
                <Text numberOfLines={1} className="text-xs text-slate-500">
                  {meta}
                </Text>
              </View>
              <StepButton
                side="right"
                disabled={over}
                onPress={() => setS((x) => skip({ ...x, index }, ctx))}
              />
            </View>

            {/* Boxes */}
            <View className="flex-row gap-2 px-4 pt-2">
              {cols.map((c, i) => {
                const text = row.texts[i] ?? '';
                const isOver = i in row.over;
                const warn = s.warned && text === '' && ctx.texts.findIndex((t) => t === '') === i;
                const active = s.field === i;
                return (
                  <Pressable
                    key={c.field}
                    testID={`marks-quick-box-${c.field}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${c.label} out of ${c.max}: ${text || 'empty'}`}
                    onPress={() => setS((x) => ({ ...x, field: i }))}
                    className="min-h-[84px] flex-1 items-center justify-center rounded-[14px]"
                    style={{
                      borderWidth: isOver || warn || active ? 2 : 1,
                      borderColor: isOver ? RED : warn ? '#fee685' : active ? INK : '#cbd5e1',
                      backgroundColor: isOver
                        ? '#fef2f2'
                        : warn
                          ? '#fffbeb'
                          : active
                            ? '#ffffff'
                            : '#f8fafc',
                    }}
                  >
                    <Text
                      weight="semibold"
                      className="text-[13px]"
                      style={{ color: isOver ? RED : warn ? '#7b3306' : MUTED }}
                    >
                      {c.label === 'Marks' ? `/${c.max}` : `${c.label} /${c.max}`}
                    </Text>
                    <Text
                      weight="bold"
                      tabular
                      className="text-[30px] leading-[38px]"
                      style={{ color: text === '' ? '#94a3b8' : isOver ? RED : INK }}
                    >
                      {text === '' ? '—' : text}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text weight="semibold" tabular className="px-5 pt-0.5 text-right text-sm">
              {`Total ${row.total === '—' ? '—' : row.total}/${totalFull}`}
            </Text>

            <View
              accessibilityLiveRegion="polite"
              className="mx-4 mt-2 flex-row gap-2 rounded-[12px] border px-3 py-2.5"
              style={{ backgroundColor: N_.bg, borderColor: N_.border }}
            >
              <View className="mt-0.5">
                <Icon icon={N_.icon} size={16} rawColor={N_.fg} />
              </View>
              <Text className="flex-1 text-sm leading-5" style={{ color: N_.fg }}>
                {note.text}
              </Text>
            </View>

            <View className="flex-1" />

            {/* Keypad */}
            <View className="flex-row flex-wrap gap-2 px-3 py-2">
              {KEYS.map((k) => (
                <Pressable
                  key={k}
                  testID={`marks-key-${k === '⌫' ? 'del' : k}`}
                  accessibilityRole="button"
                  accessibilityLabel={k === '⌫' ? 'Delete' : k}
                  onPress={() => press(k)}
                  className="min-h-14 items-center justify-center rounded-[12px] bg-slate-100 active:bg-slate-200"
                  style={{ width: '31.5%', flexGrow: 1 }}
                >
                  <Text weight="semibold" className={k.length > 1 ? 'text-[15px]' : 'text-[22px]'}>
                    {k}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View className="flex-row gap-2 px-3 pb-4 pt-1">
              <Pressable
                testID="marks-quick-skip"
                accessibilityRole="button"
                disabled={over}
                onPress={() => setS((x) => skip({ ...x, index }, ctx))}
                className={cn(
                  'min-h-14 items-center justify-center rounded-[12px] border border-slate-300 bg-white px-4',
                  over && 'opacity-45',
                )}
              >
                <Text weight="semibold" className="text-[15px]">
                  Skip roll
                </Text>
              </Pressable>
              <Pressable
                testID="marks-quick-next"
                accessibilityRole="button"
                accessibilityState={{ disabled: over }}
                disabled={over}
                onPress={() => setS((x) => goNext({ ...x, index }, ctx))}
                className="min-h-14 flex-1 items-center justify-center rounded-[12px] px-3"
                style={{ backgroundColor: over ? MUTED : INK, opacity: over ? 0.45 : 1 }}
              >
                <Text weight="semibold" numberOfLines={1} className="text-base text-white">
                  {nextLabel({ ...s, index }, ctx, (i) => rows[i]?.roll ?? 0)}
                </Text>
              </Pressable>
            </View>
          </>
        )}

        {v.toast ? (
          <View
            pointerEvents="none"
            className="absolute inset-x-3"
            style={{ top: insets.top + 68 }}
          >
            <DarkToast text={v.toast} />
          </View>
        ) : null}
        {v.popups}
      </View>
    </AnimatedModal>
  );
}

function StepButton({
  side,
  disabled,
  onPress,
}: {
  side: 'left' | 'right';
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={side === 'left' ? 'Previous student' : 'Next student'}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'h-11 w-11 items-center justify-center rounded-[12px] border border-slate-300 bg-white',
        disabled && 'opacity-40',
      )}
    >
      <Icon icon={side === 'left' ? ChevronLeft : ChevronRight} size={22} rawColor={INK} />
    </Pressable>
  );
}
