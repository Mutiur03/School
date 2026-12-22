import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { REDIS, RedisModule } from './redis.module.js';
import { SubscriptionGuard } from './subscription.guard.js';
import { TenantGuard } from './tenant.guard.js';
import { ClientIpThrottlerGuard, throttlerOptions } from './throttle.js';
import { TenantResolver, tenantResolver } from './tenant.resolver.js';

/**
 * Request pipeline every route goes through, in this order (global guards run in provider
 * order, before any controller guard): rate limit → tenant → subscription → `Auth()`.
 */
@Global()
@Module({
  imports: [
    RedisModule,
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [REDIS],
      useFactory: throttlerOptions,
    }),
  ],
  providers: [
    { provide: TenantResolver, useValue: tenantResolver },
    { provide: APP_GUARD, useClass: ClientIpThrottlerGuard },
    { provide: APP_GUARD, useClass: TenantGuard },
    { provide: APP_GUARD, useClass: SubscriptionGuard },
  ],
  exports: [TenantResolver],
})
export class CoreModule {}
