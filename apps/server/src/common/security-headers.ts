import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Browser protections on every API response, refused and failed ones included. Browsers only honour
 * HSTS over https, so local http is not affected. Framing is off: PDFs are shown from the CDN or
 * from a blob, never by framing an API address.
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
};

export const securityHeaders = (_req: IncomingMessage, res: ServerResponse, next: () => void) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  next();
};
