import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma } from '@/generated/prisma/client.js';

export type RlsRequestContext = {
  schoolId?: number;
  isSuperAdmin: boolean;
  inRlsTransaction?: boolean;
  /** The open `rlsTransaction` of this async flow; a nested `rlsTransaction` reuses it. */
  tx?: Prisma.TransactionClient;
  /** Tables this request has read so far (LiveReadsInterceptor). Unset = not tracked. */
  reads?: Set<string>;
};

const rlsContextStore = new AsyncLocalStorage<RlsRequestContext>();

export const runWithRlsContext = <T>(context: RlsRequestContext, callback: () => T): T =>
  rlsContextStore.run(context, callback);

export const getRlsContext = () => rlsContextStore.getStore();

/** For data served from a cache: name the tables it came from, as no query runs to record them. */
export const noteReads = (...tables: string[]) => {
  const reads = getRlsContext()?.reads;
  for (const t of tables) reads?.add(t);
};

export const patchRlsContext = (patch: Partial<RlsRequestContext>) => {
  const current = rlsContextStore.getStore();
  if (!current) return;
  Object.assign(current, patch);
};
