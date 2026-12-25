/**
 * Import a statement against a REAL in-memory SQLite (§48.8): preview, commit, undo, "import twice adds nothing",
 * a deleted transaction coming back as new, same-minute twins, and no notification path.
 */

import { eq } from 'drizzle-orm';

import { createAccount } from '@/db/repositories/accounts';
import { countNotifiablePending, listPending } from '@/db/repositories/suggestions';
import { insertTransaction, softDeleteTransaction } from '@/db/repositories/transactions';
import { suggestions, transactions } from '@/db/schema';
import { readPhonePeCsv } from '@/domain/statement/phonepe-csv';
import { createMemoryDb } from '@/db/test-support/memory-db';

import { commitImport, undoImport } from './commit';
import { buildPreview } from './preview';
import { rememberStatementAccount, resolveStatementAccounts } from './accounts';

let mockMem: ReturnType<typeof createMemoryDb>;
let mockCounter = 0;
jest.mock('@/db/client', () => ({
  get db() {
    return mockMem.db;
  },
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => `id-${++mockCounter}`,
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { HEX: 'hex' },
  digestStringAsync: async (_a: string, s: string) => jest.requireActual('crypto').createHash('sha256').update(s).digest('hex'),
}));

const HEADER = 'Date,Time,Transaction Details,Transaction ID,UTR,Transaction Type,Credit/debit instrument,Amount';
const line = (d: string, t: string, who: string, type: 'DEBIT' | 'CREDIT', amt: string, last4 = '9672') =>
  `"${d}","${t}","${type === 'DEBIT' ? 'Paid to' : 'Received from'} ${who}","T1","1","${type}","${type === 'DEBIT' ? 'Paid by' : 'Credited to'} XX${last4}","${amt}"`;
const statement = (...lines: string[]) => {
  const r = readPhonePeCsv(['t', 'Duration,"x"', '', HEADER, ...lines].join('\n'));
  if (r.kind !== 'ok') throw new Error('unrecognised');
  return r.statement;
};
const at = (h: number, m: number) => new Date(2026, 11, 10, h, m).getTime();

let accountId: string;
beforeEach(() => {
  mockMem = createMemoryDb();
  mockCounter = 0;
  accountId = createAccount({ kind: 'bank', nickname: 'Canara', bankName: 'Canara', last4: '9672' }).id;
});

const addTxn = (over: Partial<Parameters<typeof insertTransaction>[0]> = {}) =>
  insertTransaction({
    amountMinor: 2000,
    direction: 'debit',
    occurredAt: at(15, 39),
    source: 'sms',
    accountId,
    ...over,
  });

describe('resolveStatementAccounts', () => {
  it('uses the one account that ends in those digits', () => {
    expect(resolveStatementAccounts(['9672'])).toEqual({ map: { '9672': accountId }, unresolved: [] });
  });
  it('asks when no account matches', () => {
    expect(resolveStatementAccounts(['1111'])).toEqual({ map: {}, unresolved: ['1111'] });
  });
  it('asks when two accounts end in the same digits, and remembers the answer', () => {
    const other = createAccount({ kind: 'bank', nickname: 'HDFC', bankName: 'HDFC', last4: '9672' }).id;
    expect(resolveStatementAccounts(['9672']).unresolved).toEqual(['9672']);
    rememberStatementAccount('9672', other);
    expect(resolveStatementAccounts(['9672']).map).toEqual({ '9672': other });
  });
});

describe('buildPreview', () => {
  it('sorts rows into new / already recorded / maybe, and writes nothing', async () => {
    addTxn(); // 20 at 3:39 — same as row 1
    addTxn({ amountMinor: 10000, occurredAt: at(12, 10) - 10 * 60_000 }); // 100 at 12:00 — 10 min from row 2
    const s = statement(
      line('Dec 10, 2026', '03:39 pm', 'SAI TIFFINS', 'DEBIT', '20'),
      line('Dec 10, 2026', '12:10 pm', 'FUEL POINT', 'DEBIT', '100'),
      line('Dec 10, 2026', '08:36 pm', 'PRIYA', 'CREDIT', '4900'),
    );
    const p = await buildPreview(s, { '9672': accountId });
    expect(p.classified.already).toHaveLength(1);
    expect(p.classified.maybe).toHaveLength(1);
    expect(p.classified.fresh).toHaveLength(1);
    expect(mockMem.db.select().from(suggestions).all()).toHaveLength(0);
  });

  it('a pending imported row counts as recorded; a dismissed one comes back as new and can be added again (CR-49)', async () => {
    const p0 = await buildPreview(statement(line('Dec 10, 2026', '03:39 pm', 'A', 'DEBIT', '20'), line('Dec 10, 2026', '05:00 pm', 'B', 'DEBIT', '30')), { '9672': accountId });
    const c = commitImport(p0, new Set([0, 1]));
    expect(c.added).toBe(2);
    const [first] = listPending();
    mockMem.db.update(suggestions).set({ status: 'dismissed' }).where(eq(suggestions.id, first.id)).run();
    const p1 = await buildPreview(statement(line('Dec 10, 2026', '03:39 pm', 'A', 'DEBIT', '20'), line('Dec 10, 2026', '05:00 pm', 'B', 'DEBIT', '30')), { '9672': accountId });
    expect(p1.classified.already).toHaveLength(1);
    expect(p1.classified.fresh).toHaveLength(1);
    expect(commitImport(p1, new Set([0, 1])).added).toBe(1);
    expect(listPending()).toHaveLength(2);
  });

  it('a transaction the user deleted comes back as new', async () => {
    const t = addTxn();
    softDeleteTransaction(t.id);
    const p = await buildPreview(statement(line('Dec 10, 2026', '03:39 pm', 'SAI', 'DEBIT', '20')), { '9672': accountId });
    expect(p.classified.fresh).toHaveLength(1);
  });
});

