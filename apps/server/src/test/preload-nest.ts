// @nestjs/throttler is CommonJS and requires ESM @nestjs/common. Jest's ESM loader only allows that
// once common has finished evaluating, so evaluate it (and @nestjs/core) before any spec's import graph links.
await import('@nestjs/common');
await import('@nestjs/core');

// Login and reset budgets live in Redis; each spec file starts with fresh ones, as a new app did.
// Only the test Redis db (REDIS_DB is set by http-global-setup.mjs).
const { default: Redis } = await import('ioredis');
const redis = new Redis({
  host: process.env.REDIS_HOST ?? '127.0.0.1',
  db: Number(process.env.REDIS_DB),
});
const budgets = (await Promise.all(['rl:*', 'login_fail:*'].map((p) => redis.keys(p)))).flat();
if (budgets.length) await redis.del(...budgets);
redis.disconnect();
export {};
