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

  describe('native app self-description (user agent is okhttp/CFNetwork)', () => {
    it('builds the device from the x-device-* headers', () => {
      const r = clientInfoOf(
        req({
          'user-agent': 'okhttp/4.12.0',
          'x-device-name': 'google Pixel 8',
          'x-device-os': 'Android 14',
          'x-device-type': 'mobile',
        }),
        locator,
      );
      expect(r.device).toEqual({ os: 'Android 14', type: 'mobile', name: 'google Pixel 8' });
    });

    it('a browser hint refines the same OS (Windows 11) but cannot swap it for another', () => {
      const win11 = clientInfoOf(
        req({ 'user-agent': CHROME, 'x-device-os': 'Windows 11' }),
        locator,
      );
      expect(win11.device).toMatchObject({ browser: 'Chrome', os: 'Windows 11' });
      const other = clientInfoOf(
        req({ 'user-agent': CHROME, 'x-device-os': 'Android 14' }),
        locator,
      );
      expect(other.device?.os).toBe('Windows');
    });

    it('a real browser user agent wins over the headers; bad types are ignored', () => {
      const r = clientInfoOf(
        req({ 'user-agent': CHROME, 'x-device-os': 'Android 14', 'x-device-type': 'toaster' }),
        locator,
      );
      expect(r.device).toMatchObject({ browser: 'Chrome', os: 'Windows' });
      expect(r.device?.type).toBeUndefined();
    });
  });

  describe('edge-verified client ip', () => {
    const SECRET = 'edge-secret-0123456789';
    const fromEdge = (headers: Record<string, string>, secret: string | null = SECRET) =>
      clientInfoOf(req(headers, '2a06:98c0:3600::103'), locator, secret ?? undefined).ip;

    it('uses x-client-ip when the secret matches', () => {
      expect(fromEdge({ 'x-client-ip': '8.8.8.8', 'x-edge-secret': SECRET })).toBe('8.8.8.8');
    });

    it('ignores it with a wrong or missing secret, or when no secret is configured', () => {
      expect(fromEdge({ 'x-client-ip': '8.8.8.8', 'x-edge-secret': 'wrong-secret-0123456' })).toBe(
        '2a06:98c0:3600::103',
      );
      expect(fromEdge({ 'x-client-ip': '8.8.8.8' })).toBe('2a06:98c0:3600::103');
      expect(fromEdge({ 'x-client-ip': '8.8.8.8', 'x-edge-secret': SECRET }, null)).toBe(
        '2a06:98c0:3600::103',
      );
    });

    it('rejects a trusted but malformed ip', () => {
      expect(fromEdge({ 'x-client-ip': 'not-an-ip', 'x-edge-secret': SECRET })).toBeNull();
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
