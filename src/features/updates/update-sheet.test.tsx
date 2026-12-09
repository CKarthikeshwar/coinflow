import { fireEvent, render } from '@testing-library/react-native';

import type { UpdateInfo } from '@/services/updates/feed';
import { useSheetRegistry } from '@/stores/sheet-registry';
import { useUpdateFlow } from '@/stores/update-flow';

import { UpdateSheet } from './update-sheet';

const mockController = {
  cancelDownload: jest.fn(),
  dismissUpdateSheet: jest.fn(),
  installNow: jest.fn(),
  openInBrowser: jest.fn(),
  openInstallSettings: jest.fn(),
  refreshPermission: jest.fn(),
  remindLater: jest.fn(),
  retry: jest.fn(),
  skipVersion: jest.fn(),
  startUpdate: jest.fn(),
};
jest.mock('@/services/updates/controller', () => ({
  cancelDownload: (...a: unknown[]) => mockController.cancelDownload(...a),
  dismissUpdateSheet: (...a: unknown[]) => mockController.dismissUpdateSheet(...a),
  installNow: (...a: unknown[]) => mockController.installNow(...a),
  openInBrowser: (...a: unknown[]) => mockController.openInBrowser(...a),
  openInstallSettings: (...a: unknown[]) => mockController.openInstallSettings(...a),
  refreshPermission: (...a: unknown[]) => mockController.refreshPermission(...a),
  remindLater: (...a: unknown[]) => mockController.remindLater(...a),
  retry: (...a: unknown[]) => mockController.retry(...a),
  skipVersion: (...a: unknown[]) => mockController.skipVersion(...a),
  startUpdate: (...a: unknown[]) => mockController.startUpdate(...a),
}));
jest.mock('@/services/updates/installed-version', () => ({ getInstalledVersion: () => '2.1.0' }));

const info: UpdateInfo = {
  version: 'v2.2.0',
  publishedAt: null,
  apkUrl: 'https://github.com/CKarthikeshwar/coinflow/releases/download/v2.2.0/coinflow.apk',
  apkSize: 45_126_790,
  sha256Url: 'https://github.com/CKarthikeshwar/coinflow/releases/download/v2.2.0/coinflow.apk.sha256',
};

beforeEach(() => {
  Object.values(mockController).forEach((m) => m.mockReset());
  useUpdateFlow.getState().reset();
  useSheetRegistry.setState({ current: 'appUpdate', params: {}, onRequestClose: null });
});

describe('prompt (UI-110)', () => {
  it('shows the new version, the size, the installed version and the three buttons — no release notes', async () => {
    useUpdateFlow.getState().begin(info, 'prompt');
    const { getByText, queryByText } = await render(<UpdateSheet />);
    expect(getByText('New version available')).toBeTruthy();
    expect(getByText('CoinFlow 2.2.0')).toBeTruthy();
    expect(getByText('43 MB')).toBeTruthy();
    expect(getByText('You have 2.1.0.')).toBeTruthy();
    expect(queryByText(/what.s new/i)).toBeNull();
    expect(getByText('Update now')).toBeTruthy();
    expect(getByText('Remind me later')).toBeTruthy();
    expect(getByText('Skip this version')).toBeTruthy();
  });

  it('each button calls the controller with the version', async () => {
    useUpdateFlow.getState().begin(info, 'prompt');
    const { getByText } = await render(<UpdateSheet />);
    await fireEvent.press(getByText('Update now'));
    expect(mockController.startUpdate).toHaveBeenCalledWith(info);
    await fireEvent.press(getByText('Remind me later'));
    expect(mockController.remindLater).toHaveBeenCalledWith(info);
    await fireEvent.press(getByText('Skip this version'));
    expect(mockController.skipVersion).toHaveBeenCalledWith(info);
  });
});

describe('downloading (UI-111)', () => {
  it('shows progress and the approved wording, and Cancel stops it', async () => {
    useUpdateFlow.getState().begin(info, 'downloading');
    useUpdateFlow.getState().setProgress(18 * 1024 * 1024, 43 * 1024 * 1024);
    const { getByText, getByRole } = await render(<UpdateSheet />);
    expect(getByText('Downloading CoinFlow 2.2.0')).toBeTruthy();
    expect(getByText('18 MB of 43 MB')).toBeTruthy();
    expect(getByText('42%')).toBeTruthy();
    expect(getByText('Keep the app open. Feel free to use the app while the download is going on.')).toBeTruthy();
    expect(getByRole('progressbar')).toBeTruthy();
    await fireEvent.press(getByText('Cancel'));
    expect(mockController.cancelDownload).toHaveBeenCalled();
  });
});

