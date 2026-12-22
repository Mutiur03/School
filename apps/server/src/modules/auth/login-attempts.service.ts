import { createHash } from 'node:crypto';
import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS } from '../../common/redis.module.js';

const WINDOW_S = 15 * 60;
/** Failed logins for one account from one address. */
export const MAX_PER_IP = 10;
/**
 * Failed logins for one account from everywhere. Addresses the account has logged in from skip
 * this one, so guessing from many addresses cannot lock the real user out.
 */
export const MAX_PER_ACCOUNT = 30;
/** How long an address the account logged in from stays known. */
const KNOWN_TTL_S = 30 * 24 * 60 * 60;

export type LoginTarget = {
  role: 'admin' | 'teacher' | 'student' | 'super_admin';
  schoolId: number | null;
  /** Username, email or login id as typed. */
  account: string;
  ip: string | null;
};

/** Temporary limit on failed logins per account, on top of the per-IP budgets in `throttle.ts`. */
@Injectable()
export class LoginAttemptsService {
  private readonly log = new Logger(LoginAttemptsService.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /**
   * Run `login` unless the account has failed too often (429). The try is counted before it runs,
   * so parallel guesses cannot outrun the limit, and taken back unless the login was refused.
   * Unknown accounts count the same way, so a 429 does not say whether the account exists.
   */
  async run<T>(target: LoginTarget, login: () => Promise<T>): Promise<T> {
    const keys = this.keysOf(target);
    if (await this.isOverLimit(keys)) {
      throw new HttpException(
        'Too many failed logins for this account. Please try again after 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    try {
      const session = await login();
      await this.quietly(() => {
        const tx = this.redis
          .multi()
          .del(keys.ip)
          .decr(keys.account)
          .expire(keys.account, WINDOW_S, 'NX');
        if (keys.known) tx.set(keys.known, '1', 'EX', KNOWN_TTL_S);
        return tx.exec();
      });
      return session;
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) {
        await this.quietly(() =>
          this.redis
            .multi()
            .decr(keys.ip)
            .expire(keys.ip, WINDOW_S, 'NX')
            .decr(keys.account)
            .expire(keys.account, WINDOW_S, 'NX')
            .exec(),
        );
      }
      throw error;
    }
  }

  private keysOf({ role, schoolId, account, ip }: LoginTarget) {
    // "0123" and "123" are the same student; emails and usernames ignore case and outer spaces here.
    const name = role === 'student' ? String(parseInt(account, 10)) : account.trim().toLowerCase();
    const id = createHash('sha256').update(name).digest('hex').slice(0, 32);
    const scope = `${role}:${schoolId ?? 'platform'}:${id}`;
    const base = `login_fail:${scope}`;
    return {
      account: base,
      ip: `${base}:${ip ?? 'unknown'}`,
      known: ip ? `login_ok:${scope}:${ip}` : null,
    };
  }

  /**
   * The account has logged in from this address in the last 30 days. Password reset uses it too:
   * a known address is not held to the limits shared with the rest of the world.
   */
  async isKnownAddress(target: LoginTarget): Promise<boolean> {
    const { known } = this.keysOf(target);
    if (!known) return false;
    return (await this.quietly(() => this.redis.exists(known))) === 1;
  }

  private async isOverLimit(keys: ReturnType<LoginAttemptsService['keysOf']>) {
    const res = await this.quietly(() => {
      const tx = this.redis
        .multi()
        .incr(keys.ip)
        .expire(keys.ip, WINDOW_S, 'NX')
        .incr(keys.account)
        .expire(keys.account, WINDOW_S, 'NX');
      if (keys.known) tx.exists(keys.known);
      return tx.exec();
    });
    if (!res) return false;
    const known = Number(res[4]?.[1]) === 1;
    return Number(res[0]?.[1]) > MAX_PER_IP || (!known && Number(res[2]?.[1]) > MAX_PER_ACCOUNT);
  }

  /** Redis trouble never blocks a login: the per-IP budgets still apply. */
  private async quietly<T>(fn: () => Promise<T>): Promise<T | undefined> {
    try {
      return await fn();
    } catch (error) {
      this.log.error('Login attempt counter failed', error);
      return undefined;
    }
  }
}
