/**
 * FILE PURPOSE
 * ------------
 * The one sheet "Import a statement" needs (SPEC-UI-UX.md §6.27): **Which account is this?** (UI-115) when the
 * statement's last four digits do not point at exactly one of the user's accounts, and **That doesn't look like a
 * PhonePe statement** when the picked file is something else.
 *
 * WHERE IT FITS
 * -------------
 * Opened by `services/statement-import/controller.ts` through the sheet registry
 * (`open('importStatement', { kind: 'account' | 'wrongFile', found? })`) and rendered by `SheetHost`.
 *
 * IMPORTANT
 * ---------
 * Choosing an account only decides where the imported rows will be attributed; nothing is saved until the preview's
 * button is pressed. The choice is remembered for those digits.
 */

import { BottomSheetView } from '@gorhom/bottom-sheet';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { useAccounts } from '@/db/repositories/accounts';
import { accountName } from '@/features/accounts/account-label';
import { chooseAccount, createAccountFor, startImport } from '@/services/statement-import';
import { useSheetRegistry } from '@/stores/sheet-registry';
import { useImportFlow } from '@/stores/statement-import-flow';

import { Button } from '@/ui/button';
import { Icon } from '@/ui/icon';
import { ThemedText } from '@/ui/themed-text';

export function ImportStatementSheet() {
  const params = useSheetRegistry((s) => s.params) as { kind?: 'account' | 'wrongFile'; found?: string };
  useEffect(() => {
    useSheetRegistry.getState().setOnRequestClose(() => {
      useSheetRegistry.getState().close();
      // backing out of the account question abandons this import
      if (params.kind === 'account') useImportFlow.getState().reset();
    });
    return () => useSheetRegistry.getState().setOnRequestClose(null);
  }, [params.kind]);

  return params.kind === 'wrongFile' ? <WrongFile found={params.found ?? ''} /> : <WhichAccount />;
}

function WrongFile({ found }: { found: string }) {
  return (
    <BottomSheetView style={styles.root}>
      <ThemedText type="title">That doesn’t look like a PhonePe statement</ThemedText>
      <ThemedText type="body" themeColor="text2">
        We expected columns named Date, Time, Transaction Details and Amount
        {found ? `, and found “${found}”` : ''}. Nothing was added.
      </ThemedText>
      <ThemedText type="body" themeColor="text2">
        In PhonePe: History › Download Statement › CSV.
      </ThemedText>
      <View style={styles.actions}>
        <Button
          onPress={() => {
            useSheetRegistry.getState().close();
            void startImport();
          }}>
          Choose another file
        </Button>
        <Button variant="ghost" onPress={() => useSheetRegistry.getState().close()}>
          Cancel
        </Button>
      </View>
    </BottomSheetView>
  );
}

function WhichAccount() {
  const last4 = useImportFlow((s) => s.askLast4[0]);
  const accounts = useAccounts().data.filter((a) => a.kind !== 'cash' && !a.archivedAt);
  const [picked, setPicked] = useState<string | null>(null);
  if (!last4) return <BottomSheetView style={styles.root}>{null}</BottomSheetView>;
  const chosen = picked ?? accounts.find((a) => a.last4 === last4)?.id ?? null;

  return (
    <BottomSheetView style={styles.root}>
      <ThemedText type="title">Which account is this?</ThemedText>
      <ThemedText type="body" themeColor="text2">
        The file says <ThemedText type="label">XX{last4}</ThemedText>. Pick the account it belongs to. We’ll remember it.
      </ThemedText>
      <View style={styles.list}>
        {accounts.map((a) => {
          const on = a.id === chosen;
          return (
            <Pressable
              key={a.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => setPicked(a.id)}
              style={styles.row}>
              <View style={styles.tile}>
                <Icon name={a.kind === 'credit_card' ? 'credit-card' : a.kind === 'wallet' ? 'wallet' : 'landmark'} size={19} />
              </View>
              <View style={styles.rowText}>
                <ThemedText type="label">{a.bankName ?? a.nickname}</ThemedText>
                {a.last4 ? (
                  <ThemedText type="caption" themeColor="text3">
                    ··{a.last4}
                  </ThemedText>
                ) : (
                  <ThemedText type="caption" themeColor="text3">
                    {accountName(a)}
                  </ThemedText>
                )}
              </View>
              <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
            </Pressable>
          );
        })}
      </View>
      <Pressable accessibilityRole="button" onPress={() => void createAccountFor(last4)} style={styles.create}>
        <ThemedText type="label" themeColor="text2" style={styles.createText}>
          Create account “XX{last4}”
        </ThemedText>
      </Pressable>
      <View style={styles.actions}>
        <Button variant={chosen ? 'primary' : 'disabled'} onPress={() => chosen && void chooseAccount(last4, chosen)}>
          Continue
        </Button>
      </View>
    </BottomSheetView>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two, paddingBottom: Spacing.four, gap: Spacing.two },
  actions: { gap: Spacing.two, marginTop: Spacing.two },
  list: { borderRadius: Radius.control, backgroundColor: Colors.dark.surface2, overflow: 'hidden', marginTop: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: 10, paddingHorizontal: Spacing.three },
  tile: { width: 38, height: 38, borderRadius: 12, backgroundColor: Colors.dark.surface3, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: Colors.dark.text3, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: Colors.dark.text, backgroundColor: Colors.dark.text },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.dark.bg },
  create: { alignSelf: 'center', paddingVertical: Spacing.two },
  createText: { textDecorationLine: 'underline' },
});
