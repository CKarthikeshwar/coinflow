/**
 * FILE PURPOSE
 * ------------
 * What the app does about updates when it comes to the foreground (SPEC-implementation.md §47.4 / §47.6, D54):
 * 1. "Just updated" — the running version differs from the one last seen: delete the downloaded file and say so once.
 *    The very first launch of an install, and the first launch of a new version, never prompt (UI-110).
 * 2. The daily automatic check — only with the switch on and at most once per 24 h — and, if a newer version should be
 *    offered, open the prompt; if the user is typing in a sheet, wait until it closes.
 *
 * WHERE IT FITS
 * -------------
 * `src/features/updates/update-host.tsx` calls `runUpdateStartup()` on mount and `runAutoCheck()` on every return to the
 * foreground.
 */

import { getSetting, setSetting } from '@/db/repositories/settings';
import { isAutoCheckDue } from '@/domain/app-update';
import { useSheetRegistry } from '@/stores/sheet-registry';
import { useToast } from '@/stores/toast';

import { checkForUpdate } from './check';
import { showPrompt } from './controller';
import { clearUpdateCache } from './download';
import type { UpdateInfo } from './feed';
import { getInstalledVersion } from './installed-version';

let running = false;

/** `true` when this launch is the first of an install or of a new version (no prompt this time). */
export async function runUpdateStartup(): Promise<boolean> {
  const installed = getInstalledVersion();
  const seen = getSetting<string | null>('update.installedVersionSeen', null);
  if (seen === installed) return false;
  setSetting('update.installedVersionSeen', installed);
  if (seen !== null) {
    // An update just happened: tidy up the downloaded file and say so once (UI-111 step 4).
    await clearUpdateCache();
    useToast.getState().show(`Updated to ${installed}`, undefined, 2500);
  }
  return true;
}

/** Opens the prompt now, or as soon as whatever sheet the user is typing in closes. */
export function offerPrompt(info: UpdateInfo): void {
  if (useSheetRegistry.getState().current === null) {
    showPrompt(info);
    return;
  }
  const unsubscribe = useSheetRegistry.subscribe((s) => {
    if (s.current === null) {
      unsubscribe();
      showPrompt(info);
    }
  });
}

export async function runAutoCheck(now: number = Date.now()): Promise<void> {
  if (running) return;
  if (getSetting<boolean>('update.autoCheck', true) === false) return;
  if (!isAutoCheckDue(getSetting<number | null>('update.lastCheckedAt', null), now)) return;
  running = true;
  try {
    const outcome = await checkForUpdate({ manual: false, now });
    if (outcome.kind === 'available' && outcome.prompt) offerPrompt(outcome.info);
  } finally {
    running = false;
  }
}
