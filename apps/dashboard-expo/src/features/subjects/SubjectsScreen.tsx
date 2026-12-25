/**
 * Subjects (mockup "Subjects"). One class at a time for the chosen year: phones
 * (`PhoneSubjects`) and tablet portrait use class chips and cards, a subject opens in a sheet or
 * dialog; from 1024px (`WideSubjects`) a Classes column sits beside the class's table and a row
 * opens the edit form. Papers sit under their subject, classes with groups get group chips and a
 * summary of what one student sits. An empty year can copy the previous year's subjects.
 * Live data: GET /api/subjects (all years, filtered here); add = POST, edit = PATCH, delete =
 * DELETE, copy = POST /api/subjects/clones, Excel import = POST with every row.
 */
import { useQuery } from '@tanstack/react-query';
import { usePageState } from '@/navigation/page-memory';
import * as shared from '@school/shared-schemas';
import { hasGroups } from '@school/shared-schemas';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useToast } from '@/components/ui/Toast';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { ImportDialog } from '@/features/import/ImportDialog';
import {
  parseSubjectSheet,
  SUBJECT_REQUIRED_COLUMNS,
  SUBJECT_TEMPLATE_COLUMNS,
  SUBJECT_TEMPLATE_ROWS,
  type SubjectImportRow,
} from '@/features/import/models';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { isApiError, type Subject, type SubjectInput } from '@/lib/api';
import { saveFile, XLSX_MIME } from '@/lib/files/save-file';
import { buildXlsx } from '@/lib/files/xlsx';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { subjectDefaults, type SubjectFormValues } from './form';
import { PhoneSubjects } from './list/PhoneSubjects';
import type { SubjectsView } from './list/view';
import { WideSubjects } from './list/WideSubjects';
import {
  classCounts,
  classSummary,
  classTree,
  searchTree,
  treeForGroup,
  yearSubtitle,
} from './model';
import { SubjectFormDialog, type FieldErrors, type SubjectPreset } from './SubjectFormDialog';
import { CopyYearPopup, DeleteSubjectPopup, HasPapersPopup } from './SubjectPopups';

const THIS_YEAR = new Date().getFullYear();
const TEMPLATE_FILE = 'demo_subjects.xlsx';

