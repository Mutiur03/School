/**
 * The class picker's data, shared by Attendance and the running away check: recent classes on
 * this device (also the class a page opens on) and which classes already have attendance today.
 *
 * `onOpen` gets the class to open once the stored list has loaded: the most recent class, or the
 * last class number saved by an older version (its first section).
 */
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { useTenantStorage } from '@/tenant/useTenantStorage';
import type { ClassPickerData } from './ClassPickerParts';
import { isoDate, parseStoredClass } from './model';
import {
  classKey,
  doneSummary,
  openingClass,
  parseRecent,
  pushRecent,
  serializeRecent,
  type PickedClass,
} from './picker';

/** Last class number picked (also read by Marks entry). */
export const CLASS_STORAGE = 'attendance-class';
/** Recent classes on this device, newest first (`["8|A","6|B"]`). */
export const RECENT_STORAGE = 'attendance-recent';

/** Query key of GET /api/attendance/today, so a save can mark its class done right away. */
export const todayQueryKey = (tenantKey: string, todayIso: string) =>
  privateQueryKey(tenantKey, 'attendance', 'today', todayIso);

export function useClassPicker(onOpen: (c: PickedClass) => void) {
  const { classes, sectionsOf } = useSchoolClasses();
  const storage = useTenantStorage();
  const { attendance } = useApi();
  const { resolution } = useTenant();
  const [recent, setRecent] = useState<PickedClass[]>([]);
  const open = useRef(onOpen);
  open.current = onOpen;

  useEffect(() => {
    let alive = true;
    void Promise.all([storage.get(CLASS_STORAGE), storage.get(RECENT_STORAGE)])
      .then(([last, rawRecent]) => {
        if (!alive) return;
        const list = parseRecent(rawRecent, classes, sectionsOf);
        setRecent(list);
        const first = openingClass(list, parseStoredClass(last, classes), sectionsOf);
        if (first) open.current(first);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [storage, classes, sectionsOf]);

  const remember = useCallback(
    (level: number, section: string) => {
      setRecent((prev) => {
        const next = pushRecent(prev, { level, section });
        void storage.set(RECENT_STORAGE, serializeRecent(next)).catch(() => {});
        return next;
      });
      void storage.set(CLASS_STORAGE, String(level)).catch(() => {});
    },
    [storage],
  );

  const now = new Date();
  const todayIso = isoDate(now.getFullYear(), now.getMonth(), now.getDate());
  const todayQ = useQuery({
    queryKey: todayQueryKey(resolution.tenantKey, todayIso),
    queryFn: ({ signal }) => attendance.today(signal),
    staleTime: 30_000,
  });
  const done = useMemo(
    () =>
      new Set(
        (todayQ.data?.classes ?? []).filter((c) => c.done).map((c) => classKey(c.level, c.section)),
      ),
    [todayQ.data],
  );
  const isDone = useCallback((l: number, s: string) => done.has(classKey(l, s)), [done]);
  const picker: ClassPickerData = useMemo(
    () => ({ recent, isDone, summary: doneSummary(classes, sectionsOf, isDone) }),
    [recent, isDone, classes, sectionsOf],
  );
  return { picker, remember };
}
