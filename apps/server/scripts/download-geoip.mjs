// Downloads the db-ip city lite .mmdb (current month, else previous) to data/geoip/. Never fails the build.
import { createWriteStream, mkdirSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';

const dir = 'data/geoip';
const out = `${dir}/dbip-city-lite.mmdb`;
const ym = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const now = new Date();
const months = [ym(now), ym(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)))];

try {
  mkdirSync(dir, { recursive: true });
  for (const m of months) {
    const res = await fetch(`https://download.db-ip.com/free/dbip-city-lite-${m}.mmdb.gz`);
    if (!res.ok || !res.body) continue;
    await pipeline(Readable.fromWeb(res.body), createGunzip(), createWriteStream(out));
    console.log(`geoip: ${out} (${m}); set GEOIP_DB_PATH=${out}`);
    process.exit(0);
  }
  console.log('geoip: download skipped (not available)');
} catch (e) {
  console.log(`geoip: download skipped (${e instanceof Error ? e.message : e})`);
}
