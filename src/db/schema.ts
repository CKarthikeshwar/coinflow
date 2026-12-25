/**
 * FILE PURPOSE
 * ------------
 * This is the database blueprint — every table CoinFlow has, and every column on each table.
 * It's written using Drizzle ORM's schema syntax, which both (a) generates the actual SQLite
 * table-creation SQL, and (b) gives every other file in the app fully-typed access to rows
 * (e.g. `Transaction` below is a TypeScript type generated straight from this table definition,
 * so if you add/rename a column here, TypeScript will flag every place in the app that needs
 * updating).
 *
 * WHERE IT FITS
 * -------------
 * This is the lowest layer of the whole app — nothing in `src/db/`, `src/domain/`, or
 * `src/features/` can exist without it. No screen or component ever imports this file directly
 * to run a query, though: all reads/writes go through `src/db/repositories/*.ts` ("the only
 * sanctioned way the app touches the database" — see that folder). This file only defines the
 * shape of the data; the repositories define the operations on it.
 *
 * THE FIVE TABLES, IN PLAIN LANGUAGE
 * -----------------------------------
 * - `categories`   — the list of spending categories (Food, Travel, ...), plus any custom ones
 *                    the user creates. `kind` distinguishes seeded ("default"), the single
 *                    built-in "Uncategorized" ("system", `isProtected: true` so it can't be
 *                    deleted), and user-created ("custom").
 * - `transactions`  — the actual ledger: every confirmed expense/income. Each row optionally
 *                    links to a `categories` row (`categoryId`). `source` says whether it was
 *                    typed manually or came from an SMS. `deletedAt` is a *soft* delete (the row
 *                    stays for a few seconds so the "Undo" snackbar can restore it — see D26 in
 *                    the codebase's own change history) rather than deleting immediately.
 * - `accountRules`  — the app's "memory" of what you usually do for a given bank
 *                    account/merchant: which category, note, and payment method you picked last
 *                    time. This is what makes SMS-detected transactions get a category
 *                    auto-filled the second time you see the same account. See
 *                    `src/domain/categorize.ts` and `src/db/repositories/account-rules.ts`.
 * - `suggestions`   — a transaction the app *thinks* it detected from an SMS, but the user
 *                    hasn't confirmed yet. Lives in the Review Queue / a notification until the
 *                    user confirms it (at which point a real `transactions` row is created and
 *                    `confirmedTransactionId` links back to it) or dismisses it (hard-deleted).
 * - `appSettings`   — a generic key/value table for small app-wide settings (e.g. which
 *                    analytics period mode was last selected) that don't deserve their own table.
 *
 * IMPORTANT CONVENTIONS (apply throughout the app, not just this file)
 * ----------------------------------------------------------------------
 * - Money is always an integer count of **paise** (never a fractional rupee number) — see
 *   `src/domain/format/money.ts` for why.
 * - Timestamps are integer Unix epoch milliseconds (UTC) — see `src/domain/period.ts` for how
 *   these get converted to "local calendar day" for display/bucketing.
 * - IDs are randomly generated UUIDv4 strings, not auto-incrementing integers.
 * - The raw text of an SMS is *never* stored anywhere in the database — only `smsSender` and
 *   `smsReceivedAt` survive from the original message, once it's been parsed. This is a
 *   deliberate privacy decision, not an oversight.
 * - SQL table names are singular ("transaction", "category"); the exported JS/TS objects you'll
 *   actually import (`transactions`, `categories`) are plural, matching normal JS naming.
 */

import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const nowMs = () => Date.now();

const PAYMENT_METHODS = ['upi', 'card', 'cash', 'bank_transfer', 'wallet'] as const;

const ACCOUNT_KINDS = ['bank', 'credit_card', 'wallet', 'cash'] as const;

export type CategoryAppliesTo = 'expense' | 'income';

