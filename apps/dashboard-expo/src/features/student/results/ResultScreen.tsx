/**
 * One published result: GPA, passed or not and the totals, then the marks, and the marksheet PDF
 * (docked at the bottom on phones). A year-end exam shows the whole session, with the position. If
 * the graded sheet can't be read, the plain marks still show.
 */
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Clock, FileText } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { FootBar, Note } from '@/features/finance/kit';
import { Card } from '@/features/overview/parts';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useMinWidth } from '@/hooks/useBreakpoint';
import { isApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { useApi } from '@/session/ApiProvider';
import { useTenant } from '@/tenant/TenantProvider';
import { useMyId, useMyMarks, useMyProfile, usePublishedExams } from '../hooks';
import { classLine, Figure, FLEX, LoadError, MessageCard } from '../parts';
import { Marks } from './Marks';
import { MarksheetButtons, useMarksheet } from './MarksheetButtons';
import { examView, plainView, retryResult, sessionView, type MarksView } from './model';
import {
  examSheetQuery,
  examSummary,
  resultTone,
  sessionSheetQuery,
  sessionSummary,
  type ResultSummary,
} from './summary';

function useResult(year: number, exam: string) {
  const { marks: marksApi, promotions } = useApi();
  const { resolution } = useTenant();
  const id = useMyId();
  const exams = usePublishedExams(year);
  const info = exams.data?.find((e) => e.exam_name === exam);
  const yearEnd = info?.is_year_end ?? false;
  const p = { studentId: id ?? 0, year, exam };
  const api = { marks: marksApi, promotions };
  const sheet = useQuery({
    ...examSheetQuery(api, resolution.tenantKey, p),
    enabled: id !== undefined && !!info && !yearEnd,
    retry: retryResult,
  });
  const session = useQuery({
    ...sessionSheetQuery(api, resolution.tenantKey, p),
    enabled: id !== undefined && !!info && yearEnd,
    retry: retryResult,
  });
  const graded = yearEnd ? session : sheet;
  const s = yearEnd ? sessionSummary(session.data) : examSummary(sheet.data);
  // Only when the graded sheet has nothing: the marks alone.
  const plain = useMyMarks(year, info && !graded.isPending && !s ? exam : null);

  const refresh = () => {
    void exams.refetch();
    if (info) void graded.refetch();
    if (info && !s) void plain.refetch();
  };
  let view: MarksView | null = null;
  if (s && yearEnd && session.data) view = sessionView(session.data);
  else if (s && !yearEnd && sheet.data) view = examView(sheet.data);
  else if (plain.data?.length) view = plainView(plain.data);

  const forbidden = isApiError(plain.error) && plain.error.status === 403;
  const state: 'loading' | 'hidden' | 'error' | 'empty' | 'ready' = view
    ? 'ready'
    : exams.isError && !exams.data
      ? 'error'
      : exams.isPending
        ? 'loading'
        : !info || forbidden
          ? 'hidden'
          : graded.isPending || (!s && plain.isPending)
            ? 'loading'
            : plain.isError
              ? 'error'
              : 'empty';
  return {
    state,
    view,
    summary: s,
    refresh,
    refreshing: exams.isRefetching || graded.isRefetching,
  };
}

function Facts({ s, v, wide }: { s: ResultSummary; v: MarksView; wide: boolean }) {
  const total = <Figure key="t" label={wide ? 'Total marks' : 'Total'} value={s.total} />;
  const fourth = s.failCount ? (
    <Figure
      key="f"
      label="Failed in"
      value={`${s.failCount} ${s.failCount === 1 ? 'subject' : 'subjects'}`}
    />
  ) : s.position ? (
    <Figure key="p" label="Position" value={s.position} />
  ) : null;
  const highest = v.grand.highest ? (
    <Figure key="h" label="Highest total" value={v.grand.highest} />
  ) : null;
  return (
    <Card>
      <View
        testID="result-facts"
        className={cn('flex-row', wide ? 'gap-6 px-5 py-4' : 'gap-2.5 px-4 py-3.5')}
      >
        <Figure label="GPA" value={s.gpa} />
        <Figure label="Result" value={s.result ?? 'Pending'} tone={resultTone(s)} />
        {wide ? [fourth, total, highest] : (fourth ?? total)}
      </View>
    </Card>
  );
}

export function ResultScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ exam: string; year?: string }>();
  const exam = typeof params.exam === 'string' ? params.exam : '';
  const year = Number(params.year) || new Date().getFullYear();
  const wide = useMinWidth('md');
  const { label } = useSchoolClasses();
  const profile = useMyProfile(year);
  const r = useResult(year, exam);
  const m = useMarksheet(year, exam);

  // Closes this page when the list is under it, so the list is found as it was left.
  const back = { label: 'All results', onPress: () => router.dismissTo('/student/results') };
  const sub = [
    `Session ${year}`,
    profile.data ? classLine({ ...profile.data, section: '' }, label) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const ready = r.state === 'ready' && r.view;
  const error = m.error ? <Note tone="error" text={m.error} testID="marksheet-error" /> : null;

  let body;
  if (ready)
    body = (
      <>
        {r.summary ? <Facts s={r.summary} v={ready} wide={wide} /> : null}
        <Marks v={ready} wide={wide} />
      </>
    );
  else if (r.state === 'loading')
    body = (
      <View className="gap-4" testID="result-loading" aria-busy>
        <Skeleton height={82} className="rounded-xl" />
        <Skeleton height={420} className="rounded-xl" />
      </View>
    );
  else if (r.state === 'error')
    body = <LoadError title="Couldn’t load this result" onRetry={r.refresh} />;
  else {
    const hidden = r.state === 'hidden';
    body = (
      <MessageCard
        icon={hidden ? Clock : FileText}
        testID={hidden ? 'not-published' : 'no-marks'}
        title={hidden ? 'This result isn’t published yet' : 'No marks for this exam yet'}
        text={
          hidden
            ? 'Your marks show here once the school publishes them.'
            : 'Your teacher may not have entered them. Check again later or ask your class teacher.'
        }
        action={<Button variant="outline" size="lg" label={back.label} onPress={back.onPress} />}
      />
    );
  }

  return (
    <PageLayout
      title={exam}
      hideHeader
      onRefresh={r.refresh}
      refreshing={r.refreshing}
      dockFooter
      footer={
        ready && !wide ? (
          <FootBar>
            <View className="gap-2.5">
              {error}
              <MarksheetButtons m={m} docked />
            </View>
          </FootBar>
        ) : null
      }
    >
      <NavbarSlot back={back} heading={{ title: exam, sub }} hideTabs={!wide} />
      <View className={wide ? 'gap-6' : 'gap-4'}>
        {wide ? (
          <View className="flex-row items-center gap-4">
            <View className="min-w-0" style={FLEX}>
              <Text
                weight="semibold"
                accessibilityRole="header"
                testID="result-exam"
                className="text-[24px] leading-8"
              >
                {exam}
              </Text>
              <Text className="text-[14px] leading-5 text-slate-500">{sub}</Text>
            </View>
            {ready ? <MarksheetButtons m={m} /> : null}
          </View>
        ) : null}
        {wide ? error : null}
        {body}
      </View>
    </PageLayout>
  );
}