describe('allow installs → ready', () => {
  it('explains the permission with the three approved steps and offers the browser route', async () => {
    useUpdateFlow.getState().begin(info, 'permission');
    const { getByText, getByRole } = await render(<UpdateSheet />);
    expect(getByText('Allow CoinFlow to install updates')).toBeTruthy();
    expect(getByText('Permission to install apps from unknown sources is required as CoinFlow isn’t from the Play Store.')).toBeTruthy();
    await fireEvent.press(getByRole('button', { name: 'Open settings' })); // step 1 repeats the words in bold
    expect(mockController.openInstallSettings).toHaveBeenCalled();
    await fireEvent.press(getByText('Download in browser instead'));
    expect(mockController.openInBrowser).toHaveBeenCalledWith(info);
  });

  it('Ready to install: approved wording (no dash), the check line, Install and Not now', async () => {
    useUpdateFlow.getState().begin(info, 'ready');
    const { getByText } = await render(<UpdateSheet />);
    expect(getByText('Ready to install')).toBeTruthy();
    expect(
      getByText(
        'Android will ask you to confirm. CoinFlow closes while it updates. Your transactions and settings stay as they are. Open it again afterwards.',
      ),
    ).toBeTruthy();
    expect(getByText('File checked. It matches the published release.')).toBeTruthy();
    await fireEvent.press(getByText('Install'));
    expect(mockController.installNow).toHaveBeenCalled();
    await fireEvent.press(getByText('Not now'));
    expect(mockController.dismissUpdateSheet).toHaveBeenCalled();
  });

  it('while Android’s confirm screen is up, the sheet waits', async () => {
    useUpdateFlow.getState().begin(info, 'installing');
    const { getByText } = await render(<UpdateSheet />);
    expect(getByText('Installing…')).toBeTruthy();
    expect(getByText('Waiting for Android')).toBeTruthy();
  });
});

describe('errors', () => {
  it('a download error offers Try again and the browser', async () => {
    useUpdateFlow.getState().begin(info, 'downloading');
    useUpdateFlow.getState().setError('network');
    const { getByText } = await render(<UpdateSheet />);
    expect(getByText('The download didn’t finish')).toBeTruthy();
    await fireEvent.press(getByText('Try again'));
    expect(mockController.retry).toHaveBeenCalled();
    await fireEvent.press(getByText('Download in browser'));
    expect(mockController.openInBrowser).toHaveBeenCalledWith(info);
    await fireEvent.press(getByText('Close'));
    expect(mockController.dismissUpdateSheet).toHaveBeenCalled();
  });

  it('"signed differently" does not offer Try again — only the browser', async () => {
    useUpdateFlow.getState().begin(info, 'downloading');
    useUpdateFlow.getState().setError('signature');
    const { getByText, queryByText } = await render(<UpdateSheet />);
    expect(getByText('This copy can’t be updated')).toBeTruthy();
    expect(queryByText('Try again')).toBeNull();
    expect(getByText('Download in browser')).toBeTruthy();
  });

  it('"no checksum" does not offer Try again either — only the browser', async () => {
    useUpdateFlow.getState().begin(info, 'downloading');
    useUpdateFlow.getState().setError('checksum_missing');
    const { getByText, queryByText } = await render(<UpdateSheet />);
    expect(getByText('Can’t check this download')).toBeTruthy();
    expect(queryByText('Try again')).toBeNull();
    expect(getByText('Download in browser')).toBeTruthy();
  });
});

describe('closing', () => {
  it('registers its own close handler so back / swipe behave like Not now', async () => {
    useUpdateFlow.getState().begin(info, 'ready');
    await render(<UpdateSheet />);
    useSheetRegistry.getState().requestClose();
    expect(mockController.dismissUpdateSheet).toHaveBeenCalled();
  });
});
