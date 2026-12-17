/**
 * Pieces of the subjects page (mockup "Subjects"): group and "Continuous" badges, the class
 * heading with its summary and group chips, the subject cards (phone and tablet portrait) with
 * papers nested under their subject, the table (tablet landscape and laptop), the class column,
 * the empty class / empty year / error cards and the subject details.
 */
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import {
  Copy,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
} from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { Chip } from '@/features/students/list/parts';
import { StudentSearch } from '@/features/students/list/SearchBox';
import type { Subject } from '@/lib/api';
import { cn } from '@/lib/utils';
import { markParts, partsText, subjectNote, type SubjectNode } from '../model';
import { GROUP_CHIPS, type SubjectsView } from './view';

const GROUP_TONE: Record<string, { bg: string; fg: string }> = {
  Science: { bg: '#eff6ff', fg: '#1d4ed8' },
  Humanities: { bg: '#fdf2f8', fg: '#9d174d' },
  Commerce: { bg: '#fff7ed', fg: '#9a3412' },
};

function Badge({ label, bg, fg }: { label: string; bg: string; fg: string }) {
  return (
    <View className="rounded-full px-2 py-0.5" style={{ backgroundColor: bg }}>
      <Text weight="semibold" className="text-[11px] leading-[14px]" style={{ color: fg }}>
        {label}
      </Text>
    </View>
  );
}

export function SubjectBadges({ s }: { s: Subject }) {
  const tone = s.group ? GROUP_TONE[s.group] : null;
  if (!tone && s.assessment_type !== 'continuous') return null;
  return (
    <View className="flex-row flex-wrap gap-1">
      {s.group && tone ? <Badge label={s.group} bg={tone.bg} fg={tone.fg} /> : null}
      {s.assessment_type === 'continuous' ? (
        <Badge label="Continuous" bg="#f1f5f9" fg="#475569" />
      ) : null}
    </View>
  );
}

/** The two page actions behind ⋯ (phone) and "Excel" (wide). */
export const MENU_ITEMS = [
  {
    id: 'import',
    label: 'Import from Excel',
    hint: 'Add many subjects from a sheet',
    icon: FileSpreadsheet,
  },
  {
    id: 'template',
    label: 'Download the Excel template',
    hint: 'The columns the import reads',
    icon: Download,
  },
] as const;

export const runMenu = (v: SubjectsView, id: (typeof MENU_ITEMS)[number]['id']) =>
  id === 'import' ? v.onImport() : v.onTemplate();

