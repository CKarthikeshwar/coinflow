/**
 * FILE PURPOSE
 * ------------
 * Writes the rows the user ticked on the Import preview as Review Queue suggestions, and undoes an import
 * (UI-117, §48.5, D58 / D62 / D64).
 *
 * WHERE IT FITS
 * -------------
 * `commitImport` runs after the user presses **Add N to Review Queue**; `undoImport` is the snackbar's **Undo**.
 * Each added item is an ordinary `suggestion` — payee in `account`, the user's own account in `accountId`, the
 * import's key in `dedupeKey`, and `smsSender = import:<format>:<batchId>` so it can be recognised later.
 *
 * IMPORTANT
 * ---------
 * - **No notification is posted**, ever — the notification code is not called, and `reconcile.ts` / the group
 *   summary skip `import:` suggestions.
 * - Everything is written in ONE database transaction: either all ticked rows are added or none.
 * - A stale *confirmed* suggestion that still holds a row's key (its transaction was deleted) is removed first, or
 *   the unique key would silently block re-adding that payment.
 * - `undoImport` removes only items still **pending**; anything the user already saved is a transaction and stays.
 */

import { and, eq, like, ne } from 'drizzle-orm';
import { randomUUID } from 'expo-crypto';

import { db } from '@/db/client';
import { suggestions } from '@/db/schema';
import { batchIdOf, importSender, newBatchId } from '@/domain/statement/import-sender';
import { normalizeAccount } from '@/domain/normalize';
import type { ResolvedRow } from '@/domain/statement/types';

import type { ImportPreview } from './preview';

export type CommitResult = { batchId: string; added: number };

/** `chosen` = the row indexes to add (New rows still ticked, plus any "maybe" rows the user ticked). */
export function commitImport(preview: ImportPreview, chosen: ReadonlySet<number>, now: number = Date.now()): CommitResult {
  const batchId = newBatchId(now);
  const sender = importSender(preview.format, batchId);
  const eligible = new Map<number, ResolvedRow>();
  for (const r of preview.classified.fresh) eligible.set(r.index, r);
  for (const m of preview.classified.maybe) eligible.set(m.row.index, m.row);
  const rows = [...eligible.values()].filter((r) => chosen.has(r.index)).sort((a, b) => a.index - b.index);

  let added = 0;
  db.transaction((tx) => {
    for (const r of rows) {
      const key = preview.keys[r.index];
      // a confirmed suggestion whose transaction was deleted, or one the user dismissed, still holds the key — free it (CR-49)
      tx.delete(suggestions).where(and(eq(suggestions.dedupeKey, key), ne(suggestions.status, 'pending'))).run();
      const res = tx
        .insert(suggestions)
        .values({
          id: randomUUID(),
          amountMinor: r.amountMinor,
          direction: r.direction,
          occurredAt: r.occurredAt,
          account: r.payee,
          normalizedKey: r.payee ? normalizeAccount(r.payee) : null,
          paymentMethod: 'upi',
          smsSender: sender,
          smsReceivedAt: r.occurredAt,
          dedupeKey: key,
          accountId: r.accountId,
          status: 'pending',
          createdAt: now,
        })
        .onConflictDoNothing({ target: suggestions.dedupeKey })
        .run();
      added += res.changes ?? 0;
    }
  });
  return { batchId, added };
}

/** Removes this import's items that are still waiting in the Review Queue; returns how many. */
export function undoImport(batchId: string): number {
  if (!batchIdOf(`import:x:${batchId}`)) return 0;
  const res = db
    .delete(suggestions)
    .where(and(eq(suggestions.status, 'pending'), like(suggestions.smsSender, `import:%:${batchId}`)))
    .run();
  return res.changes ?? 0;
}
