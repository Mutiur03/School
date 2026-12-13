import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import { PRISMA } from '../../common/prisma.module.js';
import { dhakaDay } from './app-usage.recorder.js';
import { AuthSessionStore } from '../auth/auth-sessions.js';
import { AppVersionSource, statusOf, type BuildInfo, type VersionStatus } from './app-versions.js';

const DEFAULT_RANGE = 28;
const RANGES = [7, 28, 90];
const QUIET_SHOWN = 10;
const EXPORT_MAX = 20000;
const SEARCH_SHOWN = 8;
const IDLE_SHOWN = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Friday and Saturday: the default weekly off days (most schools keep them). */
const OFF_DAYS = new Set([5, 6]);
const NEWEST = 4;
const WEB_USERS_SHOWN = 10;
const SESSIONS_SHOWN = 10;
const BLOCKED_SHOWN = 3;
const ROLE_LABEL: Record<string, string> = {
  student: 'Student',
  teacher: 'Teacher',
  admin: 'Admin',
};

export type PhoneFilter = 'all' | VersionStatus;

/** What the page can narrow everything to. `client` only applies to activity, not to phones. */
export interface UsageFilters {
  range: number;
  school?: number;
  role?: string;
  client?: 'native' | 'web';
}

/** Query strings (all optional text) to a clean filter set. Unknown values fall back. */
export function toFilters(q: {
  range?: string;
  school?: string;
  role?: string;
  client?: string;
}): UsageFilters {
  const range = Number(q.range);
  const school = Number(q.school);
  return {
    range: RANGES.includes(range) ? range : DEFAULT_RANGE,
    school: Number.isInteger(school) && school > 0 ? school : undefined,
    role: q.role && q.role in ROLE_LABEL ? q.role : undefined,
    client: q.client === 'native' || q.client === 'web' ? q.client : undefined,
  };
}

/** Prisma `where` for app_active_days / auth_sessions rows. */
const activityWhere = (f: UsageFilters, withSchool = true) => ({
  ...(withSchool && f.school ? { school_id: f.school } : {}),
  ...(f.role ? { user_role: f.role } : {}),
  ...(f.client ? { client: f.client } : {}),
});

/** The same narrowing as SQL, appended after a WHERE that already has a condition. */
const activitySql = (f: UsageFilters, withSchool = true) =>
  Prisma.sql`${withSchool && f.school ? Prisma.sql`AND "school_id" = ${f.school}` : Prisma.empty}
    ${f.role ? Prisma.sql`AND "user_role" = ${f.role}` : Prisma.empty}
    ${f.client ? Prisma.sql`AND "client" = ${f.client}` : Prisma.empty}`;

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

/** Set bits in a minutes mask: the minutes of that hour the person was active. */
const popcount = (n: bigint) => {
  let c = 0;
  for (; n > 0n; n >>= 1n) c += Number(n & 1n);
  return c;
};

/**
 * Active minutes per person from hour rows. A minute that both the app and the website were
 * used in counts once: the masks of one person and hour are OR-ed before counting.
 */
