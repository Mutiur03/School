/**
 * One fee receipt (mockup "Receipts: one receipt"): what it paid for, the account(s) the money
 * went into and its voucher, with Print and Delete. Deleting asks first: it makes the fees due
 * again and removes the voucher. Opened from Fee Receipts and from the fees overview.
 * Live data: GET /api/fee-receipts/:id, GET /:id/pdf, DELETE /:id.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Printer, Share2, Trash2 } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import {
  Amount,
  DangerButton,
  FinanceDialog,
  Note,
  TableFoot,
  TableHead,
  TableRow,
  type Col,
} from '@/features/finance/kit';
import { MONEY_KEYS, useFinanceKey } from '@/features/finance/queries';
import { formatDay } from '@/features/holidays/model';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { openPdf, sharePdf } from '@/lib/files/open-pdf';
import { pdfFileName } from '@/lib/files/pdf-name';
import { formatMoney, formatTaka, sumPaisa, type Paisa } from '@/lib/money/money';
import { useApi } from '@/session/ApiProvider';
import { itemLabel, receivedIn } from './model';

/** What the delete question needs; list rows and full receipts both have it. */
export interface ReceiptRef {
  id: number;
  receipt_no: number;
  total: Paisa;
  voucher_no?: string;
  student?: { name: string } | null;
}

/** Open the receipt PDF (or share it from the phone's share sheet), with a toast on failure. */
export function usePrintReceipt() {
  const { fees } = useApi();
  const toast = useToast();
  return async (
    r: { id: number; receipt_no: number | null; name?: string | null },
    mode: 'view' | 'share' = 'view',
  ) => {
    try {
      const res = await (mode === 'share' ? sharePdf : openPdf)(
        () => fees.receiptPdf(r.id),
        pdfFileName(['receipt', r.receipt_no ?? r.id, r.name]),
      );
      if (res !== 'opened') toast.error('This device cannot open the receipt.');
    } catch (e) {
      toast.error(mutationErrorMessage(e, 'Failed to open the receipt'));
    }
  };
}

