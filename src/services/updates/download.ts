/**
 * FILE PURPOSE
 * ------------
 * Downloads the new APK into the app's cache and proves it is the file the release published (SPEC-implementation.md
 * §47.4, D56): enough free space → published SHA-256 read first → download with progress → size matches the release →
 * the file's SHA-256 (computed natively) matches. Any failure deletes the partial file. Android's own signature check is
 * the second lock when the file is finally handed to the installer.
 *
 * WHERE IT FITS
 * -------------
 * Started by `controller.ts`; cancelled from the update sheet's Cancel button.
 */

import * as FileSystem from 'expo-file-system/legacy';

import { parseSha256 } from '@/domain/app-update';

import { UpdateError, type UpdateInfo } from './feed';
import { sha256File } from './installer';

const DIR_NAME = 'updates/';

function updatesDir(): string {
  return `${FileSystem.cacheDirectory ?? ''}${DIR_NAME}`;
}

/** The plain path a native call wants (no `file://`). */
export function toPath(uri: string): string {
  return uri.startsWith('file://') ? decodeURIComponent(uri.slice('file://'.length)) : uri;
}

/** Deletes every downloaded update file (after an update, or on a failed / cancelled download). */
export async function clearUpdateCache(): Promise<void> {
  try {
    await FileSystem.deleteAsync(updatesDir(), { idempotent: true });
  } catch {
    // nothing to clean up, or the OS already did
  }
}

export type DownloadHandle = {
  /** Resolves with the verified file's path; rejects with an `UpdateError` (`cancelled` is not an error kind — it throws `AbortError`). */
  promise: Promise<string>;
  cancel: () => Promise<void>;
};

export class UpdateCancelled extends Error {
  constructor() {
    super('cancelled');
    this.name = 'UpdateCancelled';
  }
}

async function fetchPublishedHash(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new UpdateError('checksum_missing');
  const hash = parseSha256(await res.text());
  if (!hash) throw new UpdateError('checksum_missing');
  return hash;
}

export function downloadUpdate(info: UpdateInfo, onProgress: (done: number, total: number) => void): DownloadHandle {
  let cancelled = false;
  let task: FileSystem.DownloadResumable | null = null;

  const run = async (): Promise<string> => {
    if (!info.sha256Url) throw new UpdateError('checksum_missing'); // in-app install needs a published checksum (D56)

    const free = await FileSystem.getFreeDiskStorageAsync().catch(() => Number.MAX_SAFE_INTEGER);
    if (free < info.apkSize * 2) throw new UpdateError('storage');

    const expected = await fetchPublishedHash(info.sha256Url);

    await clearUpdateCache();
    const dir = updatesDir();
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const fileUri = `${dir}coinflow-${info.version}.apk`;

    task = FileSystem.createDownloadResumable(info.apkUrl, fileUri, {}, (p) => {
      onProgress(p.totalBytesWritten, p.totalBytesExpectedToWrite > 0 ? p.totalBytesExpectedToWrite : info.apkSize);
    });
    let result: FileSystem.FileSystemDownloadResult | undefined;
    try {
      result = await task.downloadAsync();
    } catch {
      if (cancelled) throw new UpdateCancelled();
      throw new UpdateError('network');
    }
    if (cancelled || !result) throw new UpdateCancelled();
    if (result.status < 200 || result.status >= 300) throw new UpdateError('network');

    const stat = await FileSystem.getInfoAsync(fileUri);
    if (!stat.exists || stat.size !== info.apkSize) throw new UpdateError('size');

    const actual = await sha256File(toPath(fileUri));
    if (!actual || actual.toLowerCase() !== expected) throw new UpdateError('hash');
    return toPath(fileUri);
  };

  const promise = run().catch(async (e) => {
    await clearUpdateCache(); // never leave a partial or wrong file behind (§47.7 #3)
    throw e;
  });

  return {
    promise,
    cancel: async () => {
      cancelled = true;
      try {
        await task?.cancelAsync();
      } catch {
        // already finished
      }
    },
  };
}
