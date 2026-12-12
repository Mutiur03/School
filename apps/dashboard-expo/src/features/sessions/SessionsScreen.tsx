/**
 * Active sessions: the signed-in user's login sessions with revoke one / revoke all others.
 * Live data: GET /api/auth/sessions, DELETE /api/auth/sessions/:id, DELETE .../others.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CircleHelp, Monitor, Smartphone, Tablet } from '@/components/ui/icons';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { SectionCard } from '@/components/ui/SectionCard';
import { Text } from '@/components/ui/Text';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import {
  deviceKind,
  deviceLabel,
  relativeTime,
  sessionsApi,
  type DeviceKind,
  type LoginSession,
} from './api';

const DEVICE_ICONS: Record<DeviceKind, LucideIcon> = {
  phone: Smartphone,
  tablet: Tablet,
  desktop: Monitor,
  unknown: CircleHelp,
};

// 'others' = revoke all but the current session; a session = revoke just that one.
type Target = LoginSession | 'others';

export function SessionsScreen() {
  const { client } = useApi();
  const { resolution } = useTenant();
  const api = sessionsApi(client);
  const [target, setTarget] = useState<Target | null>(null);

  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'auth-sessions'),
    queryFn: ({ signal }) => api.list(signal),
  });
  const revoke = useAdminMutation({
    mutationFn: (t: Target) => (t === 'others' ? api.revokeOthers() : api.revoke(t.id)),
    invalidate: [['auth-sessions']],
    success: (_r) => 'Session revoked',
    failure: 'Could not revoke the session',
    onSuccess: () => setTarget(null),
  });

  const rows = q.data ?? [];
  const hasOthers = rows.some((s) => !s.current);

  return (
    <PageLayout
      title="Active sessions"
      description="Devices where you are signed in. Revoke any you do not recognise."
      actions={
        hasOthers ? (
          <Button
            variant="outline"
            size="sm"
            label="Revoke all others"
            onPress={() => setTarget('others')}
          />
        ) : undefined
      }
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      {q.isError && !q.data ? (
        <ErrorState
          title="We could not load your sessions."
          message="Check your connection and try again."
          onRetry={() => void q.refetch()}
        />
      ) : !q.data ? (
        <Skeleton height={160} />
      ) : rows.length === 0 ? (
        <EmptyState message="No active sessions." />
      ) : (
        <View className="gap-3">
          {rows.map((s) => (
            <SectionCard key={s.id} testID={`session-${s.id}`}>
              <View className="flex-row items-center gap-3">
                <View className="bg-muted size-10 items-center justify-center rounded-md">
                  <Icon icon={DEVICE_ICONS[deviceKind(s)]} size={20} color="mutedForeground" />
                </View>
                <View className="flex-1 gap-0.5">
                  <View className="flex-row flex-wrap items-center gap-2">
                    <Text size="sm" weight="semibold">
                      {deviceLabel(s)}
                    </Text>
                    <Badge
                      variant="outline"
                      label={s.client === 'native' ? 'Mobile app' : 'Web browser'}
                    />
                    {s.current ? <Badge label="This device" /> : null}
                  </View>
                  <Text size="xs" color="mutedForeground">
                    {[s.location, s.ip].filter(Boolean).join(' · ') || 'Location unknown'}
                  </Text>
                  <Text size="xs" color="mutedForeground">
                    Last active {relativeTime(s.last_used_at)}
                  </Text>
                </View>
                {s.current ? null : (
                  <Button variant="outline" size="sm" label="Revoke" onPress={() => setTarget(s)} />
                )}
              </View>
            </SectionCard>
          ))}
        </View>
      )}
      <ConfirmDialog
        open={target !== null}
        onClose={() => setTarget(null)}
        title={target === 'others' ? 'Revoke all other sessions?' : 'Revoke this session?'}
        message={
          target === 'others'
            ? 'Every other device will be signed out. This device stays signed in.'
            : 'That device will be signed out.'
        }
        confirmLabel="Revoke"
        busy={revoke.isPending}
        onConfirm={() => target && revoke.mutate(target)}
      />
    </PageLayout>
  );
}