export function DeleteReceiptDialog({
  receipt,
  onClose,
  onDeleted,
}: {
  receipt: (ReceiptRef & { items?: readonly unknown[] }) | null;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const { fees } = useApi();
  const flight = useSingleFlight();
  const remove = useAdminMutation({
    mutationFn: (id: number) => fees.deleteReceipt(id),
    invalidate: MONEY_KEYS,
    success: 'Receipt deleted.',
    failure: 'Failed to delete the receipt.',
    onSuccess: () => {
      onClose();
      onDeleted?.();
    },
  });
  const busy = remove.isPending;
  const who = receipt?.student?.name;
  const what = receipt?.items ? plural(receipt.items.length, 'fee') : 'fees';
  return (
    <FinanceDialog
      open={receipt !== null}
      onClose={onClose}
      busy={busy}
      width={480}
      testID="confirm-dialog"
      title={`Delete receipt #${receipt?.receipt_no ?? ''}?`}
      footer={
        <>
          <Button
            variant="outline"
            label="Cancel"
            testID="confirm-dialog-cancel"
            disabled={busy}
            onPress={onClose}
          />
          <Button
            variant="destructive"
            label={busy ? 'Deleting…' : 'Delete receipt'}
            testID="confirm-dialog-confirm"
            disabled={busy}
            onPress={() => {
              if (receipt)
                void flight.run(() => remove.mutateAsync(receipt.id)).catch(() => undefined);
            }}
          />
        </>
      }
    >
      <Text className="text-[14px] leading-[22px] text-slate-700">
        {receipt
          ? `${who ? `${who}'s ${what}` : 'Its fees'} (${formatTaka(receipt.total)}) become due again, and voucher ${receipt.voucher_no ?? ''} is removed from the accounts. This can't be undone.`
          : ''}
      </Text>
    </FinanceDialog>
  );
}

const WIDE: readonly Col[] = [
  { label: 'Fee', w: 40 },
  { label: 'Charge', w: 20, right: true },
  { label: 'Waiver', w: 20, right: true },
  { label: 'Paid', w: 20, right: true },
];
const NARROW: readonly Col[] = [
  { label: 'Fee', w: 64 },
  { label: 'Paid', w: 36, right: true },
];

export function ReceiptDialog({
  id,
  onClose,
}: {
  /** null = closed. */
  id: number | null;
  onClose: () => void;
}) {
  const { fees } = useApi();
  const key = useFinanceKey();
  const { label } = useSchoolClasses();
  const phone = useBreakpoint() === 'mobile';
  const print = usePrintReceipt();
  const [deleting, setDeleting] = useState(false);
  const q = useQuery({
    queryKey: key('fee-receipts', 'one', id),
    queryFn: () => fees.receipt(id!),
    enabled: id !== null,
    staleTime: 30_000,
  });
  const r = q.data;
  const cols = phone ? NARROW : WIDE;
  const ref = r ? { id: r.id, receipt_no: r.receipt_no, name: r.student?.name } : null;
  return (
    <>
      <FinanceDialog
        open={id !== null && !deleting}
        onClose={onClose}
        width={640}
        testID="fee-receipt"
        title={r ? `Receipt #${r.receipt_no}` : 'Receipt'}
        sub={
          r
            ? `${formatDay(r.date)} · ${r.student?.name ?? '–'} · ${label(r.class, r.section)} · Roll ${r.roll}`
            : undefined
        }
        footerLeft={
          r ? (
            <DangerButton
              icon={phone ? Trash2 : undefined}
              label="Delete receipt"
              testID="fee-receipt-delete"
              onPress={() => setDeleting(true)}
            />
          ) : undefined
        }
        footer={
          <>
            {phone ? null : <Button variant="outline" label="Close" onPress={onClose} />}
            {ref && Platform.OS !== 'web' ? (
              <Button
                variant="outline"
                icon={Share2}
                label="Share"
                onPress={() => void print(ref, 'share')}
              />
            ) : null}
            {ref ? <Button icon={Printer} label="Print" onPress={() => void print(ref)} /> : null}
          </>
        }
      >
        {q.isError && !r ? (
          <Note
            tone="error"
            title="Couldn't open this receipt"
            text={q.error.message}
            action={<Button size="sm" label="Try again" onPress={() => void q.refetch()} />}
          />
        ) : !r ? (
          <View className="gap-3 py-2">
            <Skeleton height={18} />
            <Skeleton height={18} width="70%" />
            <Skeleton height={18} width="50%" />
          </View>
        ) : (
          <>
            <View className="overflow-hidden rounded-[12px] border border-slate-200">
              <TableHead cols={cols} />
              {r.items.map((i) => {
                const name = (
                  <View className="min-w-0">
                    <Text numberOfLines={1} className="text-[14px] leading-5 text-slate-700">
                      {itemLabel(i)}
                    </Text>
                    {phone && i.waiver > 0 ? (
                      <Text className="text-[13px] leading-[18px] text-slate-500">
                        {`${formatMoney(i.charge)} less ${formatMoney(i.waiver)} waiver`}
                      </Text>
                    ) : null}
                  </View>
                );
                const paid = <Amount key="paid" value={i.amount} strong />;
                return (
                  <TableRow
                    key={`${i.fee_head_id}:${i.month}`}
                    cols={cols}
                    height={44}
                    cells={
                      phone
                        ? [name, paid]
                        : [
                            name,
                            <Amount key="c" value={i.charge} />,
                            <Amount key="w" value={i.waiver} dash />,
                            paid,
                          ]
                    }
                  />
                );
              })}
              <TableFoot
                cols={cols}
                cells={
                  phone
                    ? ['Total', <Amount key="t" value={r.total} strong />]
                    : [
                        'Total',
                        <Amount key="c" value={sumPaisa(r.items, (i) => i.charge)} strong />,
                        <Amount key="w" value={sumPaisa(r.items, (i) => i.waiver)} strong dash />,
                        <Amount key="t" value={r.total} strong />,
                      ]
                }
              />
            </View>
            <Text className="text-[14px] leading-5 text-slate-700">
              {`Received in ${receivedIn(r.accounts)}. Voucher ${r.voucher_no}.`}
              {r.note ? ` Remarks: ${r.note}` : ''}
            </Text>
          </>
        )}
      </FinanceDialog>
      <DeleteReceiptDialog
        receipt={deleting && r ? r : null}
        onClose={() => setDeleting(false)}
        onDeleted={onClose}
      />
    </>
  );
}
