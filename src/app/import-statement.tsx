/**
 * FILE PURPOSE
 * ------------
 * Import preview (SPEC-UI-UX.md §6.27, UI-116): what a statement file would add, before anything is saved.
 * Shows the file, a date range (Whole file / Custom), three tabs — **New** (will be added, ticked), **Recorded**
 * (already in Transactions or the Review Queue, left alone) and **Maybe** (same amount 3 to 30 minutes apart,
 * unticked) — and one button, **Add N to Review Queue**.
 *
 * WHERE IT FITS
 * -------------
 * Reached from `services/statement-import/controller.ts` (`startImport` → `showPreview`). All state is in
 * `stores/statement-import-flow.ts`; the button calls `confirmImport`, which writes the rows and returns to Data
 * with a snackbar. Backing out writes nothing.
 */

import { format, isToday, isYesterday } from 'date-fns';
import { useEffect } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { accountName } from '@/features/accounts/account-label';
import { useAccount } from '@/db/repositories/accounts';
import { formatMoney } from '@/domain/format/money';
import type { PoolEntry, ResolvedRow } from '@/domain/statement/types';
import { confirmImport, leaveImport, setRangeMode, shiftRange } from '@/services/statement-import';
import { chosenIndexes, useImportFlow, type ImportTab } from '@/stores/statement-import-flow';

import { Button } from '@/ui/button';
import { Icon } from '@/ui/icon';
import { SegmentedControl } from '@/ui/segmented-control';
import { ThemedText } from '@/ui/themed-text';
import { TopBar } from '@/ui/top-bar';

const dayLabel = (ms: number) => (isToday(ms) ? 'Today' : isYesterday(ms) ? 'Yesterday' : format(ms, 'd MMM'));
const clock = (ms: number) => format(ms, 'h:mm a').toLowerCase();
const whenLabel = (ms: number) => `${dayLabel(ms)}, ${clock(ms)}`;

function foundWhere(entry: PoolEntry): string {
  if (entry.id.startsWith('import-')) return 'Imported before';
  return `${entry.kind === 'transaction' ? 'In Transactions' : 'In Review Queue'} at ${clock(entry.occurredAt)}`;
}

type Line = { row: ResolvedRow; meta: string; ticked: boolean | null; onToggle?: () => void };

function ImportRow({ line }: { line: Line }) {
  const { row, meta, ticked, onToggle } = line;
  const credit = row.direction === 'credit';
  const amount = formatMoney(credit ? row.amountMinor : -row.amountMinor);
  const body = (
    <>
      {ticked !== null ? (
        <View style={[styles.check, ticked && styles.checkOn]}>{ticked ? <Icon name="check" size={15} color="bg" /> : null}</View>
      ) : null}
      <View style={[styles.tile, credit && styles.tileIn]}>
        <Icon name={credit ? 'arrow-down-left' : 'arrow-up-right'} size={19} color={credit ? 'bg' : 'text'} />
      </View>
      <View style={styles.text}>
        <ThemedText type="label" numberOfLines={1}>
          {row.payee ?? 'No name'}
        </ThemedText>
        <ThemedText type="caption" themeColor="text3" numberOfLines={1}>
          {meta}
        </ThemedText>
      </View>
      <ThemedText type="label">{amount}</ThemedText>
    </>
  );
  return onToggle ? (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: !!ticked }} onPress={onToggle} style={styles.row}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.row}>{body}</View>
  );
}

