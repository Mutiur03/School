/**
 * Admission forms (mockup "Registration and admission redesign"): every form of one admission year,
 * server-paged, with status chips, a class filter and search. A row opens the whole form; its ⋯
 * menu opens the PDF (the kept copy or one made now), confirms the form for the student or opens
 * it for changes, and deletes it. Download gives the Excel sheet of the forms shown, or the year's photos.
 * Live data: /api/admission-settings (class list, year, open), /api/admission-forms/*.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { usePageState } from '@/navigation/page-memory';
import { useRouter } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { headerSortValue, parseSortValue } from '@/components/ui/table-sort';
import { UserPlus } from '@/components/ui/icons';
import { plural } from '@/features/admin/errors';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { FilterSelect } from '@/features/finance/kit';
import { StateMessage } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useDebounced } from '@/hooks/useDebounced';
import type { AdmissionForm, AdmissionListParams, AdmissionSort, AdmissionStatus } from '@/lib/api';
import { pdfFileName } from '@/lib/files/pdf-name';
import { XLSX_MIME } from '@/lib/files/save-file';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { admissionSections, joinParts, parseClassList } from './admission-model';
import { DownloadMenu } from './forms/DownloadMenu';
import {
  DeleteFormDialog,
  FormDetail,
  formMenu,
  type FormDetailData,
  type PdfChoice,
} from './forms/FormDetail';
import { FormList, type FormCol, type FormRow, type ListState } from './forms/FormList';
import {
  classText,
  contactLine,
  listSummary,
  savedDay,
  savedTime,
  statusParam,
  type StatusFilter,
} from './forms/model';
import { OpenPill } from './forms/parts';
import { datedName, yearsFrom } from './model';
import { useFileTasks, ZIP_MIME } from './ui';

const SORT_KEYS = ['name', 'class', 'userId', 'status', 'date'] as const;
const LIMIT = 50;

const COLS: readonly FormCol[] = [
  { label: 'Class', w: 10, tab: 14, sortKey: 'class' },
  { label: 'List, serial', w: 17, tab: 0 },
  { label: 'User ID', w: 12, tab: 17, sortKey: 'userId' },
];
const WIDTHS = {
  student: [29, 38],
  status: [14, 21],
  saved: 9,
  actions: [9, 10],
} satisfies ComponentProps<typeof FormList>['widths'];

const nameOf = (a: AdmissionForm) => a.name || 'No name';
const placeOf = (a: AdmissionForm) => joinParts(classText(a.cls), a.userId) ?? '';

const toRow = (a: AdmissionForm): FormRow => ({
  id: a.id,
  name: nameOf(a),
  nameBn: a.nameBn,
  photo: a.photo,
  confirmed: a.status === 'approved',
  saved: savedDay(a.submitted),
  sub: placeOf(a),
  cells: [classText(a.cls), joinParts(a.fields.list_type, a.fields.serial_no) ?? '', a.userId],
});

const toDetail = (a: AdmissionForm): FormDetailData => ({
  id: a.id,
  name: nameOf(a),
  photo: a.photo,
  confirmed: a.status === 'approved',
  saved: savedTime(a.submitted),
  place: classText(a.cls) || 'Admission form',
  phonePlace: placeOf(a),
  contact: contactLine(a.fields),
  sections: admissionSections(a.fields),
});

export function AdmissionFormsScreen() {
  const { admission } = useApi();
  const { resolution } = useTenant();
  const router = useRouter();
  const files = useFileTasks();
  const phone = useBreakpoint() === 'mobile';
  const [page, setPage] = usePageState('page', 1);
  const [search, setSearch] = usePageState('search', '');
  const [status, setStatus] = usePageState<StatusFilter>('status', 'all');
  const [cls, setCls] = usePageState('cls', '');
  const [year, setYear] = usePageState<string | null>('year', null);
  const [sort, setSort] = usePageState('sort', '');
  const [openForm, setOpenForm] = useState<AdmissionForm | null>(null);
  const [deleting, setDeleting] = useState<AdmissionForm | null>(null);
  const dSearch = useDebounced(search, 300);

  const settings = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'admission', 'settings'),
    queryFn: ({ signal }) => admission.settings(signal),
  });
  const settingsYear = settings.data?.year ?? new Date().getFullYear();
  // Default to the admission year from the settings until the user picks one ('' = every year).
  const yearValue = year ?? (settings.data?.year ? String(settings.data.year) : '');
  const thisYear = !!settings.data && yearValue === String(settings.data.year ?? '');
  const classes = parseClassList(settings.data?.values.class_list);

  const [sortKey, order] = (sort || 'date:desc').split(':') as [AdmissionSort, 'asc' | 'desc'];
  const filters: Omit<AdmissionListParams, 'page' | 'limit'> = {
    status: statusParam<AdmissionStatus>(status),
    cls,
    year: yearValue,
    search: dSearch,
    sort: sortKey,
    order,
  };
  const params: AdmissionListParams = { ...filters, page, limit: LIMIT };
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'admission', 'forms', params),
    queryFn: ({ signal }) => admission.forms(params, signal),
    placeholderData: keepPreviousData,
    enabled: !settings.isPending,
  });
  const meta = q.data?.meta;
  const rows = q.data?.rows ?? [];
  // The last form of the last page was deleted: step back to the page that is now the last.
  if (meta && !q.isPlaceholderData && page > meta.totalPages) setPage(meta.totalPages);
  const narrowed = !!(search.trim() || cls);
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };
  const clear = () => {
    setSearch('');
    setStatus('all');
    setCls('');
    setPage(1);
  };
  const state: ListState = q.isPending
    ? 'loading'
    : q.isError && !q.data
      ? 'error'
      : rows.length
        ? 'list'
        : narrowed || status !== 'all'
          ? 'nomatch'
          : 'empty';

  const setFormStatus = useAdminMutation({
    mutationFn: async (v: { form: AdmissionForm; status: AdmissionStatus }) => {
      await admission.setStatus(v.form.id, v.status);
      return v.status;
    },
    invalidate: [['admission', 'forms']],
    success: (s) =>
      s === 'approved' ? 'Form confirmed.' : 'The student can change the form again.',
    failure: 'Couldn’t change the form.',
    onSuccess: (s) => setOpenForm((d) => (d ? { ...d, status: s } : d)),
  });
  const remove = useAdminMutation({
    mutationFn: (id: string) => admission.removeForm(id),
    invalidate: [['admission', 'forms']],
    success: 'Form deleted.',
    failure: 'Couldn’t delete the form.',
    onSuccess: () => {
      setDeleting(null);
      setOpenForm(null);
    },
  });

  const pdfName = (a: AdmissionForm) => pdfFileName(['admission', a.name, a.userId]);
  const pdfChoice = (a: AdmissionForm, kind: 'saved' | 'now', sub: string): PdfChoice => ({
    kind,
    sub,
    open: () =>
      files.pdf(
        `pdf-${a.id}`,
        () => admission.pdf(a.id, kind === 'now'),
        pdfName(a),
        'Couldn’t open the PDF.',
      ),
  });
  /** A confirmed form keeps the PDF it was confirmed with; an unconfirmed one has only today's. */
  const pdfsOf = (a: AdmissionForm): PdfChoice[] =>
    a.status === 'approved'
      ? [
          pdfChoice(
            a,
            'saved',
            a.pdfKeptAt
              ? `As confirmed, kept since ${savedTime(a.pdfKeptAt)}`
              : 'As confirmed, kept from the first time it’s opened',
          ),
          pdfChoice(a, 'now', 'Made now from today’s settings and answers'),
        ]
      : [pdfChoice(a, 'now', 'Not confirmed yet, so no copy is kept')];
  const actionsFor = (a: AdmissionForm) => ({
    pdfs: pdfsOf(a),
    toggle: () =>
      setFormStatus.mutate({ form: a, status: a.status === 'approved' ? 'pending' : 'approved' }),
    remove: () => setDeleting(a),
  });
  const byId = (id: string) => rows.find((a) => a.id === id);

  const yearText = yearValue ? ` for ${yearValue}` : '';
  const yearSelect = (
    <FilterSelect
      label="Year"
      value={yearValue}
      text={yearValue || 'All'}
      options={[
        { value: '', label: 'All years' },
        ...yearsFrom(settingsYear).map((y) => ({ value: String(y), label: String(y) })),
      ]}
      onChange={reset((v: string) => setYear(v))}
      className="w-[130px]"
      testID="admission-year"
    />
  );
  const classSelect = (
    <FilterSelect
      label="Class"
      value={cls}
      text={cls ? classText(cls).replace(/^Class /, '') : 'All'}
      options={[
        { value: '', label: 'All classes' },
        ...classes.map((c) => ({ value: c, label: classText(c) })),
      ]}
      onChange={reset(setCls)}
      className={phone ? 'w-[130px]' : 'w-[150px]'}
      testID="admission-class"
    />
  );
  const download = (
    <DownloadMenu
      testID="admission"
      disabled={state !== 'list'}
      busy={files.busy === 'sheet' || files.busy === 'photos'}
      iconOnly={phone}
      sheet={{
        sub: `The ${plural(meta?.total ?? 0, 'form')} shown now, with all details`,
        onPress: () =>
          files.save(
            'sheet',
            () => admission.exportExcel(filters),
            datedName('admissions_export_', 'xlsx'),
            XLSX_MIME,
            'Couldn’t make the Excel sheet.',
          ),
      }}
      photos={{
        sub: yearValue
          ? `Every photo of ${yearValue}, whatever the filters`
          : 'Every photo of every year',
        onPress: () =>
          files.save(
            'photos',
            () => admission.exportPhotos(filters),
            `admission_images_${yearValue || 'all'}.zip`,
            ZIP_MIME,
            'Couldn’t get the photos.',
          ),
      }}
    />
  );

  const isOpen = !!settings.data?.open;
  const empty = (
    <StateMessage
      testID="empty-state"
      icon={UserPlus}
      title={thisYear || !yearValue ? 'No admission forms yet' : `No admission forms${yearText}`}
      text={
        !thisYear
          ? undefined
          : isOpen
            ? 'The form is open on the website. Each one shows here when a student saves it.'
            : 'Admission is closed. Open it in Settings and the form shows on the website.'
      }
      action={
        thisYear && !isOpen ? (
          <Button label="Go to settings" onPress={() => router.push('/admission/settings')} />
        ) : undefined
      }
    />
  );

  return (
    <PageLayout
      title="Admission forms"
      hideHeader={phone}
      badge={thisYear ? <OpenPill open={isOpen} /> : undefined}
      description={
        state === 'loading'
          ? 'Loading'
          : state === 'error'
            ? 'Not loaded'
            : state === 'empty'
              ? `No forms${yearText} yet.`
              : meta
                ? listSummary(meta, narrowed, 'form', (n) => `${plural(n, 'form')}${yearText}`)
                : ''
      }
      actions={
        <>
          {yearSelect}
          {state === 'empty' ? null : download}
        </>
      }
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      <FormList
        testID="admissions"
        noun="form"
        cols={COLS}
        widths={WIDTHS}
        rows={rows.map(toRow)}
        state={state}
        empty={empty}
        onRetry={() => {
          if (settings.isError) void settings.refetch();
          void q.refetch();
        }}
        onClear={clear}
        status={status}
        onStatus={reset(setStatus)}
        counts={state === 'loading' || state === 'error' ? undefined : meta}
        search={search}
        onSearch={reset(setSearch)}
        searchPlaceholder="Name, user ID, serial or birth no."
        searchWidth={320}
        searchTestID="admission-search"
        filter={classSelect}
        phoneTools={
          <>
            {yearSelect}
            {state === 'empty' ? null : (
              <>
                {classSelect}
                <View className="flex-1" />
                {download}
              </>
            )}
          </>
        }
        sort={parseSortValue(sort, SORT_KEYS)}
        onSort={(next) => reset(setSort)(headerSortValue(next, sort, ''))}
        pager={{
          page,
          limit: LIMIT,
          total: meta?.total ?? 0,
          totalPages: meta?.totalPages ?? 1,
          busy: q.isPlaceholderData,
          onPage: setPage,
        }}
        onOpen={(id) => setOpenForm(byId(id) ?? null)}
        menu={(r) => {
          const a = byId(r.id);
          return a ? formMenu(r.confirmed, 'form', actionsFor(a)) : [];
        }}
      />
      <FormDetail
        form={openForm && !deleting ? toDetail(openForm) : null}
        noun="form"
        onClose={() => setOpenForm(null)}
        actions={actionsFor(openForm ?? ({} as AdmissionForm))}
        saving={setFormStatus.isPending}
        opening={files.busy === `pdf-${openForm?.id}`}
        testID="admission-detail"
      />
      <DeleteFormDialog
        form={deleting ? toDetail(deleting) : null}
        noun="form"
        busy={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </PageLayout>
  );
}
