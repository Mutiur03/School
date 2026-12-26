/**
 * Classes and sections (mockup "Super admin panel redesign 2"). Pick a school on top (or arrive
 * with ?school=); each class it runs is a row with its sections and a switch, under its band.
 * Bands the school doesn't use sit at the end with Turn on. Classes and sections with students
 * this year are locked, because the server refuses to drop them. Edits stay local until Save in
 * the bottom bar, which replaces the whole list (PUT /api/platform/schools/:id/classes, checked
 * with schoolClassesSchema first).
 */
import { classLabel, schoolClassesSchema, type SchoolClass } from '@school/shared-schemas';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { ActionButton } from '@/components/ui/ActionButton';
import { Button } from '@/components/ui/Button';
import { FieldError } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Building2, Copy, Layers, Lock, Plus, XIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { RowMenu } from '@/components/ui/RowMenu';
import { Select } from '@/components/ui/Select';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { Card, Logo } from '@/features/platform/kit';
import { LinkText, PlatformPage, SaveBar } from '@/features/platform/look';
import { useBackToSchool, usePlatformKey, usePlatformSchools } from '@/features/platform/ui';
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
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import type { PlatformSchoolClass } from '@/lib/api/school-classes';
import { cn } from '@/lib/utils';
import { useLeaveGuard } from '@/navigation/LeaveGuard';
import { usePlatformApi } from '@/session/ApiProvider';

const NONE: PlatformSchoolClass[] = [];

export default function PlatformClassesScreen() {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const router = useRouter();
  const back = useBackToSchool();
  const phone = useBreakpoint() === 'mobile';
  const schoolsQ = usePlatformSchools();
  const schools = useMemo(() => schoolsQ.data ?? [], [schoolsQ.data]);
  const params = useLocalSearchParams<{ school?: string }>();
  const schoolId = Number(params.school) || schools[0]?.id || null;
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
  // Kept with its school, so it can never be saved to another one.
  const [edits, setEdits] = useState<{ school: number; rows: SchoolClass[] } | null>(null);
  const draft = edits && edits.school === schoolId ? edits.rows : null;
  const [errors, setErrors] = useState<Record<number, string>>({});
  const rows: SchoolClass[] = draft ?? saved;
  const dirty = draft !== null;
  const changes = useMemo(() => (draft ? changeSummary(saved, draft) : []), [saved, draft]);
  useLeaveGuard(dirty, {
    title: 'Leave without saving?',
    message: 'Your class and section changes have not been saved.',
  });

  const edit = (next: SchoolClass[]) => {
    if (schoolId !== null) setEdits({ school: schoolId, rows: next });
    setErrors({});
  };
  const discard = () => {
    setEdits(null);
    setErrors({});
  };
  const setSections = (cls: number, sections: string[]) =>
    edit(rows.map((r) => (r.class === cls ? { ...r, sections } : r)));

  const save = useAdminMutation({
    mutationFn: (body: SchoolClass[]) => platform.saveSchoolClasses(schoolId!, body),
    invalidate: [['platform', 'school-classes', schoolId]],
    success: school ? `Classes saved for ${school.name}` : 'Classes saved',
    failure: 'Failed to save classes',
    onSuccess: () => setEdits(null),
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
    discard();
    router.setParams({ school: String(id) });
  };

  const sectionCount = rows.reduce((n, r) => n + r.sections.length, 0);
  const studentTotal = saved.reduce((n, c) => n + studentsInClass(counts, c.class), 0);

  /** The class with the most sections is the pattern for the others. */
  const pattern = rows.reduce<SchoolClass | null>(
    (best, r) => (r.sections.length > (best?.sections.length ?? 0) ? r : best),
    null,
  );
  const sameSections = pattern
    ? () =>
        edit(
          copySectionsToAll(
            rows,
            pattern.sections.map((x) => x.trim()),
            counts,
          ),
        )
    : undefined;
  const summary = q.data
    ? `${plural(rows.length, 'class', 'classes')} · ${plural(sectionCount, 'section')} · ${plural(studentTotal, 'student')} this year`
    : '';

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
        <ClassesCard
          rows={rows}
          counts={counts}
          errors={errors}
          onChange={edit}
          onSections={setSections}
        />
        <Text className="text-[14px] leading-5 text-slate-500">
          A class or section with students this year can't be turned off. Leave a class without
          sections when all its students study together.
        </Text>
      </>
    );

  return (
    <PlatformPage
      title="Classes and sections"
      sub={school?.name}
      back={back}
      onRefresh={dirty ? undefined : () => void q.refetch()}
      refreshing={q.isRefetching}
      dockFooter
      footer={
        dirty ? (
          <SaveBar
            testID="classes-bar"
            text={
              changes.length
                ? `${plural(changes.length, 'unsaved change')}${
                    phone
                      ? ''
                      : `: ${changes.slice(0, 3).join(' · ')}${changes.length > 3 ? ` · +${changes.length - 3} more` : ''}`
                  }`
                : 'Unsaved changes'
            }
          >
            <Button variant="outline" label="Discard" onPress={discard} disabled={save.isPending} />
            <Button
              label={save.isPending ? 'Saving…' : 'Save changes'}
              onPress={submit}
              disabled={save.isPending}
              testID="classes-save"
            />
          </SaveBar>
        ) : undefined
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
      ) : (
        <>
          <View className={cn('gap-3', !phone && 'flex-row flex-wrap items-center')}>
            <View className={cn('flex-row items-center gap-3', !phone && 'w-[380px]')}>
              {school ? <Logo logo={school.logo} name={school.name} size={40} /> : null}
              <View className="min-w-0 flex-1">
                <Select
                  label="School"
                  value={schoolId}
                  placeholder={schoolsQ.isPending ? 'Loading…' : 'Choose a school'}
                  options={schools.map((x) => ({ value: x.id, label: x.name }))}
                  onChange={pickSchool}
                  disabled={dirty}
                  testID="classes-school"
                />
              </View>
            </View>
            <Text
              tabular
              className={cn('text-[14px] leading-5 text-slate-500', !phone && 'min-w-0 flex-1')}
            >
              {dirty ? 'Save or discard your changes to switch school.' : summary}
            </Text>
            {q.data && rows.length > 1 ? (
              <Button
                variant="outline"
                icon={Copy}
                label="Same sections for every class"
                disabled={!sameSections}
                onPress={() => sameSections?.()}
                testID="classes-same-sections"
              />
            ) : null}
          </View>
          {editor}
        </>
      )}
    </PlatformPage>
  );
}

