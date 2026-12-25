import { fireEvent, render } from '@testing-library/react-native';

import { useSheetRegistry } from '@/stores/sheet-registry';
import { useImportFlow } from '@/stores/statement-import-flow';

import { ImportStatementSheet } from './import-sheet';

jest.mock('@gorhom/bottom-sheet', () => {
  const { View } = jest.requireActual('react-native');
  return { BottomSheetView: View };
});
jest.mock('@/db/repositories/accounts', () => ({
  useAccounts: () => ({
    data: [
      { id: 'a1', kind: 'bank', nickname: 'Canara', bankName: 'Canara', bankKey: 'canara', last4: '672', archivedAt: null },
      { id: 'a2', kind: 'bank', nickname: 'HDFC', bankName: 'HDFC', bankKey: 'hdfc', last4: '4411', archivedAt: null },
      { id: 'a3', kind: 'cash', nickname: 'Cash', bankName: null, bankKey: null, last4: null, archivedAt: null },
    ],
  }),
}));
const mockChoose = jest.fn();
const mockCreate = jest.fn();
const mockStart = jest.fn();
jest.mock('@/services/statement-import', () => ({
  chooseAccount: (...a: unknown[]) => mockChoose(...a),
  createAccountFor: (...a: unknown[]) => mockCreate(...a),
  startImport: (...a: unknown[]) => mockStart(...a),
}));

beforeEach(() => {
  jest.clearAllMocks();
  useImportFlow.getState().reset();
});

describe('Which account is this? (UI-115)', () => {
  beforeEach(() => {
    useImportFlow.getState().set({ askLast4: ['9672'] });
    useSheetRegistry.setState({ current: 'importStatement', params: { kind: 'account' } });
  });

  it('names the digits, lists bank accounts (not cash), and continues with the chosen one', async () => {
    const { getByText, queryByText } = await render(<ImportStatementSheet />);
    expect(getByText('Which account is this?')).toBeTruthy();
    expect(getByText('XX9672')).toBeTruthy();
    expect(queryByText('Cash')).toBeNull();
    await fireEvent.press(getByText('HDFC'));
    await fireEvent.press(getByText('Continue'));
    expect(mockChoose).toHaveBeenCalledWith('9672', 'a2');
  });

  it('offers to create an account for those digits', async () => {
    const { getByText } = await render(<ImportStatementSheet />);
    await fireEvent.press(getByText('Create account “XX9672”'));
    expect(mockCreate).toHaveBeenCalledWith('9672');
  });
});

describe('wrong file (UI-115)', () => {
  beforeEach(() => {
    useSheetRegistry.setState({ current: 'importStatement', params: { kind: 'wrongFile', found: 'Txn Date, Narration, Withdrawal' } });
  });

  it('names what it found and offers another file', async () => {
    const { getByText } = await render(<ImportStatementSheet />);
    expect(getByText('That doesn’t look like a PhonePe statement')).toBeTruthy();
    expect(getByText(/Txn Date, Narration, Withdrawal/)).toBeTruthy();
    await fireEvent.press(getByText('Choose another file'));
    expect(mockStart).toHaveBeenCalled();
    expect(useSheetRegistry.getState().current).toBeNull();
  });
});
