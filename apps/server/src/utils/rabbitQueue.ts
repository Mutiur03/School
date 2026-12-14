import * as amqp from 'amqplib';
import type { Channel, ConfirmChannel, ConsumeMessage } from 'amqplib';
import logger from '@/utils/logger.js';

export type RabbitJobOptions = {
  jobId?: string;
  priority?: number;
  delay?: number;
  attempts?: number;
  backoff?: { type?: string; delay?: number };
};
type StoredJob = {
  state: 'waiting' | 'delayed' | 'active' | 'failed';
  token: string;
  priority: number;
  data: unknown;
};
type RabbitJob<T> = {
  id: string;
  data: T;
  opts: RabbitJobOptions;
  attemptsMade: number;
  redelivered?: boolean;
  getState(): Promise<string>;
  remove(): Promise<void>;
};
type BulkJob<T> = { data: T; opts?: RabbitJobOptions };
const META_TTL_SECONDS = 7 * 24 * 60 * 60;
const getRedis = async () => (await import('@/config/redis.js')).redis;
const defaultRabbitUrl = () => {
  const password = encodeURIComponent(process.env.RABBITMQ_PASSWORD || 'rabbitmq');
  return `amqp://school_app:${password}@127.0.0.1:5672`;
};

/** Durable RabbitMQ queue with Redis-backed IDs and lightweight deduplication state. */
export class RabbitQueue<T> {
  private connection?: amqp.ChannelModel;
  private channel?: ConfirmChannel;
  private consuming = false;
  private consumerTag?: string;
  private activeCount = 0;
  private processor?: (job: RabbitJob<T>) => Promise<unknown>;
  private onConsumerStarted?: () => void;
  private startupHookCalled = false;
  private concurrency = 1;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private readonly metadataPrefix: string;

  constructor(readonly name: string) {
    this.metadataPrefix = `rabbitmq:${name}:job:`;
  }

  private async getChannel(): Promise<ConfirmChannel> {
    if (!this.channel) {
      this.connection = await amqp.connect(process.env.RABBITMQ_URL || defaultRabbitUrl());
      this.channel = await this.connection.createConfirmChannel();
      this.connection.on('error', (error) =>
        logger.error(`[${this.name}] RabbitMQ connection error`, { error: error.message }),
      );
      this.connection.on('close', () => {
        this.channel = undefined;
        this.connection = undefined;
        this.consuming = false;
        if (this.processor) this.scheduleReconnect();
      });
      await this.channel.assertQueue(this.name, {
        durable: true,
        arguments: { 'x-max-priority': 10 },
      });
    }
    return this.channel;
  }

