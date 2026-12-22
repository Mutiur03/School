/**
 * Find a student to collect from (mockup "Collect: 1. find the student"): one search box over
 * name, father's name and phone, plus class, section and session. With a class picked, a number
 * is the roll and an empty box lists the class. The server does the matching (GET /api/students).
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { ChevronRight, Search, TriangleAlert } from '@/components/ui/icons';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { plural } from '@/features/admin/errors';
import { FilterSelect, ListRow } from '@/features/finance/kit';
import { useFinanceKey } from '@/features/finance/queries';
import { Card, StateMessage } from '@/features/platform/kit';
import { ALL_CLASSES } from '@/features/school-classes/model';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { StudentSearch } from '@/features/students/list/SearchBox';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useDebounced } from '@/hooks/useDebounced';
import type { StudentRow } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import { feeYears, finderQuery } from './model';

const LIMIT = 50;

/** First letters of the name on a pale round tile. */
export function Initials({ name, size = 40 }: { name: string; size?: number }) {
  const text = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="shrink-0 items-center justify-center rounded-full bg-indigo-100"
      style={{ width: size, height: size }}
    >
      <Text weight="bold" className="text-[13px]">
        {text}
      </Text>
    </View>
  );
}

export function useStudentFinder(year: number) {
  const { students } = useApi();
  const key = useFinanceKey();
  const [text, setText] = useState('');
  const [cls, setCls] = useState<number | null>(null);
  const [section, setSection] = useState('');
  const query = finderQuery(useDebounced(text, 250), cls);
  const q = useQuery({
    queryKey: key('fee-finder', year, cls, section, query),
    queryFn: ({ signal }) =>
      students.list(
        {
          year,
          page: 1,
          limit: LIMIT,
          ...(cls !== null ? { levels: [cls], sort: 'roll' as const } : {}),
          ...(section ? { sections: [section] } : {}),
          ...(query?.roll ? { roll: query.roll } : {}),
          ...(query?.search ? { search: query.search } : {}),
        },
        signal,
      ),
    enabled: query !== null,
    staleTime: 30_000,
  });
  return {
    text,
    setText,
    cls,
    setCls: (c: number | null) => {
      setCls(c);
      setSection('');
    },
    section,
    setSection,
    /** Nothing to look for yet, or a number without a class. */
    idle: query === null,
    rollNeedsClass: cls === null && /^\d{1,4}$/.test(text.trim()),
    rows: q.data?.rows ?? [],
    total: q.data?.meta?.filtered ?? q.data?.rows.length ?? 0,
    loading: query !== null && q.isPending,
    error: q.isError && !q.data ? q.error : null,
    retry: () => void q.refetch(),
    clear: () => {
      setText('');
      setCls(null);
      setSection('');
    },
  };
}

export type StudentFinderState = ReturnType<typeof useStudentFinder>;

