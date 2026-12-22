/**
 * Settings, as in the settings mockup: one place for the school's settings.
 * - Laptop (1024px and up): two columns. Left: the read-only school profile and "Week and
 *   classes" (weekly off days with Change, classes and sections). Right: "More settings" rows
 *   that open Admission, SMS, Billing and School codes with a one-line status each, "About this
 *   app" (version, last update, connection, technical details) and "Your account".
 * - Tablet: the same cards stacked, the profile in one column.
 * - Phone: a grouped list. The school card opens "School profile", "About this app" opens its
 *   own page with the technical details; Android's back button returns to the list.
 * The profile is set by the platform team (read-only here). Only weekly off days is saved from
 * this page, with the same sheet as Holidays. Everything is read from existing endpoints.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Platform, Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  CreditCard,
  Globe,
  Layers,
  Lock,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { ROLE_LABEL } from '@/features/auth/login-form';
import { SavedLine, useWeeklyOffChange } from '@/features/holidays/WeeklyOffDays';
import { offDaysText, WEEKDAY_SHORT } from '@/features/school/weekly-off';
import { appConfig, configIssues } from '@/config/env';
import { useMinWidth } from '@/hooks/useBreakpoint';
import type { PublicSchoolInfo } from '@/lib/api';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { useSession } from '@/session/ApiProvider';
import { useTenant } from '@/tenant/TenantProvider';
import {
  classesSummary,
  contactRows,
  phoneSchoolLine,
  profileRows,
  schoolLine,
  type ContactKind,
} from './model';
import {
  Card,
  CardHead,
  GroupLabel,
  InfoNote,
  KV,
  ListRow,
  Pill,
  SchoolLogo,
  IconTile,
} from './parts';
import { clock, useAppBuild, useSettingsData, type LinkedRow } from './useSettingsData';

const LINKED_ICON: Record<LinkedRow['id'], LucideIcon> = {
  admission: ClipboardList,
  sms: MessageSquare,
  billing: CreditCard,
  codes: QrCode,
};

const CONTACT_ICON: Record<ContactKind, LucideIcon> = {
  phone: Phone,
  email: Mail,
  address: MapPin,
  website: Globe,
};

const FOUND_BY: Record<string, string> = {
  'page-host': 'Web address',
  'api-host': 'App setup',
  'school-code': 'School code',
  'dev-override': 'Developer setting',
  platform: 'Platform',
  unresolved: 'Not found',
};

const NOTE_LEAD = 'Set by the platform team.';

type Data = ReturnType<typeof useSettingsData>;
type OffDays = ReturnType<typeof useWeeklyOffChange>;

/** Connection to the server, read from the school details request. */
function useConnection(info: Data['info']) {
  const state = info.isFetching
    ? 'run'
    : info.isError
      ? 'error'
      : info.data
        ? 'ok'
        : ('idle' as const);
  return {
    state,
    checkedAt: info.dataUpdatedAt,
    check: () => void info.refetch(),
  };
}

function ConnectionValue({
  conn,
  showTime,
}: {
  conn: ReturnType<typeof useConnection>;
  showTime?: boolean;
}) {
  if (conn.state === 'run') return <Pill label="Checking…" tone="grey" />;
  if (conn.state === 'error') return <Pill label="Not connected" tone="red" />;
  if (conn.state !== 'ok') return null;
  return (
    <>
      <Pill label="Connected" tone="green" />
      {showTime && conn.checkedAt ? (
        <Text size="sm" color="mutedForeground" tabular>
          Checked at {clock(conn.checkedAt)}
        </Text>
      ) : null}
    </>
  );
}

