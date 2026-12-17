import { prisma } from '../../config/prisma.js';
import { asSuperAdmin } from '../../test/http-test.js';
import {
  MISSING_ID,
  denied,
  describeHttp,
  find,
  run,
  setupWorld,
  teardownWorld,
} from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';

describeHttp('exams (http)', () => {
  let w: World;
  let typeId = 0;
  beforeAll(async () => {
    w = await setupWorld();
    // an exam type assigned to school A only
    await asSuperAdmin(async () => {
      const type = await prisma.exam_types.create({
        data: { name: `HTTP Spec Exam ${w.fx.a.schoolId}` },
      });
      typeId = type.id;
      await prisma.school_exam_types.create({
        data: { school_id: w.fx.a.schoolId, exam_type_id: type.id },
      });
    });
  });
  afterAll(async () => {
    await asSuperAdmin(async () => {
      await prisma.exams.deleteMany({ where: { exam_type_id: typeId } });
      await prisma.exam_types.deleteMany({ where: { id: typeId } }); // cascades the assignment
    });
    await teardownWorld(w);
  });

  const valid = () => ({
    exam_type_id: typeId,
    exam_year: 2095,
    levels: [6, 7],
    start_date: '2095-06-01',
    end_date: '2095-06-10',
    result_date: '2095-06-30',
  });

  test('roles: list is public, writes are admin only, own school only', async () => {
    await run(w, [
      { method: 'get', path: '/api/exams', expect: 200 },
      ...denied('post', '/api/exams', ['adminA'], { exams: [valid()] }),
      ...denied('patch', '/api/exams/1', ['adminA'], { levels: [6] }),
      ...denied('patch', '/api/exams/1/visibility', ['adminA'], { visible: true }),
      ...denied('delete', '/api/exams/1'),
      ...denied('get', '/api/exams/overview?year=2095&date=2095-06-05'),
      ...denied('get', '/api/exams/upload-url?filename=a.pdf&contentType=application/pdf'),
      ...denied('put', '/api/exams/1/routine', ['adminA'], { key: 'x' }),
      ...denied('delete', '/api/exams/1/routine'),
    ]);
  });

  test('validation: bodies, unknown fields, bad ids, foreign keys', async () => {
    await run(w, [
      { method: 'post', path: '/api/exams', as: 'adminA', body: {}, expect: 400 },
      { method: 'post', path: '/api/exams', as: 'adminA', body: { exams: [] }, expect: 400 },
      {
        method: 'post',
        path: '/api/exams',
        as: 'adminA',
        body: { exams: [{ ...valid(), levels: [] }] },
        expect: 400,
      },
      // a type that is not assigned to this school
      {
        method: 'post',
        path: '/api/exams',
        as: 'adminA',
        body: { exams: [{ ...valid(), exam_type_id: MISSING_ID }] },
        expect: 400,
      },
      { method: 'patch', path: '/api/exams/abc', as: 'adminA', body: {}, expect: 400 },
      {
        method: 'patch',
        path: '/api/exams/1/visibility',
        as: 'adminA',
        body: { visible: 'yes' },
        expect: 400,
      },
      { method: 'put', path: '/api/exams/1/routine', as: 'adminA', body: {}, expect: 400 },
      {
        method: 'put',
        path: '/api/exams/1/routine',
        as: 'adminA',
        body: (c) => ({ key: `${c.schoolB}/exam_routines/a.pdf` }),
        expect: 403,
      },
      {
        method: 'get',
        path: '/api/exams/upload-url?filename=a.pdf',
        as: 'adminA',
        expect: 400,
      },
    ]);
  });

  test('lifecycle: create, list, update, routine, publish, isolation, delete, 404', async () => {
    await run(w, [
      {
        method: 'post',
        path: '/api/exams',
        as: 'adminA',
        body: () => ({ exams: [valid()] }),
        expect: 201,
        save: (b, c) => (c.exam = find(b.data, (o) => o.exam_year === 2095)?.id),
        check: (b) =>
          expect(find(b.data, (o) => o.exam_year === 2095)).toMatchObject({
            levels: [6, 7],
            visible: false,
          }),
      },
      // same type + year again
      {
        method: 'post',
        path: '/api/exams',
        as: 'adminA',
        body: () => ({ exams: [valid()] }),
        expect: 400,
      },
      {
        method: 'get',
        path: '/api/exams',
        expect: 200,
        check: (b, c) => expect(find(b.data, (o) => o.id === c.exam)).toBeDefined(),
      },
      {
        method: 'get',
        path: '/api/exams',
        as: 'adminB',
        host: 'b',
        expect: 200,
        check: (b, c) => expect(find(b.data, (o) => o.id === c.exam)).toBeUndefined(),
      },
      // the exams page in one call: all exams + progress (once started) + result files of the year
      {
        method: 'get',
        path: '/api/exams/overview?year=2095&date=2095-06-05',
        as: 'adminA',
        expect: 200,
        check: (b, c) => {
          expect(find(b.data.exams, (o) => o.id === c.exam)).toBeDefined();
          expect(b.data.progress.find((p: any) => p.examId === c.exam)).toMatchObject({
            marks: 0,
            classes: [
              { class: 6, students: 0, complete: 0 },
              { class: 7, students: 0, complete: 0 },
            ],
          });
          expect(b.data.resultFiles).toEqual([]);
        },
      },
      // before the exam starts there is no progress to show
      {
        method: 'get',
        path: '/api/exams/overview?year=2095&date=2095-05-01',
        as: 'adminA',
        expect: 200,
        check: (b) => expect(b.data.progress).toEqual([]),
      },
      { method: 'get', path: '/api/exams/overview?year=2095', as: 'adminA', expect: 400 },
      {
        method: 'get',
        path: '/api/exams/overview?year=2095&date=05-06-2095',
        as: 'adminA',
        expect: 400,
      },
      {
        method: 'get',
        path: '/api/exams/overview?year=2095&date=2095-06-05',
        as: 'adminB',
        host: 'b',
        expect: 200,
        check: (b, c) => {
          expect(find(b.data.exams, (o) => o.id === c.exam)).toBeUndefined();
          expect(b.data.progress).toEqual([]);
        },
      },
      {
        method: 'patch',
        path: (c) => `/api/exams/${c.exam}`,
        as: 'adminA',
        body: { levels: [6], return_date: '2095-07-05' },
        expect: 200,
        check: (b) => expect(b.data).toMatchObject({ levels: [6], return_date: '2095-07-05' }),
      },
      {
        method: 'patch',
        path: (c) => `/api/exams/${c.exam}`,
        as: 'adminB',
        host: 'b',
        body: { levels: [7] },
        expect: 404,
      },
      {
        method: 'patch',
        path: (c) => `/api/exams/${c.exam}/visibility`,
        as: 'adminB',
        host: 'b',
        body: { visible: true },
        expect: 404,
      },
      {
        method: 'put',
        path: (c) => `/api/exams/${c.exam}/routine`,
        as: 'adminA',
        body: (c) => ({ key: `${c.schoolA}/exam_routines/spec.pdf` }),
        expect: 200,
        check: (b, c) => expect(b.data.routine).toBe(`${c.schoolA}/exam_routines/spec.pdf`),
      },
      {
        method: 'delete',
        path: (c) => `/api/exams/${c.exam}/routine`,
        as: 'adminA',
        expect: 200,
        check: (b) => expect(b.data.routine).toBeNull(),
      },
      {
        method: 'delete',
        path: (c) => `/api/exams/${c.exam}/routine`,
        as: 'adminA',
        expect: 400,
      },
      {
        method: 'patch',
        path: (c) => `/api/exams/${c.exam}/visibility`,
        as: 'adminA',
        body: { visible: false },
        expect: 200,
        check: (b) => expect(b.data).toMatchObject({ queued: 0, exam: { visible: false } }),
      },
      { method: 'patch', path: `/api/exams/${MISSING_ID}`, as: 'adminA', body: {}, expect: 404 },
      {
        method: 'delete',
        path: (c) => `/api/exams/${c.exam}`,
        as: 'adminB',
        host: 'b',
        expect: 404,
      },
      { method: 'delete', path: (c) => `/api/exams/${c.exam}`, as: 'adminA', expect: 200 },
      { method: 'delete', path: (c) => `/api/exams/${c.exam}`, as: 'adminA', expect: 404 },
    ]);
  });
});
