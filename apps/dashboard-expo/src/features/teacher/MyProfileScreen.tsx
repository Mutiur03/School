/**
 * My profile: the teacher's photo, details (read only, the office changes them), the signature
 * printed on marksheets, the password and the signed-in devices. Laptop: photo card on the left
 * of the rest. Tablet: photo card on top. Phone: photo without a card.
 *
 * After a photo or signature change the session is refreshed so the new keys show everywhere.
 * Changing the password keeps other devices signed in (TeacherService.changePassword does not
 * end sessions), so the note after it says so and links to the devices.
 */
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  Camera,
  ChevronRight,
  Lock,
  Smartphone,
  Upload,
  type LucideIcon,
} from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage } from '@/features/admin/errors';
import { FinanceDialog, Note } from '@/features/finance/kit';
import { sessionsApi } from '@/features/sessions/api';
import { fileUrl } from '@/features/student/components';
import { useMinWidth } from '@/hooks/useBreakpoint';
import type { TeacherFileKind } from '@/lib/api/teacher-self';
import { pickFile } from '@/lib/files/pick-file';
import { cn } from '@/lib/utils';
import { linkProps } from '@/navigation/linkProps';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { useApi, useSession } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { usePullRefresh } from '@/hooks/usePullRefresh';
import { fileProblem, passwordChanged } from './account';
import { PasswordDialog, PhonePassword } from './PasswordForm';
import { initials, teacherProfile, type TeacherProfile } from './profile';
import { useClassScope } from './useClassScope';

type Size = 'phone' | 'tablet' | 'laptop';
type Notice = { tone: 'ok' | 'error'; text: string; devices?: boolean };

const DEVICES = '/teacher/sessions';

/** Photo and signature: pick, check, upload, remove. One at a time. */
function useFiles(t: TeacherProfile, say: (n: Notice | null) => void) {
  const { teacherSelf, session } = useApi();
  const toast = useToast();
  const [busy, setBusy] = useState<TeacherFileKind | null>(null);
  const run = async (kind: TeacherFileKind, work: () => Promise<unknown>, done: string) => {
    setBusy(kind);
    try {
      await work();
      toast.success(done);
      await session.refresh().catch(() => false);
      return true;
    } catch (e) {
      say({ tone: 'error', text: mutationErrorMessage(e, 'That didn’t work. Try again.') });
      return false;
    } finally {
      setBusy(null);
    }
  };
  return {
    busy,
    upload: async (kind: TeacherFileKind) => {
      if (busy) return;
      const file = await pickFile('image/*');
      if (!file) return;
      const problem = fileProblem(kind, file);
      say(problem ? { tone: 'error', text: problem } : null);
      if (problem) return;
      await run(
        kind,
        () => teacherSelf.uploadFile(kind, t.id, file),
        kind === 'image' ? 'Photo saved' : 'Signature saved',
      );
    },
    remove: (kind: TeacherFileKind) => {
      say(null);
      return run(
        kind,
        () =>
          kind === 'image' ? teacherSelf.removeImage(t.id) : teacherSelf.removeSignature(t.id),
        kind === 'image' ? 'Photo removed' : 'Signature removed',
      );
    },
  };
}

type Files = ReturnType<typeof useFiles>;
type Ask = (kind: TeacherFileKind) => void;

function Busy() {
  return (
    <View className="absolute inset-0 items-center justify-center bg-white/70">
      <ActivityIndicator />
    </View>
  );
}

function Face({ t, size, busy }: { t: TeacherProfile; size: number; busy: boolean }) {
  const photo = fileUrl(t.image);
  return (
    <View
      className="shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100"
      style={{ width: size, height: size }}
    >
      {photo ? (
        <Image
          source={{ uri: photo }}
          accessibilityLabel={t.name}
          style={{ width: size, height: size }}
          resizeMode="cover"
        />
      ) : (
        <Text
          weight="semibold"
          className="text-slate-500"
          style={{ fontSize: Math.round(size * 0.32), lineHeight: Math.round(size * 0.4) }}
        >
          {initials(t.name)}
        </Text>
      )}
      {busy ? <Busy /> : null}
    </View>
  );
}

function Names({ t, center }: { t: TeacherProfile; center?: boolean }) {
  const scope = useClassScope();
  // The sign-in payload only carries this year's classes.
  const classes = scope?.label(scope.years[0] ?? 0);
  const line = cn('text-[14px] leading-5 text-slate-500', center && 'text-center');
  return (
    <View className="gap-0.5">
      <Text
        weight="semibold"
        accessibilityRole="header"
        className={cn('text-[20px] leading-7', center && 'text-center')}
      >
        {t.name}
      </Text>
      {t.designation ? <Text className={line}>{t.designation}</Text> : null}
      <Text className={line}>
        {classes ? `Class teacher of ${classes}` : 'Not a class teacher this year'}
      </Text>
    </View>
  );
}

