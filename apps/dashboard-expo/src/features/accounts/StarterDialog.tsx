/**
 * "Usual school list": tick the account heads that fit and add them in one go, for a school with
 * none yet. Names that already exist are left out. They are added one after another; if one fails
 * the ones before it stay and the list can be sent again for the rest.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { Checkbox } from '@/components/ui/Checkbox';
import { useToast } from '@/components/ui/Toast';
import { STARTER_HEADS, quickHeadClash, starterInput } from '@/features/accounts/model';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { FinanceDialog, FormFooter, Note } from '@/features/finance/kit';
import { MONEY_KEYS, useFinanceKey } from '@/features/finance/queries';
import { Cap } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { AccHead } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

export function StarterDialog({
  open,
  heads,
  onClose,
}: {
  open: boolean;
  heads: readonly AccHead[];
  onClose: () => void;
}) {
  const { accounts } = useApi();
  const toast = useToast();
  const qc = useQueryClient();
  const key = useFinanceKey();
  const phone = useBreakpoint() === 'mobile';
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState(
    () => new Set(STARTER_HEADS.flatMap((g) => g.items.filter((h) => h.off).map((h) => h.name))),
  );
  const picked = STARTER_HEADS.flatMap((g) => g.items).filter(
    (h) => !off.has(h.name) && !quickHeadClash(heads, h.name),
  );
  const toggle = (name: string) => {
    const next = new Set(off);
    if (!next.delete(name)) next.add(name);
    setOff(next);
  };
  const add = async () => {
    setBusy(true);
    let done = 0;
    try {
      for (const h of picked) {
        await accounts.createHead(starterInput(h));
        done++;
      }
      toast.success(`${plural(done, 'account')} added.`);
      onClose();
    } catch (e) {
      const some = done ? `${plural(done, 'account')} added, then it stopped. ` : '';
      toast.error(some + mutationErrorMessage(e, 'Failed to add the accounts.'));
    } finally {
      for (const k of MONEY_KEYS) void qc.invalidateQueries({ queryKey: key(...k) });
      setBusy(false);
    }
  };
  return (
    <FinanceDialog
      open={open}
      onClose={onClose}
      busy={busy}
      title="Usual school list"
      sub="Untick what you don't need. You can add more any time."
      testID="starter"
      footer={
        <FormFooter
          label={`Add ${plural(picked.length, 'account')}`}
          busy={busy}
          disabled={picked.length === 0}
          onSubmit={() => void add()}
          onCancel={onClose}
          testID="starter-add"
        />
      }
    >
      {STARTER_HEADS.map((g) => (
        <View key={g.group} className="gap-1">
          <Cap>{g.group}</Cap>
          <View className="flex-row flex-wrap">
            {g.items.map((h) => (
              <View
                key={h.name}
                className={cn('min-h-11 justify-center', phone ? 'w-full' : 'w-1/2')}
              >
                <Checkbox
                  checked={!off.has(h.name)}
                  onChange={() => toggle(h.name)}
                  label={h.name}
                  disabled={busy}
                />
              </View>
            ))}
          </View>
        </View>
      ))}
      <Note text="Fee income accounts are made by themselves when you add fees." />
    </FinanceDialog>
  );
}
