import { useUpdateFlow } from '@/stores/update-flow';

import { checkForUpdate, parseRelease } from './check';
import { ASSET_URL_PREFIX, LATEST_RELEASE_URL } from './feed';

const mockStore = new Map<string, unknown>();
let mockInstalled = '2.1.0';
jest.mock('@/db/repositories/settings', () => ({
  getSetting: (key: string, fallback: unknown) => (mockStore.has(key) ? mockStore.get(key) : fallback),
  setSetting: (key: string, value: unknown) => mockStore.set(key, value),
}));
jest.mock('./installed-version', () => ({ getInstalledVersion: () => mockInstalled }));

const APK = `${ASSET_URL_PREFIX}v2.2.0/coinflow.apk`;
const SHA = `${ASSET_URL_PREFIX}v2.2.0/coinflow.apk.sha256`;
const release = (over: Record<string, unknown> = {}) => ({
  tag_name: 'v2.2.0',
  draft: false,
  prerelease: false,
  published_at: '2026-11-02T10:00:00Z',
  assets: [
    { name: 'coinflow.apk', size: 45_000_000, browser_download_url: APK },
    { name: 'coinflow.apk.sha256', size: 90, browser_download_url: SHA },
  ],
  ...over,
});

const mockFetch = jest.fn();
beforeEach(() => {
  mockStore.clear();
  mockInstalled = '2.1.0';
  mockFetch.mockReset();
  (globalThis as { fetch: unknown }).fetch = mockFetch;
  useUpdateFlow.getState().reset();
  useUpdateFlow.setState({ checking: false, checkFailed: false });
});
const ok = (json: unknown) => mockFetch.mockResolvedValue({ ok: true, json: async () => json });

describe('parseRelease', () => {
  it('reads a stable release with both assets', () => {
    expect(parseRelease(release())).toEqual({
      version: 'v2.2.0',
      publishedAt: '2026-11-02T10:00:00Z',
      apkUrl: APK,
      apkSize: 45_000_000,
      sha256Url: SHA,
    });
  });
  it('keeps the release but no checksum address when there is no checksum file', () => {
    const r = release({ assets: [{ name: 'coinflow.apk', size: 10, browser_download_url: APK }] });
    expect(parseRelease(r)?.sha256Url).toBeNull();
  });
  it('rejects drafts, pre-releases, bad tags, a missing apk and non-GitHub-release addresses', () => {
    expect(parseRelease(release({ draft: true }))).toBeNull();
    expect(parseRelease(release({ prerelease: true }))).toBeNull();
    expect(parseRelease(release({ tag_name: 'v2.2.0-beta' }))).toBeNull();
    expect(parseRelease(release({ assets: [] }))).toBeNull();
    expect(
      parseRelease(release({ assets: [{ name: 'coinflow.apk', size: 10, browser_download_url: 'https://evil.example/coinflow.apk' }] })),
    ).toBeNull();
    expect(parseRelease(release({ assets: [{ name: 'coinflow.apk', size: 0, browser_download_url: APK }] }))).toBeNull();
    expect(parseRelease(null)).toBeNull();
    expect(parseRelease('nope')).toBeNull();
  });
  it('drops a checksum address that is not under the release prefix', () => {
    const r = release({
      assets: [
        { name: 'coinflow.apk', size: 10, browser_download_url: APK },
        { name: 'coinflow.apk.sha256', size: 90, browser_download_url: 'https://evil.example/x' },
      ],
    });
    expect(parseRelease(r)?.sha256Url).toBeNull();
  });
});

describe('checkForUpdate', () => {
  it('makes exactly one plain GET to the latest-release address — nothing identifying (D57)', async () => {
    ok(release());
    await checkForUpdate({ manual: false });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(LATEST_RELEASE_URL);
    expect(Object.keys(init).sort()).toEqual(['headers', 'signal']); // no method override, no body, no credentials
    expect(init.headers).toEqual({ Accept: 'application/vnd.github+json' });
  });

  it('reports a newer version and says the automatic prompt should show', async () => {
    ok(release());
    const out = await checkForUpdate({ manual: false, now: 5000 });
    expect(out).toMatchObject({ kind: 'available', prompt: true, info: { version: 'v2.2.0' } });
    expect(mockStore.get('update.lastCheckedAt')).toBe(5000);
    expect(mockStore.get('update.latest')).toMatchObject({ version: 'v2.2.0' });
  });

  it('says up to date for the same or an older release', async () => {
    ok(release({ tag_name: 'v2.1.0' }));
    expect(await checkForUpdate({ manual: false })).toEqual({ kind: 'up_to_date' });
    ok(release({ tag_name: 'v2.0.0' }));
    expect(await checkForUpdate({ manual: false })).toEqual({ kind: 'up_to_date' });
  });

  it('an automatic check does not prompt for a skipped or snoozed version, a manual one does', async () => {
    ok(release());
    mockStore.set('update.skippedVersion', 'v2.2.0');
    expect(await checkForUpdate({ manual: false })).toMatchObject({ kind: 'available', prompt: false });
    expect(await checkForUpdate({ manual: true })).toMatchObject({ kind: 'available', prompt: true });
    mockStore.delete('update.skippedVersion');
    mockStore.set('update.snoozedVersion', 'v2.2.0');
    mockStore.set('update.snoozeUntil', Date.now() + 60_000);
    expect(await checkForUpdate({ manual: false })).toMatchObject({ prompt: false });
  });

  it('respects the switch', async () => {
    ok(release());
    mockStore.set('update.autoCheck', false);
    expect(await checkForUpdate({ manual: false })).toMatchObject({ kind: 'available', prompt: false });
  });

  it('a failed automatic check is silent; a failed manual check flags the page', async () => {
    mockFetch.mockRejectedValue(new Error('offline'));
    expect(await checkForUpdate({ manual: false })).toEqual({ kind: 'error' });
    expect(useUpdateFlow.getState().checkFailed).toBe(false);
    expect(await checkForUpdate({ manual: true })).toEqual({ kind: 'error' });
    expect(useUpdateFlow.getState().checkFailed).toBe(true);
    expect(useUpdateFlow.getState().checking).toBe(false);
  });

  it('treats a rate-limit / server error as an error and a later good check clears it', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    expect(await checkForUpdate({ manual: true })).toEqual({ kind: 'error' });
    ok(release({ tag_name: 'v2.1.0' }));
    await checkForUpdate({ manual: true });
    expect(useUpdateFlow.getState().checkFailed).toBe(false);
  });
});
