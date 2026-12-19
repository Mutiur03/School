/**
 * Classes & Sections (super admin, Expo-only). Pick a school (list on wide screens, select on
 * phones), switch its classes on/off by band (Pre-primary, Primary, Secondary, Higher secondary)
 * and edit each class's sections. Classes/sections with students this year are locked, because
 * the server refuses to drop them. Edits stay local until Save in the bottom bar, which replaces
 * the whole list (PUT /api/platform/schools/:id/classes, checked with schoolClassesSchema first).
 */
import { classLabel, schoolClassesSchema, type SchoolClass } from '@school/shared-schemas';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { ActionBar } from '@/components/ui/ActionBar';
import { ActionButton } from '@/components/ui/ActionButton';
import { Button } from '@/components/ui/Button';
import { FieldError } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import {
  Building2,
  Check,
  Copy,
  Layers,
  Lock,
  Plus,
  XIcon,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { RowMenu } from '@/components/ui/RowMenu';
import { Select } from '@/components/ui/Select';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { filterByName } from '@/features/platform/model';
import { usePlatformKey, usePlatformSchools } from '@/features/platform/ui';
import {
  addClass,
  CLASS_BANDS,
  changeSummary,
  copySectionsToAll,
  letterSections,
  nextSection,
  rowErrors,
  sectionLocked,
  setBand,
  studentsInClass,
  toPayload,
  type StudentCounts,
} from '@/features/school-classes/model';
import { useMinWidth } from '@/hooks/useBreakpoint';
import type { PlatformSchool } from '@/lib/api';
import type { PlatformSchoolClass } from '@/lib/api/school-classes';
import { cn } from '@/lib/utils';
import { useLeaveGuard } from '@/navigation/LeaveGuard';
import { Card, Logo } from '@/features/platform/kit';
import { StudentSearch } from '@/features/students/list/SearchBox';
import { usePlatformApi } from '@/session/ApiProvider';

const NONE: PlatformSchoolClass[] = [];

export default function PlatformClassesScreen() {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const wide = useMinWidth('lg');
  const schoolsQ = usePlatformSchools();
  const schools = useMemo(() => schoolsQ.data ?? [], [schoolsQ.data]);
  const [picked, setPicked] = useState<number | null>(null);
  const schoolId = picked ?? schools[0]?.id ?? null;
  const school = schools.find((s) => s.id === schoolId);

  const q = useQuery({
    queryKey: key('school-classes', schoolId),
    queryFn: ({ signal }) => platform.listSchoolClasses(schoolId!, signal),
    enabled: schoolId !== null,
  });
  const saved = q.data ?? NONE;
  const counts: StudentCounts = useMemo(
    () => new Map(saved.map((c) => [c.class, c.students])),
    [saved],
  );

  // null = no unsaved edits; the screen shows the saved list.
  const [draft, setDraft] = useState<SchoolClass[] | null>(null);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const rows: SchoolClass[] = draft ?? saved;
  const dirty = draft !== null;
  const changes = useMemo(() => (draft ? changeSummary(saved, draft) : []), [saved, draft]);
  useLeaveGuard(dirty, {
    title: 'Leave without saving?',
    message: 'Your class and section changes have not been saved.',
  });

  const edit = (next: SchoolClass[]) => {
    setDraft(next);
    setErrors({});
  };
  const discard = () => {
    setDraft(null);
    setErrors({});
  };
  const setSections = (cls: number, sections: string[]) =>
    edit(rows.map((r) => (r.class === cls ? { ...r, sections } : r)));

  const save = useAdminMutation({
    mutationFn: (body: SchoolClass[]) => platform.saveSchoolClasses(schoolId!, body),
    invalidate: [['platform', 'school-classes', schoolId]],
    success: school ? `Classes saved for ${school.name}` : 'Classes saved',
    failure: 'Failed to save classes',
    onSuccess: () => setDraft(null),
    onError: (e) => setErrors({ [-1]: mutationErrorMessage(e, 'Failed to save classes') }),
  });
  const submit = () => {
    const body = toPayload(rows);
    const parsed = schoolClassesSchema.safeParse(body);
    if (!parsed.success) return setErrors(rowErrors(parsed.error.issues));
    save.mutate(parsed.data);
  };

  const pickSchool = (id: number) => {
    if (dirty || id === schoolId) return;
    setPicked(id);
    discard();
  };

  const sectionCount = rows.reduce((n, r) => n + r.sections.length, 0);
  const studentTotal = saved.reduce((n, c) => n + studentsInClass(counts, c.class), 0);

  const editor =
    schoolId === null ? null : q.isError && !q.data ? (
      <ErrorState
        title="Couldn't load classes"
        message={q.error.message}
        onRetry={() => void q.refetch()}
      />
    ) : q.isPending ? (
      <LoadingState label="Loading classes…" />
    ) : (
      <>
        {errors[-1] ? <FieldError message={errors[-1] ?? ''} testID="classes-error" /> : null}
        <ClassPicker rows={rows} counts={counts} onChange={edit} wide={wide} />
        <SectionsCard
          rows={rows}
          counts={counts}
          errors={errors}
          onSections={setSections}
          onCopyAll={(sections) => edit(copySectionsToAll(rows, sections, counts))}
        />
      </>
    );

  return (
    <PageLayout
      title="Classes and sections"
      description={
        school
          ? `${school.name} · ${plural(rows.length, 'class', 'classes')} · ${plural(sectionCount, 'section')} · ${plural(studentTotal, 'student')} this year`
          : schoolsQ.isPending
            ? 'Loading…'
            : 'Choose which classes each school runs and their sections.'
      }
      onRefresh={dirty ? undefined : () => void q.refetch()}
      refreshing={q.isRefetching}
      footer={
        dirty ? (
          <ActionBar
            label={changes.length ? plural(changes.length, 'unsaved change') : 'Unsaved changes'}
            detail={
              changes.length ? (
                <Text size="xs" color="mutedForeground" numberOfLines={2}>
                  {changes.slice(0, 3).join(' · ')}
                  {changes.length > 3 ? ` · +${changes.length - 3} more` : ''}
                </Text>
              ) : null
            }
            testID="classes-bar"
          >
            <Button
              variant="outline"
              size="sm"
              label="Discard"
              onPress={discard}
              disabled={save.isPending}
            />
            <Button
              size="sm"
              label={save.isPending ? 'Saving…' : 'Save changes'}
              onPress={submit}
              disabled={save.isPending}
              testID="classes-save"
            />
          </ActionBar>
        ) : null
      }
    >
      {schoolsQ.isError && !schoolsQ.data ? (
        <ErrorState
          title="Couldn't load schools"
          message={schoolsQ.error.message}
          onRetry={() => void schoolsQ.refetch()}
        />
      ) : !schoolsQ.isPending && schools.length === 0 ? (
        <EmptyState icon={Building2} title="No schools yet" message="Create a school first." />
      ) : wide ? (
        <View className="flex-row items-start gap-6">
          <View className="min-w-0 flex-[4]">
            <SchoolList
              schools={schools}
              selected={schoolId}
              locked={dirty}
              loading={schoolsQ.isPending}
              onPick={pickSchool}
            />
          </View>
          <View className="min-w-0 flex-[8] gap-6">{editor}</View>
        </View>
      ) : (
        <>
          <Select
            label="School"
            value={schoolId}
            placeholder={schoolsQ.isPending ? 'Loading…' : 'Choose a school'}
            options={schools.map((s) => ({ value: s.id, label: s.name }))}
            onChange={pickSchool}
            disabled={dirty}
            testID="classes-school"
          />
          {editor}
        </>
      )}
    </PageLayout>
  );
}

function SchoolList({
  schools,
  selected,
  locked,
  loading,
  onPick,
}: {
  schools: readonly PlatformSchool[];
  selected: number | null;
  locked: boolean;
  loading: boolean;
  onPick: (id: number) => void;
}) {
  const [query, setQuery] = useState('');
  const visible = filterByName(schools, query, (s) => [s.name, s.shortName ?? '']);
  return (
    <Card
      title="School"
      sub={locked ? 'Save or discard changes to switch school.' : undefined}
      flush
    >
      <View className="border-b border-slate-100 px-4 py-3">
        <StudentSearch
          value={query}
          onChange={setQuery}
          onClear={() => setQuery('')}
          placeholder="Search schools"
          label="Search schools"
          testID="classes-school-search"
        />
      </View>
      <View className="py-1">
        {loading ? <LoadingState /> : null}
        {!loading && !visible.length ? (
          <Text className="px-4 py-3 text-[14px] text-slate-500">No school matches “{query}”.</Text>
        ) : null}
        {visible.map((s) => {
          const active = s.id === selected;
          return (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              accessibilityLabel={`Classes of ${s.name}`}
              accessibilityState={{ selected: active, disabled: locked && !active }}
              disabled={locked && !active}
              onPress={() => onPick(s.id)}
              className={cn(
                'mx-2 h-14 flex-row items-center gap-3 rounded-[10px] px-2',
                active ? 'bg-slate-100' : 'hover:bg-slate-50',
                locked && !active && 'opacity-50',
              )}
            >
              <Logo logo={s.logo} name={s.name} size={32} />
              <Text
                weight={active ? 'semibold' : 'medium'}
                numberOfLines={1}
                className="min-w-0 flex-1 text-[14px]"
              >
                {s.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

/** Grade chips grouped by band; tap to add/remove, band button toggles the whole band. */
function ClassPicker({
  rows,
  counts,
  onChange,
  wide,
}: {
  rows: readonly SchoolClass[];
  counts: StudentCounts;
  onChange: (rows: SchoolClass[]) => void;
  wide: boolean;
}) {
  const has = (c: number) => rows.some((r) => r.class === c);
  return (
    <Card
      title="Classes"
      sub="Tap a class to turn it on or off. Locked classes have students this year."
      flush
    >
      <View>
        {CLASS_BANDS.map((band, bi) => {
          const all = band.classes.every(has);
          const on = band.classes.filter(has).length;
          return (
            <View
              key={band.id}
              className={cn(
                'gap-3 px-5 py-4',
                wide && 'flex-row',
                bi > 0 && 'border-t border-slate-100',
              )}
            >
              <View
                style={wide ? { width: 144 } : undefined}
                className={cn('gap-0.5', wide ? 'pt-1' : 'flex-row items-center justify-between')}
              >
                <View>
                  <Text weight="semibold" className="text-[14px]">
                    {band.label}
                  </Text>
                  <Text tabular className="text-[13px] text-slate-500">
                    {`${on} of ${band.classes.length} on`}
                  </Text>
                </View>
                <Button
                  variant="ghost"
                  size="sm"
                  label={all ? 'Remove all' : 'Add all'}
                  onPress={() => onChange(setBand(rows, band.classes, !all, counts))}
                  testID={`classes-band-${band.id}`}
                />
              </View>
              <View style={{ flex: 1 }} className="flex-row flex-wrap content-start gap-2">
                {band.classes.map((c) => {
                  const on = has(c);
                  const students = studentsInClass(counts, c);
                  const locked = on && students > 0;
                  return (
                    <Pressable
                      key={c}
                      accessibilityRole="checkbox"
                      accessibilityLabel={classLabel(c)}
                      accessibilityState={{ checked: on, disabled: locked }}
                      aria-checked={on}
                      accessibilityHint={
                        locked ? `${plural(students, 'student')} this year` : undefined
                      }
                      disabled={locked}
                      onPress={() =>
                        onChange(on ? rows.filter((r) => r.class !== c) : addClass(rows, c))
                      }
                      className={cn(
                        'h-10 flex-row items-center gap-1.5 rounded-[10px] border px-3.5',
                        on
                          ? 'border-slate-900 bg-slate-900'
                          : 'border-slate-300 bg-white hover:bg-slate-50',
                      )}
                      testID={`classes-toggle-${c}`}
                    >
                      {on ? (
                        <Icon
                          icon={locked ? Lock : Check}
                          size={14}
                          rawColor={locked ? '#cbd5e1' : '#ffffff'}
                        />
                      ) : null}
                      <Text
                        weight="semibold"
                        className={cn('text-[14px]', on ? 'text-white' : 'text-slate-600')}
                      >
                        {classLabel(c)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/** One row per class: editable section chips, quick presets and "copy to all classes". */
function SectionsCard({
  rows,
  counts,
  errors,
  onSections,
  onCopyAll,
}: {
  rows: readonly SchoolClass[];
  counts: StudentCounts;
  errors: Record<number, string>;
  onSections: (cls: number, sections: string[]) => void;
  onCopyAll: (sections: string[]) => void;
}) {
  if (!rows.length) {
    return (
      <EmptyState
        icon={Layers}
        title="No classes yet"
        message="Add the classes this school teaches above."
      />
    );
  }
  return (
    <Card
      flush
      title="Sections"
      sub="Leave a class without sections when all its students study together. Sections with students are locked."
    >
      {rows.map((r, i) => {
        const students = studentsInClass(counts, r.class);
        // Students without a section: adding sections would orphan them (the server refuses).
        const unsectioned = (counts.get(r.class)?.[''] ?? 0) > 0;
        const label = classLabel(r.class);
        const preset = (n: number) => {
          const keep = r.sections.filter((s) => sectionLocked(counts, r.class, s));
          const next = letterSections(n);
          return [...next, ...keep.filter((k) => !next.includes(k.toUpperCase()))];
        };
        return (
          <View
            key={r.class}
            className={cn('gap-3 px-5 py-4', i > 0 && 'border-t border-slate-100')}
            testID={`classes-row-${r.class}`}
          >
            <View className="flex-row items-center justify-between gap-2">
              <View className="min-w-0 flex-1">
                <Text weight="semibold" className="text-[14px]">
                  {label}
                </Text>
                <Text tabular className="text-[13px] text-slate-500">
                  {r.sections.length
                    ? plural(r.sections.length, 'section')
                    : 'No sections, all students together'}
                  {students ? ` · ${plural(students, 'student')} this year` : ''}
                </Text>
              </View>
              <RowMenu
                title={label}
                items={[
                  ...[2, 3, 4].map((n) => ({
                    icon: Layers,
                    label: `Sections ${letterSections(n).join(', ')}`,
                    onPress: () => onSections(r.class, preset(n)),
                    disabled: unsectioned,
                  })),
                  {
                    icon: XIcon,
                    label: 'No sections',
                    onPress: () => onSections(r.class, preset(0)),
                    disabled: r.sections.some((s) => sectionLocked(counts, r.class, s)),
                  },
                  {
                    icon: Copy,
                    label: 'Use these sections for every class',
                    onPress: () => onCopyAll(r.sections.map((s) => s.trim())),
                  },
                ]}
                testID={`classes-menu-${r.class}`}
              />
            </View>
            <View className="flex-row flex-wrap items-center gap-2">
              {r.sections.map((s, k) => {
                const locked = sectionLocked(counts, r.class, s);
                const n = counts.get(r.class)?.[s.trim()] ?? 0;
                if (locked) {
                  return (
                    <View
                      key={k}
                      accessibilityLabel={`Section ${s}, ${plural(n, 'student')}, locked`}
                      className="h-9 w-32 flex-row items-center justify-between rounded-[10px] border border-slate-200 bg-slate-50 px-3"
                    >
                      <Text size="sm" weight="medium" numberOfLines={1}>
                        {s}
                      </Text>
                      <View className="flex-row items-center gap-1">
                        <Icon icon={Lock} size={12} color="mutedForeground" />
                        <Text size="xs" color="mutedForeground" tabular>
                          {n}
                        </Text>
                      </View>
                    </View>
                  );
                }
                return (
                  <View key={k} className="w-32">
                    <Input
                      size="sm"
                      value={s}
                      accessibilityLabel={`${label} section ${k + 1}`}
                      autoCapitalize="characters"
                      stateIcon={false}
                      onChangeText={(v) =>
                        onSections(
                          r.class,
                          r.sections.map((x, m) => (m === k ? v : x)),
                        )
                      }
                      trailing={
                        <ActionButton
                          icon={XIcon}
                          label={`Remove section ${s}`}
                          tone="red"
                          onPress={() =>
                            onSections(
                              r.class,
                              r.sections.filter((_, m) => m !== k),
                            )
                          }
                        />
                      }
                    />
                  </View>
                );
              })}
              <Button
                variant="ghost"
                size="sm"
                icon={Plus}
                label="Add section"
                disabled={unsectioned || r.sections.length >= 26}
                onPress={() => onSections(r.class, [...r.sections, nextSection(r.sections)])}
                testID={`classes-add-section-${r.class}`}
              />
            </View>
            {unsectioned ? (
              <Text size="xs" color="mutedForeground">
                Students this year have no section, so sections can be added next year.
              </Text>
            ) : null}
            {errors[i] ? <FieldError message={errors[i] ?? ''} /> : null}
          </View>
        );
      })}
    </Card>
  );
}
