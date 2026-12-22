/**
 * Browser protections for everything the worker answers: the pages and API it proxies, and its own
 * errors. A header the origin already sent is kept, so an app can be stricter than this.
 */
export const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
};

export const withSecurityHeaders = (response) => {
  // A WebSocket handshake must be returned as is: copying the response drops the socket.
  if (response.status === 101 || response.webSocket) return response;

  // `new Response(body, response)` keeps status, repeated Set-Cookie headers and the stream.
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!secured.headers.has(name)) secured.headers.set(name, value);
  }
  return secured;
};
