import { Controller, Get } from '@nestjs/common';
import logger from '@/utils/logger.js';
import { getDatabasePoolStats } from '@/utils/dbMetrics.js';
import { PreTenant } from '../../common/tenant-context.decorators.js';

/** Liveness + DB pool stats. Public and pre-tenant (monitors hit it by IP, no school host). */
@Controller('health')
@PreTenant()
export class HealthController {
  @Get()
  async check() {
    let database:
      Awaited<ReturnType<typeof getDatabasePoolStats>> | { status: 'unavailable'; error: string };
    try {
      database = await getDatabasePoolStats();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Database check failed';
      logger.warn('Health check database stats unavailable', { error: message });
      database = { status: 'unavailable', error: message };
    }
    return { message: 'Server is running', timestamp: new Date().toISOString(), database };
  }
}
