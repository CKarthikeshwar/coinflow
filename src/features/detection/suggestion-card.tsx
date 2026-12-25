/**
 * `SuggestionCard` — SPEC-UI-UX.md §3.6 / §6.3, SPEC-implementation.md §29.4. One lifted card
 * per pending Suggestion: payment-method icon tile + signed amount + neutral descriptor
 * (detected items have no note yet) + relative time + overflow → Dismiss; inline **Save**
 * only when `known`.
 *
 * Simplification vs. spec: the overflow interaction is a direct tap-to-dismiss icon button
 * rather than a swipe gesture — same functional outcome (removes the row), simpler to build
 * correctly right now. Noted in `SPEC/traceability.md`. Uses a plain `x` glyph, not `more-vertical`
 * — there's no menu behind it, just an immediate dismiss, so a "more options" dots icon would be
 * misleading (it looked like it should open something, tapping it just deleted the row).
 */

import { Pressable, StyleSheet, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import type { PaymentMethod, Suggestion } from '@/db/schema';
import { formatMoney } from '@/domain/format/money';
import { formatWhen } from '@/domain/format/when';

import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { Icon, type IconName } from '@/ui/icon';
import { ThemedText } from '@/ui/themed-text';

const METHOD_ICON: Record<PaymentMethod, IconName> = {
  upi: 'credit-card',
  card: 'credit-card',
  cash: 'banknote',
  bank_transfer: 'landmark',
  wallet: 'wallet',
};

const METHOD_DESCRIPTOR: Record<PaymentMethod, (direction: Suggestion['direction']) => string> = {
  upi: () => 'UPI payment',
  card: () => 'Card payment',
  cash: () => 'Cash payment',
  bank_transfer: (d) => (d === 'credit' ? 'Bank credit' : 'Bank transfer'),
  wallet: () => 'Wallet payment',
};

/** Debit → `− ₹…`, credit → `+ ₹…` (same convention as `TransactionCard`); no direction parsed → unsigned. */
function amountLabel(suggestion: Suggestion): string {
  if (suggestion.amountMinor === null) return '—';
  if (suggestion.direction === null) return formatMoney(suggestion.amountMinor, { sign: 'none' });
  return formatMoney(suggestion.direction === 'credit' ? suggestion.amountMinor : -suggestion.amountMinor);
}

function descriptorFor(suggestion: Suggestion): string {
  if (!suggestion.paymentMethod) return 'Transaction';
  return METHOD_DESCRIPTOR[suggestion.paymentMethod](suggestion.direction);
}

export type SuggestionCardProps = {
  suggestion: Suggestion;
  known: boolean;
  /** UI-109 — which of your accounts the SMS named ("HDFC ··672"); omitted when it named none. */
  accountName?: string;
  /** CR-48 — came from an imported statement: a small "Imported" chip before the label (UI-118). */
  imported?: boolean;
  onOpen: () => void;
  onSave?: () => void;
  onDismiss: () => void;
};

export function SuggestionCard({ suggestion, known, accountName, imported = false, onOpen, onSave, onDismiss }: SuggestionCardProps) {
  const iconName: IconName = suggestion.paymentMethod ? METHOD_ICON[suggestion.paymentMethod] : 'credit-card';

  return (
    <Card elevation="card" padding={Spacing.three} style={styles.card}>
      <Pressable style={styles.body} onPress={onOpen} accessibilityRole="button">
        <View style={styles.tile}>
          <Icon name={iconName} size={20} />
        </View>
        <View style={styles.textCol}>
          <ThemedText type="title">
            {amountLabel(suggestion)}
          </ThemedText>
          <View style={styles.labelRow}>
            {imported ? (
              <View style={styles.importedChip}>
                <ThemedText type="caption" themeColor="text2">
                  Imported
                </ThemedText>
              </View>
            ) : null}
            <ThemedText type="label" themeColor="text3" style={styles.labelText} numberOfLines={1}>
              {descriptorFor(suggestion)}
              {accountName ? ` · ${accountName}` : ''} · {formatWhen(suggestion.smsReceivedAt)}
            </ThemedText>
          </View>
        </View>
      </Pressable>
      <View style={styles.actions}>
        {known && onSave ? (
          <Button variant="ghost" onPress={onSave} style={styles.saveButton}>
            Save
          </Button>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          onPress={onDismiss}
          hitSlop={8}
          style={styles.overflow}
        >
          <Icon name="x" size={18} color="text3" />
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  tile: {
    width: 42,
    height: 42,
    borderRadius: Radius.iconTile,
    backgroundColor: Colors.dark.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: { flex: 1, gap: 2 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  labelText: { flexShrink: 1 },
  importedChip: { paddingHorizontal: 8, paddingVertical: 1, borderRadius: Radius.pill, backgroundColor: Colors.dark.surface3 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  saveButton: { paddingHorizontal: Spacing.three, minHeight: 36 },
  overflow: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});