/** Slate-100 line over a group of rows. */
function BandHead({ label, right }: { label: string; right?: ReactNode }) {
  return (
    <View className="min-h-10 flex-row items-center justify-between gap-3 border-b border-slate-200 bg-slate-100 px-5">
      <Text
        weight="semibold"
        accessibilityRole="header"
        className="text-[13px] leading-5 text-slate-600"
      >
        {label}
      </Text>
      {right}
    </View>
  );
}

function ClassesCard({
  rows,
  counts,
  errors,
  onChange,
  onSections,
}: {
  rows: readonly SchoolClass[];
  counts: StudentCounts;
  errors: Record<number, string>;
  onChange: (rows: SchoolClass[]) => void;
  onSections: (cls: number, sections: string[]) => void;
}) {
  const has = (c: number) => rows.some((r) => r.class === c);
  const used = CLASS_BANDS.filter((b) => b.classes.some(has));
  const unused = CLASS_BANDS.filter((b) => !b.classes.some(has));
  return (
    <Card flush testID="classes-card">
      {used.map((band) => {
        const on = band.classes.filter(has).length;
        const all = on === band.classes.length;
        // Only offered when it would turn off the whole band.
        const free = band.classes.every((c) => !studentsInClass(counts, c));
        return (
          <View key={band.id}>
            <BandHead
              label={band.label}
              right={
                <View className="flex-row items-center gap-4">
                  {!all || free ? (
                    <LinkText
                      label={all ? 'Turn all off' : 'Turn all on'}
                      accessibilityLabel={`${all ? 'Turn all off' : 'Turn all on'}, ${band.label}`}
                      onPress={() => onChange(setBand(rows, band.classes, !all, counts))}
                      testID={`classes-band-${band.id}`}
                    />
                  ) : null}
                  <Text weight="semibold" tabular className="text-[13px] leading-5 text-slate-600">
                    {`${on} of ${band.classes.length} on`}
                  </Text>
                </View>
              }
            />
            {band.classes.map((c) => {
              const i = rows.findIndex((r) => r.class === c);
              return (
                <ClassRow
                  key={c}
                  cls={c}
                  row={rows[i]}
                  counts={counts}
                  error={i < 0 ? undefined : errors[i]}
                  onToggle={(next) =>
                    onChange(next ? addClass(rows, c) : rows.filter((r) => r.class !== c))
                  }
                  onSections={(sections) => onSections(c, sections)}
                />
              );
            })}
          </View>
        );
      })}
      {unused.length ? (
        <>
          <BandHead label={used.length ? 'Not used by this school' : 'No classes yet'} />
          {unused.map((band) => (
            <View
              key={band.id}
              className="min-h-14 flex-row items-center gap-3 border-b border-slate-100 px-5 py-2"
            >
              <View className="min-w-0 flex-1 flex-row flex-wrap items-baseline gap-x-2">
                <Text weight="semibold" className="text-[15px]">
                  {band.label}
                </Text>
                <Text className="text-[14px] text-slate-500">
                  {band.classes.length > 3
                    ? `${classLabel(band.classes[0]!)} to ${classLabel(band.classes.at(-1)!)}`
                    : band.classes.map((c) => classLabel(c)).join(', ')}
                </Text>
              </View>
              <Button
                variant="outline"
                label="Turn on"
                accessibilityLabel={`Turn on ${band.label}`}
                onPress={() => onChange(setBand(rows, band.classes, true, counts))}
                testID={`classes-band-${band.id}`}
              />
            </View>
          ))}
        </>
      ) : null}
    </Card>
  );
}

