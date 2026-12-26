import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '@/generated/prisma/client.js';
import { trackReads } from '@/config/liveReads.js';
import { getRlsContext, runWithRlsContext } from '@/config/rlsContextStore.js';
import logger from '@/utils/logger.js';
import { recordSlowQueryBreadcrumb } from '@/config/sentry.js';

const PRISMA_URL_PARAMS = [
  'connection_limit',
  'pool_timeout',
  'connect_timeout',
  'socket_timeout',
  'pgbouncer',
  'schema',
] as const;

/** Pool size: `connection_limit` in DATABASE_URL, else 20. Also shown by the health check. */
export const poolMax = (() => {
  const limit = process.env.DATABASE_URL
    ? new URL(process.env.DATABASE_URL).searchParams.get('connection_limit')
    : null;
  return limit ? Number(limit) : 20;
})();

/** DATABASE_URL without the Prisma-only parameters, which node-postgres does not know. */
export function pgConnectionString() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error('DATABASE_URL is not set');
  }

  const url = new URL(raw);
  for (const key of PRISMA_URL_PARAMS) {
    url.searchParams.delete(key);
  }
  return url.toString();
}

function createAdapter() {
  const connectionString = pgConnectionString();
  const connectTimeout = new URL(process.env.DATABASE_URL!).searchParams.get('connect_timeout');

  const adapter = new PrismaPg({
    connectionString,
    max: poolMax,
    // pg closes idle connections after 10s by default; the next request then pays a fresh
    // connect (hundreds of ms on Windows). Keep them for 5 min instead.
    idleTimeoutMillis: 300_000,
    connectionTimeoutMillis: connectTimeout ? Number(connectTimeout) * 1000 : 10_000,
  });
  return trackReads(adapter);
}

type QueryLoggingPrismaClient = PrismaClient<'query' | 'warn' | 'error'>;

/** @type {Object} */
const globalForPrisma = global as unknown as {
  prisma: QueryLoggingPrismaClient | undefined;
};

const logAllQueries = process.env.PRISMA_LOG_QUERIES === 'true';
const slowQueryMs = Number(process.env.PRISMA_SLOW_QUERY_MS || '500');

const prismaLogConfig = [
  { emit: 'event', level: 'query' },
  { emit: 'stdout', level: 'warn' },
  { emit: 'stdout', level: 'error' },
] as const;

const basePrisma: QueryLoggingPrismaClient =
  globalForPrisma.prisma ||
  new PrismaClient({
    adapter: createAdapter(),
    log: [...prismaLogConfig],
  });

if (!globalForPrisma.prisma) {
  basePrisma.$on('query', (event) => {
    const isSlow = event.duration >= slowQueryMs;
    // Quiet by default: only surface slow queries (or everything when
    // PRISMA_LOG_QUERIES=true). Previously every dev query logged, which
    // flooded the console and buried app logs.
    const shouldLog = logAllQueries || isSlow;

    if (shouldLog) {
      const logPayload = {
        query: event.query,
        // Parameter values are personal data (names, phones, codes): only when asked for in dev.
        ...(logAllQueries && process.env.NODE_ENV !== 'production' ? { params: event.params } : {}),
        duration_ms: event.duration,
        slow: isSlow,
      };

      if (isSlow) {
        logger.warn('Slow prisma query', logPayload);
      } else {
        logger.debug('Prisma query', logPayload);
      }
    }

    if (isSlow) {
      recordSlowQueryBreadcrumb(event);
    }
  });
}

const RLS_TX_MAX_WAIT_MS = Number(process.env.PRISMA_TX_MAX_WAIT_MS || '10000');
const RLS_TX_TIMEOUT_MS = Number(process.env.PRISMA_TX_TIMEOUT_MS || '15000');

