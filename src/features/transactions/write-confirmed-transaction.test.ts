import { getTableName, type Table } from 'drizzle-orm';

import { upsertFromTransaction } from '@/db/repositories/account-rules';
import { updateTransaction } from '@/db/repositories/transactions';
import type { AddSheetDraft } from '@/stores/add-sheet-draft';

import { writeConfirmedTransaction, writeEditedTransaction, writeTransfer } from './write-confirmed-transaction';

const mockInsertedRows: Record<string, unknown>[] = [];
const mockUpdates: { table: string; values: Record<string, unknown> }[] = [];
const mockExistingRule: { current: Record<string, unknown> | null } = { current: null };

function mockMakeTx() {
  return {
    insert: (table: Table) => ({
      values: (v: Record<string, unknown>) => {
        mockInsertedRows.push({ ...v, __table: getTableName(table) });
        return { run: () => ({ changes: 1 }) };
      },
    }),
    update: (table: Table) => ({
      set: (v: Record<string, unknown>) => ({
        where: () => {
          mockUpdates.push({ table: getTableName(table), values: v });
          return { run: () => ({ changes: 1 }) };
        },
      }),
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          get: () => mockExistingRule.current,
        }),
      }),
    }),
  };
}

jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'new-txn-id') }));
jest.mock('@/db/client', () => ({
  db: { transaction: jest.fn((cb: (tx: unknown) => void) => cb(mockMakeTx())) },
}));
jest.mock('@/db/repositories/transactions', () => ({ updateTransaction: jest.fn(), getTransaction: jest.fn(() => null) }));
jest.mock('@/db/repositories/transfers', () => ({
  linkTransferIfAny: jest.fn(() => ({ kind: 'none' })),
  createTransfer: jest.fn(() => ({ outId: 'out-1', inId: 'in-1' })),
  updateTransfer: jest.fn(),
  unlinkTransfer: jest.fn(),
}));
jest.mock('@/db/repositories/account-rules', () => ({ upsertFromTransaction: jest.fn() }));

const mockUpdateTransaction = updateTransaction as jest.Mock;
const mockUpsertFromTransaction = upsertFromTransaction as jest.Mock;

function draft(overrides: Partial<AddSheetDraft> = {}): AddSheetDraft {
  return {
    mode: 'confirm',
    sourceId: 'sug-1',
    amountMinor: 45000,
    direction: 'debit',
    type: 'expense',
    categoryId: 'cat-food',
    paymentMethod: 'upi',
    account: 'Swiggy',
    note: 'Lunch',
    description: '',
    occurredAt: 1_700_000_000_000,
    accountId: null,
    toAccountId: null,
    dirty: true,
    submitting: false,
    error: null,
    ...overrides,
  };
}

beforeEach(() => {
  mockInsertedRows.length = 0;
  mockUpdates.length = 0;
  mockExistingRule.current = null;
  mockUpdateTransaction.mockReset();
  mockUpsertFromTransaction.mockReset();
});

