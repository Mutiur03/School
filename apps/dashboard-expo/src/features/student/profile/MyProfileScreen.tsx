/**
 * My profile: the student's photo and class, the school record of each session, the details the
 * office recorded (view only) and signing in: the password and the signed-in devices. Laptops put
 * the photo and the record in a left-hand column.
 *
 * Changing the password keeps other devices signed in, so the note after it says so and links to
 * the devices.
 */
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { ChevronRight, Lock, Smartphone } from '@/components/ui/icons';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { Note } from '@/features/finance/kit';
import { Card } from '@/features/overview/parts';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { sessionsApi } from '@/features/sessions/api';
import { useMinWidth } from '@/hooks/useBreakpoint';
import { studentYears, type StudentProfile } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { linkProps } from '@/navigation/linkProps';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { fileUrl } from '../components';
import { useMyProfile } from '../hooks';
import { Box, classLine, Figure, FLEX, LoadError, StudentPhoto } from '../parts';
import { detailRows, passwordChanged } from './model';
import { PasswordDialog, PhonePassword } from './PasswordForm';

const DEVICES = '/student/sessions';
type Size = 'phone' | 'tablet' | 'laptop';

function Identity({ p, size }: { p: StudentProfile; size: Size }) {
  const { label } = useSchoolClasses();
  const center = size !== 'tablet';
  const line = cn('text-[14px] leading-5', center && 'text-center');
  const names = (
    <View className={cn('min-w-0 gap-0.5', center && 'items-center')}>
      <Text
        weight="semibold"
        accessibilityRole="header"
        className={cn('text-[20px] leading-7', center && 'text-center')}
      >
        {p.name}
      </Text>
      <Text className={cn(line, 'text-slate-700')}>{classLine(p, label)}</Text>
      <Text selectable className={cn(line, 'text-slate-500')}>
        Login ID {p.login_id}
      </Text>
      {p.has_stipend || !p.available ? (
        <View className="mt-2 flex-row gap-1.5">
          {p.has_stipend ? <Tag label="Stipend" green /> : null}
          {p.available ? null : <Tag label="Inactive" />}
        </View>
      ) : null}
    </View>
  );
  const url = fileUrl(p.image);
  if (size === 'phone')
    return (
      <View className="items-center gap-3.5 pb-1 pt-2" testID="student-profile">
        <StudentPhoto name={p.name} url={url} width={96} />
        {names}
      </View>
    );
  return (
    <Card>
      <View
        testID="student-profile"
        className={
          size === 'tablet'
            ? 'flex-row items-center gap-5 p-5'
            : 'items-center gap-4 px-5 pb-6 pt-7'
        }
      >
        <StudentPhoto name={p.name} url={url} width={size === 'tablet' ? 96 : 112} />
        {names}
      </View>
    </Card>
  );
}

function Tag({ label, green }: { label: string; green?: boolean }) {
  return (
    <View
      className={cn(
        'h-6 justify-center rounded-full px-2.5',
        green ? 'bg-green-50' : 'bg-slate-100',
      )}
    >
      <Text size="xs" weight="semibold" className={green ? 'text-green-800' : 'text-slate-600'}>
        {label}
      </Text>
    </View>
  );
}

function Line({
  label,
  value,
  first,
  wide,
}: {
  label: string;
  value: string | null;
  first: boolean;
  wide: boolean;
}) {
  return (
    <View
      className={cn(
        !first && 'border-t border-slate-100',
        wide ? 'min-h-12 flex-row items-center gap-4 px-5 py-2.5' : 'gap-0.5 px-4 py-2.5',
      )}
    >
      <Text
        className={cn(
          'text-slate-500',
          wide ? 'w-[140px] shrink-0 text-[14px] leading-5' : 'text-[13px] leading-[18px]',
        )}
      >
        {label}
      </Text>
      <Text
        selectable
        className={cn('min-w-0 text-[15px] leading-[22px]', !value && 'text-slate-500')}
        style={wide ? FLEX : undefined}
      >
        {value ?? 'Not added'}
      </Text>
    </View>
  );
}

