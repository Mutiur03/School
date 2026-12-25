/**
 * Teachers (mockup "Teachers" and "Teacher form and pop-ups"). Phones (`PhoneTeachers`): search,
 * Show chips, sticky designation headings, the teacher in a sheet, select mode for new passwords
 * and an Add teacher button. Tablets (`WideTeachers`, 768–1023px): cards and a dialog. Laptops
 * (1024px and up): a table, filters inline from 1280px and the teacher in a side panel.
 * Live data: GET /api/teachers (every available teacher) and GET /api/levels (who teaches which
 * class this year). Add = POST /api/teachers (the first password comes back once), edit = PATCH,
 * remove = DELETE (also clears them as class teacher from this year on). New passwords come back
 * as data plus one Excel sheet. "Make class teacher" sets the class's teacher in /api/levels.
 */
import { useQuery } from '@tanstack/react-query';
import { usePageState } from '@/navigation/page-memory';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useToast } from '@/components/ui/Toast';
import { toggleId } from '@/features/admin/selection';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { isApiError, type TeacherCredential, type TeacherRow } from '@/lib/api';
import { saveFile, XLSX_MIME } from '@/lib/files/save-file';
import { buildXlsx } from '@/lib/files/xlsx';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { toTeacherInput } from './form';
import {
  TEACHER_TEMPLATE_COLUMNS,
  TEACHER_TEMPLATE_FILE,
  TEACHER_TEMPLATE_ROWS,
  type ImportRow,
} from './import';
import type { TeacherActionId } from './list/TeacherDetails';
import { PhoneTeachers } from './list/PhoneTeachers';
import type { TeachersView } from './list/view';
import { WideTeachers } from './list/WideTeachers';
import {
  NO_TEACHER_FILTERS,
  classChoices,
  countLine,
  designationCounts,
  designationLabel,
  listFoot,
  noMatchText,
  showCounts,
  teacherFilterCount,
  teacherItems,
  visibleTeachers,
  wideSubtitle,
  type ClassChoice,
  type TeacherFilters,
  type TeacherItem,
  type TeacherShow,
} from './model';
import { ClassPickDialog } from './popups/ClassPickDialog';
import { TeacherFormDialog, type TeacherFormResult } from './popups/TeacherFormDialog';
import { TeacherImportDialog } from './popups/TeacherImportDialog';
import {
  AddedPopup,
  DiscardPopup,
  ImportedPopup,
  PasswordOnePopup,
  PasswordsManyPopup,
  RemovePopup,
} from './popups/TeacherPopups';
import { EMAIL_IN_USE } from './popups/text';

const PASSWORDS_FILE = 'teacher-passwords.xlsx';
const YEAR = new Date().getFullYear();

/** One sheet with each teacher's name, email and password; null when the device can't save. */
async function savePasswords(
  credentials: readonly TeacherCredential[],
  sheet: ArrayBuffer | null,
): Promise<string | null> {
  const bytes =
    sheet ??
    buildXlsx('Teachers', [
      ['Name', 'Email', 'Password'],
      ...credentials.map((c) => [c.name, c.email, c.password]),
    ]).slice().buffer;
  const r = await saveFile(bytes, PASSWORDS_FILE, XLSX_MIME).catch(() => null);
  return r === 'saved' ? PASSWORDS_FILE : null;
}