function PhotoButtons({ t, files, ask }: { t: TeacherProfile; files: Files; ask: Ask }) {
  return (
    <View className="flex-row items-center justify-center gap-2">
      <Button
        variant="outline"
        icon={Camera}
        className="h-11"
        label={t.image ? 'Change photo' : 'Add photo'}
        disabled={files.busy !== null}
        onPress={() => void files.upload('image')}
        testID="upload-photo"
      />
      {t.image ? (
        <Button
          variant="ghost"
          className="h-11 px-3"
          label="Remove"
          accessibilityLabel="Remove photo"
          disabled={files.busy !== null}
          onPress={() => ask('image')}
          testID="remove-photo"
        />
      ) : null}
    </View>
  );
}

function Identity({
  t,
  size,
  files,
  ask,
}: {
  t: TeacherProfile;
  size: Size;
  files: Files;
  ask: Ask;
}) {
  const busy = files.busy === 'image';
  const buttons = <PhotoButtons t={t} files={files} ask={ask} />;
  if (size === 'phone')
    return (
      <View className="items-center gap-3.5 pb-1 pt-2">
        <Face t={t} size={96} busy={busy} />
        <Names t={t} center />
        {buttons}
      </View>
    );
  if (size === 'tablet')
    return (
      <Box>
        <View className="flex-row items-center gap-5 p-5">
          <Face t={t} size={96} busy={busy} />
          <View className="min-w-0" style={{ flex: 1 }}>
            <Names t={t} />
          </View>
          {buttons}
        </View>
      </Box>
    );
  return (
    <Box>
      <View className="items-center gap-4 px-5 pb-6 pt-7">
        <Face t={t} size={112} busy={busy} />
        <Names t={t} center />
        {buttons}
        <Text className="text-center text-[13px] leading-[18px] text-slate-500">
          An image, up to 2 MB
        </Text>
      </View>
    </Box>
  );
}

