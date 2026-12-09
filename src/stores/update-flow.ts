/**
 * FILE PURPOSE
 * ------------
 * The in-memory state of the "App updates" flow (SPEC-implementation.md §47.6): which step the update sheet is on, the
 * download progress, the last error, and whether a Settings check is running / failed. Nothing here is persisted —
 * what survives a restart (skipped version, snooze, the last result) lives in `app_setting` (§47.2).
 *
 * WHERE IT FITS
 * -------------
 * `src/services/updates/controller.ts` drives it; `src/features/updates/update-sheet.tsx` and
 * `src/app/app-updates.tsx` render it.
 */

import { create } from 'zustand';

import type { UpdateErrorKind, UpdateInfo } from '@/services/updates/feed';

/**
 * prompt      — "New version available" (UI-110)
 * downloading — progress bar (UI-111)
 * permission  — "Allow CoinFlow to install updates" (the file is already downloaded and checked)
 * ready       — "Ready to install"
 * installing  — handed to Android's own confirm screen
 * error       — something went wrong; `errorKind` says what
 */
export type UpdatePhase = 'idle' | 'prompt' | 'downloading' | 'permission' | 'ready' | 'installing' | 'error';

type UpdateFlowStore = {
  phase: UpdatePhase;
  info: UpdateInfo | null;
  progress: { done: number; total: number };
  errorKind: UpdateErrorKind | null;
  filePath: string | null;
  /** a Settings "Check for updates" is in flight */
  checking: boolean;
  /** the last manual check could not reach GitHub */
  checkFailed: boolean;
  setChecking: (v: boolean) => void;
  setCheckFailed: (v: boolean) => void;
  begin: (info: UpdateInfo, phase: UpdatePhase) => void;
  setPhase: (phase: UpdatePhase) => void;
  setProgress: (done: number, total: number) => void;
  setReady: (filePath: string, phase: 'ready' | 'permission') => void;
  setError: (kind: UpdateErrorKind) => void;
  reset: () => void;
};

const IDLE = {
  phase: 'idle' as UpdatePhase,
  info: null,
  progress: { done: 0, total: 0 },
  errorKind: null,
  filePath: null,
};

export const useUpdateFlow = create<UpdateFlowStore>((set) => ({
  ...IDLE,
  checking: false,
  checkFailed: false,
  setChecking: (checking) => set({ checking }),
  setCheckFailed: (checkFailed) => set({ checkFailed }),
  begin: (info, phase) => set({ ...IDLE, info, phase }),
  setPhase: (phase) => set({ phase }),
  setProgress: (done, total) => set({ progress: { done, total } }),
  setReady: (filePath, phase) => set({ filePath, phase, errorKind: null }),
  setError: (errorKind) => set({ errorKind, phase: 'error' }),
  reset: () => set({ ...IDLE }),
}));
