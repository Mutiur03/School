/**
 * Teacher home: a card for each class the teacher is class teacher of (today's attendance, exam
 * marks, links that open that class), then Coming up and Latest notices. Laptops put the two
 * lists in a right-hand column (2/3 + 1/3) from 1030px of content, tablets side by side under the
 * cards. A teacher without a class gets the pages every teacher can use. Admin home's look.
 */
import { useRouter } from 'expo-router';
import { useScrollMemory } from '@/navigation/page-memory';
import { useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, View, type LayoutChangeEvent } from 'react-native';
import { PageWidth } from '@/components/layout/PageWidth';
import { Button } from '@/components/ui/Button';
import {
  Bell,
  CalendarCheck,
  CalendarDays,
  Footprints,
  GraduationCap,
  TriangleAlert,
} from '@/components/ui/icons';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { ScrollView } from '@/components/ui/ScrollView';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { todayYmd } from '@/features/holidays/model';
import { unreadIds } from '@/features/notices/model';
import { useReadNotices } from '@/features/notices/read-state';
import { dayParts } from '@/features/overview/model';
import {
  Card,
  Greeting,
  OfflineBanner,
  Row,
  SectionTitle,
  TextLink,
  timeOf,
  WideListCard,
} from '@/features/overview/parts';
import { useWeeklyOffDays } from '@/features/school/weekly-off';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { isApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { linkProps } from '@/navigation/linkProps';
import type { NavHref } from '@/navigation/nav-items';
import { useTheme } from '@/theme/ThemeProvider';
import { ClassCard, type AttendanceState } from './ClassCard';
import { useOpenClass, useTeacherHome } from './hooks';
import {
  comingUp,
  homeLine,
  noticeDate,
  offToday,
  type ComingItem,
  type HomeClass,
  type HomeNotice,
} from './model';

const FLEX = { flex: 1 } as const;
const NOTICES: NavHref = '/teacher/notices';

const PAGES: { label: string; icon: LucideIcon; to: NavHref }[] = [
  { label: 'Attendance', icon: CalendarCheck, to: '/teacher/attendance' },
  { label: 'Running Away', icon: Footprints, to: '/teacher/attendance-double' },
  { label: 'Students', icon: GraduationCap, to: '/teacher/students' },
  { label: 'Notices', icon: Bell, to: NOTICES },
];

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <Card>
      <View
        accessibilityRole="alert"
        testID="error-state"
        className="items-center gap-3 px-5 py-12"
      >
        <View className="bg-muted h-14 w-14 items-center justify-center rounded-full">
          <Icon icon={TriangleAlert} size={24} color="mutedForeground" />
        </View>
        <View className="gap-1">
          <Text weight="semibold" className="text-center text-[17px] leading-6">
            Couldn’t load the dashboard
          </Text>
          <Text size="sm" color="mutedForeground" className="text-center">
            Check the internet and try again.
          </Text>
        </View>
        <Button label="Try again" onPress={onRetry} />
      </View>
    </Card>
  );
}

