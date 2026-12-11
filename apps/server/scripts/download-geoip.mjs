// Downloads the db-ip city lite .mmdb (current month, else previous). Never fails the build.
// Usage: node download-geoip.mjs [output-path]   (default data/geoip/dbip-city-lite.mmdb)
// GEOIP_DB_URL: direct link to a .mmdb or .mmdb.gz instead of db-ip; "none" skips the download.
import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';

const out = process.argv[2] ?? 'data/geoip/dbip-city-lite.mmdb';
const dir = dirname(out);
const ym = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const now = new Date();
const months = [ym(now), ym(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)))];
const override = process.env.GEOIP_DB_URL?.trim();
const urls = override
  ? [override]
  : months.map((m) => `https://download.db-ip.com/free/dbip-city-lite-${m}.mmdb.gz`);

try {
  if (override === 'none') {
    console.log('geoip: download skipped (GEOIP_DB_URL=none)');
    process.exit(0);
  }
  mkdirSync(dir, { recursive: true });
  for (const url of urls) {
    const res = await fetch(url);
    if (!res.ok || !res.body) continue;
    const body = Readable.fromWeb(res.body);
    await pipeline(url.endsWith('.gz') ? body.pipe(createGunzip()) : body, createWriteStream(out));
    console.log(`geoip: ${out} (${url}); set GEOIP_DB_PATH=${out}`);
    process.exit(0);
  }
  console.log('geoip: download skipped (not available)');
} catch (e) {
  console.log(`geoip: download skipped (${e instanceof Error ? e.message : e})`);
}
