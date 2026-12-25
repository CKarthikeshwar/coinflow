/**
 * FILE PURPOSE
 * ------------
 * Works out which of the user's own accounts a statement's "XX9672" belongs to (UI-115, §48.5).
 *
 * WHERE IT FITS
 * -------------
 * The Import screen asks `resolveStatementAccounts` first. A remembered choice wins; otherwise exactly one
 * non-archived, non-cash account ending in those digits is used silently; anything else is "unresolved" and the
 * screen asks (and then calls `rememberStatementAccount`). Nothing is written until the user confirms.
 */

import { getSetting, setSetting } from '@/db/repositories/settings';
import { getAccount, listAccounts } from '@/db/repositories/accounts';

const KEY = (last4: string) => `import.account.${last4}`;

export type AccountResolution = {
  /** last4 → my-account id, for every ending that could be decided without asking. */
  map: Record<string, string>;
  /** Endings that need a choice (none matched, or several did). */
  unresolved: string[];
};

export function resolveStatementAccounts(last4s: readonly string[]): AccountResolution {
  const accounts = listAccounts();
  const map: Record<string, string> = {};
  const unresolved: string[] = [];
  for (const last4 of last4s) {
    const remembered = getSetting<string | null>(KEY(last4), null);
    if (remembered && getAccount(remembered) && !getAccount(remembered)?.archivedAt) {
      map[last4] = remembered;
      continue;
    }
    const banks = accounts.filter((a) => a.kind !== 'cash' && !a.archivedAt);
    const exact = banks.filter((a) => a.last4 === last4);
    // CR-49 — bank texts give three digits (`672`), a statement four (`9672`): one account whose digits end it counts
    const matches = exact.length ? exact : banks.filter((a) => a.last4 && a.last4.length >= 3 && last4.endsWith(a.last4));
    if (matches.length === 1) map[last4] = matches[0].id;
    else unresolved.push(last4);
  }
  return { map, unresolved };
}

export function rememberStatementAccount(last4: string, accountId: string): void {
  setSetting(KEY(last4), accountId);
}
