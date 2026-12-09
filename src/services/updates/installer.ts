/**
 * FILE PURPOSE
 * ------------
 * The app's side of the native installer helpers (SPEC-implementation.md §47.5): the "Install unknown apps" permission,
 * the streaming SHA-256 of the downloaded file, and the hand-off to Android's package installer. The Kotlin lives in
 * `modules/coinflow-sms` (`ApkInstaller.kt`, `CoinflowSmsModule.kt`); this file adds only safe fallbacks for
 * iOS / web / a client without the module, so callers never need to check.
 */

import * as CoinflowSms from '../../../modules/coinflow-sms';
import type { InstallResult } from '../../../modules/coinflow-sms';

/** Whether Android currently lets CoinFlow install apps (the per-app "Install unknown apps" switch). */
export function canInstallPackages(): boolean {
  return CoinflowSms.canInstallPackages();
}

/** Opens the system page where the user can allow CoinFlow to install apps. */
export function openInstallPermissionSettings(): boolean {
  return CoinflowSms.openInstallPermissionSettings();
}

/** Lower-case hex SHA-256 of a local file, computed natively (a 43 MB file is not hashed in JS). `null` if it could not be read. */
export async function sha256File(path: string): Promise<string | null> {
  return CoinflowSms.sha256FileAsync(path);
}

/** Hands the file to Android's installer. Resolves once Android reports an outcome. */
export async function installApk(path: string): Promise<InstallResult> {
  return CoinflowSms.installApkAsync(path);
}

export type { InstallResult };
