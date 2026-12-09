import { AUTO_CHECK_INTERVAL_MS } from '@/domain/app-update';
import { useSheetRegistry } from '@/stores/sheet-registry';
import { useToast } from '@/stores/toast';

import { offerPrompt, runAutoCheck, runUpdateStartup } from './auto-check';
import type { UpdateInfo } from './feed';

const mockSettings = new Map<string, unknown>();
jest.mock('@/db/repositories/settings', () => ({
  getSetting: (k: string, f: unknown) => (mockSettings.has(k) ? mockSettings.get(k) : f),
  setSetting: (k: string, v: unknown) => mockSettings.set(k, v),
}));
let mockInstalled = '2.1.0';
jest.mock('./installed-version', () => ({ getInstalledVersion: () => mockInstalled }));

const mockCheck = jest.fn();
jest.mock('./check', () => ({ checkForUpdate: (...a: unknown[]) => mockCheck(...a) }));
const mockShowPrompt = jest.fn();
jest.mock('./controller', () => ({ showPrompt: (...a: unknown[]) => mockShowPrompt(...a) }));
const mockClear = jest.fn(async () => undefined);
jest.mock('./download', () => ({ clearUpdateCache: () => mockClear() }));

const info: UpdateInfo = { version: 'v2.2.0', publishedAt: null, apkUrl: 'u', apkSize: 1, sha256Url: null };

beforeEach(() => {
  mockSettings.clear();
  mockInstalled = '2.1.0';
  mockCheck.mockReset();
  mockShowPrompt.mockReset();
  mockClear.mockClear();
  useSheetRegistry.setState({ current: null, params: {}, onRequestClose: null });
  useToast.getState().clear();
});

describe('runUpdateStartup', () => {
  it('the very first launch only records the version — no toast, and the prompt is skipped this launch', async () => {
    expect(await runUpdateStartup()).toBe(true);
    expect(mockSettings.get('update.installedVersionSeen')).toBe('2.1.0');
    expect(useToast.getState().message).toBeNull();
    expect(mockClear).not.toHaveBeenCalled();
  });

  it('the first launch of a new version says "Updated to …", deletes the file, and skips the prompt', async () => {
    mockSettings.set('update.installedVersionSeen', '2.0.0');
    expect(await runUpdateStartup()).toBe(true);
    expect(useToast.getState().message).toBe('Updated to 2.1.0');
    expect(mockClear).toHaveBeenCalled();
    expect(mockSettings.get('update.installedVersionSeen')).toBe('2.1.0');
  });

  it('a normal launch does nothing', async () => {
    mockSettings.set('update.installedVersionSeen', '2.1.0');
    expect(await runUpdateStartup()).toBe(false);
    expect(useToast.getState().message).toBeNull();
  });
});

describe('runAutoCheck', () => {
  const now = 10 * AUTO_CHECK_INTERVAL_MS;
  it('does nothing when the switch is off', async () => {
    mockSettings.set('update.autoCheck', false);
    await runAutoCheck(now);
    expect(mockCheck).not.toHaveBeenCalled();
  });

  it('does nothing inside 24 h of the last check', async () => {
    mockSettings.set('update.lastCheckedAt', now - AUTO_CHECK_INTERVAL_MS + 1000);
    await runAutoCheck(now);
    expect(mockCheck).not.toHaveBeenCalled();
  });

  it('checks when due and opens the prompt for a version that should be offered', async () => {
    mockSettings.set('update.lastCheckedAt', now - AUTO_CHECK_INTERVAL_MS);
    mockCheck.mockResolvedValue({ kind: 'available', info, prompt: true });
    await runAutoCheck(now);
    expect(mockCheck).toHaveBeenCalledWith({ manual: false, now });
    expect(mockShowPrompt).toHaveBeenCalledWith(info);
  });

  it('stays quiet when the version is not to be offered, or the check failed', async () => {
    mockCheck.mockResolvedValue({ kind: 'available', info, prompt: false });
    await runAutoCheck(now);
    mockCheck.mockResolvedValue({ kind: 'error' });
    await runAutoCheck(now);
    expect(mockShowPrompt).not.toHaveBeenCalled();
  });
});

describe('offerPrompt', () => {
  it('opens at once when no sheet is open', () => {
    offerPrompt(info);
    expect(mockShowPrompt).toHaveBeenCalledWith(info);
  });

  it('waits until the sheet the user is typing in closes', () => {
    useSheetRegistry.setState({ current: 'add' });
    offerPrompt(info);
    expect(mockShowPrompt).not.toHaveBeenCalled();
    useSheetRegistry.setState({ current: null });
    expect(mockShowPrompt).toHaveBeenCalledTimes(1);
    useSheetRegistry.setState({ current: 'add' });
    useSheetRegistry.setState({ current: null });
    expect(mockShowPrompt).toHaveBeenCalledTimes(1); // only once
  });
});
