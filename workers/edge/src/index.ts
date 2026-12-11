import { handleBff } from './bff.js';
import { handleTenant, resolveTenantTarget, type TenantEnv } from './tenant.js';

type Env = TenantEnv & { BACKEND_URL: string; EDGE_SECRET?: string };

// Tenant hosts (`<slug>-school.*`, `<slug>-dashboard.*`) get the page proxy + /api;
// every other routed host (school domains, superadmin) is API-only.
export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const { hostname } = new URL(request.url);
    return resolveTenantTarget(hostname, env)
      ? handleTenant(request, env)
      : handleBff(request, env);
  },
};
