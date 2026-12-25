/** The Import flow's orchestration (§48.6): file → preview → snackbar. Collaborators are mocked; the logic is not. */

import { useSheetRegistry } from '@/stores/sheet-registry';
import { useImportFlow } from '@/stores/statement-import-flow';
import { useToast } from '@/stores/toast';

import { chooseAccount, confirmImport, createAccountFor, startImport } from './controller';

const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { back: (...a: unknown[]) => mockBack(...a), push: (...a: unknown[]) => mockPush(...a) } }));
const mockPick = jest.fn();
jest.mock('expo-document-picker', () => ({ getDocumentAsync: (...a: unknown[]) => mockPick(...a) }));
let mockFileText = '';
jest.mock('expo-file-system', () => ({ File: class { text = async () => mockFileText; } }));
const mockResolve = jest.fn();
const mockRemember = jest.fn();
jest.mock('./accounts', () => ({ resolveStatementAccounts: (...a: unknown[]) => mockResolve(...a), rememberStatementAccount: (...a: unknown[]) => mockRemember(...a) }));
const mockCommit = jest.fn();
const mockUndo = jest.fn();
jest.mock('./commit', () => ({ commitImport: (...a: unknown[]) => mockCommit(...a), undoImport: (...a: unknown[]) => mockUndo(...a) }));
const mockBuild = jest.fn();
jest.mock('./preview', () => ({ buildPreview: (...a: unknown[]) => mockBuild(...a) }));
const mockCreateAccount = jest.fn();
jest.mock('@/db/repositories/accounts', () => ({ createAccount: (...a: unknown[]) => mockCreateAccount(...a) }));

const HEADER = 'Date,Time,Transaction Details,Transaction ID,UTR,Transaction Type,Credit/debit instrument,Amount';
const FILE = [HEADER, '"Dec 11, 2026","03:39 pm","Paid to X","T1","1","DEBIT","Paid by XX9672","20"'].join('\n');
const preview = (freshCount = 1) => ({
  format: 'phonepe', rows: [], keys: {}, skipped: 0, fileFrom: 1, fileTo: 2,
  classified: { fresh: Array.from({ length: freshCount }, (_, i) => ({ index: i })), already: [], maybe: [] },
});

beforeEach(() => {
  jest.clearAllMocks();
  useImportFlow.getState().reset();
  useSheetRegistry.setState({ current: null, params: {} });
  useToast.getState().clear();
  mockFileText = FILE;
  mockPick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///x.csv', name: 'x.csv' }] });
  mockResolve.mockReturnValue({ map: { '9672': 'acc1' }, unresolved: [] });
  mockBuild.mockResolvedValue(preview());
});

describe('startImport', () => {
  it('does nothing when the picker is cancelled', async () => {
    mockPick.mockResolvedValue({ canceled: true, assets: null });
    await startImport();
    expect(mockBuild).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('opens the wrong-file sheet for something that is not a PhonePe statement, and writes nothing', async () => {
    mockFileText = 'Txn Date,Narration,Withdrawal\n1,2,3';
    await startImport();
    expect(useSheetRegistry.getState().current).toBe('importStatement');
    expect(useSheetRegistry.getState().params).toMatchObject({ kind: 'wrongFile', found: 'Txn Date, Narration, Withdrawal' });
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockCommit).not.toHaveBeenCalled();
  });

  it('goes straight to the preview when the account is known', async () => {
    await startImport();
    expect(mockBuild).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/import-statement');
    expect(useImportFlow.getState().preview).not.toBeNull();
    expect(useSheetRegistry.getState().current).toBeNull();
  });

  it('asks which account first when the digits do not point at one', async () => {
    mockResolve.mockReturnValue({ map: {}, unresolved: ['9672'] });
    await startImport();
    expect(useSheetRegistry.getState().params).toMatchObject({ kind: 'account' });
    expect(useImportFlow.getState().askLast4).toEqual(['9672']);
    expect(mockPush).not.toHaveBeenCalled();
  });
});

describe('choosing an account', () => {
  it('remembers the choice, closes the sheet and shows the preview', async () => {
    mockResolve.mockReturnValue({ map: {}, unresolved: ['9672'] });
    await startImport();
    await chooseAccount('9672', 'acc7');
    expect(mockRemember).toHaveBeenCalledWith('9672', 'acc7');
    expect(mockBuild).toHaveBeenCalledWith(expect.anything(), { '9672': 'acc7' }, null);
    expect(mockPush).toHaveBeenCalledWith('/import-statement');
    expect(useSheetRegistry.getState().current).toBeNull();
  });

  it('"Create account XX9672" adds a bank account with those digits and uses it', async () => {
    mockResolve.mockReturnValue({ map: {}, unresolved: ['9672'] });
    mockCreateAccount.mockReturnValue({ id: 'new1' });
    await startImport();
    await createAccountFor('9672');
    expect(mockCreateAccount).toHaveBeenCalledWith(expect.objectContaining({ kind: 'bank', last4: '9672', autoCreated: true }));
    expect(mockRemember).toHaveBeenCalledWith('9672', 'new1');
  });
});

describe('confirmImport', () => {
  it('adds the ticked rows, goes back, and shows "N added" with Undo and View', async () => {
    mockBuild.mockResolvedValue(preview(3));
    await startImport();
    mockCommit.mockReturnValue({ batchId: 'b1', added: 3 });
    confirmImport();
    expect(mockCommit).toHaveBeenCalledWith(expect.anything(), new Set([0, 1, 2]));
    expect(mockBack).toHaveBeenCalled();
    const toast = useToast.getState();
    expect(toast.message).toBe('3 added to Review Queue');
    expect(toast.action?.label).toBe('Undo');
    expect(toast.secondAction?.label).toBe('View');
    expect(useImportFlow.getState().preview).toBeNull();
  });

  it('Undo removes the batch; View opens the Review Queue', async () => {
    await startImport();
    mockCommit.mockReturnValue({ batchId: 'b1', added: 1 });
    confirmImport();
    mockUndo.mockReturnValue(1);
    useToast.getState().action?.onPress();
    expect(mockUndo).toHaveBeenCalledWith('b1');
    expect(useToast.getState().message).toBe('Removed 1');
    mockBuild.mockResolvedValue(preview());
  });

  it('View goes to the Review Queue', async () => {
    await startImport();
    mockCommit.mockReturnValue({ batchId: 'b1', added: 1 });
    confirmImport();
    useToast.getState().secondAction?.onPress();
    expect(mockPush).toHaveBeenLastCalledWith('/review-queue');
  });

  it('does nothing when nothing is ticked', async () => {
    await startImport();
    useImportFlow.getState().set({ unticked: new Set([0]) });
    confirmImport();
    expect(mockCommit).not.toHaveBeenCalled();
  });
});
