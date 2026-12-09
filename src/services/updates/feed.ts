/**
 * The update feed (SPEC-implementation.md §47.1 D52 / D56): GitHub's "latest release" of this repository, nothing else.
 * Every address the app ever contacts for an update is built from these constants — a response cannot point it elsewhere.
 */

export const UPDATE_REPO = 'CKarthikeshwar/coinflow';
export const LATEST_RELEASE_URL = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
/** An asset address must start with this, so a tampered response cannot send the download to another host. */
export const ASSET_URL_PREFIX = `https://github.com/${UPDATE_REPO}/releases/download/`;
/** Last-resort page for "Download in browser" when no asset address is known. */
export const RELEASES_PAGE_URL = `https://github.com/${UPDATE_REPO}/releases/latest`;

export const APK_ASSET_NAME = 'coinflow.apk';
export const SHA256_ASSET_NAME = 'coinflow.apk.sha256';

/** What the newest release offers — the cached value of the `update.latest` setting. */
export type UpdateInfo = {
  /** e.g. `v2.2.0` */
  version: string;
  publishedAt: string | null;
  apkUrl: string;
  apkSize: number;
  /** `null` when the release has no checksum file — the in-app install is then not offered, only the browser. */
  sha256Url: string | null;
};

/** Why an update step failed; each maps to one plain sentence in the sheet. */
export type UpdateErrorKind =
  | 'network' // the download did not finish
  | 'size' // the file is not the size the release says
  | 'hash' // the file does not match the published checksum
  | 'checksum_missing' // no checksum published — browser route only
  | 'storage' // not enough space
  | 'signature' // Android refuses it: signed differently
  | 'install_failed'; // Android refused for another reason

export class UpdateError extends Error {
  readonly kind: UpdateErrorKind;
  constructor(kind: UpdateErrorKind, message?: string) {
    super(message ?? kind);
    this.name = 'UpdateError';
    this.kind = kind;
  }
}
