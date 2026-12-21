/**
 * "New expense account" from inside the voucher form (mockup "Accounts and fees redesign",
 * Vouchers): a name, and the type or bank details where the field doesn't settle them. The new
 * account is picked in the line that asked for it. Starting balances are set on Account heads.
 * Live data: POST /api/acc-heads (admin, school from the session).
 */
import type { AccHeadType } from '@school/shared-schemas';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import {
  clashMessage,
  quickHeadClash,
  quickHeadDefaults,
  quickHeadInput,
  typeOptions,
  type QuickHeadPreset,
} from '@/features/accounts/model';
import { mutationErrorMessage } from '@/features/admin/errors';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import { FinanceDialog, FormFooter } from '@/features/finance/kit';
import { MONEY_KEYS, useAccHeads, useFinanceKey } from '@/features/finance/queries';
import { useApi } from '@/session/ApiProvider';

export function QuickHeadDialog({
  preset,
  onCreated,
  onClose,
}: {
  preset: QuickHeadPreset;
  onCreated: (id: number) => void;
  onClose: () => void;
}) {
  const { accounts } = useApi();
  const toast = useToast();
  const qc = useQueryClient();
  const key = useFinanceKey();
  const flight = useSingleFlight();
  const headsQ = useAccHeads();
  const heads = headsQ.data ?? [];
  const [f, setF] = useState(() => quickHeadDefaults(preset, heads));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isCash = f.type === 'asset' && f.cashBank;
  const clash = quickHeadClash(heads, f.name);

  const submit = () =>
    void flight.run(async () => {
      const r = quickHeadInput(f, heads);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setError(null);
      setBusy(true);
      try {
        const id = await accounts.createHead(r.input);
        for (const k of MONEY_KEYS) void qc.invalidateQueries({ queryKey: key(...k) });
        // wait for the list so the new account is an option before it is picked
        const fresh = await headsQ.refetch();
        const created =
          id ?? fresh.data?.find((h) => h.name.toLowerCase() === r.input.name.toLowerCase())?.id;
        toast.success('Account added.');
        if (created) onCreated(created);
        onClose();
      } catch (e) {
        toast.error(mutationErrorMessage(e, 'Failed to add the account.'));
      } finally {
        setBusy(false);
      }
    });

  return (
    <FinanceDialog
      open
      onClose={onClose}
      busy={busy}
      width={480}
      title={
        isCash ? 'New cash or bank account' : preset.type ? `New ${f.type} account` : 'New account'
      }
      sub="It is picked in your voucher when you add it."
      testID="quick-head"
      footer={
        <FormFooter
          label="Add account"
          busy={busy}
          disabled={!f.name.trim() || !!clash}
          onSubmit={submit}
          onCancel={onClose}
          cancelLabel="Back to voucher"
          testID="quick-head-submit"
        />
      }
    >
      <Field label="Name" required error={clash ? clashMessage(clash.name) : (error ?? undefined)}>
        <Input
          value={f.name}
          onChangeText={(name) => setF({ ...f, name })}
          invalid={!!clash || !!error}
          placeholder={isCash ? 'Janata Bank' : 'Repairs'}
          maxLength={100}
          accessibilityLabel="Name"
          autoFocus
          testID="quick-head-name"
        />
      </Field>
      {preset.type ? null : (
        <Field label="Type" required>
          <Select
            label="Type"
            value={f.type}
            onChange={(type: AccHeadType) => setF({ ...f, type })}
            options={typeOptions}
          />
        </Field>
      )}
      {!preset.type && f.type === 'asset' ? (
        <Switch
          value={f.cashBank}
          onChange={(cashBank) => setF({ ...f, cashBank })}
          label="Cash or bank account"
          description="Money can go in and out of it."
        />
      ) : null}
      {isCash ? (
        <>
          <Field label="Bank name" hint="Leave empty for cash">
            <Input
              value={f.bankName}
              onChangeText={(bankName) => setF({ ...f, bankName })}
              maxLength={150}
              accessibilityLabel="Bank name"
            />
          </Field>
          <Field label="Account number (optional)">
            <Input
              value={f.accountNo}
              onChangeText={(accountNo) => setF({ ...f, accountNo })}
              maxLength={50}
              accessibilityLabel="Account number"
            />
          </Field>
        </>
      ) : null}
    </FinanceDialog>
  );
}
