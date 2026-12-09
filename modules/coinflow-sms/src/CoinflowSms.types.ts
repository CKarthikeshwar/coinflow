import type { PermissionResponse } from 'expo-modules-core';

export type { PermissionResponse };

/**
 * The native surface of `modules/coinflow-sms` (SPEC-implementation.md §17.6). Android-only —
 * on every other platform the JS layer short-circuits before touching this.
 */
export interface CoinflowSmsNativeModule {
  /** `true` on Android where the receiver + headless service are compiled in. */
  isSupported(): boolean;
  /**
   * Arms the SMS-store watcher job (CR-16). Idempotent; `false` if it could not be scheduled
   * (e.g. READ_SMS not granted yet).
   */
  armSmsStoreTrigger(): boolean;
  /** Current grant state for `RECEIVE_SMS` + `READ_SMS` (never prompts). */
  getPermissionsAsync(): Promise<PermissionResponse>;
  /** Prompt for `RECEIVE_SMS` + `READ_SMS`; resolves with the post-prompt state. */
  requestPermissionsAsync(): Promise<PermissionResponse>;
  /**
   * Read-only query against Android's shared SMS inbox for messages received at or after
   * `sinceEpochMs`, oldest first (§17.8, CR-10). Backs the reconciliation sweep that catches a
   * message another app's higher/equal-priority receiver swallowed before `SmsReceiver` ran.
   */
  getRecentInboxMessagesAsync(sinceEpochMs: number): Promise<InboxMessage[]>;
  /** Current grant state for `SEND_SMS` (never prompts). Optional, just-in-time (IMP-098). */
  getSendSmsPermissionAsync(): Promise<PermissionResponse>;
  /** Prompt for `SEND_SMS`; resolves with the post-prompt state. */
  requestSendSmsPermissionAsync(): Promise<PermissionResponse>;
  /**
   * Sends one SMS on the default SMS SIM and resolves with the system result (§42.3). `'failed'` also covers a
   * missing permission, an exception and the 30 s timeout — it never rejects.
   */
  sendSmsAsync(phone: string, text: string): Promise<SendSmsResult>;
  /**
   * Stores the widget snapshot JSON (SPEC-implementation.md §44.2) and asks every CoinFlow home-screen widget to
   * redraw. Returns false if it could not be stored. Never throws.
   */
  publishWidgetSnapshot(json: string): boolean;
  /** CR-44 (§47.5) — whether Android currently lets this app install packages ("Install unknown apps"). */
  canInstallPackages(): boolean;
  /** Opens Android's "Install unknown apps" page for this app. Returns false if it could not be opened. */
  openInstallPermissionSettings(): boolean;
  /** Streaming SHA-256 (lower-case hex) of a local file, or `null` if it cannot be read. */
  sha256FileAsync(path: string): Promise<string | null>;
  /**
   * Hands a downloaded APK to Android's `PackageInstaller` and resolves with the outcome once Android reports one
   * (the confirm screen is Android's own). Never rejects.
   */
  installApkAsync(path: string): Promise<InstallResult>;
}

/** What Android said about an install attempt (§47.5). `installed` is rarely seen — the app is replaced while it runs. */
export type InstallResult = 'installed' | 'cancelled' | 'signature' | 'storage' | 'failed';

/** What the system said about a send. `'sent'` is "accepted by the radio", not "delivered". */
export type SendSmsResult = 'sent' | 'failed';

/** One row read from `content://sms/inbox` (§17.8). */
export interface InboxMessage {
  sender: string;
  body: string;
  timestampMs: number;
}
