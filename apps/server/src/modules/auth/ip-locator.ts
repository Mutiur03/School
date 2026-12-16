import { existsSync } from 'node:fs';
import maxmind, { type CityResponse, type Reader } from 'maxmind';
import { env } from '@/config/env.js';

export interface IpLocator {
  /** "City, Country" or null. Never throws. */
  locate(ip: string | null | undefined): string | null;
}

export const IP_LOCATOR = Symbol('IP_LOCATOR');

type CityReader = Pick<Reader<CityResponse>, 'get'>;

export class MaxMindIpLocator implements IpLocator {
  constructor(private readonly reader: CityReader) {}

  locate(ip: string | null | undefined): string | null {
    if (!ip) return null;
    try {
      const r = this.reader.get(ip);
      const parts = [r?.city?.names?.en, r?.country?.names?.en].filter(Boolean);
      return parts.length ? parts.join(', ').slice(0, 100) : null;
    } catch {
      return null;
    }
  }
}

export const NOOP_IP_LOCATOR: IpLocator = { locate: () => null };

let shared: Promise<IpLocator> | undefined;
/** One reader per process (the mmdb is large), shared by auth and the request logger. */
export const sharedIpLocator = () => (shared ??= createIpLocator());

/** MaxMind reader when GEOIP_DB_PATH points at a file, else the noop locator. */
export const createIpLocator = async (path = env.GEOIP_DB_PATH): Promise<IpLocator> => {
  if (!path || !existsSync(path)) return NOOP_IP_LOCATOR;
  try {
    return new MaxMindIpLocator(await maxmind.open<CityResponse>(path));
  } catch {
    return NOOP_IP_LOCATOR;
  }
};