/** Class, section and roll of one session; every session the student was enrolled in can be picked. */
function SchoolRecord({
  base,
  thisYear,
  size,
}: {
  base: StudentProfile;
  thisYear: number;
  size: Size;
}) {
  const { label } = useSchoolClasses();
  const years = studentYears(
    base.enrollments.map((e) => e.year),
    thisYear,
  );
  const [picked, setPicked] = useState<number | null>(null);
  const year = picked !== null && years.includes(picked) ? picked : (years[0] ?? base.year);
  const q = useMyProfile(year);
  const p = q.data;
  const rows: [string, string][] = p
    ? [
        ['Class', label(p.class).replace(/^Class /, '')],
        ...(p.section && p.section !== 'ALL' ? [['Section', p.section] as [string, string]] : []),
        ['Roll', String(p.roll)],
        ...(p.group ? [['Group', p.group] as [string, string]] : []),
      ]
    : [];
  const laptop = size === 'laptop';
  let body: ReactNode;
  if (!p)
    body = q.isError ? (
      <Text className="px-5 py-4 text-[14px] leading-5 text-slate-500">
        Couldn’t load {year}. Pick it again to retry.
      </Text>
    ) : (
      <View className="px-5 py-4">
        <Skeleton height={laptop ? 110 : 46} />
      </View>
    );
  else if (laptop)
    body = rows.map(([k, v], i) => <Line key={k} label={k} value={v} first={i === 0} wide />);
  else
    body = (
      <View
        className={cn(
          'flex-row flex-wrap gap-y-3',
          size === 'tablet' ? 'gap-x-6 px-5 py-4' : 'gap-x-2.5 px-4 pb-3.5 pt-3',
        )}
      >
        {rows.map(([k, v]) =>
          k === 'Group' && size === 'phone' ? (
            <View key={k} className="w-full flex-row">
              <Figure label={k} value={v} />
            </View>
          ) : (
            <Figure key={k} label={k} value={v} />
          ),
        )}
      </View>
    );
  return (
    <Box
      title="School record"
      wide={size !== 'phone'}
      testID="school-record"
      right={
        <Select
          label="Session"
          value={year}
          onChange={(y) => {
            if (y === year && q.isError) void q.refetch();
            setPicked(y);
          }}
          options={(years.length ? years : [year]).map((y) => ({ value: y, label: String(y) }))}
          className="w-[104px]"
          testID="session-select"
        />
      }
    >
      {body}
    </Box>
  );
}

function Details({ p, wide }: { p: StudentProfile; wide: boolean }) {
  return (
    <Box
      title="Your details"
      sub="Wrong or missing? Tell the school office, only they can change these."
      wide={wide}
      testID="student-details"
    >
      {detailRows(p).map(([k, v], i) => (
        <Line key={k} label={k} value={v} first={i === 0} wide={wide} />
      ))}
    </Box>
  );
}

function SignRow({
  icon,
  title,
  sub,
  right,
  href,
  onPress,
  first,
  wide,
  testID,
}: {
  icon: LucideIcon;
  title: string;
  sub?: string;
  /** In place of the arrow; the row itself then does nothing. */
  right?: ReactNode;
  href?: string;
  onPress: () => void;
  first?: boolean;
  wide: boolean;
  testID?: string;
}) {
  const cls = cn(
    'min-h-16 flex-row items-center gap-3 py-2.5',
    wide ? 'px-5' : 'px-4',
    !first && 'border-t border-slate-100',
  );
  const body = (
    <>
      <Icon icon={icon} size={18} rawColor="#334155" />
      <View className="min-w-0" style={FLEX}>
        <Text weight="semibold" className="text-[15px] leading-5">
          {title}
        </Text>
        {sub ? <Text className="text-[13px] leading-[18px] text-slate-500">{sub}</Text> : null}
      </View>
      {right ?? <Icon icon={ChevronRight} size={16} rawColor="#64748b" />}
    </>
  );
  if (right) return <View className={cls}>{body}</View>;
  return (
    <Pressable
      accessibilityRole={href ? 'link' : 'button'}
      {...(href ? linkProps(href, onPress) : { onPress })}
      className={cn(cls, 'hover:bg-slate-50 active:bg-slate-50')}
      testID={testID}
    >
      {body}
    </Pressable>
  );
}

