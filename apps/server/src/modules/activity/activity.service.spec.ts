import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { ActivityPurgeService } from './activity-purge.service.js';
import { ActivityService } from './activity.service.js';

const row = (over: object = {}) => ({
  id: 1,
  created_at: new Date('2026-12-24T09:41:00Z'),
  first_at: null,
  tries: 1,
  actor_role: 'super_admin',
  actor_id: 2,
  actor_name: 'boss@example.test',
  area: 'sms',
  action: 'changed',
  title: 'Approved an SMS top-up',
  detail: '2,000 texts',
  client: 'web',
  device: null,
  location: 'Dhaka, Bangladesh',
  ip: '103.4.145.2',
  school: { id: 7, name: 'School A' },
  ...over,
});

const setup = (rows: object[] = [row()]) => {
  const activity_logs = {
    findMany: jest.fn(async (_a: any) => rows),
    findFirst: jest.fn(async (_a: any) => rows[0] ?? null),
    count: jest.fn(async (_a: any) => rows.length),
    groupBy: jest.fn(async (_a: any) => rows),
    deleteMany: jest.fn(async (_a: any) => ({ count: 0 })),
  };
  const prisma = { activity_logs } as unknown as PrismaClient;
  return { activity_logs, prisma, service: new ActivityService(prisma) };
};

describe('ActivityService', () => {
  it('a school admin always reads one school, whatever the filters', async () => {
    const { service, activity_logs } = setup();
    await service.findAll(7, {
      search: 'roll 12',
      who: 'teacher:4',
      area: 'fees',
      action: 'changed',
      from: '2026-12-18',
      to: '2026-12-24',
      page: 2,
      limit: 10,
      school: 8,
    } as any);
    const args = activity_logs.findMany.mock.calls[0]![0];
    expect(args.where).toMatchObject({
      school_id: 7,
      actor_role: 'teacher',
      actor_id: 4,
      area: 'fees',
      action: 'changed',
      created_at: {
        gte: new Date('2026-12-17T18:00:00Z'),
        lt: new Date('2026-12-24T18:00:00Z'),
      },
    });
    expect(args.where.AND).toHaveLength(2);
    expect(args).toMatchObject({ skip: 10, take: 10 });
    expect(activity_logs.count.mock.calls[0]![0].where).toEqual(args.where);
  });

  it('a school sees the platform team, not the person, and no address', async () => {
    const { service, activity_logs } = setup();
    const { items } = await service.findAll(7, { search: 'boss' });
    expect(items[0]!.actor).toEqual({ role: 'super_admin', id: null, name: 'Platform team' });
    expect(items[0]).not.toHaveProperty('ip');
    expect(items[0]).not.toHaveProperty('school');
    expect(JSON.stringify(items)).not.toContain('boss@');
    // Nor can it find the name out by searching for it.
    expect(activity_logs.findMany.mock.calls[0]![0].where.AND[0].OR[2]).toMatchObject({
      actor_role: { not: 'super_admin' },
    });
  });

  it('the super admin sees the person, the address and the school', async () => {
    const { service, activity_logs } = setup();
    const { items } = await service.findAllPlatform({ school: 7 });
    expect(items[0]).toMatchObject({
      actor: { name: 'boss@example.test' },
      ip: '103.4.145.2',
      school: { id: 7, name: 'School A' },
    });
    expect(activity_logs.findMany.mock.calls[0]![0].where.school_id).toBe(7);
  });

  it('one entry is looked up inside the school', async () => {
    const { service, activity_logs } = setup([]);
    await expect(service.findOne(7, 99)).rejects.toMatchObject({ status: 404 });
    expect(activity_logs.findFirst.mock.calls[0]![0].where).toEqual({ id: 99, school_id: 7 });
  });

  it('a renamed person shows once, under the newest name', async () => {
    const { service } = setup([
      { actor_role: 'teacher', actor_id: 4, actor_name: 'New Name' },
      { actor_role: 'teacher', actor_id: 4, actor_name: 'Old Name' },
    ]);
    const people = await service.people(7);
    expect(people.map((p) => p.name)).toEqual([
      'New Name',
      'Website visitors',
      'Not signed in',
      'Platform team',
    ]);
  });

  it('rejects a day that does not exist', () => {
    const { service } = setup();
    expect(() => service.findAll(7, { from: '2026-13-45' })).toThrow('Invalid date');
  });
});

it('the purge removes entries older than a year', async () => {
  const { prisma, activity_logs } = setup();
  await new ActivityPurgeService(prisma).run(new Date('2026-12-24T00:00:00Z'));
  expect(activity_logs.deleteMany).toHaveBeenCalledWith({
    where: { created_at: { lt: new Date('2025-12-24T00:00:00Z') } },
  });
});
