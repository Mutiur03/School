import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  ActivityChanges,
  ActivityEntry,
  ActivityItem,
  ActivityPage,
  ActivityPerson,
  ActivityRole,
} from '@school/shared-schemas';
import type { Prisma, PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../common/prisma.module.js';
import type { ActivityQueryDto, PlatformActivityQueryDto } from './dto/activity-query.dto.js';

const SELECT = {
  id: true,
  created_at: true,
  first_at: true,
  tries: true,
  actor_role: true,
  actor_id: true,
  actor_name: true,
  area: true,
  action: true,
  title: true,
  detail: true,
  client: true,
  device: true,
  location: true,
  ip: true,
  school: { select: { id: true, name: true } },
} as const;
type Row = Prisma.activity_logsGetPayload<{ select: typeof SELECT }>;

const PEOPLE_MAX = 300;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight in Dhaka at the start of a YYYY-MM-DD day. */
const dayStart = (day: string) => {
  const at = new Date(`${day}T00:00:00+06:00`);
  if (Number.isNaN(at.getTime())) throw new BadRequestException('Invalid date');
  return at;
};

/** What a school sees in place of a super admin's name. */
const PLATFORM_TEAM = 'Platform team';

const whereOf = (q: ActivityQueryDto, platform: boolean): Prisma.activity_logsWhereInput => {
  const [role, id] = q.who?.split(':') ?? [];
  const words = q.search?.trim().split(/\s+/).filter(Boolean) ?? [];
  return {
    ...(role ? { actor_role: role, ...(id ? { actor_id: Number(id) } : {}) } : {}),
    ...(q.area ? { area: q.area } : {}),
    ...(q.action ? { action: q.action } : {}),
    ...(q.from || q.to
      ? {
          created_at: {
            ...(q.from ? { gte: dayStart(q.from) } : {}),
            ...(q.to ? { lt: new Date(dayStart(q.to).getTime() + DAY_MS) } : {}),
          },
        }
      : {}),
    // Every word somewhere, so "rafiul seven" and "roll 12" both find the entry.
    AND: words.map((w) => ({
      OR: [
        { title: { contains: w, mode: 'insensitive' as const } },
        { detail: { contains: w, mode: 'insensitive' as const } },
        {
          actor_name: { contains: w, mode: 'insensitive' as const },
          // A school sees "Platform team", so it can't search the real name out either.
          ...(platform ? {} : { actor_role: { not: 'super_admin' } }),
        },
      ],
    })),
  };
};

/** `platform` = the super admin's own page: real super-admin names, IP addresses and the school. */
const present = (r: Row, platform: boolean): ActivityItem => ({
  id: r.id,
  at: r.created_at.toISOString(),
  first_at: r.first_at?.toISOString() ?? null,
  tries: r.tries,
  actor: {
    role: r.actor_role as ActivityRole,
    id: r.actor_role === 'super_admin' && !platform ? null : r.actor_id,
    name: r.actor_role === 'super_admin' && !platform ? PLATFORM_TEAM : r.actor_name,
  },
  area: r.area as ActivityItem['area'],
  action: r.action as ActivityItem['action'],
  title: r.title,
  detail: r.detail,
  client: r.client as ActivityItem['client'],
  device: r.device as ActivityItem['device'],
  location: r.location,
  ...(platform
    ? {
        ip: r.ip,
        school: r.school && { id: r.school.id, name: r.school.name },
      }
    : {}),
});

/** Reads the activity record. Writing is `ActivityRecorder`; nothing here changes an entry. */
@Injectable()
export class ActivityService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  findAll(schoolId: number, q: ActivityQueryDto) {
    return this.list({ ...whereOf(q, false), school_id: schoolId }, q, false);
  }

  findAllPlatform(q: PlatformActivityQueryDto) {
    return this.list(
      { ...whereOf(q, true), ...(q.school ? { school_id: q.school } : {}) },
      q,
      true,
    );
  }

  findOne(schoolId: number, id: number) {
    return this.one({ id, school_id: schoolId }, false);
  }

  findOnePlatform(id: number) {
    return this.one({ id }, true);
  }

  /** The "Who" filter. Students are left out: a school has hundreds, and search finds them. */
  async people(schoolId: number): Promise<ActivityPerson[]> {
    const people = await this.peopleOf({
      school_id: schoolId,
      actor_role: { in: ['admin', 'teacher'] },
    });
    return [...people, { key: 'super_admin', name: PLATFORM_TEAM, role: 'super_admin' }];
  }

  /** Teachers only once a school is picked, else the list is every teacher of every school. */
  peoplePlatform(school?: number) {
    return this.peopleOf({
      ...(school ? { school_id: school } : {}),
      actor_role: { in: ['super_admin', 'admin', ...(school ? ['teacher'] : [])] },
    });
  }

  private async list(
    where: Prisma.activity_logsWhereInput,
    q: ActivityQueryDto,
    platform: boolean,
  ): Promise<ActivityPage> {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    const [rows, total] = await Promise.all([
      this.prisma.activity_logs.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: SELECT,
      }),
      this.prisma.activity_logs.count({ where }),
    ]);
    return { items: rows.map((r) => present(r, platform)), page, limit, total };
  }

  private async one(
    where: Prisma.activity_logsWhereInput,
    platform: boolean,
  ): Promise<ActivityEntry> {
    const row = await this.prisma.activity_logs.findFirst({
      where,
      select: { ...SELECT, changes: true },
    });
    if (!row) throw new NotFoundException('Entry not found');
    return {
      ...present(row, platform),
      changes: row.changes as unknown as ActivityChanges | null,
    };
  }

  private async peopleOf(where: Prisma.activity_logsWhereInput): Promise<ActivityPerson[]> {
    const rows = await this.prisma.activity_logs.groupBy({
      by: ['actor_role', 'actor_id', 'actor_name'],
      where: { ...where, actor_id: { not: null } },
      _max: { created_at: true },
      orderBy: { _max: { created_at: 'desc' } },
      take: PEOPLE_MAX,
    });
    // Newest name first, so a renamed teacher shows once, under the current name.
    const byKey = new Map<string, ActivityPerson>();
    for (const r of rows) {
      const key = `${r.actor_role}:${r.actor_id}`;
      if (!byKey.has(key)) {
        byKey.set(key, { key, name: r.actor_name ?? key, role: r.actor_role as ActivityRole });
      }
    }
    const people = [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
    return [
      ...people,
      { key: 'public', name: 'Website visitors', role: 'public' },
      { key: 'unknown', name: 'Not signed in', role: 'unknown' },
    ];
  }
}
