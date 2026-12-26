/**
 * A school's SMS provider setup (SchoolManagement.tsx "SMS" tab): estimated balance, top-up
 * (shared account only) or Switch to Shared (self-hosted), Provider / Sender ID(s) / API key.
 * GET/PATCH /api/platform/schools/:id/sms-credentials, POST .../sms-balance-topups. Never sends an
 * SMS. Every write is confirmed and single-flight; only writable fields are sent.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Plus, Save } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ErrorMessage, LoadingState } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage } from '@/features/admin/errors';
import type { SmsCredentials } from '@/lib/api';
import { Cap, Card, Grid } from './kit';
import { usePlatformApi } from '@/session/ApiProvider';
import { PasswordInput } from './AdminsPanel';
import {
  SMS_PROVIDERS,
  SWITCH_TO_SHARED_PAYLOAD,
  parseBalanceAmount,
  smsCredentialsPayload,
} from './model';
import { usePlatformKey, type useConfirmGate } from './ui';

export function SmsPanel({
  schoolId,
  schoolName,
  confirm,
}: {
  schoolId: number;
  schoolName: string;
  confirm: ReturnType<typeof useConfirmGate>;
}) {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const queryClient = useQueryClient();
  const toast = useToast();
  const q = useQuery({
    queryKey: key('sms-credentials', schoolId),
    queryFn: ({ signal }) => platform.getSmsCredentials(schoolId, signal),
  });
  const [creds, setCreds] = useState<SmsCredentials | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [amount, setAmount] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const busy = confirm.gate.busy;

  // The credentials last loaded. A live refetch replaces them only while nothing was edited.
  const loaded = useRef<SmsCredentials | null>(null);
  useEffect(() => {
    if (!q.data) return;
    const edited = JSON.stringify(creds) !== JSON.stringify(loaded.current) || apiKey !== '';
    loaded.current = q.data;
    if (!edited) setCreds(q.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when new credentials arrive
  }, [q.data]);

  const applySaved = (saved: SmsCredentials) => {
    queryClient.setQueryData(key('sms-credentials', schoolId), saved);
    setCreds(saved);
    setApiKey('');
    void queryClient.invalidateQueries({ queryKey: key('sms-overview') });
  };

  if (q.isLoading || !creds) {
    return q.isError ? (
      <ErrorMessage message="Failed to load SMS credentials." />
    ) : (
      <LoadingState label="Loading SMS credentials…" />
    );
  }

  const save = () => {
    const payload = smsCredentialsPayload(creds, apiKey);
    const switching = !creds.api_key_masked && !!payload.api_key;
    confirm.ask(
      {
        title: 'Save SMS credentials?',
        message: switching
          ? `${schoolName} moves fully onto its own provider account (own sender ID, provider and balance). The shared account is no longer used for it.`
          : payload.api_key
            ? `Replace ${schoolName}'s provider API key and settings.`
            : `Update ${schoolName}'s SMS provider settings.`,
        confirmLabel: 'Save SMS Credentials',
        tone: switching || payload.api_key ? 'destructive' : 'default',
      },
      async () => {
        try {
          applySaved(await platform.updateSmsCredentials(schoolId, payload));
          toast.success('SMS credentials updated');
        } catch (e) {
          toast.error(mutationErrorMessage(e, 'Failed to save SMS credentials'));
        }
      },
    );
  };

  const switchToShared = () =>
    confirm.ask(
      {
        title: 'Switch to shared account?',
        message:
          'This clears the API key, so the school stops using its own provider account and goes back to the shared platform account (own sender ID/provider settings are left in place but unused).',
        confirmLabel: 'Switch to Shared',
        tone: 'destructive',
      },
      async () => {
        try {
          applySaved(await platform.updateSmsCredentials(schoolId, SWITCH_TO_SHARED_PAYLOAD));
          toast.success('Switched to the shared SMS account');
        } catch (e) {
          toast.error(mutationErrorMessage(e, 'Failed to switch to shared account'));
        }
      },
    );

  const addBalance = () => {
    const n = parseBalanceAmount(amount);
    if (n === null) {
      setAmountError('Enter a valid amount');
      return;
    }
    setAmountError(null);
    confirm.ask(
      {
        title: 'Add SMS balance?',
        message: `Credit ${n.toLocaleString()} SMS to ${schoolName} from the shared platform account.`,
        confirmLabel: 'Add Balance',
        tone: 'default',
      },
      async () => {
        try {
          const balance = await platform.addSmsBalance(schoolId, n);
          const next = { ...creds, estimated_sms: balance ?? creds.estimated_sms };
          queryClient.setQueryData(key('sms-credentials', schoolId), next);
          setCreds(next);
          setAmount('');
          void queryClient.invalidateQueries({ queryKey: key('sms-overview') });
          toast.success('SMS balance updated');
        } catch (e) {
          toast.error(mutationErrorMessage(e, 'Failed to add SMS balance'));
        }
      },
    );
  };

  const own = !!creds.api_key_masked;
  return (
    <View className="gap-6" testID="platform-sms-panel">
      <Card title="SMS" sub="How this school sends texts to parents.">
        <View className="flex-row flex-wrap gap-6">
          <Fact
            label="Account"
            value={own ? 'Own account' : 'Shared'}
            sub={own ? 'Pays its own provider' : 'Sends from the platform account'}
          />
          <Fact
            label="Texts left"
            value={creds.estimated_sms != null ? creds.estimated_sms.toLocaleString() : '—'}
            sub={creds.balance_message ?? (own ? 'On its own account' : 'Handed to this school')}
          />
          <Fact
            label="Sender ID"
            value={creds.sender_id || 'None'}
            sub="Shown on parents' phones"
          />
        </View>
      </Card>
      {own ? (
        <Card
          title="Own provider account"
          sub="This school tops up with its provider directly. Switching back clears its API key."
          right={
            <Button
              variant="outline"
              label="Switch to shared"
              disabled={busy}
              onPress={switchToShared}
            />
          }
        />
      ) : (
        <Card title="Add texts" sub="Taken from the shared platform account.">
          <Grid cols={3}>
            <Field label="Texts to add" error={amountError ?? undefined}>
              <Input
                value={amount}
                onChangeText={(v) => setAmount(v.replace(/[^\d]/g, ''))}
                placeholder="e.g. 2000"
                keyboardType="number-pad"
                accessibilityLabel="Texts to add"
                editable={!busy}
              />
            </Field>
            <View className="justify-start pt-6">
              <Button
                icon={Plus}
                label={busy ? 'Adding…' : 'Add texts'}
                disabled={busy || !amount}
                onPress={addBalance}
              />
            </View>
          </Grid>
        </Card>
      )}
      <Card
        title={own ? 'Provider settings' : 'Own provider account'}
        sub={
          own
            ? undefined
            : 'Optional. Only for schools that pay their own SMS provider. A key moves the school off shared texts.'
        }
        footer={
          <Button
            icon={Save}
            label={busy ? 'Saving…' : 'Save SMS settings'}
            disabled={busy || q.isFetching}
            onPress={save}
          />
        }
      >
        <Grid>
          <Field label="Provider">
            <Select
              label="Provider"
              value={creds.service_type ?? SMS_PROVIDERS[0].value}
              options={SMS_PROVIDERS}
              onChange={(service_type) => setCreds({ ...creds, service_type })}
            />
          </Field>
          <Field label="Sender IDs" hint="Separate several with commas; one is picked at random.">
            <Input
              value={creds.sender_id}
              onChangeText={(sender_id) => setCreds({ ...creds, sender_id })}
              placeholder="e.g. 8809…, 8801…"
              autoCapitalize="none"
              accessibilityLabel="Sender IDs"
            />
          </Field>
          <Field
            label="API key"
            hint={
              own
                ? `Set (${creds.api_key_masked}). Leave empty to keep it.`
                : 'No key set. The school uses shared texts.'
            }
          >
            <PasswordInput
              label="API key"
              value={apiKey}
              onChangeText={setApiKey}
              show={showKey}
              onToggle={() => setShowKey((v) => !v)}
              placeholder={own ? 'Paste a new key to replace it' : 'Paste a key to switch'}
            />
          </Field>
        </Grid>
      </Card>
    </View>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <View className="min-w-[160px] flex-1">
      <Cap>{label}</Cap>
      <Text weight="bold" numberOfLines={1} tabular className="mt-1 text-[17px] leading-[26px]">
        {value}
      </Text>
      <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
        {sub}
      </Text>
    </View>
  );
}
