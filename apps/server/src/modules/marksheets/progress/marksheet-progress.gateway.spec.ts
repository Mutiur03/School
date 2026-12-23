import { jest } from '@jest/globals';
import { WebSocket } from 'ws';
import type Redis from 'ioredis';
import type { MarksheetJobsService } from '../jobs/marksheet-jobs.service.js';
import type { TenantResolver } from '../../../common/tenant.resolver.js';
import { MarksheetProgressGateway } from './marksheet-progress.gateway.js';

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
    sessionProgressCounts: jest.fn(async () => ({ done: 43, total: 414 })),
  };
  const gw = new MarksheetProgressGateway(
    redis,
    {} as TenantResolver,
    jobs as unknown as MarksheetJobsService,
    { snapshot: jest.fn(async () => ({ items: [], unread: 0 })) } as any,
  );
  gw.onModuleInit();
  // Auth is covered by its own path; here the socket is already bound to SCHOOL.
  jest
    .spyOn(gw as any, 'authenticate')
    .mockResolvedValue({ schoolId: SCHOOL, role: 'admin', id: 1 });
  const client = { readyState: WebSocket.OPEN, send: jest.fn(), close: jest.fn() };
  const signal = (what: object = { examId: EXAM }) =>
    onMessage('marksheet:progress', JSON.stringify({ schoolId: SCHOOL, ...what }));
  return { gw, jobs, client: client as unknown as WebSocket & typeof client, signal };
}

describe('MarksheetProgressGateway', () => {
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

  it('pushes full-year counts on the year topic only', async () => {
    const { gw, jobs, client, signal } = setup();
    gw.handleConnection(client, { url: '/', headers: {} } as any);
    await gw.subscribe(client, { topic: 'marksheet-year:2026' });
    expect(client.send).toHaveBeenLastCalledWith(
      JSON.stringify({
        event: 'progress',
        data: { topic: 'marksheet-year:2026', year: 2026, done: 43, total: 414 },
      }),
    );
    expect(jobs.sessionProgressCounts).toHaveBeenCalledWith(SCHOOL, 2026);

    signal(); // an exam job: nobody watches that exam
    signal({ year: 2025 });
    await jest.advanceTimersByTimeAsync(300);
    expect(client.send).toHaveBeenCalledTimes(1);
    signal({ year: 2026 });
    await jest.advanceTimersByTimeAsync(300);
    expect(client.send).toHaveBeenCalledTimes(2);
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
});
