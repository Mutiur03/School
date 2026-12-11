import type { NodeRequest } from '@nestjs/platform-node';

const MULTI_PART_PUBLIC_SUFFIXES = [
  '.gov.bd',
  '.com.bd',
  '.edu.bd',
  '.org.bd',
  '.net.bd',
  '.co.uk',
  '.com.au',
] as const;

const BARE_LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

const requestHostname = (value: unknown): string | null => {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string' || raw.trim() === '') return null;

  try {
    const parsed = raw.includes('://') ? new URL(raw).hostname : raw;
    const hostname = parsed.toLowerCase().replace(/:\d+$/, '');
    if (!/^[a-z0-9.-]+$/.test(hostname)) return null;
    return hostname;
  } catch {
    return null;
  }
};

/** Apex / registrable domain — ignores subdomains like www, testv, teacher. */
export const getMainDomain = (hostname: string): string => {
  const host = hostname.toLowerCase().replace(/:\d+$/, '').trim();
  if (!host) return host;

  for (const suffix of MULTI_PART_PUBLIC_SUFFIXES) {
    if (!host.endsWith(suffix)) continue;

    const withoutSuffix = host.slice(0, -suffix.length);
    const labels = withoutSuffix.split('.').filter(Boolean);
    const registrableLabel = labels[labels.length - 1];
    if (!registrableLabel) return host;
    return `${registrableLabel}${suffix}`;
  }

  const labels = host.split('.').filter(Boolean);
  if (labels.length <= 2) return host;
  return labels.slice(-2).join('.');
};

/** Hostnames to match against School.customDomain (main domain first). */
export const getCustomDomainLookupCandidates = (hostname: string): string[] => {
  const host = hostname.toLowerCase().replace(/:\d+$/, '');
  const main = getMainDomain(host);
  return [...new Set([main, host, `www.${main}`])];
};

export const resolveTenantHostname = (req: NodeRequest, fallbackHostname?: string): string => {
  const fallback =
    fallbackHostname ??
    (typeof req.hostname === 'string' ? req.hostname.toLowerCase() : 'localhost');

  if (process.env.NODE_ENV === 'production') {
    return (
      requestHostname(req.headers['x-forwarded-host']) ??
      (typeof req.hostname === 'string' ? req.hostname.toLowerCase() : null) ??
      fallback
    );
  }

  // A bare localhost / 127.0.0.1 page (e.g. `expo start --web` on :8081) never names a school,
  // so its Origin must not hide the x-tenant-host the app sends. Non-production only.
  const origin = requestHostname(req.headers.origin);
  const pageOrigin = origin && !BARE_LOCAL_HOSTS.has(origin) ? origin : null;
  return (
    pageOrigin ??
    requestHostname(req.headers['x-tenant-host']) ??
    requestHostname(req.headers['x-forwarded-host']) ??
    requestHostname(req.headers.referer) ??
    requestHostname(req.headers.referrer) ??
    fallback
  );
};