function Box({
  title,
  sub,
  wide = true,
  children,
}: {
  title?: string;
  sub?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <View className="overflow-hidden rounded-[12px] border border-slate-200 bg-white">
      {title ? (
        <View
          className={cn('gap-0.5 border-b border-slate-100', wide ? 'px-5 py-3.5' : 'px-4 py-3')}
        >
          <Text
            weight="semibold"
            accessibilityRole="header"
            className={wide ? 'text-[17px] leading-6' : 'text-[16px] leading-6'}
          >
            {title}
          </Text>
          {sub ? <Text className="text-[13px] leading-[18px] text-slate-500">{sub}</Text> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

function Details({ t, wide }: { t: TeacherProfile; wide: boolean }) {
  const rows: [string, string | null][] = [
    ['Email', t.email || null],
    ['Phone', t.phone],
    ['Designation', t.designation],
    ['Address', t.address],
  ];
  return (
    <Box title="Your details" sub="Only the school office can change these." wide={wide}>
      {rows.map(([k, v], i) => (
        <View
          key={k}
          className={cn(
            i > 0 && 'border-t border-slate-100',
            wide ? 'min-h-12 flex-row items-center gap-4 px-5 py-2.5' : 'gap-0.5 px-4 py-2.5',
          )}
        >
          <Text
            className={cn(
              'text-slate-500',
              wide ? 'w-[140px] shrink-0 text-[14px] leading-5' : 'text-[13px] leading-[18px]',
            )}
          >
            {k}
          </Text>
          <Text
            selectable
            className={cn('min-w-0 text-[15px] leading-[22px]', !v && 'text-slate-500')}
            style={wide ? { flex: 1 } : undefined}
          >
            {v ?? 'Not added'}
          </Text>
        </View>
      ))}
    </Box>
  );
}

function SignatureCard({
  t,
  wide,
  files,
  ask,
}: {
  t: TeacherProfile;
  wide: boolean;
  files: Files;
  ask: Ask;
}) {
  const uri = fileUrl(t.signature);
  const off = files.busy !== null;
  const size = wide ? 'default' : 'lg';
  const grow = wide ? 'h-11' : 'grow basis-0';
  return (
    <Box
      title="Signature"
      sub="Printed on the marksheets of your classes. A dark signature on white paper works best."
      wide={wide}
    >
      <View className={wide ? 'flex-row items-center gap-5 p-5' : 'gap-3.5 p-4'}>
        <View
          className={cn(
            'h-24 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border',
            uri ? 'border-slate-200 bg-white' : 'border-dashed border-slate-400 bg-slate-50',
            wide && 'w-[220px]',
          )}
        >
          {uri ? (
            <Image
              source={{ uri }}
              accessibilityLabel="Your signature"
              style={{ width: 180, height: 80 }}
              resizeMode="contain"
            />
          ) : (
            <Text className="text-[14px] leading-5 text-slate-500">No signature yet</Text>
          )}
          {files.busy === 'signature' ? <Busy /> : null}
        </View>
        <View className="gap-2">
          <View className="flex-row gap-2">
            <Button
              variant={t.signature ? 'outline' : 'default'}
              size={size}
              icon={Upload}
              className={grow}
              label={t.signature ? 'Replace' : 'Add signature'}
              accessibilityLabel={t.signature ? 'Replace signature' : 'Add signature'}
              disabled={off}
              onPress={() => void files.upload('signature')}
              testID="upload-signature"
            />
            {t.signature ? (
              <Button
                variant={wide ? 'ghost' : 'outline'}
                size={size}
                className={cn(grow, wide && 'px-3')}
                label="Remove"
                accessibilityLabel="Remove signature"
                disabled={off}
                onPress={() => ask('signature')}
                testID="remove-signature"
              />
            ) : null}
          </View>
          <Text className={cn('text-[13px] leading-[18px] text-slate-500', !wide && 'text-center')}>
            An image, up to 1 MB
          </Text>
        </View>
      </View>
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
      <View className="min-w-0" style={{ flex: 1 }}>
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
        sub="Change it here if someone else may know it"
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

const REMOVE = {
  image: {
    title: 'Remove your photo?',
    text: 'Your initials show in its place until you add a new one.',
    label: 'Remove photo',
  },
  signature: {
    title: 'Remove your signature?',
    text: 'Marksheets of your classes will print without it until you add a new one.',
    label: 'Remove signature',
  },
} as const;

function RemoveDialog({
  kind,
  busy,
  phone,
  onClose,
  onConfirm,
}: {
  kind: TeacherFileKind | null;
  busy: boolean;
  phone: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const r = REMOVE[kind ?? 'signature'];
  const size = phone ? 'lg' : 'default';
  return (
    <FinanceDialog
      open={kind !== null}
      onClose={onClose}
      busy={busy}
      width={480}
      title={r.title}
      testID="confirm-dialog"
      footer={
        <>
          <Button
            variant="outline"
            size={size}
            label="Keep it"
            disabled={busy}
            onPress={onClose}
            testID="confirm-dialog-cancel"
          />
          <Button
            variant="destructive"
            size={size}
            label={busy ? 'Removing…' : r.label}
            disabled={busy}
            onPress={onConfirm}
            testID="confirm-dialog-confirm"
          />
        </>
      }
    >
      <Text className="text-[14px] leading-5 text-slate-500">{r.text}</Text>
    </FinanceDialog>
  );
}

function Profile({ t }: { t: TeacherProfile }) {
  const { client } = useApi();
  const { resolution } = useTenant();
  const navigate = useGuardedNavigate();
  const laptop = useMinWidth('lg');
  const wide = useMinWidth('md');
  const size: Size = laptop ? 'laptop' : wide ? 'tablet' : 'phone';
  const [notice, setNotice] = useState<Notice | null>(null);
  const [password, setPassword] = useState(false);
  const [removing, setRemoving] = useState<TeacherFileKind | null>(null);
  const files = useFiles(t, setNotice);
  const pull = usePullRefresh();
  const devices = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'auth-sessions'),
    queryFn: ({ signal }) => sessionsApi(client).list(signal),
  }).data?.length;

  const changed = () => {
    setPassword(false);
    setNotice({ tone: 'ok', text: passwordChanged(devices), devices: devices !== 1 });
  };
  if (password && !wide)
    return <PhonePassword onBack={() => setPassword(false)} onDone={changed} />;

  const identity = <Identity t={t} size={size} files={files} ask={setRemoving} />;
  const rest = (
    <>
      <Details t={t} wide={wide} />
      <SignatureCard t={t} wide={wide} files={files} ask={setRemoving} />
      <SigningIn wide={wide} devices={devices} onPassword={() => setPassword(true)} />
    </>
  );
  return (
    <PageLayout title="My profile" hideHeader {...pull}>
      <View className={laptop ? 'gap-6' : wide ? 'gap-5' : 'gap-4'}>
        {notice ? (
          <Note
            tone={notice.tone}
            text={notice.text}
            testID="profile-notice"
            action={
              notice.devices ? (
                <Button
                  variant="outline"
                  label="See devices"
                  href={DEVICES}
                  onPress={() => navigate(DEVICES)}
                />
              ) : undefined
            }
          />
        ) : null}
        {laptop ? (
          <View className="flex-row items-start gap-6">
            <View className="w-[360px] shrink-0">{identity}</View>
            <View className="min-w-0 gap-6" style={{ flex: 1 }}>
              {rest}
            </View>
          </View>
        ) : (
          <>
            {identity}
            {rest}
          </>
        )}
      </View>
      {wide ? (
        <PasswordDialog open={password} onClose={() => setPassword(false)} onDone={changed} />
      ) : null}
      <RemoveDialog
        kind={removing}
        phone={!wide}
        busy={files.busy !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void files.remove(removing).then(() => setRemoving(null));
        }}
      />
    </PageLayout>
  );
}

export function MyProfileScreen() {
  const { user } = useSession();
  const t = teacherProfile(user);
  return t ? <Profile t={t} /> : null;
}
