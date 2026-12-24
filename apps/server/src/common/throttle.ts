import { Injectable, Logger, type ExecutionContext } from '@nestjs/common';
import type { NodeRequest as Request } from '@nestjs/platform-node';
import {
  Throttle,
  ThrottlerGuard,
  ThrottlerStorageService,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import type Redis from 'ioredis';
import { clientIpOf } from '@/modules/auth/client-info.js';

const dev = process.env.NODE_ENV === 'development';
const QUARTER_HOUR = 15 * 60 * 1000;

/**
 * Per-IP budgets. `global` applies to every route; the others only to routes that opt in with
 * `@Limit('name')` and are shared by every route using that name.
 */
export const LIMITS = {
  global: {
    limit: dev ? 5000 : 1000,
    ttl: 60 * 60 * 1000,
    message: 'Too many requests, please try again after an hour',
  },
  // Login and super-admin routes share one bucket.
  auth: {
    limit: dev ? 500 : 100,
    ttl: QUARTER_HOUR,
    message: 'Too many attempts, please try again after 15 minutes',
  },
  // Refresh is polled by the dashboard (token expiry, offline retry, multi-tab); keep it off the
  // login bucket so idle sessions do not lock users out of auth.
  session: {
    limit: dev ? 2000 : 600,
    ttl: QUARTER_HOUR,
    message: 'Too many session requests, please try again after 15 minutes',
  },
  passwordReset: {
    limit: 15,
    ttl: QUARTER_HOUR,
    message: 'Too many password reset attempts, please try again after 15 minutes',
  },
  // Anything that spends SMS credits (notice texts, bulk messages).
  sms: {
    limit: dev ? 500 : 20,
    ttl: QUARTER_HOUR,
    message: 'Too many text sends, please try again after 15 minutes',
  },
  // Public admission and registration forms: each form takes two requests (photo upload + submit). Roomy, because one
  // computer shop fills in forms for many applicants.
  publicForm: {
    limit: dev ? 500 : 120,
    ttl: QUARTER_HOUR,
    message: 'Too many forms from this connection, please try again after 15 minutes',
  },
  // Public form PDFs: each one starts a Chromium page, so far fewer than form requests.
  publicPdf: {
    limit: dev ? 500 : 60,
    ttl: QUARTER_HOUR,
    message: 'Too many PDF downloads from this connection, please try again after 15 minutes',
  },
  // Public site visitor count: one ping a minute per open tab, and a school lab or a mobile network
  // can put hundreds of tabs behind one address. Off the global budget, so it cannot use it up.
  visitorPing: {
    limit: 3000,
    ttl: QUARTER_HOUR,
    message: 'Too many visitor pings, please try again after 15 minutes',
  },
  // Public school-code lookup; Redis-backed so every server process shares the budget.
  lookup: {
    limit: 10,
    ttl: QUARTER_HOUR,
    message: 'Too many attempts. Please try again later.',
  },
} as const;

export type LimitName = keyof typeof LIMITS;
export const LOOKUP_KEY_PREFIX = 'rl:school-code-lookup:';

/** Budgets that guard credentials live in Redis: every process counts together, restarts keep them. */
const REDIS_PREFIX: Partial<Record<string, string>> = {
  lookup: LOOKUP_KEY_PREFIX,
  auth: 'rl:auth:',
  passwordReset: 'rl:password-reset:',
};

/**
 * Budgets are per visitor. Behind the edge worker `req.ip` can be a Cloudflare address shared by
 * many people, so the visitor's address comes from `clientIpOf` (needs EDGE_SECRET on the worker
 * and the server; without it this is `req.ip`, as before).
 */
@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Request & { ip?: string }): Promise<string> {
    return super.getTracker({ ip: clientIpOf(req) ?? req.ip });
  }
}

/** `@Limit('auth', 'passwordReset')`: count the request against those named budgets. */
export const Limit = (...names: Exclude<LimitName, 'global'>[]) =>
  Throttle(
    Object.fromEntries(names.map((n) => [n, { limit: LIMITS[n].limit, ttl: LIMITS[n].ttl }])),
  );

const SKIP_GLOBAL = [
  '/api/sms/settings/public',
  '/api/health',
  '/api/marksheets/exams/',
  '/api/visitor-pings',
];

const optedIn = (name: string) => (ctx: ExecutionContext) =>
  !(
    Reflect.hasMetadata(`THROTTLER:LIMIT${name}`, ctx.getHandler()) ||
    Reflect.hasMetadata(`THROTTLER:LIMIT${name}`, ctx.getClass())
  );

/** Redis for the budgets in `REDIS_PREFIX`, in-memory (per process) for the others. */
export class ThrottleStorage implements ThrottlerStorage {
  private readonly log = new Logger(ThrottleStorage.name);
  private readonly memory = new ThrottlerStorageService();

  constructor(private readonly redis: Pick<Redis, 'multi'>) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    name: string,
  ): ReturnType<ThrottlerStorage['increment']> {
    const prefix = REDIS_PREFIX[name];
    if (!prefix) return this.memory.increment(key, ttl, limit, blockDuration, name);
    try {
      return await this.incrementRedis(prefix + key.slice(name.length + 1), ttl, limit);
    } catch (error) {
      // Redis trouble must not lock everyone out: count in this process until it is back.
      this.log.error(`Rate limit store failed for "${name}"`, error);
      return this.memory.increment(key, ttl, limit, blockDuration, name);
    }
  }

  private async incrementRedis(
    k: string,
    ttl: number,
    limit: number,
  ): ReturnType<ThrottlerStorage['increment']> {
    const res = await this.redis.multi().incr(k).pexpire(k, ttl, 'NX').pttl(k).exec();
    if (!res) throw new Error('rate limit store: transaction aborted');
    const totalHits = Number(res[0]?.[1] ?? 0);
    const pttl = Number(res[2]?.[1] ?? ttl);
    const timeToExpire = Math.ceil((pttl > 0 ? pttl : ttl) / 1000);
    const isBlocked = totalHits > limit;
    return { totalHits, timeToExpire, isBlocked, timeToBlockExpire: isBlocked ? timeToExpire : 0 };
  }
}

export const throttlerOptions = (redis: Pick<Redis, 'multi'>): ThrottlerModuleOptions => ({
  throttlers: (Object.keys(LIMITS) as LimitName[]).map((name) => ({
    name,
    limit: LIMITS[name].limit,
    ttl: LIMITS[name].ttl,
    blockDuration: 0, // plain sliding window: no extra lock-out after the limit is hit
    // Only HTTP is budgeted: WebSocket messages have no request URL and no per-route opt-in.
    skipIf: (ctx) => {
      if (ctx.getType() !== 'http') return true;
      if (name !== 'global') return optedIn(name)(ctx);
      const req = ctx.switchToHttp().getRequest<{ originalUrl?: string; url: string }>();
      return SKIP_GLOBAL.some((part) => (req.originalUrl || req.url).includes(part));
    },
  })),
  // Key per budget name + IP, so routes sharing a name share the bucket.
  generateKey: (_ctx, tracker, name) => `${name}:${tracker}`,
  errorMessage: (_ctx, detail) => LIMITS[detail.key.split(':')[0] as LimitName].message,
  storage: new ThrottleStorage(redis),
});
