import { bearerTokenOf } from './bearer-token.js';

const of = (authorization?: string) => bearerTokenOf({ headers: { authorization } } as any);

describe('bearerTokenOf', () => {
  it.each(['Bearer a.b.c', 'bearer a.b.c', 'BEARER a.b.c', 'Bearer   a.b.c'])('%s', (h) => {
    expect(of(h)).toBe('a.b.c');
  });

  it.each([undefined, '', 'Bearer', 'Bearer ', 'a.b.c', 'Basic a.b.c', 'Token a.b.c', 'xBearer a'])(
    '%s → no token',
    (h) => {
      expect(of(h)).toBeUndefined();
    },
  );
});
