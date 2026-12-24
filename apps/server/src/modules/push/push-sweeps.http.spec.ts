import { randomUUID } from 'node:crypto';
import { prisma } from '../../config/prisma.js';
import { asSuperAdmin } from '../../test/http-test.js';
import { describeHttp, setupWorld, teardownWorld } from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';
import { schoolDay } from '../../utils/school-day.js';
import { AbsencePushService } from './absence-push.service.js';
import { ResultPushService } from './result-push.service.js';

/** The queries behind the results and absences notifications, on a real database under RLS. */
describeHttp('push sweeps', () => {
  let w: World;
  let studentId = 0;
  let schoolId = 0;
  let sent: { school: number; message: any }[] = [];
  // Every student has one phone; Firebase is not called.
  const push: any = {
    schoolIsOpen: async () => true,
    devices: async () => [{ id: 1, token: 't', user_role: 'student', user_id: studentId }],
    send: async (school: number, phones: object[], message: any) =>
      sent.push({ school, message: typeof message === 'function' ? message(phones[0]) : message }),
  };
  const mine = () => sent.filter((s) => s.school === schoolId).map((s) => s.message);

  beforeAll(async () => {
    w = await setupWorld();
    schoolId = w.fx.a.schoolId;
    studentId = w.fx.a.student.id;
  });
  beforeEach(() => {
    sent = [];
  });
  afterAll(async () => {
    await teardownWorld(w);
  });

  test('an absence of today goes out once, ten minutes after it was marked', async () => {
    const sweep = new AbsencePushService(prisma, push, { enabled: true } as any);
    const marked = new Date();
    const row = await asSuperAdmin(
      async () =>
        await prisma.attendence.create({
          data: {
            school_id: schoolId,
            student_id: studentId,
            date: schoolDay(marked),
            status: 'absent',
            absent_at: marked,
          },
        }),
    );
    await sweep.run(new Date(marked.getTime() + 60_000));
    expect(mine()).toEqual([]);

    // The day of `now` decides what is today, so near midnight the later sweeps find nothing.
    const later = new Date(marked.getTime() + 11 * 60_000);
    if (schoolDay(later) === schoolDay(marked)) {
      await sweep.run(later);
      await sweep.run(later);
      expect(mine()).toEqual([expect.objectContaining({ url: '/student/attendance' })]);
    }
    await asSuperAdmin(async () => await prisma.attendence.deleteMany({ where: { id: row.id } }));
  });

  test('a published exam goes out once, to a student with marks in it', async () => {
    const sweep = new ResultPushService(prisma, push, { enabled: true } as any);
    const [year, cls] = [2031, 8];
    const made = await asSuperAdmin(async () => {
      const type = await prisma.exam_types.create({ data: { name: `Push ${randomUUID()}` } });
      const exam = await prisma.exams.create({
        data: {
          school_id: schoolId,
          exam_type_id: type.id,
          exam_name: 'Push Exam',
          exam_year: year,
          levels: [cls],
          start_date: `${year}-01-01`,
          end_date: `${year}-01-10`,
          result_date: `${year}-01-20`,
          visible: true,
          published_at: new Date(),
        },
      });
      const subject = await prisma.subjects.create({
        data: { school_id: schoolId, name: 'Push Subject', class: cls, year, full_mark: 100 },
      });
      const enrollment = await prisma.student_enrollments.create({
        data: {
          school_id: schoolId,
          student_id: studentId,
          class: cls,
          year,
          section: 'A',
          roll: 1,
        },
      });
      await prisma.marks.create({
        data: {
          school_id: schoolId,
          exam_id: exam.id,
          enrollment_id: enrollment.id,
          subject_id: subject.id,
          marks: 70,
        },
      });
      return { type, exam, subject, enrollment };
    });

    await sweep.run();
    await sweep.run();
    expect(mine()).toEqual([
      expect.objectContaining({
        title: 'Push Exam results are out',
        url: `/student/results/Push%20Exam?year=${year}`,
      }),
    ]);

    await asSuperAdmin(async () => {
      await prisma.marks.deleteMany({ where: { exam_id: made.exam.id } });
      await prisma.exams.deleteMany({ where: { id: made.exam.id } });
      await prisma.student_enrollments.deleteMany({ where: { id: made.enrollment.id } });
      await prisma.subjects.deleteMany({ where: { id: made.subject.id } });
      await prisma.exam_types.deleteMany({ where: { id: made.type.id } });
    });
  });
});