describe('commitImport', () => {
  const two = () => statement(line('Dec 10, 2026', '03:39 pm', 'SAI TIFFINS', 'DEBIT', '20'), line('Dec 10, 2026', '08:36 pm', 'PRIYA S', 'CREDIT', '4900'));

  it('adds ticked rows as pending Review Queue items tagged with the batch', async () => {
    const p = await buildPreview(two(), { '9672': accountId });
    const res = commitImport(p, new Set([0, 1]), 1_800_000_000_000);
    expect(res.added).toBe(2);
    const rows = listPending();
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.smsSender === `import:phonepe:${res.batchId}`)).toBe(true);
    const debit = rows.find((r) => r.direction === 'debit')!;
    expect(debit).toMatchObject({ amountMinor: 2000, account: 'SAI TIFFINS', accountId, paymentMethod: 'upi', status: 'pending' });
    expect(debit.occurredAt).toBe(at(15, 39));
    expect(debit.smsReceivedAt).toBe(at(15, 39));
  });

  it('adds only the rows that are ticked', async () => {
    const p = await buildPreview(two(), { '9672': accountId });
    expect(commitImport(p, new Set([1])).added).toBe(1);
    expect(listPending()[0].direction).toBe('credit');
  });

  it('importing the same file twice adds nothing the second time', async () => {
    commitImport(await buildPreview(two(), { '9672': accountId }), new Set([0, 1]));
    const again = await buildPreview(two(), { '9672': accountId });
    expect(again.classified.fresh).toHaveLength(0);
    expect(again.classified.already).toHaveLength(2);
    expect(commitImport(again, new Set([0, 1])).added).toBe(0);
  });

  it('two identical payments in the same minute are both kept (keys do not collide)', async () => {
    const twins = statement(line('Dec 10, 2026', '03:39 pm', 'A', 'DEBIT', '50'), line('Dec 10, 2026', '03:39 pm', 'B', 'DEBIT', '50'));
    const p = await buildPreview(twins, { '9672': accountId });
    expect(new Set(Object.values(p.keys)).size).toBe(2);
    expect(commitImport(p, new Set([0, 1])).added).toBe(2);
  });

  it('a payment whose saved transaction was later deleted can be imported again', async () => {
    const p = await buildPreview(two(), { '9672': accountId });
    commitImport(p, new Set([0]));
    const sug = listPending()[0];
    // the user saves it, then deletes it — a confirmed suggestion remains, holding the key
    const txn = addTxn({ dedupeKey: sug.dedupeKey, source: 'import' });
    mockMem.db.update(suggestions).set({ status: 'confirmed', confirmedTransactionId: txn.id }).where(eq(suggestions.id, sug.id)).run();
    expect((await buildPreview(two(), { '9672': accountId })).classified.already.length).toBe(1);
    softDeleteTransaction(txn.id);
    const again = await buildPreview(two(), { '9672': accountId });
    expect(again.classified.fresh.map((r) => r.index)).toContain(0);
    expect(commitImport(again, new Set([0])).added).toBe(1);
    expect(mockMem.db.select().from(transactions).where(eq(transactions.dedupeKey, sug.dedupeKey)).all()).toHaveLength(1);
  });

  it('puts the "maybe" rows in only when the user ticked them', async () => {
    addTxn({ amountMinor: 2000, occurredAt: at(15, 39) - 10 * 60_000 });
    const p = await buildPreview(statement(line('Dec 10, 2026', '03:39 pm', 'SAI', 'DEBIT', '20')), { '9672': accountId });
    expect(p.classified.maybe).toHaveLength(1);
    expect(commitImport(p, new Set()).added).toBe(0);
    expect(commitImport(p, new Set([0])).added).toBe(1);
  });

  it('never counts as a notification', async () => {
    commitImport(await buildPreview(two(), { '9672': accountId }), new Set([0, 1]));
    expect(listPending()).toHaveLength(2);
    expect(countNotifiablePending()).toBe(0);
  });
});

describe('undoImport', () => {
  it('removes this import\'s pending items and leaves saved ones and other batches alone', async () => {
    const s = statement(line('Dec 10, 2026', '03:39 pm', 'A', 'DEBIT', '20'), line('Dec 10, 2026', '05:00 pm', 'B', 'DEBIT', '30'), line('Dec 10, 2026', '06:00 pm', 'C', 'DEBIT', '40'));
    const first = commitImport(await buildPreview(s, { '9672': accountId }), new Set([0, 1]), 1_800_000_000_000);
    const second = commitImport(await buildPreview(s, { '9672': accountId }), new Set([2]), 1_800_000_999_999);
    expect(first.batchId).not.toBe(second.batchId);
    const [saved] = listPending().filter((r) => r.account === 'A');
    mockMem.db.update(suggestions).set({ status: 'confirmed' }).where(eq(suggestions.id, saved.id)).run();

    expect(undoImport(first.batchId)).toBe(1); // only B was still pending
    const left = listPending();
    expect(left.map((r) => r.account)).toEqual(['C']);
    expect(mockMem.db.select().from(suggestions).where(eq(suggestions.id, saved.id)).get()?.status).toBe('confirmed');
  });
  it('does nothing for an empty batch id', () => {
    expect(undoImport('')).toBe(0);
  });
});
