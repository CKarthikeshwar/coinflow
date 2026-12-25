import { fireEvent, render } from '@testing-library/react-native';

import type { PoolEntry, ResolvedRow } from '@/domain/statement/types';
import { useImportFlow } from '@/stores/statement-import-flow';

import ImportStatementScreen from './import-statement';

jest.mock('@/db/repositories/accounts', () => ({
  useAccount: () => ({ data: [{ id: 'a1', nickname: 'Canara', bankKey: 'canara', last4: '9672' }] }),
}));
const mockConfirm = jest.fn();
const mockLeave = jest.fn();
const mockMode = jest.fn();
jest.mock('@/services/statement-import', () => ({
  confirmImport: (...a: unknown[]) => mockConfirm(...a),
  leaveImport: (...a: unknown[]) => mockLeave(...a),
  setRangeMode: (...a: unknown[]) => mockMode(...a),
  shiftRange: jest.fn(),
}));

const T = new Date(2026, 11, 10, 15, 39).getTime();
const row = (index: number, payee: string, amountMinor: number, direction: 'debit' | 'credit' = 'debit', at = T): ResolvedRow => ({
  index,
  occurredAt: at,
  direction,
  amountMinor,
  accountLast4: '9672',
  payee,
  accountId: 'a1',
});
const entry = (over: Partial<PoolEntry> = {}): PoolEntry => ({ id: 'e1', kind: 'transaction', accountId: 'a1', direction: 'debit', amountMinor: 4000, occurredAt: T, ...over });

function seed(over: { fresh?: ResolvedRow[]; already?: { row: ResolvedRow; entry: PoolEntry }[]; maybe?: { row: ResolvedRow; near: PoolEntry }[] } = {}) {
  const fresh = over.fresh ?? [row(0, 'Sri Sai Tiffins', 2000), row(1, 'Priya S', 490000, 'credit')];
  const already = over.already ?? [{ row: row(2, 'Fuel Point', 4000), entry: entry() }];
  const maybe = over.maybe ?? [{ row: row(3, 'City Mall', 29800), near: entry({ id: 'e2', amountMinor: 29800, occurredAt: T - 10 * 60_000 }) }];
  useImportFlow.setState({
    preview: {
      format: 'phonepe',
      rows: [],
      keys: {},
      classified: { fresh, already, maybe },
      skipped: 0,
      fileFrom: T,
      fileTo: T,
    },
    accountMap: { '9672': 'a1' },
    rangeMode: 'whole',
    range: null,
    tab: 'fresh',
    unticked: new Set(),
    tickedMaybe: new Set(),
  });
}

beforeEach(() => {
  mockConfirm.mockReset();
  mockLeave.mockReset();
  mockMode.mockReset();
  useImportFlow.getState().reset();
});

describe('Import preview (UI-116)', () => {
  it('shows the file, the three counts, the New rows ticked, and the Add button', async () => {
    seed();
    const { getByText } = await render(<ImportStatementScreen />);
    expect(getByText('PhonePe statement')).toBeTruthy();
    expect(getByText('2 New')).toBeTruthy();
    expect(getByText('1 Recorded')).toBeTruthy();
    expect(getByText('1 Maybe')).toBeTruthy();
    expect(getByText('Sri Sai Tiffins')).toBeTruthy();
    expect(getByText('2 of 2 will be added')).toBeTruthy();
    expect(getByText('Add 2 to Review Queue')).toBeTruthy();
  });

  it('unticking a row lowers the count; Select none leaves nothing to add and disables the button', async () => {
    seed();
    const { getByText } = await render(<ImportStatementScreen />);
    await fireEvent.press(getByText('Sri Sai Tiffins'));
    expect(getByText('Add 1 to Review Queue')).toBeTruthy();
    await fireEvent.press(getByText('Select all'));
    expect(getByText('Add 2 to Review Queue')).toBeTruthy();
    await fireEvent.press(getByText('Select none'));
    expect(getByText('Nothing to add')).toBeTruthy();
    await fireEvent.press(getByText('Nothing to add'));
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it('pressing Add confirms the import', async () => {
    seed();
    const { getByText } = await render(<ImportStatementScreen />);
    await fireEvent.press(getByText('Add 2 to Review Queue'));
    expect(mockConfirm).toHaveBeenCalledTimes(1);
  });

  it('Maybe rows start unticked, say what they were near, and add when ticked', async () => {
    seed();
    const { getByText } = await render(<ImportStatementScreen />);
    await fireEvent.press(getByText('1 Maybe'));
    expect(getByText('0 of 1 ticked')).toBeTruthy();
    expect(getByText('3:39 pm, near ₹298 at 3:29 pm')).toBeTruthy();
    await fireEvent.press(getByText('City Mall'));
    expect(getByText('Add 3 to Review Queue')).toBeTruthy();
  });

  it('Recorded rows are read-only and say where each was found', async () => {
    seed();
    const { getByText, queryByText } = await render(<ImportStatementScreen />);
    await fireEvent.press(getByText('1 Recorded'));
    expect(getByText('In Transactions at 3:39 pm')).toBeTruthy();
    expect(queryByText('Select none')).toBeNull();
  });

  it('says "Everything here is already recorded" and disables Add when nothing is new', async () => {
    seed({ fresh: [], maybe: [] });
    const { getByText } = await render(<ImportStatementScreen />);
    expect(getByText('Everything here is already recorded')).toBeTruthy();
    expect(getByText('Nothing to add')).toBeTruthy();
  });

  it('marks a credit with + and a debit with −', async () => {
    seed();
    const { getByText } = await render(<ImportStatementScreen />);
    expect(getByText('+ ₹4,900')).toBeTruthy();
    expect(getByText('− ₹20')).toBeTruthy();
  });

  it('Custom dates are chosen through the range control', async () => {
    seed();
    const { getByText } = await render(<ImportStatementScreen />);
    await fireEvent.press(getByText('Custom'));
    expect(mockMode).toHaveBeenCalledWith('custom');
  });
});