export default function ImportStatementScreen() {
  const preview = useImportFlow((s) => s.preview);
  const tab = useImportFlow((s) => s.tab);
  const unticked = useImportFlow((s) => s.unticked);
  const tickedMaybe = useImportFlow((s) => s.tickedMaybe);
  const rangeMode = useImportFlow((s) => s.rangeMode);
  const range = useImportFlow((s) => s.range);
  const accountMap = useImportFlow((s) => s.accountMap);
  const account = useAccount(Object.values(accountMap)[0]);

  // opened without a file (e.g. after a cold start of a restored screen) → nothing to show
  useEffect(() => {
    if (!useImportFlow.getState().preview) leaveImport();
  }, []);
  if (!preview) return <SafeAreaView style={styles.screen} />;

  const { fresh, already, maybe } = preview.classified;
  const chosen = chosenIndexes().size;
  const accountLabel = account.data?.[0] ? accountName(account.data[0]) : null;
  const total = preview.rows.length;

  const lines: Line[] =
    tab === 'fresh'
      ? fresh.map((row) => ({
          row,
          meta: whenLabel(row.occurredAt),
          ticked: !unticked.has(row.index),
          onToggle: () => useImportFlow.getState().toggleFresh(row.index),
        }))
      : tab === 'maybe'
        ? maybe.map(({ row, near }) => ({
            row,
            meta: `${clock(row.occurredAt)}, near ${formatMoney(near.amountMinor, { sign: 'none' })} at ${clock(near.occurredAt)}`,
            ticked: tickedMaybe.has(row.index),
            onToggle: () => useImportFlow.getState().toggleMaybe(row.index),
          }))
        : already.map(({ row, entry }) => ({ row, meta: foundWhere(entry), ticked: null }));

  const allTicked = tab === 'fresh' ? unticked.size === 0 : maybe.every((m) => tickedMaybe.has(m.row.index));
  const toggleAll = () => {
    const f = useImportFlow.getState();
    if (tab === 'fresh') f.set({ unticked: allTicked ? new Set(fresh.map((r) => r.index)) : new Set() });
    else f.set({ tickedMaybe: allTicked ? new Set() : new Set(maybe.map((m) => m.row.index)) });
  };

  const tabOptions = [
    { value: 'fresh' as const, label: `${fresh.length} New` },
    { value: 'already' as const, label: `${already.length} Recorded` },
    { value: 'maybe' as const, label: `${maybe.length} Maybe` },
  ];

  const emptyTitle =
    tab === 'fresh' && already.length > 0 && maybe.length === 0
      ? 'Everything here is already recorded'
      : tab === 'fresh'
        ? 'Nothing new here'
        : tab === 'already'
          ? 'Nothing recorded yet'
          : 'Nothing close to review';
  const emptyBody =
    tab === 'fresh'
      ? 'You’ve imported this statement before, or every payment in it was caught from SMS.'
      : tab === 'already'
        ? 'None of these payments are in Transactions or the Review Queue.'
        : 'No payment is within 30 minutes of one you already have.';

  return (
    <SafeAreaView style={styles.screen}>
      <TopBar title="Import preview" onBack={leaveImport} />
      <FlatList
        data={lines}
        keyExtractor={(l) => String(l.row.index)}
        renderItem={({ item }) => <ImportRow line={item} />}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.file}>
              <Icon name="file-text" size={18} color="text2" />
              <View style={styles.text}>
                <ThemedText type="label">PhonePe statement</ThemedText>
                <ThemedText type="caption" themeColor="text2">
                  {total} payments from {format(preview.fileFrom, 'd MMM')} to {format(preview.fileTo, 'd MMM yyyy')}
                </ThemedText>
                {accountLabel ? (
                  <ThemedText type="caption" themeColor="text2">
                    {accountLabel}
                  </ThemedText>
                ) : null}
              </View>
            </View>

            <View style={styles.rangeRow}>
              <ThemedText type="label" themeColor="text2">
                Dates
              </ThemedText>
              <View style={styles.rangeControl}>
                <SegmentedControl
                  options={[
                    { value: 'whole', label: 'Whole file' },
                    { value: 'custom', label: 'Custom' },
                  ]}
                  value={rangeMode}
                  onChange={(v) => void setRangeMode(v)}
                />
              </View>
            </View>
            {rangeMode === 'custom' && range ? (
              <View style={styles.custom}>
                {(['from', 'to'] as const).map((end) => (
                  <View key={end} style={styles.customRow}>
                    <ThemedText type="body" themeColor="text2" style={styles.customLabel}>
                      {end === 'from' ? 'From' : 'To'}
                    </ThemedText>
                    <ThemedText type="label" style={styles.customDate}>
                      {format(range[end], 'd MMM yyyy')}
                    </ThemedText>
                    {([-1, 1] as const).map((d) => (
                      <Pressable
                        key={d}
                        accessibilityRole="button"
                        accessibilityLabel={`${end === 'from' ? 'Start' : 'End'} date, ${d < 0 ? 'one day earlier' : 'one day later'}`}
                        onPress={() => void shiftRange(end, d)}
                        style={styles.stepBtn}>
                        <ThemedText type="title">{d < 0 ? '−' : '+'}</ThemedText>
                      </Pressable>
                    ))}
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.tabs}>
              <SegmentedControl options={tabOptions} value={tab} onChange={(v: ImportTab) => useImportFlow.getState().set({ tab: v })} />
            </View>

            {tab === 'maybe' && maybe.length > 0 ? (
              <ThemedText type="caption" themeColor="text2" style={styles.note}>
                Same amount and direction as something you already have, but the times are 3 to 30 minutes apart. Tick the ones that are really new.
              </ThemedText>
            ) : null}
            {tab !== 'already' && lines.length > 0 ? (
              <View style={styles.headRow}>
                <ThemedText type="label" themeColor="text2">
                  {tab === 'fresh' ? `${fresh.length - unticked.size} of ${fresh.length} will be added` : `${tickedMaybe.size} of ${maybe.length} ticked`}
                </ThemedText>
                <Pressable accessibilityRole="button" onPress={toggleAll} hitSlop={8}>
                  <ThemedText type="label" themeColor="text2" style={styles.link}>
                    {allTicked ? 'Select none' : 'Select all'}
                  </ThemedText>
                </Pressable>
              </View>
            ) : tab === 'already' && lines.length > 0 ? (
              <ThemedText type="label" themeColor="text2" style={styles.note}>
                Left alone, you already have these
              </ThemedText>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Icon name="circle-check" size={34} color="text2" />
            <ThemedText type="label">{emptyTitle}</ThemedText>
            <ThemedText type="caption" themeColor="text2" style={styles.emptyBody}>
              {emptyBody}
            </ThemedText>
          </View>
        }
      />
      <View style={styles.bar}>
        <Button variant={chosen > 0 ? 'primary' : 'disabled'} onPress={confirmImport}>
          {chosen > 0 ? `Add ${chosen} to Review Queue` : 'Nothing to add'}
        </Button>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  listContent: { paddingBottom: 120 },
  header: { gap: Spacing.two, paddingBottom: Spacing.one },
  file: { flexDirection: 'row', gap: Spacing.three, marginHorizontal: Spacing.three, padding: Spacing.three, borderRadius: Radius.control, backgroundColor: Colors.dark.surface2 },
  text: { flex: 1, gap: 2 },
  rangeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: Spacing.three },
  rangeControl: { width: 200 },
  custom: { marginHorizontal: Spacing.three, borderRadius: Radius.control, backgroundColor: Colors.dark.surface2, paddingHorizontal: Spacing.three },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48 },
  customLabel: { width: 48 },
  customDate: { flex: 1 },
  stepBtn: { width: 40, height: 36, borderRadius: 10, backgroundColor: Colors.dark.surface3, alignItems: 'center', justifyContent: 'center' },
  tabs: { marginHorizontal: Spacing.three, marginTop: Spacing.one },
  note: { marginHorizontal: Spacing.three },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: Spacing.three, marginTop: Spacing.one },
  link: { textDecorationLine: 'underline' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: 10, paddingHorizontal: Spacing.three },
  check: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: Colors.dark.text3, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: Colors.dark.text, borderColor: Colors.dark.text },
  tile: { width: 38, height: 38, borderRadius: 12, backgroundColor: Colors.dark.surface3, alignItems: 'center', justifyContent: 'center' },
  tileIn: { backgroundColor: Colors.dark.text },
  empty: { alignItems: 'center', gap: Spacing.two, marginTop: 54, paddingHorizontal: Spacing.four },
  emptyBody: { textAlign: 'center' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: Spacing.three, paddingVertical: Spacing.three, backgroundColor: Colors.dark.bg },
});
