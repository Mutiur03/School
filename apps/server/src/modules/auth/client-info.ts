import { isIP } from 'node:net';
import { UAParser } from 'ua-parser-js';
import type { NodeRequest as Request } from '@nestjs/platform-node';
import type { IpLocator } from './ip-locator.js';

export interface ClientInfo {
  userAgent: string | null;
  ip: string | null;
  location: string | null;
  device: { browser?: string; os?: string; type?: string; name?: string } | null;
  deviceId: string | null;
}

const header = (req: Request, name: string) => {
  const v = req.headers[name];
  return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
};

/**
 * IP comes from `req.ip`, which Express/Nest derives from X-Forwarded-For using TRUST_PROXY hops
 * (the edge worker overwrites X-Forwarded-For with cf-connecting-ip), never from raw headers.
 */
export const clientInfoOf = (req: Request, locator: IpLocator): ClientInfo => {
  const ua = header(req, 'user-agent')?.slice(0, 255) ?? null;
  const raw = (req as { ip?: string }).ip ?? req.socket?.remoteAddress;
  const ip = raw && isIP(raw.replace(/^::ffff:/, '')) ? raw.replace(/^::ffff:/, '') : null;

  const p = ua ? new UAParser(ua).getResult() : null;
  const name = header(req, 'x-device-name')?.slice(0, 100);
  const device: NonNullable<ClientInfo['device']> = {};
  if (p?.browser.name) device.browser = p.browser.name;
  if (p?.os.name) device.os = p.os.name;
  if (p?.device.type) device.type = p.device.type;
  if (name) device.name = name;

  const id = header(req, 'x-device-id');
  return {
    userAgent: ua,
    ip,
    location: ip ? locator.locate(ip) : null,
    device: Object.keys(device).length ? device : null,
    deviceId: id && /^[A-Za-z0-9_-]{16,64}$/.test(id) ? id : null,
  };
};
