/**
 * FILE PURPOSE
 * ------------
 * Drives the update flow (SPEC-implementation.md §47.6): the prompt's three buttons, the download → check → (allow
 * installs) → install steps, cancel, retry, and the browser fallback. State lives in `useUpdateFlow`; what must survive
 * a restart (skipped version, snooze) is written to `app_setting`.
 *
 * WHERE IT FITS
 * -------------
 * Called by `update-sheet.tsx` (buttons), `app-updates.tsx` (Update now) and `use-update-prompt.ts` (automatic prompt).
 */

import { Linking } from 'react-native';

import { setSetting } from '@/db/repositories/settings';
import { SNOOZE_MS } from '@/domain/app-update';
import { useSheetRegistry } from '@/stores/sheet-registry';
import { useToast } from '@/stores/toast';
import { useUpdateFlow } from '@/stores/update-flow';

import { clearUpdateCache, downloadUpdate, UpdateCancelled, type DownloadHandle } from './download';
import { RELEASES_PAGE_URL, UpdateError, type UpdateInfo } from './feed';
import { canInstallPackages, installApk, openInstallPermissionSettings } from './installer';

let handle: DownloadHandle | null = null;

function openSheet(): void {
  useSheetRegistry.getState().open('appUpdate');
}

function closeSheet(): void {
  if (useSheetRegistry.getState().current === 'appUpdate') useSheetRegistry.getState().close();
}

/** The automatic / manual prompt: "New version available" with its three buttons. */
export function showPrompt(info: UpdateInfo): void {
  useUpdateFlow.getState().begin(info, 'prompt');
  openSheet();
}

async function runDownload(info: UpdateInfo): Promise<void> {
  const flow = useUpdateFlow.getState();
  flow.begin(info, 'downloading');
  flow.setProgress(0, info.apkSize);
  const mine = downloadUpdate(info, (done, total) => useUpdateFlow.getState().setProgress(done, total));
  handle = mine;
  try {
    const path = await mine.promise;
    if (handle !== mine) return; // cancelled while finishing
    handle = null;
    // The file is downloaded and verified; installing needs Android's "Install unknown apps" switch (UI-111).
    useUpdateFlow.getState().setReady(path, canInstallPackages() ? 'ready' : 'permission');
  } catch (e) {
    if (handle === mine) handle = null;
    if (e instanceof UpdateCancelled) return;
    useUpdateFlow.getState().setError(e instanceof UpdateError ? e.kind : 'network');
  }
}

/** "Update now" — from the prompt or from Settings: opens the sheet on the download step and starts it. */
export function startUpdate(info: UpdateInfo): void {
  openSheet();
  void runDownload(info);
}

/** Back from Android's settings page: if the switch is now on, move from "Allow installs" to "Ready to install". */
export function refreshPermission(): void {
  const flow = useUpdateFlow.getState();
  if (flow.phase === 'permission' && canInstallPackages()) flow.setPhase('ready');
}

export function openInstallSettings(): void {
  openInstallPermissionSettings();
}

/** "Install" — re-checks the permission (it may have been switched off again), then hands over to Android. */
export async function installNow(): Promise<void> {
  const flow = useUpdateFlow.getState();
  const path = flow.filePath;
  if (!path) return;
  if (!canInstallPackages()) {
    flow.setPhase('permission');
    return;
  }
  flow.setPhase('installing');
  const result = await installApk(path);
  const after = useUpdateFlow.getState();
  if (after.phase !== 'installing') return;
  switch (result) {
    case 'cancelled':
      after.setPhase('ready'); // the user backed out of Android's confirm screen
      break;
    case 'signature':
      after.setError('signature');
      break;
    case 'storage':
      after.setError('storage');
      break;
    case 'failed':
      after.setError('install_failed');
      break;
    default:
      break; // 'installed' — Android is replacing the app; nothing more to show
  }
}

/** Cancel during the download: deletes the partial file and closes the sheet. */
export async function cancelDownload(): Promise<void> {
  const h = handle;
  handle = null;
  await h?.cancel();
  await clearUpdateCache();
  useUpdateFlow.getState().reset();
  closeSheet();
}

/** Leave the sheet (Not now / Close / swipe / back). A running download is cancelled first. */
export async function dismissUpdateSheet(): Promise<void> {
  if (handle) {
    await cancelDownload();
    return;
  }
  if (useUpdateFlow.getState().phase !== 'installing') await clearUpdateCache();
  useUpdateFlow.getState().reset();
  closeSheet();
}

/** "Remind me later" — that version is not offered automatically for 24 h. */
export function remindLater(info: UpdateInfo, now: number = Date.now()): void {
  setSetting('update.snoozedVersion', info.version);
  setSetting('update.snoozeUntil', now + SNOOZE_MS);
  useUpdateFlow.getState().reset();
  closeSheet();
  useToast.getState().show('We’ll remind you tomorrow');
}

/** "Skip this version" — never offered automatically again; a newer version is. Still reachable from Settings. */
export function skipVersion(info: UpdateInfo): void {
  setSetting('update.skippedVersion', info.version);
  useUpdateFlow.getState().reset();
  closeSheet();
}

/** "Download in browser" — the no-permission route. */
export function openInBrowser(info: UpdateInfo | null): void {
  Linking.openURL(info?.apkUrl ?? RELEASES_PAGE_URL).catch(() => {});
}

/** "Try again" after an error. */
export function retry(): void {
  const info = useUpdateFlow.getState().info;
  if (info) void runDownload(info);
}
