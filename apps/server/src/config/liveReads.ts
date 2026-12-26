import type { PrismaPg } from '@prisma/adapter-pg';
import { Prisma } from '@/generated/prisma/client.js';
import { getRlsContext } from './rlsContextStore.js';

const TABLES = new Set<string>(Object.values(Prisma.ModelName));
const TABLE_REF = /\b(?:from|join)\s+(?:"?public"?\.)?"?(\w+)"?/gi;

/** Tables a SELECT reads, joins and subqueries included. Anything else (writes, SET) reads nothing. */
export function tablesIn(sql: string): string[] {
  if (!/^\s*(?:select|with)\b/i.test(sql)) return [];
  // The model list drops CTE names, set-returning functions and `EXTRACT(x FROM y)`.
  return [...sql.matchAll(TABLE_REF)].map((m) => m[1]!).filter((t) => TABLES.has(t));
}

/**
 * Records which tables the current request reads into its RLS context (`reads`, set by
 * LiveReadsInterceptor), so the app knows which changes make the response stale.
 *
 * The context is taken when the transaction starts, not per query: Prisma batches the queries of
 * concurrent requests into one tick, and all of them then run in the first request's async
 * context. Every query of a request runs in a transaction (config/prisma.ts, for RLS).
 */
export function trackReads(factory: PrismaPg): PrismaPg {
  const connect = factory.connect.bind(factory);
  factory.connect = async () => {
    const db = await connect();
    const start = db.startTransaction.bind(db);
    db.startTransaction = async (isolationLevel) => {
      const reads = getRlsContext()?.reads;
      const tx = await start(isolationLevel);
      if (reads) {
        const queryRaw = tx.queryRaw.bind(tx);
        tx.queryRaw = (query) => {
          for (const table of tablesIn(query.sql)) reads.add(table);
          return queryRaw(query);
        };
      }
      return tx;
    };
    return db;
  };
  return factory;
}
