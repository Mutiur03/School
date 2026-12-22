import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import winston from 'winston';
import { addRotatingFile } from './rotating-file.js';

let dirname: string;
let logger: winston.Logger;
let consoleError: ReturnType<typeof jest.spyOn>;

beforeEach(() => {
  dirname = mkdtempSync(path.join(tmpdir(), 'logs-'));
  logger = winston.createLogger({ transports: [new winston.transports.Console({ silent: true })] });
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  logger.close();
  consoleError.mockRestore();
  rmSync(dirname, { recursive: true, force: true });
});

const files = () => logger.transports.slice(1);

/** What the file stream does when the disk is full; unheard, this throws. */
const failWrite = (transport: winston.transport) =>
  (transport as unknown as { logStream: NodeJS.EventEmitter }).logStream.emit(
    'error',
    new Error('ENOSPC: no space left on device, write'),
  );

it('drops the file on a failed write and opens it again later', async () => {
  addRotatingFile(logger, { dirname, filename: 'a-%DATE%.log' }, 20);
  const [first] = files();
  expect(() => failWrite(first)).not.toThrow();
  expect(files()).toHaveLength(0);
  expect(consoleError).toHaveBeenCalledTimes(1);

  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(files()).toHaveLength(1);
  expect(files()[0]).not.toBe(first);
});

it('leaves the other files alone and handles repeated errors once', () => {
  addRotatingFile(logger, { dirname, filename: 'a-%DATE%.log' });
  addRotatingFile(logger, { dirname, filename: 'b-%DATE%.log' });
  const [first, second] = files();
  failWrite(first);
  failWrite(first);
  expect(files()).toEqual([second]);
  expect(consoleError).toHaveBeenCalledTimes(1);
});
