import { jest } from '@jest/globals';
import { WebSocket } from 'ws';
import type Redis from 'ioredis';
import { liveConnections, liveUsers } from '../../common/metrics.js';
import type { TenantResolver } from '../../common/tenant.resolver.js';
import type { MarksheetJobsService } from '../marksheets/jobs/marksheet-jobs.service.js';
import type { LiveChangesService } from './live-changes.service.js';
import { LiveGateway } from './live.gateway.js';

const SCHOOL = 7;
const EXAM = 12;
const TOPIC = `marksheet:${EXAM}`;
const counts = { students: { done: 1, total: 4 }, bundles: { done: 0, total: 1 } };

function setup() {
  let onMessage: (channel: string, raw: string) => void = () => undefined;
  const subscriber = {
    on: jest.fn((_evt: string, fn: any) => (onMessage = fn)),
    subscribe: jest.fn(async () => 1),
    quit: jest.fn(async () => 'OK'),
  };
  const redis = { duplicate: jest.fn(() => subscriber) } as unknown as Redis;
  const jobs = {
    progressCounts: jest.fn(async () => counts),
  };
  const changes = {
    ages: jest.fn(() => ({ marks: 40 })),
    coveredMs: jest.fn(() => 9_000),
  } as unknown as LiveChangesService;
  const gw = new LiveGateway(
    redis,
    {} as TenantResolver,
    jobs as unknown as MarksheetJobsService,
    { snapshot: jest.fn(async () => ({ items: [], unread: 0 })) } as any,
    changes,
  );
  gw.onModuleInit();
  // Auth is covered by its own path; here the socket is already bound to SCHOOL.
  jest
    .spyOn(gw as any, 'authenticate')
    .mockResolvedValue({ schoolId: SCHOOL, role: 'admin', id: 1 });
  const client = { readyState: WebSocket.OPEN, send: jest.fn(), close: jest.fn() };
  const signal = (what: object = { examId: EXAM }) =>
    onMessage('marksheet:progress', JSON.stringify({ schoolId: SCHOOL, ...what }));
  return { gw, jobs, changes, client: client as unknown as WebSocket & typeof client, signal };
}

