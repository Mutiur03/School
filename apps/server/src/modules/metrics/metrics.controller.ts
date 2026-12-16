import { Controller, Get, Headers, StreamableFile, UnauthorizedException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { env } from '@/config/env.js';
import { registry } from '../../common/metrics.js';
import { PreTenant } from '../../common/tenant-context.decorators.js';

/**
 * Prometheus scrape target. Pre-tenant (scraped by container name, no school host) and guarded by
 * a bearer token: without `METRICS_TOKEN` the endpoint is closed. Reachable through the public proxy, so never leave it open.
 * Returns a `StreamableFile` so `ResponseInterceptor` leaves the plain-text exposition format alone.
 */
@Controller('metrics')
@PreTenant()
@SkipThrottle()
export class MetricsController {
  @Get()
  async scrape(@Headers('authorization') authorization?: string) {
    if (!env.METRICS_TOKEN || authorization !== `Bearer ${env.METRICS_TOKEN}`) {
      throw new UnauthorizedException();
    }
    return new StreamableFile(Buffer.from(await registry.metrics()), {
      type: registry.contentType,
    });
  }
}
