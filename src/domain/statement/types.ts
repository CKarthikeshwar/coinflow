/**
 * FILE PURPOSE
 * ------------
 * Shared shapes for "Import a statement" (SPEC-implementation.md Part VI §48, CR-48): what a statement file
 * yields once parsed, the entries it is compared against, and how each row is classified.
 *
 * WHERE IT FITS
 * -------------
 * `phonepe-csv.ts` produces `StatementRow`s; `match.ts` sorts them into New / Already recorded / Maybe against a
 * `PoolEntry[]` the service loads from the database; `services/statement-import/` turns the result into
 * Review Queue suggestions. Pure types — no runtime code, no database, no React.
 */

import type { Direction } from '@/db/schema';

/** One payment read from a statement file. Times are the phone's local time (D-parse in `phonepe-csv.ts`). */
export type StatementRow = {
  /** Stable position within the file (after the header), used as the row's id in the preview. */
  index: number;
  occurredAt: number;
  direction: Direction;
  /** Paise, exact (never a float). */
  amountMinor: number;
  /** Last four digits of the account the statement names ("Paid by XX9672" → "9672"), or null. */
  accountLast4: string | null;
  /** Who was paid / who paid, as the statement words it ("Paid to " / "Received from " removed). */
  payee: string | null;
};

export type ParsedStatement = {
  format: 'phonepe';
  rows: StatementRow[];
  /** Rows that looked like payments but could not be read (unknown type, bad date or amount). */
  skipped: number;
};

export type StatementReadResult =
  | { kind: 'ok'; statement: ParsedStatement }
  | { kind: 'unrecognised'; found: string };

/** Something the app already has that a statement row may be a duplicate of. */
export type PoolEntry = {
  id: string;
  kind: 'transaction' | 'suggestion';
  /** The user's own account, or null for rows from before accounts existed (they match any account). */
  accountId: string | null;
  direction: Direction;
  amountMinor: number;
  occurredAt: number;
};

/** A statement row resolved to one of the user's own accounts. */
export type ResolvedRow = StatementRow & { accountId: string | null };

export type AlreadyRecorded = { row: ResolvedRow; entry: PoolEntry };
export type MaybeRecorded = { row: ResolvedRow; near: PoolEntry };

export type Classified = {
  fresh: ResolvedRow[];
  already: AlreadyRecorded[];
  maybe: MaybeRecorded[];
};

/** D61 — two payments within 3 minutes are the same payment; 3 to 30 minutes apart is a "maybe". */
export const IMPORT_MATCH_WINDOW_MS = 3 * 60_000;
export const IMPORT_MAYBE_WINDOW_MS = 30 * 60_000;
