import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { UAParser } from 'ua-parser-js';
import type { NodeRequest as Request } from '@nestjs/platform-node';
import { env } from '@/config/env.js';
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

const sameSecret = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Client IP, in order:
 * 1. `x-client-ip`, but only when `x-edge-secret` matches EDGE_SECRET: the edge worker sets both
 *    after reading cf-connecting-ip, so it is the real visitor even though the worker's own
 *    request to the origin goes through Cloudflare again (which adds hops and breaks counting).
 * 2. `req.ip`, which Express/Nest derives from X-Forwarded-For using TRUST_PROXY hops.
 * Raw client-sent headers are never trusted without the secret.
 */
export const clientIpOf = (
  req: Request,
  edgeSecret: string | undefined = env.EDGE_SECRET,
): string | null => {
  const edgeIp = header(req, 'x-client-ip');
  const given = header(req, 'x-edge-secret');
  const trustedEdgeIp =
    edgeSecret && given && edgeIp && sameSecret(given, edgeSecret) ? edgeIp : undefined;
  const raw = trustedEdgeIp ?? (req as { ip?: string }).ip ?? req.socket?.remoteAddress;
  return raw && isIP(raw.replace(/^::ffff:/, '')) ? raw.replace(/^::ffff:/, '') : null;
};

// User agents repeat heavily, so parse each distinct one once (per-request logging calls this).
const UA_CACHE_MAX = 500;
const uaCache = new Map<string, ReturnType<UAParser['getResult']>>();
const parseUa = (ua: string) => {
  let r = uaCache.get(ua);
  if (!r) {
    r = new UAParser(ua).getResult();
    if (uaCache.size >= UA_CACHE_MAX) uaCache.clear();
    uaCache.set(ua, r);
  }
  return r;
};

export const deviceOf = (req: Request): ClientInfo['device'] => {
  const ua = header(req, 'user-agent')?.slice(0, 255) ?? null;
  const p = ua ? parseUa(ua) : null;
  const name = header(req, 'x-device-name')?.slice(0, 100);
  // Native apps have no browser user agent, and Chromium can refine it: both describe the device
  // themselves (display only).
  const appOs = header(req, 'x-device-os')?.slice(0, 50);
  const appType = header(req, 'x-device-type');
  const device: NonNullable<ClientInfo['device']> = {};
  if (p?.browser.name) device.browser = p.browser.name;
  if (p?.os.name) device.os = p.os.name;
  if (p?.device.type) device.type = p.device.type;
  // A browser's user agent says "Windows" on 11 and freezes macOS; the client-hint value
  // ("Windows 11") only refines it when it names the same OS.
  if (appOs && (!device.os || appOs.toLowerCase().startsWith(device.os.toLowerCase()))) {
    device.os = appOs;
  }
  if (!device.type && (appType === 'mobile' || appType === 'tablet')) device.type = appType;
  if (name) device.name = name;
  return Object.keys(device).length ? device : null;
};

export const clientInfoOf = (
  req: Request,
  locator: IpLocator,
  edgeSecret: string | undefined = env.EDGE_SECRET,
): ClientInfo => {
  const ip = clientIpOf(req, edgeSecret);
  const id = header(req, 'x-device-id');
  return {
    userAgent: header(req, 'user-agent')?.slice(0, 255) ?? null,
    ip,
    location: ip ? locator.locate(ip) : null,
    device: deviceOf(req),
    deviceId: id && /^[A-Za-z0-9_-]{16,64}$/.test(id) ? id : null,
  };
};
