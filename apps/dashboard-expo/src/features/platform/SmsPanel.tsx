/**
 * A school's SMS provider setup (SchoolManagement.tsx "SMS" tab): estimated balance, top-up
 * (shared account only) or Switch to Shared (self-hosted), Provider / Sender ID(s) / API key.
 * GET/PATCH /api/platform/schools/:id/sms-credentials, POST .../sms-balance-topups. Never sends an
 * SMS. Every write is confirmed and single-flight; only writable fields are sent.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Field, FieldError } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Plus, TriangleAlert, XIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ErrorMessage, LoadingState } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage } from '@/features/admin/errors';
import type { SmsCredentials } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Card, Grid } from './kit';
import { Note } from './look';
import { CHANGED, useSaveBar, type SaveBarState } from './save-bar';
import { usePlatformApi } from '@/session/ApiProvider';
import { PasswordInput } from './AdminsPanel';
import {
  SMS_PROVIDERS,
  SWITCH_TO_SHARED_PAYLOAD,
  parseBalanceAmount,
  senderIds,
  senderText,
  smsBroken,
  smsCredentialsPayload,
} from './model';
import { usePlatformKey, type useConfirmGate } from './ui';

export function SmsPanel({
  schoolId,
  schoolName,
  confirm,
  onBar,
}: {
  schoolId: number;
  schoolName: string;
  confirm: ReturnType<typeof useConfirmGate>;
  onBar?: (bar: SaveBarState | null) => void;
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
  const [newId, setNewId] = useState<string | null>(null);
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
    loaded.current = saved;
    setCreds(saved);
    setApiKey('');
    void queryClient.invalidateQueries({ queryKey: key('sms-overview') });
  };

  const base = loaded.current;
  const same = (k: 'service_type' | 'sender_id') => !creds || !base || creds[k] === base[k];
  const changes = [same('service_type'), same('sender_id'), apiKey === ''].filter((x) => !x).length;
  useSaveBar(onBar, changes, busy, {
    submit: () => save(),
    discard: () => {
      setCreds(loaded.current);
      setApiKey('');
      setNewId(null);
    },
  });

  if (q.isLoading || !creds) {
    return q.isError ? (
      <ErrorMessage message="Failed to load SMS credentials." />
    ) : (
      <LoadingState label="Loading SMS credentials…" />
    );
  }

  function save() {
    if (!creds) return;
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
  }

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
  const broken = smsBroken({ ...creds, configured: true, self_hosted: own });
  const ids = senderIds(creds.sender_id);
  const setIds = (next: string[]) => setCreds({ ...creds, sender_id: next.join(', ') });
  const addId = () => {
    const id = (newId ?? '').trim().replace(/,/g, '');
    if (id && !ids.includes(id)) setIds([...ids, id]);
    setNewId(null);
  };
  const toShared = (
    <Button variant="outline" label="Switch to shared" disabled={busy} onPress={switchToShared} />
  );
  return (
    <View className="gap-5" testID="platform-sms-panel">
      {broken ? (
        <Note
          testID="sms-broken"
          tone="red"
          icon={TriangleAlert}
          title="This school can't send texts"
          text="The provider says its API key is wrong or switched off. Paste a new key below, or move the school to the shared account."
          right={toShared}
        />
      ) : null}
      <Card
        title="SMS"
        sub="How this school sends texts to parents."
        right={own && !broken ? toShared : undefined}
      >
        <View className="flex-row flex-wrap gap-5">
          <Fact
            label="Account"
            value={own ? 'Own account' : 'Shared'}
            sub={own ? 'Pays its own provider' : 'Sends from the shared account'}
          />
          <Fact
            label="Texts left"
            value={creds.estimated_sms != null ? creds.estimated_sms.toLocaleString() : 'Unknown'}
            sub={
              broken
                ? 'Shows once the key works'
                : creds.estimated_sms == null
                  ? (creds.balance_message ?? "The provider didn't answer")
                  : own
                    ? 'On its own account'
                    : 'Given to this school'
            }
          />
          <Fact
            label={ids.length > 1 ? 'Sender IDs' : 'Sender ID'}
            value={senderText(creds.sender_id)}
            sub={ids.length > 1 ? 'One is picked for each text' : "Shown on parents' phones"}
          />
        </View>
      </Card>
      {own ? null : (
        <Card title="Add texts" sub="Taken from the shared account.">
          <View className="gap-1.5">
            <Text size="sm" weight="medium">
              Texts to add
            </Text>
            <View className="flex-row gap-2">
              <View className="max-w-[240px] flex-1">
                <Input
                  value={amount}
                  onChangeText={(v) => setAmount(v.replace(/[^\d]/g, ''))}
                  placeholder="e.g. 2000"
                  keyboardType="number-pad"
                  accessibilityLabel="Texts to add"
                  editable={!busy}
                />
              </View>
              <Button
                icon={Plus}
                label={busy ? 'Adding…' : 'Add texts'}
                disabled={busy || !amount}
                onPress={addBalance}
              />
            </View>
            {amountError ? <FieldError message={amountError} /> : null}
          </View>
        </Card>
      )}
      <Card
        title={own ? 'Provider settings' : 'Own provider account'}
        sub={
          own
            ? undefined
            : 'Optional. Only for schools that pay their own SMS provider. A key moves the school off shared texts.'
        }
      >
        <View className="gap-5">
          <Grid>
            <Field label="Provider">
              <Select
                label="Provider"
                value={creds.service_type ?? SMS_PROVIDERS[0].value}
                options={SMS_PROVIDERS}
                onChange={(service_type) => setCreds({ ...creds, service_type })}
              />
            </Field>
            <Field
              label="API key"
              hint={
                own
                  ? `${apiKey ? 'Replaces' : 'Leave empty to keep'} the saved key that ends in ${creds.api_key_masked!.slice(-4)}.`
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
          <Field
            label="Sender IDs"
            hint={ids.length > 1 ? 'One is picked for each text.' : undefined}
          >
            <View className="flex-row flex-wrap gap-2">
              {ids.map((id) => (
                <View
                  key={id}
                  className={cn(
                    'h-10 flex-row items-center rounded-[10px] border pl-3',
                    senderIds(base?.sender_id).includes(id) ? 'border-slate-300 bg-white' : CHANGED,
                  )}
                >
                  <Text tabular className="text-[14px]">
                    {id}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${id}`}
                    onPress={() => setIds(ids.filter((x) => x !== id))}
                    className="h-10 w-10 items-center justify-center active:opacity-60"
                  >
                    <Icon icon={XIcon} size={16} rawColor="#475569" />
                  </Pressable>
                </View>
              ))}
              {newId === null ? (
                <Button
                  variant="outline"
                  icon={Plus}
                  label="Add number"
                  onPress={() => setNewId('')}
                />
              ) : (
                <View className="flex-row gap-2">
                  <View className="w-48">
                    <Input
                      autoFocus
                      value={newId}
                      onChangeText={setNewId}
                      onSubmitEditing={addId}
                      placeholder="e.g. 8809…"
                      autoCapitalize="none"
                      accessibilityLabel="New sender ID"
                    />
                  </View>
                  <Button variant="outline" label="Add" onPress={addId} />
                </View>
              )}
            </View>
          </Field>
        </View>
      </Card>
    </View>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <View className="min-w-[160px] flex-1">
      <Text className="text-[13px] leading-[18px] text-slate-500">{label}</Text>
      <Text weight="semibold" tabular className="text-[16px] leading-6">
        {value}
      </Text>
      <Text className="text-[13px] leading-[18px] text-slate-500">{sub}</Text>
    </View>
  );
}
