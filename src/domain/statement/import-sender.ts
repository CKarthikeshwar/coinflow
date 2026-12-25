/**
 * FILE PURPOSE
 * ------------
 * An import tags its Review Queue items through the existing `smsSender` column (D64) — no new column, no
 * migration: `import:phonepe:<batchId>`. These helpers build and read that tag, and the import's own dedupe key.
 *
 * WHERE IT FITS
 * -------------
 * `services/statement-import` writes the tag; the notification code (reconcile / group summary) skips tagged
 * suggestions; the Review Queue shows the "Imported" chip; `writeConfirmedTransaction` and *Save all* give saved
 * rows `source: 'import'`; *Undo import* deletes the still-pending items with a given batch.
 */

const PREFIX = 'import:';

export function importSender(format: string, batchId: string): string {
  return `${PREFIX}${format}:${batchId}`;
}

export function isImportSender(sender: string | null | undefined): boolean {
  return typeof sender === 'string' && sender.startsWith(PREFIX);
}

/** "import:phonepe:lq2x9a" → "lq2x9a", else null. */
export function batchIdOf(sender: string | null | undefined): string | null {
  if (!isImportSender(sender)) return null;
  const parts = (sender as string).split(':');
  return parts.length >= 3 ? parts.slice(2).join(':') : null;
}

export function newBatchId(now: number = Date.now()): string {
  return now.toString(36);
}

/**
 * D62 — the import's own dedupe key material: `import|account|amount|minute|direction|n`, where `n` counts earlier
 * identical rows in the same file (two ₹50 payments in one minute must not share a key). Hashed with SHA-256 by the
 * service, the same way §17.3 hashes an SMS.
 */
export function importKeyMaterial(args: {
  accountId: string | null;
  amountMinor: number;
  occurredAt: number;
  direction: string;
  ordinal: number;
}): string {
  return `import|${args.accountId ?? ''}|${args.amountMinor}|${Math.floor(args.occurredAt / 60_000)}|${args.direction}|${args.ordinal}`;
}
