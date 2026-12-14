import './instrument.js';
import path from 'path';
import fs from 'fs';
import { env } from './config/env.js';
import logger from './utils/logger.js';
import { check } from './config/redis.js';
import generateToken from '@/utils/generateSetupToken.js';
import { createNestApp } from './bootstrap.js';

const nest = await createNestApp();
const PORT = env.PORT || 5000;

generateToken();
const httpServer = nest.getHttpServer();

httpServer.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    logger.error(
      `Port ${PORT} is already in use — stop the other process or run "pnpm clean:ports" from the repo root`,
    );
  } else {
    logger.error('HTTP server failed to start', { error: err.message, code: err.code });
  }
  process.exit(1);
});

await nest.listen(PORT);
fs.mkdir(path.resolve('logs'), { recursive: true }, (err) => {
  if (err) logger.error('Error creating logs directory', { error: err.message });
  else logger.info('Logs directory ready', { path: path.resolve('logs') });
});
logger.info(`Server started`, {
  port: PORT,
  mode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
  health: `http://localhost:${PORT}/api/health`,
});
check();

let shuttingDown = false;
const gracefulShutdown = async (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Received ${signal}, closing HTTP server…`);

  await new Promise<void>((resolve) => {
    httpServer.close(() => {
      logger.info('HTTP server closed');
      resolve();
    });
  });

  await nest.close();

  process.exit(0);
};

process.on('SIGTERM', () => {
  void gracefulShutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void gracefulShutdown('SIGINT');
});