  private key(id: string): string {
    return `${this.metadataPrefix}${encodeURIComponent(id)}`;
  }
  private async readJob(id: string): Promise<StoredJob | null> {
    const redis = await getRedis();
    const raw = await redis.get(this.key(id));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredJob;
    } catch {
      await redis.del(this.key(id));
      logger.error(`[${this.name}] discarded invalid Redis job metadata`, { jobId: id });
      return null;
    }
  }
  private async writeJob(id: string, job: StoredJob): Promise<void> {
    const redis = await getRedis();
    const key = this.key(id);
    const value = JSON.stringify(job);
    if (job.state === 'failed') await redis.set(key, value, 'EX', META_TTL_SECONDS);
    else await redis.set(key, value);
  }

  async add(data: T, opts: RabbitJobOptions = {}): Promise<void> {
    const id = String(opts.jobId ?? `${Date.now()}-${Math.random()}`);
    const old = await this.readJob(id);
    if (old && ['waiting', 'delayed', 'active'].includes(old.state)) return;
    const job: StoredJob = {
      state: opts.delay ? 'delayed' : 'waiting',
      token: `${Date.now()}-${Math.random()}`,
      priority: opts.priority ?? 5,
      data,
    };
    await this.writeJob(id, job);
    try {
      await this.publish(id, job, opts);
    } catch (error) {
      const redis = await getRedis();
      await redis.del(this.key(id));
      throw error;
    }
  }

  async addBulk(jobs: BulkJob<T>[]): Promise<void> {
    for (const job of jobs) await this.add(job.data, job.opts);
  }

  private async publish(
    id: string,
    job: StoredJob,
    opts: RabbitJobOptions,
    channel?: ConfirmChannel,
  ): Promise<void> {
    const ch = channel ?? (await this.getChannel());
    const payload = Buffer.from(
      JSON.stringify({
        id,
        token: job.token,
        data: job.data,
        attempts: 0,
        maxAttempts: opts.attempts ?? 3,
        retryDelay: opts.backoff?.delay ?? 5000,
      }),
    );
    const priority = Math.max(0, Math.min(10, 10 - (opts.priority ?? 5)));
    const send = (target: ConfirmChannel, queueName = this.name) => {
      target.sendToQueue(queueName, payload, { persistent: true, priority, messageId: id });
    };
    if (opts.delay && opts.delay > 0) {
      const delayedName = `${this.name}.delay.${Math.min(24 * 60 * 60 * 1000, opts.delay)}`;
      await ch.assertQueue(delayedName, {
        durable: true,
        arguments: {
          'x-message-ttl': opts.delay,
          'x-dead-letter-exchange': '',
          'x-dead-letter-routing-key': this.name,
        },
      });
      send(ch, delayedName);
    } else send(ch);
    await ch.waitForConfirms();
  }

  async getJob(id: string): Promise<RabbitJob<T> | null> {
    const stored = await this.readJob(id);
    if (!stored) return null;
    return {
      id,
      data: stored.data as T,
      opts: { priority: stored.priority },
      attemptsMade: 0,
      getState: async () => (await this.readJob(id))?.state ?? 'completed',
      remove: async () => {
        const redis = await getRedis();
        await redis.del(this.key(id));
      },
    };
  }

  async process(
    concurrency: number,
    processor: (job: RabbitJob<T>) => Promise<unknown>,
    onStarted?: () => void | Promise<void>,
  ): Promise<void> {
    if (this.consuming) return;
    this.processor = processor;
    this.onConsumerStarted = onStarted;
    this.concurrency = concurrency;
    this.consuming = true;
    try {
      const channel = await this.getChannel();
      await channel.prefetch(Math.max(1, concurrency));
      if (!this.startupHookCalled && this.onConsumerStarted) {
        await this.onConsumerStarted();
        this.startupHookCalled = true;
      }
      const consumer = await channel.consume(
        this.name,
        async (message) => {
          if (!message) return;
          await this.handleMessage(channel, message, processor).catch((error) => {
            logger.error(`[${this.name}] RabbitMQ delivery handler failed`, {
              error: error instanceof Error ? error.message : String(error),
            });
            try {
              channel.nack(message, false, true);
            } catch {
              /* Closed connection requeues the unacked delivery. */
            }
          });
        },
        { noAck: false },
      );
      this.consumerTag = consumer.consumerTag;
    } catch (error) {
      this.consuming = false;
      logger.error(`[${this.name}] RabbitMQ consumer connection failed`, {
        error: error instanceof Error ? error.message : String(error),
      });
      this.scheduleReconnect();
      throw error;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || !this.processor) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      if (this.processor && !this.consuming) {
        void this.process(this.concurrency, this.processor, this.onConsumerStarted).catch(() => {});
      }
    }, 2000);
    this.reconnectTimer.unref?.();
  }

  private async handleMessage(
    channel: Channel,
    message: ConsumeMessage,
    processor: (job: RabbitJob<T>) => Promise<unknown>,
  ): Promise<void> {
    let payload: {
      id: string;
      token: string;
      data: T;
      attempts: number;
      maxAttempts: number;
      retryDelay: number;
    };
    try {
      payload = JSON.parse(message.content.toString());
    } catch {
      logger.error(`[${this.name}] discarded invalid RabbitMQ message`);
      channel.ack(message);
      return;
    }
    const stored = await this.readJob(payload.id);
    if (!stored || stored.token !== payload.token) {
      channel.ack(message);
      return;
    }
    // A redelivered, unacked message has no live handler. Clear stale active
    // metadata so the existing DB recovery pass can reclaim a generating row.
    if (message.fields.redelivered && stored.state === 'active') {
      stored.state = 'waiting';
      await this.writeJob(payload.id, stored);
    }
    stored.state = 'active';
    await this.writeJob(payload.id, stored);
    this.activeCount++;
    try {
      await processor({
        id: payload.id,
        data: payload.data,
        opts: { priority: stored.priority },
        attemptsMade: payload.attempts,
        redelivered: message.fields.redelivered,
        getState: async () => 'active',
        remove: async () => {
          const redis = await getRedis();
          await redis.del(this.key(payload.id));
        },
      });
      const redis = await getRedis();
      await redis.del(this.key(payload.id));
      channel.ack(message);
      logger.debug(`[${this.name}] RabbitMQ job completed`, { jobId: payload.id });
    } catch (error) {
      const attempts = payload.attempts + 1;
      if (attempts < payload.maxAttempts) {
        const retry = { ...payload, attempts };
        const delayQueue = `${this.name}.retry.${payload.retryDelay}`;
        const retryChannel = await this.getChannel();
        await retryChannel.assertQueue(delayQueue, {
          durable: true,
          arguments: {
            'x-message-ttl': payload.retryDelay,
            'x-dead-letter-exchange': '',
            'x-dead-letter-routing-key': this.name,
          },
        });
        retryChannel.sendToQueue(delayQueue, Buffer.from(JSON.stringify(retry)), {
          persistent: true,
          messageId: payload.id,
        });
        await retryChannel.waitForConfirms();
        stored.state = 'delayed';
        await this.writeJob(payload.id, stored);
      } else {
        stored.state = 'failed';
        await this.writeJob(payload.id, stored);
      }
      channel.ack(message);
      logger.warn(`[${this.name}] RabbitMQ job failed`, {
        jobId: payload.id,
        attempts,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.activeCount--;
    }
  }

  async pause(): Promise<void> {
    this.consuming = false;
    this.processor = undefined;
    this.onConsumerStarted = undefined;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    if (this.consumerTag && this.channel)
      await this.channel.cancel(this.consumerTag).catch(() => {});
    this.consumerTag = undefined;
  }
  async getActiveCount(): Promise<number> {
    return this.activeCount;
  }

  async close(): Promise<void> {
    this.consuming = false;
    this.processor = undefined;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    await this.channel?.close().catch(() => {});
    await this.connection?.close().catch(() => {});
    this.channel = undefined;
    this.connection = undefined;
  }
}
