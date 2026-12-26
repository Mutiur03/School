/**
 * A school's subscription, ported from dashboard/src/pages/SuperAdmin/SchoolBillingEditor.tsx:
 * access banner, Status (fills the dates that status needs), Plan, Annual price, Currency, the
 * status's date fields, internal notes, Reset / Save. Endpoints: GET/PUT /api/platform/schools/:id/billing.
 * Saving is confirmed (strong wording when it locks the school) and single-flight; the server
 * validates the same schema again.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Field } from '@/components/ui/Field';
import { CalendarClock, RefreshCw } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ErrorMessage, LoadingState } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage } from '@/features/admin/errors';
import { BILLING_STATUS_LABELS } from '@/features/billing/model';
import { SUBSCRIPTION_STATUS_FIELDS } from '@school/shared-schemas';
import type { SubscriptionStatus } from '@/lib/api';
import { Card, Grid } from './kit';
import { Note } from './look';
import { CHANGED, useSaveBar, type SaveBarState } from './save-bar';
import { usePlatformApi } from '@/session/ApiProvider';
import {
  BILLING_DATE_LABELS,
  extendTrial,
  startPaidYear,
  type BillingForm,
  accessSummary,
  applyStatusDefaults,
  billingConfirm,
  billingPayload,
  changedFields,
  toBillingForm,
  updateBillingField,
} from './model';
import { platformSchemas } from './schemas';
import { FadeSlideIn, usePlatformKey, type useConfirmGate } from './ui';

const STATUS_OPTIONS = (Object.keys(BILLING_STATUS_LABELS) as SubscriptionStatus[]).map((s) => ({
  value: s,
  label: BILLING_STATUS_LABELS[s],
}));

export function BillingEditor({
  schoolId,
  schoolName,
  confirm,
  fill,
  onBar,
}: {
  schoolId: number;
  schoolName: string;
  confirm: ReturnType<typeof useConfirmGate>;
  /** Open with these dates filled in (Overview's buttons). Saved only by the save bar. */
  fill?: string;
  onBar?: (bar: SaveBarState | null) => void;
}) {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const queryClient = useQueryClient();
  const toast = useToast();
  const q = useQuery({
    queryKey: key('billing', schoolId),
    queryFn: ({ signal }) => platform.getBilling(schoolId, signal),
  });
  const [form, setForm] = useState<BillingForm | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The saved form last loaded. A live refetch replaces the form only while it still equals this.
  const loaded = useRef<string | null>(null);
  const filled = useRef(false);
  useEffect(() => {
    if (!q.data) return;
    const next = toBillingForm(q.data);
    const before = loaded.current;
    loaded.current = JSON.stringify(next);
    // The buttons on Overview land here with the form filled in, once.
    const start = !filled.current;
    filled.current = true;
    if (start && fill === 'paid-year') setForm(startPaidYear(next, platformSchemas));
    else if (start && fill === 'trial') setForm(extendTrial(next, platformSchemas));
    else setForm((cur) => (cur === null || JSON.stringify(cur) === before ? next : cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the saved billing changes
  }, [q.data]);

  const saved = q.data ? toBillingForm(q.data) : null;
  const changes = form && saved ? changedFields(form, saved) : 0;
  useSaveBar(onBar, changes, confirm.gate.busy, {
    submit: () => save(),
    discard: () => {
      setError(null);
      setForm(saved);
    },
  });

  if (q.isLoading) return <LoadingState label="Loading billing details…" />;
  if (!form) {
    return (
      <View className="items-center gap-3 py-6">
        <Text size="sm" color="mutedForeground">
          Billing details are unavailable.
        </Text>
        <Button
          variant="outline"
          size="sm"
          icon={RefreshCw}
          label="Retry"
          onPress={() => void q.refetch()}
        />
      </View>
    );
  }

  const fields = SUBSCRIPTION_STATUS_FIELDS[form.status];
  const required = new Set(fields.required);
  const summary = accessSummary(form);
  const mark = (k: keyof BillingForm) => (saved && saved[k] !== form[k] ? CHANGED : undefined);
  const busy = confirm.gate.busy;

  function save() {
    if (!form) return;
    const built = billingPayload(form, platformSchemas);
    if (!built.ok) {
      setError(built.error);
      return;
    }
    setError(null);
    const copy = billingConfirm(
      schoolName,
      q.data?.status ?? null,
      form.status,
      (s) => BILLING_STATUS_LABELS[s],
    );
    confirm.ask(copy, async () => {
      try {
        const saved = await platform.updateBilling(schoolId, built.value);
        queryClient.setQueryData(key('billing', schoolId), saved);
        setForm(toBillingForm(saved));
        void queryClient.invalidateQueries({ queryKey: key('schools') });
        toast.success('Billing details updated');
      } catch (e) {
        toast.error(mutationErrorMessage(e, 'Failed to update billing details'));
      }
    });
  }

  const prefill = (next: BillingForm) => {
    setError(null);
    setForm(next);
  };
  const live = q.data?.status ?? form.status;

  return (
    <View className="gap-5" testID="platform-billing">
      <Note
        testID="billing-summary"
        tone={
          summary.locksNow || form.status === 'past_due'
            ? 'red'
            : form.status === 'active'
              ? 'green'
              : 'blue'
        }
        icon={CalendarClock}
        title={summary.headline}
        text={summary.detail}
        right={
          live !== 'active' && !changes ? (
            <>
              <Button
                variant="outline"
                testID="billing-extend"
                label="Extend trial"
                disabled={busy}
                onPress={() => prefill(extendTrial(form, platformSchemas))}
              />
              <Button
                testID="billing-paid-year"
                label="Start paid year"
                disabled={busy}
                onPress={() => prefill(startPaidYear(form, platformSchemas))}
              />
            </>
          ) : undefined
        }
      />
      <Card
        title="Billing details"
        sub="The school sees its plan and dates on its Subscription page."
      >
        <View className="gap-5">
          <Grid cols={3}>
            <Field label="Status">
              <Select
                label="Status"
                value={form.status}
                options={STATUS_OPTIONS}
                onChange={(s) => setForm(applyStatusDefaults(form, s, platformSchemas))}
                testID="billing-status"
              />
            </Field>
            <Field label="Yearly price" hint="Before any discount.">
              <Input
                value={form.annual_price}
                className={mark('annual_price')}
                placeholder="Not set"
                keyboardType="decimal-pad"
                accessibilityLabel="Yearly price"
                onChangeText={(v) =>
                  setForm(updateBillingField(form, 'annual_price', v.replace(/[^\d.]/g, '')))
                }
              />
            </Field>
            <Field label="Currency">
              <Input
                value={form.currency}
                className={mark('currency')}
                maxLength={3}
                autoCapitalize="characters"
                accessibilityLabel="Currency"
                onChangeText={(v) => setForm(updateBillingField(form, 'currency', v.toUpperCase()))}
              />
            </Field>
          </Grid>
          {fields.visible.length ? (
            <Grid cols={3}>
              {fields.visible.map((f) => (
                <FadeSlideIn key={f}>
                  <Field
                    label={BILLING_DATE_LABELS[f]}
                    required={required.has(f)}
                    hint={
                      f === 'current_period_ends_at'
                        ? 'Last day the school is paid for.'
                        : undefined
                    }
                  >
                    <DateInput
                      label={BILLING_DATE_LABELS[f]}
                      value={form[f]}
                      onChange={(v) => setForm(updateBillingField(form, f, v))}
                    />
                  </Field>
                </FadeSlideIn>
              ))}
            </Grid>
          ) : null}
          <Text className="text-[13px] leading-5 text-slate-500">
            Changing the status fills in the dates it needs. Cancelled and suspended only change by
            hand.
          </Text>
          <Field label="Internal notes" hint="Only super admins see this.">
            <Input
              multiline
              rows={3}
              maxLength={2000}
              value={form.notes}
              className={mark('notes')}
              accessibilityLabel="Internal notes"
              placeholder="Renewal terms, contact history or payment notes"
              onChangeText={(v) => setForm(updateBillingField(form, 'notes', v))}
            />
          </Field>
          {error ? (
            <FadeSlideIn>
              <ErrorMessage message={error} />
            </FadeSlideIn>
          ) : null}
        </View>
      </Card>
    </View>
  );
}
