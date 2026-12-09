import { fireEvent, render } from '@testing-library/react-native';

import { useUpdateFlow } from '@/stores/update-flow';

import AppUpdatesScreen from './app-updates';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({ router: { back: (...a: unknown[]) => mockBack(...a) } }));

const mockSettings = new Map<string, unknown>();
const mockSetSetting = jest.fn();
jest.mock('@/db/repositories/settings', () => ({
  useSetting: (k: string) => ({ value: mockSettings.get(k) }),
  setSetting: (...a: unknown[]) => mockSetSetting(...a),
}));
jest.mock('@/services/updates/installed-version', () => ({ getInstalledVersion: () => '2.1.0' }));
const mockCheck = jest.fn();
jest.mock('@/services/updates/check', () => ({ checkForUpdate: (...a: unknown[]) => mockCheck(...a) }));
const mockStart = jest.fn();
jest.mock('@/services/updates/controller', () => ({ startUpdate: (...a: unknown[]) => mockStart(...a) }));

const latest = {
  version: 'v2.2.0',
  publishedAt: null,
  apkUrl: 'https://github.com/CKarthikeshwar/coinflow/releases/download/v2.2.0/coinflow.apk',
  apkSize: 45_126_790,
  sha256Url: null,
};

beforeEach(() => {
  mockSettings.clear();
  mockSetSetting.mockReset();
  mockCheck.mockReset();
  mockStart.mockReset();
  mockBack.mockReset();
  useUpdateFlow.setState({ checking: false, checkFailed: false });
});

describe('Settings › App updates (UI-112)', () => {
  it('up to date: says so, shows the version, and offers Check for updates', async () => {
    mockSettings.set('update.lastCheckedAt', Date.now());
    const { getByText, queryByText } = await render(<AppUpdatesScreen />);
    expect(getByText('You’re up to date')).toBeTruthy();
    expect(getByText('Version 2.1.0')).toBeTruthy();
    expect(getByText('Checked just now')).toBeTruthy();
    expect(queryByText('Update now')).toBeNull();
    await fireEvent.press(getByText('Check for updates'));
    expect(mockCheck).toHaveBeenCalledWith({ manual: true });
  });

  it('a new version: "New version available", its size, and Update now', async () => {
    mockSettings.set('update.latest', latest);
    const { getByText, queryByText } = await render(<AppUpdatesScreen />);
    expect(getByText('New version available')).toBeTruthy();
    expect(getByText('CoinFlow 2.2.0 · 43 MB')).toBeTruthy();
    expect(queryByText('Skipped')).toBeNull();
    await fireEvent.press(getByText('Update now'));
    expect(mockStart).toHaveBeenCalledWith(latest);
  });

  it('a skipped version is still listed with Update now, tagged Skipped, with the explanation', async () => {
    mockSettings.set('update.latest', latest);
    mockSettings.set('update.skippedVersion', 'v2.2.0');
    const { getByText } = await render(<AppUpdatesScreen />);
    expect(getByText('New version available')).toBeTruthy();
    expect(getByText('Skipped')).toBeTruthy();
    expect(getByText('You chose to skip this version, so CoinFlow won’t pop up about it. A newer version will ask again.')).toBeTruthy();
    await fireEvent.press(getByText('Update now'));
    expect(mockStart).toHaveBeenCalledWith(latest);
  });

  it('a newer version than the skipped one is not tagged Skipped', async () => {
    mockSettings.set('update.latest', { ...latest, version: 'v2.3.0' });
    mockSettings.set('update.skippedVersion', 'v2.2.0');
    const { queryByText } = await render(<AppUpdatesScreen />);
    expect(queryByText('Skipped')).toBeNull();
  });

  it('couldn’t check: says so, with the last check, and Try again', async () => {
    mockSettings.set('update.lastCheckedAt', Date.now() - 26 * 3_600_000);
    useUpdateFlow.setState({ checkFailed: true });
    const { getByText } = await render(<AppUpdatesScreen />);
    expect(getByText('Couldn’t check')).toBeTruthy();
    expect(getByText('No connection · last checked yesterday')).toBeTruthy();
    await fireEvent.press(getByText('Try again'));
    expect(mockCheck).toHaveBeenCalledWith({ manual: true });
  });

  it('has the Check automatically switch (on by default) and the privacy line', async () => {
    const { getByLabelText, getByText } = await render(<AppUpdatesScreen />);
    const sw = getByLabelText('Check automatically');
    expect(sw.props.value).toBe(true);
    await fireEvent(sw, 'valueChange', false);
    expect(mockSetSetting).toHaveBeenCalledWith('update.autoCheck', false);
    expect(getByText('Checking contacts GitHub once to read the newest release. Nothing about you or your money is sent.')).toBeTruthy();
  });

  it('the switch shows off when the setting is false', async () => {
    mockSettings.set('update.autoCheck', false);
    const { getByLabelText } = await render(<AppUpdatesScreen />);
    expect(getByLabelText('Check automatically').props.value).toBe(false);
  });
});
