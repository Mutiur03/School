import { randomUUID } from 'crypto';
import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { FORM_PHOTO_MAX_BYTES } from '@school/shared-schemas';
import { headObjectInfo, readObjectStart } from '@/config/r2.js';
import { REDIS } from './redis.module.js';

/** The presigned PUT lives one hour; the form is sent right after the upload. */
const ISSUED_TTL_S = 2 * 60 * 60;
const issuedKey = (key: string) => `photo_upload:${key}`;
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);

/** A file name nobody can guess: other applicants cannot name it before its owner submits. */
export const uniquePhotoName = (prefix: string, ext: string) =>
  `${prefix}-${Date.now()}-${randomUUID()}${ext}`;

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

  /** The stored object must be the photo that was signed for: a non-empty JPG under the limit. */
  private async assertUploaded(key: string) {
    const file = await headObjectInfo(key);
    if (!file) throw new BadRequestException('Photo upload is missing. Please choose it again.');
    const ok =
      file.size > 0 &&
      file.size <= FORM_PHOTO_MAX_BYTES &&
      /^image\/jpe?g$/.test(file.type) &&
      (await readObjectStart(key, JPEG_MAGIC.length)).equals(JPEG_MAGIC);
    if (!ok) throw new BadRequestException('Photo must be a JPG smaller than 2 MB');
  }

  /**
   * Check the upload, use up its key and run `write` (the row that stores it). A photo that has
   * not arrived yet keeps its key; a failed write gives it back, so the applicant can retry.
   */
  async use<T>(folder: string, key: string, write: () => Promise<T>): Promise<T> {
    this.assertInFolder(folder, key);
    const expired = () =>
      new ForbiddenException('This photo upload has expired. Please choose the photo again.');
    // A key nobody was given is refused before storage is asked about it.
    if (!(await this.redis.exists(issuedKey(key)))) throw expired();
    await this.assertUploaded(key);
    if ((await this.redis.getdel(issuedKey(key))) === null) throw expired();
    try {
      return await write();
    } catch (err) {
      await this.issue(key);
      throw err;
    }
  }
}