function TechnicalRows({ first = true }: { first?: boolean }) {
  const { resolution } = useTenant();
  const session = useSession();
  const env = appConfig.appEnv;
  let server = 'Same as this site';
  if (appConfig.apiBaseUrl) {
    try {
      server = new URL(appConfig.apiBaseUrl).host;
    } catch {
      server = appConfig.apiBaseUrl;
    }
  }
  const role = session.user?.role;
  return (
    <>
      <KV
        first={first}
        width={120}
        label="Environment"
        value={
          <Pill
            label={env.charAt(0).toUpperCase() + env.slice(1)}
            tone={env === 'production' ? 'green' : 'amber'}
          />
        }
      />
      <KV width={120} label="School key" value={resolution.tenantKey} />
      <KV width={120} label="Found by" value={FOUND_BY[resolution.source] ?? resolution.source} />
      <KV width={120} label="Server" value={server} />
      <KV
        width={120}
        label="Signed in as"
        value={role && role in ROLE_LABEL ? ROLE_LABEL[role as keyof typeof ROLE_LABEL] : '—'}
      />
      {configIssues.map((issue) => (
        <KV key={issue.message} width={120} label={issue.key} value={issue.message} />
      ))}
    </>
  );
}

// ---------- laptop and tablet ----------

function ProfileCard({ info, compact }: { info: PublicSchoolInfo; compact: boolean }) {
  const { branding } = useTenant();
  const rows = profileRows(info);
  const contacts = contactRows(info);
  return (
    <Card>
      <GroupLabel className="px-4 pt-3">SCHOOL PROFILE</GroupLabel>
      <View className="flex-row items-center gap-3.5 px-4 pb-3.5 pt-[18px]">
        <SchoolLogo uri={branding.logoUrl} name={info.name} />
        <View className="min-w-0" style={{ flex: 1 }}>
          <Text size="lg" weight="bold" accessibilityRole="header">
            {info.name}
          </Text>
          {info.nameBn ? (
            <Text size="sm" className="text-slate-600">
              {info.nameBn}
            </Text>
          ) : null}
          <Text size="sm" color="mutedForeground">
            {schoolLine(info)}
          </Text>
        </View>
      </View>
      <View className={cn2(compact)}>
        <View style={compact ? undefined : { flex: 1.2 }}>
          {rows.map((r) => (
            <KV key={r.label} width={130} label={r.label} value={r.value} />
          ))}
        </View>
        <View style={compact ? undefined : { flex: 1 }}>
          {contacts.map((c) => (
            <View
              key={c.kind}
              className="flex-row items-center gap-2.5 border-t border-slate-100 py-2"
            >
              <Icon icon={CONTACT_ICON[c.kind]} size={16} rawColor="#64748b" />
              <Text size="sm" color="mutedForeground" style={{ width: 72 }}>
                {c.label}
              </Text>
              <Text
                size="sm"
                weight="medium"
                numberOfLines={1}
                selectable
                className="min-w-0"
                style={{ flex: 1 }}
              >
                {c.value}
              </Text>
            </View>
          ))}
        </View>
      </View>
      <View className="px-4 pb-4 pt-2">
        <InfoNote lead={NOTE_LEAD}>
          To change the name, logo or contact details, ask your platform admin.
        </InfoNote>
      </View>
    </Card>
  );
}

/** Two columns side by side on laptop, one under the other on tablet. */
const cn2 = (compact: boolean) => (compact ? 'px-4 pb-1.5' : 'flex-row gap-7 px-4 pb-1.5');

