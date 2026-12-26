import { ForbiddenException } from '@nestjs/common';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface.js';
import { env } from '@/config/env.js';
import { LIVE_READS_HEADER } from './common/live-reads.interceptor.js';
import { tenantResolver } from './common/tenant.resolver.js';

const configuredOrigins = (env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim().toLowerCase())
  .filter(Boolean);

const isAllowedOrigin = async (origin?: string): Promise<boolean> => {
  if (!origin) return true;

  try {
    const hostname = new URL(origin).hostname.toLowerCase();

    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost')) {
      return true;
    }

    if (
      hostname === 'mutiurrahman.com' ||
      hostname.endsWith('.mutiurrahman.com') ||
      configuredOrigins.includes(origin.toLowerCase()) ||
      configuredOrigins.includes(hostname)
    ) {
      return true;
    }

    // Any school's registered customDomain — looked up (and cached) rather than
    // hardcoded, since there can be thousands of these and they change over time.
    return await tenantResolver.isKnownHost(hostname);
  } catch {
    return false;
  }
};

export const corsOptions: CorsOptions = {
  origin: (origin, callback) => {
    isAllowedOrigin(origin)
      .then((allowed) => {
        if (allowed) {
          callback(null, true);
          return;
        }
        // Expected (someone else's site calling the API): a 403, not a server error for Sentry.
        callback(new ForbiddenException('CORS blocked for this origin'));
      })
      .catch((error) => callback(error));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-tenant-host', 'x-forwarded-host'],
  exposedHeaders: ['X-Students-Created', 'X-Students-Requested', LIVE_READS_HEADER],
};