export const categories = sqliteTable('category', {
  id: text('id').primaryKey(),
  key: text('key').unique(), // stable slug for seeded rows; null for custom
  name: text('name').notNull(),
  icon: text('icon').notNull(), // Lucide glyph name (§3.4)
  kind: text('kind', { enum: ['system', 'default', 'custom'] }).notNull(),
  // CR-28: which kind of transaction the category is offered for. One combined list in Settings, but the
  // Add / Confirm picker only offers the kind matching the transaction's direction.
  appliesTo: text('appliesTo', { enum: ['expense', 'income'] }).notNull().default('expense'),
  isProtected: integer('isProtected', { mode: 'boolean' }).notNull().default(false),
  order: integer('order').notNull(),
  createdAt: integer('createdAt').notNull().$defaultFn(nowMs),
  updatedAt: integer('updatedAt').notNull().$defaultFn(nowMs),
});

// ---------------------------------------------------------------------------------------------------
// My accounts (SPEC-implementation.md §46, CR-34). One of *your* accounts — a bank account, a credit card,
// a wallet, cash in hand — not the other party of a transaction (that is `transaction.account`, labelled
// "Paid to / from"). D46: an SMS-detected account is identified by `matchKey` = `bankKey:last4`.
// D48: only the last digits are ever kept, never the full number.
// ---------------------------------------------------------------------------------------------------

export const myAccounts = sqliteTable('my_account', {
  id: text('id').primaryKey(),
  kind: text('kind', { enum: ACCOUNT_KINDS }).notNull(),
  nickname: text('nickname').notNull(),
  bankName: text('bankName'),
  bankKey: text('bankKey'),
  last4: text('last4'),
  matchKey: text('matchKey').unique(), // null for manual / cash accounts (SQLite allows many NULLs under UNIQUE)
  autoCreated: integer('autoCreated', { mode: 'boolean' }).notNull().default(false),
  archivedAt: integer('archivedAt'),
  creditLimitMinor: integer('creditLimitMinor'),
  dueAt: integer('dueAt'),
  dueAmountMinor: integer('dueAmountMinor'),
  createdAt: integer('createdAt').notNull().$defaultFn(nowMs),
  updatedAt: integer('updatedAt').notNull().$defaultFn(nowMs),
});

/** D44 — a bank-reported (or typed) balance at a point in time; the only balance store. Written from phase D on. */
export const accountBalances = sqliteTable(
  'account_balance',
  {
    id: text('id').primaryKey(),
    accountId: text('accountId')
      .notNull()
      .references(() => myAccounts.id, { onDelete: 'cascade' }),
    balanceMinor: integer('balanceMinor').notNull(), // paise; for a card, the available limit (D49)
    asOf: integer('asOf').notNull(),
    source: text('source', { enum: ['sms', 'manual'] }).notNull(),
    dedupeKey: text('dedupeKey').notNull().unique(), // `accountId:asOf:balanceMinor`
    acknowledgedAt: integer('acknowledgedAt'),
  },
  (t) => [index('idx_balance_account_asof').on(t.accountId, t.asOf)],
);

