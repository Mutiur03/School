/**
 * Android: the new APK is downloaded into the app's cache (app-update/build-<n>.apk) with progress,
 * pause and resume (expo-file-system DownloadTask). A download that stopped (paused, dropped
 * connection, app closed) carries on from the bytes already on disk with a Range request.
 * Installing hands a content:// URI to Android's own installer (ACTION_VIEW), which asks for the
 * "install unknown apps" permission the first time. Needs REQUEST_INSTALL_PACKAGES in the binary
 * (app.config.ts): older binaries use the browser instead (selfInstall: false).
 */
import { Directory, DownloadTask, File, Paths } from 'expo-file-system';
import { getContentUriAsync } from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import type { ApkDownload } from './apk';

export type { ApkDownload } from './apk';

const APK_MIME = 'application/vnd.android.package-archive';
const ACTION_VIEW = 'android.intent.action.VIEW';
/** Intent.FLAG_GRANT_READ_URI_PERMISSION */
const FLAG_GRANT_READ_URI_PERMISSION = 1;

const dir = () => new Directory(Paths.cache, 'app-update');
const apkFile = (build: number) => new File(dir(), `build-${build}.apk`);

export function bytesOnDisk(build: number): number {
  try {
    const file = apkFile(build);
    return file.exists ? file.size : 0;
  } catch {
    return 0;
  }
}

export function startApkDownload({
  url,
  build,
  sizeBytes,
  onProgress,
}: {
  url: string;
  build: number;
  sizeBytes: number | null;
  onProgress: (written: number, total: number) => void;
}): ApkDownload {
  dir().create({ idempotent: true, intermediates: true });
  const file = apkFile(build);
  const onDisk = file.exists ? file.size : 0;
  if (sizeBytes && onDisk === sizeBytes) {
    return { done: Promise.resolve('done'), pause() {}, cancel() {} };
  }
  if (sizeBytes && onDisk > sizeBytes) file.delete();
  const resumeFrom = file.exists ? file.size : 0;

  const options = {
    onProgress: ({ bytesWritten, totalBytes }: { bytesWritten: number; totalBytes: number }) =>
      onProgress(bytesWritten, totalBytes > 0 ? totalBytes : (sizeBytes ?? 0)),
  };
  const task =
    resumeFrom > 0
      ? DownloadTask.fromSavable(
          { url, fileUri: file.uri, isDirectory: false, resumeData: String(resumeFrom) },
          options,
        )
      : new DownloadTask(url, file, options);
  let cancelled = false;

  const done = (async () => {
    const result = resumeFrom > 0 ? await task.resumeAsync() : await task.downloadAsync();
    if (result === null) return 'paused' as const;
    const finished = apkFile(build);
    if (sizeBytes && finished.size !== sizeBytes) {
      // Truncated or a different file: start clean next time.
      finished.delete();
      throw new Error('The download was incomplete.');
    }
    return 'done' as const;
  })();

  return {
    done,
    pause: () => {
      if (!cancelled) task.pause();
    },
    cancel: () => {
      cancelled = true;
      task.cancel();
      try {
        const f = apkFile(build);
        if (f.exists) f.delete();
      } catch {
        // Already gone.
      }
    },
  };
}

/** Removes downloaded APKs, except the one for `keepBuild`. */
export function deleteApks(keepBuild?: number): void {
  try {
    const d = dir();
    if (!d.exists) return;
    for (const entry of d.list()) {
      if (entry instanceof File && entry.name !== `build-${keepBuild}.apk`) entry.delete();
    }
  } catch {
    // Cache cleanup is best effort.
  }
}

/** Opens Android's installer on the downloaded APK. false when it could not be started. */
export async function installApk(build: number): Promise<boolean> {
  const file = apkFile(build);
  if (!file.exists) return false;
  try {
    const data = await getContentUriAsync(file.uri);
    // Settles only when the installer closes; nothing to wait for here.
    IntentLauncher.startActivityAsync(ACTION_VIEW, {
      data,
      type: APK_MIME,
      flags: FLAG_GRANT_READ_URI_PERMISSION,
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
