/**
 * Results: the student's published exams, newest first, with GPA and result. Only years that have
 * results can be picked. Phones show a list, wider screens a table; a row opens the result.
 */
import { useQueries, type UseQueryOptions } from '@tanstack/react-query';
import { usePageState } from '@/navigation/page-memory';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Icon } from '@/components/ui/Icon';
import { ChevronRight, ClipboardList } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { TableHead, TableRow, type Col } from '@/features/finance/kit';
import { Card } from '@/features/overview/parts';
import { useMinWidth } from '@/hooks/useBreakpoint';
import type { PublishedExam } from '@/lib/api';
import { cn } from '@/lib/utils';
import { linkProps } from '@/navigation/linkProps';
import { useApi } from '@/session/ApiProvider';
import { useTenant } from '@/tenant/TenantProvider';
import { longDate } from '../format';
import { useMyId, usePublishedExams, useResultYears } from '../hooks';
import { FLEX, LoadError, MessageCard } from '../parts';
import { retryResult } from './model';
import {
  examSheetQuery,
  examSummary,
  resultTone,
  sessionSheetQuery,
  sessionSummary,
  type ResultSummary,
} from './summary';

/** Each exam's figures, from the sheet its own page shows; null when there are none. */
function useSummaries(exams: readonly PublishedExam[], year: number) {
  const { marks, promotions } = useApi();
  const { resolution } = useTenant();
  const id = useMyId();
  const api = { marks, promotions };
  const tenant = resolution.tenantKey;
  const qs = useQueries({
    queries: exams.map((e) => {
      const p = { studentId: id ?? 0, year, exam: e.exam_name };
      const sheet = e.is_year_end
        ? { ...sessionSheetQuery(api, tenant, p), select: sessionSummary }
        : { ...examSheetQuery(api, tenant, p), select: examSummary };
      return {
        ...sheet,
        enabled: id !== undefined,
        staleTime: 60_000,
        retry: retryResult,
      } as UseQueryOptions<any, Error, ResultSummary | null>;
    }),
  });
  return qs.map((q) => ({ loading: q.isPending, s: q.data ?? null, refetch: q.refetch }));
}

