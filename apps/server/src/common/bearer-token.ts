import type { NodeRequest as Request } from '@nestjs/platform-node';

/**
 * Token of an `Authorization: Bearer <token>` header; undefined for a missing header or any other
 * scheme. The scheme is case-insensitive (RFC 9110). Every guard and middleware must read the token
 * through this helper: when they parsed it differently, `bearer <token>` was signed in for `Auth()`
 * but invisible to the subscription lock.
 */
export const bearerTokenOf = (req: Pick<Request, 'headers'>): string | undefined =>
  /^Bearer +(\S+)$/i.exec(req.headers.authorization?.trim() ?? '')?.[1];
