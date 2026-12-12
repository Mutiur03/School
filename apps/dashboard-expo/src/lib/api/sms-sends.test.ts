/**
 * SMS sends, top-up requests, the usage split and the Bangla settings: exact paths, methods and
 * bodies as the server's sms-sends / sms-topups / sms-settings controllers take them, defaults
 * for an older server, and no school id ever sent.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createApiClient } from './client';
import {
  createSmsApi,
  parseSmsSendDetail,
  parseSmsSendsPage,
  parseSmsSettings,
  parseUsageDay,
  settingsPatchBody,
} from './sms';

type Call = { url: string; method: string; body: unknown };

const ok = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ statusCode: status, success: true, message: 'ok', data }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

function harness(respond: (c: Call) => Response = () => ok(null)) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const b = init?.body;
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      body: typeof b === 'string' ? JSON.parse(b) : b,
    };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  const client = createApiClient({
    baseUrl: 'https://s.test',
    fetch: fetchImpl,
    auth: { getAccessToken: () => 'tok', refresh: async () => false, onSessionExpired: () => {} },
  });
  return { calls, api: createSmsApi(client) };
}

const path = (c: Call) => new URL(c.url).pathname;
const query = (c: Call) => Object.fromEntries(new URL(c.url).searchParams);
const noSchoolId = (calls: Call[]) => {
  for (const c of calls) {
    assert.equal(new URL(c.url).searchParams.has('school_id'), false);
    if (c.body && typeof c.body === 'object') assert.equal('school_id' in c.body, false);
  }
};

const send = {
  id: 9,
  category: 'attendance',
  title: 'Attendance, class 8 A',
  message: null,
  attendance_date: '2026-12-12',
  sent_by_role: 'teacher',
  sent_by_name: 'Rina',
  created_at: '2026-12-12T03:10:00.000Z',
  counts: { total: 40, sent: 38, failed: 2, pending: 0, texts: 76 },
};

describe('sms sends', () => {
  it('lists sends with the filters as query params, leaving out an empty date', async () => {
    const h = harness(() => ok({ items: [send], page: 2, limit: 20, total: 41 }));
    const page = await h.api.sends({
      category: 'all',
      status: 'failed',
      date: '',
      page: 2,
      limit: 20,
    });
    assert.equal(path(h.calls[0]!), '/api/sms/sends');
    assert.deepEqual(query(h.calls[0]!), {
      category: 'all',
      status: 'failed',
      page: '2',
      limit: '20',
    });
    assert.equal(page.total, 41);
    assert.deepEqual(page.items[0]?.counts, send.counts);
    await h.api.sends({ category: 'bulk', status: 'all', date: '2026-12-12', page: 1, limit: 20 });
    assert.equal(query(h.calls[1]!).date, '2026-12-12');
    noSchoolId(h.calls);
  });

  it('reads one send, failed texts included, and retries its failed texts', async () => {
    const h = harness((c) =>
      c.method === 'POST'
        ? ok({ retried: 2, successful: 1, failed: 1, skipped: 0 })
        : ok({
            ...send,
            logs: [
              {
                id: 1,
                phone_number: '01700000000',
                message: 'm',
                status: 'failed',
                error_reason: 'Invalid number',
                retry_count: 1,
                sms_count: 2,
                student: { id: 4, name: 'Mim', login_id: '26100045' },
              },
            ],
          }),
    );
    const d = await h.api.send(9);
    assert.equal(d.logs[0]?.status, 'failed');
    assert.equal(d.logs[0]?.student?.login_id, '26100045');
    assert.deepEqual(await h.api.retrySend(9), { retried: 2, successful: 1, failed: 1 });
    assert.deepEqual(
      h.calls.map((c) => [c.method, path(c)]),
      [
        ['GET', '/api/sms/sends/9'],
        ['POST', '/api/sms/sends/9/retries'],
      ],
    );
    noSchoolId(h.calls);
  });

  it('parsing is defensive: unknown kinds, missing counts, provider statuses', () => {
    const page = parseSmsSendsPage({ items: [{ id: 1, category: 'password_reset' }, 'x'] });
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0]?.category, 'bulk');
    assert.deepEqual(page.items[0]?.counts, { total: 0, sent: 0, failed: 0, pending: 0, texts: 0 });
    assert.throws(() => parseSmsSendsPage({}));
    const d = parseSmsSendDetail({ id: 1, logs: [{ id: 2, status: 'delivered' }] });
    assert.equal(d.logs[0]?.status, 'sent');
    assert.equal(d.logs[0]?.student, null);
  });
});

describe('sms top-up requests', () => {
  it("lists this school's requests and asks for more, with a note only when given", async () => {
    const row = { id: 3, amount: 500, status: 'pending', note: null, created_at: '2026-12-12' };
    const h = harness((c) => (c.method === 'POST' ? ok(row, 201) : ok([row])));
    const list = await h.api.topups();
    assert.equal(list[0]?.status, 'pending');
    await h.api.requestTopup(500, '  ');
    await h.api.requestTopup(1000, ' exam week ');
    assert.equal(path(h.calls[0]!), '/api/sms/topup-requests');
    assert.deepEqual(h.calls[1]?.body, { amount: 500 });
    assert.deepEqual(h.calls[2]?.body, { amount: 1000, note: 'exam week' });
    noSchoolId(h.calls);
  });
});

describe('sms usage and language', () => {
  it('usage keeps the split, and an older server reads as all "other"', () => {
    assert.deepEqual(
      parseUsageDay({ date: '2026-12-12', count: 9, attendance: 6, notices: 2, other: 1 }),
      { date: '2026-12-12', count: 9, attendance: 6, notices: 2, other: 1 },
    );
    assert.deepEqual(parseUsageDay({ date: '2026-12-12', count: 9 }), {
      date: '2026-12-12',
      count: 9,
      attendance: 0,
      notices: 0,
      other: 9,
    });
  });

  it('settings carry the language and Bangla texts; empty Bangla texts are not sent', () => {
    const s = parseSmsSettings({
      present_template: 'P {student_name}',
      absent_template: 'A {student_name}',
      run_awayed_template: 'R {student_name}',
      language: 'bn',
      absent_template_bn: 'অ {student_name}',
    });
    assert.equal(s.language, 'bn');
    assert.equal(parseSmsSettings({ language: 'fr' }).language, 'en');
    const body = settingsPatchBody(s, []);
    assert.equal(body.language, 'bn');
    assert.equal('absent_template_bn' in body, true);
    assert.equal('present_template_bn' in body, false);
  });
});