/** "Class Nine", the summary line, search (wide) and the group chips. */
export function ClassHeading({ v, search }: { v: SubjectsView; search?: boolean }) {
  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap items-end gap-x-4 gap-y-2">
        <View className="min-w-[220px] flex-1 gap-0.5">
          <Text weight="bold" accessibilityRole="header" className="text-[20px] leading-7">
            {v.classLabel}
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            tabular
            className="text-[13px] leading-[18px] text-slate-500"
          >
            {v.summary}
          </Text>
        </View>
        {search && v.hasSubjects ? (
          <View className="w-[260px]">
            <StudentSearch
              value={v.query}
              onChange={v.setQuery}
              onClear={() => v.setQuery('')}
              placeholder="Search in this class"
              label="Search in this class"
              testID="subject-search"
            />
          </View>
        ) : null}
      </View>
      {v.withGroups && v.hasSubjects ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="grow-0"
          contentContainerStyle={{ gap: 6 }}
          accessibilityLabel="Group"
        >
          <Chip
            label="All groups"
            on={v.group === null}
            onPress={() => v.setGroup(null)}
            kind="section"
            testID="subject-group-all"
          />
          {GROUP_CHIPS.map((g) => (
            <Chip
              key={g}
              label={g}
              on={v.group === g}
              onPress={() => v.setGroup(g)}
              kind="section"
              testID={`subject-group-${g}`}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function Marks({ s, size = 'card' }: { s: Subject; size?: 'card' | 'paper' }) {
  return (
    <View className="items-end">
      <Text
        weight="bold"
        tabular
        className={cn(size === 'card' ? 'text-[17px] leading-[22px]' : 'text-[15px] leading-5')}
      >
        {s.full_mark}
      </Text>
      <Text tabular className="text-xs leading-4 text-slate-500">
        pass {s.pass_mark}
      </Text>
    </View>
  );
}

/** One subject as a card; a main subject's papers sit under it with an L-shaped line. */
export function SubjectCard({ n, onOpen }: { n: SubjectNode; onOpen: (s: Subject) => void }) {
  return (
    <View className="shrink-0 overflow-hidden rounded-[14px] border border-slate-200 bg-white">
      <Pressable
        testID={`subject-${n.s.id}`}
        accessibilityRole="button"
        onPress={() => onOpen(n.s)}
        className="min-h-[64px] flex-row items-center gap-3 px-3.5 py-3 active:bg-slate-50"
      >
        <View className="min-w-0 flex-1 gap-1">
          <View className="flex-row flex-wrap items-center gap-1.5">
            <Text weight="semibold" className="shrink text-[15px] leading-5">
              {n.s.name}
            </Text>
            <SubjectBadges s={n.s} />
          </View>
          <Text tabular className="text-[13px] leading-[18px] text-slate-500">
            {partsText(n.s, n.papers.length)}
          </Text>
        </View>
        <Marks s={n.s} />
      </Pressable>
      {n.papers.map((p) => (
        <Pressable
          key={p.id}
          testID={`subject-${p.id}`}
          accessibilityRole="button"
          onPress={() => onOpen(p)}
          className="min-h-[52px] flex-row items-center gap-2.5 border-t border-slate-100 bg-[#fcfdfe] py-2.5 pl-4 pr-3.5 active:bg-slate-50"
        >
          <View className="mb-2 h-3 w-3 self-center rounded-bl-[4px] border-b border-l border-slate-300" />
          <View className="min-w-0 flex-1 gap-0.5">
            <Text weight="medium" className="text-[14px] leading-[19px]">
              {p.name}
            </Text>
            <Text tabular className="text-xs leading-4 text-slate-500">
              {partsText(p)}
            </Text>
          </View>
          <Marks s={p} size="paper" />
        </Pressable>
      ))}
    </View>
  );
}

const COL = { how: 260, full: 72, pass: 72, act: 156 } as const;
/** Below this table width (sidebar open on a tablet) the columns shrink and "+ Paper" loses its word. */
const COL_NARROW = { how: 176, full: 56, pass: 56, act: 116 } as const;
const NARROW_BELOW = 760;
type Cols = typeof COL | typeof COL_NARROW;

function IconButton({
  icon,
  label,
  danger,
  onPress,
  testID,
}: {
  icon: typeof Pencil;
  label: string;
  danger?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className={cn(
        'h-9 w-9 items-center justify-center rounded-[9px]',
        danger ? 'hover:bg-red-50' : 'hover:bg-slate-100',
      )}
    >
      <Icon icon={icon} size={17} rawColor={danger ? '#c10007' : '#475569'} />
    </Pressable>
  );
}

function TableRow({
  s,
  papers,
  v,
  col,
}: {
  s: Subject;
  papers: number;
  v: SubjectsView;
  col: Cols;
}) {
  const paper = s.subject_type === 'paper';
  const narrow = col === COL_NARROW;
  return (
    <Pressable
      testID={`subject-row-${s.id}`}
      accessibilityRole="button"
      accessibilityLabel={`Edit ${s.name}`}
      onPress={() => v.onEdit(s)}
      className={cn(
        'min-h-[52px] flex-row items-center border-b border-slate-100 px-3 hover:bg-slate-50',
        paper && 'bg-[#fcfdfe]',
      )}
    >
      <View
        className={cn(
          'min-w-0 flex-1 flex-row flex-wrap items-center gap-x-2 gap-y-1 py-2.5 pr-2',
          paper && 'pl-7',
        )}
      >
        {paper ? (
          <View className="mb-1.5 h-3 w-3 rounded-bl-[4px] border-b border-l border-slate-300" />
        ) : null}
        <Text
          weight={paper ? 'regular' : 'semibold'}
          numberOfLines={2}
          className="shrink text-sm leading-[19px]"
        >
          {s.name}
        </Text>
        <SubjectBadges s={s} />
      </View>
      <Text tabular numberOfLines={1} className="text-sm text-slate-600" style={{ width: col.how }}>
        {partsText(s, papers)}
      </Text>
      <Text tabular weight="semibold" className="text-right text-sm" style={{ width: col.full }}>
        {s.full_mark}
      </Text>
      <Text tabular className="text-right text-sm text-slate-600" style={{ width: col.pass }}>
        {s.pass_mark}
      </Text>
      <View className="flex-row items-center justify-end gap-0.5" style={{ width: col.act }}>
        {s.subject_type === 'main' ? (
          <Pressable
            testID={`subject-add-paper-${s.id}`}
            accessibilityRole="button"
            accessibilityLabel={`Add a paper to ${s.name}`}
            onPress={() => v.onAddPaper(s)}
            className="h-9 flex-row items-center gap-1 rounded-[9px] px-2 hover:bg-slate-100"
          >
            <Icon icon={Plus} size={15} rawColor="#0f172a" />
            {narrow ? null : (
              <Text weight="semibold" className="text-[13px]">
                Paper
              </Text>
            )}
          </Pressable>
        ) : null}
        <IconButton icon={Pencil} label={`Edit ${s.name}`} onPress={() => v.onEdit(s)} />
        <IconButton
          icon={Trash2}
          danger
          label={`Delete ${s.name}`}
          onPress={() => v.onDelete(s)}
          testID={`subject-delete-${s.id}`}
        />
      </View>
    </Pressable>
  );
}

/** The class's subjects as a table; a row opens the edit form. */
export function SubjectTable({ v }: { v: SubjectsView }) {
  const [width, setWidth] = useState(0);
  const col: Cols = width > 0 && width < NARROW_BELOW ? COL_NARROW : COL;
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      className="shrink-0 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
    >
      <View className="min-h-10 flex-row items-center border-b border-slate-200 bg-slate-50 px-3">
        {[
          { l: 'Subject', w: undefined },
          { l: 'How marks are entered', w: col.how },
          { l: 'Full', w: col.full, r: true },
          { l: 'Pass', w: col.pass, r: true },
          { l: '', w: col.act },
        ].map((c) => (
          <Text
            key={c.l || 'act'}
            weight="semibold"
            className={cn(
              'text-xs uppercase leading-4 tracking-wider text-slate-500',
              !c.w && 'flex-1',
              c.r && 'text-right',
            )}
            style={c.w ? { width: c.w } : undefined}
          >
            {c.l}
          </Text>
        ))}
      </View>
      {v.tree.map((n) => (
        <View key={n.s.id}>
          <TableRow s={n.s} papers={n.papers.length} v={v} col={col} />
          {n.papers.map((p) => (
            <TableRow key={p.id} s={p} papers={0} v={v} col={col} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** "Classes" column of tablet landscape and laptop. */
export function ClassColumn({ v, width }: { v: SubjectsView; width: number }) {
  return (
    <View style={{ width }} className="shrink-0 gap-1">
      <Text
        weight="semibold"
        className="px-2.5 pb-1 text-xs uppercase leading-4 tracking-wider text-slate-500"
      >
        Classes
      </Text>
      {v.classes.map((c) => {
        const on = c.value === v.cls;
        return (
          <Pressable
            key={c.value}
            testID={`subject-class-${c.value}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => v.setCls(c.value)}
            className={cn(
              'min-h-[52px] justify-center rounded-[10px] px-2.5 py-1.5',
              on ? 'bg-slate-900' : 'hover:bg-slate-100',
            )}
          >
            <Text weight="semibold" className={cn('text-sm', on ? 'text-white' : 'text-slate-900')}>
              {c.label}
            </Text>
            <Text
              tabular
              className={cn(
                'text-xs leading-4',
                on ? 'text-white/70' : c.count ? 'text-slate-500' : 'text-amber-700',
              )}
            >
              {c.count ? `${c.count} ${c.count === 1 ? 'subject' : 'subjects'}` : 'None yet'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Class chips with counts (phone and tablet portrait); amber count when the class has none. */
export function ClassChips({ v }: { v: SubjectsView }) {
  return (
    <>
      {v.classes.map((c) => {
        const on = c.value === v.cls;
        return (
          <Pressable
            key={c.value}
            testID={`subject-class-${c.value}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => v.setCls(c.value)}
            className={cn(
              'min-h-10 shrink-0 flex-row items-center gap-1.5 rounded-[12px] border px-3.5 active:opacity-80',
              on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
            )}
          >
            <Text weight="semibold" className={cn('text-sm', on ? 'text-white' : 'text-slate-900')}>
              {c.label}
            </Text>
            <Text
              tabular
              className={cn(
                'text-xs font-medium',
                on ? 'text-white/70' : c.count ? 'text-slate-500' : 'text-amber-700',
              )}
            >
              {c.count}
            </Text>
          </Pressable>
        );
      })}
    </>
  );
}

function DarkButton({
  label,
  icon,
  onPress,
  testID,
}: {
  label: string;
  icon: typeof Plus;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-11 flex-row items-center justify-center gap-2 rounded-[12px] bg-slate-900 px-4 hover:bg-slate-800 active:opacity-90"
    >
      <Icon icon={icon} size={16} rawColor="#ffffff" />
      <Text weight="semibold" className="text-sm text-white">
        {label}
      </Text>
    </Pressable>
  );
}

function LightButton({
  label,
  icon,
  onPress,
  testID,
}: {
  label: string;
  icon: typeof Plus;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-11 flex-row items-center justify-center gap-2 rounded-[12px] border border-slate-300 bg-white px-4 hover:bg-slate-50 active:opacity-90"
    >
      <Icon icon={icon} size={16} rawColor="#0f172a" />
      <Text weight="semibold" className="text-sm">
        {label}
      </Text>
    </Pressable>
  );
}

/** Dashed card when the chosen class has no subjects. */
export function EmptyClass({ v }: { v: SubjectsView }) {
  return (
    <View className="shrink-0 items-center gap-2 rounded-[14px] border border-dashed border-slate-300 bg-white px-5 py-8">
      <Text weight="semibold" className="text-center text-[15px] leading-5">
        No subjects for {v.classLabel} in {v.year}
      </Text>
      <Text className="max-w-[360px] text-center text-[13px] leading-[18px] text-slate-500">
        Students of {v.classLabel} can’t get marks until their subjects are added here.
      </Text>
      <View className="pt-2">
        <DarkButton
          label={`Add a subject to ${v.classLabel}`}
          icon={Plus}
          onPress={v.onAdd}
          testID="subject-add-to-class"
        />
      </View>
    </View>
  );
}

/** No match for the search in this class. */
export function NoMatch({ v }: { v: SubjectsView }) {
  return (
    <View className="shrink-0 items-center gap-1 rounded-[14px] border border-slate-200 bg-white px-5 py-6">
      <Text weight="semibold" className="text-center text-[15px]">
        No subject in {v.classLabel} matches “{v.query.trim()}”
      </Text>
    </View>
  );
}

/** Year with no subjects: copy last year's or add one by one. */
export function EmptyYear({ v }: { v: SubjectsView }) {
  return (
    <View className="shrink-0 items-center gap-2 rounded-[14px] border border-slate-200 bg-white px-5 py-8">
      <Text weight="semibold" className="text-center text-[17px] leading-6">
        No subjects for {v.year} yet
      </Text>
      <Text className="max-w-[420px] text-center text-sm leading-5 text-slate-500">
        {v.previousYear
          ? `Copy every ${v.previousYear} subject with its papers and marks, then change what’s new. Or add them one by one.`
          : 'Add them one by one, or import them from Excel.'}
      </Text>
      <View className="flex-row flex-wrap justify-center gap-2 pt-2">
        {v.previousYear ? (
          <DarkButton
            label={`Copy ${v.previousYear} subjects`}
            icon={Copy}
            onPress={v.onCopy}
            testID="subjects-copy"
          />
        ) : null}
        {v.previousYear ? (
          <LightButton
            label="Add subject"
            icon={Plus}
            onPress={v.onAdd}
            testID="subjects-add-one"
          />
        ) : (
          <DarkButton label="Add subject" icon={Plus} onPress={v.onAdd} testID="subjects-add-one" />
        )}
      </View>
    </View>
  );
}

export function LoadError({ v }: { v: SubjectsView }) {
  return (
    <View
      accessibilityRole="alert"
      className="shrink-0 items-center gap-2 rounded-[14px] border border-slate-200 bg-white px-5 py-8"
    >
      <Text weight="semibold" className="text-center text-[17px] leading-6">
        Couldn’t load subjects
      </Text>
      <Text className="text-center text-sm leading-5 text-slate-500">
        Check the internet connection, then try again.
      </Text>
      <View className="pt-2">
        <LightButton label="Try again" icon={RotateCw} onPress={v.retry} testID="subjects-retry" />
      </View>
    </View>
  );
}

export function SubjectSkeletons({ rows = 5 }: { rows?: number }) {
  return (
    <View className="gap-2.5" accessibilityLabel="Loading subjects">
      <Skeleton width={160} height={28} className="rounded-md" />
      <Skeleton width={256} height={16} className="rounded-md" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={64} className="rounded-[14px]" />
      ))}
    </View>
  );
}

/** The subject sheet's body: line, mark tiles, parts table and note. */
export function SubjectFacts({ s, v }: { s: Subject; v: SubjectsView }) {
  const papers = s.subject_type === 'main' ? v.papersOf(s.id) : [];
  const parts =
    s.subject_type === 'main'
      ? papers.map((p) => ({ label: p.name, mark: p.full_mark, pass: p.pass_mark }))
      : s.marking_scheme === 'BREAKDOWN'
        ? markParts(s).filter((p) => p.mark > 0)
        : [];
  return (
    <View className="gap-4">
      <View className="flex-row gap-2.5">
        {[
          { l: 'Full marks', n: s.full_mark },
          { l: 'Pass marks', n: s.pass_mark },
        ].map((t) => (
          <View key={t.l} className="flex-1 gap-0.5 rounded-[12px] bg-slate-50 px-3.5 py-3">
            <Text className="text-xs leading-4 text-slate-500">{t.l}</Text>
            <Text weight="bold" tabular className="text-[22px] leading-7">
              {t.n}
            </Text>
          </View>
        ))}
      </View>
      {parts.length ? (
        <View className="shrink-0 overflow-hidden rounded-[12px] border border-slate-200">
          <View className="min-h-9 flex-row items-center bg-slate-50 px-3.5">
            <Text weight="semibold" className="flex-1 text-xs uppercase text-slate-500">
              {s.subject_type === 'main' ? 'Paper' : 'Part'}
            </Text>
            <Text weight="semibold" className="w-14 text-right text-xs uppercase text-slate-500">
              Full
            </Text>
            <Text weight="semibold" className="w-14 text-right text-xs uppercase text-slate-500">
              Pass
            </Text>
          </View>
          {parts.map((p) => (
            <View
              key={p.label}
              className="min-h-10 flex-row items-center border-t border-slate-100 px-3.5"
            >
              <Text className="flex-1 text-sm" numberOfLines={1}>
                {p.label}
              </Text>
              <Text tabular className="w-14 text-right text-sm">
                {p.mark}
              </Text>
              <Text tabular className="w-14 text-right text-sm text-slate-600">
                {p.pass}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <Text className="text-[13px] leading-[18px] text-slate-500">
        {subjectNote(s, v.parentName(s))}
      </Text>
    </View>
  );
}

/** Name, badges and "Class Nine · Science · 2026" over the details. */
export function SubjectTitle({
  s,
  v,
  noName,
}: {
  s: Subject;
  v: SubjectsView;
  /** The dialog already shows the name as its title. */
  noName?: boolean;
}) {
  return (
    <View className="gap-1">
      <View className="flex-row flex-wrap items-center gap-1.5">
        {noName ? null : (
          <Text weight="bold" accessibilityRole="header" className="shrink text-[19px] leading-6">
            {s.name}
          </Text>
        )}
        <SubjectBadges s={s} />
      </View>
      <Text tabular className="text-[13px] leading-[18px] text-slate-500">
        {v.classLabel} · {s.group ?? 'All groups'} · {s.year}
      </Text>
    </View>
  );
}
