import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { IncomingMessage } from 'node:http';
import type Redis from 'ioredis';
import { WebSocket } from 'ws';
import { runWithRlsContext } from '@/config/rlsContextStore.js';
import { verifyAccessToken } from '@/modules/auth/auth-tokens.js';
import { BillingService } from '@/modules/billing/billing.service.js';
import logger from '@/utils/logger.js';
import { isSuperAdminHostname } from '@/utils/superAdminDomain.js';
import { resolveTenantHostname } from '@/utils/tenantHost.util.js';
import { liveConnections, liveUsers } from '../../common/metrics.js';
import { REDIS } from '../../common/redis.module.js';
import { TenantResolver } from '../../common/tenant.resolver.js';
import { MarksheetJobsService } from '../marksheets/jobs/marksheet-jobs.service.js';
import {
  NOTIFICATIONS_CHANNEL,
  type NotificationsChangedMessage,
} from '../notifications/notifications.channel.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  MARKSHEET_PROGRESS_CHANNEL,
  type MarksheetProgressMessage,
} from '../marksheets/progress/marksheet-progress.channel.js';
import { LiveChangesService, type LiveChange } from './live-changes.service.js';

/** Coalesce a burst of finished jobs (402 rows = 402 signals) into one DB read per window. */
const DEBOUNCE_MS = 300;
/** Table changes are merged into one frame per school per window. */
const CHANGES_MS = 500;
/** Server pings every open socket this often; the client treats silence for longer as a dead link. */
const HEARTBEAT_MS = 25_000;
const UNAUTHORIZED = 4401;
const STAFF_ROLES = ['admin', 'teacher'];
const ALLOWED_ROLES = [...STAFF_ROLES, 'student', 'super_admin'];
/** Subprotocol the client offers; the token travels as a second subprotocol (never in the URL). */
const PROTOCOL = 'live.v1';
/**
 * Topics a client can subscribe to over this one socket. Wire: `{ "event": "subscribe", "data":
 * { "topic": "marksheet:12" } }`; server frames: `{ "event": <name>, "data": { "topic", ...} }`.
 * To add live data, add a topic pattern here and a case in `frame()`.
 */
const MARKSHEET_TOPIC = /^marksheet:(\d+)$/;
/** The caller's own notifications (per user, not per school). */
const NOTIFICATIONS_TOPIC = 'notifications';
/**
 * Which tables changed in the caller's school (every school for a super admin): names and ages only,
 * never data. The app refetches the queries that read them (X-Live-Reads) over the normal API.
 *   ready    on subscribe: `changes` { table: ms since its last change }, `covered`: for how long
 *            changes have been recorded without a gap, so a client knows if it missed any
 *   changed  `changes`, as above, for what just changed
 *   resync   changes may have been missed: refetch everything
 */
const CHANGES_TOPIC = 'changes';

/** `schoolId` null = the platform (super admin). */
type Who = { schoolId: number | null; role: string; id: number };
type Session = { ready: Promise<Who | null>; who: Who | null; rooms: Set<string> };

const schoolRoom = (schoolId: number | null, topic: string) => `${schoolId ?? 'platform'}|${topic}`;
const userRoom = (who: Who) => `${who.schoolId}|${NOTIFICATIONS_TOPIC}|${who.role}:${who.id}`;
const roomFor = (who: Who, topic: string) =>
  topic === NOTIFICATIONS_TOPIC ? userRoom(who) : schoolRoom(who.schoolId, topic);
const canSubscribe = (who: Who, topic: string) =>
  topic === CHANGES_TOPIC || (who.schoolId !== null && STAFF_ROLES.includes(who.role));

/**
 * Live data over one socket per client. `new WebSocket(url, ['live.v1', <access JWT>])`, plus
 * `?tenant=<host>` only when the client has an `x-tenant-host` (local dev; browsers can't send it).
 * The client gets a snapshot on subscribe, then a fresh push on every change. Progress and
 * notification payloads are always re-read from the DB, so a count is absolute, never an increment.
 */
