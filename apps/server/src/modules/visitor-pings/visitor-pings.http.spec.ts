import type { Server } from 'node:http';
import { closeApp, createApp } from '../../bootstrap.js';
import { registry } from '../../common/metrics.js';
import { prisma } from '../../config/prisma.js';
import { redis } from '../../config/redis.js';
import { runWithRlsContext } from '../../config/rlsContextStore.js';

// HTTP contract for POST /api/visitor-pings (no login; school from the host; nothing stored).
let server: Server;
let base = '';
let host = '';
let schoolId = 0;
const ID = 'a'.repeat(32);

beforeAll(async () => {
  const app = await createApp();
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  const school = await runWithRlsContext(
    { isSuperAdmin: true },
    async () => await prisma.school.findFirst({ where: { subdomain: { not: null } } }),
  );
  if (!school) throw new Error('need a seeded school with a subdomain');
  schoolId = school.id;
  host = `${school.subdomain}.localhost`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await closeApp();
  await prisma.$disconnect();
  redis.disconnect();
});

const ping = (body: unknown, tenant = host) =>
  fetch(`${base}/api/visitor-pings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-tenant-host': tenant },
    body: JSON.stringify(body),
  });

test('rejects a bad id, extra fields and an unknown school', async () => {
  expect((await ping({ id: 'nope' })).status).toBe(400);
  expect((await ping({ id: ID, name: 'x' })).status).toBe(400);
  expect((await ping({ id: ID }, 'no-such-school.localhost')).status).toBe(404);
});

test('two pings from one tab are one visitor in the metrics', async () => {
  const res = await ping({ id: ID });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ success: true, data: { next_ms: 60_000 } });
  await ping({ id: ID });
  expect(await registry.metrics()).toMatch(
    new RegExp(`live_visitors\\{school_id="${schoolId}",school="[^"]+"\\} 1\\n`),
  );
});
