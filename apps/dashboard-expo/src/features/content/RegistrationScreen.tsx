/**
 * Class 6 / 8 / 9 and Junior Scholarship registrations (mockup "Registration and admission
 * redesign"; one screen, four variants): a Registrations tab with status chips, a section filter,
 * search and the whole registration behind each row, and a Settings tab for the year.
 * Live data: /api/registration-settings/<variant>, /api/registrations/<variant>/* (src/lib/api/registration.ts).
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { usePageState } from '@/navigation/page-memory';
import { useState, type ComponentProps } from 'react';
import { View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { ClipboardList } from '@/components/ui/icons';
import { headerSortValue, parseSortValue } from '@/components/ui/table-sort';
import { plural } from '@/features/admin/errors';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { FilterSelect } from '@/features/finance/kit';
import { StateMessage } from '@/features/platform/kit';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { useDebounced } from '@/hooks/useDebounced';
import {
  REG_CONFIG,
  type RegConfig,
  type RegListParams,
  type RegSort,
  type RegStatus,
  type RegVariant,
  type Registration,
} from '@/lib/api';
import { pdfFileName } from '@/lib/files/pdf-name';
import { XLSX_MIME } from '@/lib/files/save-file';
import { useGuardedAction } from '@/navigation/LeaveGuard';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { joinParts, registrationSections } from './admission-model';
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
  contactLine,
  listSummary,
  savedDay,
  savedTime,
  statusParam,
  type StatusFilter,
} from './forms/model';
import { OpenPill, UnderlineTabs } from './forms/parts';
import { datedName, regYearOptions } from './model';
import { RegistrationSettings } from './RegistrationSettings';
import { useFileTasks, ZIP_MIME } from './ui';

type Tab = 'registrations' | 'settings';
const TABS = [
  { id: 'registrations', label: 'Registrations' },
  { id: 'settings', label: 'Settings' },
] as const;
const SORT_KEYS = ['name', 'section', 'roll', 'status', 'date'] as const;
const LIMIT = 50;

type Widths = ComponentProps<typeof FormList>['widths'];
const COLS: readonly FormCol[] = [
  { label: 'Section', w: 12, tab: 14, sortKey: 'section' },
  { label: 'Roll', w: 10, tab: 12, sortKey: 'roll' },
];
const WIDTHS: Widths = { student: [42, 42], status: [14, 22], saved: 10, actions: [12, 10] };
/** Class 9 also shows the group. */
const COLS_9: readonly FormCol[] = [...COLS, { label: 'Group', w: 15, tab: 0 }];
const WIDTHS_9: Widths = { student: [30, 42], status: [14, 22], saved: 10, actions: [9, 10] };

const nameOf = (r: Registration) => r.name || 'No name';
const placeOf = (r: Registration) =>
  joinParts(r.section && `Section ${r.section}`, r.roll && `roll ${r.roll}`) ?? '';

const toRow = (r: Registration): FormRow => ({
  id: r.id,
  name: nameOf(r),
  nameBn: r.nameBn,
  photo: r.photo,
  confirmed: r.status === 'approved',
  saved: savedDay(r.submitted),
  sub: placeOf(r),
  cells: [r.section, r.roll, r.fields.group_class_nine ?? ''],
});

const toDetail = (cfg: RegConfig, r: Registration): FormDetailData => ({
  id: r.id,
  name: nameOf(r),
  photo: r.photo,
  confirmed: r.status === 'approved',
  saved: savedTime(r.submitted),
  place: joinParts(cfg.shortTitle, placeOf(r)) ?? cfg.shortTitle,
  phonePlace: placeOf(r),
  contact: contactLine(r.fields),
  sections: registrationSections(cfg.variant, r.fields),
});

