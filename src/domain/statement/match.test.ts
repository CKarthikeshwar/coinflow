import { classifyStatementRows } from './match';
import { IMPORT_MATCH_WINDOW_MS, type PoolEntry, type ResolvedRow } from './types';

const T0 = new Date(2026, 11, 10, 15, 0).getTime();
const MIN = 60_000;
let n = 0;
const row = (over: Partial<ResolvedRow> = {}): ResolvedRow => ({
  index: n++,
  occurredAt: T0,
  direction: 'debit',
  amountMinor: 5000,
  accountLast4: '9672',
  payee: 'X',
  accountId: 'acc1',
  ...over,
});
const entry = (over: Partial<PoolEntry> = {}): PoolEntry => ({
  id: `e${n++}`,
  kind: 'transaction',
  accountId: 'acc1',
  direction: 'debit',
  amountMinor: 5000,
  occurredAt: T0,
  ...over,
});
beforeEach(() => {
  n = 0;
});

describe('classifyStatementRows', () => {
  it('a payment with nothing near it is new', () => {
    const r = classifyStatementRows([row()], []);
    expect(r.fresh).toHaveLength(1);
    expect(r.already).toHaveLength(0);
  });

  it('an entry with the same account, direction and amount within 3 minutes is already recorded', () => {
    const r = classifyStatementRows([row()], [entry({ occurredAt: T0 + 2 * MIN })]);
    expect(r.already).toHaveLength(1);
    expect(r.fresh).toHaveLength(0);
  });

  it('the window edge: exactly 3 minutes matches, 3 minutes and 1 ms is only a "maybe"', () => {
    expect(classifyStatementRows([row()], [entry({ occurredAt: T0 + IMPORT_MATCH_WINDOW_MS })]).already).toHaveLength(1);
    const r = classifyStatementRows([row()], [entry({ occurredAt: T0 + IMPORT_MATCH_WINDOW_MS + 1 })]);
    expect(r.already).toHaveLength(0);
    expect(r.maybe).toHaveLength(1);
  });

  it('30 minutes is still a maybe; 30 minutes and 1 ms is new', () => {
    expect(classifyStatementRows([row()], [entry({ occurredAt: T0 - 30 * MIN })]).maybe).toHaveLength(1);
    expect(classifyStatementRows([row()], [entry({ occurredAt: T0 - 30 * MIN - 1 })]).fresh).toHaveLength(1);
  });

  it('is one-to-one: two identical rows and one entry give one already and one new', () => {
    const r = classifyStatementRows([row(), row()], [entry()]);
    expect(r.already).toHaveLength(1);
    expect(r.fresh).toHaveLength(1);
  });

  it('two identical rows and two entries are both already recorded', () => {
    const r = classifyStatementRows([row(), row()], [entry(), entry()]);
    expect(r.already).toHaveLength(2);
    expect(r.fresh).toHaveLength(0);
  });

  it('pairs the closest first', () => {
    const near = row({ occurredAt: T0 });
    const far = row({ occurredAt: T0 + 2 * MIN });
    const only = entry({ occurredAt: T0 + 2 * MIN }); // exactly the second row's time
    const r = classifyStatementRows([near, far], [only]);
    expect(r.already.map((a) => a.row.index)).toEqual([far.index]);
    expect(r.fresh.map((x) => x.index)).toEqual([near.index]);
  });

  it('does not match a different amount or direction', () => {
    expect(classifyStatementRows([row()], [entry({ amountMinor: 5001 })]).fresh).toHaveLength(1);
    expect(classifyStatementRows([row()], [entry({ direction: 'credit' })]).fresh).toHaveLength(1);
    // CR-49: the account is not compared — texts say `672`, the statement `9672`
    expect(classifyStatementRows([row()], [entry({ accountId: 'acc2' })]).already).toHaveLength(1);
  });

  it('an entry with no account (from before accounts) matches any account', () => {
    expect(classifyStatementRows([row()], [entry({ accountId: null })]).already).toHaveLength(1);
  });

  it('a pending suggestion counts the same as a transaction', () => {
    expect(classifyStatementRows([row()], [entry({ kind: 'suggestion' })]).already).toHaveLength(1);
  });

  it('a transaction and a suggestion with the same id are two different entries', () => {
    const r = classifyStatementRows([row(), row()], [entry({ id: 'same', kind: 'transaction' }), entry({ id: 'same', kind: 'suggestion' })]);
    expect(r.already).toHaveLength(2);
  });

  it('rows already imported before are already recorded even with an empty pool', () => {
    const r = classifyStatementRows([row(), row()], [], new Set([0]));
    expect(r.already.map((a) => a.row.index)).toEqual([0]);
    expect(r.fresh.map((x) => x.index)).toEqual([1]);
  });

  it('leaves out rows outside the date range', () => {
    const inside = row({ occurredAt: T0 });
    const outside = row({ occurredAt: T0 + 5 * 24 * 60 * MIN });
    const r = classifyStatementRows([inside, outside], [], new Set(), { from: T0 - MIN, to: T0 + MIN });
    expect(r.fresh.map((x) => x.index)).toEqual([inside.index]);
  });

  it('a "maybe" never claims its entry, so a later exact row can still match it', () => {
    const far = row({ occurredAt: T0 + 10 * MIN });
    const exact = row({ occurredAt: T0 });
    const r = classifyStatementRows([far, exact], [entry({ occurredAt: T0 })]);
    expect(r.already.map((a) => a.row.index)).toEqual([exact.index]);
    expect(r.fresh.map((x) => x.index)).toEqual([far.index]); // entry was claimed, so no maybe
  });

  it('is deterministic for the same input', () => {
    const rows = [row(), row({ occurredAt: T0 + MIN }), row({ amountMinor: 700 })];
    const pool = [entry({ occurredAt: T0 + MIN }), entry({ amountMinor: 700, occurredAt: T0 + 9 * MIN })];
    expect(classifyStatementRows(rows, pool)).toEqual(classifyStatementRows(rows, pool));
  });
});
