import type { NodeRequest } from '@nestjs/platform-node';
import { resolveTenantHostname } from './tenantHost.util.js';

const req = (headers: Record<string, string | undefined>, hostname = 'api.example.com') =>
  ({ headers, hostname }) as NodeRequest;

describe('resolveTenantHostname', () => {
  const prevEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = prevEnv;
  });

  it('ignores client x-tenant-host in production', () => {
    process.env.NODE_ENV = 'production';
    const host = resolveTenantHostname(
      req(
        {
          'x-tenant-host': 'evil.example.com',
          'x-forwarded-host': 'school.example.com',
        },
        'api.example.com',
      ),
    );
    expect(host).toBe('school.example.com');
  });

  it('allows x-tenant-host override in non-production', () => {
    process.env.NODE_ENV = 'development';
    const host = resolveTenantHostname(
      req({
        'x-tenant-host': 'dev-school.localhost',
      }),
    );
    expect(host).toBe('dev-school.localhost');
  });

  it('a bare localhost Origin does not hide x-tenant-host in non-production', () => {
    process.env.NODE_ENV = 'development';
    for (const origin of ['http://localhost:8081', 'http://127.0.0.1:8081']) {
      expect(resolveTenantHostname(req({ origin, 'x-tenant-host': 'alpha.localhost' }))).toBe(
        'alpha.localhost',
      );
    }
    // A real school Origin still wins, as before.
    expect(
      resolveTenantHostname(
        req({ origin: 'http://beta.localhost:5174', 'x-tenant-host': 'alpha.localhost' }),
      ),
    ).toBe('beta.localhost');
  });

  it('production ignores Origin and x-tenant-host entirely', () => {
    process.env.NODE_ENV = 'production';
    expect(
      resolveTenantHostname(
        req(
          { origin: 'http://localhost:8081', 'x-tenant-host': 'alpha.localhost' },
          'api.example.com',
        ),
      ),
    ).toBe('api.example.com');
  });
});
