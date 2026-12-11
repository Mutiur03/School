import { jest } from '@jest/globals';
import type { CallHandler, ExecutionContext } from '@nestjs/common';

const nameSentryRoute = jest.fn();
jest.unstable_mockModule('../config/sentry.js', () => ({ nameSentryRoute }));
const { SentryRouteInterceptor } = await import('./sentry-route.interceptor.js');

const run = (req: object) => {
  const ctx = { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
  const next = { handle: jest.fn() } as unknown as CallHandler;
  new SentryRouteInterceptor().intercept(ctx, next);
  return next;
};

afterEach(() => jest.clearAllMocks());

describe('SentryRouteInterceptor', () => {
  it('names the trace by route pattern, not the raw URL', () => {
    const next = run({
      method: 'GET',
      url: '/api/students/12',
      route: { path: '/api/students/:id' },
    });
    expect(nameSentryRoute).toHaveBeenCalledWith('GET /api/students/:id');
    expect(next.handle).toHaveBeenCalled();
  });

  it('leaves the name alone when no route matched', () => {
    run({ method: 'GET', url: '/x' });
    expect(nameSentryRoute).not.toHaveBeenCalled();
  });
});
