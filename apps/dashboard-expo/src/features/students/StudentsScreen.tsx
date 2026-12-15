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
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import * as shared from '@school/shared-schemas';
import {
  RELIGION,
  VALID_GROUPS,
  classLabel,
  hasGroups,
  sentenceCaseAddressInput,
  studentFormSchema,
} from '@school/shared-schemas';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DateInput } from '@/components/ui/DateInput';
import { Dialog } from '@/components/ui/Dialog';
import { Field, FieldRow, FormSection } from '@/components/ui/Field';
import { PhotoField } from '@/components/ui/PhotoField';
import { Select } from '@/components/ui/Select';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { toggleId } from '@/features/admin/selection';
import { TextField } from '@/features/admin/TextField';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { fileUrl } from '@/features/student/components';
import {
  addedMessage,
  importedMessage,
  credentialsFileName,
  needsGroup,
  studentDefaults,
  toStudentPayload,
  type StudentFormValues,
} from '@/features/students/form';
import { useDebounced } from '@/hooks/useDebounced';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { openPdf } from '@/lib/files/open-pdf';
import { pdfFileName } from '@/lib/files/pdf-name';
import { saveFile, XLSX_MIME } from '@/lib/files/save-file';
import { buildXlsx } from '@/lib/files/xlsx';
import { ImportDialog } from '@/features/import/ImportDialog';
import {
  parseStudentSheet,
  STUDENT_REQUIRED_COLUMNS,
  STUDENT_TEMPLATE_COLUMNS,
  STUDENT_TEMPLATE_ROWS,
  type StudentImportRow,
} from '@/features/import/models';
import {
  BULK_CLEAR,
  bulkFourthDone,
  bulkFourthMessage,
  fourthFilterOptions,
  fourthSubjectChoices,
} from '@/features/students/fourth-subject';
import { classSectionLabel } from '@/features/school-classes/model';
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
  subtitle,
  type ListFilters,
} from './list/model';
import { PhoneStudents } from './list/PhoneStudents';
import type { DetailTab, StudentAction } from './list/StudentDetails';
import type { ListState, StudentsView } from './list/view';
import { WideStudents } from './list/WideStudents';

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

