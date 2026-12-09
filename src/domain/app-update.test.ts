import {
  AUTO_CHECK_INTERVAL_MS,
  SNOOZE_MS,
  compareVersions,
  decidePrompt,
  formatMegabytes,
  isAutoCheckDue,
  isNewer,
  parseSha256,
  parseVersion,
  settingsStatus,
} from './app-update';

describe('parseVersion', () => {
  it('reads v-prefixed and bare versions', () => {
    expect(parseVersion('v2.2.0')).toEqual([2, 2, 0]);
    expect(parseVersion('2.10.3')).toEqual([2, 10, 3]);
    expect(parseVersion(' v1.0.1 ')).toEqual([1, 0, 1]);
  });
  it('rejects pre-releases, suffixes, short forms and junk', () => {
    for (const bad of ['v2.2.0-beta', '2.2', 'v2.2.0.1', 'latest', '', 'v2.x.0', null, undefined]) {
      expect(parseVersion(bad as string)).toBeNull();
    }
  });
});

describe('compareVersions / isNewer', () => {
  it('compares numerically per part', () => {
    expect(compareVersions([2, 10, 0], [2, 9, 0])).toBeGreaterThan(0);
    expect(compareVersions([2, 1, 0], [2, 1, 0])).toBe(0);
    expect(compareVersions([1, 9, 9], [2, 0, 0])).toBeLessThan(0);
  });
  it('is only true for a strictly newer version', () => {
    expect(isNewer('v2.2.0', '2.1.0')).toBe(true);
    expect(isNewer('v2.1.0', '2.1.0')).toBe(false);
    expect(isNewer('v2.0.0', '2.1.0')).toBe(false); // never a downgrade
    expect(isNewer('v2.2.0-beta', '2.1.0')).toBe(false);
    expect(isNewer(null, '2.1.0')).toBe(false);
  });
});

describe('decidePrompt (D55)', () => {
  const base = {
    installed: '2.1.0',
    latest: 'v2.2.0',
    autoCheck: true,
    manual: false,
    skippedVersion: null,
    snoozedVersion: null,
    snoozeUntil: null,
    now: 1_000_000,
  };
  it('shows a newer version', () => {
    expect(decidePrompt(base)).toBe('show');
  });
  it('shows nothing when up to date or older', () => {
    expect(decidePrompt({ ...base, latest: 'v2.1.0' })).toBe('none');
    expect(decidePrompt({ ...base, latest: 'v2.0.0' })).toBe('none');
    expect(decidePrompt({ ...base, latest: null })).toBe('none');
  });
  it('automatic: silent when the switch is off', () => {
    expect(decidePrompt({ ...base, autoCheck: false })).toBe('none');
  });
  it('automatic: a skipped version stays quiet, a newer one does not', () => {
    expect(decidePrompt({ ...base, skippedVersion: 'v2.2.0' })).toBe('none');
    expect(decidePrompt({ ...base, latest: 'v2.3.0', skippedVersion: 'v2.2.0' })).toBe('show');
  });
  it('automatic: remind-later holds that version for 24 h only', () => {
    const snooze = { snoozedVersion: 'v2.2.0', snoozeUntil: base.now + SNOOZE_MS };
    expect(decidePrompt({ ...base, ...snooze })).toBe('none');
    expect(decidePrompt({ ...base, ...snooze, now: base.now + SNOOZE_MS })).toBe('show');
    expect(decidePrompt({ ...base, latest: 'v2.3.0', ...snooze })).toBe('show'); // another version
  });
  it('manual ignores the switch, skip and snooze', () => {
    expect(
      decidePrompt({ ...base, manual: true, autoCheck: false, skippedVersion: 'v2.2.0', snoozedVersion: 'v2.2.0', snoozeUntil: base.now + SNOOZE_MS }),
    ).toBe('show');
    expect(decidePrompt({ ...base, manual: true, latest: 'v2.1.0' })).toBe('none');
  });
});

describe('isAutoCheckDue', () => {
  it('is due with no history, after 24 h, or when the clock went backwards', () => {
    expect(isAutoCheckDue(null, 5)).toBe(true);
    expect(isAutoCheckDue(1000, 1000 + AUTO_CHECK_INTERVAL_MS)).toBe(true);
    expect(isAutoCheckDue(5000, 1000)).toBe(true);
  });
  it('is not due inside the interval', () => {
    expect(isAutoCheckDue(1000, 1000 + AUTO_CHECK_INTERVAL_MS - 1)).toBe(false);
  });
});

describe('settingsStatus (UI-112)', () => {
  const base = { installed: '2.1.0', latest: 'v2.2.0', skippedVersion: null, checkFailed: false };
  it('maps the four states', () => {
    expect(settingsStatus({ ...base, latest: 'v2.1.0' })).toBe('up_to_date');
    expect(settingsStatus({ ...base, latest: null })).toBe('up_to_date');
    expect(settingsStatus(base)).toBe('available');
    expect(settingsStatus({ ...base, skippedVersion: 'v2.2.0' })).toBe('skipped');
    expect(settingsStatus({ ...base, checkFailed: true })).toBe('error');
  });
  it('a skip of an older version does not mark a newer one skipped', () => {
    expect(settingsStatus({ ...base, latest: 'v2.3.0', skippedVersion: 'v2.2.0' })).toBe('available');
  });
});

describe('parseSha256', () => {
  const hash = 'a'.repeat(63) + 'B';
  it('reads a sha256sum line and lower-cases it', () => {
    expect(parseSha256(`${hash}  coinflow.apk\n`)).toBe('a'.repeat(63) + 'b');
  });
  it('returns null when there is no 64-hex token', () => {
    expect(parseSha256('nope')).toBeNull();
    expect(parseSha256('abc123')).toBeNull();
  });
});

describe('formatMegabytes', () => {
  it('formats sizes', () => {
    expect(formatMegabytes(45_126_790)).toBe('43 MB');
    expect(formatMegabytes(3 * 1024 * 1024)).toBe('3 MB');
    expect(formatMegabytes(1.5 * 1024 * 1024)).toBe('1.5 MB');
    expect(formatMegabytes(0)).toBe('—');
  });
});
