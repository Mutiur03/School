import {
  REFRESH_PATH,
  LOGOUT_PATH,
  buildCorsHeaders,
  isPasswordResetPath,
  jsonResponse,
  parseCookies,
  resolveCorsOrigin,
  tryHandleAuthSession,
  withCors,
} from './auth-proxy.js';
import { applyClientIp } from './client-ip.js';
import { isWebSocketUpgrade } from './websocket.js';
import { logRequest, now, requestId } from './log.js';

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '');
const API_PREFIXES = ['/api', '/uploads'];

export type TenantEnv = {
  BACKEND_URL: string;
  EDGE_SECRET?: string;
  CLIENT_HOST_SUFFIX?: string;
  CLIENT_PAGES_ORIGIN?: string;
  EXPO_DASHBOARD_HOST_SUFFIX?: string;
  EXPO_DASHBOARD_PAGES_ORIGIN?: string;
};

const getTenantSlug = (hostname: string, tenantHostSuffix: string) => {
  const suffix = tenantHostSuffix.toLowerCase();
  const lowerHostname = hostname.toLowerCase();

  if (!lowerHostname.endsWith(suffix)) return null;

  const slug = lowerHostname.slice(0, -suffix.length).trim();
  return slug || null;
};

const buildTargetUrl = ({
  requestUrl,
  targetOrigin,
}: {
  requestUrl: URL;
  targetOrigin: string;
}) => {
  const targetUrl = new URL(requestUrl.toString());
  const origin = new URL(targetOrigin);

  targetUrl.protocol = origin.protocol;
  targetUrl.hostname = origin.hostname;
  targetUrl.port = origin.port;

  return targetUrl;
};

/** Keep HTML shells out of Cloudflare edge cache so deploys show up immediately. */
const withHtmlNoStore = (response: Response) => {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('text/html')) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  headers.set('CDN-Cache-Control', 'no-store');
  headers.set('Cloudflare-CDN-Cache-Control', 'no-store');

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

const logAndReturn = ({
  response,
  id,
  startTime,
  requestUrl,
  targetUrl,
  method,
  slug,
  backendProxy,
  branch,
}: {
  response: Response;
  id: string;
  startTime: number;
  requestUrl: URL;
  targetUrl: URL;
  method: string;
  slug: string;
  backendProxy: boolean;
  branch: string;
}) => {
  logRequest(response.status >= 500 ? 'error' : 'info', 'edge.tenant.response', {
    id,
    method,
    host: requestUrl.hostname,
    path: requestUrl.pathname,
    search: requestUrl.search,
    slug,
    branch,
    backendProxy,
    targetOrigin: targetUrl.origin,
    targetPath: targetUrl.pathname,
    status: response.status,
    durationMs: now() - startTime,
  });

  return response;
};

const cloneHeaders = ({
  request,
  originalHost,
  slug,
}: {
  request: Request;
  originalHost: string;
  slug: string;
}) => {
  const headers = new Headers(request.headers);
  headers.set('x-school-subdomain', slug);
  headers.set('x-tenant-host', originalHost);
  headers.set('x-forwarded-host', originalHost);

  return headers;
};

const shouldProxyToBackend = (pathname: string) =>
  API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

const forwardRequest = (request: Request, targetUrl: URL, headers: Headers) =>
  fetch(
    new Request(targetUrl.toString(), {
      method: request.method,
      headers,
      body: request.body,
      redirect: 'manual',
      cf: request.cf,
    }),
  );

export const resolveTenantTarget = (
  hostname: string,
  env: TenantEnv,
): { slug: string; origin: string } | null => {
  // Comma-separated: the client site is served on several domains.
  const clientSlug = String(env.CLIENT_HOST_SUFFIX || '-school.torongo.dev')
    .split(',')
    .map((suffix) => getTenantSlug(hostname, suffix.trim()))
    .find(Boolean);
  if (clientSlug) {
    return {
      slug: clientSlug,
      origin: trimTrailingSlash(
        String(env.CLIENT_PAGES_ORIGIN || 'https://school-client-test.vercel.app').trim(),
      ),
    };
  }

  // Expo web dashboard (`<slug>-dashboard.torongo.dev`), same backend and auth flow.
  const expoSlug = env.EXPO_DASHBOARD_HOST_SUFFIX
    ? getTenantSlug(hostname, String(env.EXPO_DASHBOARD_HOST_SUFFIX).trim().toLowerCase())
    : null;
  if (expoSlug && env.EXPO_DASHBOARD_PAGES_ORIGIN) {
    return {
      slug: expoSlug,
      origin: trimTrailingSlash(String(env.EXPO_DASHBOARD_PAGES_ORIGIN).trim()),
    };
  }

  return null;
};

