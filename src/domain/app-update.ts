/**
 * FILE PURPOSE
 * ------------
 * The pure rules behind "App updates" (SPEC-implementation.md §47.3, CR-44): reading a version, comparing two, and
 * deciding whether the automatic prompt should appear. No React Native, no network, no database — so every rule here is
 * unit-tested directly (`app-update.test.ts`).
 *
 * WHERE IT FITS
 * -------------
 * `src/services/updates/check.ts` calls `parseVersion` / `decidePrompt` after reading the newest GitHub release;
 * `src/features/updates/use-update-state.ts` calls `settingsStatus` for the Settings › App updates page.
 */

export type Version = readonly [number, number, number];

/** `v2.2.0` or `2.2.0` → `[2, 2, 0]`. Anything else (a pre-release tag, a build suffix, junk) → `null`, so it is never offered. */
export function parseVersion(raw: string | null | undefined): Version | null {
  if (typeof raw !== 'string') return null;
  const m = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(raw.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Negative when `a` is older, 0 when equal, positive when `a` is newer. Numeric per part, so 2.10.0 > 2.9.0. */
export function compareVersions(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

/** True only when `latest` is strictly newer than `installed` — an equal or lower version is never offered (no downgrades). */
export function isNewer(latest: string | null | undefined, installed: string | null | undefined): boolean {
  const l = parseVersion(latest);
  const i = parseVersion(installed);
  if (!l || !i) return false;
  return compareVersions(l, i) > 0;
}

/** "Remind me later" hides a version for this long. */
export const SNOOZE_MS = 24 * 60 * 60_000;
/** The automatic check runs at most this often. */
export const AUTO_CHECK_INTERVAL_MS = 24 * 60 * 60_000;

export type PromptInput = {
  installed: string;
  latest: string | null;
  autoCheck: boolean;
  /** true for the Settings › Check for updates button — ignores Skip and Remind-later */
  manual: boolean;
  skippedVersion: string | null;
  snoozedVersion: string | null;
  snoozeUntil: number | null;
  now: number;
};

/**
 * Should the "New version available" sheet open right now? (D55)
 * - manual: whenever the latest is newer than what is installed;
 * - automatic: also needs the switch on, the version not skipped, and not inside that version's snooze.
 */
export function decidePrompt(i: PromptInput): 'show' | 'none' {
  if (!isNewer(i.latest, i.installed)) return 'none';
  if (i.manual) return 'show';
  if (!i.autoCheck) return 'none';
  if (i.skippedVersion && i.skippedVersion === i.latest) return 'none';
  if (i.snoozedVersion && i.snoozedVersion === i.latest && i.snoozeUntil !== null && i.now < i.snoozeUntil) return 'none';
  return 'show';
}

/** Whether the daily automatic check is due. */
export function isAutoCheckDue(lastCheckedAt: number | null, now: number): boolean {
  return lastCheckedAt === null || now - lastCheckedAt >= AUTO_CHECK_INTERVAL_MS || now < lastCheckedAt;
}

export type SettingsStatus = 'up_to_date' | 'available' | 'skipped' | 'error';

/** The state line of Settings › App updates (UI-112). `checkFailed` is the last manual check having errored. */
export function settingsStatus(input: {
  installed: string;
  latest: string | null;
  skippedVersion: string | null;
  checkFailed: boolean;
}): SettingsStatus {
  if (input.checkFailed) return 'error';
  if (!isNewer(input.latest, input.installed)) return 'up_to_date';
  return input.skippedVersion && input.skippedVersion === input.latest ? 'skipped' : 'available';
}

/** The first 64-hex token of a `sha256sum`-style file ("<hash>  coinflow.apk"), lower-cased; `null` if there is none. */
export function parseSha256(text: string): string | null {
  const m = /\b([0-9a-fA-F]{64})\b/.exec(text);
  return m ? m[1].toLowerCase() : null;
}

/** "43 MB" — one decimal under 10 MB, whole megabytes above, never "0 MB". */
export function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (!Number.isFinite(mb) || mb <= 0) return '—';
  return mb < 10 ? `${Math.max(0.1, Math.round(mb * 10) / 10)} MB` : `${Math.round(mb)} MB`;
}
