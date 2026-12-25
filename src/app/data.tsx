/**
 * FILE PURPOSE
 * ------------
 * Settings › Data — the two ways a user can export their data (JSON backup, CSV of
 * transactions, both via the OS share sheet) and the "Clear all data" danger-zone action (a
 * two-step dialog requiring the user to type CONFIRM, then `clearAllData()`
 * (`src/db/maintenance.ts`) wipes everything).
 *
 * IMPORTANT
 * ---------
 * There's no explicit "now redirect to onboarding" code in this screen after Clear all data
 * runs. `clearAllData()` already drops every `app_setting` row including `onboardingDone`, so
 * the *next* time `<MigrationGate>`/`RootNavigator` evaluates that setting (which happens live,
 * via `useSetting`), it naturally routes to onboarding on its own — this screen just shows a
 * success state and pops back, relying on that existing live-read mechanism rather than
 * duplicating a redirect here.
 */

import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { clearAllData } from '@/db/maintenance';
import { setSetting, useSetting } from '@/db/repositories/settings';
import { armCrashReporting } from '@/services/crash';

import { sendDiagnostics } from '@/features/settings/diagnostics';
import { startImport } from '@/services/statement-import';
import { exportCsv, exportJson } from '@/features/settings/export';
import { Button } from '@/ui/button';
import { SelectorRow } from '@/ui/selector-row';
import { ConfirmDialog } from '@/ui/confirm-dialog';
import { ThemedText } from '@/ui/themed-text';
import { TopBar } from '@/ui/top-bar';

export default function DataScreen() {
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [exportError, setExportError] = useState<'json' | 'csv' | 'diagnostics' | null>(null);
  const [cleared, setCleared] = useState(false);
  const crashReporting = useSetting<boolean>('crashReportingEnabled');
  const crashReportingOn = crashReporting.value ?? false;

  const handleCrashReportingToggle = (next: boolean) => {
    setSetting('crashReportingEnabled', next);
    armCrashReporting(next);
  };

  const handleExport = async (kind: 'json' | 'csv' | 'diagnostics') => {
    setExportError(null);
    try {
      if (kind === 'json') await exportJson();
      else if (kind === 'csv') await exportCsv();
      else await sendDiagnostics();
    } catch {
      // E17/E21 — a retry toast with nothing partially shared; the share sheet itself owns any
      // partial-share state, this screen only needs to say it didn't go through.
      setExportError(kind);
    }
  };

  const handleClear = () => {
    setConfirmingClear(false);
    clearAllData();
    setCleared(true);
  };

  return (
    <SafeAreaView style={styles.screen}>
      <TopBar title="Data" onBack={() => router.back()} />
      <View style={styles.body}>
        <ThemedText type="label" themeColor="text3" style={styles.sectionLabel}>
          Export
        </ThemedText>
        <View style={styles.actions}>
          <Button variant="ghost" onPress={() => handleExport('json')} style={styles.exportButton}>
            Export JSON
          </Button>
          <Button variant="ghost" onPress={() => handleExport('csv')} style={styles.exportButton}>
            Export CSV
          </Button>
        </View>
        {exportError ? (
          <ThemedText type="caption" themeColor="text" style={styles.error}>
            Couldn&apos;t export — nothing was shared. Try again.
          </ThemedText>
        ) : null}

        <ThemedText type="label" themeColor="text3" style={styles.sectionLabel}>
          Import
        </ThemedText>
        <View style={styles.importRow}>
          <SelectorRow icon="arrow-down-to-line" label="Import a statement" value="CSV file" onPress={() => void startImport()} />
        </View>
        <ThemedText type="caption" themeColor="text3" style={styles.diagnosticsCopy}>
          Adds payments that SMS missed. You review them first.
        </ThemedText>

        <ThemedText type="label" themeColor="text3" style={styles.sectionLabel}>
          Diagnostics
        </ThemedText>
        <ThemedText type="caption" themeColor="text3" style={styles.diagnosticsCopy}>
          Device info, permissions and recent app activity. No messages or amounts. Send it when
          reporting a bug.
        </ThemedText>
        <Button variant="ghost" onPress={() => handleExport('diagnostics')} style={styles.clearButton}>
          Send diagnostics
        </Button>

        <ThemedText type="label" themeColor="text3" style={styles.sectionLabel}>
          Crash reporting
        </ThemedText>
        <View style={styles.crashRow}>
          <ThemedText type="caption" themeColor="text3" style={styles.crashCopy}>
            Send anonymous crash reports (stack traces only — never your transactions or
            messages).
          </ThemedText>
          <Switch
            value={crashReportingOn}
            onValueChange={handleCrashReportingToggle}
            trackColor={{ false: Colors.dark.surface3, true: Colors.dark.text }}
            thumbColor={Colors.dark.bg}
          />
        </View>

        <ThemedText type="label" themeColor="text3" style={styles.sectionLabel}>
          Danger zone
        </ThemedText>
        {cleared ? (
          <ThemedText type="body" themeColor="text2" style={styles.clearedNote}>
            All data cleared. Restart CoinFlow to set it up again.
          </ThemedText>
        ) : (
          <Button variant="ghost" onPress={() => setConfirmingClear(true)} style={styles.clearButton}>
            Clear all data
          </Button>
        )}
      </View>

      <ConfirmDialog
        visible={confirmingClear}
        glyph="trash-2"
        title="Clear all data?"
        body="Every transaction, category, and learned rule is deleted for good. Type CONFIRM to continue."
        confirmLabel="Clear everything"
        twoStep
        onConfirm={handleClear}
        onCancel={() => setConfirmingClear(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, paddingHorizontal: Spacing.three },
  sectionLabel: { paddingTop: Spacing.three, paddingBottom: Spacing.one },
  actions: { flexDirection: 'row', gap: Spacing.two },
  exportButton: { flex: 1 },
  error: { paddingTop: Spacing.two },
  diagnosticsCopy: { paddingBottom: Spacing.two },
  importRow: { borderRadius: Radius.control, backgroundColor: Colors.dark.surface2, overflow: 'hidden', marginBottom: Spacing.two },
  crashRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  crashCopy: { flex: 1 },
  clearButton: {},
  clearedNote: { paddingTop: Spacing.one },
});
