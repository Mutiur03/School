/**
 * Academic transcript / certificate applications: the public letters to the
 * headmaster, with Student / Exam / Year / Mobile / Status filters, a detail dialog (details,
 * PDF, approve / unlock) and delete.
 * Live data: /api/admin/certificate-applications (Nest, admin only, school from the session).
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import {
  APPLICANT_ID_TYPE_LABELS,
  APPLICANT_RELATION_LABELS,
  APPLICATION_DOCUMENT_LABELS,
  districts,
  upazilas,
  type ApplicantIdType,
  type ApplicantRelation,
  type ApplicationDocument,
} from '@school/shared-schemas';
import { PageLayout } from '@/components/layout/PageLayout';
import { ActionButton } from '@/components/ui/ActionButton';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { headerSortValue, parseSortValue } from '@/components/ui/table-sort';
import { Dialog } from '@/components/ui/Dialog';
import { Eye, FileText, Trash2, XIcon } from '@/components/ui/icons';
import { MultiSelect } from '@/components/ui/MultiSelect';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';
import { ErrorState } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useDebounced } from '@/hooks/useDebounced';
import { pdfFileName } from '@/lib/files/pdf-name';
import type {
  ApplicationList,
  ApplicationParams,
  ApplicationRecord,
  ApplicationSort,
  ApplicationStatus,
} from '@/lib/api';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { dateTimeOf } from './model';
import { DetailGrid, useFileTasks } from './ui';

const SORT_KEYS = ['name', 'exam', 'year', 'mobile', 'updated'] as const;
const QUERY = 'certificate-applications';

/** Detail rows in order, with their labels. */
const FIELDS: [string, string][] = [
  ['documents', 'Documents'],
  ['exam', 'Exam'],
  ['passing_year', 'Passing year'],
  ['roll', 'Roll'],
  ['registration_no', 'Registration no.'],
  ['student_name_bn', 'Student'],
  ['father_name_bn', 'Father'],
  ['mother_name_bn', 'Mother'],
  ['gender', 'Gender'],
  ['applicant_relation', 'Applicant'],
  ['applicant_name_bn', "Applicant's name"],
  ['address_village_road_bn', 'Village/Road'],
  ['address_post_office_bn', 'Post office'],
  ['address_upazila', 'Upazila/Thana'],
  ['address_district', 'District'],
  ['mobile', 'Mobile'],
  ['applicant_id_type', 'ID type'],
  ['applicant_id_no', 'ID no.'],
];

/** Stored ids/keys → what the admin reads. */
function display(field: string, v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  switch (field) {
    case 'documents':
      return v
        .split(', ')
        .map((k) => APPLICATION_DOCUMENT_LABELS[k as ApplicationDocument]?.bn ?? k)
        .join(', ');
    case 'applicant_id_type':
      return APPLICANT_ID_TYPE_LABELS[v as ApplicantIdType]?.bn ?? v;
    case 'applicant_relation':
      return APPLICANT_RELATION_LABELS[v as ApplicantRelation]?.bn ?? v;
    case 'address_upazila':
      return upazilas.find((u) => u.id === v)?.bn ?? v;
    case 'address_district':
      return districts.find((d) => d.id === v)?.bn ?? v;
    default:
      return v;
  }
}

