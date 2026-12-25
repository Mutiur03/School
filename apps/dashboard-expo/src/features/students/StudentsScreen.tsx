/**
 * Student list (mockup "Student list"). Phones (`PhoneStudents`): search, class and section
 * chips, sticky class headings, rows that load as you scroll, an Add student button, select mode
 * and bottom sheets for the student, its actions, the session and the filters. Tablets and laptops
 * (`WideStudents`): the same list as cards (768–1023px, loading as you scroll) or a table (1024px
 * and up, 50 per page), filters inline from 1280px, and the student in a side panel (1280px and
 * up) or a dialog.
 * Live data: GET /api/students (search covers name, father's name, guardians' phones and, for a
 * short number, the roll; `status` and `stipendOnly` narrow it; meta has class and heading
 * counts). Add = POST /api/students (the login sheet is saved), edit = PATCH. New passwords
 * (POST /api/students/password-rotations, an .xlsx), delete (one or many), Give TC / Bring back,
 * certificate PDF, and the 4th subject (one student, or a whole class and group) work as before.
 *
 * `readOnly` is the teacher's "Students' Info": same list and details, no add / edit / delete.
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { usePageState } from '@/navigation/page-memory';
import { VALID_GROUPS, classLabel, hasGroups } from '@school/shared-schemas';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { toggleId } from '@/features/admin/selection';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import {
  addedMessage,
  importedMessage,
  credentialsFileName,
  toStudentPayload,
  type StudentFormValues,
} from '@/features/students/form';
import { useDebounced } from '@/hooks/useDebounced';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { openPdf } from '@/lib/files/open-pdf';
import { pdfFileName } from '@/lib/files/pdf-name';
import { saveFile, XLSX_MIME } from '@/lib/files/save-file';
import { buildXlsx, readXlsxRows } from '@/lib/files/xlsx';
import {
  STUDENT_TEMPLATE_COLUMNS,
  STUDENT_TEMPLATE_ROWS,
  type StudentImportRow,
} from '@/features/import/models';
import {
  bulkFourthDone,
  fourthFilterOptions,
  fourthSubjectChoices,
} from '@/features/students/fourth-subject';
import { classSectionLabel, shortClassLabel } from '@/features/school-classes/model';
import type { TeacherLevel } from '@/features/teacher/scope';
import type { PickedFile, StudentListParams, StudentRow, Subject } from '@/lib/api';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import {
  NO_FILTERS,
  classTotals,
  countLine,
  filterCount,
  listFoot,
  listParams,
  narrowsList,
  pageText,
  sessionYears,
  shortClass,
  shortPlace,
  subtitle,
  type ListFilters,
} from './list/model';
import { PhoneStudents } from './list/PhoneStudents';
import type { DetailTab, StudentAction } from './list/StudentDetails';
import type { ListState, StudentsView } from './list/view';
import { WideStudents } from './list/WideStudents';
import {
  DeleteManyPopup,
  DeleteStudentPopup,
  GiveTcPopup,
  PasswordPopup,
  PasswordsManyPopup,
  type PasswordResult,
} from './popups/ConfirmPopups';
import { FourthSubjectDialog } from './popups/FourthSubjectDialog';
import { passwordFromSheet, passwordsFileName } from './popups/model';
import type { NameLine } from './popups/parts';
import { StudentFormDialog } from './popups/StudentFormDialog';
import { StudentImportDialog } from './popups/StudentImportDialog';

const THIS_YEAR = new Date().getFullYear();
const YEARS = sessionYears(THIS_YEAR);
const TEMPLATE = {
  fileName: 'student_upload_demo.xlsx',
  sheet: 'Students',
  rows: [[...STUDENT_TEMPLATE_COLUMNS], ...STUDENT_TEMPLATE_ROWS],
};

/** "Classes Nine and Ten" / "Classes Nine, Ten and Eleven". */
const seniorHint = (classes: readonly number[]) => {
  const names = classes.map(shortClass);
  if (!names.length) return '';
  if (names.length === 1) return `Class ${names[0]}`;
  return `Classes ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

type OwnClass = Pick<TeacherLevel, 'cls' | 'section'>;
const NO_CLASSES: readonly OwnClass[] = [];

export function StudentsScreen({
  readOnly = false,
  mine = NO_CLASSES,
  openOn,
}: {
  readOnly?: boolean;
  /** The teacher's own classes this year, offered before the others. */
  mine?: readonly OwnClass[];
  /** The class and section to open on; default all classes. */
  openOn?: OwnClass;
}) {
  const { students, subjects } = useApi();
  const { classes: schoolClasses, realSections } = useSchoolClasses();
  const { resolution } = useTenant();
  const toast = useToast();
  const mobile = useBreakpoint() === 'mobile';
  const wideTable = useMinWidth('lg');
  const paged = !mobile && wideTable;

  const [year, setYearState] = usePageState('year', THIS_YEAR);
  const [cls, setCls] = usePageState<number | null>('cls', openOn?.cls ?? null);
  const [section, setSection] = usePageState<string | null>('section', openOn?.section || null);
  // The own classes can arrive after the first render (session still loading), and a link can
  // ask for another class while the page is open.
  const openKey = openOn ? `${openOn.cls}|${openOn.section}` : null;
  const openedKey = useRef(openKey);
  useEffect(() => {
    if (!openOn || openedKey.current === openKey) return;
    openedKey.current = openKey;
    setCls(openOn.cls);
    setSection(openOn.section || null);
  }, [openOn, openKey, setCls, setSection]);
  const [filters, setFilters] = usePageState<ListFilters>('filters', NO_FILTERS);
  const [query, setQuery] = usePageState('query', '');
  const search = useDebounced(query.trim(), 300);
  const [limit, setLimit] = usePageState('limit', 50);
  const [page, setPage] = usePageState('page', 1);
  const [newPhoto, setNewPhoto] = useState<PickedFile | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StudentRow | null>(null);
  const [viewing, setViewing] = useState<StudentRow | null>(null);
  const [tab, setTab] = useState<DetailTab>('profile');
  const [deleteTarget, setDeleteTarget] = useState<StudentRow | null>(null);
  const [pwTarget, setPwTarget] = useState<StudentRow | null>(null);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [bulk, setBulk] = useState<'delete' | 'rotate' | null>(null);
  const [tcTarget, setTcTarget] = useState<StudentRow | null>(null);
  const [bulkFourth, setBulkFourth] = useState<{ cls: number | null; group: string | null } | null>(
    null,
  );
  const [pwDone, setPwDone] = useState<PasswordResult | null>(null);
  const [bulkDone, setBulkDone] = useState<{ count: number; saved: string | null } | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const base: StudentListParams = useMemo(
    () => listParams({ year, search, cls, section, filters }),
    [year, search, cls, section, filters],
  );
  const baseKey = JSON.stringify(base);
  const clearSelection = useCallback(() => {
    setSelected(new Set());
    setAllMatching(false);
  }, []);
  // A new view starts on page 1 with nothing selected. Not on opening: going back to the list
  // keeps the page number.
  const viewKey = `${baseKey}|${limit}`;
  const seenView = useRef(viewKey);
  useEffect(() => {
    if (seenView.current === viewKey) return;
    seenView.current = viewKey;
    setPage(1);
    clearSelection();
  }, [viewKey, clearSelection, setPage]);

  const pagedParams = { ...base, page, limit };
  const pagedQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'students', pagedParams),
    queryFn: ({ signal }) => students.list(pagedParams, signal),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    enabled: paged,
  });
  const infQ = useInfiniteQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'students', 'scroll', base),
    queryFn: ({ pageParam, signal }) =>
      students.list({ ...base, page: pageParam, limit: 50 }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    enabled: !paged,
  });

  const rows = useMemo(
    () => (paged ? (pagedQ.data?.rows ?? []) : (infQ.data?.pages.flatMap((p) => p.rows) ?? [])),
    [paged, pagedQ.data, infQ.data],
  );
  const meta = paged ? pagedQ.data?.meta : infQ.data?.pages[infQ.data.pages.length - 1]?.meta;
  const active = paged ? pagedQ : infQ;
  const refetch = useCallback(() => void active.refetch(), [active]);

  // Keep the open student in step with the list (after an edit, TC or new photo).
  useEffect(() => {
    setViewing((cur) => {
      if (!cur) return cur;
      const fresh = rows.find((r) => r.id === cur.id);
      return fresh && fresh !== cur ? fresh : cur;
    });
  }, [rows]);

  const close = () => {
    setFormOpen(false);
    setEditing(null);
    setNewPhoto(null);
  };
  const save = useAdminMutation({
    mutationFn: async (values: StudentFormValues) => {
      const { personal, academic } = toStudentPayload(values);
      if (editing) {
        await students.update(editing, personal, academic);
        return null;
      }
      const created = await students.create({ ...personal, ...academic, year });
      if (newPhoto && created.created > 0) {
        // The create call returns no id: find the new student by class, section and roll.
        try {
          const found = await students.list({
            year,
            levels: [Number(academic.class)],
            sections: [academic.section],
            roll: Number(academic.roll),
            search: personal.name,
            limit: 5,
          });
          const row = found.rows.find((r) => r.name === personal.name) ?? found.rows[0];
          if (!row) throw new Error('not found');
          await students.uploadImage(row.id, newPhoto);
        } catch {
          toast.error(
            'Student added, but the photo was not saved. Add it from the student details.',
          );
        }
      }
      if (created.created > 0) {
        await saveFile(created.credentials, credentialsFileName(), XLSX_MIME).catch(() =>
          toast.error(
            "Couldn't save the login sheet. Make a new password from the student's details.",
          ),
        );
      }
      return created;
    },
    invalidate: [['students'], ['dashboard']],
    success: (r) => (r ? addedMessage(r.created, r.requested) : 'Student updated successfully.'),
    failure: 'An error occurred',
    onSuccess: close,
  });
  const importRows = useAdminMutation({
    mutationFn: async (rows: StudentImportRow[]) => {
      const created = await students.createMany(rows.map((r) => ({ ...r, year })));
      if (created.created > 0) {
        await saveFile(created.credentials, credentialsFileName(), XLSX_MIME).catch(() =>
          toast.error("Couldn't save the login sheet. Make new passwords to get new ones."),
        );
      }
      return created;
    },
    invalidate: [['students'], ['dashboard']],
    success: (r) => importedMessage(r.created, r.requested),
    failure: 'Failed to upload students.',
    onSuccess: () => setImportOpen(false),
  });
  const photo = useAdminMutation({
    mutationFn: async (v: { id: number; file: PickedFile | null }) => {
      if (v.file) return { id: v.id, image: await students.uploadImage(v.id, v.file) };
      await students.removeImage(v.id);
      return { id: v.id, image: null };
    },
    invalidate: [['students']],
    success: (r) => (r.image ? 'Photo uploaded.' : 'Photo removed.'),
    failure: 'Failed to update the photo.',
    onSuccess: (r) => {
      setViewing((s) => (s && s.id === r.id ? { ...s, image: r.image } : s));
      setEditing((s) => (s && s.id === r.id ? { ...s, image: r.image } : s));
    },
  });
  const subjectsQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'subjects'),
    queryFn: ({ signal }) => subjects.list(signal),
    staleTime: 5 * 60_000,
  });
  const allSubjects: Subject[] = useMemo(() => subjectsQ.data ?? [], [subjectsQ.data]);
  const subjectName = useCallback(
    (id: number) => allSubjects.find((x) => x.id === id)?.name ?? null,
    [allSubjects],
  );
  const setFourthSubject = useAdminMutation({
    mutationFn: async (v: { id: number; subjectId: number | null }) => {
      await students.setFourthSubject(v.id, year, v.subjectId);
      return v;
    },
    invalidate: [['students'], ['marks'], ['results']],
    success: '4th subject updated successfully',
    failure: 'Failed to update 4th subject',
    onSuccess: (v) =>
      setViewing((s) => (s && s.id === v.id ? { ...s, fourth_subject_id: v.subjectId } : s)),
  });
  const applyBulkFourth = useAdminMutation({
    mutationFn: (v: { cls: number; group: string; subjectId: number | null }) =>
      students.setFourthSubjectForGroup({
        class: v.cls,
        year,
        group: v.group,
        subjectId: v.subjectId,
      }),
    invalidate: [['students'], ['marks'], ['results']],
    success: (n) => bulkFourthDone(n),
    failure: 'Couldn’t set the 4th subject. Please try again.',
    onSuccess: () => setBulkFourth(null),
  });
  const remove = useAdminMutation({
    mutationFn: (id: number) => students.remove(id),
    invalidate: [['students'], ['dashboard']],
    success: 'Student deleted successfully.',
    failure: 'Failed to delete student.',
    onSuccess: () => setDeleteTarget(null),
  });

  const selectedCount = allMatching ? (meta?.filtered ?? 0) : selected.size;
  const bulkNames: NameLine[] = (allMatching ? rows : rows.filter((r) => selected.has(r.id)))
    .slice(0, 5)
    .map((r) => ({
      id: r.id,
      name: r.name,
      place: `${shortPlace(r.class, r.section)} · Roll ${r.roll}`,
    }));
  /** Every id matching the current view (pages of 200), or the ticked ones. */
  const bulkIds = async (): Promise<number[]> => {
    if (!allMatching) return [...selected];
    const ids: number[] = [];
    for (let p = 1; ; p++) {
      const r = await students.list({ ...base, page: p, limit: 200 });
      ids.push(...r.rows.map((x) => x.id));
      if (p >= r.meta.totalPages) return ids;
    }
  };
  const bulkDelete = useAdminMutation({
    mutationFn: async () => students.removeMany(await bulkIds()),
    invalidate: [['students'], ['dashboard']],
    success: (n) => `Deleted ${plural(n, 'student')} successfully`,
    failure: 'Failed to delete selected students. Please try again.',
    onSuccess: () => {
      setBulk(null);
      clearSelection();
    },
  });
  const sheetName = passwordsFileName(cls !== null ? shortPlace(cls, section) : null);
  const bulkRotate = useAdminMutation({
    mutationFn: async () => {
      const ids = await bulkIds();
      const sheet = await students.rotatePasswords(ids);
      const r = await saveFile(sheet, sheetName, XLSX_MIME).catch(() => 'unavailable' as const);
      return { count: ids.length, saved: r === 'saved' ? sheetName : null };
    },
    invalidate: [['students']],
    success: () => null,
    failure: 'Couldn’t make new passwords. Please try again.',
    onSuccess: (r) => setBulkDone(r),
  });
  const oneRotate = useAdminMutation({
    mutationFn: async (s: StudentRow): Promise<PasswordResult> => {
      const sheet = await students.rotatePasswords([s.id]);
      let found: ReturnType<typeof passwordFromSheet> = null;
      try {
        found = passwordFromSheet(readXlsxRows(sheet.slice(0)));
      } catch {
        found = null;
      }
      const name = `new_password_${s.login_id || s.id}.xlsx`;
      const r = await saveFile(sheet, name, XLSX_MIME).catch(() => 'unavailable' as const);
      return {
        loginId: found?.loginId ?? String(s.login_id ?? ''),
        password: found?.password ?? null,
        saved: r === 'saved' ? name : null,
      };
    },
    invalidate: [['students']],
    success: () => null,
    failure: 'Couldn’t make a new password. Please try again.',
    onSuccess: (r) => setPwDone(r),
  });
  const tc = useAdminMutation({
    mutationFn: (id: number) => students.issueTc(id),
    invalidate: [['students'], ['alumni'], ['dashboard']],
    success: 'Transfer Certificate issued successfully.',
    failure: 'Failed to issue Transfer Certificate',
    onSuccess: () => setTcTarget(null),
  });
  const reactivate = useAdminMutation({
    mutationFn: (id: number) => students.reactivate(id),
    invalidate: [['students'], ['alumni'], ['dashboard']],
    success: 'Student is back in the class.',
    failure: 'Failed to bring the student back',
  });
  const [certBusy, setCertBusy] = useState(false);
  const certificate = async (s: StudentRow) => {
    setCertBusy(true);
    try {
      const r = await openPdf(
        () => students.testimonial(s.id),
        pdfFileName(['certificate', s.name]),
      );
      if (r === 'opened') toast.success('Certificate opened.');
      else toast.error('This device cannot open the certificate.');
    } catch (e) {
      toast.error(mutationErrorMessage(e, 'Failed to generate Certificate'));
    } finally {
      setCertBusy(false);
    }
  };
  const getTemplate = async () => {
    const bytes = buildXlsx(TEMPLATE.sheet, TEMPLATE.rows);
    const r = await saveFile(bytes.slice().buffer, TEMPLATE.fileName, XLSX_MIME).catch(() => null);
    if (r === 'saved') toast.success('Excel template saved.');
    else toast.error('This device could not save the template.');
  };

  const fourthEditor = (s: StudentRow) =>
    hasGroups(s.class) ? (
      <Select
        label={`4th subject for ${s.name}`}
        size="sm"
        value={s.fourth_subject_id ?? 0}
        disabled={setFourthSubject.isPending && setFourthSubject.variables?.id === s.id}
        onChange={(v) => setFourthSubject.mutate({ id: s.id, subjectId: v || null })}
        options={[
          { value: 0, label: 'Not set' },
          ...fourthSubjectChoices(allSubjects, s.class, s.group, year).map((x) => ({
            value: x.id,
            label: x.name,
          })),
        ]}
        testID={`fourth-${s.id}`}
      />
    ) : null;

  const openEdit = (s: StudentRow) => {
    setViewing(null);
    setEditing(s);
    setFormOpen(true);
  };
  const onAction = (id: StudentAction['id'], s: StudentRow) => {
    if (id === 'certificate') void certificate(s);
    else if (id === 'password') setPwTarget(s);
    else if (id === 'tc') setTcTarget(s);
    else if (id === 'back') reactivate.mutate(s.id);
    else {
      setViewing(null);
      setDeleteTarget(s);
    }
  };

  // Chips, counts and text.
  const totals = classTotals(meta?.classCounts ?? []);
  const where = cls !== null ? classSectionLabel(cls, section) : null;
  const narrowed = cls !== null || !!search || narrowsList(filters);
  const line = countLine({ meta, narrowed, where: search ? null : where });
  const seniors = schoolClasses.filter(hasGroups);
  const state: ListState =
    active.isError && !active.data
      ? 'error'
      : active.isPending
        ? 'loading'
        : meta && meta.total === 0
          ? 'empty'
          : rows.length === 0
            ? 'nomatch'
            : 'list';
  const noMatch = search
    ? {
        title: `No students match “${search}”`,
        text:
          cls !== null
            ? `You’re searching ${where} only. Try all classes, or check the spelling.`
            : 'Try part of the name, the roll number or a guardian’s phone number.',
        hasQuery: true,
        canWiden: cls !== null,
      }
    : narrowsList(filters)
      ? {
          title: 'No students match these filters',
          text: 'Clear a filter to see more students.',
          hasQuery: false,
          canWiden: false,
        }
      : {
          title: `No students in ${where ?? 'this list'} yet`,
          text: 'Pick another class, or add students to this one.',
          hasQuery: false,
          canWiden: false,
        };

  const lastPage = paged ? (meta?.page ?? 1) : 1;
  const v: StudentsView = {
    readOnly,
    year,
    setYear: (y) => {
      setYearState(y);
      setViewing(null);
    },
    years: YEARS,
    query,
    setQuery,
    cls,
    section,
    pickClass: (c) => {
      setCls(c);
      setSection(null);
      // Group and 4th subject only mean something for Nine to Twelve.
      if (c !== null && !hasGroups(c)) setFilters((f) => ({ ...f, group: null, fourth: null }));
    },
    pickSection: setSection,
    mine:
      year === THIS_YEAR
        ? mine.map((c) => ({
            key: `${c.cls}|${c.section}`,
            label: `${shortClassLabel(c.cls, c.section)} · mine`,
            count: c.section ? totals.ofSection(c.cls, c.section) : totals.ofClass(c.cls),
            on: cls === c.cls && section === (c.section || null),
            pick: () => {
              setCls(c.cls);
              setSection(c.section || null);
              if (!hasGroups(c.cls)) setFilters((f) => ({ ...f, group: null, fourth: null }));
            },
          }))
        : [],
    classes: schoolClasses.map((c) => ({
      value: c,
      label: shortClass(c),
      count: totals.ofClass(c),
    })),
    sections:
      cls === null
        ? []
        : realSections(cls).map((x) => ({ value: x, count: totals.ofSection(cls, x) })),
    allCount: totals.all,
    where,
    fourthTool: !readOnly && cls !== null && hasGroups(cls) ? classLabel(cls) : null,
    onFourthTool: () => setBulkFourth({ cls, group: filters.group ?? null }),
    filters,
    setFilters,
    clearFilters: () => setFilters(NO_FILTERS),
    nFilters: filterCount(filters),
    choices: {
      seniors: cls === null ? seniors.length > 0 : hasGroups(cls),
      seniorHint: seniorHint(cls !== null && hasGroups(cls) ? [cls] : seniors),
      groups: VALID_GROUPS,
      fourth: fourthFilterOptions(meta?.availableFourthSubjects ?? []),
      stipendCount: meta?.stipendCount ?? null,
    },
    matching: meta?.filtered ?? null,
    line,
    subtitle:
      state === 'loading'
        ? `Session ${year} · Loading students`
        : state === 'empty'
          ? `Session ${year} · No students yet`
          : subtitle(year, line),
    state,
    retry: refetch,
    refreshing: active.isRefetching && !infQ.isFetchingNextPage,
    refresh: refetch,
    noMatch,
    clearSearch: () => setQuery(''),
    searchAllClasses: () => {
      setCls(null);
      setSection(null);
    },
    rows,
    grouped: filters.sort === 'class' && !search,
    groupCounts: meta?.groupCounts ?? [],
    paging: paged
      ? {
          kind: 'paged',
          page: lastPage,
          totalPages: meta?.totalPages ?? 1,
          limit,
          setLimit,
          setPage,
          pageText: pageText(lastPage, limit, meta?.filtered ?? 0),
          busy: pagedQ.isFetching,
        }
      : {
          kind: 'infinite',
          loadMore: () => void infQ.fetchNextPage(),
          hasMore: !!infQ.hasNextPage,
          loadingMore: infQ.isFetchingNextPage,
          foot: listFoot(rows.length, meta?.filtered ?? 0),
          pageText: `Showing ${rows.length.toLocaleString('en-US')} of ${plural(meta?.filtered ?? 0, 'student')}`,
        },
    subjectName,
    selection: {
      ids: selected,
      all: allMatching,
      count: selectedCount,
      total: meta?.filtered ?? 0,
      toggle: (id) => {
        if (allMatching) {
          // Untick one out of "all": fall back to the loaded rows minus that one.
          setAllMatching(false);
          setSelected(new Set(rows.map((r) => r.id).filter((x) => x !== id)));
        } else setSelected((prev) => toggleId(prev, id));
      },
      selectAll: () => setAllMatching(true),
      clear: clearSelection,
      busy: bulkDelete.isPending || bulkRotate.isPending,
      onPasswords: () => setBulk('rotate'),
      onDelete: () => setBulk('delete'),
    },
    viewing,
    openStudent: (s) => {
      setTab('profile');
      setViewing(s);
    },
    closeStudent: () => setViewing(null),
    tab,
    setTab,
    fourthEditor,
    onEdit: openEdit,
    onAction,
    actionBusy: certBusy || reactivate.isPending,
    onAdd: () => {
      setEditing(null);
      setFormOpen(true);
    },
    onImport: () => setImportOpen(true),
    onTemplate: () => void getTemplate(),
    onBulkFourth: () => setBulkFourth({ cls, group: filters.group ?? null }),
  };

  return (
    <View className="flex-1">
      {mobile ? <PhoneStudents v={v} /> : <WideStudents v={v} />}

      <StudentFormDialog
        open={formOpen && !readOnly}
        editing={editing}
        defaultClass={cls}
        defaultSection={section}
        year={year}
        busy={save.isPending}
        onClose={close}
        onSubmit={(values) => save.mutate(values)}
        onPhoto={(file) => editing && photo.mutate({ id: editing.id, file })}
        photoBusy={photo.isPending}
        newPhoto={newPhoto}
        onNewPhoto={setNewPhoto}
      />

      <DeleteStudentPopup
        open={deleteTarget !== null && !readOnly}
        name={deleteTarget?.name ?? 'this student'}
        busy={remove.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
        onTc={
          deleteTarget?.available
            ? () => {
                setTcTarget(deleteTarget);
                setDeleteTarget(null);
              }
            : undefined
        }
      />
      <PasswordPopup
        open={pwTarget !== null && !readOnly}
        name={pwTarget?.name ?? 'this student'}
        busy={oneRotate.isPending}
        done={pwDone}
        onClose={() => {
          setPwTarget(null);
          setPwDone(null);
        }}
        onConfirm={() => pwTarget && oneRotate.mutate(pwTarget)}
      />
      <DeleteManyPopup
        open={bulk === 'delete' && !readOnly}
        busy={bulkDelete.isPending}
        count={selectedCount}
        names={bulkNames}
        onClose={() => setBulk(null)}
        onConfirm={() => bulkDelete.mutate(undefined)}
      />
      <PasswordsManyPopup
        open={bulk === 'rotate' && !readOnly}
        busy={bulkRotate.isPending}
        count={selectedCount}
        names={bulkNames}
        done={bulkDone}
        onClose={() => {
          setBulk(null);
          if (bulkDone) clearSelection();
          setBulkDone(null);
        }}
        onConfirm={() => bulkRotate.mutate(undefined)}
      />
      <GiveTcPopup
        open={tcTarget !== null && !readOnly}
        name={tcTarget?.name ?? 'this student'}
        busy={tc.isPending}
        onClose={() => setTcTarget(null)}
        onConfirm={() => tcTarget && tc.mutate(tcTarget.id)}
      />
      <FourthSubjectDialog
        open={bulkFourth !== null && !readOnly}
        onClose={() => setBulkFourth(null)}
        year={year}
        classes={seniors}
        initialClass={bulkFourth?.cls ?? null}
        initialGroup={bulkFourth?.group ?? null}
        subjects={allSubjects}
        busy={applyBulkFourth.isPending}
        onApply={(v) => applyBulkFourth.mutate(v)}
      />
      <StudentImportDialog
        open={importOpen && !readOnly}
        onClose={() => setImportOpen(false)}
        onTemplate={() => void getTemplate()}
        onUpload={(r) => importRows.mutate(r)}
        busy={importRows.isPending}
        year={year}
      />
    </View>
  );
}