function activeMinutes(
  rows: { user_role: string; user_id: number; day: Date; hour: number; minutes: bigint }[],
) {
  const masks = new Map<string, bigint>();
  for (const r of rows) {
    const k = `${r.user_role}:${r.user_id}:${r.day.toISOString()}:${r.hour}`;
    masks.set(k, (masks.get(k) ?? 0n) | r.minutes);
  }
  const per = new Map<string, number>();
  for (const [k, m] of masks) {
    const who = k.split(':').slice(0, 2).join(':');
    per.set(who, (per.get(who) ?? 0) + popcount(m));
  }
  return per;
}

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

  async summary(f: UsageFilters = { range: DEFAULT_RANGE }, now: Date = new Date()) {
    const today = dhakaDay(now);
    const from = addDays(today, -(f.range - 1));
    // One extra week before the range, so every day can be compared with the same weekday before.
    const dataFrom = addDays(from, -7);
    const weekFrom = addDays(today, -6);
    const prevWeekFrom = addDays(today, -13);
    const monthFrom = addDays(today, -27);
    const monthAgo = new Date(now.getTime() - 30 * DAY_MS);
    const hoursFrom = addDays(today, -29);
    const af = activitySql(f);
    const afAnySchool = activitySql(f, false);

    // $queryRaw skips the RLS extension and the table forces RLS, so the raw counts run in an
    // rlsTransaction (super-admin GUCs set on that connection) or they see no rows.
    const [[daily, todayRow, weekBySchool, weekRet, hourRows], firstDay, devices, schools, totals] =
      await Promise.all([
        rlsTransaction((tx) =>
          Promise.all([
            tx.$queryRaw<{ day: Date; people: number }[]>`
              SELECT "day", COUNT(DISTINCT ("user_role", "user_id"))::int AS people
              FROM "app_active_days" WHERE "day" >= ${dataFrom}::date ${af}
              GROUP BY "day"`,
            tx.$queryRaw<{ people: number; app: number; web: number }[]>`
              SELECT COUNT(DISTINCT ("user_role", "user_id"))::int AS people,
                     COUNT(DISTINCT ("user_role", "user_id")) FILTER (WHERE "client" = 'native')::int AS app,
                     COUNT(DISTINCT ("user_role", "user_id")) FILTER (WHERE "client" = 'web')::int AS web
              FROM "app_active_days" WHERE "day" = ${today}::date ${af}`,
            tx.$queryRaw<{ school_id: number; people: number }[]>`
              SELECT "school_id", COUNT(DISTINCT ("user_role", "user_id"))::int AS people
              FROM "app_active_days" WHERE "day" >= ${weekFrom}::date ${afAnySchool}
              GROUP BY "school_id"`,
            tx.$queryRaw<{ this_week: number; last_week: number; returning: number }[]>`
              WITH t AS (
                SELECT DISTINCT "user_role", "user_id" FROM "app_active_days"
                WHERE "day" >= ${weekFrom}::date ${af}),
              l AS (
                SELECT DISTINCT "user_role", "user_id" FROM "app_active_days"
                WHERE "day" >= ${prevWeekFrom}::date AND "day" < ${weekFrom}::date ${af})
              SELECT (SELECT COUNT(*) FROM t)::int AS this_week,
                     (SELECT COUNT(*) FROM l)::int AS last_week,
                     (SELECT COUNT(*) FROM t JOIN l USING ("user_role", "user_id"))::int AS returning`,
            // People active in each Dhaka weekday and hour, summed over the last 30 days.
            tx.$queryRaw<{ dow: number; hr: number; n: number }[]>`
              SELECT EXTRACT(DOW FROM "day")::int AS dow, "hour"::int AS hr, COUNT(*)::int AS n
              FROM "app_active_hours"
              WHERE "day" >= ${hoursFrom}::date ${af}
              GROUP BY 1, 2`,
          ]),
        ),
        this.prisma.app_active_days.findFirst({ orderBy: { day: 'asc' }, select: { day: true } }),
        this.prisma.app_devices.findMany({
          where: {
            ...(f.school ? { school_id: f.school } : {}),
            ...(f.role ? { user_role: f.role } : {}),
          },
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
        this.schoolPopulation(),
      ]);

    const perDay = new Map(daily.map((d) => [d.day.toISOString().slice(0, 10), d.people]));
    const countingSince = firstDay ? firstDay.day.toISOString().slice(0, 10) : null;
    const counted = (day: string) => countingSince !== null && day >= countingSince;
    const days = Array.from({ length: f.range }, (_, i) => {
      const day = addDays(from, i);
      const before = addDays(day, -7);
      return {
        day,
        people: counted(day) ? (perDay.get(day) ?? 0) : null,
        /** The same weekday a week earlier, null when that was before counting started. */
        before: counted(before) ? (perDay.get(before) ?? 0) : null,
        off: OFF_DAYS.has(dayDate(day).getUTCDay()),
      };
    });
    const schoolDays = days.filter((d) => !d.off && d.day !== today && d.people !== null);
    const usual = avg(schoolDays.slice(-5).map((d) => d.people!));
    const earlier =
      schoolDays.length >= 15 ? avg(schoolDays.slice(0, 5).map((d) => d.people!)) : null;

    const people = todayRow[0]?.people ?? 0;
    const app = todayRow[0]?.app ?? 0;
    const web = todayRow[0]?.web ?? 0;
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
        webToday: web,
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
          /** Students, teachers and admins on record: what "this week" is a share of. */
          people: totals.get(s.id) ?? 0,
        }))
        .sort((a, b) => b.peopleThisWeek - a.peopleThisWeek || a.name.localeCompare(b.name)),
      roles,
      newRoles,
      versions,
      downloadUrl: this.downloadUrl(status),
      idlePhones: await this.idlePhones(devices, status, schoolName, today, monthAgo),
      filters: f,
      retention: {
        thisWeek: weekRet[0]?.this_week ?? 0,
        lastWeek: weekRet[0]?.last_week ?? 0,
        returning: weekRet[0]?.returning ?? 0,
        quiet: await this.quiet(f, monthFrom, weekFrom, schoolName),
      },
      hours: this.hourGrid(hourRows),
      todayUsers: await this.usersOnDay(today, schoolName, f),
      webUsers: await this.webUsers(weekFrom, schoolName, f),
      newest: await this.people(newest, status, schoolName, today),
      cantOpen: await this.people(blocked.slice(0, BLOCKED_SHOWN), status, schoolName, today),
    };
  }

  /** Phones not used for 4 weeks, longest idle first: installed, then dropped. */
  private async idlePhones(
    devices: DeviceRow[],
    status: Map<number, { info: BuildInfo | null; status: VersionStatus }>,
    schoolName: Map<number, string>,
    today: string,
    since: Date,
  ) {
    const idle = devices
      .filter((d) => d.last_seen_at < since)
      .sort((a, b) => a.last_seen_at.getTime() - b.last_seen_at.getTime());
    return {
      total: idle.length,
      list: await this.people(idle.slice(0, IDLE_SHOWN), status, schoolName, today),
    };
  }

  private hourGrid(rows: { dow: number; hr: number; n: number }[]) {
    const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
    for (const r of rows) if (grid[r.dow]?.[r.hr] !== undefined) grid[r.dow]![r.hr] = r.n;
    return grid;
  }

  /** Students, teachers and admins on record per school. */
  private async schoolPopulation() {
    const [st, te, ad] = await Promise.all([
      this.prisma.students.groupBy({ by: ['school_id'], _count: { _all: true } }),
      this.prisma.teachers.groupBy({ by: ['school_id'], _count: { _all: true } }),
      this.prisma.admin.groupBy({ by: ['school_id'], _count: { _all: true } }),
    ]);
    const total = new Map<number, number>();
    for (const r of [...st, ...te, ...ad])
      total.set(r.school_id, (total.get(r.school_id) ?? 0) + r._count._all);
    return total;
  }

  /** People active in the last 4 weeks but not in the last 7 days: most recently gone first. */
  private async quiet(
    f: UsageFilters,
    monthFrom: string,
    weekFrom: string,
    schoolName: Map<number, string>,
  ) {
    const rows = await this.prisma.app_active_days.groupBy({
      by: ['user_role', 'user_id', 'school_id'],
      where: { ...activityWhere(f), day: { gte: dayDate(monthFrom) } },
      having: { day: { _max: { lt: dayDate(weekFrom) } } },
      _max: { day: true },
    });
    const name = await this.names(rows);
    const list = rows
      .map((r) => ({
        userRole: r.user_role,
        userId: r.user_id,
        name: name.get(`${r.user_role}:${r.user_id}`) ?? 'Unknown person',
        role: ROLE_LABEL[r.user_role] ?? r.user_role,
        school: schoolName.get(r.school_id) ?? '',
        lastDay: r._max.day!.toISOString().slice(0, 10),
      }))
      .sort((a, b) => b.lastDay.localeCompare(a.lastDay) || a.name.localeCompare(b.name));
    return { total: list.length, list: list.slice(0, QUIET_SHOWN) };
  }

  /** Search people by name (students, teachers, admins) for the page's search box. */
  async search(q: string, f: UsageFilters) {
    const term = q.trim();
    if (term.length < 2) return [];
    const school = f.school ? { school_id: f.school } : {};
    const [students, teachers, admins, schools] = await Promise.all([
      f.role && f.role !== 'student'
        ? []
        : this.prisma.students.findMany({
            where: { ...school, name: { contains: term, mode: 'insensitive' } },
            select: { id: true, name: true, school_id: true },
            take: SEARCH_SHOWN,
          }),
      f.role && f.role !== 'teacher'
        ? []
        : this.prisma.teachers.findMany({
            where: { ...school, name: { contains: term, mode: 'insensitive' } },
            select: { id: true, name: true, school_id: true },
            take: SEARCH_SHOWN,
          }),
      f.role && f.role !== 'admin'
        ? []
        : this.prisma.admin.findMany({
            where: { ...school, username: { contains: term, mode: 'insensitive' } },
            select: { id: true, username: true, school_id: true },
            take: SEARCH_SHOWN,
          }),
      this.prisma.school.findMany({ select: { id: true, name: true, shortName: true } }),
    ]);
    const schoolName = new Map(schools.map((s) => [s.id, s.shortName?.trim() || s.name]));
    const row = (userRole: string, userId: number, name: string, schoolId: number) => ({
      userRole,
      userId,
      name,
      role: ROLE_LABEL[userRole]!,
      school: schoolName.get(schoolId) ?? '',
    });
    return [
      ...students.map((x) => row('student', x.id, x.name, x.school_id)),
      ...teachers.map((x) => row('teacher', x.id, x.name, x.school_id)),
      ...admins.map((x) => row('admin', x.id, x.username, x.school_id)),
    ];
  }

  /** Every active day of every person in the range, for the CSV download. */
  async exportRows(f: UsageFilters, now: Date = new Date()) {
    const from = addDays(dhakaDay(now), -(f.range - 1));
    const [rows, schools] = await Promise.all([
      this.prisma.app_active_days.findMany({
        where: { ...activityWhere(f), day: { gte: dayDate(from) } },
        orderBy: [{ day: 'desc' }, { user_role: 'asc' }, { user_id: 'asc' }],
        take: EXPORT_MAX,
        select: { day: true, user_role: true, user_id: true, school_id: true, client: true },
      }),
      this.prisma.school.findMany({ select: { id: true, name: true, shortName: true } }),
    ]);
    const name = await this.names(rows);
    const schoolName = new Map(schools.map((s) => [s.id, s.shortName?.trim() || s.name]));
    return rows.map((r) => ({
      day: r.day.toISOString().slice(0, 10),
      name: name.get(`${r.user_role}:${r.user_id}`) ?? 'Unknown person',
      role: ROLE_LABEL[r.user_role] ?? r.user_role,
      school: schoolName.get(r.school_id) ?? '',
      client: r.client === 'native' ? 'App' : 'Website',
    }));
  }

  /** Sign one of a person's sessions out (deletes the family; the phone must sign in again). */
  async signOut(role: string, userId: number, familyId: string) {
    const row = await this.prisma.auth_sessions.findFirst({
      where: { user_role: role, user_id: userId, family_id: familyId },
      select: { school_id: true },
    });
    if (!row) throw new NotFoundException('Session not found');
    const count = await new AuthSessionStore(this.prisma).revokeOne(
      { role, userId, schoolId: row.school_id },
      familyId,
    );
    return { revoked: count };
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

  /** "role:id" -> display name for the given people. */
  private async names(rows: { user_role: string; user_id: number }[]) {
    const ids = (role: string) => rows.filter((r) => r.user_role === role).map((r) => r.user_id);
    const [students, teachers, admins] = await Promise.all([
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
    ]);
    return new Map<string, string>([
      ...students.map((s) => [`student:${s.id}`, s.name] as const),
      ...teachers.map((t) => [`teacher:${t.id}`, t.name] as const),
      ...admins.map((a) => [`admin:${a.id}`, a.username] as const),
    ]);
  }

  /** One person: who they are, how they used the app and website, their phones and sign-ins. */
  async userDetail(role: string, id: number, now: Date = new Date()) {
    const from = dayDate(addDays(dhakaDay(now), -(DEFAULT_RANGE - 1)));
    const who = { user_role: role, user_id: id };
    const today = dhakaDay(now);
    const weekFromDate = dayDate(addDays(today, -6));
    const [days, devices, sessions, schools, hourRows] = await Promise.all([
      this.prisma.app_active_days.findMany({
        where: { ...who, day: { gte: from } },
        select: { day: true, client: true, school_id: true },
      }),
      this.prisma.app_devices.findMany({ where: who, orderBy: { last_seen_at: 'desc' } }),
      this.prisma.auth_sessions.findMany({
        where: { ...who, replaced_by: null, expires_at: { gt: now } },
        orderBy: { last_used_at: 'desc' },
        take: SESSIONS_SHOWN * 2,
      }),
      this.prisma.school.findMany({ select: { id: true, name: true, shortName: true } }),
      this.prisma.app_active_hours.findMany({
        where: { ...who, day: { gte: weekFromDate } },
        select: { user_role: true, user_id: true, day: true, hour: true, minutes: true },
      }),
    ]);
    const key = `${role}:${id}`;
    const activeToday = activeMinutes(
      hourRows.filter((r) => r.day.toISOString().slice(0, 10) === today),
    ).get(key);
    const activeWeek = activeMinutes(hourRows).get(key);
    const name = (await this.names([who])).get(`${role}:${id}`);
    if (!name) throw new NotFoundException('Person not found');
    const schoolName = new Map(schools.map((s) => [s.id, s.shortName?.trim() || s.name]));
    const schoolId = devices[0]?.school_id ?? days[0]?.school_id ?? sessions[0]?.school_id;
    const lastDay = (client: string) =>
      days
        .filter((d) => d.client === client)
        .map((d) => d.day.toISOString().slice(0, 10))
        .sort()
        .at(-1) ?? null;
    const now0 = now.getTime();
    const seen = new Set<string>();
    return {
      name,
      role: ROLE_LABEL[role] ?? role,
      school: schoolId ? (schoolName.get(schoolId) ?? '') : '',
      lastAppDay: lastDay('native'),
      lastWebDay: lastDay('web'),
      activeDays: new Set(days.map((d) => d.day.toISOString())).size,
      /** Minutes with a request today and in the last 7 days (recorded from when this was added). */
      activeToday: activeToday ?? 0,
      activeWeek: activeWeek ?? 0,
      phones: devices.map((d) => {
        const dev = (d.device ?? {}) as { name?: string; os?: string };
        return {
          phone: dev.name ?? null,
          os: dev.os ?? null,
          firstSeenAt: d.first_seen_at.toISOString(),
          lastSeenAt: d.last_seen_at.toISOString(),
        };
      }),
      sessions: sessions
        .filter((r) => !seen.has(r.family_id) && !!seen.add(r.family_id))
        .slice(0, SESSIONS_SHOWN)
        .map((r) => {
          const dev = (r.device ?? {}) as { name?: string; browser?: string; os?: string };
          return {
            familyId: r.family_id,
            /** A phone session from an install this person has never been seen on. */
            unrecognised:
              r.client === 'native' &&
              !!r.device_id &&
              !devices.some((d) => d.device_id === r.device_id),
            client: r.client === 'native' ? 'App' : 'Website',
            device: [dev.name ?? dev.browser, dev.os].filter(Boolean).join(' · ') || null,
            location: r.location ?? null,
            ip: r.ip ?? null,
            signedInAt: r.created_at.toISOString(),
            lastUsedAt: r.last_used_at.toISOString(),
            active: r.expires_at.getTime() > now0,
          };
        }),
    };
  }

  /** People who used the website in the last 7 days, most recent first. */
  private async webUsers(from: string, schoolName: Map<number, string>, f: UsageFilters) {
    const rows = await this.prisma.app_active_days.groupBy({
      by: ['user_role', 'user_id', 'school_id'],
      where: {
        ...activityWhere({ ...f, client: undefined }),
        client: 'web',
        day: { gte: dayDate(from) },
      },
      _max: { day: true },
      _count: { _all: true },
    });
    const name = await this.names(rows);
    const list = rows
      .map((r) => ({
        userRole: r.user_role,
        userId: r.user_id,
        name: name.get(`${r.user_role}:${r.user_id}`) ?? 'Unknown person',
        role: ROLE_LABEL[r.user_role] ?? r.user_role,
        school: schoolName.get(r.school_id) ?? '',
        lastDay: r._max.day!.toISOString().slice(0, 10),
        days: r._count._all,
      }))
      .sort((a, b) => b.lastDay.localeCompare(a.lastDay) || a.name.localeCompare(b.name));
    return { total: list.length, list: list.slice(0, WEB_USERS_SHOWN) };
  }

  /** Everyone active on one day and which client(s) they used. */
  async usersOn(day: string, f: UsageFilters = { range: DEFAULT_RANGE }) {
    const schools = await this.prisma.school.findMany({
      select: { id: true, name: true, shortName: true },
    });
    return this.usersOnDay(
      day,
      new Map(schools.map((s) => [s.id, s.shortName?.trim() || s.name])),
      f,
    );
  }

  private async usersOnDay(day: string, schoolName: Map<number, string>, f: UsageFilters) {
    const [rows, hourRows] = await Promise.all([
      this.prisma.app_active_days.findMany({
        where: { ...activityWhere(f), day: dayDate(day) },
        select: { user_role: true, user_id: true, school_id: true, client: true },
      }),
      this.prisma.app_active_hours.findMany({
        where: { ...activityWhere(f), day: dayDate(day) },
        select: { user_role: true, user_id: true, day: true, hour: true, minutes: true },
      }),
    ]);
    const mins = activeMinutes(hourRows);
    const name = await this.names(rows);
    const by = new Map<
      string,
      {
        userRole: string;
        userId: number;
        name: string;
        role: string;
        school: string;
        app: boolean;
        web: boolean;
        /** Minutes with at least one request; 0 before this was recorded. */
        minutes: number;
      }
    >();
    for (const r of rows) {
      const key = `${r.user_role}:${r.user_id}`;
      const u = by.get(key) ?? {
        userRole: r.user_role,
        userId: r.user_id,
        name: name.get(key) ?? 'Unknown person',
        role: ROLE_LABEL[r.user_role] ?? r.user_role,
        school: schoolName.get(r.school_id) ?? '',
        app: false,
        web: false,
        minutes: mins.get(key) ?? 0,
      };
      if (r.client === 'native') u.app = true;
      else u.web = true;
      by.set(key, u);
    }
    return [...by.values()].sort((x, y) => x.name.localeCompare(y.name));
  }

  /** Rows the page lists: name, role, school, phone, version, first and last use. */
  private async people(
    rows: DeviceRow[],
    status: Map<number, { info: BuildInfo | null; status: VersionStatus }>,
    schoolName: Map<number, string>,
    today: string,
  ) {
    const [name, web] = await Promise.all([
      this.names(rows),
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
        userRole: r.user_role,
        userId: r.user_id,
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
