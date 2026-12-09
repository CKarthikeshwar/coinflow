/**
 * FILE PURPOSE
 * ------------
 * Renders nothing. On launch it handles "just updated" (and skips the prompt on a first launch of an install or a new
 * version), and on every return to the foreground it runs the daily automatic update check (SPEC-implementation.md §47.4,
 * D54). Mounted next to `SmsReconciler` inside `<MigrationGate>` so the database is ready.
 */

import { useEffect } from 'react';
import { AppState } from 'react-native';

import { runAutoCheck, runUpdateStartup } from '@/services/updates/auto-check';

export function UpdateHost() {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const firstRun = await runUpdateStartup();
      if (!cancelled && !firstRun) await runAutoCheck();
    })().catch(() => {});
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') runAutoCheck().catch(() => {});
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);
  return null;
}
