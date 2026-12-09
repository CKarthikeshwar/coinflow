import { clearUpdateCache, downloadUpdate, toPath, UpdateCancelled } from './download';
import { UpdateError, type UpdateInfo } from './feed';

const HASH = 'ab'.repeat(32);
const info: UpdateInfo = {
  version: 'v2.2.0',
  publishedAt: null,
  apkUrl: 'https://github.com/CKarthikeshwar/coinflow/releases/download/v2.2.0/coinflow.apk',
  apkSize: 1000,
  sha256Url: 'https://github.com/CKarthikeshwar/coinflow/releases/download/v2.2.0/coinflow.apk.sha256',
};

let mockFree = 10_000_000;
let mockStatus = 200;
let mockFileSize = 1000;
let mockNativeHash: string | null = HASH;
let mockDownloadThrows = false;
let mockDownloadUndefined = false;
const mockDelete = jest.fn(async () => undefined);
const mockCancel = jest.fn(async () => undefined);

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  getFreeDiskStorageAsync: async () => mockFree,
  deleteAsync: (...a: unknown[]) => (mockDelete as unknown as (...x: unknown[]) => Promise<void>)(...a),
  makeDirectoryAsync: async () => undefined,
  getInfoAsync: async () => ({ exists: true, size: mockFileSize }),
  createDownloadResumable: (
    _url: string,
    uri: string,
    _o: unknown,
    cb?: (p: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => void,
  ) => {
    return {
      downloadAsync: async () => {
        if (mockDownloadThrows) throw new Error('net');
        if (mockDownloadUndefined) return undefined;
        cb?.({ totalBytesWritten: 500, totalBytesExpectedToWrite: 1000 });
        return { status: mockStatus, uri };
      },
      cancelAsync: () => mockCancel(),
    };
  },
}));
jest.mock('./installer', () => ({ sha256File: async () => mockNativeHash }));

const mockFetch = jest.fn();
beforeEach(() => {
  mockFree = 10_000_000;
  mockStatus = 200;
  mockFileSize = 1000;
  mockNativeHash = HASH;
  mockDownloadThrows = false;
  mockDownloadUndefined = false;
  mockDelete.mockClear();
  mockCancel.mockClear();
  mockFetch.mockReset().mockResolvedValue({ ok: true, text: async () => `${HASH}  coinflow.apk\n` });
  (globalThis as { fetch: unknown }).fetch = mockFetch;
});

const run = () => downloadUpdate(info, jest.fn());

describe('downloadUpdate (D56)', () => {
  it('downloads, checks size and checksum, and returns the plain path', async () => {
    const onProgress = jest.fn();
    const path = await downloadUpdate(info, onProgress).promise;
    expect(path).toBe('/cache/updates/coinflow-v2.2.0.apk');
    expect(onProgress).toHaveBeenCalledWith(500, 1000);
  });

  it('refuses an in-app install when the release has no checksum', async () => {
    await expect(downloadUpdate({ ...info, sha256Url: null }, jest.fn()).promise).rejects.toMatchObject({ kind: 'checksum_missing' });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('refuses when the published checksum cannot be read', async () => {
    mockFetch.mockResolvedValue({ ok: true, text: async () => 'not a hash' });
    await expect(run().promise).rejects.toMatchObject({ kind: 'checksum_missing' });
  });

  it('stops early when there is not enough space', async () => {
    mockFree = 1500;
    await expect(run().promise).rejects.toMatchObject({ kind: 'storage' });
  });

  it('maps a network failure and a bad HTTP status to "network"', async () => {
    mockDownloadThrows = true;
    await expect(run().promise).rejects.toMatchObject({ kind: 'network' });
    mockDownloadThrows = false;
    mockStatus = 404;
    await expect(run().promise).rejects.toMatchObject({ kind: 'network' });
  });

  it('rejects a file whose size differs from the release (truncated download) and deletes it', async () => {
    mockFileSize = 400;
    await expect(run().promise).rejects.toMatchObject({ kind: 'size' });
    expect(mockDelete).toHaveBeenCalled();
  });

  it('rejects a file whose checksum differs (flipped byte) and deletes it', async () => {
    mockNativeHash = 'cd'.repeat(32);
    await expect(run().promise).rejects.toBeInstanceOf(UpdateError);
    await expect(run().promise).rejects.toMatchObject({ kind: 'hash' });
    expect(mockDelete).toHaveBeenCalled();
  });

  it('rejects when the file cannot be hashed', async () => {
    mockNativeHash = null;
    await expect(run().promise).rejects.toMatchObject({ kind: 'hash' });
  });

  it('cancel stops the task and rejects with UpdateCancelled', async () => {
    mockDownloadUndefined = true;
    const h = run();
    await h.cancel();
    await expect(h.promise).rejects.toBeInstanceOf(UpdateCancelled);
  });
});

describe('helpers', () => {
  it('toPath strips file:// and decodes', () => {
    expect(toPath('file:///a%20b/c.apk')).toBe('/a b/c.apk');
    expect(toPath('/x/y.apk')).toBe('/x/y.apk');
  });
  it('clearUpdateCache never throws', async () => {
    mockDelete.mockRejectedValueOnce(new Error('gone'));
    await expect(clearUpdateCache()).resolves.toBeUndefined();
  });
});
