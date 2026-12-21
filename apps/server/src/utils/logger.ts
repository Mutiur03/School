import winston from 'winston';
import path from 'path';
import { addRotatingFile } from './rotating-file.js';

const logsDir = path.resolve('logs');

const { combine, timestamp, printf, colorize, errors, json } = winston.format;

// Custom format for console output (development)
const devConsoleFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  errors({ stack: true }),
  printf(({ level, message, timestamp, stack, ...meta }) => {
    if (level === '\x1B[32mhttp\x1B[39m' || level === 'http') {
      const { method, url, status, duration_ms } = meta;
      if (method && url) {
        return `[${timestamp}] ${level}: ${method} ${url} ${status || ''} (${duration_ms || ''}ms)`;
      }
    }
    const metaStr = Object.keys(meta).length > 0 ? `\n${JSON.stringify(meta, null, 2)}` : '';
    return `[${timestamp}] ${level}: ${stack || message}${metaStr}`;
  }),
);

// Clean JSON format for file output (production / file logs)
const fileFormat = combine(
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  errors({ stack: true }),
  json(),
);

// ── Transports ──────────────────────────────────────────────────────────────

const consoleTransport = new winston.transports.Console({
  format: process.env.NODE_ENV === 'development' ? devConsoleFormat : fileFormat,
  level: process.env.NODE_ENV === 'development' ? 'debug' : 'http',
  // Jest prints every console write with a stack; set TEST_LOGS=1 to see them.
  silent: process.env.NODE_ENV === 'test' && !process.env.TEST_LOGS,
});

// ── Logger instance ─────────────────────────────────────────────────────────

const logger = winston.createLogger({
  levels: {
    ...winston.config.npm.levels,
    http: 3, // Sit right after info (2) and before verbose (4)
  },
  level: 'http',
  transports: [consoleTransport],
  exitOnError: false,
});

// Unheard, an error from a transport (e.g. zipping a rotated file) would end the process.
logger.on('error', (error: Error) => console.error(`Logging error: ${error.message}`));

// ── Rotating files ──────────────────────────────────────────────────────────

const rotating = {
  dirname: logsDir,
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  format: fileFormat,
};

// All logs (info and above)
addRotatingFile(logger, {
  ...rotating,
  filename: 'combined-%DATE%.log',
  maxSize: '20m',
  maxFiles: '30d',
  level: 'info',
});

// Errors only
addRotatingFile(logger, {
  ...rotating,
  filename: 'error-%DATE%.log',
  maxSize: '10m',
  maxFiles: '60d', // Keep error logs longer
  level: 'error',
});

// HTTP access log (requests)
addRotatingFile(logger, {
  ...rotating,
  filename: 'access-%DATE%.log',
  maxSize: '50m',
  maxFiles: '14d',
  level: 'http',
});

// ── Convenience stream for morgan ───────────────────────────────────────────
(logger as any).stream = {
  write: (message: string) => {
    logger.http(message.trim());
  },
};

export default logger;
