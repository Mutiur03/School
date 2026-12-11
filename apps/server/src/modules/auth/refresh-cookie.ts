import type { NodeCookieOptions, NodeResponse as Response } from '@nestjs/platform-node';
import { env } from '@/config/env.js';

const isProduction = () => process.env.NODE_ENV === 'production';

/** Web only: the refresh token lives in an HttpOnly cookie, never in the body. */
export const sendRefreshToken = (res: Response, token: string) => {
  res.cookie('refreshToken', token, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: isProduction() ? 'strict' : 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
};

/** Clears every cookie variant ever issued (domain / partitioned / sameSite changed over time). */
export const clearRefreshToken = (res: Response) => {
  const prod = isProduction();
  const domain = env.DOMAIN || undefined;
  const base = { httpOnly: true, secure: prod, path: '/' } as const;
  const strict = prod ? 'strict' : 'lax';
  const none = prod ? 'none' : 'lax';
  const variants: NodeCookieOptions[] = [
    { ...base, sameSite: strict, domain, partitioned: prod },
    { ...base, sameSite: strict, domain },
    { ...base, sameSite: strict },
    { ...base, sameSite: strict, partitioned: prod },
    // legacy 'none' variants — clears cookies set before the sameSite change
    { ...base, sameSite: none, domain, partitioned: prod },
    { ...base, sameSite: none },
    { httpOnly: true, secure: false, sameSite: 'lax', path: '/' },
  ];
  for (const options of variants) res.clearCookie('refreshToken', options);
};
