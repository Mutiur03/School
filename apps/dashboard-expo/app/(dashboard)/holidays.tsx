/**
 * Holidays (holidays and events mockup, Dec 18): title + Year, "12 holidays · 33 school days off
 * in 2026", Copy to next year (when it has none yet) and Add holiday; stats (Holidays, School days
 * off plus the weekly off days, Upcoming with what is on now or next, Moon dates).
 * - laptop: the inline weekly off day editor and a large calendar on the left; the month's
 *   holidays and school days on the right; then "All holidays in 2026" grouped by month.
 * - tablet: weekly off days card, calendar, then the holiday list.
 * - phone: the same with compact rows and a floating Add holiday button.
 * A year with no holidays shows an empty card offering to copy last year's.
 * Moon dates are holidays whose date depends on the moon sighting (is_optional).
 * Live data: GET/POST/PATCH/DELETE /api/holidays, GET/PATCH /api/school (weekly off days).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Fab } from '@/components/ui/Fab';
import { Copy, Plus } from '@/components/ui/icons';
import { RowMenu } from '@/components/ui/RowMenu';
import { Select } from '@/components/ui/Select';
import { Stat, StatStrip } from '@/components/ui/StatStrip';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/Toast';
import { plural } from '@/features/admin/errors';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { CopyHolidays, EmptyYear } from '@/features/holidays/CopyHolidays';
import { HolidayCalendar } from '@/features/holidays/HolidayCalendar';
import { HolidayForm } from '@/features/holidays/HolidayForm';
import { AllHolidays } from '@/features/holidays/HolidayList';
import { MonthHolidays, SchoolDays } from '@/features/holidays/MonthPanel';
import { WeeklyOffDaysCard, WeeklyOffDaysEditor } from '@/features/holidays/WeeklyOffDays';
import {
  inYear,
  nextYearDates,
  nowOrNext,
  offDaysInYear,
  offDaysPlural,
  shortDay,
  todayYmd,
  yearOptions,
  yearSchoolDaysOff,
} from '@/features/holidays/model';
import { useWeeklyOffDays } from '@/features/school/weekly-off';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import type { Holiday, HolidayInput } from '@/lib/api';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';

const startsIn = (list: readonly Holiday[], year: number) =>
  list
    .filter((h) => h.start_date.startsWith(`${year}-`))
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

export default function HolidaysScreen() {
  const { holidays } = useApi();
  const { resolution } = useTenant();
  const qc = useQueryClient();
  const toast = useToast();
  const { days: offDays } = useWeeklyOffDays();
  const today = todayYmd();
  const laptop = useMinWidth('lg');
  const phone = useBreakpoint() === 'mobile';
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth());
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Holiday | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Holiday | null>(null);
  const [copyFrom, setCopyFrom] = useState<number | null>(null);
  const [copying, setCopying] = useState(false);

  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'holidays'),
    queryFn: ({ signal }) => holidays.list(signal),
    staleTime: 60_000,
  });
  const all = useMemo(() => q.data ?? [], [q.data]);
  const list = useMemo(() => inYear(all, year), [all, year]);
  const offInYear = offDaysInYear(year, offDays);
  const schoolOff = yearSchoolDaysOff(list, year, offDays);
  const upcoming = list.filter((h) => (h.end_date || h.start_date) >= today).length;
  const moon = list.filter((h) => h.is_optional).length;
  const next = nowOrNext(list, today);
  const canCopyNext = startsIn(all, year).length > 0 && startsIn(all, year + 1).length === 0;
  const canCopyPrev = startsIn(all, year - 1).length > 0;
  const copyList = useMemo(
    () => (copyFrom === null ? [] : startsIn(all, copyFrom)),
    [all, copyFrom],
  );

  const close = () => {
    setFormOpen(false);
    setEditing(null);
  };
  const save = useAdminMutation({
    mutationFn: (v: { id: number | null; input: HolidayInput }) =>
      v.id ? holidays.update(v.id, v.input) : holidays.create(v.input),
    invalidate: [['holidays']],
    success: () => (editing ? 'Holiday updated' : 'Holiday added'),
    failure: editing ? 'Error updating holiday' : 'Error adding holiday',
    onSuccess: close,
  });
  const remove = useAdminMutation({
    mutationFn: (id: number) => holidays.remove(id),
    invalidate: [['holidays']],
    success: 'Holiday deleted',
    failure: 'Error deleting holiday',
    onSuccess: () => setDeleteTarget(null),
  });

  const openAdd = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (h: Holiday) => {
    setEditing(h);
    setFormOpen(true);
  };
  const askDelete = (h: Holiday) => {
    close();
    setDeleteTarget(h);
  };

  // One POST per ticked holiday; no new endpoint.
  const copy = async (picked: Holiday[]) => {
    const from = copyFrom ?? year;
    setCopying(true);
    let done = 0;
    try {
      for (const h of picked) {
        await holidays.create({
          title: h.title,
          ...nextYearDates(h),
          description: h.description ?? '',
          is_optional: h.is_optional,
        });
        done++;
      }
      toast.success(`${plural(done, 'holiday')} copied to ${from + 1}`);
      setYear(from + 1);
      setCopyFrom(null);
    } catch (e) {
      toast.error(
        `Copied ${done} of ${picked.length}. ${e instanceof Error ? e.message : 'Try again.'}`,
      );
    } finally {
      setCopying(false);
      void qc.invalidateQueries({ queryKey: privateQueryKey(resolution.tenantKey, 'holidays') });
    }
  };

  const calendar = (
    <HolidayCalendar
      holidays={all}
      year={year}
      month={month}
      today={today}
      offDays={offDays}
      large={laptop}
      onMonth={(y, m) => {
        setYear(y);
        setMonth(m);
      }}
      onEdit={openEdit}
    />
  );
  const empty = !q.isPending && !q.isError && list.length === 0;

  const headerActions = phone ? (
    canCopyNext ? (
      <RowMenu
        title="Holidays"
        items={[{ icon: Copy, label: `Copy to ${year + 1}`, onPress: () => setCopyFrom(year) }]}
      />
    ) : undefined
  ) : (
    <View className="flex-row flex-wrap gap-2">
      {canCopyNext ? (
        <Button
          variant="outline"
          label={`Copy to ${year + 1}`}
          icon={Copy}
          onPress={() => setCopyFrom(year)}
          testID="copy-next-year"
        />
      ) : null}
      <Button label="Add holiday" icon={Plus} onPress={openAdd} testID="add-holiday" />
    </View>
  );

  return (
    <View className="flex-1">
      <PageLayout
        title="Holidays"
        titleAccessory={
          <Select
            label="Year"
            testID="holiday-year"
            value={year}
            onChange={setYear}
            options={yearOptions(all, new Date().getFullYear()).map((y) => ({
              value: y,
              label: String(y),
            }))}
          />
        }
        description={
          q.isPending
            ? 'Loading…'
            : empty
              ? `No holidays in ${year} yet`
              : `${plural(list.length, 'holiday')} · ${plural(schoolOff, 'school day')} off in ${year}`
        }
        actions={headerActions}
        onRefresh={() => void q.refetch()}
        refreshing={q.isRefetching}
      >
        {q.isError && !q.data ? (
          <ErrorState
            title="Couldn't load holidays"
            message={q.error.message}
            onRetry={() => void q.refetch()}
          />
        ) : empty ? (
          <EmptyYear
            year={year}
            canCopy={canCopyPrev}
            onCopy={() => setCopyFrom(year - 1)}
            onAdd={openAdd}
          />
        ) : (
          <>
            <StatStrip>
              <Stat label="Holidays" value={list.length} />
              <Stat
                label="School days off"
                value={schoolOff}
                sub={offDays.length ? `plus ${offInYear} ${offDaysPlural(offDays)}` : undefined}
              />
              <Stat
                label="Upcoming"
                value={upcoming}
                dot="bg-emerald-500"
                sub={
                  next
                    ? next.now
                      ? `${next.holiday.title} is on now`
                      : `Next: ${next.holiday.title}, ${shortDay(next.holiday.start_date)}`
                    : undefined
                }
              />
              <Stat
                label="Moon dates"
                value={moon}
                dot="bg-amber-500"
                sub={moon ? 'Check when announced' : undefined}
              />
            </StatStrip>
            {laptop ? (
              <View className="flex-row items-start gap-6">
                <View className="min-w-0 gap-4" style={{ flex: 2 }}>
                  <WeeklyOffDaysEditor />
                  {calendar}
                </View>
                <View className="min-w-0 gap-4" style={{ flex: 1 }}>
                  <MonthHolidays
                    holidays={all}
                    year={year}
                    month={month}
                    current={today.startsWith(`${year}-${String(month + 1).padStart(2, '0')}`)}
                    today={today}
                    offDays={offDays}
                    onEdit={openEdit}
                    onDelete={askDelete}
                  />
                  <SchoolDays holidays={all} year={year} month={month} offDays={offDays} />
                </View>
              </View>
            ) : (
              <>
                <WeeklyOffDaysCard />
                {calendar}
              </>
            )}
            <AllHolidays
              year={year}
              holidays={list}
              today={today}
              offDays={offDays}
              compact={phone}
              loading={q.isPending}
              onEdit={openEdit}
              onDelete={askDelete}
            />
            {phone ? <View className="h-16" /> : null}
          </>
        )}

        <HolidayForm
          open={formOpen}
          editing={editing}
          year={year}
          offDays={offDays}
          busy={save.isPending}
          onClose={close}
          onSave={(input) => save.mutate({ id: editing?.id ?? null, input })}
          onDelete={askDelete}
        />

        <CopyHolidays
          open={copyFrom !== null}
          from={copyFrom ?? year}
          holidays={copyList}
          busy={copying}
          onClose={() => setCopyFrom(null)}
          onCopy={(picked) => void copy(picked)}
        />

        <ConfirmDialog
          open={deleteTarget !== null}
          onClose={() => setDeleteTarget(null)}
          busy={remove.isPending}
          onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
          confirmLabel="Delete holiday"
          message={`Delete "${deleteTarget?.title ?? 'this holiday'}"? This cannot be undone.`}
        />
      </PageLayout>
      {phone && !empty ? <Fab label="Add holiday" onPress={openAdd} testID="add-holiday" /> : null}
    </View>
  );
}
