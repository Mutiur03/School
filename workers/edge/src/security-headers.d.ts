/** Typings for security-headers.js. */

export const SECURITY_HEADERS: Readonly<Record<string, string>>;
export function withSecurityHeaders(response: Response): Response;