describe('LiveGateway', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('sends a snapshot on subscribe, then one absolute re-read per burst of signals', async () => {
    const { gw, jobs, client, signal } = setup();
    gw.handleConnection(client, { url: '/api/live?token=x', headers: {} } as any);
    await gw.subscribe(client, { topic: TOPIC });
    expect(client.send).toHaveBeenLastCalledWith(
      JSON.stringify({
        event: 'progress',
        data: { topic: TOPIC, examId: EXAM, ...counts.students, bundles: counts.bundles },
      }),
    );
    expect(jobs.progressCounts).toHaveBeenCalledWith(SCHOOL, EXAM);

    // 402 finished jobs in a burst: one extra DB read, not 402.
    jobs.progressCounts.mockClear();
    for (let i = 0; i < 402; i++) signal();
    await jest.advanceTimersByTimeAsync(300);
    expect(jobs.progressCounts).toHaveBeenCalledTimes(1);
    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it('counts online users once per person, and only logged-in sockets', async () => {
    const { gw } = setup();
    const connect = async (who: object | null) => {
      const c = { readyState: WebSocket.OPEN, send: jest.fn(), close: jest.fn() } as any;
      (gw as any).authenticate.mockResolvedValueOnce(who);
      gw.handleConnection(c, { url: '/', headers: {} } as any);
      await jest.advanceTimersByTimeAsync(0);
      return c;
    };
    const read = async (g: typeof liveUsers) =>
      Object.fromEntries((await g.get()).values.map((v) => [v.labels.role, v.value]));

    const admin = { schoolId: SCHOOL, role: 'admin', id: 1 };
    const tab1 = await connect(admin);
    const tab2 = await connect(admin);
    await connect({ ...admin, schoolId: SCHOOL + 1 });
    await connect({ ...admin, role: 'teacher' });
    await connect(null);
    expect(await read(liveUsers)).toMatchObject({ admin: 2, teacher: 1 });
    expect(await read(liveConnections)).toMatchObject({ admin: 3, teacher: 1 });

    gw.handleDisconnect(tab1);
    expect(await read(liveUsers)).toMatchObject({ admin: 2, teacher: 1 });
    gw.handleDisconnect(tab2);
    expect(await read(liveUsers)).toMatchObject({ admin: 1, teacher: 1 });
  });

  it('rejects topics it does not know', async () => {
    const { gw, jobs, client } = setup();
    gw.handleConnection(client, { url: '/', headers: {} } as any);
    await gw.subscribe(client, { topic: 'nope:1' });
    await gw.subscribe(client, { topic: 'marksheet:1; drop' });
    expect(jobs.progressCounts).not.toHaveBeenCalled();
    expect(client.send).not.toHaveBeenCalled();
  });

  it('reads nothing when no client watches the exam, and drops the socket on bad auth', async () => {
    const { gw, jobs, signal } = setup();
    signal();
    await jest.advanceTimersByTimeAsync(300);
    expect(jobs.progressCounts).not.toHaveBeenCalled();

    const bad = { readyState: WebSocket.OPEN, send: jest.fn(), close: jest.fn() } as any;
    (gw as any).authenticate.mockResolvedValueOnce(null);
    gw.handleConnection(bad, { url: '/', headers: {} } as any);
    await Promise.resolve();
    await Promise.resolve();
    expect(bad.close).toHaveBeenCalledWith(4401, 'Unauthorized');
  });

  describe('changes topic', () => {
    const open = async (gw: LiveGateway, who: object, topic = 'changes') => {
      const c = { readyState: WebSocket.OPEN, send: jest.fn<(frame: string) => void>() };
      (gw as any).authenticate.mockResolvedValueOnce(who);
      gw.handleConnection(c as unknown as WebSocket, { url: '/', headers: {} } as any);
      await gw.subscribe(c as unknown as WebSocket, { topic });
      return { frames: () => c.send.mock.calls.map(([raw]) => JSON.parse(raw)) };
    };
    const student = (schoolId: number) => ({ schoolId, role: 'student', id: 5 });
    const superAdmin = { schoolId: null, role: 'super_admin', id: 1 };

    it('starts with what changed recently and how far back that is complete', async () => {
      const { gw, changes } = setup();
      const c = await open(gw, student(SCHOOL));
      expect(changes.ages).toHaveBeenCalledWith(SCHOOL);
      expect(c.frames()).toEqual([
        { event: 'ready', data: { topic: 'changes', changes: { marks: 40 }, covered: 9_000 } },
      ]);
    });

    it('merges a burst into one frame, for that school and the platform only', async () => {
      const { gw, changes } = setup();
      const mine = await open(gw, student(SCHOOL));
      const other = await open(gw, student(SCHOOL + 1));
      const platform = await open(gw, superAdmin);
      for (let i = 0; i < 50; i++) changes.onChange({ schoolId: SCHOOL, table: 'marks' });
      changes.onChange({ schoolId: SCHOOL, table: 'exams' });
      await jest.advanceTimersByTimeAsync(500);
      const frame = {
        event: 'changed',
        data: { topic: 'changes', changes: { marks: 500, exams: 500 } },
      };
      expect(mine.frames().slice(1)).toEqual([frame]);
      expect(platform.frames().slice(1)).toEqual([frame]);
      expect(other.frames()).toHaveLength(1);
    });

    it('sends a shared table and a resync to every school', async () => {
      const { gw, changes } = setup();
      const all = [await open(gw, student(SCHOOL)), await open(gw, student(SCHOOL + 1))];
      changes.onChange({ schoolId: null, table: 'exam_types' });
      await jest.advanceTimersByTimeAsync(500);
      changes.onResync();
      for (const c of all) {
        expect(
          c
            .frames()
            .slice(1)
            .map((f) => f.event),
        ).toEqual(['changed', 'resync']);
      }
    });

    it('keeps students and the platform off the staff topics', async () => {
      const { gw, jobs } = setup();
      for (const who of [student(SCHOOL), superAdmin]) {
        for (const topic of [TOPIC, 'notifications']) {
          expect((await open(gw, who, topic)).frames()).toEqual([]);
        }
      }
      expect(jobs.progressCounts).not.toHaveBeenCalled();
    });
  });
});
