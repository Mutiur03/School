/**
 * Columns of the final result PDF (mockup "Final result PDF columns"), asked before every
 * download: rename a column, drag it (or use its arrows) to another place, or hide it with the
 * eye. The students of a class print by rank or by roll. A preview with example students follows along: beside the list on laptops, under it on
 * tablets, on its own tab on phones. The setup is kept on this device once a PDF is downloaded.
 */
import {
  FINAL_RESULT_TITLE_MAX,
  className as gradeName,
  withheldCell,
  type FinalResultColumnChoice,
  type FinalResultColumnKey,
  type FinalResultSort,
} from '@school/shared-schemas';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  Text as RNText,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Icon } from '@/components/ui/Icon';
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  Undo2,
  XIcon,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { Segment } from '@/features/results/parts';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { useTenantStorage } from '@/tenant/useTenantStorage';
import { BANGLA_FONT } from '@/theme/fonts';
import {
  columnRows,
  DEFAULT_SETUP,
  isDefaultSetup,
  moveColumn,
  pageColumns,
  parseSetup,
  previewWidths,
  setupChoices,
  titleOf,
  toggleColumn,
  withColumns,
  type ColumnRow,
  type ColumnSetup,
} from './final-columns';
import { INK } from './parts';

const STORAGE_KEY = 'final-result-columns';
const HELP = 'Type a new title, drag a column to move it, or press the eye to leave it out.';

