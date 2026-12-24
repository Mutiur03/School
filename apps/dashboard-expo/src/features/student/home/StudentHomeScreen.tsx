/**
 * Student home: how today is marked, who they are, this month's attendance, the latest result with
 * its GPA, what's coming up and the latest notices. Laptops put the last two in a right-hand column
 * (2/3 + 1/3), tablets side by side under the rest. Same look as the teacher and admin homes.
 */
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { CalendarDays, ChevronRight } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { todayYmd } from '@/features/holidays/model';
import { unreadIds } from '@/features/notices/model';
import { useReadNotices } from '@/features/notices/read-state';
import { dayParts } from '@/features/overview/model';
import { Card, Greeting, OfflineBanner, Row, timeOf } from '@/features/overview/parts';
import { PushAskCard } from '@/features/push/PushAskCard';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useWeeklyOffDays } from '@/features/school/weekly-off';
import { comingUp, noticeDate, type ComingItem } from '@/features/teacher/home/model';
import { useMinWidth } from '@/hooks/useBreakpoint';
import { isApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { linkProps } from '@/navigation/linkProps';
import type { NavHref } from '@/navigation/nav-items';
import { MonthGlance } from '../attendance/parts';
import { fileUrl } from '../components';
import { longDate, MONTHS } from '../format';
import {
  classLine,
  EmptyLine,
  FailedLine,
  Figure,
  FLEX,
  LoadError,
  Section,
  StudentPhoto,
} from '../parts';
import { resultTone } from '../results/summary';
import { useStudentHome } from './hooks';
import { homeLine, offCard, type LatestResult, type StudentHome } from './model';

const PROFILE: NavHref = '/student/profile';
const ATTENDANCE: NavHref = '/student/attendance';
const RESULTS: NavHref = '/student/results';
const NOTICES: NavHref = '/student/notices';

function Me({ me, wide }: { me: StudentHome['me']; wide: boolean }) {
  const router = useRouter();
  const { label } = useSchoolClasses();
  return (
    <Card>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${me.name}, open my profile`}
        {...linkProps(PROFILE, () => router.navigate(PROFILE))}
        testID="student-hero"
        className={cn(
          'flex-row items-center hover:bg-slate-50 active:bg-slate-50',
          wide ? 'gap-[18px] px-5 py-4' : 'gap-3.5 p-3.5',
        )}
      >
        <StudentPhoto name={me.name} url={fileUrl(me.image)} width={wide ? 64 : 52} />
        <View className="min-w-0 gap-0.5" style={FLEX}>
          <Text
            weight="semibold"
            numberOfLines={2}
            testID="student-name"
            className={wide ? 'text-[20px] leading-[26px]' : 'text-[18px] leading-6'}
          >
            {me.name}
          </Text>
          <Text className="text-[14px] leading-5 text-slate-700">{classLine(me, label)}</Text>
          <Text className="text-[13px] leading-[18px] text-slate-500">Login ID {me.login_id}</Text>
        </View>
        {wide ? (
          <Text weight="medium" className="text-[13px] text-slate-500">
            My profile
          </Text>
        ) : null}
        <Icon icon={ChevronRight} size={16} rawColor="#64748b" />
      </Pressable>
    </Card>
  );
}

function Latest({
  latest,
  wide,
  onRetry,
}: {
  latest: StudentHome['latest'];
  wide: boolean;
  onRetry: () => void;
}) {
  return (
    <Section
      title="Latest result"
      link={latest ? 'All results' : undefined}
      to={RESULTS}
      wide={wide}
      testID="latest-result"
    >
      {latest === 'failed' ? (
        <FailedLine text="Couldn’t load your results." onRetry={onRetry} />
      ) : latest ? (
        <Result r={latest} wide={wide} />
      ) : (
        <EmptyLine>Results show here once the school publishes them.</EmptyLine>
      )}
    </Section>
  );
}

function Result({ r, wide }: { r: LatestResult; wide: boolean }) {
  const router = useRouter();
  const to = {
    pathname: '/student/results/[exam]',
    params: { exam: r.exam, year: String(r.year) },
  } as const;
  const href = `/student/results/${encodeURIComponent(r.exam)}?year=${r.year}`;
  const s = r.summary;
  return (
    <View className={wide ? 'flex-row items-center gap-6 px-5 py-4' : 'gap-3.5 px-4 py-3.5'}>
      <View className="min-w-0 gap-0.5" style={wide ? FLEX : undefined}>
        <Text weight="semibold" numberOfLines={2} className="text-[17px] leading-6">
          {r.exam}
        </Text>
        <Text className="text-[13px] leading-[18px] text-slate-500">
          {r.date ? `Published ${longDate(r.date)}` : `Session ${r.year}`}
        </Text>
      </View>
      <View className={cn('flex-row', wide ? 'w-[300px] shrink-0 gap-7' : 'gap-2.5')}>
        <Figure label="GPA" value={s.gpa} />
        <Figure label="Result" value={s.result ?? 'Pending'} tone={resultTone(s)} />
        <Figure label="Total" value={s.total} />
      </View>
      <Button
        variant="outline"
        size={wide ? 'default' : 'lg'}
        className={wide ? 'h-11' : undefined}
        label="View result"
        href={href}
        onPress={() => router.navigate(to as never)}
        testID="view-result"
      />
    </View>
  );
}

function OffCard({ title, text }: { title: string; text: string }) {
  return (
    <Card>
      <View className="flex-row items-start gap-3 p-3.5" testID="no-school">
        <View className="h-9 w-9 items-center justify-center rounded-full bg-slate-100">
          <Icon icon={CalendarDays} size={18} rawColor="#64748b" />
        </View>
        <View className="min-w-0 gap-0.5" style={FLEX}>
          <Text weight="semibold" className="text-[16px] leading-[22px]">
            {title}
          </Text>
          <Text className="text-[14px] leading-5 text-slate-500">{text}</Text>
        </View>
      </View>
    </Card>
  );
}

function ComingRows({ items, wide }: { items: ComingItem[]; wide: boolean }) {
  if (!items.length) return <EmptyLine>Nothing planned yet.</EmptyLine>;
  return items.map((u, i) => {
    const d = dayParts(u.date);
    return (
      <Row
        key={u.key}
        first={i === 0}
        className={cn('min-h-[60px] border-slate-100 py-2', wide ? 'px-5' : 'px-3.5')}
      >
        <View className="w-11 items-center rounded-lg border border-slate-200 py-1">
          <Text weight="semibold" className="text-[10px] leading-3 text-slate-500">
            {d.mon}
          </Text>
          <Text weight="bold" tabular className="text-[17px] leading-5">
            {d.dd}
          </Text>
        </View>
        <View className="min-w-0" style={FLEX}>
          <Text weight="medium" numberOfLines={1} className="text-[15px] leading-5">
            {u.title}
          </Text>
          {u.sub ? (
            <Text numberOfLines={1} className="text-[13px] leading-[17px] text-slate-500">
              {u.sub}
            </Text>
          ) : null}
        </View>
        {u.chip ? (
          <View className="rounded-full bg-emerald-100 px-2 py-0.5">
            <Text size="xs" weight="semibold" className="text-emerald-700">
              {u.chip}
            </Text>
          </View>
        ) : null}
      </Row>
    );
  });
}

function NoticeRows({
  notices,
  today,
  wide,
  onRetry,
}: {
  notices: StudentHome['notices'];
  today: string;
  wide: boolean;
  onRetry: () => void;
}) {
  const router = useRouter();
  const { read, loaded } = useReadNotices('student');
  if (!notices) return <FailedLine text="Couldn’t load notices." onRetry={onRetry} />;
  if (!notices.length) return <EmptyLine>No notices yet.</EmptyLine>;
  const unread = loaded ? unreadIds(notices, read) : new Set<number>();
  return notices.slice(0, 3).map((n, i) => {
    const fresh = unread.has(n.id);
    const to = { pathname: NOTICES, params: { id: String(n.id) } } as const;
    return (
      <Row
        key={n.id}
        first={i === 0}
        role="link"
        label={`${fresh ? 'New: ' : ''}${n.title}`}
        href={to}
        onPress={() => router.navigate(to)}
        className={cn('min-h-[52px] gap-2.5 border-slate-100 py-2', wide ? 'px-5' : 'px-3.5')}
      >
        <View className={cn('h-2 w-2 rounded-full', fresh ? 'bg-blue-600' : 'bg-transparent')} />
        <Text
          weight={fresh ? 'semibold' : 'medium'}
          numberOfLines={1}
          style={FLEX}
          className="text-[15px] leading-5"
        >
          {n.title}
        </Text>
        <Text size="xs" tabular className="text-slate-500">
          {noticeDate(n, today)}
        </Text>
      </Row>
    );
  });
}

function Loading() {
  return (
    <View className="gap-5" testID="student-home-loading" aria-busy>
      <View className="gap-2">
        <Skeleton width={150} height={12} className="rounded-md" />
        <Skeleton width={190} height={24} className="rounded-lg" />
        <Skeleton width={200} height={12} className="rounded-md" />
      </View>
      {[96, 150, 200, 180].map((h) => (
        <Skeleton key={h} height={h} className="rounded-xl" />
      ))}
    </View>
  );
}

export function StudentHomeScreen() {
  const wide = useMinWidth('md');
  const split = useWindowDimensions().width >= 1280;
  const today = todayYmd();
  const home = useStudentHome(today);
  const { days: offDays } = useWeeklyOffDays();
  const refresh = () => void home.refetch();

  let body: ReactNode;
  let banner: ReactNode = null;
  if (!home.data) {
    body = home.isError ? (
      <LoadError title="Couldn’t load your home page" onRetry={refresh} />
    ) : (
      <Loading />
    );
  } else {
    const { me, attendance, latest, notices, date } = home.data;
    const since = timeOf(home.dataUpdatedAt);
    const off = offCard(today, offDays, home.data.holidays);
    // Kept from another day: today's mark isn't known.
    const mark = attendance && { ...attendance, today: date === today ? attendance.today : null };
    const month = MONTHS[Number(date.slice(5, 7)) - 1] ?? '';
    if (home.isError) {
      const offline = isApiError(home.error) && home.error.isTransport;
      banner = (
        <OfflineBanner
          at={home.dataUpdatedAt}
          onRetry={refresh}
          text={`${offline ? 'No connection' : 'Couldn’t refresh'}. Showing ${since}.`}
        />
      );
    }
    const main = (
      <>
        {off ? <OffCard {...off} /> : null}
        <Me me={me} wide={wide} />
        <Section
          title={`Attendance in ${month}`}
          link={attendance?.month.total ? 'See calendar' : undefined}
          to={ATTENDANCE}
          wide={wide}
          testID="home-attendance"
        >
          {!attendance ? (
            <FailedLine text="Couldn’t load your attendance." onRetry={refresh} />
          ) : attendance.month.total ? (
            <MonthGlance s={attendance.month} wide={wide} />
          ) : (
            <EmptyLine>No days marked yet this month.</EmptyLine>
          )}
        </Section>
        <Latest latest={latest} wide={wide} onRetry={refresh} />
      </>
    );
    const coming = (
      <Section title="Coming up" wide={wide} testID="home-coming">
        <ComingRows items={comingUp(home.data, today, 3)} wide={wide} />
      </Section>
    );
    const latestNotices = (
      <Section
        title="Latest notices"
        link={notices?.length ? 'All notices' : undefined}
        to={NOTICES}
        wide={wide}
        testID="home-notices"
      >
        <NoticeRows notices={notices} today={today} wide={wide} onRetry={refresh} />
      </Section>
    );
    body = (
      <>
        <Greeting
          now={new Date()}
          sub={home.isError ? `This may have changed since ${since}.` : homeLine(mark, !!off)}
          wide={wide}
        />
        <PushAskCard wide={wide} />
        {split ? (
          <View className="flex-row items-start gap-6">
            <View className="gap-6" style={{ flex: 2 }}>
              {main}
            </View>
            <View className="gap-6" style={FLEX}>
              {coming}
              {latestNotices}
            </View>
          </View>
        ) : wide ? (
          <>
            <View className="gap-4">{main}</View>
            <View className="flex-row items-start gap-4">
              <View style={FLEX}>{coming}</View>
              <View style={FLEX}>{latestNotices}</View>
            </View>
          </>
        ) : (
          <>
            {main}
            {coming}
            {latestNotices}
          </>
        )}
      </>
    );
  }

  return (
    <View className="min-h-0" style={FLEX}>
      {banner}
      <PageLayout title="Home" hideHeader onRefresh={refresh} refreshing={home.isRefetching}>
        <View className={wide ? 'gap-6' : 'gap-5'}>{body}</View>
      </PageLayout>
    </View>
  );
}
