import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const expoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const serverDir = path.resolve(expoDir, '../server');
export const webDir = path.join(expoDir, 'dist', 'e2e-web');
/** Resolve server-only deps (bcrypt, pg) without adding them to this package. */
export const requireFromServer = createRequire(path.join(serverDir, 'package.json'));
