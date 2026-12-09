/**
 * What Settings › App updates and the Settings row need to know (SPEC-UI-UX.md §6.26 UI-112): the newest version seen, the
 * state line, and the switch. Reads the persisted settings live (`useSetting`) plus the in-memory check state.
 */

import { useSetting } from '@/db/repositories/settings';
import { isNewer, settingsStatus, type SettingsStatus } from '@/domain/app-update';
import type { UpdateInfo } from '@/services/updates/feed';
import { getInstalledVersion } from '@/services/updates/installed-version';
import { useUpdateFlow } from '@/stores/update-flow';

export function useUpdateState(): {
  installed: string;
  info: UpdateInfo | null;
  status: SettingsStatus;
  lastCheckedAt: number | null;
  autoCheck: boolean;
  checking: boolean;
  updateWaiting: boolean;
} {
  const installed = getInstalledVersion();
  const latest = useSetting<UpdateInfo | null>('update.latest').value ?? null;
  const skipped = useSetting<string | null>('update.skippedVersion').value ?? null;
  const lastCheckedAt = useSetting<number | null>('update.lastCheckedAt').value ?? null;
  const autoCheck = useSetting<boolean>('update.autoCheck').value !== false;
  const checking = useUpdateFlow((s) => s.checking);
  const checkFailed = useUpdateFlow((s) => s.checkFailed);

  return {
    installed,
    info: latest,
    status: settingsStatus({ installed, latest: latest?.version ?? null, skippedVersion: skipped, checkFailed }),
    lastCheckedAt,
    autoCheck,
    checking,
    // The Settings row's dot: a newer version is known, skipped or not.
    updateWaiting: isNewer(latest?.version ?? null, installed),
  };
}

/** "just now", "5 min ago", "3 h ago", "yesterday", or the date. */
export function formatChecked(ts: number | null, now: number = Date.now()): string {
  if (ts === null) return 'never';
  const mins = Math.floor((now - ts) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
