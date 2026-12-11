import { jest } from '@jest/globals';
import EmailService from '@/utils/email.service.js';
import { LoginAlertService } from './login-alert.service.js';
import type { ClientInfo } from './client-info.js';

const count = jest.fn<(a: any) => Promise<number>>();
const service = new LoginAlertService({ auth_sessions: { count } } as any);
const send = jest.spyOn(EmailService, 'sendEmail');

const owner = { role: 'teacher', userId: 2, schoolId: 5 };
const info: ClientInfo = {
  userAgent: 'UA',
  ip: '1.2.3.4',
  location: 'Dhaka, Bangladesh',
  device: { browser: 'Chrome', os: 'Windows' },
  deviceId: 'device-aaaaaaaaaaaaaaaa',
};

beforeEach(() => send.mockResolvedValue(true));
afterEach(() => jest.resetAllMocks());

describe('LoginAlertService.notify', () => {
  it('sends for a new device when the user has earlier sessions', async () => {
    count.mockResolvedValueOnce(2).mockResolvedValueOnce(0);
    await service.notify(owner, 't@x.com', info, 'fam');
    expect(count).toHaveBeenCalledWith({
      where: { user_role: 'teacher', user_id: 2, school_id: 5, family_id: { not: 'fam' } },
    });
    expect(send).toHaveBeenCalledTimes(1);
    const mail = send.mock.calls[0][0];
    expect(mail).toMatchObject({ to: 't@x.com', subject: 'New login to your account' });
    expect(mail.body).toContain('Chrome on Windows');
    expect(mail.body).toContain('Dhaka, Bangladesh');
    expect(mail.body).toContain('1.2.3.4');
    expect(mail.body).toContain('Asia/Dhaka');
  });

  it('does not send for a known device', async () => {
    count.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
    await service.notify(owner, 't@x.com', info, 'fam');
    expect(send).not.toHaveBeenCalled();
  });

  it('does not send for the first-ever login', async () => {
    count.mockResolvedValue(0);
    await service.notify(owner, 't@x.com', info, 'fam');
    expect(send).not.toHaveBeenCalled();
  });

  it('skips without an email or a device id, without touching the DB', async () => {
    await service.notify(owner, null, info, 'fam');
    await service.notify(owner, 't@x.com', { ...info, deviceId: null }, 'fam');
    expect(count).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('never throws when the email or the lookup fails', async () => {
    count.mockResolvedValueOnce(2).mockResolvedValueOnce(0);
    send.mockRejectedValue(new Error('smtp down'));
    await expect(service.notify(owner, 't@x.com', info, 'fam')).resolves.toBeUndefined();
    count.mockRejectedValue(new Error('db down'));
    await expect(service.notify(owner, 't@x.com', info, 'fam')).resolves.toBeUndefined();
  });
});
