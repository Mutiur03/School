import type { NodeTrustProxy } from '@nestjs/platform-node';
import { env } from '@/config/env.js';

/**
 * Behind the Caddy proxy (docker-proxy/) / load balancer in production, required for rate-limit IP keys. A number is
 * a hop count (the node adapter has none of its own): trust the N nearest hops from the socket,
 * so a client-sent X-Forwarded-For cannot spoof `req.ip`.
 */
export const resolveTrustProxy = (): NodeTrustProxy => {
  const raw = env.TRUST_PROXY?.trim().toLowerCase();
  if (raw === 'false' || raw === '0') return false;
  if (raw === 'true') return true;
  const hops = raw && /^\d+$/.test(raw) ? Number(raw) : env.NODE_ENV === 'production' ? 1 : 0;
  return hops > 0 ? (_address, hop) => hop < hops : false;
};
