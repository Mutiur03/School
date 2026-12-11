import { BadRequestException } from '@nestjs/common';
import type { NodeRequest as Request, NodeResponse as Response } from '@nestjs/platform-node';
import { assertSuperAdminHostAllowed } from '@/utils/superAdminDomain.js';
import { authClientOf, UnsupportedClientError, type AuthClient } from './auth-tokens.js';
import type { AuthSession } from './auth.service.js';
import { sendRefreshToken } from './refresh-cookie.js';

export const clientOf = (req: Request): AuthClient => {
  try {
    return authClientOf(req);
  } catch (error) {
    if (error instanceof UnsupportedClientError)
      throw new BadRequestException('Unsupported client');
    throw error;
  }
};

/** Web: HttpOnly cookie only. Native: JSON body only (a native caller never reads cookies). */
export const refreshTokenOf = (
  req: Request,
  cookie: string | undefined,
  client: AuthClient,
): string | undefined => {
  if (client === 'native') {
    const token = req.body?.refreshToken;
    return typeof token === 'string' && token.length > 0 ? token : undefined;
  }
  return cookie;
};

/** Login/refresh response body. Web gets the refresh token as a cookie, native in the body. */
export const sessionBody = (
  res: Response,
  client: AuthClient,
  { accessToken, refreshToken, user }: AuthSession,
) => {
  if (client === 'native') return { accessToken, refreshToken, user };
  sendRefreshToken(res, refreshToken);
  return { accessToken, user };
};

export const isSuperAdminHost = (req: Request) =>
  assertSuperAdminHostAllowed(req).then(
    () => true,
    () => false,
  );
