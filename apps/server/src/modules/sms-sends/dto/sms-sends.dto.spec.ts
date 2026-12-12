import { ValidationPipe } from '@nestjs/common';
import { SmsSendsQueryDto } from './sms-sends.dto.js';

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const run = (query: unknown) =>
  pipe.transform(query, { type: 'query', metatype: SmsSendsQueryDto });

describe('SmsSendsQueryDto', () => {
  it.each([
    [{}],
    [{ category: 'attendance', status: 'failed', date: '2026-12-12', page: '2', limit: '50' }],
    [{ category: 'all', status: 'all' }],
    [{ category: '', date: '' }],
  ])('accepts %j', async (q) => {
    await expect(run(q)).resolves.toBeDefined();
  });

  it.each([
    [{ category: 'password_reset' }],
    [{ status: 'sent' }],
    [{ date: 'yesterday' }],
    [{ limit: '101' }],
    [{ page: '0' }],
    [{ school_id: '1' }],
  ])('refuses %j', async (q) => {
    await expect(run(q)).rejects.toThrow();
  });
});