function SigningIn({
  wide,
  devices,
  onPassword,
}: {
  wide: boolean;
  devices: number | undefined;
  onPassword: () => void;
}) {
  const navigate = useGuardedNavigate();
  return (
    <Box title="Signing in" wide={wide}>
      <SignRow
        first
        wide={wide}
        icon={Lock}
        title="Password"
        sub="Change it if someone else may know it"
        onPress={onPassword}
        testID="open-password"
        right={
          wide ? (
            <Button
              variant="outline"
              label="Change password"
              onPress={onPassword}
              testID="open-password"
            />
          ) : undefined
        }
      />
      <SignRow
        wide={wide}
        icon={Smartphone}
        title="Signed-in devices"
        sub={
          devices === undefined ? undefined : `${devices} ${devices === 1 ? 'device' : 'devices'}`
        }
        href={DEVICES}
        onPress={() => navigate(DEVICES)}
        testID="open-devices"
      />
    </Box>
  );
}

function Loading({ laptop }: { laptop: boolean }) {
  const blocks = (hs: number[]) =>
    hs.map((h) => <Skeleton key={h} height={h} className="rounded-xl" />);
  return laptop ? (
    <View className="flex-row gap-6" testID="profile-loading" aria-busy>
      <View className="w-[360px] shrink-0 gap-6">{blocks([310, 206])}</View>
      <View className="gap-6" style={FLEX}>
        {blocks([410, 186])}
      </View>
    </View>
  ) : (
    <View className="gap-4" testID="profile-loading" aria-busy>
      {blocks([230, 128, 410])}
    </View>
  );
}

export function MyProfileScreen() {
  const { client } = useApi();
  const { resolution } = useTenant();
  const navigate = useGuardedNavigate();
  const laptop = useMinWidth('lg');
  const wide = useMinWidth('md');
  const size: Size = laptop ? 'laptop' : wide ? 'tablet' : 'phone';
  const thisYear = new Date().getFullYear();
  // This session, else the latest one the student was enrolled in (the server decides).
  const q = useMyProfile(thisYear);
  const [password, setPassword] = useState(false);
  const [changed, setChanged] = useState(false);
  const devices = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'auth-sessions'),
    queryFn: ({ signal }) => sessionsApi(client).list(signal),
  }).data?.length;

  const done = () => {
    setPassword(false);
    setChanged(true);
  };
  if (password && !wide) return <PhonePassword onBack={() => setPassword(false)} onDone={done} />;

  const p = q.data;
  let body: ReactNode;
  if (!p)
    body = q.isError ? (
      <LoadError title="Couldn’t load your profile" onRetry={() => void q.refetch()} />
    ) : (
      <Loading laptop={laptop} />
    );
  else {
    const identity = <Identity p={p} size={size} />;
    const record = <SchoolRecord base={p} thisYear={thisYear} size={size} />;
    const rest = (
      <>
        <Details p={p} wide={wide} />
        <SigningIn wide={wide} devices={devices} onPassword={() => setPassword(true)} />
      </>
    );
    body = laptop ? (
      <View className="flex-row items-start gap-6">
        <View className="w-[360px] shrink-0 gap-6">
          {identity}
          {record}
        </View>
        <View className="min-w-0 gap-6" style={FLEX}>
          {rest}
        </View>
      </View>
    ) : (
      <>
        {identity}
        {record}
        {rest}
      </>
    );
  }

  return (
    <PageLayout
      title="My profile"
      hideHeader
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      <View className={laptop ? 'gap-6' : wide ? 'gap-5' : 'gap-4'}>
        {changed ? (
          <Note
            tone="ok"
            text={passwordChanged(devices)}
            testID="profile-notice"
            action={
              devices === 1 ? undefined : (
                <Button
                  variant="outline"
                  label="See devices"
                  href={DEVICES}
                  onPress={() => navigate(DEVICES)}
                />
              )
            }
          />
        ) : null}
        {body}
      </View>
      {wide ? (
        <PasswordDialog open={password} onClose={() => setPassword(false)} onDone={done} />
      ) : null}
    </PageLayout>
  );
}
