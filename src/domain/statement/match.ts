/**
 * FILE PURPOSE
 * ------------
 * Decides, for each row of a statement, whether the app already has that payment (SPEC-implementation.md §48.4,
 * decisions D59–D63). Output: **fresh** (new — will be added), **already** (found — left alone) and **maybe**
 * (same amount and direction 3 to 30 minutes apart — shown unticked, the user decides).
 *
 * WHERE IT FITS
 * -------------
 * `services/statement-import/preview.ts` loads the `pool` (non-deleted transactions, pending suggestions and
 * dismissed tombstones around the statement's dates) and calls `classifyStatementRows`. Pure and deterministic:
 * no database, no clock, no randomness.
 *
 * IMPORTANT
 * ---------
 * - **One-to-one (D60).** Each pool entry can account for at most one statement row, so two ₹50 payments in the
 *   same minute with one already recorded give one `already` and one `fresh`.
 * - Pairs are assigned **closest first** (smallest time gap), ties broken by row order then pool order.
 * - The account is NOT compared (CR-49): bank texts name an account by 3 digits and a statement by 4, so the same
 *   account can exist twice; direction + amount + time is the signal.
 * - `alreadyImported` are rows whose own import key (D62) was already found — they are `already` without needing
 *   a pool entry (the earlier import's rows may since have been saved, deleted or purged).
 * - Soft-deleted transactions are never in the pool (the owner's decision, 2026-12-24: they come back as new).
 */

import {
  IMPORT_MATCH_WINDOW_MS,
  IMPORT_MAYBE_WINDOW_MS,
  type Classified,
  type PoolEntry,
  type ResolvedRow,
} from './types';

function sameKind(row: ResolvedRow, entry: PoolEntry): boolean {
  return entry.direction === row.direction && entry.amountMinor === row.amountMinor;
}

export function classifyStatementRows(
  rows: readonly ResolvedRow[],
  pool: readonly PoolEntry[],
  alreadyImported: ReadonlySet<number> = new Set(),
  range: { from: number; to: number } | null = null,
): Classified {
  const inRange = rows.filter((r) => !range || (r.occurredAt >= range.from && r.occurredAt <= range.to));
  const result: Classified = { fresh: [], already: [], maybe: [] };

  const todo: ResolvedRow[] = [];
  for (const row of inRange) {
    if (alreadyImported.has(row.index)) {
      // its own earlier import — there may be no pool entry left to point at, so show the nearest one if any
      const entry = pool.find((e) => sameKind(row, e) && Math.abs(e.occurredAt - row.occurredAt) <= IMPORT_MAYBE_WINDOW_MS);
      result.already.push({ row, entry: entry ?? syntheticEntry(row) });
    } else {
      todo.push(row);
    }
  }

  // every (row, entry) pair within the window, closest first
  const pairs: { row: ResolvedRow; entry: PoolEntry; gap: number; poolAt: number }[] = [];
  todo.forEach((row) => {
    pool.forEach((entry, poolAt) => {
      if (!sameKind(row, entry)) return;
      const gap = Math.abs(entry.occurredAt - row.occurredAt);
      if (gap <= IMPORT_MATCH_WINDOW_MS) pairs.push({ row, entry, gap, poolAt });
    });
  });
  pairs.sort((a, b) => a.gap - b.gap || a.row.index - b.row.index || a.poolAt - b.poolAt);

  const rowDone = new Set<number>();
  const entryUsed = new Set<string>();
  for (const p of pairs) {
    if (rowDone.has(p.row.index) || entryUsed.has(`${p.entry.kind}:${p.entry.id}`)) continue;
    rowDone.add(p.row.index);
    entryUsed.add(`${p.entry.kind}:${p.entry.id}`);
    result.already.push({ row: p.row, entry: p.entry });
  }

  for (const row of todo) {
    if (rowDone.has(row.index)) continue;
    let near: PoolEntry | null = null;
    let nearGap = Infinity;
    for (const entry of pool) {
      if (entryUsed.has(`${entry.kind}:${entry.id}`) || !sameKind(row, entry)) continue;
      const gap = Math.abs(entry.occurredAt - row.occurredAt);
      if (gap > IMPORT_MATCH_WINDOW_MS && gap <= IMPORT_MAYBE_WINDOW_MS && gap < nearGap) {
        near = entry;
        nearGap = gap;
      }
    }
    if (near) result.maybe.push({ row, near });
    else result.fresh.push(row);
  }

  result.already.sort((a, b) => a.row.index - b.row.index);
  result.maybe.sort((a, b) => a.row.index - b.row.index);
  result.fresh.sort((a, b) => a.index - b.index);
  return result;
}

function syntheticEntry(row: ResolvedRow): PoolEntry {
  return {
    id: `import-${row.index}`,
    kind: 'suggestion',
    accountId: row.accountId,
    direction: row.direction,
    amountMinor: row.amountMinor,
    occurredAt: row.occurredAt,
  };
}
