import type { RabbitQueue } from './rabbitQueue.js';
import logger from '@/utils/logger.js';

const DRAIN_POLL_MS = 500;

export function startRabbitWorker<T>(opts: {
  queue: RabbitQueue<T>;
  name: string;
  concurrency: number;
  process: (job: {
    id: string;
    data: T;
    attemptsMade: number;
    redelivered?: boolean;
  }) => Promise<unknown>;
  onStarted?: () => void | Promise<void>;
}): void {
  const onStarted = () => {
    logger.info(`[${opts.name}] RabbitMQ worker started`, { concurrency: opts.concurrency });
    return opts.onStarted?.();
  };
  void opts.queue.process(opts.concurrency, opts.process, onStarted).catch((error) =>
    logger.error(`[${opts.name}] RabbitMQ worker failed to start`, {
      error: error instanceof Error ? error.message : String(error),
    }),
  );
}

export async function drainRabbitQueue<T>(
  queue: RabbitQueue<T>,
  name: string,
  timeoutMs: number,
): Promise<void> {
  await queue.pause();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const active = await queue.getActiveCount();
    if (!active) {
      logger.info(`[${name}] drain: no active jobs`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, DRAIN_POLL_MS));
  }
  logger.warn(`[${name}] drain: timeout with jobs still active`, {
    active: await queue.getActiveCount(),
    timeoutMs,
  });
}
