/**
 * FILE PURPOSE
 * ------------
 * Asks GitHub for the newest release and decides what the app should do about it (SPEC-implementation.md §47.4, D52–D57).
 * One GET, no body, no identifiers, default headers plus `Accept` only (D57) — a unit test asserts the exact call.
 *
 * WHERE IT FITS
 * -------------
 * Called by `use-update-prompt.ts` (automatic, at most once a day) and by Settings › App updates (manual). It never
 * throws: every problem becomes `{ kind: 'error' }`, and only a manual check reports it to the user (§47.7 #8).
 */

import { getSetting, setSetting } from '@/db/repositories/settings';
import { decidePrompt, isNewer, parseVersion } from '@/domain/app-update';
import { useUpdateFlow } from '@/stores/update-flow';

import { APK_ASSET_NAME, ASSET_URL_PREFIX, LATEST_RELEASE_URL, SHA256_ASSET_NAME, type UpdateInfo } from './feed';
import { getInstalledVersion } from './installed-version';

const TIMEOUT_MS = 8000;

export type CheckOutcome =
  | { kind: 'available'; info: UpdateInfo; prompt: boolean }
  | { kind: 'up_to_date' }
  | { kind: 'error' };

type ReleaseAsset = { name?: unknown; size?: unknown; browser_download_url?: unknown };

/** Validates GitHub's response; `null` for anything that is not a usable stable release (§47.7 #9 — nothing else is read). */
export function parseRelease(json: unknown): UpdateInfo | null {
  if (!json || typeof json !== 'object') return null;
  const r = json as Record<string, unknown>;
  if (r.draft === true || r.prerelease === true) return null;
  const tag = typeof r.tag_name === 'string' ? r.tag_name : '';
  if (!parseVersion(tag)) return null;
  const assets = Array.isArray(r.assets) ? (r.assets as ReleaseAsset[]) : [];
  const apk = assets.find((a) => a?.name === APK_ASSET_NAME);
  if (!apk || typeof apk.browser_download_url !== 'string' || typeof apk.size !== 'number') return null;
  if (!apk.browser_download_url.startsWith(ASSET_URL_PREFIX) || apk.size <= 0) return null;
  const sha = assets.find((a) => a?.name === SHA256_ASSET_NAME);
  const sha256Url =
    sha && typeof sha.browser_download_url === 'string' && sha.browser_download_url.startsWith(ASSET_URL_PREFIX)
      ? sha.browser_download_url
      : null;
  return {
    version: tag,
    publishedAt: typeof r.published_at === 'string' ? r.published_at : null,
    apkUrl: apk.browser_download_url,
    apkSize: apk.size,
    sha256Url,
  };
}

async function fetchLatest(): Promise<UpdateInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(LATEST_RELEASE_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseRelease(await res.json());
  } finally {
    clearTimeout(timer);
  }
}

/** The cached result of the last good check (what Settings shows instantly, offline too). */
export function getCachedUpdate(): UpdateInfo | null {
  return getSetting<UpdateInfo | null>('update.latest', null);
}

export async function checkForUpdate({ manual, now = Date.now() }: { manual: boolean; now?: number }): Promise<CheckOutcome> {
  const flow = useUpdateFlow.getState();
  if (manual) flow.setChecking(true);
  try {
    const info = await fetchLatest();
    setSetting('update.lastCheckedAt', now);
    flow.setCheckFailed(false);
    setSetting('update.latest', info);
    if (!info) return { kind: 'up_to_date' };
    const installed = getInstalledVersion();
    if (!isNewer(info.version, installed)) return { kind: 'up_to_date' };
    const prompt =
      decidePrompt({
        installed,
        latest: info.version,
        autoCheck: getSetting<boolean>('update.autoCheck', true),
        manual,
        skippedVersion: getSetting<string | null>('update.skippedVersion', null),
        snoozedVersion: getSetting<string | null>('update.snoozedVersion', null),
        snoozeUntil: getSetting<number | null>('update.snoozeUntil', null),
        now,
      }) === 'show';
    return { kind: 'available', info, prompt };
  } catch {
    // Only the manual check tells the user; the automatic one stays silent on bad signal (§47.7 #8).
    if (manual) flow.setCheckFailed(true);
    return { kind: 'error' };
  } finally {
    if (manual) flow.setChecking(false);
  }
}
