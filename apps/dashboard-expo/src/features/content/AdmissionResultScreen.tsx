/**
 * Admission results (mockup "Registration and admission redesign"): for one year, a row per
 * admission class with its three PDF lists. Each list is added, opened, replaced or removed on its
 * own, and shows on the website straight away. Phones get a card per class.
 * Live data: GET/POST/PATCH/DELETE /api/admission-results, POST /api/admission-results/upload-urls
 * (presigned direct upload to R2; the server re-checks each key belongs to this school). Files
 * over 50 MB go up in 10 MB parts; Cancel stops an upload before anything is saved.
 */
import { classFromLabel } from '@school/shared-schemas';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import {
  Ellipsis,
  FileText,
  Plus,
  RefreshCw,
  Trash2,
  TriangleAlert,
  Upload,
} from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { openStoredFile } from '@/features/admin/open-file';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { FilterSelect, FinanceDialog, TableHead, TableRow, type Col } from '@/features/finance/kit';
import { Card, StateMessage } from '@/features/platform/kit';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import {
  formatBytes,
  isPdf,
  RESULT_LISTS,
  RESULT_MAX_BYTES,
  type AdmissionResultRow,
  type PickedFile,
  type ResultProgress,
} from '@/lib/api';
import { pickFile } from '@/lib/files/pick-file';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { ActionMenu, IconButton } from './forms/parts';
import { FileLine, PDF_ONLY } from './forms/settings-ui';
import { admissionClasses, admissionResultRows, dayOf, resultYearOptions } from './model';

const COLS: readonly Col[] = [
  { label: 'Class', w: 16 },
  ...RESULT_LISTS.map((l) => ({ label: l.label, w: 22 })),
  { label: 'Added', w: 18 },
];

/** One list of one class: what a cell's buttons act on. */
interface Slot {
  /** Stored class name: a class number ("6"). */
  cls: string;
  list: (typeof RESULT_LISTS)[number];
  row: AdmissionResultRow | null;
}

