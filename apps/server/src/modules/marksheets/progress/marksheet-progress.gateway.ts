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
import { resolveTenantHostname } from '@/utils/tenantHost.util.js';
import { REDIS } from '../../../common/redis.module.js';
import { TenantResolver } from '../../../common/tenant.resolver.js';
import { MarksheetJobsService } from '../jobs/marksheet-jobs.service.js';
import {
  MARKSHEET_PROGRESS_CHANNEL,
  type MarksheetProgressMessage,
} from './marksheet-progress.channel.js';

/** Coalesce a burst of finished jobs (402 rows = 402 signals) into one DB read per window. */
const DEBOUNCE_MS = 300;
/** Server pings every open socket this often; the client treats silence for longer as a dead link. */
const HEARTBEAT_MS = 25_000;
const UNAUTHORIZED = 4401;
const ALLOWED_ROLES = ['admin', 'teacher'];
/** Subprotocol the client offers; the token travels as a second subprotocol (never in the URL). */
const PROTOCOL = 'live.v1';
/**
 * Topics a client can subscribe to over this one socket. Wire: `{ "event": "subscribe", "data":
 * { "topic": "marksheet:12" } }`; server frames: `{ "event": <name>, "data": { "topic", ...} }`.
 * To add live data, add a topic pattern here and a case in `frame()`.
 */
const MARKSHEET_TOPIC = /^marksheet:(\d+)$/;

const roomKey = (schoolId: number, topic: string) => `${schoolId}|${topic}`;

type Session = { ready: Promise<number | null>; schoolId: number | null; rooms: Set<string> };

/**
 * Live data over one socket per client. `new WebSocket(url, ['live.v1', <access JWT>])`, plus
 * `?tenant=<host>` only when the client has an `x-tenant-host` (local dev; browsers can't send it).
 * The client gets a snapshot on subscribe, then a fresh push on every change. Payloads are always
 * re-read from the DB, so a count is absolute, never an increment.
 */
@WebSocketGateway({
  path: '/api/live',
  handleProtocols: (protocols: Set<string>) => (protocols.has(PROTOCOL) ? PROTOCOL : false),
})
@Injectable()
export class MarksheetProgressGateway
  implements OnModuleInit, OnModuleDestroy, OnGatewayConnection, OnGatewayDisconnect
{
  private subscriber?: Redis;
  private heartbeat?: NodeJS.Timeout;
  private readonly clients = new Set<WebSocket>();
  private readonly rooms = new Map<string, Set<WebSocket>>();
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly sessions = new WeakMap<WebSocket, Session>();

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly tenants: TenantResolver,
    private readonly jobs: MarksheetJobsService,
  ) {}

  onModuleInit(): void {
    // Separate connection: a subscribed ioredis client cannot run normal commands.
    this.subscriber = this.redis.duplicate();
    this.subscriber.on('message', (_channel, raw) => this.onSignal(raw));
    this.subscriber
      .subscribe(MARKSHEET_PROGRESS_CHANNEL)
      .catch((e) => logger.warn('Marksheet progress subscribe failed', { error: String(e) }));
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
    const ready = this.authenticate(req).then((schoolId) => {
      if (schoolId === null) client.close(UNAUTHORIZED, 'Unauthorized');
      return schoolId;
    });
    this.sessions.set(client, { ready, schoolId: null, rooms: new Set() });
  }

  handleDisconnect(client: WebSocket): void {
    this.clients.delete(client);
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
    if (!session || !topic || session.schoolId === null) return;
    const key = roomKey(session.schoolId, topic);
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
    const schoolId = await session.ready;
    if (schoolId === null || client.readyState !== WebSocket.OPEN) return;

    const key = roomKey(schoolId, topic);
    let set = this.rooms.get(key);
    if (!set) this.rooms.set(key, (set = new Set()));
    set.add(client);
    session.schoolId = schoolId;
    session.rooms.add(key);

    this.sendTo(client, await this.frame(schoolId, topic));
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
    const key = roomKey(msg.schoolId, topic);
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
    const sockets = this.rooms.get(roomKey(schoolId, topic));
    if (!sockets?.size) return;
    try {
      const frame = await this.frame(schoolId, topic);
      for (const s of sockets) this.sendTo(s, frame);
    } catch (e) {
      logger.warn('Live push failed', { topic, error: String(e) });
    }
  }

  /** The current state of one topic, as the frame the client applies. */
  private async frame(schoolId: number, topic: string): Promise<string> {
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

  private leave(key: string, client: WebSocket): void {
    const set = this.rooms.get(key);
    set?.delete(client);
    if (set?.size === 0) this.rooms.delete(key);
  }

  private sendTo(client: WebSocket, frame: string): void {
    if (client.readyState === WebSocket.OPEN) client.send(frame);
  }

  /** Token from the subprotocol list. Tenant from the host (or `?tenant`, dev only); must match the token's school. */
  private async authenticate(req: IncomingMessage): Promise<number | null> {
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
      const schoolId = await this.tenants.schoolIdFor(hostname);
      if (schoolId === null || claims.sch !== schoolId) return null;
      // Same rule as SubscriptionGuard for HTTP: a locked school gets no live feed.
      const access = await runWithRlsContext({ schoolId, isSuperAdmin: false }, () =>
        BillingService.getAccessForSchool(schoolId),
      );
      return access.is_locked ? null : schoolId;
    } catch {
      return null;
    }
  }
}

function parseTopic(body: { topic?: unknown } | undefined): string | null {
  return typeof body?.topic === 'string' && MARKSHEET_TOPIC.test(body.topic) ? body.topic : null;
}