function WeekCard({ info, off }: { info: PublicSchoolInfo; off: OffDays }) {
  return (
    <Card>
      <CardHead
        icon={CalendarDays}
        title="Week and classes"
        sub="Used across attendance, holidays and exams"
      />
      <View className="px-4 pb-3.5">
        <View className="flex-row items-center gap-3 rounded-[10px] bg-slate-50 p-3">
          <View className="min-w-0" style={{ flex: 1 }}>
            <Text size="sm" weight="semibold" className="mb-2">
              Weekly off days
            </Text>
            <View
              accessibilityRole="list"
              className="flex-row flex-wrap gap-2"
              testID="settings-off-days"
            >
              {off.ready
                ? off.days.map((d) => (
                    <View
                      key={d}
                      accessibilityRole="text"
                      className="h-[30px] items-center justify-center rounded-full bg-slate-900 px-2.5"
                    >
                      <Text size="sm" weight="semibold" color="background">
                        {WEEKDAY_SHORT[d]}
                      </Text>
                    </View>
                  ))
                : null}
              {off.ready && off.days.length === 0 ? <Text size="sm">No weekly off day</Text> : null}
            </View>
            <Text size="sm" color="mutedForeground" className="mt-2">
              Attendance, holidays and the routine skip these days.
            </Text>
          </View>
          <Button
            variant="outline"
            size="sm"
            icon={Pencil}
            label="Change"
            onPress={off.open}
            disabled={!off.ready}
            accessibilityLabel="Change weekly off days"
            testID="weekly-off-change"
          />
        </View>
        {off.saved ? (
          <View className="mt-2">
            <SavedLine />
          </View>
        ) : null}
      </View>
      <View className="px-4 pb-4">
        <View className="flex-row items-center gap-3 rounded-[10px] bg-slate-50 p-3">
          <View className="min-w-0" style={{ flex: 1 }}>
            <Text size="sm" weight="semibold">
              Classes and sections
            </Text>
            <Text size="sm" color="mutedForeground" tabular>
              {classesSummary(info.classes ?? [])}
            </Text>
          </View>
          <Text size="sm" color="mutedForeground">
            Set by platform
          </Text>
        </View>
      </View>
    </Card>
  );
}

function LinkedCard({ linked }: { linked: LinkedRow[] }) {
  const navigate = useGuardedNavigate();
  return (
    <Card>
      <GroupLabel className="px-4 pb-2.5 pt-3.5">MORE SETTINGS</GroupLabel>
      {linked.map((r) => (
        <Pressable
          key={r.id}
          accessibilityRole="link"
          accessibilityLabel={`${r.title}. ${r.status.line}. ${r.label}`}
          onPress={() => navigate(r.href)}
          className="hover:bg-accent active:bg-accent flex-row items-center gap-3 border-t border-slate-100 px-4 py-3"
          testID={`settings-link-${r.id}`}
        >
          <IconTile icon={LINKED_ICON[r.id]} />
          <View className="min-w-0" style={{ flex: 1 }}>
            <View className="flex-row items-center gap-2">
              <Text weight="semibold" className="text-[15px]">
                {r.title}
              </Text>
              {r.status.pill ? (
                <Pill label={r.status.pill.label} tone={r.status.pill.tone} />
              ) : null}
            </View>
            {r.status.line ? (
              <Text size="sm" color="mutedForeground" tabular numberOfLines={1}>
                {r.status.line}
              </Text>
            ) : null}
          </View>
          <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
        </Pressable>
      ))}
    </Card>
  );
}

function AboutCard({ conn }: { conn: ReturnType<typeof useConnection> }) {
  const build = useAppBuild();
  const [details, setDetails] = useState(false);
  return (
    <Card>
      <CardHead icon={Smartphone} title="About this app" />
      <View className="px-4 pb-1.5">
        <KV first width={120} label="App version" value={build.version} />
        {build.lastUpdate ? <KV width={120} label="Last update" value={build.lastUpdate} /> : null}
        <KV width={120} label="Connection" value={<ConnectionValue conn={conn} showTime />} />
        {details ? <TechnicalRows first={false} /> : null}
      </View>
      <View className="flex-row flex-wrap gap-2 px-4 pb-4 pt-2">
        <Button
          variant="outline"
          size="sm"
          icon={RefreshCw}
          label={conn.state === 'run' ? 'Checking…' : 'Check connection'}
          disabled={conn.state === 'run'}
          onPress={conn.check}
          testID="settings-check-connection"
        />
        <Button
          variant="ghost"
          size="sm"
          icon={details ? ChevronUp : ChevronDown}
          label="Technical details"
          accessibilityState={{ expanded: details }}
          onPress={() => setDetails((v) => !v)}
          testID="settings-technical"
        />
      </View>
    </Card>
  );
}