export function TeachersScreen() {
  const { teachers, teacherSelf, levels } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const router = useRouter();
  const mobile = useBreakpoint() === 'mobile';
  const { classes, sectionsOf } = useSchoolClasses();

  const listQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'teachers', 'all'),
    queryFn: ({ signal }) => teachers.listAll(signal),
    staleTime: 30_000,
  });
  const levelsQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'levels'),
    queryFn: ({ signal }) => levels.list(signal),
    staleTime: 60_000,
  });
  const rows = useMemo(() => listQ.data ?? [], [listQ.data]);
  const levelList = useMemo(() => levelsQ.data ?? [], [levelsQ.data]);
  const items = useMemo(() => teacherItems(rows, levelList, YEAR), [rows, levelList]);

  const [query, setQuery] = usePageState('query', '');
  const [show, setShow] = usePageState<TeacherShow>('show', 'all');
  const [filters, setFilters] = usePageState<TeacherFilters>('filters', NO_TEACHER_FILTERS);
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set());

  // Pop-ups.
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherRow | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [added, setAdded] = useState<TeacherCredential | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TeacherItem | null>(null);
  const [pwTarget, setPwTarget] = useState<TeacherItem | null>(null);
  const [pwDone, setPwDone] = useState<TeacherCredential | null>(null);
  const [manyOpen, setManyOpen] = useState(false);
  const [manyDone, setManyDone] = useState<{ count: number; saved: string | null } | null>(null);
  const [classTarget, setClassTarget] = useState<TeacherItem | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [imported, setImported] = useState<{ count: number; saved: string | null } | null>(null);

  const counts = useMemo(() => showCounts(items), [items]);
  const designations = useMemo(() => designationCounts(items), [items]);
  const list = useMemo(
    () => visibleTeachers(items, { show, filters, query }),
    [items, show, filters, query],
  );
  const narrowed = show !== 'all' || !!filters.des;
  const grouped = filters.sort === 'des';
  const viewing = items.find((i) => i.t.id === viewingId) ?? null;
  const names = useMemo(() => new Map(rows.map((t) => [t.id, t.name])), [rows]);

  const loading = listQ.isPending || levelsQ.isPending;
  const failed = listQ.isError || levelsQ.isError;
  const state: TeachersView['state'] = loading
    ? 'loading'
    : failed && !items.length
      ? 'error'
      : !items.length
        ? 'empty'
        : !list.length
          ? 'nomatch'
          : 'list';

  const refetch = useCallback(() => {
    void listQ.refetch();
    void levelsQ.refetch();
  }, [listQ, levelsQ]);

  // ---- add / edit -----------------------------------------------------------------------------

  const closeForm = () => {
    setFormOpen(false);
    setDiscardOpen(false);
    setEmailError(null);
    setEditing(null);
  };
  const save = useAdminMutation({
    mutationFn: async (r: TeacherFormResult & { id: number | null }) => {
      const input = toTeacherInput(r.values);
      let id = r.id;
      let credential: TeacherCredential | null = null;
      if (id) await teachers.update(id, input);
      else {
        const made = await teachers.createMany([input]);
        id = made.rows[0]?.id ?? made.credentials[0]?.id ?? null;
        credential = made.credentials[0] ?? null;
      }
      // Files go after the row exists (they need its id); a failed upload keeps the teacher.
      const missed: string[] = [];
      const file = async (kind: 'image' | 'signature', change: TeacherFormResult['photo']) => {
        if (!id || change === 'keep') return;
        try {
          if (change) await teacherSelf.uploadFile(kind, id, change);
          else if (r.id)
            await (kind === 'image'
              ? teacherSelf.removeImage(id)
              : teacherSelf.removeSignature(id));
        } catch {
          missed.push(kind === 'image' ? 'photo' : 'signature');
        }
      };
      await file('image', r.photo);
      await file('signature', r.signature);
      if (missed.length)
        toast.error(`Saved, but the ${missed.join(' and ')} didn’t save. Try again.`);
      return credential;
    },
    invalidate: [['teachers'], ['levels'], ['dashboard']],
    success: (c) => (c ? null : 'Changes saved.'),
    failure: 'The teacher couldn’t be saved. Try again.',
    onSuccess: (c) => {
      closeForm();
      if (c) setAdded(c);
    },
    onError: (e) => {
      if (isApiError(e) && e.status === 409) setEmailError(EMAIL_IN_USE);
    },
  });
  const openAdd = () => {
    setEditing(null);
    setEmailError(null);
    setFormOpen(true);
  };
  const openEdit = (i: TeacherItem) => {
    setEditing(i.t);
    setEmailError(null);
    setFormOpen(true);
  };

  // ---- remove, passwords, class teacher -------------------------------------------------------

  const remove = useAdminMutation({
    mutationFn: (i: TeacherItem) => teachers.remove(i.t.id),
    invalidate: [['teachers'], ['levels'], ['dashboard']],
    success: () => null,
    failure: 'The teacher couldn’t be removed. Try again.',
    onSuccess: (_, i) => {
      toast.success(
        i.place
          ? `${i.t.name} removed. ${i.place} has no class teacher now.`
          : `${i.t.name} removed.`,
      );
      setRemoveTarget(null);
      if (viewingId === i.t.id) setViewingId(null);
      setSelected((s) => {
        if (!s.has(i.t.id)) return s;
        const next = new Set(s);
        next.delete(i.t.id);
        return next;
      });
    },
  });
  const onePassword = useAdminMutation({
    mutationFn: async (i: TeacherItem) =>
      (await teachers.rotatePasswordsJson([i.t.id])).credentials,
    invalidate: [],
    success: () => null,
    failure: 'A new password couldn’t be made. Try again.',
    onSuccess: (c, i) =>
      setPwDone(
        c[0] ?? { id: i.t.id, name: i.t.name, email: i.t.email, designation: null, password: '' },
      ),
  });
  const manyPasswords = useAdminMutation({
    mutationFn: async (ids: number[]) => {
      const r = await teachers.rotatePasswordsJson(ids);
      return {
        count: r.credentials.length || ids.length,
        saved: await savePasswords(r.credentials, r.sheet),
      };
    },
    invalidate: [],
    success: () => null,
    failure: 'New passwords couldn’t be made. Try again.',
    onSuccess: (r) => {
      setManyDone(r);
      setSelected(new Set());
    },
  });
  const makeClass = useAdminMutation({
    mutationFn: async (v: { choice: ClassChoice; teacher: TeacherItem }) => {
      const input = {
        class_name: v.choice.cls,
        section: v.choice.section,
        year: YEAR,
        teacher_id: v.teacher.t.id,
      };
      if (v.choice.levelId) await levels.update(v.choice.levelId, input);
      else await levels.create(input);
    },
    invalidate: [['levels'], ['teachers'], ['dashboard']],
    success: () => null,
    failure: 'The class teacher couldn’t be changed. Try again.',
    onSuccess: (_, v) => {
      toast.success(`${v.teacher.t.name} is now class teacher of ${v.choice.label}.`);
      setClassTarget(null);
    },
  });

  // ---- Excel ----------------------------------------------------------------------------------

  const getTemplate = async () => {
    const bytes = buildXlsx('Teachers', [TEACHER_TEMPLATE_COLUMNS, ...TEACHER_TEMPLATE_ROWS]);
    const r = await saveFile(bytes.slice().buffer, TEACHER_TEMPLATE_FILE, XLSX_MIME).catch(
      () => null,
    );
    if (r === 'saved') toast.success('Excel template saved.');
    else toast.error('This device couldn’t save the template.');
  };
  const importMany = useAdminMutation({
    mutationFn: async (rowsIn: ImportRow[]) => {
      const r = await teachers.createMany(rowsIn.map((x) => x.input));
      return {
        count: r.credentials.length || r.rows.length || rowsIn.length,
        saved: await savePasswords(r.credentials, null),
      };
    },
    invalidate: [['teachers'], ['dashboard']],
    success: () => null,
    failure: 'The teachers couldn’t be added. Nothing was saved.',
    onSuccess: (r) => {
      setImportOpen(false);
      setImported(r);
    },
  });

  const onAction = (id: TeacherActionId, i: TeacherItem) => {
    if (id === 'password') {
      setPwDone(null);
      setPwTarget(i);
    } else if (id === 'classteacher') router.push('/assigned-teachers');
    else if (id === 'makeclass') setClassTarget(i);
    else setRemoveTarget(i);
  };

  const selectedIds = [...selected];
  const v: TeachersView = {
    year: YEAR,
    query,
    setQuery,
    clearSearch: () => setQuery(''),
    show,
    setShow,
    counts,
    filters,
    setFilters,
    clearFilters: () => setFilters(NO_TEACHER_FILTERS),
    nFilters: teacherFilterCount(filters),
    designations,
    list,
    grouped,
    line: countLine({
      shown: list.length,
      query,
      narrowed,
      classTeachers: counts.class,
      year: YEAR,
    }),
    subtitle:
      state === 'loading' || state === 'error'
        ? 'Teachers'
        : state === 'empty'
          ? 'No teachers yet'
          : wideSubtitle(counts.all, counts.class, YEAR),
    foot: listFoot(list.length, mobile ? narrowed || !!query.trim() : true),
    attention: {
      count: counts.classNoSig,
      visible: show === 'all' && !query.trim() && !filters.des && counts.classNoSig > 0,
    },
    state,
    retry: refetch,
    refresh: refetch,
    refreshing: (listQ.isRefetching || levelsQ.isRefetching) && !loading,
    noMatch: noMatchText({ query, show, des: filters.des }),
    showAll: () => {
      setShow('all');
      setFilters((f) => ({ ...f, des: null }));
    },
    viewing,
    openTeacher: (i) => setViewingId(i.t.id),
    closeTeacher: () => setViewingId(null),
    onEdit: openEdit,
    onAction,
    onAdd: openAdd,
    onImport: () => setImportOpen(true),
    onTemplate: () => void getTemplate(),
    onClassTeachers: () => router.push('/assigned-teachers'),
    selection: {
      ids: selected,
      count: selected.size,
      total: list.length,
      allOn: list.length > 0 && list.every((i) => selected.has(i.t.id)),
      toggle: (id) => setSelected((s) => toggleId(s, id)),
      selectAll: () => setSelected(new Set(list.map((i) => i.t.id))),
      clear: () => setSelected(new Set()),
      busy: manyPasswords.isPending,
      onPasswords: () => {
        if (!selected.size) return;
        setManyDone(null);
        setManyOpen(true);
      },
    },
  };

  const manyNames = selectedIds.slice(0, 5).flatMap((id) => {
    const i = items.find((x) => x.t.id === id);
    return i ? [{ id, name: i.t.name, place: i.place ?? designationLabel(i.t.designation) }] : [];
  });
  const groups = useMemo(
    () => (classTarget ? classChoices(classes, sectionsOf, levelList, YEAR, names) : []),
    [classTarget, classes, sectionsOf, levelList, names],
  );

  return (
    <View className="flex-1">
      {mobile ? <PhoneTeachers v={v} /> : <WideTeachers v={v} />}

      <TeacherFormDialog
        open={formOpen && !discardOpen}
        editing={editing}
        place={editing ? (items.find((i) => i.t.id === editing.id)?.place ?? null) : null}
        busy={save.isPending}
        onClose={closeForm}
        onDirtyClose={() => setDiscardOpen(true)}
        onSubmit={(r) => {
          setEmailError(null);
          save.mutate({ ...r, id: editing?.id ?? null });
        }}
        emailError={emailError}
      />
      <DiscardPopup
        open={discardOpen}
        name={editing?.name ?? null}
        onKeep={() => setDiscardOpen(false)}
        onLeave={closeForm}
      />
      <AddedPopup
        done={added}
        wide={!mobile}
        onClose={() => setAdded(null)}
        onAnother={() => {
          setAdded(null);
          openAdd();
        }}
      />
      <RemovePopup
        open={removeTarget !== null}
        name={removeTarget?.t.name ?? ''}
        place={removeTarget?.place ?? null}
        year={YEAR}
        busy={remove.isPending}
        onClose={() => setRemoveTarget(null)}
        onConfirm={() => removeTarget && remove.mutate(removeTarget)}
        onChangeFirst={() => {
          setRemoveTarget(null);
          router.push('/assigned-teachers');
        }}
      />
      <PasswordOnePopup
        open={pwTarget !== null}
        name={pwTarget?.t.name ?? ''}
        busy={onePassword.isPending}
        done={pwDone}
        onClose={() => {
          setPwTarget(null);
          setPwDone(null);
        }}
        onConfirm={() => pwTarget && onePassword.mutate(pwTarget)}
      />
      <PasswordsManyPopup
        open={manyOpen}
        busy={manyPasswords.isPending}
        count={manyDone?.count ?? selected.size}
        names={manyNames}
        done={manyDone}
        onClose={() => {
          setManyOpen(false);
          setManyDone(null);
        }}
        onConfirm={() => manyPasswords.mutate(selectedIds)}
      />
      {classTarget ? (
        <ClassPickDialog
          open
          teacherId={classTarget.t.id}
          name={classTarget.t.name}
          year={YEAR}
          groups={groups}
          busy={makeClass.isPending}
          onClose={() => setClassTarget(null)}
          onPick={(choice) => makeClass.mutate({ choice, teacher: classTarget })}
        />
      ) : null}
      <TeacherImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onTemplate={() => void getTemplate()}
        onUpload={(r) => importMany.mutate(r)}
        busy={importMany.isPending}
      />
      <ImportedPopup done={imported} onClose={() => setImported(null)} />
    </View>
  );
}
