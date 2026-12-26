import { jest } from '@jest/globals';
import type Redis from 'ioredis';
import { LiveChangesService, parseChange } from './live-changes.service.js';

const setup = () => {
  const redis = { del: jest.fn(async () => 1) };
  const svc = new LiveChangesService(redis as unknown as Redis);
  const receive = (payload: string) => (svc as any).receive(payload) as Promise<void>;
  return { svc, redis, receive };
};

describe('LiveChangesService', () => {
  beforeEach(() => jest.useFakeTimers({ now: 1_000 }));
  afterEach(() => jest.useRealTimers());

  it('parses trigger payloads and ignores anything else', () => {
    expect(parseChange('marks|12')).toEqual({ table: 'marks', schoolId: 12 });
    expect(parseChange('exam_types|')).toEqual({ table: 'exam_types', schoolId: null });
    expect(parseChange('marks')).toBeNull();
    expect(parseChange('marks|x')).toBeNull();
  });

  it('keeps ages per school, with shared tables for all and everything for the platform', async () => {
    const { svc, receive } = setup();
    await receive('marks|1');
    jest.setSystemTime(1_300);
    await receive('marks|2');
    await receive('exam_types|');
    jest.setSystemTime(1_500);
    expect(svc.ages(1)).toEqual({ marks: 500, exam_types: 200 });
    expect(svc.ages(3)).toEqual({ exam_types: 200 });
    expect(svc.ages(null)).toEqual({ marks: 200, exam_types: 200 });
  });

  it('clears the cached copy before announcing the change', async () => {
    const { svc, redis, receive } = setup();
    const order: string[] = [];
    redis.del.mockImplementation(async () => (order.push('del'), 1));
    svc.onChange = () => order.push('announce');
    await receive('school_classes|4');
    expect(redis.del).toHaveBeenCalledWith('school:info:4');
    await receive('school_subscriptions|4');
    expect(redis.del).toHaveBeenCalledWith('school:subscription:4');
    expect(order).toEqual(['del', 'announce', 'del', 'announce']);
    await receive('marks|4');
    expect(redis.del).toHaveBeenCalledTimes(2);
  });

  it('covers nothing until it listens', () => {
    expect(setup().svc.coveredMs()).toBe(0);
  });
});
