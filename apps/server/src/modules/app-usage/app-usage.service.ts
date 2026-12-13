import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import { PRISMA } from '../../common/prisma.module.js';
import { dhakaDay } from './app-usage.recorder.js';
import { AppVersionSource, statusOf, type BuildInfo, type VersionStatus } from './app-versions.js';

const DAYS = 28;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Friday and Saturday: the default weekly off days (most schools keep them). */
const OFF_DAYS = new Set([5, 6]);
const NEWEST = 4;
const BLOCKED_SHOWN = 3;
const ROLE_LABEL: Record<string, string> = {
  student: 'Student',
  teacher: 'Teacher',
  admin: 'Admin',
};

export type PhoneFilter = 'all' | VersionStatus;

type DeviceRow = {
  id: number;
  user_role: string;
  user_id: number;
  school_id: number;
  device: unknown;
  channel: string | null;
  runtime: string | null;
  first_seen_at: Date;
  last_seen_at: Date;
};

const dayDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
const addDays = (day: string, n: number) =>
  new Date(dayDate(day).getTime() + n * DAY_MS).toISOString().slice(0, 10);
const avg = (xs: number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;

/**
 * The platform App usage page: how many people use the app, who installed it and which version
 * they are on. Reads app_devices / app_active_days (written by the auth guard) in the super-admin
 * RLS context the platform route runs in, and asks the updates worker which builds are current.
 */
@Injectable()
export class AppUsageService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly versions: AppVersionSource,
  ) {}

  async summary(now: Date = new Date()) {
    const today = dhakaDay(now);
    const from = addDays(today, -(DAYS - 1));
    const weekFrom = addDays(today, -6);
    const monthAgo = new Date(now.getTime() - 30 * DAY_MS);

    // $queryRaw skips the RLS extension and the table forces RLS, so the raw counts run in an
    // rlsTransaction (super-admin GUCs set on that connection) or they see no rows.
    const [[daily, todayRow, weekBySchool], firstDay, devices, schools] = await Promise.all([
      rlsTransaction((tx) =>
        Promise.all([
          tx.$queryRaw<{ day: Date; people: number }[]>`
            SELECT "day", COUNT(DISTINCT ("user_role", "user_id"))::int AS people
            FROM "app_active_days" WHERE "day" >= ${from}::date
            GROUP BY "day"`,
          tx.$queryRaw<{ people: number; app: number }[]>`
            SELECT COUNT(DISTINCT ("user_role", "user_id"))::int AS people,
                   COUNT(DISTINCT ("user_role", "user_id")) FILTER (WHERE "client" = 'native')::int AS app
            FROM "app_active_days" WHERE "day" = ${today}::date`,
          tx.$queryRaw<{ school_id: number; people: number }[]>`
            SELECT "school_id", COUNT(DISTINCT ("user_role", "user_id"))::int AS people
            FROM "app_active_days" WHERE "day" >= ${weekFrom}::date
            GROUP BY "school_id"`,
        ]),
      ),
      this.prisma.app_active_days.findFirst({ orderBy: { day: 'asc' }, select: { day: true } }),
      this.prisma.app_devices.findMany({
        select: {
          id: true,
          user_role: true,
          user_id: true,
          school_id: true,
          device: true,
          channel: true,
          runtime: true,
          first_seen_at: true,
          last_seen_at: true,
        },
      }),
      this.prisma.school.findMany({ select: { id: true, name: true, shortName: true } }),
    ]);

    const perDay = new Map(daily.map((d) => [d.day.toISOString().slice(0, 10), d.people]));
    const countingSince = firstDay ? firstDay.day.toISOString().slice(0, 10) : null;
    const days = Array.from({ length: DAYS }, (_, i) => {
      const day = addDays(from, i);
      const counted = countingSince !== null && day >= countingSince;
      return {
        day,
        people: counted ? (perDay.get(day) ?? 0) : null,
        off: OFF_DAYS.has(dayDate(day).getUTCDay()),
      };
    });
    const schoolDays = days.filter((d) => !d.off && d.day !== today && d.people !== null);
    const usual = avg(schoolDays.slice(-5).map((d) => d.people!));
    const earlier =
      schoolDays.length >= 15 ? avg(schoolDays.slice(0, 5).map((d) => d.people!)) : null;

    const people = todayRow[0]?.people ?? 0;
    const app = todayRow[0]?.app ?? 0;
    const week = new Map(weekBySchool.map((r) => [r.school_id, r.people]));
    const schoolName = new Map(schools.map((s) => [s.id, s.shortName?.trim() || s.name]));

    const status = await this.statuses(devices);
    const versions = { upToDate: 0, updateWaiting: 0, cantOpen: 0, unknown: 0 };
    for (const d of devices) versions[status.get(d.id)!.status]++;

    const roles = { student: 0, teacher: 0, admin: 0 };
    const newRoles = { student: 0, teacher: 0, admin: 0 };
    for (const d of devices) {
      if (!(d.user_role in roles)) continue;
      const r = d.user_role as keyof typeof roles;
      roles[r]++;
      if (d.first_seen_at >= monthAgo) newRoles[r]++;
    }

    const newest = [...devices]
      .sort((a, b) => b.first_seen_at.getTime() - a.first_seen_at.getTime())
      .slice(0, NEWEST);
    const blocked = devices
      .filter((d) => status.get(d.id)!.status === 'cantOpen')
      .sort((a, b) => b.last_seen_at.getTime() - a.last_seen_at.getTime());

    return {
      updatedAt: now.toISOString(),
      today,
      countingSince,
      totals: {
        phones: devices.length,
        peopleToday: people,
        appToday: app,
        webToday: people - app,
        newThisMonth: newRoles.student + newRoles.teacher + newRoles.admin,
        cantOpen: versions.cantOpen,
      },
      days,
      usualSchoolDay: usual,
      monthAgoSchoolDay: earlier,
      schools: schools
        .map((s) => ({
          id: s.id,
          name: schoolName.get(s.id)!,
          peopleThisWeek: week.get(s.id) ?? 0,
        }))
        .sort((a, b) => b.peopleThisWeek - a.peopleThisWeek || a.name.localeCompare(b.name)),
      roles,
      newRoles,
      versions,
      downloadUrl: this.downloadUrl(status),
      newest: await this.people(newest, status, schoolName, today),
      cantOpen: await this.people(blocked.slice(0, BLOCKED_SHOWN), status, schoolName, today),
    };
  }

  /** Every phone, or those in one version group, newest activity first. For "See all". */
  async phones(filter: PhoneFilter, now: Date = new Date()) {
    const [devices, schools] = await Promise.all([
      this.prisma.app_devices.findMany({ orderBy: { last_seen_at: 'desc' } }),
      this.prisma.school.findMany({ select: { id: true, name: true, shortName: true } }),
    ]);
    const status = await this.statuses(devices);
    const picked = devices.filter((d) => filter === 'all' || status.get(d.id)!.status === filter);
    const schoolName = new Map(schools.map((s) => [s.id, s.shortName?.trim() || s.name]));
    return this.people(picked, status, schoolName, dhakaDay(now));
  }

  private async statuses(devices: Pick<DeviceRow, 'id' | 'channel' | 'runtime'>[]) {
    const pairs = new Map<string, Promise<BuildInfo | null>>();
    for (const d of devices) {
      if (!d.channel || !d.runtime) continue;
      const key = `${d.channel}\n${d.runtime}`;
      if (!pairs.has(key)) pairs.set(key, this.versions.lookup(d.channel, d.runtime));
    }
    const infos = new Map<string, BuildInfo | null>();
    await Promise.all([...pairs].map(async ([k, p]) => infos.set(k, await p)));
    return new Map(
      devices.map((d) => {
        const info =
          d.channel && d.runtime ? (infos.get(`${d.channel}\n${d.runtime}`) ?? null) : null;
        return [d.id, { info, status: statusOf(info, d.runtime) }] as const;
      }),
    );
  }

  /** The newest APK to send people who can't open the app: production first. */
  private downloadUrl(status: Map<number, { info: BuildInfo | null }>) {
    let url: string | null = null;
    for (const { info } of status.values()) {
      if (!info?.latest) continue;
      if (info.latest.url.includes('/production/')) return info.latest.url;
      url ??= info.latest.url;
    }
    return url;
  }

  /** Rows the page lists: name, role, school, phone, version, first and last use. */
  private async people(
    rows: DeviceRow[],
    status: Map<number, { info: BuildInfo | null; status: VersionStatus }>,
    schoolName: Map<number, string>,
    today: string,
  ) {
    const ids = (role: string) => rows.filter((r) => r.user_role === role).map((r) => r.user_id);
    const [students, teachers, admins, web] = await Promise.all([
      this.prisma.students.findMany({
        where: { id: { in: ids('student') } },
        select: { id: true, name: true },
      }),
      this.prisma.teachers.findMany({
        where: { id: { in: ids('teacher') } },
        select: { id: true, name: true },
      }),
      this.prisma.admin.findMany({
        where: { id: { in: ids('admin') } },
        select: { id: true, username: true },
      }),
      rows.length
        ? this.prisma.app_active_days.findMany({
            where: {
              client: 'web',
              OR: rows.map((r) => ({ user_role: r.user_role, user_id: r.user_id })),
            },
            orderBy: { day: 'desc' },
            distinct: ['user_role', 'user_id'],
            select: { user_role: true, user_id: true, day: true },
          })
        : Promise.resolve([]),
    ]);
    const name = new Map<string, string>([
      ...students.map((s) => [`student:${s.id}`, s.name] as const),
      ...teachers.map((t) => [`teacher:${t.id}`, t.name] as const),
      ...admins.map((a) => [`admin:${a.id}`, a.username] as const),
    ]);
    const webDay = new Map(
      web.map((w) => [`${w.user_role}:${w.user_id}`, w.day.toISOString().slice(0, 10)]),
    );
    return rows.map((r) => {
      const key = `${r.user_role}:${r.user_id}`;
      const s = status.get(r.id);
      const device = (r.device ?? {}) as { name?: string; os?: string };
      const lastWeb = webDay.get(key) ?? null;
      return {
        id: r.id,
        name: name.get(key) ?? 'Unknown person',
        role: ROLE_LABEL[r.user_role] ?? r.user_role,
        school: schoolName.get(r.school_id) ?? '',
        phone: device.name ?? null,
        os: device.os ?? null,
        status: s?.status ?? 'unknown',
        build: s?.info?.build ?? null,
        firstSeenAt: r.first_seen_at.toISOString(),
        lastSeenAt: r.last_seen_at.toISOString(),
        lastWebDay: lastWeb,
        usedWebToday: lastWeb === today,
      };
    });
  }
}