@WebSocketGateway({
  path: '/api/live',
  handleProtocols: (protocols: Set<string>) => (protocols.has(PROTOCOL) ? PROTOCOL : false),
})
@Injectable()
export class LiveGateway
  implements OnModuleInit, OnModuleDestroy, OnGatewayConnection, OnGatewayDisconnect
{
  private subscriber?: Redis;
  private heartbeat?: NodeJS.Timeout;
  private readonly clients = new Set<WebSocket>();
  private readonly rooms = new Map<string, Set<WebSocket>>();
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly pendingChanges = new Map<string, LiveChange & { at: number }>();
  private readonly sessions = new WeakMap<WebSocket, Session>();

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly tenants: TenantResolver,
    private readonly jobs: MarksheetJobsService,
    private readonly notifications: NotificationsService,
    private readonly changes: LiveChangesService,
  ) {
    changes.onChange = (change) => this.onTableChange(change);
    changes.onResync = () => this.resync();
  }

  onModuleInit(): void {
    // Separate connection: a subscribed ioredis client cannot run normal commands.
    this.subscriber = this.redis.duplicate();
    this.subscriber.on('message', (channel, raw) =>
      channel === NOTIFICATIONS_CHANNEL ? this.onNotify(raw) : this.onSignal(raw),
    );
    this.subscriber
      .subscribe(MARKSHEET_PROGRESS_CHANNEL, NOTIFICATIONS_CHANNEL)
      .catch((e) => logger.warn('Live socket Redis subscribe failed', { error: String(e) }));
    this.heartbeat = setInterval(() => {
      for (const c of this.clients) if (c.readyState === WebSocket.OPEN) c.send('{"event":"ping"}');
    }, HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.heartbeat);
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    await this.subscriber?.quit().catch(() => undefined);
  }

  handleConnection(client: WebSocket, req: IncomingMessage): void {
    this.clients.add(client);
    const ready = this.authenticate(req).then((who) => {
      if (who === null) client.close(UNAUTHORIZED, 'Unauthorized');
      session.who = who;
      this.updateGauges();
      return who;
    });
    const session: Session = { ready, who: null, rooms: new Set() };
    this.sessions.set(client, session);
  }

  handleDisconnect(client: WebSocket): void {
    this.clients.delete(client);
    this.updateGauges();
    const session = this.sessions.get(client);
    if (!session) return;
    for (const key of session.rooms) this.leave(key, client);
    session.rooms.clear();
  }

  @SubscribeMessage('unsubscribe')
  unsubscribe(
    @ConnectedSocket() client: WebSocket,
    @MessageBody() body: { topic?: unknown },
  ): void {
    const session = this.sessions.get(client);
    const topic = parseTopic(body);
    if (!session || !topic || !session.who) return;
    const key = roomFor(session.who, topic);
    if (!session.rooms.delete(key)) return;
    this.leave(key, client);
  }

  @SubscribeMessage('subscribe')
  async subscribe(
    @ConnectedSocket() client: WebSocket,
    @MessageBody() body: { topic?: unknown },
  ): Promise<void> {
    const session = this.sessions.get(client);
    const topic = parseTopic(body);
    if (!session || !topic) return;
    const who = await session.ready;
    if (who === null || client.readyState !== WebSocket.OPEN || !canSubscribe(who, topic)) return;

    const key = roomFor(who, topic);
    let set = this.rooms.get(key);
    if (!set) this.rooms.set(key, (set = new Set()));
    set.add(client);
    session.rooms.add(key);

    this.sendTo(client, await this.frame(who, topic));
  }

  /** Redis: a notification settled. Push each affected user's open sockets a fresh snapshot. */
  private onNotify(raw: string): void {
    let msg: NotificationsChangedMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    for (const u of msg.users) {
      const who = { schoolId: msg.schoolId, role: u.role, id: u.id };
      const sockets = this.rooms.get(userRoom(who));
      if (!sockets?.size) continue;
      void this.frame(who, NOTIFICATIONS_TOPIC)
        .then((frame) => {
          for (const s of sockets) this.sendTo(s, frame);
        })
        .catch((e) => logger.warn('Notification push failed', { error: String(e) }));
    }
  }

  private onTableChange(change: LiveChange): void {
    const { schoolId, table } = change;
    this.pendingChanges.set(`${schoolId}|${table}`, { ...change, at: Date.now() });
    if (this.timers.has(CHANGES_TOPIC)) return;
    this.timers.set(
      CHANGES_TOPIC,
      setTimeout(() => {
        this.timers.delete(CHANGES_TOPIC);
        this.pushChanges();
      }, CHANGES_MS),
    );
  }

  private pushChanges(): void {
    const batch = [...this.pendingChanges.values()];
    this.pendingChanges.clear();
    const now = Date.now();
    this.eachChangesRoom((room, sockets) => {
      const mine = batch.filter(
        ({ schoolId }) =>
          schoolId === null ||
          room === schoolRoom(null, CHANGES_TOPIC) ||
          room === schoolRoom(schoolId, CHANGES_TOPIC),
      );
      if (mine.length === 0) return;
      const changes: Record<string, number> = {};
      for (const { table, at } of mine) {
        changes[table] = Math.min(changes[table] ?? Infinity, now - at);
      }
      this.sendAll(sockets, 'changed', { changes });
    });
  }

  private resync(): void {
    this.eachChangesRoom((_room, sockets) => this.sendAll(sockets, 'resync', {}));
  }

  private eachChangesRoom(fn: (room: string, sockets: Set<WebSocket>) => void): void {
    for (const [room, sockets] of this.rooms) {
      if (room.endsWith(`|${CHANGES_TOPIC}`)) fn(room, sockets);
    }
  }

  private sendAll(sockets: Set<WebSocket>, event: string, data: object): void {
    const frame = JSON.stringify({ event, data: { topic: CHANGES_TOPIC, ...data } });
    for (const s of sockets) this.sendTo(s, frame);
  }

  /** Redis signal: schedule one trailing re-read per topic. Nothing is read when nobody watches. */
  private onSignal(raw: string): void {
    let msg: MarksheetProgressMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const topic = `marksheet:${msg.examId}`;
    const key = schoolRoom(msg.schoolId, topic);
    if (!this.rooms.get(key)?.size || this.timers.has(key)) return;
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        void this.push(msg.schoolId, topic);
      }, DEBOUNCE_MS),
    );
  }

  private async push(schoolId: number, topic: string): Promise<void> {
    const sockets = this.rooms.get(schoolRoom(schoolId, topic));
    if (!sockets?.size) return;
    try {
      const frame = await this.frame({ schoolId, role: '', id: 0 }, topic);
      for (const s of sockets) this.sendTo(s, frame);
    } catch (e) {
      logger.warn('Live push failed', { topic, error: String(e) });
    }
  }

  /** The current state of one topic, as the frame the client applies. */
  private async frame(who: Who, topic: string): Promise<string> {
    if (topic === CHANGES_TOPIC) {
      const changes = this.changes.ages(who.schoolId);
      const covered = this.changes.coveredMs();
      return JSON.stringify({ event: 'ready', data: { topic, changes, covered } });
    }
    const schoolId = who.schoolId!; // canSubscribe: every other topic belongs to a school
    if (topic === NOTIFICATIONS_TOPIC) {
      const data = await runWithRlsContext({ schoolId, isSuperAdmin: false }, () =>
        this.notifications.snapshot(schoolId, { id: who.id, role: who.role }),
      );
      return JSON.stringify({ event: 'notifications', data: { topic, ...data } });
    }
    const examId = Number(MARKSHEET_TOPIC.exec(topic)?.[1]);
    const counts = await runWithRlsContext({ schoolId, isSuperAdmin: false }, () =>
      this.jobs.progressCounts(schoolId, examId),
    );
    // Same shape as GET /marksheets/exams/:id/status, minus the stale list (see progressCounts).
    return JSON.stringify({
      event: 'progress',
      data: { topic, examId, ...counts.students, bundles: counts.bundles },
    });
  }

  /** Recount from the open sockets, so the gauges cannot drift. */
  private updateGauges(): void {
    for (const role of ALLOWED_ROLES) {
      const online = [...this.clients]
        .map((c) => this.sessions.get(c)?.who)
        .filter((who) => who?.role === role);
      liveConnections.set({ role }, online.length);
      liveUsers.set({ role }, new Set(online.map((who) => `${who!.schoolId}:${who!.id}`)).size);
    }
  }

  private leave(key: string, client: WebSocket): void {
    const set = this.rooms.get(key);
    set?.delete(client);
    if (set?.size === 0) this.rooms.delete(key);
  }

  private sendTo(client: WebSocket, frame: string): void {
    if (client.readyState === WebSocket.OPEN) client.send(frame);
  }

  /** Token from the subprotocol list. Tenant from the host (or `?tenant`, dev only); must match the token's school. */
  private async authenticate(req: IncomingMessage): Promise<Who | null> {
    try {
      const offered = String(req.headers['sec-websocket-protocol'] ?? '')
        .split(',')
        .map((p) => p.trim());
      const token = offered.find((p) => p && p !== PROTOCOL);
      if (!token) return null;
      const claims = verifyAccessToken(token);
      if (!claims || !ALLOWED_ROLES.includes(claims.role)) return null;
      const tenant = new URL(req.url ?? '/', 'http://localhost').searchParams.get('tenant');
      const host = (req.headers.host ?? '').split(':')[0];
      const hostname =
        tenant ??
        resolveTenantHostname(req as unknown as Parameters<typeof resolveTenantHostname>[0], host);
      if (claims.role === 'super_admin') {
        return isSuperAdminHostname(hostname)
          ? { schoolId: null, role: claims.role, id: claims.id }
          : null;
      }
      const schoolId = await this.tenants.schoolIdFor(hostname);
      if (schoolId === null || claims.sch !== schoolId) return null;
      // Same rule as SubscriptionGuard for HTTP: a locked school gets no live feed.
      const access = await runWithRlsContext({ schoolId, isSuperAdmin: false }, () =>
        BillingService.getAccessForSchool(schoolId),
      );
      return access.is_locked ? null : { schoolId, role: claims.role, id: claims.id };
    } catch {
      return null;
    }
  }
}

function parseTopic(body: { topic?: unknown } | undefined): string | null {
  const t = body?.topic;
  if (typeof t !== 'string') return null;
  return t === CHANGES_TOPIC || t === NOTIFICATIONS_TOPIC || MARKSHEET_TOPIC.test(t) ? t : null;
}
