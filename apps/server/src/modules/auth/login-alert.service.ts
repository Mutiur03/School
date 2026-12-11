import { Inject, Injectable, Logger } from '@nestjs/common';
import { env } from '@/config/env.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import EmailService from '@/utils/email.service.js';
import { PRISMA } from '../../common/prisma.module.js';
import { AuthSessionStore, type SessionOwner } from './auth-sessions.js';
import type { ClientInfo } from './client-info.js';

const deviceLabel = (d: ClientInfo['device']) =>
  d?.name || [d?.browser, d?.os].filter(Boolean).join(' on ') || 'Unknown device';

/** "New login to your account" email, sent only for a device the user has not logged in from. */
@Injectable()
export class LoginAlertService {
  private readonly log = new Logger(LoginAlertService.name);
  private readonly sessions: AuthSessionStore;

  constructor(@Inject(PRISMA) prisma: PrismaClient) {
    this.sessions = new AuthSessionStore(prisma);
  }

  /**
   * Never rejects, so login never fails because of it: callers do not await it. Call after the new
   * session row exists (`familyId`); it is excluded from the history check. No email on file,
   * no device id (can't tell), or no earlier session (first-ever login) means no alert.
   */
  async notify(
    owner: SessionOwner,
    email: string | null | undefined,
    info: ClientInfo,
    familyId: string,
  ) {
    if (!email || !info.deviceId) return;
    try {
      await this.send(owner, email, info, familyId, info.deviceId);
    } catch (error) {
      this.log.error('New-login alert failed', error);
    }
  }

  private async send(
    owner: SessionOwner,
    email: string,
    info: ClientInfo,
    familyId: string,
    deviceId: string,
  ) {
    const history = await this.sessions.deviceHistory(owner, familyId, deviceId);
    if (!history.any || history.same) return;

    const time = new Date().toLocaleString('en-GB', {
      timeZone: 'Asia/Dhaka',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    await EmailService.sendEmail({
      from: env.FROM_EMAIL,
      to: email,
      subject: 'New login to your account',
      body: `Hello,\n\nYour account was just signed in to from a new device.\n\nDevice: ${deviceLabel(info.device)}\nLocation: ${info.location ?? 'Unknown'}\nIP address: ${info.ip ?? 'Unknown'}\nTime: ${time} (Asia/Dhaka)\n\nIf this was you, no action is needed. If not, change your password and sign out other devices from your account's sessions page.\n\nBest regards,\nSchool Management System`,
    });
  }
}