function PageTiles() {
  const router = useRouter();
  const { shadows } = useTheme();
  return (
    <View className="flex-row gap-2" accessibilityLabel="Pages">
      {PAGES.map((p) => (
        <Pressable
          key={p.label}
          accessibilityRole="link"
          {...linkProps(p.to, () => router.navigate(p.to))}
          className="border-border bg-card active:bg-muted/60 hover:bg-muted/50 min-h-[84px] items-center justify-center gap-1.5 rounded-xl border py-2"
          style={[FLEX, { boxShadow: shadows.sm }]}
        >
          <View className="bg-muted h-9 w-9 items-center justify-center rounded-full">
            <Icon icon={p.icon} size={18} />
          </View>
          <Text weight="medium" className="text-center text-[11.5px] leading-[15px]">
            {p.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function InfoCard({ icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <Card>
      <View className="flex-row items-start gap-3 p-3.5">
        <View className="bg-muted h-9 w-9 items-center justify-center rounded-full">
          <Icon icon={icon} size={18} color="mutedForeground" />
        </View>
        <View style={FLEX} className="gap-0.5">
          <Text weight="semibold" className="text-base leading-[22px]">
            {title}
          </Text>
          <Text size="sm" color="mutedForeground">
            {text}
          </Text>
        </View>
      </View>
    </Card>
  );
}

function ComingList({ items }: { items: ComingItem[] }) {
  if (!items.length) {
    return (
      <Text size="sm" color="mutedForeground" className="px-3.5 py-[18px]">
        Nothing planned yet.
      </Text>
    );
  }
  return (
    <>
      {items.map((u, i) => {
        const d = dayParts(u.date);
        return (
          <Row key={u.key} first={i === 0} className="min-h-[60px] px-3.5 py-2">
            <View className="border-border w-11 items-center rounded-lg border py-1">
              <Text weight="semibold" color="mutedForeground" className="text-[10px] leading-3">
                {d.mon}
              </Text>
              <Text weight="bold" tabular className="text-[17px] leading-5">
                {d.dd}
              </Text>
            </View>
            <View style={FLEX}>
              <Text weight="medium" numberOfLines={1} className="text-[15px] leading-5">
                {u.title}
              </Text>
              {u.sub ? (
                <Text
                  color="mutedForeground"
                  numberOfLines={1}
                  className="text-[13px] leading-[17px]"
                >
                  {u.sub}
                </Text>
              ) : null}
            </View>
            {u.chip ? (
              <View className="rounded-full bg-emerald-100 px-2 py-0.5">
                <Text size="xs" weight="semibold" style={{ color: '#007a55' }}>
                  {u.chip}
                </Text>
              </View>
            ) : null}
          </Row>
        );
      })}
    </>
  );
}

function NoticeRows({
  notices,
  unread,
  today,
}: {
  notices: readonly HomeNotice[];
  unread: ReadonlySet<number>;
  today: string;
}) {
  const router = useRouter();
  if (!notices.length) {
    return (
      <Text size="sm" color="mutedForeground" className="px-3.5 py-[18px]">
        No notices posted yet.
      </Text>
    );
  }
  return (
    <>
      {notices.map((n, i) => {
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
            className="min-h-[52px] px-3.5 py-2"
          >
            <View
              className={cn(
                '-mr-0.5 h-2 w-2 rounded-full',
                fresh ? 'bg-blue-600' : 'bg-transparent',
              )}
            />
            <Text
              weight={fresh ? 'semibold' : 'medium'}
              numberOfLines={1}
              style={FLEX}
              className="text-[15px] leading-5"
            >
              {n.title}
            </Text>
            <Text size="xs" color="mutedForeground" tabular>
              {noticeDate(n, today)}
            </Text>
          </Row>
        );
      })}
    </>
  );
}

function Loading({ wide }: { wide: boolean }) {
  return (
    <View
      className="gap-5"
      testID="teacher-home-loading"
      aria-busy
      accessibilityLabel="Loading dashboard"
    >
      <View className="gap-2">
        <Skeleton width={150} height={12} className="rounded-md" />
        <Skeleton width={190} height={24} className="rounded-lg" />
        <Skeleton width={240} height={12} className="rounded-md" />
      </View>
      <Skeleton height={wide ? 186 : 236} className="rounded-xl" />
      <Skeleton height={wide ? 186 : 236} className="rounded-xl" />
      <Skeleton height={120} className="rounded-xl" />
    </View>
  );
}

export function TeacherHomeScreen() {
  const wide = useBreakpoint() === 'desktop';
  const lg = useMinWidth('lg');
  const [cw, setCw] = useState(0);
  const today = todayYmd();
  const home = useTeacherHome(today);
  const { days: offDays } = useWeeklyOffDays();
  const { read, loaded } = useReadNotices('teacher');
  const openClass = useOpenClass(Number(today.slice(0, 4)));

  const refresh = () => void home.refetch();
  const pad = wide ? (lg ? 32 : 24) : 16;
  const split = cw >= 1030;
  const memory = useScrollMemory('page');
  const frame = (body: ReactNode, top?: ReactNode) => (
    <View className="bg-background" style={FLEX}>
      {top}
      <ScrollView
        {...memory}
        style={FLEX}
        onLayout={(e: LayoutChangeEvent) => setCw(Math.round(e.nativeEvent.layout.width))}
        refreshControl={<RefreshControl refreshing={home.isRefetching} onRefresh={refresh} />}
        contentContainerStyle={{ padding: pad, paddingBottom: wide ? pad : 24 }}
      >
        <PageWidth style={{ gap: wide ? 24 : 20 }}>{body}</PageWidth>
      </ScrollView>
    </View>
  );

  if (!home.data) {
    return frame(home.isError ? <LoadError onRetry={refresh} /> : <Loading wide={wide} />);
  }

  const { classes, date } = home.data;
  // Kept from another day: the classes still stand, their attendance doesn't.
  const current = date === today;
  const off = offToday(today, offDays, home.data.holidays);
  const since = timeOf(home.dataUpdatedAt);
  const offline = isApiError(home.error) && home.error.isTransport;
  const line = home.isError
    ? `Attendance may have changed since ${since}.`
    : homeLine(current ? classes : [], !!off);
  const stateOf = (c: HomeClass): AttendanceState =>
    current && c.done ? 'taken' : off ? 'off' : current ? 'todo' : 'unknown';

  const unread = loaded ? unreadIds(home.data.notices, read) : new Set<number>();
  const coming = <ComingList items={comingUp(home.data, today, 3)} />;
  const notices = (
    <NoticeRows notices={home.data.notices.slice(0, 3)} unread={unread} today={today} />
  );
  const lists = wide
    ? [
        <WideListCard key="coming" title="Coming up">
          {coming}
        </WideListCard>,
        <WideListCard key="notices" title="Latest notices" link="All notices" to={NOTICES}>
          {notices}
        </WideListCard>,
      ]
    : [
        <View key="coming" className="gap-2">
          <SectionTitle title="Coming up" wide={false} />
          <Card>{coming}</Card>
        </View>,
        <View key="notices" className="gap-2">
          <SectionTitle title="Latest notices" wide={false}>
            <TextLink label="All notices" to={NOTICES} />
          </SectionTitle>
          <Card>{notices}</Card>
        </View>,
      ];

  const main = (
    <View style={{ gap: wide ? 24 : 20 }}>
      {off ? <InfoCard icon={CalendarDays} title="No school today" text={off.text} /> : null}
      {classes.length ? (
        <View style={{ gap: wide ? 16 : 12 }}>
          {classes.map((c) => (
            <ClassCard
              key={`${c.cls}|${c.section}`}
              c={c}
              state={stateOf(c)}
              today={today}
              wide={wide}
              onOpen={(page, x) => void openClass(page, x)}
            />
          ))}
        </View>
      ) : (
        <>
          <PageTiles />
          <InfoCard
            icon={GraduationCap}
            title="You’re not a class teacher yet"
            text="You can take attendance for any class. Marks and results open once the head teacher gives you a class."
          />
        </>
      )}
    </View>
  );

  return frame(
    <>
      <Greeting now={new Date()} sub={line} wide={wide} />
      {split ? (
        <View className="flex-row items-start gap-6">
          <View style={{ flex: 2 }}>{main}</View>
          <View style={FLEX} className="gap-6">
            {lists}
          </View>
        </View>
      ) : (
        <>
          {main}
          {wide ? (
            <View className="flex-row items-start gap-4">
              {lists.map((l) => (
                <View key={l.key} style={FLEX}>
                  {l}
                </View>
              ))}
            </View>
          ) : (
            lists
          )}
        </>
      )}
    </>,
    home.isError ? (
      <OfflineBanner
        at={home.dataUpdatedAt}
        onRetry={refresh}
        text={`${offline ? 'No connection' : 'Couldn’t refresh'}. Showing ${since}.`}
      />
    ) : null,
  );
}
