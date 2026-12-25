/**
 * FILE PURPOSE
 * ------------
 * Reads a PhonePe "Transaction Statement" CSV into `StatementRow`s (SPEC-implementation.md §48.4).
 *
 * The file looks like: a title line, a "Duration" line, a blank line, then a header row
 * (`Date,Time,Transaction Details,Transaction ID,UTR,Transaction Type,Credit/debit instrument,Amount`), the
 * payments, and a legal disclaimer. So the header is found BY ITS COLUMN NAMES, never by line number; anything
 * before it is preamble and anything after the last payment is footer.
 *
 * WHERE IT FITS
 * -------------
 * `services/statement-import` calls `readPhonePeCsv(text)`. The result is compared with what the app already has
 * in `match.ts`. Nothing here touches the database, the clock zone is the phone's, and amounts are parsed as exact
 * paise (never floating point — "9.36" must be 936).
 *
 * IMPORTANT
 * ---------
 * The transaction id and UTR are read by the parser's format but deliberately NOT returned: the app does not store
 * them (D59). If PhonePe changes its columns, `readPhonePeCsv` returns `unrecognised` and nothing is written.
 */

import { parseCsv } from './csv';
import type { ParsedStatement, StatementReadResult, StatementRow } from './types';

const REQUIRED = ['date', 'time', 'transaction details', 'transaction type', 'amount'] as const;
const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/** "Dec 11, 2026" + "03:39 pm" → local epoch ms, or null. */
export function parseStatementDateTime(date: string, time: string): number | null {
  const d = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})\s*([ap]m)$/i.exec(time.trim());
  if (!d || !t) return null;
  const month = MONTHS[d[1].toLowerCase()];
  if (month === undefined) return null;
  let hour = Number(t[1]);
  const minute = Number(t[2]);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  const pm = t[3].toLowerCase() === 'pm';
  if (hour === 12) hour = pm ? 12 : 0;
  else if (pm) hour += 12;
  const ms = new Date(Number(d[3]), month, Number(d[2]), hour, minute).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/** "9.36" → 936, "1,083.6" → 108360, "20" → 2000. Exact; null for anything that isn't a positive amount. */
export function parseAmountMinor(raw: string): number | null {
  const s = raw.replace(/[,₹\s]/g, '');
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const minor = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || '0');
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

function last4Of(instrument: string): string | null {
  const m = /X{2,}\s*(\d{4})\b/i.exec(instrument) ?? /(\d{4})\s*$/.exec(instrument);
  return m ? m[1] : null;
}

function payeeOf(details: string): string | null {
  const cleaned = details
    .replace(/^\s*(paid to|received from)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || null;
}

/** Up to three cells of the first line that looks like a header, for the "doesn't look like…" message. */
function guessHeader(rows: string[][]): string {
  const row = rows.find((r) => r.filter((c) => c.trim()).length >= 3);
  return row ? row.slice(0, 3).map((c) => c.trim()).join(', ') : '';
}

export function readPhonePeCsv(text: string): StatementReadResult {
  const rows = parseCsv(text);
  const headerAt = rows.findIndex((r) => {
    const names = r.map((c) => c.trim().toLowerCase());
    return REQUIRED.every((n) => names.includes(n));
  });
  if (headerAt < 0) return { kind: 'unrecognised', found: guessHeader(rows) };

  const names = rows[headerAt].map((c) => c.trim().toLowerCase());
  const col = (n: string) => names.indexOf(n);
  const cDate = col('date');
  const cTime = col('time');
  const cDetails = col('transaction details');
  const cType = col('transaction type');
  const cInstr = col('credit/debit instrument');
  const cAmount = col('amount');

  const out: StatementRow[] = [];
  let skipped = 0;
  for (const r of rows.slice(headerAt + 1)) {
    // the legal footer is prose with at most a comma or two — never a payment
    if (r.length < 6) continue;
    const type = (r[cType] ?? '').trim().toUpperCase();
    const occurredAt = parseStatementDateTime(r[cDate] ?? '', r[cTime] ?? '');
    const amountMinor = parseAmountMinor(r[cAmount] ?? '');
    if ((type !== 'DEBIT' && type !== 'CREDIT') || occurredAt === null || amountMinor === null) {
      skipped += 1;
      continue;
    }
    out.push({
      index: out.length,
      occurredAt,
      direction: type === 'DEBIT' ? 'debit' : 'credit',
      amountMinor,
      accountLast4: cInstr >= 0 ? last4Of(r[cInstr] ?? '') : null,
      payee: payeeOf(r[cDetails] ?? ''),
    });
  }
  const statement: ParsedStatement = { format: 'phonepe', rows: out, skipped };
  return { kind: 'ok', statement };
}