function AccountCard() {
  const session = useSession();
  const navigate = useGuardedNavigate();
  const name = session.user?.name ?? session.user?.username ?? 'Admin';
  return (
    <Card>
      <CardHead icon={ShieldCheck} title="Your account" sub={`Signed in as ${name}`} />
      <View className="flex-row flex-wrap gap-2 px-4 pb-4">
        <Button
          variant="outline"
          size="sm"
          icon={Lock}
          label="Signed-in devices"
          onPress={() => navigate('/sessions')}
        />
        <Button
          variant="outline"
          size="sm"
          icon={LogOut}
          label="Sign out"
          onPress={() => void session.signOut()}
          testID="settings-sign-out"
        />
      </View>
    </Card>
  );
}

function SkeletonCard({ lines }: { lines: `${number}%`[] }) {
  return (
    <Card>
      <View className="flex-row items-center gap-3 p-4">
        <Skeleton width={48} height={48} className="rounded-xl" />
        <View className="gap-2" style={{ flex: 1 }}>
          <Skeleton width="50%" height={16} />
          <Skeleton width="30%" height={12} />
        </View>
      </View>
      {lines.map((w, i) => (
        <View key={i} className="px-4 py-2.5">
          <Skeleton width={w} height={14} />
        </View>
      ))}
    </Card>
  );
}

/** "Couldn't load school details" with Try again, in place of the profile. */
function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <Card>
      <View
        accessibilityRole="alert"
        className="items-center gap-2 px-4 py-[22px]"
        testID="settings-error"
      >
        <View className="h-11 w-11 items-center justify-center rounded-full bg-red-50">
          <Icon icon={WifiOff} size={22} rawColor="#b91c1c" />
        </View>
        <Text size="base" weight="bold" className="text-center">
          Couldn’t load school details
        </Text>
        <Text size="sm" color="mutedForeground" className="text-center">
          Check the internet connection and try again.
        </Text>
        <View className="mt-1">
          <Button variant="outline" icon={RefreshCw} label="Try again" onPress={onRetry} />
        </View>
      </View>
    </Card>
  );
}

function WideSettings({ data, off, laptop }: { data: Data; off: OffDays; laptop: boolean }) {
  const { info, linked } = data;
  const conn = useConnection(info);
  const { branding } = useTenant();
  const loading = info.isPending;
  const failed = !info.data && info.isError;
  const short = info.data?.shortName ?? branding.shortName ?? branding.displayName;

  const left = loading ? (
    <>
      <SkeletonCard lines={['70%', '55%', '62%', '48%', '66%']} />
      <SkeletonCard lines={['80%', '40%']} />
    </>
  ) : failed || !info.data ? (
    <LoadError onRetry={conn.check} />
  ) : (
    <>
      <ProfileCard info={info.data} compact={!laptop} />
      <WeekCard info={info.data} off={off} />
    </>
  );

  return (
    <PageLayout
      title="Settings"
      description={loading ? 'Loading…' : `School-wide settings for ${short}`}
    >
      {laptop ? (
        <View className="flex-row items-start gap-5" testID="settings-page">
          <View className="min-w-0 gap-5" style={{ flex: 1.25 }}>
            {left}
          </View>
          <View className="min-w-0 gap-5" style={{ flex: 1 }}>
            <LinkedCard linked={linked} />
            {loading ? <SkeletonCard lines={['60%', '45%']} /> : <AboutCard conn={conn} />}
            {loading ? null : <AccountCard />}
          </View>
        </View>
      ) : (
        <View className="gap-5" testID="settings-page">
          {left}
          <LinkedCard linked={linked} />
          {loading ? null : <AboutCard conn={conn} />}
        </View>
      )}
      {off.dialog}
    </PageLayout>
  );
}

