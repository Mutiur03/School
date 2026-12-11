import { Global, Module } from '@nestjs/common';
import { redis } from '@/config/redis.js';

/** Inject with `@Inject(REDIS) private readonly redis: Redis`. */
export const REDIS = Symbol('REDIS');

@Global()
@Module({ providers: [{ provide: REDIS, useValue: redis }], exports: [REDIS] })
export class RedisModule {}