function StudentForm({
  open,
  editing,
  busy,
  onClose,
  onSubmit,
  onPhoto,
  photoBusy,
  newPhoto,
  onNewPhoto,
}: {
  open: boolean;
  editing: StudentRow | null;
  /** Edit only: upload or remove the photo at once (a new student has no id yet). */
  onPhoto?: (file: PickedFile | null) => void;
  photoBusy?: boolean;
  /** Add only: the photo saved right after the student is created. */
  newPhoto?: PickedFile | null;
  onNewPhoto?: (file: PickedFile | null) => void;
  busy: boolean;
  onClose: () => void;
  onSubmit: (values: StudentFormValues) => void;
}) {
  const { control, handleSubmit, reset, setValue, getValues } = useForm<StudentFormValues>({
    resolver: zodResolver(studentFormSchema),
    defaultValues: studentDefaults(editing),
    mode: 'onBlur',
  });
  useEffect(() => {
    if (open) reset(studentDefaults(editing));
  }, [open, editing, reset]);
  const { classOptions, realSections } = useSchoolClasses();
  const cls = useWatch({ control, name: 'class' });
  const classSections = realSections(cls === '' ? null : Number(cls));
  useEffect(() => {
    if (!needsGroup(cls)) setValue('group', '');
  }, [cls, setValue]);

  return (
    <Dialog
      open={open}
      onClose={() => (busy ? undefined : onClose())}
      title={editing ? `Edit ${editing.name}` : 'Add student'}
      size="xl"
      testID="student-form"
      footer={
        <>
          <Text size="xs" color="mutedForeground" className="mr-auto">
            <Text color="destructive">*</Text> required
          </Text>
          <Button variant="outline" label="Cancel" onPress={onClose} disabled={busy} />
          <Button
            label={busy ? 'Saving…' : editing ? 'Save changes' : 'Add student'}
            onPress={() => void handleSubmit(onSubmit)()}
            disabled={busy}
            testID="student-submit"
          />
        </>
      }
    >
      <FormSection title="Personal">
        {!editing && onNewPhoto ? (
          <PhotoField
            picked={newPhoto}
            onPick={onNewPhoto}
            onRemove={() => onNewPhoto(null)}
            busy={busy}
            hint="Optional. Saved right after the student is added."
            testID="student-form-new-photo"
          />
        ) : null}
        {editing && onPhoto ? (
          <PhotoField
            url={fileUrl(editing.image)}
            onPick={onPhoto}
            onRemove={() => onPhoto(null)}
            busy={photoBusy}
            hint="Uploads and removals apply right away."
            testID="student-form-photo"
          />
        ) : null}
        <FieldRow>
          <TextField
            control={control}
            name="name"
            label="Name"
            required
            placeholder="Full name"
            autoCapitalize="words"
          />
          <Controller
            control={control}
            name="dob"
            render={({ field, fieldState }) => (
              <Field label="Date of birth" required error={fieldState.error?.message}>
                <DateInput
                  label="Date of birth"
                  value={field.value}
                  onChange={field.onChange}
                  invalid={!!fieldState.error}
                />
              </Field>
            )}
          />
          <TextField
            control={control}
            name="father_name"
            label="Father's name"
            required
            autoCapitalize="words"
          />
          <TextField
            control={control}
            name="father_phone"
            label="Father's phone"
            required
            keyboardType="phone-pad"
            placeholder="01XXXXXXXXX"
            maxLength={11}
          />
          <TextField
            control={control}
            name="mother_name"
            label="Mother's name"
            required
            autoCapitalize="words"
          />
          <TextField
            control={control}
            name="mother_phone"
            label="Mother's phone"
            keyboardType="phone-pad"
            placeholder="01XXXXXXXXX"
            maxLength={11}
          />
          <Controller
            control={control}
            name="religion"
            render={({ field, fieldState }) => (
              <Field label="Religion" required error={fieldState.error?.message}>
                <Select
                  label="Religion"
                  value={field.value}
                  invalid={!!fieldState.error}
                  onChange={field.onChange}
                  options={RELIGION.map((r) => ({ value: r, label: r }))}
                />
              </Field>
            )}
          />
        </FieldRow>
      </FormSection>

      <FormSection title="Academic">
        <FieldRow cols={4}>
          <Controller
            control={control}
            name="class"
            render={({ field, fieldState }) => (
              <Field label="Class" required error={fieldState.error?.message}>
                <Select
                  label="Class"
                  value={field.value}
                  invalid={!!fieldState.error}
                  onChange={(v) => {
                    field.onChange(v);
                    // Keep the section only if the new class has it ('' when it has none).
                    const next = realSections(Number(v));
                    if (!next.includes(getValues('section')))
                      setValue('section', next.length === 1 ? (next[0] ?? '') : '');
                  }}
                  options={classOptions.map((c) => ({ value: String(c.value), label: c.label }))}
                />
              </Field>
            )}
          />
          {classSections.length ? (
            <Controller
              control={control}
              name="section"
              render={({ field, fieldState }) => (
                <Field label="Section" required error={fieldState.error?.message}>
                  <Select
                    label="Section"
                    value={field.value || null}
                    placeholder="Select section"
                    invalid={!!fieldState.error}
                    onChange={field.onChange}
                    options={classSections.map((x) => ({ value: x, label: `Section ${x}` }))}
                  />
                </Field>
              )}
            />
          ) : null}
          <TextField
            control={control}
            name="roll"
            label="Roll"
            required
            keyboardType="number-pad"
            maxLength={6}
          />
          {needsGroup(cls) ? (
            <Controller
              control={control}
              name="group"
              render={({ field, fieldState }) => (
                <Field label="Group" required error={fieldState.error?.message}>
                  <Select
                    label="Group"
                    value={field.value}
                    invalid={!!fieldState.error}
                    onChange={field.onChange}
                    options={VALID_GROUPS.map((g) => ({ value: g, label: g }))}
                  />
                </Field>
              )}
            />
          ) : null}
        </FieldRow>
      </FormSection>

      <FormSection title="Address">
        <FieldRow>
          <TextField
            control={control}
            name="village"
            label="Village"
            transform={(t) => sentenceCaseAddressInput(t, false)}
          />
          <TextField
            control={control}
            name="post_office"
            label="Post office"
            transform={(t) => sentenceCaseAddressInput(t, false)}
          />
          <TextField
            control={control}
            name="upazila"
            label="Upazila"
            transform={(t) => sentenceCaseAddressInput(t, false)}
          />
          <TextField
            control={control}
            name="district"
            label="District"
            transform={(t) => sentenceCaseAddressInput(t, false)}
          />
        </FieldRow>
      </FormSection>

      <Controller
        control={control}
        name="has_stipend"
        render={({ field }) => (
          <Checkbox checked={field.value} onChange={field.onChange} label="Receives stipend" />
        )}
      />
    </Dialog>
  );
}

