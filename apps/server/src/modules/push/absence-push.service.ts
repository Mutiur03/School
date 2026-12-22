import { Inject, Injectable } from '@nestjs/common';
import { runWithRlsContext } from '@/config/rlsContextStore.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { schoolDay } from '@/utils/school-day.js';
import { PRISMA } from '../../common/prisma.module.js';
import { FcmClient } from './fcm.client.js';
import { PushService } from './push.service.js';
import { PushSweep } from './push-sweep.js';

/** Time to correct a wrong mark before anyone hears about it. */
const WAIT_MS = 10 * 60 * 1000;

/** `id` is the school's. */
type School = { id: number };

/**
 * Tells a student that they were marked absent today, once a day, on the phones signed in as them.
 * Guardian SMS is separate and unchanged.
 */
@Injectable()
export class AbsencePushService extends PushSweep<School> {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly push: PushService,
    fcm: FcmClient,
  ) {
    super(fcm);
  }

  private where(now: Date) {
    return {
      date: schoolDay(now),
      status: 'absent',
      pushed_at: null,
      absent_at: { lte: new Date(now.getTime() - WAIT_MS) },
    };
  }

  /** Schools with someone to tell. */
  protected due(now: Date): Promise<School[]> {
    return runWithRlsContext({ isSuperAdmin: true }, async () => {
      const rows = await this.prisma.attendence.findMany({
        where: this.where(now),
        distinct: ['school_id'],
        select: { school_id: true },
      });
      return rows.map((r) => ({ id: r.school_id }));
    });
  }

  protected announce({ id: schoolId }: School, now: Date) {
    return runWithRlsContext({ schoolId, isSuperAdmin: false }, async () => {
      // Taken and marked in one step: a mark that was corrected meanwhile is left out, and nobody
      // hears twice.
      const absent = await this.prisma.attendence.updateManyAndReturn({
        where: { ...this.where(now), school_id: schoolId },
        data: { pushed_at: now },
        select: { student_id: true },
      });
      if (!absent.length || !(await this.push.schoolIsOpen(schoolId))) return;

      const ids = new Set(absent.map((a) => a.student_id));
      const devices = (await this.push.devices(schoolId, ['student'], 'absences')).filter((d) =>
        ids.has(d.user_id),
      );
      if (!devices.length) return;
      const students = await this.prisma.students.findMany({
        where: { school_id: schoolId, id: { in: devices.map((d) => d.user_id) } },
        select: { id: true, name: true },
      });
      const names = new Map(students.map((s) => [s.id, s.name]));
      const day = schoolDay(now);
      await this.push.send(
        schoolId,
        devices,
        (d) => ({
          title: `${names.get(d.user_id) ?? 'Student'} was marked absent today`,
          body: 'If this is wrong, tell the class teacher.',
          url: '/student/attendance',
          tag: `absent-${day}`,
        }),
        `absences ${day}`,
      );
    });
  }
}
