import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { prisma } from '../../config/prisma.js';
import { asSuperAdmin } from '../../test/http-test.js';
import { denied, describeHttp, run, setupWorld, teardownWorld } from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';
import { signAccessToken } from '../auth/auth-tokens.js';

const PATH = '/api/push-devices/current';
const TOKEN = `push-http-spec-${randomUUID()}`;

describeHttp('push devices', () => {
  let w: World;

  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await asSuperAdmin(
      async () => await prisma.push_devices.deleteMany({ where: { token: { contains: TOKEN } } }),
    );
    await teardownWorld(w);
  });

  /** A student's phone at school A or B, signed in with its own session family. */
  const phone = (school: 'a' | 'b', sid: string = randomUUID()) => {
    const { host, schoolId, student } = w.fx[school];
    const access = signAccessToken({ id: student.id, role: 'student', sch: schoolId, sid } as any);
    const as = (req: request.Test) =>
      req.set('x-tenant-host', host).set('authorization', `Bearer ${access}`);
    return {
      sid,
      put: (body: object) => as(request(w.app).put(PATH)).send(body),
      remove: () => as(request(w.app).delete(PATH)),
    };
  };
  const rows = () =>
    asSuperAdmin(
      async () =>
        await prisma.push_devices.findMany({
          where: { token: { contains: TOKEN } },
          select: { token: true, off_kinds: true, family_id: true, school_id: true },
        }),
    );

  test('any signed-in school user, on their own school; a sign-in and a token are needed', async () => {
    const allow: ('adminA' | 'teacherA' | 'studentA')[] = ['adminA', 'teacherA', 'studentA'];
    await run(w, [
      ...denied('put', PATH, allow, { token: TOKEN }),
      ...denied('delete', PATH, allow),
      { method: 'put', path: PATH, as: 'studentA', body: {}, expect: 400 },
      // The fixture's tokens carry no session.
      { method: 'put', path: PATH, as: 'studentA', body: { token: TOKEN }, expect: 400 },
    ]);
  });

  test('a phone registers, changes its choices and token, moves school, and turns off', async () => {
    const a = phone('a');
    await a.put({ token: TOKEN }).expect(200);
    await a.put({ token: `${TOKEN}-new`, off: ['notices'] }).expect(200);
    expect(await rows()).toEqual([
      {
        token: `${TOKEN}-new`,
        off_kinds: ['notices'],
        family_id: a.sid,
        school_id: w.fx.a.schoolId,
      },
    ]);

    // The same phone, now signed in to another school.
    const b = phone('b');
    await b.put({ token: `${TOKEN}-new` }).expect(200);
    expect(await rows()).toMatchObject([{ family_id: b.sid, school_id: w.fx.b.schoolId }]);

    await a.remove().expect(200); // not its row any more
    expect(await rows()).toHaveLength(1);
    await b.remove().expect(200);
    expect(await rows()).toEqual([]);
  });
});
