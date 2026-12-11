/**
 * Pass the visitor's real IP to the backend. The worker's own request to the origin goes through
 * Cloudflare again, which adds hops to X-Forwarded-For, so counting hops on the server lands on a
 * Cloudflare address. Both headers below are overwritten here, so nothing the client sent
 * survives: `x-client-ip` is only honoured by the server together with the shared secret.
 */
export const applyClientIp = (headers: Headers, request: Request, secret?: string) => {
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) headers.set('x-forwarded-for', clientIp);
  else headers.delete('x-forwarded-for');
  headers.delete('x-client-ip');
  headers.delete('x-edge-secret');
  if (clientIp && secret) {
    headers.set('x-client-ip', clientIp);
    headers.set('x-edge-secret', secret);
  }
};