export function RegistrationScreen({ variant }: { variant: RegVariant }) {
  const cfg = REG_CONFIG[variant];
  const { registration } = useApi();
  const { resolution } = useTenant();
  const { realSections } = useSchoolClasses();
  const files = useFileTasks();
  const phone = useBreakpoint() === 'mobile';
  const laptop = useMinWidth('lg');
  const [tab, setTab] = usePageState<Tab>('tab', 'registrations');
  const guarded = useGuardedAction();
  const [picked, setPicked] = usePageState<string | null>('picked', null);
  const [page, setPage] = usePageState('page', 1);
  const [search, setSearch] = usePageState('search', '');
  const [status, setStatus] = usePageState<StatusFilter>('status', 'all');
  const [section, setSection] = usePageState('section', '');
  const [sort, setSort] = usePageState('sort', '');
  const [openReg, setOpenReg] = useState<Registration | null>(null);
  const [deleting, setDeleting] = useState<Registration | null>(null);
  const dSearch = useDebounced(search, 300);

  // Latest settings (no year): the default year for both tabs, as on the web.
  const latest = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'registration', variant, 'settings', 'latest'),
    queryFn: ({ signal }) => registration.settings(cfg, null, signal),
  });
  const baseYear = latest.data?.year ?? new Date().getFullYear();
  const year = picked ?? String(baseYear);
  // The picked year's own settings, for the Open / Closed pill.
  const ofYear = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'registration', variant, 'settings', year),
    queryFn: ({ signal }) => registration.settings(cfg, year, signal),
    enabled: !latest.isPending,
  });
  const isOpen = !!ofYear.data?.reg_open;

  const [sortKey, order] = sort
    ? (sort.split(':') as [RegSort, 'asc' | 'desc'])
    : [undefined, undefined];
  const filters: Omit<RegListParams, 'page' | 'limit'> = {
    year,
    status: statusParam<RegStatus>(status),
    sections: section ? [section] : [],
    search: dSearch,
    sort: sortKey,
    order,
  };
  const params: RegListParams = { ...filters, page, limit: LIMIT };
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'registration', variant, 'list', params),
    queryFn: ({ signal }) => registration.list(cfg, params, signal),
    placeholderData: keepPreviousData,
    enabled: !latest.isPending,
  });
  const meta = q.data?.meta;
  const rows = q.data?.rows ?? [];
  // The last one of the last page was deleted: step back to the page that is now the last.
  if (meta && !q.isPlaceholderData && page > meta.totalPages) setPage(meta.totalPages);
  const narrowed = !!(search.trim() || section);
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };
  const clear = () => {
    setSearch('');
    setStatus('all');
    setSection('');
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

  const setRegStatus = useAdminMutation({
    mutationFn: async (v: { reg: Registration; status: RegStatus }) => {
      await registration.setStatus(cfg, v.reg.id, v.status);
      return v.status;
    },
    invalidate: [['registration', variant, 'list']],
    success: (s) =>
      s === 'approved' ? 'Registration confirmed.' : 'The student can change it again.',
    failure: 'Couldn’t change the registration.',
    onSuccess: (s) => setOpenReg((d) => (d ? { ...d, status: s } : d)),
  });
  const remove = useAdminMutation({
    mutationFn: (id: string) => registration.remove(cfg, id),
    invalidate: [['registration', variant, 'list']],
    success: 'Registration deleted.',
    failure: 'Couldn’t delete the registration.',
    onSuccess: () => {
      setDeleting(null);
      setOpenReg(null);
    },
  });

  const pdfName = (r: Registration) =>
    pdfFileName([cfg.pdfPrefix.replace(/_$/, ''), r.name, r.section, r.roll]);
  const pdfChoice = (r: Registration, kind: 'saved' | 'now', sub?: string): PdfChoice => {
    const load = () => registration.pdf(cfg, r.id, kind === 'now');
    return {
      kind,
      sub,
      open: () => files.pdf(`pdf-${r.id}`, load, pdfName(r), 'Couldn’t open the PDF.'),
    };
  };
  /**
   * A confirmed registration keeps the PDF it was confirmed with (made and stored the first time
   * it's opened). Unconfirmed ones, and ones confirmed before copies were kept, have only today's.
   */
  const pdfsOf = (r: Registration): PdfChoice[] => {
    if (r.status !== 'approved') {
      return [pdfChoice(r, 'now', 'Not confirmed yet, so no copy is kept')];
    }
    if (!r.frozen) {
      return [pdfChoice(r, 'now', 'Confirmed before copies were kept')];
    }
    return [
      pdfChoice(
        r,
        'saved',
        r.pdfKeptAt
          ? `As confirmed, kept since ${savedTime(r.pdfKeptAt)}`
          : 'As confirmed, kept from the first time it’s opened',
      ),
      pdfChoice(r, 'now', 'Made now from today’s settings and answers'),
    ];
  };
  const actionsFor = (r: Registration) => ({
    pdfs: r.id ? pdfsOf(r) : [],
    toggle: () =>
      setRegStatus.mutate({ reg: r, status: r.status === 'approved' ? 'pending' : 'approved' }),
    remove: () => setDeleting(r),
  });
  const byId = (id: string) => rows.find((r) => r.id === id);

  const yearSelect = (
    <FilterSelect
      label={cfg.yearShort}
      value={year}
      // Settings also offers the year after, so it can be created ahead of time.
      options={regYearOptions(baseYear, [year], tab === 'settings').map((y) => ({
        value: String(y),
        label: cfg.yearText(y),
      }))}
      onChange={(v) => guarded(() => reset(setPicked)(v))}
      className={cfg.yearShort === 'Year' ? 'w-[130px]' : 'w-[164px]'}
      testID="reg-year"
    />
  );
  const sections = realSections(cfg.programClass);
  const sectionSelect = sections.length ? (
    <FilterSelect
      label="Section"
      value={section}
      text={section || 'All'}
      options={[
        { value: '', label: 'All sections' },
        ...sections.map((s) => ({ value: s, label: `Section ${s}` })),
      ]}
      onChange={reset(setSection)}
      className={phone ? 'w-[126px]' : 'w-[150px]'}
      testID="reg-section"
    />
  ) : null;
  const exportFile = (kind: 'sheet' | 'photos') =>
    files.save(
      kind,
      () => registration.export(cfg, kind, filters),
      kind === 'sheet'
        ? datedName(`${cfg.exportPrefix}Registrations_${year}_`, 'xlsx')
        : `${cfg.exportPrefix}Photos_${year}.zip`,
      kind === 'sheet' ? XLSX_MIME : ZIP_MIME,
      kind === 'sheet' ? 'Couldn’t make the Excel sheet.' : 'Couldn’t get the photos.',
    );
  // The server's exports follow the status and the section, but not the search.
  const searching = !!search.trim();
  const download = (
    <DownloadMenu
      testID="reg"
      disabled={state !== 'list'}
      busy={files.busy === 'sheet' || files.busy === 'photos'}
      iconOnly={!laptop}
      sheet={{
        sub: searching
          ? 'Everyone the filters show, without the search'
          : `The ${plural(meta?.total ?? 0, 'registration')} shown now, with all details`,
        onPress: () => exportFile('sheet'),
      }}
      photos={{
        sub: searching
          ? 'Photos of the same students'
          : `Photos of the ${plural(meta?.total ?? 0, 'registration')} shown now`,
        onPress: () => exportFile('photos'),
      }}
    />
  );

  const empty = (
    <StateMessage
      testID="empty-state"
      icon={ClipboardList}
      title={`No registrations for ${cfg.yearText(year)} yet`}
      text={
        isOpen
          ? 'The form is open on the website. Each one shows here when a student saves it.'
          : 'Registration is closed. Open it in Settings and the form shows on the website.'
      }
      action={
        isOpen ? undefined : <Button label="Go to settings" onPress={() => setTab('settings')} />
      }
    />
  );

  const badge = ofYear.data ? <OpenPill open={isOpen} /> : undefined;
  const tabs = (
    <View className={phone ? '-mt-3' : '-mt-2'}>
      <UnderlineTabs
        tabs={TABS}
        value={tab}
        onChange={(t) => guarded(() => setTab(t))}
        testID="reg-tab"
      />
    </View>
  );

  if (tab === 'settings') {
    return (
      <RegistrationSettings
        cfg={cfg}
        year={year}
        ready={!latest.isPending}
        frame={(f) => (
          <PageLayout
            title={cfg.title}
            scrollKey="settings"
            hideHeader={phone}
            badge={badge}
            description={
              ofYear.data && !ofYear.data.exists
                ? `No settings for ${cfg.yearText(year)} yet.`
                : cfg.settingsDesc
            }
            actions={yearSelect}
            footer={f.footer}
            dockFooter
            onRefresh={f.refresh}
            refreshing={f.refreshing}
          >
            {f.step ? null : (
              <>
                {tabs}
                {phone ? <View className="-mb-2 flex-row">{yearSelect}</View> : null}
              </>
            )}
            {f.children}
          </PageLayout>
        )}
      />
    );
  }

  return (
    <PageLayout
      title={cfg.title}
      hideHeader={phone}
      badge={badge}
      description={
        state === 'loading'
          ? 'Loading'
          : state === 'error'
            ? 'Not loaded'
            : state === 'empty'
              ? `No one has registered for ${cfg.yearText(year)} yet.`
              : meta
                ? listSummary(
                    meta,
                    narrowed,
                    'registration',
                    (n) => `${n.toLocaleString()} registered for ${cfg.yearText(year)}`,
                  )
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
      {tabs}
      <FormList
        testID="registrations"
        noun="registration"
        cols={variant === 'class-9' ? COLS_9 : COLS}
        widths={variant === 'class-9' ? WIDTHS_9 : WIDTHS}
        rows={rows.map(toRow)}
        state={state}
        empty={empty}
        onRetry={() => void q.refetch()}
        onClear={clear}
        status={status}
        onStatus={reset(setStatus)}
        counts={state === 'loading' || state === 'error' ? undefined : meta}
        search={search}
        onSearch={reset(setSearch)}
        searchPlaceholder="Name, roll or birth no."
        searchWidth={280}
        searchTestID="reg-search"
        filter={sectionSelect}
        phoneTools={
          <>
            {yearSelect}
            {state === 'empty' ? null : (
              <>
                {sectionSelect}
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
        onOpen={(id) => setOpenReg(byId(id) ?? null)}
        menu={(row) => {
          const r = byId(row.id);
          return r ? formMenu(row.confirmed, 'registration', actionsFor(r)) : [];
        }}
      />
      <FormDetail
        form={openReg && !deleting ? toDetail(cfg, openReg) : null}
        noun="registration"
        onClose={() => setOpenReg(null)}
        actions={actionsFor(openReg ?? ({} as Registration))}
        saving={setRegStatus.isPending}
        opening={files.busy === `pdf-${openReg?.id}`}
        testID="reg-detail"
      />
      <DeleteFormDialog
        form={deleting ? toDetail(cfg, deleting) : null}
        noun="registration"
        busy={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </PageLayout>
  );
}
