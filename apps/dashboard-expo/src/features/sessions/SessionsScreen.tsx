/**
 * Signed-in devices, for every role: this device first, then the others with Sign out on each
 * and one button for all of them.
 * Live data: GET /api/auth/sessions, DELETE /api/auth/sessions/:id, DELETE .../others.
 */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { CircleHelp, Laptop, Smartphone, Tablet } from '@/components/ui/icons';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { DangerButton, FinanceDialog } from '@/features/finance/kit';
import { useMinWidth } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import type { NavHref } from '@/navigation/nav-items';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { useApi, useSession } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import {
  deviceKind,
  deviceLabel,
  placeLine,
  relativeTime,
  sessionsApi,
  signOutText,
  type DeviceKind,
  type LoginSession,
} from './api';

const DEVICE_ICONS: Record<DeviceKind, LucideIcon> = {
  phone: Smartphone,
  tablet: Tablet,
  desktop: Laptop,
  unknown: CircleHelp,
};

/** Where Back goes when this page was opened by its address. */
const HOME: Record<string, NavHref> = {
  teacher: '/teacher/settings',
  student: '/student/profile',
  super_admin: '/platform',
};

// 'others' = sign out all but this device; a session = just that one.
type Target = LoginSession | 'others';

function DeviceRow({
  s,
  wide,
  first,
  onSignOut,
}: {
  s: LoginSession;
  wide: boolean;
  first: boolean;
  onSignOut?: () => void;
}) {
  const name = deviceLabel(s);
  const small = 'text-[13px] leading-[18px]';
  return (
    <View
      testID={`session-${s.id}`}
      className={cn(
        'min-h-20 flex-row items-center gap-3 py-3',
        wide ? 'px-5' : 'px-3.5',
        !first && 'border-t border-slate-100',
      )}
    >
      <View className="h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-slate-100">
        <Icon icon={DEVICE_ICONS[deviceKind(s)]} size={20} rawColor="#334155" />
      </View>
      <View className="min-w-0 gap-px" style={{ flex: 1 }}>
        <View className="flex-row items-center gap-2">
          <Text weight="semibold" numberOfLines={1} className="shrink text-[15px] leading-5">
            {name}
          </Text>
          {s.current && wide ? (
            <View className="shrink-0 rounded-full bg-green-50 px-2.5 py-[3px]">
              <Text weight="semibold" className="text-[12px] leading-4 text-green-800">
                This device
              </Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={1} className={cn(small, 'text-slate-500')}>
          {placeLine(s)}
        </Text>
        {s.current && !wide ? (
          <Text weight="semibold" className={cn(small, 'text-green-800')}>
            This device
          </Text>
        ) : (
          <Text className={cn(small, 'text-slate-500')}>
            {s.current ? 'Active now' : `Last used ${relativeTime(s.last_used_at)}`}
          </Text>
        )}
      </View>
      {onSignOut ? (
        <Button
          variant="outline"
          className="px-3.5"
          label="Sign out"
          accessibilityLabel={`Sign out ${name}`}
          onPress={onSignOut}
          testID={`sign-out-${s.id}`}
        />
      ) : null}
    </View>
  );
}

const BOX = 'overflow-hidden rounded-[12px] border border-slate-200 bg-white';

export function SessionsScreen() {
  const { client } = useApi();
  const { user } = useSession();
  const { resolution } = useTenant();
  const router = useRouter();
  const wide = useMinWidth('md');
  const api = sessionsApi(client);
  const [target, setTarget] = useState<Target | null>(null);

  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'auth-sessions'),
    queryFn: ({ signal }) => api.list(signal),
  });
  const signOut = useAdminMutation({
    mutationFn: (t: Target) => (t === 'others' ? api.revokeOthers() : api.revoke(t.id)),
    invalidate: [['auth-sessions']],
    success: () => 'Signed out',
    failure: 'Couldn’t sign out. Try again.',
    onSuccess: () => setTarget(null),
  });

  const rows = q.data ?? [];
  const mine = rows.filter((s) => s.current);
  const others = rows.filter((s) => !s.current);
  const many = target === 'others' && others.length > 1;
  const one = target === 'others' ? others[0] : target;
  const size = wide ? 'default' : 'lg';
  const allOthers = (
    <DangerButton
      label="Sign out all others"
      onPress={() => setTarget('others')}
      testID="sign-out-others"
    />
  );

  return (
    <PageLayout
      title="Signed-in devices"
      hideHeader
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      <NavbarSlot
        back={{
          label: 'Back',
          onPress: () =>
            router.canGoBack()
              ? router.back()
              : router.replace(HOME[user?.role ?? ''] ?? '/settings'),
        }}
        heading={{ title: 'Signed-in devices' }}
        hideTabs
      />
      <View className={wide ? 'gap-6' : 'gap-4'}>
        {q.isError && !q.data ? (
          <ErrorState
            title="Couldn’t load your devices"
            message="Check your connection and try again."
            onRetry={() => void q.refetch()}
          />
        ) : !q.data ? (
          <>
            <Skeleton height={80} />
            <Skeleton height={160} />
          </>
        ) : (
          <>
            {others.length ? (
              <Text className="text-[14px] leading-5 text-slate-500">
                Sign out any device you don’t know, then change your password.
              </Text>
            ) : null}
            {mine.length ? (
              <View className={BOX}>
                {mine.map((s, i) => (
                  <DeviceRow key={s.id} s={s} wide={wide} first={i === 0} />
                ))}
              </View>
            ) : null}
            {others.length ? (
              <View className="gap-2">
                <View className="flex-row items-center gap-2">
                  <Text
                    weight="semibold"
                    accessibilityRole="header"
                    className={wide ? 'text-[17px] leading-6' : 'text-[16px] leading-6'}
                    style={{ flex: 1 }}
                  >
                    Other devices
                  </Text>
                  {wide ? allOthers : null}
                </View>
                <View className={BOX}>
                  {others.map((s, i) => (
                    <DeviceRow
                      key={s.id}
                      s={s}
                      wide={wide}
                      first={i === 0}
                      onSignOut={() => setTarget(s)}
                    />
                  ))}
                </View>
                {wide ? null : <View className="mt-1">{allOthers}</View>}
              </View>
            ) : (
              <Text
                className={cn('text-[14px] leading-5 text-slate-500', !wide && 'text-center')}
              >
                You’re signed in on this device only.
              </Text>
            )}
          </>
        )}
      </View>
      <FinanceDialog
        open={target !== null}
        onClose={() => setTarget(null)}
        busy={signOut.isPending}
        width={480}
        testID="confirm-dialog"
        title={
          many
            ? `Sign out ${others.length} other devices?`
            : `Sign out ${one ? deviceLabel(one) : 'this device'}?`
        }
        footer={
          <>
            <Button
              variant="outline"
              size={size}
              label="Cancel"
              disabled={signOut.isPending}
              onPress={() => setTarget(null)}
              testID="confirm-dialog-cancel"
            />
            <Button
              variant="destructive"
              size={size}
              label={
                signOut.isPending
                  ? 'Signing out…'
                  : many
                    ? `Sign out ${others.length} devices`
                    : 'Sign out'
              }
              disabled={signOut.isPending}
              onPress={() => target && signOut.mutate(target)}
              testID="confirm-dialog-confirm"
            />
          </>
        }
      >
        <Text className="text-[14px] leading-5 text-slate-500">
          {signOutText(many ? others.length : 1, mine[0])}
        </Text>
      </FinanceDialog>
    </PageLayout>
  );
}