export function StudentsScreen({ readOnly = false }: { readOnly?: boolean }) {
  const { students, subjects } = useApi();
  const {
    classOptions: schoolClassOptions,
    classes: schoolClasses,
    realSections,
    label,
  } = useSchoolClasses();
  const { resolution } = useTenant();
  const toast = useToast();
  const mobile = useBreakpoint() === 'mobile';
  const wideTable = useMinWidth('lg');
  const paged = !mobile && wideTable;

  const [year, setYearState] = useState(THIS_YEAR);
  const [cls, setCls] = useState<number | null>(null);
  const [section, setSection] = useState<string | null>(null);
  const [filters, setFilters] = useState<ListFilters>(NO_FILTERS);
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim(), 300);
  const [limit, setLimit] = useState(50);
  const [page, setPage] = useState(1);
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
  const [bulkFourth, setBulkFourth] = useState<{
    cls: number | null;
    group: string;
    subject: string;
  } | null>(null);
  const [bulkFourthConfirm, setBulkFourthConfirm] = useState(false);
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
  // A new view starts on page 1 with nothing selected.
  useEffect(() => {
    setPage(1);
    clearSelection();
  }, [baseKey, limit, clearSelection]);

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
      const created = await students.create({ ...personal, ...academic });
      if (newPhoto && created.created > 0) {
        // The create call returns no id: find the new student by class, section and roll.
        try {
          const found = await students.list({
            year: new Date().getFullYear(),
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
      const created = await students.createMany(rows);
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
  const bulkFourthChoices = bulkFourth?.cls
    ? fourthSubjectChoices(allSubjects, bulkFourth.cls, bulkFourth.group || null, year)
    : [];
  const bulkFourthName =
    bulkFourth?.subject === BULK_CLEAR
      ? null
      : (bulkFourthChoices.find((x) => String(x.id) === bulkFourth?.subject)?.name ?? 'selected');
  const applyBulkFourth = useAdminMutation({
    mutationFn: async () => {
      if (!bulkFourth?.cls || !bulkFourth.group || !bulkFourth.subject) return 0;
      return students.setFourthSubjectForGroup({
        class: bulkFourth.cls,
        year,
        group: bulkFourth.group,
        subjectId: bulkFourth.subject === BULK_CLEAR ? null : Number(bulkFourth.subject),
      });
    },
    invalidate: [['students'], ['marks'], ['results']],
    success: (n) => bulkFourthDone(n),
    failure: 'Failed to bulk-update 4th subject',
    onSuccess: () => {
      setBulkFourthConfirm(false);
      setBulkFourth(null);
    },
  });
  const remove = useAdminMutation({
    mutationFn: (id: number) => students.remove(id),
    invalidate: [['students'], ['dashboard']],
    success: 'Student deleted successfully.',
    failure: 'Failed to delete student.',
    onSuccess: () => setDeleteTarget(null),
  });

  const selectedCount = allMatching ? (meta?.filtered ?? 0) : selected.size;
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
  const rotateSaved = (r: string) =>
    r === 'saved'
      ? 'New passwords made. The Excel sheet is saved.'
      : 'New passwords made, but this device could not save the sheet.';
  const bulkRotate = useAdminMutation({
    mutationFn: async () => {
      const sheet = await students.rotatePasswords(await bulkIds());
      return saveFile(sheet, 'rotated_passwords.xlsx', XLSX_MIME);
    },
    invalidate: [['students']],
    success: rotateSaved,
    failure: 'Failed to make new passwords. Please try again.',
    onSuccess: () => {
      setBulk(null);
      clearSelection();
    },
  });
  const oneRotate = useAdminMutation({
    mutationFn: async (s: StudentRow) => {
      const sheet = await students.rotatePasswords([s.id]);
      return saveFile(sheet, `new_password_${s.login_id || s.id}.xlsx`, XLSX_MIME);
    },
    invalidate: [['students']],
    success: (r) =>
      r === 'saved'
        ? 'New password made. The Excel sheet is saved.'
        : 'New password made, but this device could not save the sheet.',
    failure: 'Failed to make a new password. Please try again.',
    onSuccess: () => setPwTarget(null),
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
    onFourthTool: () => setBulkFourth({ cls, group: filters.group ?? '', subject: '' }),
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
    onBulkFourth: () => setBulkFourth({ cls: null, group: '', subject: '' }),
  };

  return (
    <View className="flex-1">
      {mobile ? <PhoneStudents v={v} /> : <WideStudents v={v} />}

      <StudentForm
        open={formOpen && !readOnly}
        editing={editing}
        busy={save.isPending}
        onClose={close}
        onSubmit={(values) => save.mutate(values)}
        onPhoto={(file) => editing && photo.mutate({ id: editing.id, file })}
        photoBusy={photo.isPending}
        newPhoto={newPhoto}
        onNewPhoto={setNewPhoto}
      />

      <ConfirmDialog
        open={deleteTarget !== null && !readOnly}
        onClose={() => setDeleteTarget(null)}
        busy={remove.isPending}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
        confirmLabel="Delete student"
        message={`Delete ${deleteTarget?.name ?? 'this student'} and their records? This can’t be undone.`}
      />
      <ConfirmDialog
        open={pwTarget !== null && !readOnly}
        onClose={() => setPwTarget(null)}
        busy={oneRotate.isPending}
        tone="default"
        onConfirm={() => pwTarget && oneRotate.mutate(pwTarget)}
        confirmLabel="Make new password"
        message={`Make a new password for ${pwTarget?.name ?? 'this student'}? The old one stops working, and an Excel sheet with the new one is saved.`}
      />
      <ConfirmDialog
        open={bulk === 'delete' && !readOnly}
        onClose={() => setBulk(null)}
        busy={bulkDelete.isPending}
        onConfirm={() => bulkDelete.mutate(undefined)}
        confirmLabel="Delete students"
        message={`Delete ${plural(selectedCount, 'student')} and their records? This can’t be undone.`}
      />
      <ConfirmDialog
        open={bulk === 'rotate' && !readOnly}
        onClose={() => setBulk(null)}
        busy={bulkRotate.isPending}
        tone="default"
        onConfirm={() => bulkRotate.mutate(undefined)}
        confirmLabel="Make new passwords"
        message={`Make new passwords for ${plural(selectedCount, 'student')}? Old passwords stop working, and an Excel sheet with the new ones is saved.`}
      />
      <ConfirmDialog
        open={tcTarget !== null && !readOnly}
        onClose={() => setTcTarget(null)}
        busy={tc.isPending}
        onConfirm={() => tcTarget && tc.mutate(tcTarget.id)}
        confirmLabel="Give TC"
        message={`Give ${tcTarget?.name ?? 'this student'} a Transfer Certificate? They’ll be listed as left and their attendance stops.`}
      />
      <Dialog
        open={bulkFourth !== null && !readOnly && !bulkFourthConfirm}
        onClose={() => setBulkFourth(null)}
        title="Set 4th subject for a class"
        description={`Applies to every student in one class and group for session ${year}.`}
        testID="bulk-fourth-dialog"
        footer={
          <>
            <Button variant="outline" label="Cancel" onPress={() => setBulkFourth(null)} />
            <Button
              label="Apply to all"
              disabled={!bulkFourth?.cls || !bulkFourth.group || !bulkFourth.subject}
              onPress={() => setBulkFourthConfirm(true)}
              testID="bulk-fourth-apply"
            />
          </>
        }
      >
        {bulkFourth ? (
          <View className="gap-4">
            <FieldRow>
              <Field label="Class" required>
                <Select
                  label="Class"
                  placeholder="Select class"
                  value={bulkFourth.cls}
                  onChange={(c) => setBulkFourth({ ...bulkFourth, cls: c, subject: '' })}
                  options={schoolClassOptions.filter((c) => hasGroups(c.value))}
                  testID="bulk-fourth-class"
                />
              </Field>
              <Field label="Group" required>
                <Select
                  label="Group"
                  placeholder="Select group"
                  value={bulkFourth.group || null}
                  onChange={(group) => setBulkFourth({ ...bulkFourth, group, subject: '' })}
                  options={VALID_GROUPS.map((g) => ({ value: g, label: g }))}
                  testID="bulk-fourth-group"
                />
              </Field>
            </FieldRow>
            <Field
              label="4th subject"
              required
              hint={
                bulkFourth.cls && bulkFourth.group && bulkFourthChoices.length === 0
                  ? `No optional subjects for ${label(bulkFourth.cls)} ${bulkFourth.group} in ${year}.`
                  : undefined
              }
            >
              <Select
                label="4th subject"
                placeholder={
                  bulkFourth.cls && bulkFourth.group
                    ? 'Select subject'
                    : 'Pick class and group first'
                }
                disabled={!bulkFourth.cls || !bulkFourth.group}
                value={bulkFourth.subject || null}
                onChange={(subject) => setBulkFourth({ ...bulkFourth, subject })}
                options={[
                  { value: BULK_CLEAR, label: 'None (clear)' },
                  ...bulkFourthChoices.map((x) => ({
                    value: String(x.id),
                    label: x.group ? `${x.name} (${x.group})` : x.name,
                  })),
                ]}
                testID="bulk-fourth-subject"
              />
            </Field>
          </View>
        ) : null}
      </Dialog>
      <ConfirmDialog
        open={bulkFourthConfirm && bulkFourth !== null && !readOnly}
        onClose={() => setBulkFourthConfirm(false)}
        busy={applyBulkFourth.isPending}
        tone="default"
        onConfirm={() => applyBulkFourth.mutate(undefined)}
        confirmLabel="Apply to all"
        message={
          bulkFourth?.cls
            ? bulkFourthMessage(bulkFourth.cls, bulkFourth.group, year, bulkFourthName)
            : ''
        }
      />
      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import students from Excel"
        noun="student"
        requiredColumns={STUDENT_REQUIRED_COLUMNS}
        guide={{
          notes: [
            'dob uses DD/MM/YYYY.',
            'Phone numbers are 11 digits starting with 01.',
            'has_stipend is Yes or No.',
            'group is Science, Commerce or Humanities (classes 9–12 only).',
          ],
        }}
        template={TEMPLATE}
        parse={(sheetRows) => parseStudentSheet(sheetRows, shared)}
        onUpload={(r) => importRows.mutate(r)}
        busy={importRows.isPending}
        testID="student-import"
      />
    </View>
  );
}
