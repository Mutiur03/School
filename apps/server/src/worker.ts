import './instrument.js';
import logger from './utils/logger.js';
import { check } from './config/redis.js';
import { MarksheetWorker } from './modules/marksheets/jobs/marksheet.worker.js';
import { AttendanceSheetWorker } from './modules/attendance/attendance-sheet/attendance-sheet.worker.js';
import { AbsencePushService } from './modules/push/absence-push.service.js';
import { NoticePushService } from './modules/push/notice-push.service.js';
import { ResultPushService } from './modules/push/result-push.service.js';
import { NestFactory } from '@nestjs/core';
// Side effects only: process TZ (Asia/Dhaka, used by PDF dates), dotenv, reflect-metadata.
import './bootstrap.js';
import { WorkerModule } from './worker.module.js';

// Queue consumers and the push notification sender only: a DI context of WorkerModule (no HTTP stack, no route mapping, nothing
// listens, no unrelated feature modules). Its own process (dist/worker.js, service school_worker),
// so PDF rendering never shares an event loop with requests or the live socket.
const nest = await NestFactory.createApplicationContext(WorkerModule);
check();
nest.get(MarksheetWorker).start();
nest.get(AttendanceSheetWorker).start();
nest.get(NoticePushService).start();
nest.get(ResultPushService).start();
nest.get(AbsencePushService).start();
logger.info('Workers started', { marksheets: true, attendanceSheets: true });

let shuttingDown = false;
const gracefulShutdown = async (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Received ${signal}, draining marksheet + attendance-sheet workers…`);

  try {
    await Promise.all([nest.get(MarksheetWorker).drain(), nest.get(AttendanceSheetWorker).drain()]);
  } catch (e) {
    logger.warn('Queue drain error during shutdown', {
      error: e instanceof Error ? e.message : String(e),
    });
  }

  await nest.close();

  process.exit(0);
};

process.on('SIGTERM', () => {
  void gracefulShutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void gracefulShutdown('SIGINT');
});
