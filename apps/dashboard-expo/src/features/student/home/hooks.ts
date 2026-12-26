/** Data of the student home. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Exam } from '@/lib/api/exams';
import { useApi } from '@/session/ApiProvider';
import { useTenant } from '@/tenant/TenantProvider';
import { inMonth, sumDays } from '../attendance/model';
import { useMyId, useStudentKey } from '../hooks';
import {
  examSheetQuery,
  examSummary,
  orNoResult,
  sessionSheetQuery,
  sessionSummary,
} from '../results/summary';
import { publishedFor, type LatestResult, type StudentHome } from './model';

const orNull = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

/**
 * The student home from the endpoints the other pages use, kept as one result so it can be shown
 * again without a connection. Only the profile is required; a part that fails says so on its card.
 * Data other pages also read is written under those pages' keys.
 */
export function useStudentHome(today: string) {
  const { student, exams, holidays, events, marks, promotions } = useApi();
  const { resolution } = useTenant();
  const queryClient = useQueryClient();
  const key = useStudentKey();
  const id = useMyId();
  const tenant = resolution.tenantKey;
  return useQuery({
    queryKey: key('home'),
    enabled: id !== undefined,
    refetchOnMount: 'always',
    // Read by the result requests, which start after an await (see lib/live).
    meta: { reads: ['marks', 'exams', 'subjects', 'student_enrollments'] },
    queryFn: async ({ signal }): Promise<StudentHome> => {
      const year = Number(today.slice(0, 4));
      const month = Number(today.slice(5, 7)) - 1;
      const shared = <T>(name: unknown[], load: () => Promise<T>) =>
        queryClient.fetchQuery({ queryKey: key(...name), queryFn: load, staleTime: 0 });

      const [me, days, examList, holidayList, eventList, noticeList] = await Promise.all([
        shared(['profile', year], () => student.me(year)),
        orNull(shared(['attendance', year], () => student.attendance({ year }))),
        orNull(exams.list(signal)),
        orNull(shared(['holidays'], () => holidays.list())),
        orNull(events.list(signal)),
        orNull(shared(['notices'], () => student.notices())),
      ]);

      const summaryOf = async (e: Exam) => {
        const p = { studentId: me.id, year: e.exam_year, exam: e.exam_name };
        const api = { marks, promotions };
        return e.is_year_end
          ? sessionSummary(
              await queryClient.fetchQuery(sessionSheetQuery(api, tenant, p)).catch(orNoResult),
            )
          : examSummary(
              await queryClient.fetchQuery(examSheetQuery(api, tenant, p)).catch(orNoResult),
            );
      };
      // The newest published exam with marks for this student, whichever session it was in.
      const findLatest = async (): Promise<LatestResult | null | 'failed'> => {
        if (!examList) return 'failed';
        for (const e of publishedFor(examList, me.enrollments, year)) {
          const summary = await summaryOf(e);
          if (summary)
            return { exam: e.exam_name, year: e.exam_year, date: e.result_date, summary };
        }
        return null;
      };
      const latest = await findLatest().catch(() => 'failed' as const);

      return {
        date: today,
        me: {
          name: me.name,
          login_id: me.login_id,
          image: me.image,
          class: me.class,
          section: me.section,
          roll: me.roll,
          group: me.group,
        },
        attendance: days && {
          month: sumDays(inMonth(days.records, year, month)),
          today: days.records.find((r) => r.date === today)?.status ?? null,
        },
        latest,
        // Only what the page shows is kept.
        holidays: (holidayList ?? [])
          .filter((h) => h.end_date >= today)
          .map(({ id: hid, title, start_date, end_date, is_optional }) => ({
            id: hid,
            title,
            start_date,
            end_date,
            is_optional,
          })),
        exams: (examList ?? [])
          .filter(
            (e) => e.levels.includes(me.class) && (e.end_date >= today || e.result_date >= today),
          )
          .map((e) => ({
            id: e.id,
            exam_name: e.exam_name,
            levels: [me.class],
            start_date: e.start_date,
            end_date: e.end_date,
            result_date: e.result_date,
            visible: e.visible,
          })),
        events: (eventList ?? [])
          .filter((e) => e.date >= today)
          .map(({ id: eid, title, date, location }) => ({ id: eid, title, date, location })),
        notices:
          noticeList &&
          noticeList
            .slice(0, 30)
            .map(({ id: nid, title, created_at }) => ({ id: nid, title, created_at })),
      };
    },
  });
}