export const transactions = sqliteTable(
  'transaction',
  {
    id: text('id').primaryKey(),
    amountMinor: integer('amountMinor').notNull(), // paise, > 0
    direction: text('direction', { enum: ['debit', 'credit'] }).notNull(),
    // `transfer` / `refund` / `reimbursement` are reserved (not user-selectable in V1);
    // storing them in the guard now means they land later with no migration (IMP-012).
    type: text('type', {
      enum: ['expense', 'income', 'transfer', 'refund', 'reimbursement'],
    }).notNull(),
    categoryId: text('categoryId').references(() => categories.id, { onDelete: 'set null' }),
    paymentMethod: text('paymentMethod', { enum: PAYMENT_METHODS }),
    account: text('account'),
    normalizedAccountKey: text('normalizedAccountKey'),
    note: text('note'),
    description: text('description'),
    // D27 search fallback: lower(note + description + account), refreshed on every write.
    // Also queried directly when a device's SQLite lacks FTS5 (§19.6).
    searchText: text('searchText'),
    occurredAt: integer('occurredAt').notNull(),
    createdAt: integer('createdAt').notNull().$defaultFn(nowMs),
    updatedAt: integer('updatedAt').notNull().$defaultFn(nowMs),
    deletedAt: integer('deletedAt'), // soft-delete for Undo (D26)
    // 'import' = a Review Queue item that came from an imported statement (CR-48) — TS-level only, plain TEXT column
    source: text('source', { enum: ['manual', 'sms', 'import'] }).notNull(),
    smsSender: text('smsSender'),
    smsReceivedAt: integer('smsReceivedAt'),
    dedupeKey: text('dedupeKey'), // copied from the originating suggestion (§17.3)
    editedByUser: integer('editedByUser', { mode: 'boolean' }).notNull().default(false),
    // §46.2 — which of YOUR accounts this row is on; null = "No account" (every pre-0005 row, no backfill).
    accountId: text('accountId').references(() => myAccounts.id, { onDelete: 'set null' }),
    // D43 — the other row of a transfer pair (both `type: 'transfer'`). No FK: kept consistent by `transfers.ts`.
    transferPeerId: text('transferPeerId'),
  },
  (t) => [
    index('idx_txn_occurred').on(t.deletedAt, t.occurredAt),
    index('idx_txn_account').on(t.accountId),
    index('idx_txn_type_occurred').on(t.deletedAt, t.type, t.occurredAt),
    index('idx_txn_category').on(t.deletedAt, t.categoryId, t.occurredAt),
    index('idx_txn_dedupe').on(t.dedupeKey),
    index('idx_txn_normkey').on(t.normalizedAccountKey),
  ],
);

export const accountRules = sqliteTable(
  'account_rule',
  {
    normalizedKey: text('normalizedKey').primaryKey(), // the §24 normalized account string
    displayAccount: text('displayAccount').notNull(),
    lastNote: text('lastNote'), // explicit NULL when the user cleared the note (P-6)
    categoryId: text('categoryId').references(() => categories.id, { onDelete: 'set null' }), // remembered EXPENSE category
    // CR-28: remembered INCOME category — one account can be both paid by you and pay you back.
    incomeCategoryId: text('incomeCategoryId').references(() => categories.id, { onDelete: 'set null' }),
    lastPaymentMethod: text('lastPaymentMethod', { enum: PAYMENT_METHODS }),
    hitCount: integer('hitCount').notNull().default(0),
    createdAt: integer('createdAt').notNull().$defaultFn(nowMs),
    updatedAt: integer('updatedAt').notNull().$defaultFn(nowMs),
  },
  (t) => [index('idx_rule_prefix').on(t.displayAccount)],
);

export const suggestions = sqliteTable(
  'suggestion',
  {
    id: text('id').primaryKey(),
    amountMinor: integer('amountMinor'), // may be a partial parse
    direction: text('direction', { enum: ['debit', 'credit'] }),
    occurredAt: integer('occurredAt'),
    account: text('account'),
    normalizedKey: text('normalizedKey'),
    paymentMethod: text('paymentMethod', { enum: PAYMENT_METHODS }),
    smsSender: text('smsSender').notNull(),
    smsReceivedAt: integer('smsReceivedAt').notNull(),
    dedupeKey: text('dedupeKey').notNull(),
    // CR-30 — supersedes D26's "dismiss is a hard DELETE": a dismissed suggestion is kept as a hidden tombstone
    // (same dedupeKey, `status: 'dismissed'`) so the SMS-reconcile sweep's `hasDedupeKey` check still finds it and
    // never re-creates it from the same message. `confirmed` is kept briefly for stale-tap routing.
    status: text('status', { enum: ['pending', 'confirmed', 'dismissed'] })
      .notNull()
      .default('pending'),
    confirmedTransactionId: text('confirmedTransactionId').references(() => transactions.id, {
      onDelete: 'set null',
    }),
    createdAt: integer('createdAt').notNull().$defaultFn(nowMs),
    // CR-30 — when `status` became `'dismissed'`; drives the tombstone's purge TTL (`maintenance.ts`).
    dismissedAt: integer('dismissedAt'),
    // §46.5 — the account resolved (or auto-created) at ingest; copied to the transaction on Confirm. No FK on
    // purpose: a merge re-points it, and a deleted account must not block a pending suggestion.
    accountId: text('accountId'),
  },
  (t) => [
    index('idx_sugg_status').on(t.status, t.createdAt),
    uniqueIndex('uniq_sugg_dedupe').on(t.dedupeKey),
  ],
);

