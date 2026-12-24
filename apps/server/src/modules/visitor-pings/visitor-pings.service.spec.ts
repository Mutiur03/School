import { jest } from '@jest/globals';
import { VisitorPingsService } from './visitor-pings.service.js';

describe('VisitorPingsService', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('counts each tab once, per school, until it stops pinging', () => {
    const s = new VisitorPingsService();
    expect(s.create(1, 'a')).toEqual({ next_ms: 60_000 });
    s.create(1, 'a');
    s.create(1, 'b');
    s.create(2, 'a');
    expect([s.count(1), s.count(2), s.count(3)]).toEqual([2, 1, 0]);

    jest.advanceTimersByTime(100_000);
    s.create(1, 'a');
    jest.advanceTimersByTime(60_000); // b last seen 160 s ago, a 60 s ago
    expect([s.count(1), s.count(2)]).toEqual([1, 0]);
  });

  it('slows pings down when busy, keeps slow tabs counted, and caps the tabs it holds', () => {
    const s = new VisitorPingsService();
    for (let i = 0; i < 3000; i++) s.create(1, `t${i}`);
    expect(s.create(1, 't0')).toEqual({ next_ms: 150_000 });
    jest.advanceTimersByTime(300_000);
    expect(s.count(1)).toBeGreaterThan(0); // t0 has missed only one 150 s ping

    for (let i = 0; i < 20_100; i++) s.create(2, `t${i}`);
    expect(s.count(2)).toBe(20_000);
    expect(s.create(2, 't0')).toEqual({ next_ms: 300_000 });
  });
});
