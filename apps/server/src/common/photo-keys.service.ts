import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS } from './redis.module.js';

/** The presigned PUT lives one hour; the form is sent right after the upload. */
const ISSUED_TTL_S = 2 * 60 * 60;
const issuedKey = (key: string) => `photo_upload:${key}`;

/**
 * Photo keys of the public forms (admission, registration). Nobody is signed in there, so the
 * server remembers each key it handed out and accepts it once: a form can hold only a photo
 * uploaded for it, never the key of a notice, a gallery image or another applicant.
 */
@Injectable()
export class PhotoKeysService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Remember a key returned by an upload-url route. */
  async issue(key: string) {
    await this.redis.set(issuedKey(key), '1', 'EX', ISSUED_TTL_S);
  }

  /** Reject a key outside the form's own photo folder (`{schoolId}/<folder>/`). */
  assertInFolder(folder: string, key: unknown): asserts key is string {
    if (typeof key !== 'string' || !key.startsWith(folder)) {
      throw new ForbiddenException('Invalid storage key for this form');
    }
  }

  /** Use up an issued key. Call it last, right before the row is written. */
  async claim(folder: string, key: string) {
    this.assertInFolder(folder, key);
    if ((await this.redis.getdel(issuedKey(key))) === null) {
      throw new ForbiddenException('This photo upload has expired. Please choose the photo again.');
    }
  }
}