// ---------- phone ----------

function PhoneSubPage({
  title,
  onBack,
  children,
  testID,
}: {
  title: string;
  onBack: () => void;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <KeyboardAwareScrollView
      contentContainerClassName="grow gap-3.5 px-3 pb-6 pt-3.5"
      testID={testID}
    >
      <View className="-ml-1 flex-row items-center gap-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to settings"
          onPress={onBack}
          className="active:bg-accent h-11 w-11 items-center justify-center rounded-full"
          testID="settings-back"
        >
          <Icon icon={ArrowLeft} size={22} />
        </Pressable>
        <Text size="xl" weight="bold" color="heading" accessibilityRole="header">
          {title}
        </Text>
      </View>
      {children}
    </KeyboardAwareScrollView>
  );
}

function PhoneProfile({ info, onBack }: { info: PublicSchoolInfo; onBack: () => void }) {
  const { branding } = useTenant();
  const rows = profileRows(info);
  const contacts = contactRows(info);
  return (
    <PhoneSubPage title="School profile" onBack={onBack} testID="settings-profile">
      <Card>
        <View className="items-center gap-1.5 px-4 py-5">
          <SchoolLogo uri={branding.logoUrl} name={info.name} size={64} />
          <Text size="lg" weight="bold" className="mt-1 text-center">
            {info.name}
          </Text>
          {info.nameBn ? (
            <Text size="sm" className="text-center text-slate-600">
              {info.nameBn}
            </Text>
          ) : null}
        </View>
      </Card>
      {rows.length ? (
        <Card className="px-3.5 py-1">
          {rows.map((r, i) => (
            <KV key={r.label} first={i === 0} width={120} label={r.label} value={r.value} />
          ))}
        </Card>
      ) : null}
      {contacts.length ? (
        <Card>
          {contacts.map((c, i) => (
            <ListRow
              key={c.kind}
              icon={CONTACT_ICON[c.kind]}
              title={c.value}
              sub={c.label}
              chevron={false}
              first={i === 0}
            />
          ))}
        </Card>
      ) : null}
      <InfoNote lead={NOTE_LEAD}>Ask your platform admin to change these.</InfoNote>
    </PhoneSubPage>
  );
}

function PhoneAbout({
  conn,
  onBack,
}: {
  conn: ReturnType<typeof useConnection>;
  onBack: () => void;
}) {
  const build = useAppBuild();
  return (
    <PhoneSubPage title="About this app" onBack={onBack} testID="settings-about">
      <Card>
        <View className="px-3.5 pb-1.5 pt-1">
          <KV first width={120} label="Version" value={build.version} />
          {build.lastUpdate ? (
            <KV width={120} label="Last update" value={build.lastUpdate} />
          ) : null}
          <KV width={120} label="Connection" value={<ConnectionValue conn={conn} />} />
        </View>
        <View className="px-3.5 pb-3.5 pt-1.5">
          <Button
            variant="outline"
            size="lg"
            icon={RefreshCw}
            label={conn.state === 'run' ? 'Checking…' : 'Check connection'}
            disabled={conn.state === 'run'}
            onPress={conn.check}
            className="w-full"
            testID="settings-check-connection"
          />
        </View>
      </Card>
      <View>
        <GroupLabel className="px-1 pb-1.5">TECHNICAL DETAILS</GroupLabel>
        <Card className="px-3.5 py-1">
          <TechnicalRows />
        </Card>
      </View>
      <Text size="sm" color="mutedForeground" className="px-1">
        Share these with support if something isn’t working.
      </Text>
    </PhoneSubPage>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View>
      <GroupLabel className="px-1 pb-1.5">{label}</GroupLabel>
      <Card>{children}</Card>
    </View>
  );
}

