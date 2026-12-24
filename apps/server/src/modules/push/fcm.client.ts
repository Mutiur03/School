import { Injectable, Logger } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { env } from '@/config/env.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TIMEOUT_MS = 10_000;
const TRIES = 3;
/** Phones that are off get the message if they come back within a day. */
const TTL = '86400s';
/** The app creates this Android channel (dashboard-expo src/features/push). */
export const ANDROID_CHANNEL = 'school';

export interface PushMessage {
  title: string;
  body: string;
  /** App route a tap opens. */
  url: string;
  /** Same tag = a later message replaces the earlier one on the phone. */
  tag: string;
}

/** `gone`: Firebase no longer knows this token (app removed), so the row can go. */
export type SendResult = 'sent' | 'gone' | 'failed';

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

/** The key from FCM_SERVICE_ACCOUNT_BASE64, or null (unset or unreadable: push stays off). */
export function parseServiceAccount(base64: string | undefined): ServiceAccount | null {
  if (!base64) return null;
  try {
    const key = JSON.parse(Buffer.from(base64, 'base64').toString('utf8')) as ServiceAccount;
    return key.project_id && key.client_email && key.private_key ? key : null;
  } catch {
    return null;
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sends one message to one phone through Firebase (FCM HTTP v1), signed with the service account. */
@Injectable()
export class FcmClient {
  private readonly log = new Logger(FcmClient.name);
  private readonly account = parseServiceAccount(env.FCM_SERVICE_ACCOUNT_BASE64);
  private access: { token: Promise<string>; until: number } | null = null;

  constructor() {
    if (env.FCM_SERVICE_ACCOUNT_BASE64 && !this.account) {
      this.log.error('FCM_SERVICE_ACCOUNT_BASE64 is not a service account key: push is off');
    }
  }

  get enabled() {
    return this.account !== null;
  }

  async send(token: string, message: PushMessage): Promise<SendResult> {
    if (!this.account) return 'failed';
    const url = `https://fcm.googleapis.com/v1/projects/${this.account.project_id}/messages:send`;
    const body = JSON.stringify({
      message: {
        token,
        notification: { title: message.title, body: message.body },
        data: { url: message.url },
        android: {
          priority: 'HIGH',
          ttl: TTL,
          notification: { channel_id: ANDROID_CHANNEL, tag: message.tag },
        },
      },
    });
    for (let attempt = 1; ; attempt++) {
      let status = 0;
      let answer = '';
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${await this.accessToken(this.account)}`,
            'Content-Type': 'application/json',
          },
          body,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (res.ok) return 'sent';
        status = res.status;
        answer = await res.text();
      } catch (error) {
        answer = error instanceof Error ? error.message : String(error);
      }
      if (status === 404 && answer.includes('UNREGISTERED')) return 'gone';
      if (status === 401) this.access = null;
      const retry = status === 0 || status === 401 || status === 429 || status >= 500;
      if (!retry || attempt === TRIES) {
        this.log.warn(`Push not sent (${status || 'no answer'}): ${answer.slice(0, 300)}`);
        return 'failed';
      }
      await wait(attempt * 1000);
    }
  }

  /** Google access token, shared by every send until a minute before it runs out. */
  private accessToken(account: ServiceAccount): Promise<string> {
    if (this.access && Date.now() < this.access.until) return this.access.token;
    const token = this.fetchAccessToken(account);
    this.access = { token, until: Date.now() + 59 * 60 * 1000 };
    // A failed request must not be kept: the next send asks again.
    token.catch(() => (this.access = null));
    return token;
  }

  private async fetchAccessToken(account: ServiceAccount): Promise<string> {
    const assertion = jwt.sign({ scope: SCOPE }, account.private_key, {
      algorithm: 'RS256',
      issuer: account.client_email,
      audience: TOKEN_URL,
      expiresIn: '1h',
    });
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Google sign-in failed (${res.status}): ${await res.text()}`);
    return ((await res.json()) as { access_token: string }).access_token;
  }
}