// ---------------------------------------------------------------------------------------------------
// V2 — split payments (SPEC-implementation.md §39, CR-17). Additive: nothing above changes.
//
// D36: no stored "your share" and no stored status anywhere. Your share = transaction amount − Σ shares;
// a share's status derives from Σ its settlements (+ `waivedAt`). Only facts are stored.
// ---------------------------------------------------------------------------------------------------

/** Someone you split with, or who asked you to split. Identity = the 10-digit mobile number. */
export const persons = sqliteTable(
  'person',
  {
    id: text('id').primaryKey(),
    displayName: text('displayName').notNull(),
    // last 10 digits; NULL only for a person added without a number (SQLite allows many NULLs under UNIQUE)
    phoneKey: text('phoneKey'),
    phoneDisplay: text('phoneDisplay'), // +91XXXXXXXXXX — the form used to send an SMS
    contactRef: text('contactRef'), // opaque device-contact id, only when picked from contacts
    source: text('source', { enum: ['contact', 'manual', 'sms'] }).notNull(),
    createdAt: integer('createdAt').notNull().$defaultFn(nowMs),
    updatedAt: integer('updatedAt').notNull().$defaultFn(nowMs),
  },
  (t) => [uniqueIndex('uniq_person_phone').on(t.phoneKey)],
);

/** "This transaction was shared." One per transaction; carries the `ref` quoted in the request SMS. */
export const splits = sqliteTable(
  'split',
  {
    id: text('id').primaryKey(),
    ref: text('ref').notNull(), // 6 chars a-z2-7
    transactionId: text('transactionId')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    createdAt: integer('createdAt').notNull().$defaultFn(nowMs),
    updatedAt: integer('updatedAt').notNull().$defaultFn(nowMs),
  },
  (t) => [uniqueIndex('uniq_split_ref').on(t.ref), uniqueIndex('uniq_split_txn').on(t.transactionId)],
);

/** One other person's portion of a split. */
export const splitShares = sqliteTable(
  'split_share',
  {
    id: text('id').primaryKey(),
    splitId: text('splitId')
      .notNull()
      .references(() => splits.id, { onDelete: 'cascade' }),
    personId: text('personId')
      .notNull()
      .references(() => persons.id, { onDelete: 'restrict' }),
    amountMinor: integer('amountMinor').notNull(), // paise, > 0
    requestState: text('requestState', { enum: ['not_sent', 'sent', 'failed', 'opened_in_sms_app'] })
      .notNull()
      .default('not_sent'),
    requestSentAt: integer('requestSentAt'),
    requestedAmountMinor: integer('requestedAmountMinor'), // what the last request said (powers "changed since requested")
    waivedAt: integer('waivedAt'), // set => you absorbed this share
    createdAt: integer('createdAt').notNull().$defaultFn(nowMs),
    updatedAt: integer('updatedAt').notNull().$defaultFn(nowMs),
  },
  (t) => [
    uniqueIndex('uniq_share_split_person').on(t.splitId, t.personId),
    index('idx_share_person').on(t.personId),
    check('chk_share_amount_positive', sql`${t.amountMinor} > 0`),
  ],
);