function PhoneSettings({ data, off }: { data: Data; off: OffDays }) {
  const { info, linked, sessions } = data;
  const conn = useConnection(info);
  const build = useAppBuild();
  const navigate = useGuardedNavigate();
  const session = useSession();
  const { branding } = useTenant();
  const [view, setView] = useState<'main' | 'profile' | 'about'>('main');

  useEffect(() => {
    if (view === 'main' || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setView('main');
      return true;
    });
    return () => sub.remove();
  }, [view]);

  if (view === 'profile' && info.data)
    return <PhoneProfile info={info.data} onBack={() => setView('main')} />;
  if (view === 'about') return <PhoneAbout conn={conn} onBack={() => setView('main')} />;

  const failed = !info.data && info.isError;
  const name = info.data?.name ?? branding.displayName;

  return (
    <PageLayout title="Settings">
      <View className="gap-4" testID="settings-page">
        {failed ? (
          <LoadError onRetry={conn.check} />
        ) : (
          <>
            <Card>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${name}. Open school profile`}
                disabled={!info.data}
                onPress={() => setView('profile')}
                className="active:bg-accent flex-row items-center gap-3 p-3.5"
                testID="settings-school"
              >
                <SchoolLogo uri={branding.logoUrl} name={name} size={52} />
                <View className="min-w-0" style={{ flex: 1 }}>
                  <Text size="base" weight="bold">
                    {name}
                  </Text>
                  <Text size="sm" color="mutedForeground" tabular>
                    {info.data ? phoneSchoolLine(info.data) : 'Loading…'}
                  </Text>
                </View>
                <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
              </Pressable>
            </Card>
            <View>
              <Group label="THIS SCHOOL">
                <ListRow
                  first
                  icon={CalendarDays}
                  title="Weekly off days"
                  sub={off.ready ? offDaysText(off.days) : 'Loading…'}
                  onPress={off.ready ? off.open : undefined}
                  accessibilityLabel="Weekly off days. Change"
                  testID="weekly-off-change"
                />
                <ListRow
                  icon={Layers}
                  title="Classes and sections"
                  sub={info.data ? classesSummary(info.data.classes ?? [], true) : 'Loading…'}
                  chevron={false}
                />
              </Group>
              {off.saved ? (
                <View className="mt-2">
                  <SavedLine />
                </View>
              ) : null}
            </View>
          </>
        )}
        <Group label="MORE SETTINGS">
          {linked.map((r, i) => (
            <ListRow
              key={r.id}
              first={i === 0}
              icon={LINKED_ICON[r.id]}
              title={r.title}
              sub={failed ? undefined : r.status.short}
              right={
                r.status.pill && !failed ? (
                  <Pill label={r.status.pill.label} tone={r.status.pill.tone} />
                ) : null
              }
              onPress={() => navigate(r.href)}
              accessibilityLabel={`${r.title}. ${r.label}`}
              testID={`settings-link-${r.id}`}
            />
          ))}
        </Group>
        <Group label="ACCOUNT AND APP">
          <ListRow
            first
            icon={Lock}
            title="Signed-in devices"
            sub={failed ? undefined : sessions}
            onPress={() => navigate('/sessions')}
          />
          <ListRow
            icon={Smartphone}
            title="About this app"
            sub={build.short}
            onPress={() => setView('about')}
            testID="settings-about-row"
          />
          <ListRow
            icon={LogOut}
            title="Sign out"
            danger
            chevron={false}
            onPress={() => void session.signOut()}
            testID="settings-sign-out"
          />
        </Group>
      </View>
      {off.dialog}
    </PageLayout>
  );
}

export function SettingsScreen() {
  const laptop = useMinWidth('lg');
  const tablet = useMinWidth('md');
  const data = useSettingsData();
  const off = useWeeklyOffChange();
  return tablet ? (
    <WideSettings data={data} off={off} laptop={laptop} />
  ) : (
    <PhoneSettings data={data} off={off} />
  );
}
