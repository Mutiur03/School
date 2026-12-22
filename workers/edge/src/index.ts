import { handleBff } from './bff.js';
import { withSecurityHeaders } from './security-headers.js';
import { handleTenant, resolveTenantTarget, type TenantEnv } from './tenant.js';

type Env = TenantEnv & { BACKEND_URL: string; EDGE_SECRET?: string };

// Tenant hosts (`<slug>-school.*`, `<slug>-dashboard.*`) get the page proxy + /api;
// every other routed host (school domains, superadmin) is API-only.
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { hostname } = new URL(request.url);
    return withSecurityHeaders(
      resolveTenantTarget(hostname, env)
        ? await handleTenant(request, env)
        : await handleBff(request, env),
    );
  },
};