describe('writeConfirmedTransaction', () => {
  it('inserts the transaction with the draft fields', () => {
    writeConfirmedTransaction(draft(), null);
    const txn = mockInsertedRows.find((r) => r.__table === 'transaction');
    expect(txn).toEqual(
      expect.objectContaining({
        id: 'new-txn-id',
        amountMinor: 45000,
        direction: 'debit',
        type: 'expense',
        categoryId: 'cat-food',
        account: 'Swiggy',
        note: 'Lunch',
        source: 'manual',
        editedByUser: true,
      }),
    );
  });

  it('carries the sms ref and source=sms when confirming a detected suggestion', () => {
    writeConfirmedTransaction(
      draft(),
      { sender: 'AD-HDFCBK-S', receivedAt: 1_700_000_000_000, dedupeKey: 'dedupe-1' },
    );
    const txn = mockInsertedRows.find((r) => r.__table === 'transaction');
    expect(txn).toEqual(
      expect.objectContaining({ source: 'sms', smsSender: 'AD-HDFCBK-S', dedupeKey: 'dedupe-1' }),
    );
  });

  it('gives a saved imported-statement item source=import, keeping its batch tag and key (CR-48)', () => {
    writeConfirmedTransaction(draft(), { sender: 'import:phonepe:lq2x9a', receivedAt: 1_700_000_000_000, dedupeKey: 'import-key-1' });
    const txn = mockInsertedRows.find((r) => r.__table === 'transaction');
    expect(txn).toEqual(
      expect.objectContaining({ source: 'import', smsSender: 'import:phonepe:lq2x9a', dedupeKey: 'import-key-1' }),
    );
  });

  it('confirms the source Suggestion when mode is confirm', () => {
    writeConfirmedTransaction(draft({ sourceId: 'sug-1' }), null);
    expect(mockUpdates).toContainEqual(
      expect.objectContaining({
        table: 'suggestion',
        values: expect.objectContaining({ status: 'confirmed', confirmedTransactionId: 'new-txn-id' }),
      }),
    );
  });

  it('does not touch the suggestion table in add mode', () => {
    writeConfirmedTransaction(draft({ mode: 'add', sourceId: undefined }), null);
    expect(mockUpdates.some((u) => u.table === 'suggestion')).toBe(false);
  });

  it('stores the chosen category on an income transaction (CR-28)', () => {
    writeConfirmedTransaction(draft({ direction: 'credit', type: 'income', categoryId: 'cat-salary' }), null);
    const txn = mockInsertedRows.find((r) => r.__table === 'transaction');
    expect(txn?.categoryId).toBe('cat-salary');
  });

  it('learns an income category into the rule\'s incomeCategoryId, not its expense category (CR-28)', () => {
    mockExistingRule.current = null;
    writeConfirmedTransaction(
      draft({ direction: 'credit', type: 'income', categoryId: 'cat-salary', account: 'Employer' }),
      null,
    );
    const rule = mockInsertedRows.find((r) => r.__table === 'account_rule');
    expect(rule).toEqual(expect.objectContaining({ categoryId: null, incomeCategoryId: 'cat-salary' }));
  });

  it('an income save updates only the income category of an existing rule (CR-28)', () => {
    mockExistingRule.current = { normalizedKey: 'employer', categoryId: 'cat-food', hitCount: 1 };
    writeConfirmedTransaction(
      draft({ direction: 'credit', type: 'income', categoryId: 'cat-salary', account: 'Employer' }),
      null,
    );
    const update = mockUpdates.find((u) => u.table === 'account_rule');
    expect(update?.values).toEqual(expect.objectContaining({ incomeCategoryId: 'cat-salary' }));
    expect(update?.values).not.toHaveProperty('categoryId');
  });

  it('creates a new AccountRule when none exists for this account', () => {
    mockExistingRule.current = null;
    writeConfirmedTransaction(draft({ account: 'New Cafe' }), null);
    const rule = mockInsertedRows.find((r) => r.__table === 'account_rule');
    expect(rule).toEqual(expect.objectContaining({ displayAccount: 'New Cafe', hitCount: 1 }));
  });

  it('bumps an existing AccountRule and keeps its category when the save is Uncategorized', () => {
    mockExistingRule.current = { normalizedKey: 'swiggy', categoryId: 'cat-food', hitCount: 3 };
    writeConfirmedTransaction(draft({ account: 'Swiggy', categoryId: null }), null);
    const update = mockUpdates.find((u) => u.table === 'account_rule');
    expect(update?.values).toEqual(expect.objectContaining({ hitCount: 4 }));
    expect(update?.values).not.toHaveProperty('categoryId'); // untouched, so the learned category stays
  });

  it('does not touch account rules when the account field is blank', () => {
    writeConfirmedTransaction(draft({ account: '' }), null);
    expect(mockInsertedRows.some((r) => r.__table === 'account_rule')).toBe(false);
    expect(mockUpdates.some((u) => u.table === 'account_rule')).toBe(false);
  });
});

