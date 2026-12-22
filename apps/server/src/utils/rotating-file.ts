import type { Logger } from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';

type Options = DailyRotateFile.DailyRotateFileTransportOptions;

/**
 * Adds a rotating log file that cannot take the process down. A failed write (disk full, folder not
 * writable) comes out of the file stream inside the transport, where neither winston nor
 * `exitOnError` catches it, so it ends the process. Here the file is dropped, console logging goes
 * on, and the file is opened again after `retryMs`.
 */
export const addRotatingFile = (logger: Logger, options: Options, retryMs = 60_000): void => {
  let transport: DailyRotateFile | undefined;
  let failed = false;

  const reopenLater = (error: Error) => {
    if (failed) return;
    failed = true;
    // Not through the logger: its other files are on the same full disk.
    console.error(`Log file ${options.filename} stopped, retrying later: ${error.message}`);
    if (transport) logger.remove(transport);
    setTimeout(() => addRotatingFile(logger, options, retryMs), retryMs).unref();
  };

  try {
    transport = new DailyRotateFile(options);
    // `logStream` is the inner file stream; the transport does not forward its errors.
    (transport as unknown as { logStream: NodeJS.EventEmitter }).logStream.on('error', reopenLater);
    logger.add(transport);
  } catch (error) {
    reopenLater(error as Error);
  }
};
