import { ValidationPipe } from '@nestjs/common';
import type { ArgumentMetadata } from '@nestjs/common';
import {
  CreateSmsTopupDto,
  DecideSmsTopupDto,
  PlatformSmsTopupsQueryDto,
} from './sms-topups.dto.js';

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const run = (v: unknown, metatype: ArgumentMetadata['metatype'], type: 'body' | 'query' = 'body') =>
  pipe.transform(v, { type, metatype });

describe('CreateSmsTopupDto', () => {
  it.each([[{ amount: 100 }], [{ amount: 5000, note: 'For exam notices' }], [{ amount: 100000 }]])(
    'accepts %j',
    async (b) => {
      await expect(run(b, CreateSmsTopupDto)).resolves.toBeDefined();
    },
  );

  it.each([
    [{}],
    [{ amount: 99 }],
    [{ amount: 100001 }],
    [{ amount: 1.5 }],
    [{ amount: 500, note: 'x'.repeat(501) }],
    [{ amount: 500, school_id: 2 }],
    [{ amount: 500, status: 'approved' }],
  ])('refuses %j', async (b) => {
    await expect(run(b, CreateSmsTopupDto)).rejects.toThrow();
  });
});

describe('DecideSmsTopupDto', () => {
  it.each([[{ status: 'approved' }], [{ status: 'declined', note: 'Pay first' }]])(
    'accepts %j',
    async (b) => {
      await expect(run(b, DecideSmsTopupDto)).resolves.toBeDefined();
    },
  );

  it.each([[{}], [{ status: 'pending' }], [{ status: 'approved', amount: 900 }]])(
    'refuses %j',
    async (b) => {
      await expect(run(b, DecideSmsTopupDto)).rejects.toThrow();
    },
  );
});

describe('PlatformSmsTopupsQueryDto', () => {
  it('accepts the known statuses and refuses others', async () => {
    for (const status of ['pending', 'approved', 'declined', 'all', ''])
      await expect(run({ status }, PlatformSmsTopupsQueryDto, 'query')).resolves.toBeDefined();
    await expect(run({ status: 'open' }, PlatformSmsTopupsQueryDto, 'query')).rejects.toThrow();
  });
});
