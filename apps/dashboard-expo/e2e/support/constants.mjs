/**
 * Node-side view of constants.json (also imported by the TS fixtures). Ports can be overridden
 * with E2E_API_PORT / E2E_WEB_PORT.
 */
import fs from 'node:fs';

const c = JSON.parse(fs.readFileSync(new URL('./constants.json', import.meta.url), 'utf8'));

export const API_PORT = Number(process.env.E2E_API_PORT || c.apiPort);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT || c.webPort);
/** Tenant host the app sends as x-tenant-host; the server maps `<subdomain>.localhost`. */
export const SCHOOL_HOST = c.schoolHost;
export const SCHOOL_SUBDOMAIN = c.schoolSubdomain;
export const ADMIN = c.admin;
/** Seeded students: class 6, section A, this year. Rolls follow the array order. */
export const STUDENTS = c.students;