/** Reads the setup saved on this device once, and saves it when a PDF is downloaded. */
function useSavedSetup() {
  const storage = useTenantStorage();
  const [saved, setSaved] = useState<ColumnSetup>(DEFAULT_SETUP);
  useEffect(() => {
    let alive = true;
    setSaved(DEFAULT_SETUP);
    void storage
      .get(STORAGE_KEY)
      .then((raw) => {
        if (alive && raw) setSaved(parseSetup(raw));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [storage]);
  const save = (s: ColumnSetup) => {
    setSaved(s);
    void storage.set(STORAGE_KEY, JSON.stringify(s)).catch(() => {});
  };
  return { saved, save };
}

/** Drag handle. The arrows beside it do the same for keyboards and screen readers. */
function Grip({
  onGrab,
  onMove,
  onDrop,
  testID,
}: {
  onGrab: () => void;
  onMove: (dy: number) => void;
  /** null: the system took the touch away, so nothing moves. */
  onDrop: (dy: number | null) => void;
  testID: string;
}) {
  const on = useRef({ onGrab, onMove, onDrop });
  useEffect(() => {
    on.current = { onGrab, onMove, onDrop };
  });
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // The list scrolls too: keep the touch once a column is held.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => on.current.onGrab(),
        onPanResponderMove: (_e, g) => on.current.onMove(g.dy),
        onPanResponderRelease: (_e, g) => on.current.onDrop(g.dy),
        onPanResponderTerminate: () => on.current.onDrop(null),
      }),
    [],
  );
  return (
    <View
      {...pan.panHandlers}
      testID={testID}
      aria-hidden
      className="h-11 w-10 shrink-0 items-center justify-center"
      style={
        Platform.OS === 'web'
          ? ({ cursor: 'grab', touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle)
          : undefined
      }
    >
      <Icon icon={GripVertical} size={20} rawColor="#64748b" />
    </View>
  );
}

function RowButton({
  icon,
  label,
  color = '#334155',
  disabled,
  onPress,
  testID,
}: {
  icon: typeof Eye;
  label: string;
  color?: string;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="h-11 w-9 shrink-0 items-center justify-center rounded-[10px] hover:bg-slate-100 active:bg-slate-100"
    >
      <Icon icon={icon} size={20} rawColor={disabled ? '#cbd5e1' : color} />
    </Pressable>
  );
}

function ActionButton({
  label,
  icon,
  primary,
  disabled,
  grow,
  phone,
  onPress,
  testID,
}: {
  label: string;
  icon?: typeof Eye;
  primary?: boolean;
  disabled?: boolean;
  grow?: boolean;
  phone?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'flex-row items-center justify-center gap-1.5 rounded-[10px] border px-3.5 active:opacity-80',
        phone ? 'min-h-12' : 'min-h-11',
        primary
          ? 'border-slate-900 bg-slate-900 hover:bg-slate-800'
          : 'border-slate-300 bg-white hover:bg-slate-50',
        disabled && 'opacity-50',
      )}
      style={grow ? { flex: 1 } : undefined}
    >
      {icon ? <Icon icon={icon} size={18} rawColor={primary ? '#ffffff' : INK} /> : null}
      <Text
        weight="semibold"
        numberOfLines={1}
        className={cn('text-sm', primary ? 'text-white' : 'text-slate-900')}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function ColumnList({
  rows,
  phone,
  setup,
  onChange,
  drag,
  setDrag,
}: {
  rows: ColumnRow[];
  phone: boolean;
  setup: ColumnSetup;
  onChange: (s: ColumnSetup) => void;
  drag: { key: FinalResultColumnKey; dy: number } | null;
  setDrag: (d: { key: FinalResultColumnKey; dy: number } | null) => void;
}) {
  const gap = phone ? 3 : 5;
  const [height, setHeight] = useState(50);
  const step = height + gap; // every row has the same height
  const listed = rows.map((r) => r.key);
  const place = (from: number, dy: number) =>
    Math.max(0, Math.min(rows.length - 1, Math.round(from + dy / step)));
  const from = drag ? listed.indexOf(drag.key) : -1;
  const to = drag ? place(from, drag.dy) : -1;
  // Rows only slide while one is held; the order changes when it is let go.
  const slide = (i: number) =>
    !drag
      ? 0
      : i === from
        ? Math.max(-from * step, Math.min((rows.length - 1 - from) * step, drag.dy))
        : from < i && i <= to
          ? -step
          : to <= i && i < from
            ? step
            : 0;

  return (
    <View style={{ gap }}>
      {rows.map((r, i) => {
        const held = drag?.key === r.key;
        const y = slide(i);
        const note = r.note ? (
          <Text
            numberOfLines={1}
            weight={r.warn ? 'semibold' : 'regular'}
            className={cn('text-xs leading-4', r.warn ? 'text-amber-700' : 'text-slate-500')}
          >
            {r.note}
          </Text>
        ) : null;
        const name = (
          <Text
            weight="semibold"
            numberOfLines={1}
            className={cn(
              phone ? 'text-xs leading-4' : 'text-sm leading-[18px]',
              r.hidden ? 'text-slate-500' : 'text-slate-900',
            )}
          >
            {r.base}
          </Text>
        );
        const field = (
          <Input
            size={phone ? 'sm' : 'md'}
            testID={`final-title-${r.key}`}
            accessibilityLabel={`Title for ${r.base}`}
            value={r.value}
            placeholder={r.base}
            maxLength={FINAL_RESULT_TITLE_MAX}
            onChangeText={(t) => onChange({ ...setup, titles: { ...setup.titles, [r.key]: t } })}
            style={
              r.warn
                ? { borderColor: '#d97706' }
                : r.hidden
                  ? { backgroundColor: '#f1f5f9', color: '#64748b' }
                  : undefined
            }
          />
        );
        return (
          <View
            key={r.key}
            testID={`final-column-${r.key}`}
            onLayout={i === 0 ? (e) => setHeight(e.nativeEvent.layout.height) : undefined}
            className={cn(
              'flex-row items-center gap-0.5 rounded-[12px] border',
              phone ? 'pb-[5px] pr-0.5 pt-1' : 'py-0.5 pr-1',
              held
                ? 'border-blue-500 bg-blue-50'
                : r.hidden
                  ? 'border-slate-200 bg-slate-50'
                  : 'border-slate-200 bg-white',
            )}
            style={{
              transform: [{ translateY: y }],
              zIndex: held ? 10 : 0,
              boxShadow: held ? '0 8px 18px -6px rgba(15, 23, 42, 0.35)' : undefined,
            }}
          >
            <Grip
              testID={`final-grip-${r.key}`}
              onGrab={() => setDrag({ key: r.key, dy: 0 })}
              onMove={(dy) => setDrag({ key: r.key, dy })}
              onDrop={(dy) => {
                setDrag(null);
                if (dy !== null) onChange(moveColumn(setup, listed, i, place(i, dy)));
              }}
            />
            {phone ? (
              <View className="min-w-0 gap-0.5" style={{ flex: 1 }}>
                <View className="flex-row items-center justify-between gap-2">
                  {name}
                  {note}
                </View>
                {field}
              </View>
            ) : (
              <>
                <View className="shrink-0" style={{ width: 132 }}>
                  {name}
                  {note}
                </View>
                <View className="min-w-0" style={{ flex: 1 }}>
                  {field}
                </View>
              </>
            )}
            <RowButton
              testID={`final-eye-${r.key}`}
              icon={r.hidden ? EyeOff : Eye}
              color={r.hidden ? '#64748b' : undefined}
              label={`${r.hidden ? 'Show' : 'Hide'} ${r.base}`}
              disabled={r.locked}
              onPress={() => onChange(toggleColumn(setup, r.key))}
            />
            <RowButton
              icon={ChevronUp}
              label={`Move ${r.base} up`}
              disabled={i === 0}
              onPress={() => onChange(moveColumn(setup, listed, i, i - 1))}
            />
            <RowButton
              icon={ChevronDown}
              label={`Move ${r.base} down`}
              disabled={i === rows.length - 1}
              onPress={() => onChange(moveColumn(setup, listed, i, i + 1))}
            />
          </View>
        );
      })}
    </View>
  );
}

const SERIF = Platform.select({
  web: `'Times New Roman', Times, ${BANGLA_FONT}, serif`,
  ios: 'Times New Roman',
  default: 'serif',
});
const EXAMPLES = [
  ['Nusrat Jahan', 'A-3', '1,142', '5.00'],
  ['Arif Hossain', 'B-1', '1,125', '5.00'],
  ['Tanvir Ahmed', 'A-7', '1,108', '5.00'],
  ['Sadia Islam', 'B-2', '1,091', '5.00'],
  ['Mahin Rahman', 'A-12', '1,074', '4.92'],
  ['Fahim Chowdhury', 'B-5', '1,057', '4.81'],
  ['Mim Akter', 'A-9', '1,040', '4.70'],
  ['Rakib Hasan', 'B-18', '1,023', '4.59'],
] as const;
/** "A-12" after "A-3". */
const rollOrder = (roll: string) => Number(roll.slice(2));
const WITHHELD_EXAMPLE = ['Imran Kabir', 'A-5', '', ''] as const;

/** The top of one class's page, as the PDF draws it. */
function SheetPreview({
  setup,
  last,
  withheld,
  count,
  width,
  size,
  school,
  exam,
  classText,
  nextClass,
}: {
  setup: ColumnSetup;
  last: boolean;
  /** The class has withheld students: one row shows how they print. */
  withheld: boolean;
  count: number;
  width?: number;
  /** Text size of the table. */
  size: number;
  school: string;
  exam: string;
  classText: string;
  nextClass: string;
}) {
  const cols = pageColumns(setup, last);
  const widths = previewWidths(setup, cols, withheld);
  const ranked = EXAMPLES.slice(0, withheld ? count - 1 : count);
  const listed = withheld ? [...ranked, WITHHELD_EXAMPLE] : ranked;
  // By roll, every section is its own sheet: show the first one.
  const byRoll = setup.sort === 'roll';
  const rows = byRoll
    ? listed.filter((r) => r[1].startsWith('A-')).sort((a, b) => rollOrder(a[1]) - rollOrder(b[1]))
    : listed;
  const text = (s: number, bold?: boolean) => ({
    fontFamily: SERIF,
    fontSize: s,
    lineHeight: Math.round(s * 1.2),
    fontWeight: bold ? ('700' as const) : ('400' as const),
    color: '#000000',
  });
  const value = (k: FinalResultColumnKey, i: number) => {
    const e = rows[i]!;
    const rank = String(ranked.findIndex((r) => r === e) + 1);
    const cells: Record<FinalResultColumnKey, string> = {
      rank,
      name: e[0],
      roll: e[1],
      total: e[2],
      gpa: e[3],
      fails: '0',
      next_class: nextClass,
      new_roll: rank,
      result: 'Passed',
    };
    return e === WITHHELD_EXAMPLE ? withheldCell(k, cells[k], cols) : cells[k];
  };
  const cell = (i: number, k: FinalResultColumnKey) => ({
    width: `${(widths[i] ?? 0) * 100}%` as const,
    paddingHorizontal: 6,
    justifyContent: 'center' as const,
    alignItems: k === 'name' ? ('flex-start' as const) : ('center' as const),
    borderLeftWidth: i ? 1 : 0,
    borderColor: '#111111',
  });
  return (
    <View
      testID="final-preview"
      className="border border-slate-300 bg-white p-5"
      style={width ? { width } : undefined}
    >
      <RNText numberOfLines={2} style={[text(size * 1.6, true), { textAlign: 'center' }]}>
        {school}
      </RNText>
      <View
        className="my-2"
        style={{ height: 4, borderTopWidth: 1.5, borderBottomWidth: 1, borderColor: '#111111' }}
      />
      <RNText style={[text(size * 1.2, true), { textAlign: 'center' }]}>{exam}</RNText>
      <RNText style={[text(size * 1.2, true), { textAlign: 'center' }]}>
        {byRoll && classText ? `${classText} - Section A` : classText}
      </RNText>
      <View className="mt-2.5" style={{ borderWidth: 1, borderColor: '#111111' }}>
        <View className="flex-row" style={{ minHeight: size * 3 }}>
          {cols.map((k, i) => (
            <View key={k} style={[cell(i, k), { paddingVertical: 3 }]}>
              <RNText
                testID="final-preview-head"
                style={[text(size, true), { textAlign: k === 'name' ? 'left' : 'center' }]}
              >
                {titleOf(setup, k)}
              </RNText>
            </View>
          ))}
        </View>
        {rows.map((e, r) => (
          <View
            key={e[0]}
            className="flex-row"
            style={{ height: Math.round(size * 2.1), borderTopWidth: 1, borderColor: '#111111' }}
          >
            {cols.map((k, i) => (
              <View key={k} style={cell(i, k)}>
                <RNText numberOfLines={1} style={text(size)}>
                  {value(k, r)}
                </RNText>
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

export function FinalResultDialog({
  open,
  onClose,
  year,
  scope,
  classes,
  finalClass,
  classText,
  nextClassOf,
  examOf,
  withheldIn,
  school,
  busy,
  onDownload,
}: {
  open: boolean;
  onClose: () => void;
  year: number;
  /** "all classes" or the picked ones. */
  scope: string;
  /** Classes in the PDF, in school order. */
  classes: readonly number[];
  finalClass: number | undefined;
  classText: (cls: number) => string;
  nextClassOf: (cls: number) => number | undefined;
  /** Name of a class's year-end exam. */
  examOf: (cls: number) => string | undefined;
  /** Whether a class has withheld students. */
  withheldIn: (cls: number) => boolean;
  school: string;
  busy: boolean;
  /** Settles when the PDF has opened or failed. */
  onDownload: (
    columns: FinalResultColumnChoice[] | undefined,
    sort: FinalResultSort,
  ) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const phone = useBreakpoint() === 'mobile';
  const laptop = useMinWidth('lg');
  const { saved, save } = useSavedSetup();
  const midClass = classes.find((c) => c !== finalClass);
  const lastClass = classes.find((c) => c === finalClass);
  const mid = midClass !== undefined;
  const last = lastClass !== undefined;

  const [setup, setSetup] = useState(saved);
  const [undo, setUndo] = useState<ColumnSetup | null>(null);
  const [view, setView] = useState<'columns' | 'preview'>('columns');
  const [showLast, setShowLast] = useState(false);
  const [drag, setDrag] = useState<{ key: FinalResultColumnKey; dy: number } | null>(null);
  // Each opening starts from the saved setup, so Cancel drops what was typed.
  useEffect(() => {
    if (!open) return;
    setSetup(withColumns(saved, { mid, last }));
    setUndo(null);
    setView('columns');
    setShowLast(false);
    setDrag(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the classes can't change while open
  }, [open, saved]);

  const change = (s: ColumnSetup) => {
    setSetup(s);
    setUndo(null);
  };
  const reset = () => {
    setSetup(undo ?? DEFAULT_SETUP);
    setUndo(undo ? null : setup);
  };
  const close = busy ? () => {} : onClose;
  const download = async () => {
    await onDownload(setupChoices(setup), setup.sort);
    save(setup);
    onClose();
  };

  const rows = columnRows(
    setup,
    { mid, last },
    finalClass === undefined ? 'the last class' : classText(finalClass),
  );
  const previewLast = last && (showLast || !mid);
  const previewClass = previewLast ? lastClass : midClass;
  const next = previewClass === undefined ? undefined : nextClassOf(previewClass);
  const picker =
    mid && last ? (
      <Segment
        label="Class to preview"
        value={previewLast ? 'last' : 'mid'}
        onChange={(k) => setShowLast(k === 'last')}
        items={[
          { key: 'mid', label: classText(midClass) },
          { key: 'last', label: `${classText(lastClass)} (last)` },
        ]}
      />
    ) : null;
  const sheet = (count: number, size: number, width?: number) => (
    <SheetPreview
      setup={setup}
      last={previewLast}
      withheld={previewClass !== undefined && withheldIn(previewClass)}
      count={count}
      size={size}
      width={width}
      school={school}
      exam={`${(previewClass !== undefined && examOf(previewClass)) || 'Final Result'} - ${year}`}
      classText={previewClass === undefined ? '' : classText(previewClass)}
      nextClass={next === undefined ? '' : gradeName(next)}
    />
  );
  const list = (
    <ColumnList
      rows={rows}
      phone={phone}
      setup={setup}
      onChange={change}
      drag={drag}
      setDrag={setDrag}
    />
  );
  const sorter = (
    <View className="flex-row items-center gap-3">
      <Text weight="semibold" className="shrink-0 text-sm leading-[18px]">
        Sort students by
      </Text>
      <Segment<FinalResultSort>
        className="flex-1"
        label="Sort students by"
        height={36}
        value={setup.sort}
        onChange={(sort) => change({ ...setup, sort })}
        items={[
          { key: 'rank', label: 'Rank' },
          { key: 'roll', label: 'Current roll' },
        ]}
      />
    </View>
  );
  const resetButton = (
    <ActionButton
      icon={Undo2}
      label={undo ? 'Undo reset' : 'Reset'}
      phone={phone}
      disabled={busy || (!undo && isDefaultSetup(setup))}
      onPress={reset}
      testID="final-reset"
    />
  );
  const downloadButton = (
    <ActionButton
      primary
      icon={Download}
      label={busy ? 'Preparing…' : 'Download PDF'}
      phone={phone}
      grow={phone}
      disabled={busy}
      onPress={() => void download()}
      testID="final-download"
    />
  );
  const hint = (t: string): ReactNode => (
    <Text className="text-[13px] leading-[18px] text-slate-500">{t}</Text>
  );

  if (phone)
    return (
      <AnimatedModal visible={open} variant="sheet" fullScreen onRequestClose={close}>
        <View
          testID="final-result-dialog"
          accessibilityViewIsModal
          className="bg-slate-50"
          style={{ flex: 1, paddingTop: insets.top }}
        >
          <View className="h-14 flex-row items-center gap-1 border-b border-slate-200 bg-white px-1.5">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={close}
              className="h-11 w-11 items-center justify-center rounded-lg active:bg-slate-100"
            >
              <Icon icon={ChevronLeft} size={22} rawColor={INK} />
            </Pressable>
            <View className="min-w-0" style={{ flex: 1 }}>
              <Text
                weight="semibold"
                accessibilityRole="header"
                numberOfLines={1}
                className="text-[17px] leading-[22px]"
              >
                Final result PDF
              </Text>
              <Text numberOfLines={1} className="text-xs leading-4 text-slate-500">
                {`Session ${year} · ${scope}`}
              </Text>
            </View>
          </View>
          <Segment
            className="mx-3 my-2"
            label="View"
            value={view}
            onChange={setView}
            items={[
              { key: 'columns', label: 'Columns' },
              { key: 'preview', label: 'Preview' },
            ]}
          />
          {view === 'columns' ? (
            <KeyboardAwareScrollView
              scrollEnabled={!drag}
              contentContainerClassName="gap-2 px-3 pb-3"
              testID="final-columns"
            >
              {sorter}
              {list}
            </KeyboardAwareScrollView>
          ) : (
            <ScrollView style={{ flex: 1 }} contentContainerClassName="gap-2.5 px-3 pb-3">
              {picker}
              <ScrollView horizontal>{sheet(8, 11.5, 620)}</ScrollView>
              <Text className="text-center text-[13px] leading-[18px] text-slate-500">
                Example students. Swipe sideways for the other columns.
              </Text>
            </ScrollView>
          )}
          <View
            className="flex-row gap-2 border-t border-slate-200 bg-white px-3 pt-2.5"
            style={{ paddingBottom: insets.bottom + 12 }}
          >
            {resetButton}
            {downloadButton}
          </View>
        </View>
      </AnimatedModal>
    );

  return (
    <AnimatedModal visible={open} variant="center" scrimOpacity={0.45} onRequestClose={close}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'web' ? undefined : 'padding'}
        className="flex-1 items-center justify-center p-6"
      >
        <Pressable accessibilityLabel="Close dialog" className="absolute inset-0" onPress={close} />
        <View
          testID="final-result-dialog"
          accessibilityViewIsModal
          className="w-full overflow-hidden rounded-[18px] bg-white"
          style={{
            maxWidth: laptop ? 1180 : 720,
            maxHeight: win.height - 48,
            boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.35)',
          }}
        >
          <View className="flex-row items-start gap-3 px-6 pb-3.5 pt-5">
            <View className="min-w-0" style={{ flex: 1 }}>
              <Text weight="bold" accessibilityRole="header" className="text-xl leading-[26px]">
                Final result PDF
              </Text>
              <Text className="text-sm leading-5 text-slate-500">
                {`Session ${year} · ${scope} · choose the columns, their titles and the sorting`}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={close}
              className="h-11 w-11 items-center justify-center rounded-[10px] hover:bg-slate-100 active:bg-slate-100"
            >
              <Icon icon={XIcon} size={20} rawColor={INK} />
            </Pressable>
          </View>
          <KeyboardAwareScrollView
            frame="shrink"
            scrollEnabled={!drag}
            contentContainerClassName={cn('px-6', laptop ? 'flex-row gap-6' : 'gap-3.5')}
          >
            <View className="gap-2" style={laptop ? { width: 520, flexShrink: 1 } : undefined}>
              {sorter}
              {hint(HELP)}
              {list}
            </View>
            <View
              className={cn(
                'min-w-0 rounded-[14px] bg-slate-50',
                laptop ? 'gap-3 p-4' : 'gap-2.5 p-3',
              )}
              style={laptop ? { flex: 1 } : undefined}
            >
              {picker}
              {sheet(laptop ? 8 : 4, 10.5)}
              {laptop
                ? hint('Preview with example students. Student Name takes the space that is left.')
                : null}
            </View>
          </KeyboardAwareScrollView>
          <View className="flex-row items-center gap-2 px-6 pb-5 pt-3.5">
            {resetButton}
            <View className="min-w-0 pl-1.5" style={{ flex: 1 }}>
              {hint('Kept on this device for next time.')}
            </View>
            <ActionButton label="Cancel" disabled={busy} onPress={close} />
            {downloadButton}
          </View>
        </View>
      </KeyboardAvoidingView>
    </AnimatedModal>
  );
}
