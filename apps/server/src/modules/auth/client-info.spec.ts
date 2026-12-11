import { clientInfoOf } from './client-info.js';
import type { IpLocator } from './ip-locator.js';

const locator: IpLocator = {
  locate: (ip) => (ip === '8.8.8.8' ? 'Mountain View, United States' : null),
};
const req = (headers: Record<string, string>, ip?: string) =>
  ({ headers, ip, socket: { remoteAddress: '::ffff:1.1.1.1' } }) as never;
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

describe('clientInfoOf', () => {
  it('parses UA, ip, location, device id and name', () => {
    const r = clientInfoOf(
      req(
        { 'user-agent': CHROME, 'x-device-name': 'Pixel 8', 'x-device-id': 'abcdefghij123456' },
        '8.8.8.8',
      ),
      locator,
    );
    expect(r).toMatchObject({
      userAgent: CHROME,
      ip: '8.8.8.8',
      location: 'Mountain View, United States',
      deviceId: 'abcdefghij123456',
      device: { browser: 'Chrome', os: 'Windows', name: 'Pixel 8' },
    });
  });

  it('falls back to socket ip (ipv4-mapped stripped), nulls when absent', () => {
    expect(clientInfoOf(req({}), locator)).toEqual({
      userAgent: null,
      ip: '1.1.1.1',
      location: null,
      device: null,
      deviceId: null,
    });
  });

  it('truncates and validates', () => {
    const r = clientInfoOf(
      req(
        {
          'user-agent': 'x'.repeat(400),
          'x-device-name': 'n'.repeat(300),
          'x-device-id': 'bad id!',
        },
        'garbage',
      ),
      locator,
    );
    expect(r.userAgent).toHaveLength(255);
    expect(r.device?.name).toHaveLength(100);
    expect(r.deviceId).toBeNull();
    expect(r.ip).toBeNull();
  });
});