export function StudentFinder({
  f,
  year,
  onYear,
  onPick,
  idleTitle = 'Find the student',
}: {
  f: StudentFinderState;
  year: number;
  onYear: (y: number) => void;
  onPick: (s: StudentRow) => void;
  idleTitle?: string;
}) {
  const { classOptions, realSections, label } = useSchoolClasses();
  const phone = useBreakpoint() === 'mobile';
  const sections = realSections(f.cls);

  const search = (
    <StudentSearch
      testID="fee-find"
      label="Find a student"
      placeholder="Student name, father's name or phone"
      value={f.text}
      onChange={f.setText}
      onClear={() => f.setText('')}
    />
  );
  const classSelect = (
    <FilterSelect
      label="Class"
      testID="picker-class"
      value={f.cls ?? ALL_CLASSES}
      onChange={(c) => f.setCls(c === ALL_CLASSES ? null : c)}
      options={[{ value: ALL_CLASSES, label: 'All' }, ...classOptions]}
      className={phone ? 'flex-1' : 'w-[160px]'}
    />
  );
  const sectionSelect = (
    <FilterSelect
      label="Section"
      testID="picker-section"
      value={f.section}
      onChange={f.setSection}
      disabled={sections.length === 0}
      options={[{ value: '', label: 'All' }, ...sections.map((s) => ({ value: s, label: s }))]}
      className={phone ? 'flex-1' : 'w-[150px]'}
    />
  );
  const session = (
    <FilterSelect
      label="Session"
      testID="fee-year"
      value={year}
      onChange={onYear}
      options={feeYears().map((y) => ({ value: y, label: String(y) }))}
      className={phone ? undefined : 'w-[150px]'}
    />
  );

  const count =
    f.total > f.rows.length
      ? `First ${f.rows.length} of ${f.total.toLocaleString()} students`
      : plural(f.rows.length, 'student');
  const hint =
    f.total > f.rows.length
      ? 'Type more of the name to narrow this down.'
      : f.cls === null
        ? 'Pick a class too, to search by roll number.'
        : 'Type a roll number to jump to one student.';

  const body = f.idle ? (
    <Card>
      <StateMessage
        icon={Search}
        title={f.rollNeedsClass ? 'Which class?' : idleTitle}
        text={
          f.rollNeedsClass
            ? 'Rolls repeat in every class. Pick the class to find this roll.'
            : 'Search by name or phone, or pick a class and type a roll number.'
        }
      />
    </Card>
  ) : f.error ? (
    <Card>
      <StateMessage
        icon={TriangleAlert}
        title="Couldn't search students"
        text={f.error.message}
        action={<Button label="Try again" onPress={f.retry} />}
      />
    </Card>
  ) : f.loading ? (
    <Card flush>
      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          className={cn('h-16 justify-center px-5', i > 0 && 'border-t border-slate-100')}
        >
          <Skeleton height={20} width="45%" />
        </View>
      ))}
    </Card>
  ) : f.rows.length === 0 ? (
    <Card>
      <StateMessage
        icon={Search}
        title="No student found"
        text={`Nobody in ${year} matches this. Check the spelling, or try the phone number.`}
        action={<Button variant="outline" label="Clear search" onPress={f.clear} />}
      />
    </Card>
  ) : phone ? (
    <Card flush testID="fee-hits">
      {f.rows.map((s, i) => (
        <ListRow
          key={s.id}
          first={i === 0}
          testID={`fee-hit-${s.id}`}
          title={s.name}
          sub={`${label(s.class, s.section)} · Roll ${s.roll}`}
          lead={<Initials name={s.name} />}
          right={<Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />}
          onPress={() => onPick(s)}
        />
      ))}
    </Card>
  ) : (
    <Card flush title={count} sub={hint} testID="fee-hits">
      {f.rows.map((s, i) => (
        <Pressable
          key={s.id}
          testID={`fee-hit-${s.id}`}
          accessibilityRole="button"
          accessibilityLabel={`${s.name}, ${label(s.class, s.section)}, roll ${s.roll}`}
          onPress={() => onPick(s)}
          className={cn(
            'min-h-16 flex-row items-center gap-4 px-5 py-2.5 hover:bg-slate-50 active:bg-slate-50',
            i > 0 && 'border-t border-slate-100',
          )}
        >
          <Initials name={s.name} />
          <View className="min-w-0 flex-1">
            <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-[22px]">
              {s.name}
            </Text>
            {s.father_name ? (
              <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
                {`Father: ${s.father_name}`}
              </Text>
            ) : null}
          </View>
          <Text numberOfLines={1} className="w-[200px] text-[14px] text-slate-700">
            {label(s.class, s.section)}
          </Text>
          <Text tabular className="w-20 text-[14px] text-slate-700">
            {`Roll ${s.roll}`}
          </Text>
          <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
        </Pressable>
      ))}
    </Card>
  );

  return (
    <>
      {phone ? (
        <View className="gap-2">
          {search}
          <View className="flex-row gap-2">
            {classSelect}
            {sectionSelect}
          </View>
          {session}
        </View>
      ) : (
        <Card flush>
          <View className="flex-row flex-wrap items-center gap-3 p-4">
            <View className="min-w-[280px] flex-1">{search}</View>
            {classSelect}
            {sectionSelect}
            {session}
          </View>
        </Card>
      )}
      {body}
    </>
  );
}