export function AdmissionResultScreen() {
  const { admission } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const phone = useBreakpoint() === 'mobile';
  const { classes: schoolClasses, label } = useSchoolClasses();
  const [picked, setPicked] = useState<number | null>(null);
  const [adding, setAdding] = useState<(Slot & { file: PickedFile }) | null>(null);
  const [removing, setRemoving] = useState<(Slot & { row: AdmissionResultRow }) | null>(null);
  const [progress, setProgress] = useState<ResultProgress | null>(null);
  const abort = useRef<AbortController | null>(null);

  const settings = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'admission', 'settings'),
    queryFn: ({ signal }) => admission.settings(signal),
  });
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'admission', 'results'),
    queryFn: ({ signal }) => admission.results(signal),
  });
  const all = q.data ?? [];
  const base = settings.data?.year ?? new Date().getFullYear();
  const year = picked ?? base;
  const classes = admissionClasses(settings.data?.values.class_list ?? '', schoolClasses).map(
    String,
  );
  const rows = admissionResultRows(all, year, classes);
  /** Stored class names are class numbers ("6"); anything else is shown as is. */
  const classText = (c: string) => {
    const n = classFromLabel(c);
    return n === null ? c : label(n);
  };
  const slotText = (s: Slot) => `${classText(s.cls)}, ${s.list.label.toLowerCase()}`;

  const save = useAdminMutation({
    mutationFn: async (a: Slot & { file: PickedFile }) => {
      const stop = new AbortController();
      abort.current = stop;
      try {
        await admission.saveResult(
          a.row?.id ?? null,
          {
            class_name: a.row?.class_name ?? a.cls,
            admission_year: year,
            files: { [a.list.key]: a.file },
          },
          setProgress,
          stop.signal,
        );
      } catch (e) {
        if (!stop.signal.aborted) throw e;
      } finally {
        setProgress(null);
      }
      return !stop.signal.aborted;
    },
    invalidate: [['admission', 'results']],
    success: (done) => (done ? 'The list is on the website.' : null),
    failure: 'Couldn’t add the list.',
    onSuccess: () => setAdding(null),
  });
  const remove = useAdminMutation({
    mutationFn: (r: Slot & { row: AdmissionResultRow }) =>
      admission.removeResultList(r.row, r.list.key),
    invalidate: [['admission', 'results']],
    success: 'The list is off the website.',
    failure: 'Couldn’t remove the list.',
    onSuccess: () => setRemoving(null),
  });

  const choose = async (slot: Slot) => {
    const file = await pickFile(PDF_ONLY);
    if (!file) return;
    if (!isPdf(file)) toast.error('The list has to be a PDF.');
    else if (file.size > RESULT_MAX_BYTES) {
      toast.error(`${file.name} is larger than ${formatBytes(RESULT_MAX_BYTES)}.`);
    } else setAdding({ ...slot, file });
  };
  const cancel = () => {
    if (save.isPending) abort.current?.abort();
    else setAdding(null);
  };
  const open = async (key: string) => {
    if (!(await openStoredFile(key))) toast.error('Couldn’t open the PDF.');
  };

  const cell = (slot: Slot) => {
    const stored = slot.row?.[slot.list.key];
    const id = `result-${slot.cls}-${slot.list.key}`;
    if (!stored) {
      // As wide as its words, so it lines up with the Open buttons above and below it.
      return (
        <View key={slot.list.key} className="items-start">
          <Button
            variant="outline"
            size={phone ? 'default' : 'sm'}
            icon={Plus}
            label="Add PDF"
            accessibilityLabel={`Add PDF: ${slotText(slot)}`}
            onPress={() => void choose(slot)}
            testID={`${id}-add`}
          />
        </View>
      );
    }
    return (
      <View key={slot.list.key} className={phone ? 'flex-row items-center' : '-ml-2 flex-row'}>
        <Button
          variant="ghost"
          size={phone ? 'default' : 'sm'}
          icon={phone ? undefined : FileText}
          label="Open"
          accessibilityLabel={`Open ${slotText(slot)}`}
          onPress={() => void open(stored)}
          testID={`${id}-open`}
        />
        <ActionMenu
          title={slotText(slot)}
          width={240}
          items={[
            { icon: Upload, label: 'Replace the PDF', onPress: () => void choose(slot) },
            {
              icon: Trash2,
              label: 'Remove the PDF',
              danger: true,
              onPress: () => setRemoving({ ...slot, row: slot.row! }),
            },
          ]}
          trigger={(show) => (
            <IconButton
              icon={Ellipsis}
              size={phone ? 44 : 36}
              label={`More actions for ${slotText(slot)}`}
              onPress={show}
              testID={`${id}-more`}
            />
          )}
        />
      </View>
    );
  };

  const yearSelect = (
    <FilterSelect
      label="Year"
      value={year}
      options={resultYearOptions(all, base, year).map((y) => ({ value: y, label: String(y) }))}
      onChange={setPicked}
      className="w-[130px]"
      testID="result-year"
    />
  );

  const body =
    q.isError && !q.data ? (
      <Card flush>
        <StateMessage
          icon={TriangleAlert}
          title="Couldn’t load the results"
          text="Check your internet, then try again. Nothing is lost."
          action={<Button icon={RefreshCw} label="Try again" onPress={() => void q.refetch()} />}
        />
      </Card>
    ) : q.isPending || settings.isPending ? (
      <Card flush testID="admission-results">
        {phone ? null : <TableHead cols={COLS} />}
        {[0, 1, 2].map((i) => (
          <TableRow
            key={i}
            cols={phone ? [COLS[0]!, COLS[1]!] : COLS}
            height={64}
            cells={(phone ? [0, 1] : COLS).map((_, c) => (
              <Skeleton key={c} width="60%" height={16} />
            ))}
          />
        ))}
      </Card>
    ) : phone ? (
      rows.map((r) => (
        <Card key={r.key} flush testID="admission-results">
          <Text
            weight="bold"
            accessibilityRole="header"
            className="px-4 py-3 text-[16px] leading-6"
          >
            {classText(r.cls)}
          </Text>
          {RESULT_LISTS.map((list) => (
            <View
              key={list.key}
              className="min-h-14 flex-row items-center gap-3 border-t border-slate-100 py-1.5 pl-4 pr-2"
            >
              <Text style={{ flex: 1 }} className="min-w-0 text-[15px] leading-5 text-slate-700">
                {list.label}
              </Text>
              {cell({ cls: r.cls, list, row: r.result })}
            </View>
          ))}
        </Card>
      ))
    ) : (
      <Card flush testID="admission-results">
        <TableHead cols={COLS} />
        {rows.map((r) => (
          <TableRow
            key={r.key}
            cols={COLS}
            height={64}
            cells={[
              <Text key="c" weight="semibold" className="text-[15px] leading-[22px]">
                {classText(r.cls)}
              </Text>,
              ...RESULT_LISTS.map((list) => cell({ cls: r.cls, list, row: r.result })),
              r.result ? (
                dayOf(r.result.created_at)
              ) : (
                <Text key="a" className="text-[14px] leading-5 text-slate-500">
                  Nothing yet
                </Text>
              ),
            ]}
          />
        ))}
      </Card>
    );

  const size = phone ? 'lg' : 'default';
  const parts = progress && typeof progress === 'object' ? progress : null;
  const replacing = !!adding?.row?.[adding.list.key];
  return (
    <PageLayout
      title="Admission results"
      description="PDF lists for each class. They show on the website as soon as you add them."
      hideHeader={phone}
      actions={yearSelect}
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      <View className={phone ? 'gap-4' : 'gap-6'}>
        {phone ? <View className="flex-row">{yearSelect}</View> : null}
        {body}
      </View>

      <FinanceDialog
        open={adding !== null}
        onClose={cancel}
        width={520}
        busy={save.isPending}
        testID="result-form"
        title={replacing ? 'Replace a result list' : 'Add a result list'}
        sub={adding ? `${slotText(adding)}, ${year}` : undefined}
        footer={
          <>
            <Button
              variant="outline"
              size={size}
              label="Cancel"
              onPress={cancel}
              disabled={progress === 'saving'}
              testID="result-cancel"
            />
            <Button
              size={size}
              label={save.isPending ? 'Uploading' : replacing ? 'Replace list' : 'Add list'}
              onPress={() => adding && save.mutate(adding)}
              disabled={save.isPending}
              testID="result-submit"
            />
          </>
        }
      >
        {adding ? (
          <>
            <View className="flex-row items-center gap-3">
              <View style={{ flex: 1 }} className="min-w-0">
                <FileLine
                  name={adding.file.name}
                  sub={
                    replacing
                      ? `${formatBytes(adding.file.size)}, takes the old PDF’s place`
                      : formatBytes(adding.file.size)
                  }
                />
              </View>
              {save.isPending ? null : (
                <Button
                  variant="outline"
                  label="Change"
                  onPress={() => void choose(adding)}
                  testID="result-change"
                />
              )}
            </View>
            {save.isPending ? (
              <View className="gap-1.5" testID="result-progress">
                <View className="flex-row items-center gap-2">
                  <Text style={{ flex: 1 }} className="text-[13px] leading-[18px] text-slate-700">
                    {progress === 'saving' ? 'Saving' : 'Uploading'}
                  </Text>
                  {parts ? (
                    <Text tabular className="text-[13px] leading-[18px] text-slate-500">
                      {`Part ${parts.part} of ${parts.parts}`}
                    </Text>
                  ) : null}
                </View>
                {parts || progress === 'saving' ? (
                  <View className="h-2 overflow-hidden rounded-full bg-slate-200">
                    <View
                      className="h-2 rounded-full bg-slate-900"
                      style={{ width: `${parts ? (parts.part / parts.parts) * 100 : 100}%` }}
                    />
                  </View>
                ) : (
                  <Skeleton height={8} className="rounded-full" />
                )}
              </View>
            ) : null}
          </>
        ) : null}
      </FinanceDialog>
      <FinanceDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        busy={remove.isPending}
        width={480}
        testID="confirm-dialog"
        title="Remove this list?"
        sub={removing ? `${slotText(removing)}, ${removing.row.admission_year}` : undefined}
        footer={
          <>
            <Button
              variant="outline"
              size={size}
              label="Keep it"
              disabled={remove.isPending}
              onPress={() => setRemoving(null)}
              testID="confirm-dialog-cancel"
            />
            <Button
              variant="destructive"
              size={size}
              icon={Trash2}
              label={remove.isPending ? 'Removing…' : 'Remove list'}
              disabled={remove.isPending}
              onPress={() => removing && remove.mutate(removing)}
              testID="confirm-dialog-confirm"
            />
          </>
        }
      >
        <Text className="text-[15px] leading-[22px] text-slate-700">
          The PDF is deleted and leaves the website right away. This can’t be undone.
        </Text>
      </FinanceDialog>
    </PageLayout>
  );
}
