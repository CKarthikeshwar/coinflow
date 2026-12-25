import { fireEvent, render } from '@testing-library/react-native';

import DataScreen from './data';

const mockRouterBack = jest.fn();
const mockClearAllData = jest.fn();
const mockExportJson = jest.fn();
const mockExportCsv = jest.fn();
const mockSendDiagnostics = jest.fn();
const mockSetSetting = jest.fn();
const mockArmCrashReporting = jest.fn();
const mockStartImport = jest.fn();
let mockCrashReportingValue: boolean | undefined;

jest.mock('expo-router', () => ({ router: { back: (...args: unknown[]) => mockRouterBack(...args) } }));
jest.mock('@/db/maintenance', () => ({ clearAllData: (...args: unknown[]) => mockClearAllData(...args) }));
jest.mock('@/db/repositories/settings', () => ({
  useSetting: () => ({ value: mockCrashReportingValue }),
  setSetting: (...args: unknown[]) => mockSetSetting(...args),
}));
jest.mock('@/services/statement-import', () => ({ startImport: (...args: unknown[]) => mockStartImport(...args) }));
jest.mock('@/services/crash', () => ({ armCrashReporting: (...args: unknown[]) => mockArmCrashReporting(...args) }));
jest.mock('@/features/settings/export', () => ({
  exportJson: (...args: unknown[]) => mockExportJson(...args),
  exportCsv: (...args: unknown[]) => mockExportCsv(...args),
}));
jest.mock('@/features/settings/diagnostics', () => ({
  sendDiagnostics: (...args: unknown[]) => mockSendDiagnostics(...args),
}));

beforeEach(() => {
  mockRouterBack.mockReset();
  mockClearAllData.mockReset();
  mockExportJson.mockReset().mockResolvedValue(undefined);
  mockExportCsv.mockReset().mockResolvedValue(undefined);
  mockSendDiagnostics.mockReset().mockResolvedValue(undefined);
  mockSetSetting.mockReset();
  mockArmCrashReporting.mockReset();
  mockStartImport.mockReset();
  mockCrashReportingValue = false;
});

it('Export JSON calls exportJson', async () => {
  const { getByText } = await render(<DataScreen />);
  await fireEvent.press(getByText('Export JSON'));
  expect(mockExportJson).toHaveBeenCalled();
});

it('Export CSV calls exportCsv', async () => {
  const { getByText } = await render(<DataScreen />);
  await fireEvent.press(getByText('Export CSV'));
  expect(mockExportCsv).toHaveBeenCalled();
});

it('a failed export shows a retry message, not a partial-success claim (E17)', async () => {
  mockExportJson.mockRejectedValue(new Error('share failed'));
  const { getByText } = await render(<DataScreen />);
  await fireEvent.press(getByText('Export JSON'));
  expect(getByText(/Couldn't export/)).toBeTruthy();
});

it('Send diagnostics calls sendDiagnostics', async () => {
  const { getByText } = await render(<DataScreen />);
  await fireEvent.press(getByText('Send diagnostics'));
  expect(mockSendDiagnostics).toHaveBeenCalled();
});

it('a failed diagnostics send shows the same retry message (E21)', async () => {
  mockSendDiagnostics.mockRejectedValue(new Error('share failed'));
  const { getByText } = await render(<DataScreen />);
  await fireEvent.press(getByText('Send diagnostics'));
  expect(getByText(/Couldn't export/)).toBeTruthy();
});

it('Clear all data opens the two-step confirm, disabled until "CONFIRM" is typed', async () => {
  const { getByText, getByRole } = await render(<DataScreen />);
  await fireEvent.press(getByText('Clear all data'));
  expect(getByText('Clear all data?')).toBeTruthy();
  expect(getByRole('button', { name: 'Clear everything' }).props.accessibilityState).toEqual(
    expect.objectContaining({ disabled: true }),
  );
  expect(mockClearAllData).not.toHaveBeenCalled();
});

it('typing CONFIRM and confirming calls clearAllData and shows the cleared state', async () => {
  const { getByText, getByPlaceholderText } = await render(<DataScreen />);
  await fireEvent.press(getByText('Clear all data'));
  await fireEvent.changeText(getByPlaceholderText('CONFIRM'), 'CONFIRM');
  await fireEvent.press(getByText('Clear everything'));
  expect(mockClearAllData).toHaveBeenCalled();
  expect(getByText(/All data cleared/)).toBeTruthy();
});

it('back button calls router.back', async () => {
  const { getByLabelText } = await render(<DataScreen />);
  await fireEvent.press(getByLabelText('Back'));
  expect(mockRouterBack).toHaveBeenCalled();
});

it('toggling crash reporting on writes the setting and arms Sentry', async () => {
  const { getByRole } = await render(<DataScreen />);
  await fireEvent(getByRole('switch'), 'valueChange', true);
  expect(mockSetSetting).toHaveBeenCalledWith('crashReportingEnabled', true);
  expect(mockArmCrashReporting).toHaveBeenCalledWith(true);
});

it('toggling crash reporting off disarms Sentry', async () => {
  mockCrashReportingValue = true;
  const { getByRole } = await render(<DataScreen />);
  await fireEvent(getByRole('switch'), 'valueChange', false);
  expect(mockSetSetting).toHaveBeenCalledWith('crashReportingEnabled', false);
  expect(mockArmCrashReporting).toHaveBeenCalledWith(false);
});

it('Import a statement opens the import flow (UI-114)', async () => {
  const { getByText } = await render(<DataScreen />);
  expect(getByText('Adds payments that SMS missed. You review them first.')).toBeTruthy();
  await fireEvent.press(getByText('Import a statement'));
  expect(mockStartImport).toHaveBeenCalledTimes(1);
});
