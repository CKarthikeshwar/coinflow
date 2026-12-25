/**
 * FILE PURPOSE
 * ------------
 * Builds the Import preview (UI-116, §48.5): reads what the app already has around the statement's dates and sorts
 * every row into New / Already recorded / Maybe recorded. **Writes nothing.**
 *
 * WHERE IT FITS
 * -------------
 * `buildPreview` is called by the Import screen after the file is parsed and each account ending is resolved;
 * `commit.ts` then writes the rows the user ticked. The pool it compares against is: non-deleted transactions,
 * pending suggestions and dismissed tombstones (D63). A transaction the user deleted is NOT in the pool — it comes
 * back as New (owner's decision, 2026-12-24).
 *
 * IMPORTANT
 * ---------
 * Each row also gets the import's own dedupe key (D62). A row whose key is still held by a live transaction or a
 * pending / dismissed suggestion was imported before and is reported as already recorded.
 */

import { and, eq, gte, isNull, like, lte, not, or } from 'drizzle-orm';
import * as Crypto from 'expo-crypto';

import { db } from '@/db/client';
import { suggestions, transactions } from '@/db/schema';
import { importKeyMaterial } from '@/domain/statement/import-sender';
import { classifyStatementRows } from '@/domain/statement/match';
import {
  IMPORT_MAYBE_WINDOW_MS,
  type Classified,
  type ParsedStatement,
  type PoolEntry,
  type ResolvedRow,
} from '@/domain/statement/types';

export type ImportRange = { from: number; to: number } | null;

export type ImportPreview = {
  format: ParsedStatement['format'];
  /** Every readable row in the file, with its account resolved. */
  rows: ResolvedRow[];
  /** Dedupe key per row index (D62). */
  keys: Record<number, string>;
  classified: Classified;
  /** Rows in the file that could not be read. */
  skipped: number;
  /** First and last payment in the whole file. */
  fileFrom: number;
  fileTo: number;
};

async function sha256(material: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, material, {
    encoding: Crypto.CryptoEncoding.HEX,
  });
}

/** D62 — keys for every row; identical rows in one file get increasing ordinals so none collide. */
export async function importKeysFor(rows: readonly ResolvedRow[]): Promise<Record<number, string>> {
  const seen = new Map<string, number>();
  const keys: Record<number, string> = {};
  for (const r of rows) {
    const base = importKeyMaterial({ ...r, ordinal: 0 });
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    keys[r.index] = await sha256(importKeyMaterial({ ...r, ordinal: n }));
  }
  return keys;
}

/**
 * Is this import key held by something the user still has? A live transaction, a pending suggestion or a dismissed
 * tombstone count. A confirmed suggestion counts only while its transaction is alive — once the transaction is
 * deleted, the payment may be imported again.
 */
export function importKeyIsHeld(key: string): boolean {
  const txn = db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.dedupeKey, key), isNull(transactions.deletedAt)))
    .get();
  if (txn) return true;
  const sug = db.select().from(suggestions).where(eq(suggestions.dedupeKey, key)).get();
  if (!sug) return false;
  if (sug.status === 'dismissed') return false; // CR-49 — dismissing an imported row is not a lasting "no"
  if (sug.status !== 'confirmed') return true;
  if (!sug.confirmedTransactionId) return false;
  const confirmed = db
    .select({ deletedAt: transactions.deletedAt })
    .from(transactions)
    .where(eq(transactions.id, sug.confirmedTransactionId))
    .get();
  return !!confirmed && confirmed.deletedAt === null;
}

function loadPool(from: number, to: number): PoolEntry[] {
  const lo = from - IMPORT_MAYBE_WINDOW_MS;
  const hi = to + IMPORT_MAYBE_WINDOW_MS;
  const txns = db
    .select()
    .from(transactions)
    .where(and(isNull(transactions.deletedAt), gte(transactions.occurredAt, lo), lte(transactions.occurredAt, hi)))
    .all();
  const suggs = db
    .select()
    .from(suggestions)
    .where(
      and(
        or(
          eq(suggestions.status, 'pending'),
          // a dismissed *text* is a deliberate "no"; a dismissed imported row is not (CR-49)
          and(eq(suggestions.status, 'dismissed'), not(like(suggestions.smsSender, 'import:%'))),
        ),
        gte(suggestions.occurredAt, lo),
        lte(suggestions.occurredAt, hi),
      ),
    )
    .all();
  const pool: PoolEntry[] = txns.map((t) => ({
    id: t.id,
    kind: 'transaction',
    accountId: t.accountId,
    direction: t.direction,
    amountMinor: t.amountMinor,
    occurredAt: t.occurredAt,
  }));
  for (const s of suggs) {
    if (s.amountMinor === null || s.direction === null || s.occurredAt === null) continue;
    pool.push({
      id: s.id,
      kind: 'suggestion',
      accountId: s.accountId,
      direction: s.direction,
      amountMinor: s.amountMinor,
      occurredAt: s.occurredAt,
    });
  }
  return pool;
}

export async function buildPreview(
  statement: ParsedStatement,
  accountByLast4: Readonly<Record<string, string>>,
  range: ImportRange = null,
): Promise<ImportPreview> {
  const rows: ResolvedRow[] = statement.rows.map((r) => ({
    ...r,
    accountId: r.accountLast4 ? (accountByLast4[r.accountLast4] ?? null) : null,
  }));
  const keys = await importKeysFor(rows);
  const alreadyImported = new Set<number>();
  for (const r of rows) if (importKeyIsHeld(keys[r.index])) alreadyImported.add(r.index);

  const times = rows.map((r) => r.occurredAt);
  const fileFrom = times.length ? Math.min(...times) : 0;
  const fileTo = times.length ? Math.max(...times) : 0;
  const pool = rows.length ? loadPool(fileFrom, fileTo) : [];
  const classified = classifyStatementRows(rows, pool, alreadyImported, range);
  return { format: statement.format, rows, keys, classified, skipped: statement.skipped, fileFrom, fileTo };
}
