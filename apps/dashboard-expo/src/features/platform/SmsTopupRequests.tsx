/**
 * Super admin: schools' requests for more texts. Waiting requests show first with Approve /
 * Decline; approving adds the texts to that school's shared-account balance on the server
 * (PATCH /api/platform/sms/topup-requests/:id), after a confirmation. "Show handled" lists the
 * last 100 of any status.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage } from '@/features/admin/errors';
import { usePlatformKey } from '@/features/platform/ui';
import { Card, Pill, type PillTone } from '@/features/sms/look';
import { displayDate } from '@/features/sms/model';
import { TOPUP_STATUS_LABELS, initials } from '@/features/sms/overview-model';
import type { PlatformTopupRequest } from '@/lib/api';
import { cn } from '@/lib/utils';
import { usePlatformApi } from '@/session/ApiProvider';

const TONE: Record<PlatformTopupRequest['status'], PillTone> = {
  pending: 'amber',
  approved: 'green',
  declined: 'red',
};

export function SmsTopupRequests() {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [showAll, setShowAll] = useState(false);
  const [approving, setApproving] = useState<PlatformTopupRequest | null>(null);
  const [declining, setDeclining] = useState<PlatformTopupRequest | null>(null);
  const [note, setNote] = useState('');

  const status = showAll ? 'all' : 'pending';
  const q = useQuery({
    queryKey: key('sms-topups', status),
    queryFn: ({ signal }) => platform.listTopupRequests(status, signal),
    staleTime: 30_000,
  });
  const decide = useMutation({
    mutationFn: (v: { id: number; status: 'approved' | 'declined'; note?: string }) =>
      platform.decideTopupRequest(v.id, v.status, v.note),
    onSuccess: (_r, v) => {
      toast.success(v.status === 'approved' ? 'Texts added' : 'Request declined');
      setApproving(null);
      setDeclining(null);
      setNote('');
      void queryClient.invalidateQueries({ queryKey: key('sms-topups') });
      void queryClient.invalidateQueries({ queryKey: key('sms-overview') });
    },
    onError: (e) => {
      setApproving(null);
      toast.error(mutationErrorMessage(e, "Couldn't update the request"));
    },
  });

  const rows = q.data ?? [];
  const waiting = rows.filter((r) => r.status === 'pending').length;

  return (
    <Card tone={waiting ? 'amber' : 'plain'} className="gap-3 p-5" testID="platform-sms-topups">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <Text size="base" weight="semibold">
            Requests from schools
          </Text>
          {waiting && !showAll ? <Pill label={`${waiting} waiting`} tone="amber" /> : null}
        </View>
        <Button
          variant="link"
          size="sm"
          label={showAll ? 'Show waiting only' : 'Show handled too'}
          onPress={() => setShowAll((s) => !s)}
          testID="platform-topups-toggle"
        />
      </View>
      {q.isPending ? (
        <Skeleton height={64} />
      ) : q.isError ? (
        <ErrorState
          title="Couldn't load requests."
          message={q.error.message}
          onRetry={() => void q.refetch()}
        />
      ) : rows.length === 0 ? (
        <Text size="sm" color="mutedForeground">
          {showAll ? 'No requests yet.' : 'No school is waiting for texts.'}
        </Text>
      ) : (
        <View>
          {rows.map((r, i) => (
            <View
              key={r.id}
              className={cn(
                'flex-row flex-wrap items-center gap-3 py-3',
                i > 0 && 'border-border border-t',
              )}
              testID={`platform-topup-${r.id}`}
            >
              <View className="bg-muted h-10 w-10 items-center justify-center rounded-full">
                <Text size="sm" weight="bold">
                  {initials(r.school.name)}
                </Text>
              </View>
              <View className="min-w-[180px] flex-1 gap-0.5">
                <Text size="sm" weight="semibold" numberOfLines={2}>
                  {`${r.school.name} asks for ${r.amount.toLocaleString()} texts`}
                </Text>
                <Text size="xs" color="mutedForeground" numberOfLines={2}>
                  {[
                    displayDate(r.created_at),
                    r.requested_by_name,
                    r.school.sms_balance != null
                      ? `${r.school.sms_balance.toLocaleString()} left now`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {r.note ? (
                  <Text size="xs" numberOfLines={3}>
                    {`"${r.note}"`}
                  </Text>
                ) : null}
                {r.school.self_hosted ? (
                  <Text size="xs" color="destructive">
                    This school uses its own SMS account, so texts can't be added here.
                  </Text>
                ) : null}
              </View>
              {r.status === 'pending' ? (
                <View className="flex-row gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    label="Decline"
                    disabled={decide.isPending}
                    onPress={() => setDeclining(r)}
                    testID={`platform-topup-decline-${r.id}`}
                  />
                  <Button
                    size="sm"
                    label={`Add ${r.amount.toLocaleString()}`}
                    disabled={decide.isPending || r.school.self_hosted}
                    onPress={() => setApproving(r)}
                    testID={`platform-topup-approve-${r.id}`}
                  />
                </View>
              ) : (
                <Pill label={TOPUP_STATUS_LABELS[r.status]} tone={TONE[r.status]} />
              )}
            </View>
          ))}
        </View>
      )}
      <ConfirmDialog
        open={approving !== null}
        title="Add these texts?"
        message={
          approving
            ? `${approving.amount.toLocaleString()} texts go to ${approving.school.name}'s balance from the shared account.`
            : ''
        }
        confirmLabel={approving ? `Add ${approving.amount.toLocaleString()}` : 'Add'}
        tone="default"
        busy={decide.isPending}
        onClose={() => setApproving(null)}
        onConfirm={() => approving && decide.mutate({ id: approving.id, status: 'approved' })}
      />
      <Dialog
        open={declining !== null}
        onClose={() => {
          setDeclining(null);
          setNote('');
        }}
        title="Decline this request?"
        description={
          declining
            ? `${declining.school.name} asked for ${declining.amount.toLocaleString()} texts.`
            : undefined
        }
        size="md"
        footer={
          <View className="flex-row justify-end gap-2">
            <Button variant="ghost" label="Cancel" onPress={() => setDeclining(null)} />
            <Button
              variant="destructive"
              label={decide.isPending ? 'Declining…' : 'Decline'}
              disabled={decide.isPending}
              onPress={() =>
                declining && decide.mutate({ id: declining.id, status: 'declined', note })
              }
              testID="platform-topup-decline-confirm"
            />
          </View>
        }
      >
        <Input
          accessibilityLabel="Reason for the school (optional)"
          placeholder="Reason for the school (optional)"
          multiline
          rows={3}
          value={note}
          onChangeText={setNote}
        />
      </Dialog>
    </Card>
  );
}
