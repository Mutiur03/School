/** Data and links of the teacher home. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { CLASS_STORAGE, RECENT_STORAGE, todayQueryKey } from '@/features/attendance/useClassPicker';
import { parseRecent, pushRecent, serializeRecent } from '@/features/attendance/picker';
import { scopeRoster } from '@/features/marks/entry';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { sessionUserId, useApi, useSession } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { useTenantStorage } from '@/tenant/useTenantStorage';
import { parseTeacherLevels } from '../scope';
import {
  currentExam,
  marksFilters,
  marksProgress,
  resultsFilters,
  type HomeClass,
  type TeacherHome,
} from './model';

const orNull = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

/**
 * The teacher home from the endpoints the other pages use, kept as one result so it can be shown
 * again without a connection. Only today's attendance is required; a part that fails is left out.
 * Lists other pages also read are written under those pages' keys.
 */
export function useTeacherHome(today: string) {
  const { attendance, exams, subjects, marks, holidays, events, notices } = useApi();
  const session = useSession();
  const { resolution } = useTenant();
  const queryClient = useQueryClient();
  const tenant = resolution.tenantKey;
  const user = session.user;
  return useQuery({
    queryKey: privateQueryKey(tenant, 'teacher', sessionUserId(session) ?? 'anon', 'home'),
    enabled: !!user,
    // Back from Attendance or Marks entry: the cards must show what was just saved.
    refetchOnMount: 'always',
    // Read by the requests that start after an await (see lib/live).
    meta: { reads: ['marks', 'students', 'student_enrollments', 'attendence'] },
    queryFn: async ({ signal }): Promise<TeacherHome> => {
      const year = Number(today.slice(0, 4));
      const mine = parseTeacherLevels(user).filter((l) => l.year === year);
      const levels = [...new Set(mine.map((l) => l.cls))];
      const shared = <T>(name: string[], load: () => Promise<T>) =>
        orNull(
          queryClient.fetchQuery({
            queryKey: privateQueryKey(tenant, ...name),
            queryFn: load,
            staleTime: 0,
          }),
        );

      const [day, examList, subjectList, holidayList, eventList, noticeList] = await Promise.all([
        attendance.today(signal),
        shared(['exams'], () => exams.list()),
        levels.length ? shared(['subjects'], () => subjects.list()) : null,
        orNull(holidays.list(signal)),
        orNull(events.list(signal)),
        shared(['notices', 'teacher'], () => notices.list()),
      ]);
      queryClient.setQueryData(todayQueryKey(tenant, today), day);

      const perLevel = new Map(
        await Promise.all(
          levels.map(async (cls) => {
            const exam = currentExam(examList ?? [], year, cls, today);
            const [roster, rows] = await Promise.all([
              orNull(marks.roster({ cls, year }, signal)),
              exam ? orNull(marks.classMarks({ cls, year, exam: exam.exam_name }, signal)) : null,
            ]);
            return [cls, { exam, roster, rows }] as const;
          }),
        ),
      );
      const classes = await Promise.all(
        mine.map(async ({ cls, section }): Promise<HomeClass> => {
          const done = day.classes.some((c) => c.level === cls && c.section === section && c.done);
          const stats = done
            ? await orNull(attendance.stats({ year, level: cls, section, date: today }, signal))
            : null;
          const { exam, roster, rows } = perLevel.get(cls)!;
          const students = roster && scopeRoster(roster, { section, group: '' });
          return {
            cls,
            section,
            students: students ? students.length : null,
            done,
            stats,
            marks:
              exam && students && rows && subjectList
                ? marksProgress({ exam, cls, year, subjects: subjectList, students, rows })
                : null,
          };
        }),
      );
      return {
        date: today,
        classes,
        // Only what the page shows is kept.
        holidays: (holidayList ?? [])
          .filter((h) => h.end_date >= today)
          .map(({ id, title, start_date, end_date, is_optional }) => ({
            id,
            title,
            start_date,
            end_date,
            is_optional,
          })),
        exams: (examList ?? [])
          .filter((e) => e.end_date >= today || e.result_date >= today)
          .map(({ id, exam_name, levels: ls, start_date, end_date, result_date, visible }) => ({
            id,
            exam_name,
            levels: ls,
            start_date,
            end_date,
            result_date,
            visible,
          })),
        events: (eventList ?? [])
          .filter((e) => e.date >= today)
          .map(({ id, title, date, location }) => ({ id, title, date, location })),
        notices: (noticeList ?? [])
          .slice(0, 30)
          .map(({ id, title, created_at }) => ({ id, title, created_at })),
      };
    },
  });
}

export type ClassPage = 'attendance' | 'runningAway' | 'marks' | 'results' | 'students';

export const CLASS_PAGE_HREF = {
  attendance: '/teacher/attendance',
  runningAway: '/teacher/attendance-double',
  marks: '/teacher/marks',
  results: '/teacher/results',
  students: '/teacher/students',
} as const satisfies Record<ClassPage, string>;

/**
 * Opens a shared page on one class. Attendance, Running Away, Marks entry and Results reopen on
 * the class last used on this device, so that is set first (as Exams does for Marks entry).
 */
export function useOpenClass(year: number) {
  const storage = useTenantStorage();
  const navigate = useGuardedNavigate();
  const { classes, sectionsOf } = useSchoolClasses();
  return useCallback(
    async (page: ClassPage, c: HomeClass) => {
      const href = CLASS_PAGE_HREF[page];
      if (page === 'students') {
        navigate(`${href}?cls=${c.cls}&section=${encodeURIComponent(c.section)}`);
        return;
      }
      try {
        if (page === 'marks' && c.marks) {
          await storage.set('marks-entry-filters', marksFilters(c, c.marks));
        } else if (page === 'results') {
          const saved = await storage.get('class-results-filters');
          await storage.set('class-results-filters', resultsFilters(c, year, saved));
        } else if (page === 'attendance' || page === 'runningAway') {
          const recent = parseRecent(await storage.get(RECENT_STORAGE), classes, sectionsOf);
          const next = pushRecent(recent, { level: c.cls, section: c.section });
          await storage.set(RECENT_STORAGE, serializeRecent(next));
          await storage.set(CLASS_STORAGE, String(c.cls));
        }
      } catch {
        // The page then opens on the class it had before.
      }
      navigate(href);
    },
    [storage, navigate, classes, sectionsOf, year],
  );
}
