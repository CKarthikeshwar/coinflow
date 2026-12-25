/** CR-48 — the notification self-heal never posts for an imported statement's Review Queue items. */

import * as Notifications from 'expo-notifications';

import { listPending } from '@/db/repositories/suggestions';
import type { Suggestion } from '@/db/schema';

import { reconcileNotifications } from './reconcile';

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getPresentedNotificationsAsync: jest.fn(async () => []),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  dismissNotificationAsync: jest.fn(async () => undefined),
}));
jest.mock('@/db/repositories/suggestions', () => ({ listPending: jest.fn(), countNotifiablePending: jest.fn(() => 0) }));
jest.mock('@/db/repositories/account-rules', () => ({ getAccountRule: jest.fn(() => null) }));
jest.mock('./content', () => ({
  buildTxnNotification: (s: Suggestion) => ({ identifier: `sug:${s.id}`, title: 't', body: 'b', categoryIdentifier: 'c', data: {} }),
  suggestionAccountLabel: () => undefined,
}));

const sug = (id: string, smsSender: string) => ({ id, smsSender }) as unknown as Suggestion;

beforeEach(() => jest.clearAllMocks());

it('posts for a bank SMS suggestion but not for an imported one', async () => {
  (listPending as jest.Mock).mockReturnValue([sug('a', 'JD-CANBNK-S'), sug('b', 'import:phonepe:lq2x9a')]);
  await reconcileNotifications();
  const posted = (Notifications.scheduleNotificationAsync as jest.Mock).mock.calls.map((c) => c[0].identifier);
  expect(posted).toContain('sug:a');
  expect(posted).not.toContain('sug:b');
});
