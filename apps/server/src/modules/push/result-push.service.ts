import { Inject, Injectable } from '@nestjs/common';
import { runWithRlsContext } from '@/config/rlsContextStore.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../common/prisma.module.js';
import { FcmClient } from './fcm.client.js';
import { PushService } from './push.service.js';
import { PushSweep } from './push-sweep.js';

/** Results published longer ago are never announced, e.g. after push was off for a while. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

type Exam = {
  id: number;
  exam_name: string;
  exam_year: number;
  levels: number[];
  school_id: number;
};

/** Tells students that an exam's results are out, once per exam. Never says a mark or a grade. */
@Injectable()
export class ResultPushService extends PushSweep<Exam> {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly push: PushService,
    fcm: FcmClient,
  ) {
    super(fcm);
  }

  protected due(now: Date): Promise<Exam[]> {
    return runWithRlsContext(
      { isSuperAdmin: true },
      async () =>
        await this.prisma.exams.findMany({
          where: {
            visible: true,
            pushed_at: null,
            published_at: { gt: new Date(now.getTime() - MAX_AGE_MS) },
          },
          select: { id: true, exam_name: true, exam_year: true, levels: true, school_id: true },
        }),
    );
  }

  protected announce(exam: Exam, now: Date) {
    const schoolId = exam.school_id;
    return runWithRlsContext({ schoolId, isSuperAdmin: false }, async () => {
      // Marked first: a crash halfway then misses some phones, but nobody hears twice.
      const { count } = await this.prisma.exams.updateMany({
        where: { id: exam.id, school_id: schoolId, visible: true, pushed_at: null },
        data: { pushed_at: now },
      });
      if (count === 0 || !(await this.push.schoolIsOpen(schoolId))) return;

      const devices = await this.push.devices(schoolId, ['student'], 'results');
      if (!devices.length) return;
      // Students of the exam's classes that year who have marks in it: the ones with a result to see.
      const sat = await this.prisma.student_enrollments.findMany({
        where: {
          school_id: schoolId,
          year: exam.exam_year,
          class: { in: exam.levels },
          student_id: { in: devices.map((d) => d.user_id) },
          marks: { some: { exam_id: exam.id } },
        },
        select: { student_id: true },
      });
      const students = new Set(sat.map((e) => e.student_id));
      const phones = devices.filter((d) => students.has(d.user_id));
      if (!phones.length) return;
      await this.push.send(schoolId, phones, {
        title: `${exam.exam_name} results are out`,
        body: 'Tap to see your result.',
        url: `/student/results/${encodeURIComponent(exam.exam_name)}?year=${exam.exam_year}`,
        tag: `exam-${exam.id}`,
      });
    });
  }
}