/** One class: name and students, its sections, and the switch that turns it on or off. */
function ClassRow({
  cls,
  row,
  counts,
  error,
  onToggle,
  onSections,
}: {
  cls: number;
  /** Undefined when the class is off. */
  row: SchoolClass | undefined;
  counts: StudentCounts;
  error?: string;
  onToggle: (on: boolean) => void;
  onSections: (sections: string[]) => void;
}) {
  const wide = useMinWidth('lg');
  const label = classLabel(cls);
  const students = studentsInClass(counts, cls);
  const sections = row?.sections ?? [];
  const locked = !!row && students > 0;
  // Students without a section: adding sections would orphan them (the server refuses).
  const unsectioned = (counts.get(cls)?.[''] ?? 0) > 0;
  const preset = (n: number) => {
    const keep = sections.filter((s) => sectionLocked(counts, cls, s));
    const next = letterSections(n);
    return [...next, ...keep.filter((k) => !next.includes(k.toUpperCase()))];
  };
  const name = (
    <View style={wide ? { width: 150 } : { flex: 1 }}>
      <Text weight="semibold" className={cn('text-[15px] leading-5', !row && 'text-slate-500')}>
        {label}
      </Text>
      <Text tabular className="text-[13px] leading-[18px] text-slate-500">
        {row ? (students ? plural(students, 'student') : 'No students yet') : 'Off'}
      </Text>
    </View>
  );
  const controls = (
    <View className="flex-row items-center gap-3">
      {locked && wide ? (
        <View className="flex-row items-center gap-1.5">
          <Icon icon={Lock} size={14} rawColor="#64748b" />
          <Text className="text-[13px] text-slate-500">Has students</Text>
        </View>
      ) : null}
      {row ? (
        <RowMenu
          title={label}
          items={[
            ...[2, 3, 4].map((n) => ({
              icon: Layers,
              label: `Sections ${letterSections(n).join(', ')}`,
              onPress: () => onSections(preset(n)),
              disabled: unsectioned,
            })),
            {
              icon: XIcon,
              label: 'No sections',
              onPress: () => onSections(preset(0)),
              disabled: sections.some((s) => sectionLocked(counts, cls, s)),
            },
          ]}
          testID={`classes-menu-${cls}`}
        />
      ) : null}
      <Switch
        value={!!row}
        disabled={locked}
        accessibilityLabel={locked ? `${label}, has students this year` : label}
        onChange={onToggle}
        testID={`classes-toggle-${cls}`}
      />
    </View>
  );
  const chips = row ? (
    <View className="flex-row flex-wrap items-center gap-2">
      {sections.map((s, k) =>
        sectionLocked(counts, cls, s) ? (
          <View
            key={k}
            accessibilityLabel={`Section ${s}, ${plural(counts.get(cls)?.[s.trim()] ?? 0, 'student')}, locked`}
            className="h-9 flex-row items-center gap-2 rounded-[10px] border border-slate-300 bg-white px-3"
          >
            <Text weight="semibold" className="text-[14px]">
              {s}
            </Text>
            <Text tabular className="text-[14px] text-slate-500">
              {counts.get(cls)?.[s.trim()] ?? 0}
            </Text>
          </View>
        ) : (
          <View key={k} className="w-28">
            <Input
              size="sm"
              value={s}
              accessibilityLabel={`${label} section ${k + 1}`}
              autoCapitalize="characters"
              stateIcon={false}
              onChangeText={(v) => onSections(sections.map((x, m) => (m === k ? v : x)))}
              trailing={
                <ActionButton
                  icon={XIcon}
                  label={`Remove section ${s}`}
                  tone="red"
                  onPress={() => onSections(sections.filter((_, m) => m !== k))}
                />
              }
            />
          </View>
        ),
      )}
      {unsectioned ? (
        <Text className="text-[13px] leading-[18px] text-slate-500">
          Students this year have no section, so sections can be added next year.
        </Text>
      ) : (
        <LinkText
          icon={Plus}
          label="Section"
          accessibilityLabel={`Add a section to ${label}`}
          disabled={sections.length >= 26}
          onPress={() => onSections([...sections, nextSection(sections)])}
          testID={`classes-add-section-${cls}`}
        />
      )}
    </View>
  ) : null;
  return (
    <View
      testID={`classes-row-${cls}`}
      className={cn('gap-2.5 border-b border-slate-100 py-3', wide ? 'px-5' : 'px-4')}
    >
      <View className="flex-row items-center gap-4">
        {name}
        {wide ? <View className="min-w-0 flex-1">{chips}</View> : null}
        {controls}
      </View>
      {wide ? null : chips}
      {error ? <FieldError message={error} /> : null}
    </View>
  );
}