/** A request someone else sent YOU (the received side). Body text is never stored (P-9). */
export const splitRequestsIn = sqliteTable(
  'split_request_in',
  {
    id: text('id').primaryKey(),
    fromPhoneKey: text('fromPhoneKey').notNull(),
    fromPersonId: text('fromPersonId').references(() => persons.id, { onDelete: 'set null' }),
    fromLabel: text('fromLabel').notNull(), // name or number as shown at receipt
    remoteRef: text('remoteRef').notNull(), // the sender's ref
    amountMinor: integer('amountMinor').notNull(), // paise, > 0
    forNote: text('forNote'), // <= 24 chars
    receivedAt: integer('receivedAt').notNull(),
    // rejected / withdrawn rows are kept as hidden tombstones (so a repeat does not re-notify) and purged later
    status: text('status', { enum: ['unattended', 'accepted', 'rejected', 'withdrawn'] })
      .notNull()
      .default('unattended'),
    updatedAt: integer('updatedAt').notNull().$defaultFn(nowMs),
  },
  (t) => [
    uniqueIndex('uniq_reqin_sender_ref').on(t.fromPhoneKey, t.remoteRef),
    index('idx_reqin_status').on(t.status, t.receivedAt),
    check('chk_reqin_amount_positive', sql`${t.amountMinor} > 0`),
  ],
);

/**
 * "`amountMinor` of `transactionId` settled this share / request." Exactly one of `shareId` (money coming
 * TO you - a credit) or `requestId` (money you owe - a debit) is set (D37).
 */
export const settlements = sqliteTable(
  'settlement',
  {
    id: text('id').primaryKey(),
    shareId: text('shareId').references(() => splitShares.id, { onDelete: 'cascade' }),
    requestId: text('requestId').references(() => splitRequestsIn.id, { onDelete: 'cascade' }),
    transactionId: text('transactionId')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    amountMinor: integer('amountMinor').notNull(), // paise, > 0
    createdAt: integer('createdAt').notNull().$defaultFn(nowMs),
  },
  (t) => [
    index('idx_settlement_txn').on(t.transactionId),
    index('idx_settlement_share').on(t.shareId),
    index('idx_settlement_request').on(t.requestId),
    check('chk_settlement_amount_positive', sql`${t.amountMinor} > 0`),
    check('chk_settlement_one_target', sql`(${t.shareId} IS NULL) <> (${t.requestId} IS NULL)`),
  ],
);

export const appSettings = sqliteTable('app_setting', {
  key: text('key').primaryKey(),
  value: text('value').notNull(), // JSON-encoded scalar / small object
  updatedAt: integer('updatedAt').notNull().$defaultFn(nowMs),
});

export const schema = {
  categories,
  transactions,
  accountRules,
  suggestions,
  appSettings,
  persons,
  splits,
  splitShares,
  splitRequestsIn,
  settlements,
  myAccounts,
  accountBalances,
};

export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type AccountRule = typeof accountRules.$inferSelect;
export type NewAccountRule = typeof accountRules.$inferInsert;
export type Suggestion = typeof suggestions.$inferSelect;
export type NewSuggestion = typeof suggestions.$inferInsert;
export type AppSetting = typeof appSettings.$inferSelect;
export type Person = typeof persons.$inferSelect;
export type NewPerson = typeof persons.$inferInsert;
export type Split = typeof splits.$inferSelect;
export type NewSplit = typeof splits.$inferInsert;
export type SplitShare = typeof splitShares.$inferSelect;
export type NewSplitShare = typeof splitShares.$inferInsert;
export type SplitRequestIn = typeof splitRequestsIn.$inferSelect;
export type NewSplitRequestIn = typeof splitRequestsIn.$inferInsert;
export type Settlement = typeof settlements.$inferSelect;
export type NewSettlement = typeof settlements.$inferInsert;
export type MyAccount = typeof myAccounts.$inferSelect;
export type NewMyAccount = typeof myAccounts.$inferInsert;
export type AccountBalance = typeof accountBalances.$inferSelect;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];
export type ShareRequestState = SplitShare['requestState'];
export type RequestInStatus = SplitRequestIn['status'];

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type TransactionType = Transaction['type'];
export type Direction = 'debit' | 'credit';
