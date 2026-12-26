/**
 * Exam types (mockup "Super admin panel redesign 2"): one list for every school in the order
 * schools see it, then which types each school can create (?school= opens that school's choice).
 * Endpoints: GET/POST/PUT/DELETE /api/platform/exam-types, PUT /api/platform/schools/:id/exam-types.
 *
 * Tenant-affecting writes are confirmed and single-flight: editing a type (renames it and may
 * cascade year-end to open exams in every school), deleting it, and changing a school's types.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Dialog } from '@/components/ui/Dialog';
import { Field, FieldRow } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { ChevronRight, Lock, Pencil, Plus, Trash2 } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { RowMenu } from '@/components/ui/RowMenu';
import { SearchInput } from '@/components/ui/SearchInput';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import {
  assignedTypeIds,
  cascadeMessage,
  classLabel,
  emptyTypeForm,
  examTypePayload,
  filterByName,
  schoolTypesDiff,
  typeToForm,
  type ExamTypeForm,
} from '@/features/platform/model';
import { TableRow, type Col } from '@/features/finance/kit';
import { Card, Logo, Pill } from '@/features/platform/kit';
import { Head, LinkText, PlatformPage } from '@/features/platform/look';
import { platformSchemas } from '@/features/platform/schemas';
import { StudentSearch } from '@/features/students/list/SearchBox';
import {
  useBackToSchool,
  useConfirmGate,
  usePlatformKey,
  usePlatformSchools,
} from '@/features/platform/ui';
import { useMinWidth } from '@/hooks/useBreakpoint';
import type { PlatformExamType, PlatformSchool } from '@/lib/api';
import { cn } from '@/lib/utils';
import { usePlatformApi } from '@/session/ApiProvider';

const TYPE_COLS: readonly Col[] = [
  { label: 'Order', w: 8 },
  { label: 'Exam type', w: 33 },
  { label: 'Kind', w: 14 },
  { label: 'Given to new schools', w: 16 },
  { label: 'Used by', w: 19 },
  { label: '', w: 10, right: true },
];
const SCHOOL_COLS: readonly Col[] = [
  { label: 'School', w: 34 },
  { label: 'Types they can create', w: 52 },
  { label: '', w: 14, right: true },
];

const Chip = ({ label }: { label: string }) => (
  <View className="rounded-full bg-slate-100 px-2.5 py-0.5">
    <Text weight="medium" className="text-[13px] leading-5 text-slate-700">
      {label}
    </Text>
  </View>
);

export default function PlatformExamTypesScreen() {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const queryClient = useQueryClient();
  const toast = useToast();
  const router = useRouter();
  const back = useBackToSchool();
  const params = useLocalSearchParams<{ school?: string }>();
  const table = useMinWidth('lg');
  const { ask, dialog: confirmDialog, gate } = useConfirmGate();
  const createFlight = useSingleFlight();

  const typesQ = useQuery({
    queryKey: key('exam-types'),
    queryFn: ({ signal }) => platform.listExamTypes(signal),
    staleTime: 30_000,
  });
  const schoolsQ = usePlatformSchools();
  const types = useMemo(() => typesQ.data ?? [], [typesQ.data]);
  const schools = useMemo(() => schoolsQ.data ?? [], [schoolsQ.data]);

  const [typeQuery, setTypeQuery] = useState('');
  const [schoolQuery, setSchoolQuery] = useState('');
  const [typeForm, setTypeForm] = useState<ExamTypeForm | null>(null);
  const [editing, setEditing] = useState<PlatformExamType | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [openSchool, setOpenSchool] = useState<PlatformSchool | null>(null);
  const [schoolTypeIds, setSchoolTypeIds] = useState<number[]>([]);
  const [schoolTypeQuery, setSchoolTypeQuery] = useState('');
  const [usedBy, setUsedBy] = useState<PlatformExamType | null>(null);

  const visibleTypes = useMemo(
    () => filterByName(types, typeQuery, (t) => [t.name]),
    [types, typeQuery],
  );
  const visibleSchools = useMemo(
    () => filterByName(schools, schoolQuery, (s) => [s.name, s.shortName ?? '']),
    [schools, schoolQuery],
  );
  const dialogTypes = useMemo(
    () => filterByName(types, schoolTypeQuery, (t) => [t.name]),
    [types, schoolTypeQuery],
  );
  const loading = typesQ.isLoading || schoolsQ.isLoading;
  const loadError = typesQ.isError || schoolsQ.isError;
  const refresh = () => {
    void typesQ.refetch();
    void schoolsQ.refetch();
  };
  const reload = () => queryClient.invalidateQueries({ queryKey: key('exam-types') });

  const closeTypeForm = () => {
    if (gate.busy || creating) return;
    setTypeForm(null);
    setEditing(null);
    setFormError(null);
  };
  const startCreate = () => {
    setEditing(null);
    setFormError(null);
    setTypeForm(emptyTypeForm());
  };
  const startEdit = (t: PlatformExamType) => {
    setEditing(t);
    setFormError(null);
    setTypeForm(typeToForm(t));
  };

  const submitType = () => {
    if (!typeForm) return;
    const built = examTypePayload(typeForm, platformSchemas);
    if (!built.ok) {
      setFormError(built.error);
      return;
    }
    setFormError(null);
    if (!editing) {
      // Additive: a new catalog entry changes no existing school exam. Still single-flight.
      void createFlight.run(async () => {
        setCreating(true);
        try {
          await platform.createExamType(built.value);
          toast.success('Exam type created');
          setTypeForm(null);
          await reload();
        } catch (e) {
          toast.error(mutationErrorMessage(e, 'Could not save exam type'));
        } finally {
          setCreating(false);
        }
      });
      return;
    }
    const target = editing;
    const schoolsUsing = target.school_ids.length;
    const yearEndChanged = target.is_year_end !== built.value.is_year_end;
    ask(
      {
        title: `Save "${target.name}"?`,
        message: `${plural(schoolsUsing, 'school')} use this type.${
          yearEndChanged
            ? ' Changing year-end updates their open exams automatically (frozen or overlapping ones are skipped).'
            : ' Their exam pages show the new name and order.'
        }`,
        confirmLabel: 'Save type',
        tone: yearEndChanged ? 'destructive' : 'default',
      },
      async () => {
        try {
          const cascade = await platform.updateExamType(target.id, built.value);
          toast.success(cascadeMessage(cascade));
          setTypeForm(null);
          setEditing(null);
          await reload();
        } catch (e) {
          toast.error(mutationErrorMessage(e, 'Could not save exam type'));
        }
      },
    );
  };

  const deleteType = (t: PlatformExamType) => {
    if (t.exam_count > 0) return;
    ask(
      {
        title: 'Delete exam type?',
        message: `Delete “${t.name}”? ${plural(t.school_ids.length, 'school')} ${t.school_ids.length === 1 ? 'loses' : 'lose'} this option.`,
        confirmLabel: 'Delete',
        tone: 'destructive',
      },
      async () => {
        try {
          await platform.deleteExamType(t.id);
          toast.success('Exam type deleted');
          await reload();
        } catch (e) {
          toast.error(mutationErrorMessage(e, 'Could not delete exam type'));
        }
      },
    );
  };

  const openSchoolTypes = (s: PlatformSchool) => {
    setOpenSchool(s);
    setSchoolTypeIds(assignedTypeIds(types, s.id));
    setSchoolTypeQuery('');
  };
  const closeSchoolTypes = () => {
    if (!gate.busy) setOpenSchool(null);
  };
  const saveSchoolTypes = () => {
    if (!openSchool) return;
    const school = openSchool;
    const ids = [...schoolTypeIds];
    const diff = schoolTypesDiff(assignedTypeIds(types, school.id), ids);
    if (!diff.added.length && !diff.removed.length) {
      setOpenSchool(null);
      return;
    }
    ask(
      {
        title: `Update exam types for ${school.name}?`,
        message: `${diff.added.length} added, ${diff.removed.length} removed. Unchecking a type does not delete exams already created.`,
        confirmLabel: 'Save types',
        tone: diff.removed.length ? 'destructive' : 'default',
      },
      async () => {
        try {
          await platform.setSchoolExamTypes(school.id, ids);
          toast.success(`Exam types updated for ${school.name}`);
          setOpenSchool(null);
          await reload();
        } catch (e) {
          toast.error(mutationErrorMessage(e, 'Could not update school exam types'));
        }
      },
    );
  };

  // From a school's page: open its choice once the lists are here.
  const wanted = Number(params.school) || null;
  const ready = !!typesQ.data && !!schoolsQ.data;
  useEffect(() => {
    if (!wanted || !ready) return;
    const s = schools.find((x) => x.id === wanted);
    if (s) openSchoolTypes(s);
    router.setParams({ school: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per arrival
  }, [wanted, ready]);

  const typeRow = (t: PlatformExamType) => {
    const canDelete = t.exam_count === 0;
    const used = t.school_ids.length ? (
      <View className="flex-row items-center">
        <Text tabular className="text-[14px] leading-5 text-slate-700">
          {plural(t.school_ids.length, 'school')} ·{' '}
        </Text>
        {t.exam_count > 0 ? (
          <LinkText
            label={plural(t.exam_count, 'exam')}
            accessibilityLabel={`${plural(t.exam_count, 'exam')} using ${t.name}`}
            onPress={() => setUsedBy(t)}
          />
        ) : (
          <Text className="text-[14px] text-slate-700">0 exams</Text>
        )}
      </View>
    ) : (
      <Text className="text-[14px] text-slate-500">Not used</Text>
    );
    const actions = (
      <View className="flex-row items-center justify-end gap-1">
        <Button
          variant="ghost"
          size="icon"
          icon={Pencil}
          accessibilityLabel={`Edit ${t.name}`}
          onPress={() => startEdit(t)}
        />
        <RowMenu
          title={t.name}
          buttonClassName="h-10 w-10 items-center justify-center rounded-[10px] hover:bg-slate-100"
          items={[
            {
              icon: canDelete ? Trash2 : Lock,
              label: canDelete ? 'Delete' : "In use, so it can't be deleted",
              destructive: canDelete,
              disabled: !canDelete || gate.busy,
              onPress: () => deleteType(t),
            },
          ]}
        />
      </View>
    );
    const kind = t.is_year_end ? (
      <Pill label="Year end" tone="blue" />
    ) : (
      <Text className="text-[14px] text-slate-500">Normal</Text>
    );
    return table ? (
      <TableRow
        key={t.id}
        cols={TYPE_COLS}
        height={60}
        cells={[
          String(t.sort_order),
          <Text key="n" weight="semibold" className="text-[15px] leading-5">
            {t.name}
          </Text>,
          <View key="k">{kind}</View>,
          t.assign_to_new_schools ? 'Yes' : 'No',
          <View key="u">{used}</View>,
          <View key="a">{actions}</View>,
        ]}
      />
    ) : (
      <View
        key={t.id}
        className="min-h-16 flex-row items-center gap-3 border-t border-slate-100 py-2.5 pl-4 pr-2"
      >
        <Text tabular className="w-5 text-[14px] text-slate-500">
          {t.sort_order}
        </Text>
        <View className="min-w-0 flex-1">
          <Text weight="semibold" className="text-[15px] leading-5">
            {t.name}
          </Text>
          <View className="flex-row flex-wrap items-center gap-x-2">
            {t.is_year_end ? kind : null}
            {used}
          </View>
          {t.assign_to_new_schools ? null : (
            <Text className="text-[13px] leading-[18px] text-slate-500">
              Not given to new schools
            </Text>
          )}
        </View>
        {actions}
      </View>
    );
  };

  const schoolRow = (s: PlatformSchool) => {
    const names = types.filter((t) => t.school_ids.includes(s.id)).map((t) => t.name);
    const chips = (
      <View className="flex-row flex-wrap gap-1.5">
        {!names.length ? (
          <Text className="text-[14px] text-slate-500">None yet</Text>
        ) : names.length === types.length && types.length > 1 ? (
          <Chip label={`All ${types.length} types`} />
        ) : (
          names.map((n) => <Chip key={n} label={n} />)
        )}
      </View>
    );
    return table ? (
      <TableRow
        key={s.id}
        testID={`type-school-${s.id}`}
        cols={SCHOOL_COLS}
        height={60}
        cells={[
          <View key="s" className="flex-row items-center gap-3">
            <Logo logo={s.logo} name={s.name} size={36} />
            <Text weight="semibold" className="min-w-0 flex-1 text-[15px] leading-5">
              {s.name}
            </Text>
          </View>,
          <View key="t">{chips}</View>,
          <Button
            key="c"
            variant="outline"
            label="Choose"
            accessibilityLabel={`Choose types for ${s.name}`}
            onPress={() => openSchoolTypes(s)}
          />,
        ]}
      />
    ) : (
      <Pressable
        key={s.id}
        testID={`type-school-${s.id}`}
        accessibilityRole="button"
        accessibilityLabel={`Exam types for ${s.name}`}
        onPress={() => openSchoolTypes(s)}
        className="min-h-16 flex-row items-center gap-3 border-t border-slate-100 px-4 py-3 active:bg-slate-50"
      >
        <Logo logo={s.logo} name={s.name} size={36} />
        <View className="min-w-0 flex-1 gap-1.5">
          <Text weight="semibold" className="text-[15px] leading-5">
            {s.name}
          </Text>
          {chips}
        </View>
        <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
      </Pressable>
    );
  };

  const search = (value: string, set: (v: string) => void, label: string, testID: string) => (
    <View className={table ? 'w-[260px]' : 'px-4 py-3'}>
      <StudentSearch
        value={value}
        onChange={set}
        onClear={() => set('')}
        label={label}
        placeholder={label}
        testID={testID}
      />
    </View>
  );
  const typeSearch = search(typeQuery, setTypeQuery, 'Search exam types', 'type-search');
  const schoolSearch = search(schoolQuery, setSchoolQuery, 'Search schools', 'type-school-search');

  return (
    <PlatformPage
      title="Exam types"
      sub="One list for every school"
      back={back}
      lead="One list for every school. Year end types decide pass, fail and promotion."
      action={
        loading
          ? undefined
          : { icon: Plus, label: 'New exam type', onPress: startCreate, testID: 'exam-type-new' }
      }
      onRefresh={refresh}
      refreshing={typesQ.isRefetching}
    >
      {loadError && !ready ? (
        <ErrorState
          title="Could not load exam data"
          message="Check your connection and try again."
          onRetry={refresh}
        />
      ) : loading ? (
        <LoadingState label="Loading exam types…" />
      ) : (
        <>
          <Card
            testID="platform-exam-types"
            title="All types"
            sub="In the order schools see them"
            right={table ? typeSearch : undefined}
            flush
          >
            {table ? <Head cols={TYPE_COLS} /> : typeSearch}
            {visibleTypes.length ? (
              visibleTypes.map(typeRow)
            ) : (
              <EmptyState
                message={
                  types.length === 0
                    ? 'No exam types yet. Create the first type.'
                    : 'No type matches that search.'
                }
              />
            )}
          </Card>
          <Card
            testID="platform-exam-type-schools"
            title="Each school"
            sub="Which types each school can create"
            right={table ? schoolSearch : undefined}
            flush
          >
            {table ? <Head cols={SCHOOL_COLS} /> : schoolSearch}
            {visibleSchools.length ? (
              visibleSchools.map(schoolRow)
            ) : (
              <EmptyState
                message={
                  schools.length === 0 ? 'No schools yet.' : 'No school matches that search.'
                }
              />
            )}
          </Card>
        </>
      )}

      <Dialog
        open={!!typeForm}
        onClose={closeTypeForm}
        title={editing ? 'Edit exam type' : 'Create exam type'}
        description="Year-end types drive pass/fail and promotion. Changing year-end updates open school exams automatically (frozen or overlapping ones are skipped)."
        footer={
          <>
            <Button
              variant="outline"
              label="Cancel"
              disabled={creating || gate.busy}
              onPress={closeTypeForm}
            />
            <Button
              testID="exam-type-save"
              label={creating || gate.busy ? 'Saving…' : editing ? 'Save type' : 'Create type'}
              disabled={creating || gate.busy}
              onPress={submitType}
            />
          </>
        }
      >
        {typeForm ? (
          <View className="gap-4">
            <FieldRow>
              <Field label="Name" required error={formError ?? undefined}>
                <Input
                  value={typeForm.name}
                  maxLength={100}
                  autoCorrect={false}
                  accessibilityLabel="Name"
                  onChangeText={(name) => setTypeForm({ ...typeForm, name })}
                />
              </Field>
              <Field label="Sort order">
                <Input
                  value={typeForm.sort_order}
                  keyboardType="number-pad"
                  accessibilityLabel="Sort order"
                  onChangeText={(v) =>
                    setTypeForm({ ...typeForm, sort_order: v.replace(/[^\d]/g, '') })
                  }
                />
              </Field>
            </FieldRow>
            <View className="border-border gap-3 rounded-md border p-3">
              <Checkbox
                checked={typeForm.is_year_end}
                onChange={(is_year_end) => setTypeForm({ ...typeForm, is_year_end })}
                label="Year-end official result"
                description="Only this exam's marks count for GPA, merit, and promotion."
              />
              <Checkbox
                checked={typeForm.assign_to_new_schools}
                onChange={(assign_to_new_schools) =>
                  setTypeForm({ ...typeForm, assign_to_new_schools })
                }
                label="Assign to new schools"
                description="Auto-enable when a new tenant is created."
              />
            </View>
          </View>
        ) : null}
      </Dialog>

      <Dialog
        open={!!openSchool}
        onClose={closeSchoolTypes}
        title={openSchool ? `Exam types · ${openSchool.name}` : 'Exam types'}
        description="Choose which catalog types this school can create. Unchecking a type does not delete exams already created."
        footer={
          <>
            <Button
              variant="outline"
              label="Cancel"
              disabled={gate.busy}
              onPress={closeSchoolTypes}
            />
            <Button
              label={gate.busy ? 'Saving…' : 'Save types'}
              disabled={gate.busy || types.length === 0 || loading}
              onPress={saveSchoolTypes}
            />
          </>
        }
      >
        <View className="gap-3">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Text size="xs" color="mutedForeground" tabular>
              {schoolTypeIds.length} of {types.length} selected
            </Text>
            <View className="flex-row gap-2">
              <Button
                variant="outline"
                size="sm"
                label="All"
                onPress={() => setSchoolTypeIds(types.map((t) => t.id))}
              />
              <Button
                variant="outline"
                size="sm"
                label="None"
                onPress={() => setSchoolTypeIds([])}
              />
            </View>
          </View>
          <SearchInput
            value={schoolTypeQuery}
            onChangeText={setSchoolTypeQuery}
            placeholder="Search types…"
            label="Search types"
          />
          <View className="border-border max-h-64 gap-1 rounded-md border p-2">
            {dialogTypes.length === 0 ? (
              <Text size="sm" color="mutedForeground" className="py-6 text-center">
                {types.length === 0 ? 'Create an exam type first.' : 'No types match that search.'}
              </Text>
            ) : (
              dialogTypes.map((t) => (
                <View key={t.id} className="flex-row items-center gap-2">
                  <View className="flex-1">
                    <Checkbox
                      checked={schoolTypeIds.includes(t.id)}
                      onChange={(on) =>
                        setSchoolTypeIds((prev) =>
                          on ? [...prev, t.id] : prev.filter((id) => id !== t.id),
                        )
                      }
                      label={t.name}
                    />
                  </View>
                  {t.is_year_end ? <Badge label="Year end" variant="outline" /> : null}
                </View>
              ))
            )}
          </View>
        </View>
      </Dialog>

      <Dialog
        open={!!usedBy}
        onClose={() => setUsedBy(null)}
        title={usedBy ? `In use · ${usedBy.name}` : 'In use'}
        description="School exam instances using this type. Remove them in the school admin panel before deleting the catalog entry."
        footer={<Button variant="outline" label="Close" onPress={() => setUsedBy(null)} />}
      >
        <View className="border-border rounded-md border">
          {(usedBy?.used_by ?? []).length === 0 ? (
            <Text size="sm" color="mutedForeground" className="px-4 py-8 text-center">
              No exams use this type.
            </Text>
          ) : (
            (usedBy?.used_by ?? []).map((row, i) => (
              <View
                key={`${row.school_id}-${row.exam_year}-${i}`}
                className={cn('px-4 py-3', i > 0 && 'border-border border-t')}
              >
                <Text size="sm" weight="medium" numberOfLines={1}>
                  {row.school_name}
                </Text>
                <Text size="xs" color="mutedForeground" numberOfLines={1}>
                  {row.exam_year} · {classLabel(row.levels)}
                </Text>
              </View>
            ))
          )}
        </View>
      </Dialog>
      {confirmDialog}
    </PlatformPage>
  );
}
