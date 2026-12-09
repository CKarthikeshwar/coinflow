import { Linking } from 'react-native';

import { SNOOZE_MS } from '@/domain/app-update';
import { useSheetRegistry } from '@/stores/sheet-registry';
import { useToast } from '@/stores/toast';
import { useUpdateFlow } from '@/stores/update-flow';

import {
  cancelDownload,
  dismissUpdateSheet,
  installNow,
  openInBrowser,
  refreshPermission,
  remindLater,
  retry,
  showPrompt,
  skipVersion,
  startUpdate,
} from './controller';
import { UpdateCancelled } from './download';
import { RELEASES_PAGE_URL, UpdateError, type UpdateInfo } from './feed';

const mockSettings = new Map<string, unknown>();
jest.mock('@/db/repositories/settings', () => ({
  setSetting: (k: string, v: unknown) => mockSettings.set(k, v),
}));

let mockCanInstall = true;
let mockInstallResult: string = 'installed';
const mockInstallApk = jest.fn(async (_path: string) => mockInstallResult);
jest.mock('./installer', () => ({
  canInstallPackages: () => mockCanInstall,
  openInstallPermissionSettings: jest.fn(),
  installApk: (p: string) => mockInstallApk(p),
}));

let mockDownload: { promise: Promise<string>; cancel: jest.Mock };
const mockDownloadUpdate = jest.fn();
const mockClear = jest.fn(async () => undefined);
jest.mock('./download', () => ({
  downloadUpdate: (...a: unknown[]) => mockDownloadUpdate(...a),
  clearUpdateCache: () => mockClear(),
  UpdateCancelled: class UpdateCancelled extends Error {},
}));

const info: UpdateInfo = {
  version: 'v2.2.0',
  publishedAt: null,
  apkUrl: 'https://github.com/CKarthikeshwar/coinflow/releases/download/v2.2.0/coinflow.apk',
  apkSize: 45_000_000,
  sha256Url: 'https://github.com/CKarthikeshwar/coinflow/releases/download/v2.2.0/coinflow.apk.sha256',
};

const flush = () => new Promise((r) => setTimeout(r, 0));
const phase = () => useUpdateFlow.getState().phase;

beforeEach(() => {
  mockSettings.clear();
  mockCanInstall = true;
  mockInstallResult = 'installed';
  mockInstallApk.mockClear();
  mockClear.mockClear();
  useUpdateFlow.getState().reset();
  useSheetRegistry.setState({ current: null, params: {}, onRequestClose: null });
  useToast.getState().clear();
  let resolve!: (p: string) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  mockDownload = Object.assign({ promise, cancel: jest.fn(async () => undefined) }, { resolve, reject });
  mockDownloadUpdate.mockReset().mockReturnValue(mockDownload);
});

const finishDownload = (path = '/cache/updates/coinflow-v2.2.0.apk') => (mockDownload as unknown as { resolve: (p: string) => void }).resolve(path);
const failDownload = (e: unknown) => (mockDownload as unknown as { reject: (e: unknown) => void }).reject(e);

describe('prompt buttons', () => {
  it('showPrompt opens the sheet on the prompt step', () => {
    showPrompt(info);
    expect(phase()).toBe('prompt');
    expect(useSheetRegistry.getState().current).toBe('appUpdate');
  });

  it('Remind me later snoozes that version for 24 h, closes, and says so', () => {
    showPrompt(info);
    remindLater(info, 1000);
    expect(mockSettings.get('update.snoozedVersion')).toBe('v2.2.0');
    expect(mockSettings.get('update.snoozeUntil')).toBe(1000 + SNOOZE_MS);
    expect(useSheetRegistry.getState().current).toBeNull();
    expect(phase()).toBe('idle');
    expect(useToast.getState().message).toBe('We’ll remind you tomorrow');
  });

  it('Skip this version records it and closes', () => {
    showPrompt(info);
    skipVersion(info);
    expect(mockSettings.get('update.skippedVersion')).toBe('v2.2.0');
    expect(useSheetRegistry.getState().current).toBeNull();
  });
});

