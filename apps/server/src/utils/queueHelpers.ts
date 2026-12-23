import type { RabbitQueue, RabbitJobOptions } from './rabbitQueue.js';

export const PRIORITY_USER = 1;
export const PRIORITY_BACKFILL = 2;
/** After everything else: big, and rebuilt whenever anything in it changes. */
export const PRIORITY_LAST = 3;

export const defaultJobOpts = (priority: number): RabbitJobOptions => ({
  priority,
  attempts: 3,
  backoff: { type: 'fixed', delay: 5000 },
});

export async function enqueueUserPriority<T>(
  queue: RabbitQueue<T>,
  data: T,
  id: string,
): Promise<void> {
  const existing = await queue.getJob(id);
  if (existing) {
    const state = await existing.getState();
    if (state === 'active') return;
    if (state === 'waiting' && (existing.opts.priority ?? PRIORITY_BACKFILL) <= PRIORITY_USER)
      return;
    await existing.remove();
  }
  await queue.add(data, { jobId: id, ...defaultJobOpts(PRIORITY_USER) });
}

export async function ensureJobQueued<T>(
  queue: RabbitQueue<T>,
  data: T,
  id: string,
  priority = PRIORITY_BACKFILL,
): Promise<boolean> {
  const existing = await queue.getJob(id);
  if (existing && ['active', 'waiting', 'delayed'].includes(await existing.getState()))
    return false;
  if (existing) await existing.remove();
  await queue.add(data, { jobId: id, ...defaultJobOpts(priority) });
  return true;
}

/**
 * Queue again even if Redis still lists the job (RabbitMQ may have lost the message). An old message
 * that does still exist is dropped on delivery: its token no longer matches. Startup only: a job
 * running in another worker would run twice.
 */
export async function forceRequeue<T>(
  queue: RabbitQueue<T>,
  data: T,
  id: string,
  priority: number,
): Promise<void> {
  await (await queue.getJob(id))?.remove();
  await queue.add(data, { jobId: id, ...defaultJobOpts(priority) });
}
