/**
 * Web build: never used (the prompt is Android only, see AppUpdateProvider). Same surface as
 * apk.native.ts so the provider type-checks on every platform.
 */
export interface ApkDownload {
  /** Resolves 'done' when the whole file is on disk, 'paused' after pause(). Rejects on failure. */
  done: Promise<'done' | 'paused'>;
  pause(): void;
  cancel(): void;
}

export function bytesOnDisk(_build: number): number {
  return 0;
}

export function startApkDownload(_opts: {
  url: string;
  build: number;
  sizeBytes: number | null;
  onProgress: (written: number, total: number) => void;
}): ApkDownload {
  return { done: Promise.reject(new Error('Not supported here')), pause() {}, cancel() {} };
}

export function deleteApks(_keepBuild?: number): void {}

export async function installApk(_build: number): Promise<boolean> {
  return false;
}