describe('download → install', () => {
  it('goes downloading → ready when installs are allowed', async () => {
    startUpdate(info);
    expect(phase()).toBe('downloading');
    expect(useSheetRegistry.getState().current).toBe('appUpdate');
    finishDownload();
    await flush();
    expect(phase()).toBe('ready');
    expect(useUpdateFlow.getState().filePath).toBe('/cache/updates/coinflow-v2.2.0.apk');
  });

  it('goes to "Allow installs" when the switch is off, then to ready when it is turned on', async () => {
    mockCanInstall = false;
    startUpdate(info);
    finishDownload();
    await flush();
    expect(phase()).toBe('permission');
    refreshPermission();
    expect(phase()).toBe('permission'); // still off
    mockCanInstall = true;
    refreshPermission();
    expect(phase()).toBe('ready');
  });

  it('a failed download shows the error step with its kind', async () => {
    startUpdate(info);
    failDownload(new UpdateError('hash'));
    await flush();
    expect(phase()).toBe('error');
    expect(useUpdateFlow.getState().errorKind).toBe('hash');
  });

  it('an unknown failure is reported as a network problem', async () => {
    startUpdate(info);
    failDownload(new Error('boom'));
    await flush();
    expect(useUpdateFlow.getState().errorKind).toBe('network');
  });

  it('a cancelled download leaves no error', async () => {
    startUpdate(info);
    failDownload(new UpdateCancelled());
    await flush();
    expect(phase()).toBe('downloading'); // untouched; Cancel itself resets
    expect(useUpdateFlow.getState().errorKind).toBeNull();
  });

  it('Cancel stops the download, clears the file, and closes the sheet', async () => {
    startUpdate(info);
    await cancelDownload();
    expect(mockDownload.cancel).toHaveBeenCalled();
    expect(mockClear).toHaveBeenCalled();
    expect(phase()).toBe('idle');
    expect(useSheetRegistry.getState().current).toBeNull();
  });

  it('Try again restarts the download from the error step', async () => {
    startUpdate(info);
    failDownload(new UpdateError('network'));
    await flush();
    retry();
    expect(phase()).toBe('downloading');
    expect(mockDownloadUpdate).toHaveBeenCalledTimes(2);
  });
});

describe('installNow', () => {
  const ready = async () => {
    startUpdate(info);
    finishDownload();
    await flush();
  };

  it('hands the file to Android and waits (installing)', async () => {
    await ready();
    mockInstallResult = 'installed';
    await installNow();
    expect(mockInstallApk).toHaveBeenCalledWith('/cache/updates/coinflow-v2.2.0.apk');
    expect(phase()).toBe('installing');
  });

  it('backing out of Android’s confirm screen returns to ready', async () => {
    await ready();
    mockInstallResult = 'cancelled';
    await installNow();
    expect(phase()).toBe('ready');
  });

  it('maps Android failures to the error step', async () => {
    await ready();
    for (const [result, kind] of [
      ['signature', 'signature'],
      ['storage', 'storage'],
      ['failed', 'install_failed'],
    ] as const) {
      useUpdateFlow.getState().setPhase('ready');
      mockInstallResult = result;
      await installNow();
      expect(useUpdateFlow.getState().errorKind).toBe(kind);
    }
  });

  it('re-checks the permission and goes back to "Allow installs" if it was switched off', async () => {
    await ready();
    mockCanInstall = false;
    await installNow();
    expect(phase()).toBe('permission');
    expect(mockInstallApk).not.toHaveBeenCalled();
  });
});

describe('leaving the sheet', () => {
  it('Not now clears the downloaded file and closes', async () => {
    startUpdate(info);
    finishDownload();
    await flush();
    await dismissUpdateSheet();
    expect(mockClear).toHaveBeenCalled();
    expect(phase()).toBe('idle');
    expect(useSheetRegistry.getState().current).toBeNull();
  });

  it('leaving during a download cancels it', async () => {
    startUpdate(info);
    await dismissUpdateSheet();
    expect(mockDownload.cancel).toHaveBeenCalled();
    expect(phase()).toBe('idle');
  });
});

describe('browser fallback', () => {
  it('opens the asset address, or the releases page when none is known', () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    openInBrowser(info);
    expect(open).toHaveBeenCalledWith(info.apkUrl);
    openInBrowser(null);
    expect(open).toHaveBeenCalledWith(RELEASES_PAGE_URL);
    open.mockRestore();
  });
});