describe('writeEditedTransaction', () => {
  it('updates the existing transaction by draft.sourceId with the draft fields', () => {
    const result = writeEditedTransaction(
      draft({ mode: 'edit', sourceId: 'txn-42', account: 'Zomato', note: 'Dinner' }),
    );
    expect(result).toEqual({ transactionId: 'txn-42' });
    expect(mockUpdateTransaction).toHaveBeenCalledWith(
      'txn-42',
      expect.objectContaining({
        amountMinor: 45000,
        direction: 'debit',
        type: 'expense',
        categoryId: 'cat-food',
        account: 'Zomato',
        note: 'Dinner',
      }),
    );
  });

  it('never inserts a new transaction or touches the suggestion table', () => {
    writeEditedTransaction(draft({ mode: 'edit', sourceId: 'txn-42' }));
    expect(mockInsertedRows).toHaveLength(0);
    expect(mockUpdates.some((u) => u.table === 'suggestion')).toBe(false);
  });

  it('throws rather than writing blind when sourceId is missing', () => {
    expect(() => writeEditedTransaction(draft({ mode: 'edit', sourceId: undefined }))).toThrow();
    expect(mockUpdateTransaction).not.toHaveBeenCalled();
    expect(mockUpsertFromTransaction).not.toHaveBeenCalled();
  });

  it('upserts the AccountRule (§30.8) when the account is non-blank', () => {
    writeEditedTransaction(draft({ mode: 'edit', sourceId: 'txn-42', account: 'Zomato', categoryId: 'cat-food' }));
    expect(mockUpsertFromTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ account: 'Zomato', categoryId: 'cat-food', categoryIsUncategorized: false }),
    );
  });

  it('does not upsert an AccountRule when the account field is blank', () => {
    writeEditedTransaction(draft({ mode: 'edit', sourceId: 'txn-42', account: '' }));
    expect(mockUpsertFromTransaction).not.toHaveBeenCalled();
  });

  it('passes an income category to both the update and the rule upsert, with the direction (CR-28)', () => {
    writeEditedTransaction(
      draft({
        mode: 'edit',
        sourceId: 'txn-42',
        direction: 'credit',
        type: 'income',
        account: 'Employer',
        categoryId: 'cat-salary',
      }),
    );
    expect(mockUpdateTransaction).toHaveBeenCalledWith('txn-42', expect.objectContaining({ categoryId: 'cat-salary' }));
    expect(mockUpsertFromTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ direction: 'credit', categoryId: 'cat-salary', categoryIsUncategorized: false }),
    );
  });

  it('blanks account/note/description to null rather than storing empty strings', () => {
    writeEditedTransaction(
      draft({ mode: 'edit', sourceId: 'txn-42', account: '  ', note: '  ', description: '  ' }),
    );
    expect(mockUpdateTransaction).toHaveBeenCalledWith(
      'txn-42',
      expect.objectContaining({ account: null, note: null, description: null }),
    );
  });
});

describe('§46 — accounts and transfers', () => {
  const transfers = jest.requireMock('@/db/repositories/transfers') as Record<string, jest.Mock>;
  const txns = jest.requireMock('@/db/repositories/transactions') as Record<string, jest.Mock>;

  it('stores the chosen account and tries to link it as a transfer', () => {
    transfers.linkTransferIfAny.mockReturnValueOnce({ kind: 'link', peer: { id: 'peer-1' } });
    const result = writeConfirmedTransaction(draft({ accountId: 'acc-sbi' }), null);
    expect(mockInsertedRows.find((r) => r.__table === 'transaction')).toMatchObject({ accountId: 'acc-sbi', transferPeerId: null });
    expect(transfers.linkTransferIfAny).toHaveBeenCalledWith('new-txn-id');
    expect(result).toEqual({ transactionId: 'new-txn-id', linkedPeerId: 'peer-1' });
  });

  it('no account ⇒ no link attempt', () => {
    transfers.linkTransferIfAny.mockClear();
    expect(writeConfirmedTransaction(draft(), null).linkedPeerId).toBeNull();
    expect(transfers.linkTransferIfAny).not.toHaveBeenCalled();
  });

  it('a link failure never loses the save', () => {
    transfers.linkTransferIfAny.mockImplementationOnce(() => {
      throw new Error('x');
    });
    expect(writeConfirmedTransaction(draft({ accountId: 'a' }), null)).toEqual({ transactionId: 'new-txn-id', linkedPeerId: null });
  });

  it('writeTransfer creates a pair on Add, updates it on Edit', () => {
    const add = draft({ mode: 'add', type: 'transfer', accountId: 'a', toAccountId: 'b', amountMinor: 500, note: 'ATM' });
    expect(writeTransfer(add)).toEqual({ transactionId: 'out-1' });
    expect(transfers.createTransfer).toHaveBeenCalledWith({ fromId: 'a', toId: 'b', amountMinor: 500, occurredAt: add.occurredAt, note: 'ATM' });
    writeTransfer({ ...add, mode: 'edit', sourceId: 't-9' });
    expect(transfers.updateTransfer).toHaveBeenCalledWith('t-9', expect.objectContaining({ fromId: 'a', toId: 'b', amountMinor: 500 }));
  });

  it('writeTransfer needs both accounts', () => {
    expect(() => writeTransfer(draft({ type: 'transfer', accountId: 'a' }))).toThrow();
  });

  it('editing a transfer as an expense unlinks it first', () => {
    txns.getTransaction.mockReturnValueOnce({ id: 't-1', type: 'transfer' });
    writeEditedTransaction(draft({ mode: 'edit', sourceId: 't-1', type: 'expense', accountId: 'a' }));
    expect(transfers.unlinkTransfer).toHaveBeenCalledWith('t-1');
    expect(mockUpdateTransaction).toHaveBeenCalledWith('t-1', expect.objectContaining({ accountId: 'a' }));
  });
});
