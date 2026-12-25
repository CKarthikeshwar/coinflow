/**
 * FILE PURPOSE
 * ------------
 * Turns the text of a picked file into a parsed statement (SPEC-implementation.md §48.5, D66: formats are
 * plug-ins). Only PhonePe CSV ships in v2.4.0; a bank format is added here once a real sample exists.
 *
 * WHERE IT FITS
 * -------------
 * Called by the Import screen right after the file is read from the phone's storage. No database, no network.
 */

import { readPhonePeCsv } from '@/domain/statement/phonepe-csv';
import type { StatementReadResult } from '@/domain/statement/types';

export function readStatement(text: string): StatementReadResult {
  return readPhonePeCsv(text);
}

/** The distinct account endings a statement names, in order of first appearance. */
export function statementLast4s(rows: readonly { accountLast4: string | null }[]): string[] {
  const seen: string[] = [];
  for (const r of rows) if (r.accountLast4 && !seen.includes(r.accountLast4)) seen.push(r.accountLast4);
  return seen;
}