function Years({
  years,
  year,
  onPick,
}: {
  years: readonly number[];
  year: number;
  onPick: (y: number) => void;
}) {
  return (
    <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
      {years.map((y) => {
        const on = y === year;
        return (
          <Pressable
            key={y}
            accessibilityRole="radio"
            aria-checked={on}
            accessibilityState={{ checked: on }}
            testID={`year-${y}`}
            onPress={() => onPick(y)}
            className={cn(
              'h-11 items-center justify-center rounded-full border px-[18px]',
              on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white hover:bg-slate-50',
            )}
          >
            <Text
              weight="semibold"
              tabular
              className={cn('text-[15px] leading-5', on ? 'text-white' : 'text-slate-900')}
            >
              {y}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const toneText = (s: ResultSummary) =>
  ({ red: 'text-red-700', green: 'text-emerald-800', none: 'text-slate-500' })[
    resultTone(s) ?? 'none'
  ];

const COLS: Col[] = [
  { label: 'Exam', w: 36 },
  { label: 'Published', w: 20 },
  { label: 'GPA', w: 12, right: true },
  { label: 'Total marks', w: 14, right: true },
  { label: 'Result', w: 18, right: true },
];

export function ResultsScreen() {
  const router = useRouter();
  const wide = useMinWidth('md');
  const yearsQ = useResultYears();
  const years = yearsQ.data ?? [];
  const [picked, setPicked] = usePageState<number | null>('picked', null);
  // Only years that have results: the chosen one, else the newest.
  const year =
    picked !== null && years.includes(picked) ? picked : (years[0] ?? new Date().getFullYear());
  const exams = usePublishedExams(year);
  const list = [...(exams.data ?? [])].reverse();
  const sums = useSummaries(years.length ? list : [], year);

  const open = (e: PublishedExam) =>
    router.navigate({
      pathname: '/student/results/[exam]',
      params: { exam: e.exam_name, year: String(year) },
    } as never);
  const hrefOf = (e: PublishedExam) =>
    `/student/results/${encodeURIComponent(e.exam_name)}?year=${year}`;
  const refresh = () => {
    void yearsQ.refetch();
    void exams.refetch();
    for (const s of sums) void s.refetch();
  };

  const strong = (t: string) => (
    <Text weight="semibold" tabular numberOfLines={1} className="text-[14px] leading-5">
      {t}
    </Text>
  );
  const table = (
    <Card>
      <View testID="exam-list">
        <TableHead cols={COLS} />
        {list.map((e, i) => {
          const { s, loading } = sums[i] ?? { s: null, loading: true };
          return (
            <TableRow
              key={e.id}
              cols={COLS}
              height={64}
              onPress={() => open(e)}
              label={`${e.exam_name}, open result`}
              testID={`exam-${e.id}`}
              cells={[
                strong(e.exam_name),
                e.result_date ? longDate(e.result_date) : '',
                loading ? <Skeleton width={36} height={14} /> : strong(s?.gpa ?? '–'),
                loading ? <Skeleton width={36} height={14} /> : (s?.total ?? '–'),
                <View key="result" className="flex-row items-center gap-3">
                  {s ? (
                    <View
                      className={cn(
                        'h-6 justify-center rounded-full px-2.5',
                        resultTone(s) === 'red'
                          ? 'bg-red-50'
                          : resultTone(s) === 'green'
                            ? 'bg-green-50'
                            : 'bg-slate-100',
                      )}
                    >
                      <Text size="xs" weight="semibold" className={toneText(s)}>
                        {s.result ?? 'Pending'}
                      </Text>
                    </View>
                  ) : null}
                  <Icon icon={ChevronRight} size={16} rawColor="#64748b" />
                </View>,
              ]}
            />
          );
        })}
      </View>
    </Card>
  );
  const rows = (
    <Card>
      <View testID="exam-list">
        {list.map((e, i) => {
          const { s, loading } = sums[i] ?? { s: null, loading: true };
          return (
            <Pressable
              key={e.id}
              accessibilityRole="link"
              {...linkProps(hrefOf(e), () => open(e))}
              testID={`exam-${e.id}`}
              className={cn(
                'min-h-[76px] flex-row items-center gap-3 px-4 py-3 active:bg-slate-50',
                i > 0 && 'border-t border-slate-100',
              )}
            >
              <View className="min-w-0 gap-[3px]" style={FLEX}>
                <Text weight="semibold" numberOfLines={2} className="text-[16px] leading-[22px]">
                  {e.exam_name}
                </Text>
                {e.result_date ? (
                  <Text className="text-[13px] leading-[18px] text-slate-500">
                    Published {longDate(e.result_date)}
                  </Text>
                ) : null}
              </View>
              {loading ? (
                <Skeleton width={64} height={34} />
              ) : s ? (
                <View className="shrink-0 items-end gap-[3px]">
                  <Text weight="semibold" tabular className="text-[16px] leading-[22px]">
                    GPA {s.gpa}
                  </Text>
                  <Text weight="semibold" className={cn('text-[13px] leading-[18px]', toneText(s))}>
                    {s.result ?? 'Pending'}
                  </Text>
                </View>
              ) : null}
              <Icon icon={ChevronRight} size={16} rawColor="#64748b" />
            </Pressable>
          );
        })}
      </View>
    </Card>
  );

  const failed = yearsQ.isError && !yearsQ.data ? yearsQ : exams.isError && !exams.data && exams;
  let body;
  if (failed)
    body = <LoadError title="Couldn’t load your results" onRetry={() => void failed.refetch()} />;
  else if (yearsQ.isPending || (years.length > 0 && exams.isPending))
    body = (
      <View className="gap-4" testID="results-loading" aria-busy>
        <Skeleton width={220} height={44} className="rounded-full" />
        <Skeleton height={152} className="rounded-xl" />
      </View>
    );
  else if (!years.length)
    body = (
      <MessageCard
        icon={ClipboardList}
        testID="no-results"
        title="No results yet"
        text="When the school publishes an exam result, you’ll find it here."
      />
    );
  else
    body = (
      <>
        <Years years={years} year={year} onPick={setPicked} />
        {wide ? table : rows}
        <Text className="text-[13px] leading-[18px] text-slate-500">
          Only published results show here.
        </Text>
      </>
    );

  return (
    <PageLayout title="Results" hideHeader onRefresh={refresh} refreshing={exams.isRefetching}>
      <View className={wide ? 'gap-6' : 'gap-4'}>{body}</View>
    </PageLayout>
  );
}