const sessionBranch = (pathname: string) => {
  if (pathname === REFRESH_PATH) return 'refresh';
  if (pathname === LOGOUT_PATH) return 'logout';
  return 'login';
};

export const handleTenant = async (request: Request, env: TenantEnv): Promise<Response> => {
  const id = requestId(request);
  const startTime = now();
  const requestUrl = new URL(request.url);
  try {
    const target = resolveTenantTarget(requestUrl.hostname, env);

    if (!target) {
      const response = new Response('Unknown tenant host', { status: 404 });
      logRequest('warn', 'edge.tenant.response', {
        id,
        method: request.method,
        host: requestUrl.hostname,
        path: requestUrl.pathname,
        search: requestUrl.search,
        branch: 'unknown-tenant',
        status: response.status,
        durationMs: now() - startTime,
      });
      return response;
    }

    const backendOrigin = trimTrailingSlash(String(env.BACKEND_URL).trim());
    const backendProxy = shouldProxyToBackend(requestUrl.pathname);

    const targetUrl = buildTargetUrl({
      requestUrl,
      targetOrigin: backendProxy ? backendOrigin : target.origin,
    });
    const originHeader = request.headers.get('Origin');
    const origin = resolveCorsOrigin(originHeader, requestUrl);
    const corsHeaders = buildCorsHeaders(origin);

    const finish = (response: Response, branch: string) =>
      logAndReturn({
        response,
        id,
        startTime,
        requestUrl,
        targetUrl,
        method: request.method,
        slug: target.slug,
        backendProxy,
        branch,
      });

    if (request.method === 'OPTIONS') {
      const requestedHeaders = request.headers.get('Access-Control-Request-Headers');
      corsHeaders.set('Access-Control-Allow-Headers', requestedHeaders || 'Content-Type');

      if (backendProxy) {
        return finish(new Response(null, { status: 204, headers: corsHeaders }), 'options');
      }

      return finish(
        await forwardRequest(request, targetUrl, new Headers(request.headers)),
        'pages-options',
      );
    }

    const headers = cloneHeaders({
      request,
      originalHost: requestUrl.hostname,
      slug: target.slug,
    });

    if (backendProxy) {
      headers.set('origin', `${requestUrl.protocol}//${requestUrl.hostname}`);
      headers.set('referer', `${requestUrl.origin}/`);
      headers.set('x-forwarded-host', requestUrl.hostname);
      headers.set('x-tenant-host', requestUrl.hostname);
      applyClientIp(headers, request, env.EDGE_SECRET);

      if (!requestUrl.pathname.startsWith('/api')) {
        return finish(await forwardRequest(request, targetUrl, headers), 'uploads-proxy');
      }

      // WebSocket: pass the handshake through untouched, no CORS wrap (it would drop the socket).
      if (isWebSocketUpgrade(request)) {
        headers.delete('host');
        return finish(await forwardRequest(request, targetUrl, headers), 'ws-proxy');
      }

      headers.delete('host');
      headers.delete('content-length');

      const cookies = parseCookies(request.headers.get('cookie'));

      const sessionResponse = await tryHandleAuthSession({
        request,
        pathname: requestUrl.pathname,
        headers,
        cookies,
        origin,
        corsHeaders,
        forward: (req: Request, hdrs: Headers) => forwardRequest(req, targetUrl, hdrs),
        logoutFailOn401: false,
      });
      if (sessionResponse) {
        return finish(sessionResponse, sessionBranch(requestUrl.pathname));
      }

      if (!isPasswordResetPath(requestUrl.pathname)) {
        const authorization = headers.get('Authorization');
        if (authorization?.toLowerCase().startsWith('bearer ')) {
          headers.delete('cookie');
        }
      }

      const backendResponse = await forwardRequest(request, targetUrl, headers);

      if (backendResponse.status === 401) {
        return finish(jsonResponse({ success: false }, 401, corsHeaders), 'api-unauthorized');
      }

      return finish(withCors(backendResponse, origin), 'api-proxy');
    }

    headers.delete('host');
    headers.delete('content-length');

    return finish(
      withHtmlNoStore(await forwardRequest(request, targetUrl, headers)),
      'pages-proxy',
    );
  } catch (error) {
    logRequest('error', 'edge.tenant.error', {
      id,
      method: request.method,
      host: requestUrl.hostname,
      path: requestUrl.pathname,
      search: requestUrl.search,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      durationMs: now() - startTime,
    });

    return new Response('Internal worker error', { status: 500 });
  }
};
