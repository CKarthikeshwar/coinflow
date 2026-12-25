/**
 * FILE PURPOSE
 * ------------
 * The state of one "Import a statement" session (SPEC-UI-UX.md §6.27, SPEC-implementation.md §48.6): the parsed
 * file, which of the user's accounts each ending maps to, the preview, the date range, the tab being looked at, and
 * which rows are ticked. Held in memory only; `reset()` clears it when the screen closes or the import is done.
 *
 * WHERE IT FITS
 * -------------
 * `services/statement-import/controller.ts` writes it; `app/import-statement.tsx` and the import sheet read it.
 */

import { create } from 'zustand';

import type { ParsedStatement } from '@/domain/statement/types';
import type { ImportPreview } from '@/services/statement-import';

export type ImportTab = 'fresh' | 'already' | 'maybe';

type ImportFlowState = {
  fileName: string | null;
  statement: ParsedStatement | null;
  /** last4 → my-account id */
  accountMap: Record<string, string>;
  /** Endings still waiting for the user to pick an account. */
  askLast4: string[];
  preview: ImportPreview | null;
  rangeMode: 'whole' | 'custom';
  /** Day-level custom bounds (start of the first day, end of the last day). */
  range: { from: number; to: number } | null;
  tab: ImportTab;
  /** New rows the user unticked. */
  unticked: Set<number>;
  /** "Maybe" rows the user ticked. */
  tickedMaybe: Set<number>;
  busy: boolean;
  set: (patch: Partial<Omit<ImportFlowState, 'set' | 'reset' | 'toggleFresh' | 'toggleMaybe'>>) => void;
  toggleFresh: (index: number) => void;
  toggleMaybe: (index: number) => void;
  reset: () => void;
};

const empty = {
  fileName: null,
  statement: null,
  accountMap: {},
  askLast4: [],
  preview: null,
  rangeMode: 'whole' as const,
  range: null,
  tab: 'fresh' as ImportTab,
  unticked: new Set<number>(),
  tickedMaybe: new Set<number>(),
  busy: false,
};

export const useImportFlow = create<ImportFlowState>((set) => ({
  ...empty,
  set: (patch) => set(patch),
  toggleFresh: (index) =>
    set((s) => {
      const next = new Set(s.unticked);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return { unticked: next };
    }),
  toggleMaybe: (index) =>
    set((s) => {
      const next = new Set(s.tickedMaybe);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return { tickedMaybe: next };
    }),
  reset: () => set({ ...empty, unticked: new Set(), tickedMaybe: new Set() }),
}));

/** Row indexes that will be added: New rows not unticked + "maybe" rows ticked. */
export function chosenIndexes(state: Pick<ImportFlowState, 'preview' | 'unticked' | 'tickedMaybe'> = useImportFlow.getState()): Set<number> {
  const out = new Set<number>();
  for (const r of state.preview?.classified.fresh ?? []) if (!state.unticked.has(r.index)) out.add(r.index);
  for (const m of state.preview?.classified.maybe ?? []) if (state.tickedMaybe.has(m.row.index)) out.add(m.row.index);
  return out;
}
