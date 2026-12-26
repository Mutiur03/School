/**
 * Super admin: schools' requests for more texts. Waiting requests show first with Approve /
 * Decline; approving adds the texts to that school's shared-account balance on the server
 * (PATCH /api/platform/sms/topup-requests/:id), after a confirmation. "Show handled" lists the
 * last 100 of any status.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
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
import { Card as KitCard, Logo } from './kit';
import { LinkText } from './look';
import { usePlatformKey, useTopupRequests } from './ui';
import { Pill, type PillTone } from '@/features/sms/look';
import { displayDate } from '@/features/sms/model';
import { TOPUP_STATUS_LABELS } from '@/features/sms/overview-model';
import type { PlatformTopupRequest } from '@/lib/api';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { usePlatformApi } from '@/session/ApiProvider';

const TONE: Record<PlatformTopupRequest['status'], PillTone> = {
  pending: 'amber',
  approved: 'green',
  declined: 'red',
};

/** Add or decline a school's request for texts, each after asking. Render `dialogs` once. */
export function useTopupDecision() {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [approving, setApproving] = useState<PlatformTopupRequest | null>(null);
  const [declining, setDeclining] = useState<PlatformTopupRequest | null>(null);
  const [note, setNote] = useState('');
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

  const dialogs = (
    <>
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
    </>
  );
  return { approve: setApproving, decline: setDeclining, busy: decide.isPending, dialogs };
}

export function SmsTopupRequests() {
  const [showAll, setShowAll] = useState(false);
  const { approve, decline, busy, dialogs } = useTopupDecision();
  const phone = useBreakpoint() === 'mobile';
  const q = useTopupRequests(showAll ? 'all' : 'pending');
  const rows = q.data ?? [];
  const waiting = rows.filter((r) => r.status === 'pending').length;

  return (
    <KitCard
      testID="platform-sms-topups"
      title="Requests for more texts"
      sub={showAll ? 'The last 100' : waiting ? `${waiting} waiting` : 'None waiting'}
      right={
        <LinkText
          label={showAll ? 'Waiting only' : 'Show handled'}
          onPress={() => setShowAll((s) => !s)}
          testID="platform-topups-toggle"
        />
      }
      flush
    >
      {q.isPending ? (
        <View className="p-5">
          <Skeleton height={48} />
        </View>
      ) : q.isError ? (
        <ErrorState
          title="Couldn't load requests."
          message={q.error.message}
          onRetry={() => void q.refetch()}
        />
      ) : rows.length === 0 ? (
        <Text className="px-5 py-6 text-[14px] text-slate-500">
          {showAll ? 'No requests yet.' : 'No school is waiting for texts.'}
        </Text>
      ) : (
        <View>
          {rows.map((r, i) => (
            <View
              key={r.id}
              className={cn(
                'min-h-[72px] flex-row flex-wrap items-center gap-4 px-5 py-3',
                i > 0 && 'border-t border-slate-100',
              )}
              testID={`platform-topup-${r.id}`}
            >
              <Logo logo={r.school.logo} name={r.school.name} />
              <View className="min-w-[180px] flex-1 gap-0.5">
                <Text weight="semibold" numberOfLines={2} className="text-[15px] leading-[22px]">
                  {`${r.school.name} wants ${r.amount.toLocaleString()} texts`}
                </Text>
                <Text numberOfLines={2} className="text-[13px] leading-5 text-slate-500">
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
                <View className={cn('flex-row gap-2', phone && 'w-full')}>
                  <Button
                    variant="outline"
                    className={phone ? 'flex-1' : undefined}
                    label="Decline"
                    disabled={busy}
                    onPress={() => decline(r)}
                    testID={`platform-topup-decline-${r.id}`}
                  />
                  <Button
                    className={phone ? 'flex-1' : undefined}
                    label={`Add ${r.amount.toLocaleString()}`}
                    disabled={busy || r.school.self_hosted}
                    onPress={() => approve(r)}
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
      {dialogs}
    </KitCard>
  );
}
