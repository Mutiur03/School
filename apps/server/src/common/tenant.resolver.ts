import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { env } from '@/config/env.js';
import { prisma } from '@/config/prisma.js';
import { redis } from '@/config/redis.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { getCustomDomainLookupCandidates, getMainDomain } from '@/utils/tenantHost.util.js';
import { PRISMA } from './prisma.module.js';
import { REDIS } from './redis.module.js';

const TENANT_SUBDOMAIN_SUFFIXES = ['.localhost', '.mutiurrahman.com', '.torongo.dev'] as const;

const normalizeTenantSubdomain = (hostname: string) =>
  hostname
    .replace('.localhost', '')
    .replace('.mutiurrahman.com', '')
    .replace('.torongo.dev', '')
    .replace(/-dashboard$/, '')
    .replace(/-school$/, '');

const isPlatformSubdomainHost = (hostname: string) =>
  TENANT_SUBDOMAIN_SUFFIXES.some((suffix) => hostname.endsWith(suffix));

export const isBareLocalDevHost = (hostname: string) =>
  hostname === 'localhost' || hostname === '127.0.0.1';

const cacheKey = (hostname: string) =>
  isPlatformSubdomainHost(hostname)
    ? `tenant:${hostname}`
    : `tenant:domain:${getMainDomain(hostname)}`;

/** Host → school id (platform subdomain or registered customDomain), cached in Redis. */
@Injectable()
export class TenantResolver {
  constructor(
    @Inject(PRISMA) private readonly db: PrismaClient,
    @Inject(REDIS) private readonly cache: Redis,
  ) {}

  private async lookup(hostname: string) {
    if (isPlatformSubdomainHost(hostname)) {
      const subdomain = normalizeTenantSubdomain(hostname);
      if (subdomain) return this.db.school.findUnique({ where: { subdomain } });
    }
    for (const domain of getCustomDomainLookupCandidates(hostname)) {
      const school = await this.db.school.findUnique({ where: { customDomain: domain } });
      if (school) return school;
    }
    return null;
  }

  /** School id for the host, or null when the host belongs to no school. */
  async schoolIdFor(hostname: string): Promise<number | null> {
    const key = cacheKey(hostname);
    const cached = await this.cache.get(key);
    if (cached) {
      const { id } = JSON.parse(cached) as { id?: number };
      if (id) return id;
    }

    const school = await this.lookup(hostname);
    if (!school) return null;
    await this.cache.set(key, JSON.stringify({ id: school.id }), 'EX', env.LONG_TERM_CACHE_TTL);
    return school.id;
  }

  /** Used by the CORS allowlist: any registered school domain is an allowed origin. */
  async isKnownHost(hostname: string): Promise<boolean> {
    return (await this.schoolIdFor(hostname)) !== null;
  }
}

/**
 * The one instance. app.ts needs it for CORS before Nest exists; CoreModule provides this same
 * instance to the guards (`useValue`), so there is a single cache and no duplicate lookups.
 */
export const tenantResolver = new TenantResolver(prisma as unknown as PrismaClient, redis);