export function SubjectsScreen() {
  const mobile = useBreakpoint() === 'mobile';
  const { subjects } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const { classes, label } = useSchoolClasses();
  const [year, setYearState] = usePageState('year', THIS_YEAR);
  const [picked, setPicked] = usePageState<number | null>('picked', null);
  const [group, setGroup] = usePageState<string | null>('group', null);
  const [query, setQuery] = usePageState('query', '');
  const [viewing, setViewing] = useState<Subject | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [preset, setPreset] = useState<SubjectPreset>({
    kind: 'single',
    cls: null,
    parentId: null,
  });
  const [serverErrors, setServerErrors] = useState<FieldErrors | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);
  const [blocked, setBlocked] = useState<Subject | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'subjects'),
    queryFn: ({ signal }) => subjects.list(signal),
    staleTime: 60_000,
  });
  const all = useMemo(() => q.data ?? [], [q.data]);
  const yearSubjects = useMemo(() => all.filter((s) => s.year === year), [all, year]);
  const years = useMemo(() => {
    const ys = new Set([THIS_YEAR + 1, THIS_YEAR, THIS_YEAR - 1, ...all.map((s) => s.year)]);
    return [...ys].filter((y) => y > 1999).sort((a, b) => b - a);
  }, [all]);
  const previousYear = useMemo(
    () => [...new Set(all.map((s) => s.year))].filter((y) => y < year).sort((a, b) => b - a)[0],
    [all, year],
  );
  const counts = useMemo(() => classCounts(yearSubjects), [yearSubjects]);
  const cls =
    picked !== null && classes.includes(picked)
      ? picked
      : (classes.find((c) => counts.get(c)) ?? classes[0] ?? null);
  const withGroups = cls !== null && hasGroups(cls);
  const fullTree = useMemo(
    () => (cls === null ? [] : classTree(yearSubjects, cls)),
    [yearSubjects, cls],
  );
  const activeGroup = withGroups ? group : null;
  const tree = useMemo(
    () => searchTree(treeForGroup(fullTree, activeGroup), query),
    [fullTree, activeGroup, query],
  );
  const papersOf = useCallback(
    (id: number) => fullTree.find((n) => n.s.id === id)?.papers ?? [],
    [fullTree],
  );

  const setYear = (y: number) => {
    setYearState(y);
    setPicked(null);
    setGroup(null);
    setQuery('');
  };
  const setCls = (c: number) => {
    setPicked(c);
    setGroup(null);
    setQuery('');
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setServerErrors(null);
  };
  const openForm = (edit: Subject | null, p: SubjectPreset) => {
    setViewing(null);
    setServerErrors(null);
    setEditing(edit);
    setPreset(p);
    setFormOpen(true);
  };

  const save = useAdminMutation({
    mutationFn: (v: { id: number | null; input: SubjectInput; oldParent: number | null }) =>
      v.id ? subjects.update(v.id, v.input, v.oldParent) : subjects.create(v.input),
    invalidate: [['subjects']],
    success: (_r: void) => (editing ? 'Subject saved' : 'Subject added'),
    failure: editing ? 'Couldn’t save the subject' : 'Couldn’t add the subject',
    onSuccess: (_r, v) => {
      closeForm();
      setPicked(v.input.class);
    },
    // Mark the fields the server rejected.
    onError: (e) => {
      if (!isApiError(e)) return;
      const out: FieldErrors = {};
      const fields = subjectDefaults();
      for (const d of e.details as { path?: unknown; message?: unknown }[]) {
        const field = Array.isArray(d.path) ? d.path[d.path.length - 1] : null;
        if (typeof field === 'string' && typeof d.message === 'string' && field in fields) {
          out[field as keyof SubjectFormValues] = d.message;
        }
      }
      if (Object.keys(out).length) setServerErrors(out);
    },
  });
  const remove = useAdminMutation({
    mutationFn: (s: Subject) => subjects.remove(s.id),
    invalidate: [['subjects']],
    success: (_r: void) => 'Subject deleted',
    failure: 'Couldn’t delete the subject',
    onSuccess: () => {
      setDeleteTarget(null);
      setViewing(null);
    },
  });
  const copyCount = useMemo(
    () => all.filter((s) => s.year === previousYear && s.subject_type !== 'paper').length,
    [all, previousYear],
  );
  const clone = useAdminMutation({
    mutationFn: (v: { from: number; to: number }) => subjects.clone(v.from, v.to),
    invalidate: [['subjects']],
    success: (_r: void) => `${copyCount} subjects copied to ${year}`,
    failure: 'Couldn’t copy the subjects',
    onSuccess: () => setCopyOpen(false),
  });
  const importRows = useAdminMutation({
    mutationFn: (rows: SubjectImportRow[]) => subjects.createMany(rows),
    invalidate: [['subjects']],
    success: (_r: void) => 'Subjects added',
    failure: 'Couldn’t add the subjects',
    onSuccess: () => setImportOpen(false),
  });

  const getTemplate = async () => {
    const bytes = buildXlsx('Subjects', [
      [...SUBJECT_TEMPLATE_COLUMNS],
      ...SUBJECT_TEMPLATE_ROWS(year),
    ]);
    const r = await saveFile(bytes.slice().buffer, TEMPLATE_FILE, XLSX_MIME).catch(() => null);
    if (r === 'saved') toast.success('Excel template saved.');
    else toast.error('This device couldn’t save the template.');
  };

  const copyClasses = useMemo(() => {
    const prev = classCounts(all.filter((s) => s.year === previousYear));
    return classes
      .filter((c) => prev.get(c))
      .map((c) => ({ label: label(c), count: prev.get(c) ?? 0 }));
  }, [all, previousYear, classes, label]);

  const state: SubjectsView['state'] = q.isPending
    ? 'loading'
    : q.isError && !q.data
      ? 'error'
      : yearSubjects.length === 0
        ? 'emptyYear'
        : 'list';

  const v: SubjectsView = {
    year,
    years,
    setYear,
    subtitle: yearSubtitle(year, yearSubjects, q.isPending, q.isError),
    state,
    retry: () => void q.refetch(),
    previousYear: previousYear ?? null,
    classes: classes.map((c) => ({ value: c, label: label(c), count: counts.get(c) ?? 0 })),
    cls,
    setCls,
    classLabel: cls === null ? '' : label(cls),
    withGroups,
    group: activeGroup,
    setGroup,
    query,
    setQuery,
    tree,
    hasSubjects: fullTree.length > 0,
    summary: classSummary(fullTree, withGroups, activeGroup),
    viewing,
    openSubject: setViewing,
    closeSubject: () => setViewing(null),
    papersOf,
    parentName: (s) =>
      s.parent_id == null ? null : (all.find((x) => x.id === s.parent_id)?.name ?? null),
    onAdd: () => openForm(null, { kind: 'single', cls, parentId: null }),
    onAddPaper: (main) => openForm(null, { kind: 'paper', cls: main.class, parentId: main.id }),
    onEdit: (s) => openForm(s, { kind: s.subject_type, cls: s.class, parentId: s.parent_id }),
    onDelete: (s) => {
      setViewing(null);
      if (s.subject_type === 'main' && papersOf(s.id).length) setBlocked(s);
      else setDeleteTarget(s);
    },
    onCopy: () => setCopyOpen(true),
    onImport: () => setImportOpen(true),
    onTemplate: () => void getTemplate(),
  };

  return (
    <View className="flex-1">
      {mobile ? <PhoneSubjects v={v} /> : <WideSubjects v={v} />}

      <SubjectFormDialog
        open={formOpen}
        editing={editing}
        preset={preset}
        year={year}
        yearSubjects={yearSubjects}
        busy={save.isPending}
        serverErrors={serverErrors}
        onClose={closeForm}
        onSubmit={(input) =>
          save.mutate({ id: editing?.id ?? null, input, oldParent: editing?.parent_id ?? null })
        }
      />
      <DeleteSubjectPopup
        subject={deleteTarget}
        classLabel={deleteTarget ? label(deleteTarget.class) : ''}
        busy={remove.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget)}
      />
      <HasPapersPopup
        subject={blocked}
        papers={blocked ? papersOf(blocked.id) : []}
        onClose={() => setBlocked(null)}
      />
      {previousYear ? (
        <CopyYearPopup
          open={copyOpen}
          from={previousYear}
          to={year}
          count={copyCount}
          classes={copyClasses}
          busy={clone.isPending}
          onClose={() => setCopyOpen(false)}
          onConfirm={() => clone.mutate({ from: previousYear, to: year })}
        />
      ) : null}
      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import subjects from Excel"
        noun="subject"
        requiredColumns={SUBJECT_REQUIRED_COLUMNS}
        guide={{
          descriptions: {
            name: 'The full title of the subject (e.g. Mathematics, Physics).',
            class: 'Class number: -2 Play, -1 Nursery, 0 KG, 1 to 12.',
            full_mark: 'Total assignable marks for the subject.',
            pass_mark: 'Minimum marks required to pass (required for exam subjects).',
            group: 'Optional. Science/Humanities/Commerce (common for all if empty).',
            year: 'Four-digit academic year.',
            assessment_type: 'exam or continuous.',
            priority: 'Sort order; 0 or higher.',
            marking_scheme: 'Optional. TOTAL or BREAKDOWN. Defaults to TOTAL.',
          },
          notes: [
            'Optional cq_mark, mcq_mark and practical_mark (and their pass marks) can be added as columns for automatic breakdown.',
          ],
        }}
        template={{
          fileName: TEMPLATE_FILE,
          sheet: 'Subjects',
          rows: [[...SUBJECT_TEMPLATE_COLUMNS], ...SUBJECT_TEMPLATE_ROWS(year)],
        }}
        parse={(rows) => parseSubjectSheet(rows, all, shared)}
        onUpload={(rows) => importRows.mutate(rows)}
        busy={importRows.isPending}
        testID="subject-import"
      />
    </View>
  );
}