const TENANT_MODELS = new Set([
  'acc_cost_centers',
  'acc_heads',
  'acc_voucher_lines',
  'acc_vouchers',
  'activity_logs',
  'admin',
  'admission',
  'admission_form',
  'admission_result',
  'attendence',
  'auth_sessions',
  'categories',
  'citizencharter',
  'class6_reg',
  'class8_reg',
  'class_routine_pdf',
  'events',
  'exam_class_stats',
  'exams',
  'gallery',
  'head_msg',
  'holidays',
  'levels',
  'marks',
  'marksheet_bundles',
  'marksheet_files',
  'marksheet_sessions',
  'notices',
  'notifications',
  'school_access_codes',
  'sms_logs',
  'sms_settings',
  'school_subscriptions',
  'ssc_reg',
  'staffs',
  'student_enrollments',
  'student_registration_class6',
  'student_registration_class8',
  'student_registration_junior_scholarship',
  'student_registration_ssc',
  'junior_scholarship_reg',
  'students',
  'subjects',
  'syllabus',
  'teachers',
]);

const extendedPrisma = basePrisma.$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const isTenantModel = typeof model === 'string' && TENANT_MODELS.has(model.toLowerCase());
        const context = getRlsContext();

        if (!context) {
          if (isTenantModel) {
            throw new Error(
              `RLS context missing for tenant model operation: ${String(model)}.${String(operation)}`,
            );
          }
          return query(args);
        }

        if (context.inRlsTransaction) {
          return query(args);
        }

        const { schoolId, isSuperAdmin } = context;

        if (!isSuperAdmin && !Number.isInteger(schoolId)) {
          if (isTenantModel) {
            throw new Error(
              `School context missing for tenant model operation: ${String(model)}.${String(operation)}`,
            );
          }
          return query(args);
        }

        // `tx` is the base client, so queries on it never re-enter this extension: no
        // inRlsTransaction flag needed here. (Setting it on the per-request context raced with
        // parallel queries of the same request, which then skipped RLS on another connection.)
        return basePrisma.$transaction(
          async (tx) => {
            await tx.$executeRaw`
              SELECT
                set_config('app.is_super_admin', ${isSuperAdmin ? '1' : '0'}, true),
                set_config('app.school_id', ${schoolId ? String(schoolId) : ''}, true)
            `;
            return (tx as any)[model][operation](args);
          },
          // Under load a query waits for a pooled connection: default maxWait 2s / timeout 5s
          // turned that queueing into 500s.
          { maxWait: RLS_TX_MAX_WAIT_MS, timeout: RLS_TX_TIMEOUT_MS },
        );
      },
    },
  },
});

// Open a few connections now so the first requests don't pay the connect cost.
if (process.env.NODE_ENV !== 'test') {
  void Promise.all(Array.from({ length: 3 }, () => basePrisma.$queryRaw`SELECT 1`)).catch(() => {});
}

export const prisma = extendedPrisma as unknown as PrismaClient;

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = basePrisma;

/**
 * Run a real single interactive transaction with the RLS GUCs set once on that
 * connection. Using bare `prisma.$transaction` instead makes the RLS extension
 * open a nested transaction per query on a different pooled connection: the
 * writes escape the outer transaction and the outer one idles until it expires
 * ("A commit cannot be executed on an expired transaction").
 */
export const rlsTransaction = <T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: {
    maxWait?: number;
    timeout?: number;
    isolationLevel?: Prisma.TransactionIsolationLevel;
  },
): Promise<T> => {
  const rls = getRlsContext();
  // Nested call: run on the outer transaction instead of taking a second pooled connection.
  if (rls?.tx) return fn(rls.tx);
  return basePrisma.$transaction(
    async (tx) => {
      if (rls) {
        await tx.$executeRaw`
        SELECT
          set_config('app.is_super_admin', ${rls.isSuperAdmin ? '1' : '0'}, true),
          set_config('app.school_id', ${rls.schoolId ? String(rls.schoolId) : ''}, true)
      `;
        // A context of its own for this transaction's async flow only. Flipping the flag on the
        // request's shared context made parallel work in the same request (another rlsTransaction,
        // a plain model query) see "already in a transaction" and skip RLS on a bare connection.
        return runWithRlsContext({ ...rls, inRlsTransaction: true, tx }, () => fn(tx));
      }
      return fn(tx);
    },
    { maxWait: RLS_TX_MAX_WAIT_MS, timeout: RLS_TX_TIMEOUT_MS, ...options },
  );
};