function summary(meta: ApplicationList['meta'] | undefined, filtered: boolean) {
  if (!meta) return 'Loading…';
  const total = filtered ? `${meta.total} of ${meta.totalAll}` : `${meta.totalAll}`;
  return [
    `${total} application${meta.totalAll === 1 ? '' : 's'}`,
    meta.pendingCount ? `${meta.pendingCount} pending` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const studentName = (r: ApplicationRecord) => r.data.student_name_bn || 'Unnamed student';

export function CertificateApplicationsScreen() {
  const { certificateApplications: applications } = useApi();
  const { resolution } = useTenant();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [exam, setExam] = useState<string[]>([]);
  const [year, setYear] = useState<string[]>([]);
  const [status, setStatus] = useState<ApplicationStatus[]>([]);
  const [sort, setSort] = useState('updated:desc');
  const [viewing, setViewing] = useState<ApplicationRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApplicationRecord | null>(null);
  const dName = useDebounced(name, 300);
  const dMobile = useDebounced(mobile, 300);

  const [sortKey, order] = sort.split(':') as [ApplicationSort, 'asc' | 'desc'];
  const params: ApplicationParams = {
    page,
    limit,
    sort: sortKey,
    order,
    name: dName,
    mobile: dMobile,
    exam,
    year,
    status,
  };
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, QUERY, params),
    queryFn: ({ signal }) => applications.list(params, signal),
    placeholderData: keepPreviousData,
  });
  const meta = q.data?.meta;
  const filtersActive = !!(
    name.trim() ||
    mobile.trim() ||
    exam.length ||
    year.length ||
    status.length
  );
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };
  const clear = () => {
    setName('');
    setMobile('');
    setExam([]);
    setYear([]);
    setStatus([]);
    setPage(1);
  };

  const remove = useAdminMutation({
    mutationFn: (id: string) => applications.remove(id),
    invalidate: [[QUERY]],
    success: 'Application deleted',
    failure: 'Error deleting application',
    onSuccess: () => {
      setDeleteTarget(null);
      setViewing(null);
    },
  });

  const actions = (r: ApplicationRecord) => (
    <View className="flex-row gap-0.5">
      <ActionButton
        icon={Eye}
        label={`View ${studentName(r)}`}
        tone="blue"
        onPress={() => setViewing(r)}
      />
      <ActionButton
        icon={Trash2}
        label={`Delete application of ${studentName(r)}`}
        tone="red"
        onPress={() => setDeleteTarget(r)}
      />
    </View>
  );
  const columns: Column<ApplicationRecord>[] = [
    {
      key: 'student',
      label: 'Student',
      sortKey: 'name',
      className: 'min-w-0 flex-1',
      render: (r) => (
        <View className="min-w-0 flex-1">
          <Text size="sm" weight="medium" numberOfLines={1}>
            {studentName(r)}
          </Text>
          <Text size="xs" color="mutedForeground" numberOfLines={1}>
            {`Roll ${r.data.roll ?? '—'}`}
          </Text>
        </View>
      ),
    },
    {
      key: 'exam',
      label: 'Exam',
      sortKey: 'exam',
      className: 'w-20',
      render: (r) => <Text size="sm">{r.data.exam ?? '—'}</Text>,
    },
    {
      key: 'year',
      label: 'Year',
      sortKey: 'year',
      className: 'w-20',
      render: (r) => (
        <Text size="sm" tabular>
          {r.data.passing_year ?? '—'}
        </Text>
      ),
    },
    {
      key: 'documents',
      label: 'Documents',
      className: 'w-48',
      render: (r) => (
        <Text size="sm" numberOfLines={2}>
          {display('documents', r.data.documents) ?? '—'}
        </Text>
      ),
    },
    {
      key: 'mobile',
      label: 'Mobile',
      sortKey: 'mobile',
      className: 'w-32',
      render: (r) => (
        <Text size="sm" tabular>
          {r.data.mobile ?? '—'}
        </Text>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      className: 'w-28',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'updated',
      label: 'Last updated',
      sortKey: 'updated',
      className: 'w-32',
      render: (r) => (
        <Text size="sm" color="mutedForeground" tabular>
          {dateTimeOf(r.updated_at)}
        </Text>
      ),
    },
    { key: 'actions', label: ' ', className: 'w-[88px]', align: 'right', render: actions },
  ];

  const examOptions = (meta?.exams ?? []).map((e) => ({ value: e, label: e }));
  const yearOptions = (meta?.years ?? []).map((y) => ({ value: String(y), label: String(y) }));

  return (
    <PageLayout
      title="Certificate Applications"
      description={summary(meta, filtersActive)}
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      <View className="flex-row flex-wrap items-center gap-2">
        <View className="min-w-[200px] flex-1">
          <SearchInput
            value={name}
            onChangeText={reset(setName)}
            placeholder="Student name or roll…"
            label="Search by student name or roll"
            testID="application-name"
          />
        </View>
        <View className="w-full sm:w-44">
          <SearchInput
            value={mobile}
            onChangeText={reset(setMobile)}
            placeholder="Mobile number"
            label="Search by mobile"
          />
        </View>
        <MultiSelect
          label="Exam"
          value={exam}
          options={examOptions}
          onChange={reset(setExam)}
          allLabel="All exams"
        />
        <MultiSelect
          label="Year"
          value={year}
          options={yearOptions}
          onChange={reset(setYear)}
          allLabel="All years"
        />
        <MultiSelect
          label="Status"
          value={status}
          options={[
            { value: 'pending', label: 'Pending' },
            { value: 'approved', label: 'Approved' },
          ]}
          onChange={reset(setStatus)}
          allLabel="Any status"
        />
        {filtersActive ? (
          <Button variant="ghost" size="sm" icon={XIcon} label="Clear filters" onPress={clear} />
        ) : null}
      </View>
      {q.isError && !q.data ? (
        <ErrorState
          title="Couldn't load applications"
          message={q.error.message}
          onRetry={() => void q.refetch()}
        />
      ) : (
        <>
          <DataTable
            testID="certificate-applications"
            sort={parseSortValue(sort, SORT_KEYS)}
            onSort={(next) => reset(setSort)(headerSortValue(next, sort, 'updated:desc'))}
            rows={q.data?.items ?? []}
            columns={columns}
            rowKey={(r) => r.id}
            loading={q.isPending}
            empty={
              filtersActive
                ? 'No applications match these filters.'
                : 'No applications have been submitted yet.'
            }
            onRowPress={setViewing}
            renderMobile={(r) => (
              <View className="flex-row items-center gap-3">
                <View className="min-w-0 flex-1 gap-1">
                  <Text size="sm" weight="medium" numberOfLines={1}>
                    {studentName(r)}
                  </Text>
                  <Text size="xs" color="mutedForeground" tabular>
                    {[r.data.exam, r.data.passing_year, r.data.roll, r.data.mobile]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  <View className="flex-row items-center gap-2">
                    <StatusBadge status={r.status} />
                  </View>
                </View>
                {actions(r)}
              </View>
            )}
          />
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Select
              label="Rows per page"
              value={limit}
              options={[50, 100, 200].map((n) => ({ value: n, label: `${n} / page` }))}
              onChange={reset(setLimit)}
            />
            <Pagination
              page={page}
              totalPages={meta?.totalPages ?? 1}
              onPage={setPage}
              busy={q.isFetching}
            />
          </View>
        </>
      )}

      <ApplicationDialog
        record={viewing}
        onClose={() => setViewing(null)}
        onDelete={(r) => setDeleteTarget(r)}
        onStatusChange={(s) => viewing && setViewing({ ...viewing, status: s })}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete application?"
        message={`Delete the application of ${deleteTarget ? studentName(deleteTarget) : 'this student'}? This cannot be undone.`}
        confirmLabel="Delete"
        busy={remove.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
      />
    </PageLayout>
  );
}

function ApplicationDialog({
  record,
  onClose,
  onDelete,
  onStatusChange,
}: {
  record: ApplicationRecord | null;
  onClose: () => void;
  onDelete: (r: ApplicationRecord) => void;
  onStatusChange: (s: ApplicationStatus) => void;
}) {
  const { certificateApplications: applications } = useApi();
  const files = useFileTasks();
  const status = useAdminMutation({
    mutationFn: async (s: ApplicationStatus) => {
      await applications.setStatus(record!.id, s);
      return s;
    },
    invalidate: [[QUERY]],
    success: (s) => (s === 'approved' ? 'Application approved' : 'Unlocked for editing'),
    failure: 'Failed to update status',
    onSuccess: (s) => onStatusChange(s),
  });
  if (!record) return null;
  const { exam, passing_year: year, roll } = record.data;
  return (
    <Dialog
      open
      onClose={onClose}
      title={studentName(record)}
      description={[exam, year, roll && `Roll ${roll}`].filter(Boolean).join(' · ')}
      size="lg"
      testID="application-dialog"
      footer={
        <>
          <Text size="xs" color="mutedForeground" className="mr-auto">
            {record.status === 'approved'
              ? 'Locked: the applicant cannot edit it.'
              : 'The applicant can still edit it.'}
          </Text>
          <Button variant="outline" icon={Trash2} label="Delete" onPress={() => onDelete(record)} />
          {record.status === 'approved' ? (
            <Button
              variant="outline"
              label={status.isPending ? 'Saving…' : 'Mark as pending (allow edit)'}
              onPress={() => status.mutate('pending')}
              disabled={status.isPending}
            />
          ) : (
            <Button
              label={status.isPending ? 'Saving…' : 'Approve'}
              onPress={() => status.mutate('approved')}
              disabled={status.isPending}
            />
          )}
        </>
      }
    >
      <View className="flex-row flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          icon={FileText}
          label={files.busy === 'pdf' ? 'Opening…' : 'Open application PDF'}
          onPress={() =>
            files.pdf(
              'pdf',
              () => applications.pdf(record.id),
              pdfFileName(['application', exam, year, roll]),
              'Failed to open application PDF',
            )
          }
          disabled={!!files.busy}
        />
        <StatusBadge status={record.status} />
      </View>
      <Text size="sm" weight="semibold">
        Details
      </Text>
      <DetailGrid
        items={FIELDS.map(([f, label]) => [label, display(f, record.data[f])] as const)}
      />
    </Dialog>
  );
}
