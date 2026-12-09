/**
 * FILE PURPOSE
 * ------------
 * Settings › App updates — SPEC-UI-UX.md §6.26 (UI-112 / UI-113, CR-30). A status card (app icon, version, and a state
 * line), an action button, the "Check automatically" switch and a plain statement of what a check does. The four states
 * are up to date · new version available · skipped (still reachable, with Update now) · couldn't check.
 */

import { router } from 'expo-router';
import { Image, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { setSetting } from '@/db/repositories/settings';
import { formatMegabytes } from '@/domain/app-update';
import { formatChecked, useUpdateState } from '@/features/updates/use-update-state';
import { checkForUpdate } from '@/services/updates/check';
import { startUpdate } from '@/services/updates/controller';

import { Button } from '@/ui/button';
import { Icon, type IconName } from '@/ui/icon';
import { ThemedText } from '@/ui/themed-text';
import { TopBar } from '@/ui/top-bar';

export default function AppUpdatesScreen() {
  const { installed, info, status, lastCheckedAt, autoCheck, checking } = useUpdateState();
  const bare = (v: string) => v.replace(/^v/, '');

  let icon: IconName = 'circle-check';
  let title = 'You’re up to date';
  let sub = `Checked ${formatChecked(lastCheckedAt)}`;
  if (status === 'available' || status === 'skipped') {
    icon = 'arrow-down-to-line';
    title = 'New version available';
    sub = info ? `CoinFlow ${bare(info.version)} · ${formatMegabytes(info.apkSize)}` : '';
  } else if (status === 'error') {
    icon = 'wifi-off';
    title = 'Couldn’t check';
    sub = lastCheckedAt ? `No connection · last checked ${formatChecked(lastCheckedAt)}` : 'No connection';
  }

  const canUpdate = (status === 'available' || status === 'skipped') && info;

  return (
    <SafeAreaView style={styles.screen}>
      <TopBar title="App updates" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.card}>
          <View style={styles.cardTop}>
            <Image source={require('../../assets/images/icon.png')} style={styles.appIcon} />
            <View>
              <ThemedText type="title" themeColor="text">
                CoinFlow
              </ThemedText>
              <ThemedText type="caption" themeColor="text2">
                Version {installed}
              </ThemedText>
            </View>
          </View>
          <View style={styles.state}>
            <Icon name={icon} size={20} color={canUpdate ? 'text' : 'text2'} />
            <View style={styles.stateText}>
              <View style={styles.titleRow}>
                <ThemedText type="label" themeColor="text" style={styles.stateTitle}>
                  {title}
                </ThemedText>
                {status === 'skipped' ? (
                  <View style={styles.pill}>
                    <ThemedText type="caption" themeColor="text2" style={styles.pillText}>
                      Skipped
                    </ThemedText>
                  </View>
                ) : null}
              </View>
              {sub ? (
                <ThemedText type="caption" themeColor="text2">
                  {sub}
                </ThemedText>
              ) : null}
            </View>
          </View>
        </View>

        <View style={styles.actions}>
          {canUpdate ? (
            <Button onPress={() => startUpdate(info)}>Update now</Button>
          ) : status === 'error' ? (
            <Button loading={checking} onPress={() => void checkForUpdate({ manual: true })}>
              Try again
            </Button>
          ) : (
            <Button variant="ghost" loading={checking} onPress={() => void checkForUpdate({ manual: true })}>
              Check for updates
            </Button>
          )}
        </View>

        {status === 'skipped' ? (
          <ThemedText type="caption" themeColor="text3" style={styles.note}>
            You chose to skip this version, so CoinFlow won’t pop up about it. A newer version will ask again.
          </ThemedText>
        ) : null}

        <ThemedText type="caption" themeColor="text2" style={styles.sectionLabel}>
          Automatic
        </ThemedText>
        <View style={styles.group}>
          <View style={styles.row}>
            <View style={styles.rowText}>
              <ThemedText type="body" themeColor="text">
                Check automatically
              </ThemedText>
              <ThemedText type="caption" themeColor="text3">
                Once a day, when you open the app
              </ThemedText>
            </View>
            <Switch
              accessibilityLabel="Check automatically"
              value={autoCheck}
              onValueChange={(next) => setSetting('update.autoCheck', next)}
              trackColor={{ false: Colors.dark.surface3, true: Colors.dark.text }}
              thumbColor={Colors.dark.bg}
            />
          </View>
        </View>
        <ThemedText type="caption" themeColor="text3" style={styles.note}>
          Checking contacts GitHub once to read the newest release. Nothing about you or your money is sent.
        </ThemedText>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.five, gap: Spacing.two },
  card: { backgroundColor: Colors.dark.surface, borderRadius: Radius.card, overflow: 'hidden' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three },
  appIcon: { width: 52, height: 52, borderRadius: 14 },
  state: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + Spacing.one,
    padding: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.dark.hairline,
  },
  stateText: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stateTitle: { fontWeight: '700' },
  pill: { borderWidth: 1, borderColor: Colors.dark.hairline, borderRadius: Radius.pill, paddingHorizontal: Spacing.two },
  pillText: { fontWeight: '700' },
  actions: { paddingTop: Spacing.one },
  note: { paddingHorizontal: Spacing.one, lineHeight: 18 },
  sectionLabel: { paddingTop: Spacing.three, paddingHorizontal: Spacing.one },
  group: { backgroundColor: Colors.dark.surface2, borderRadius: Radius.control, paddingHorizontal: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 64 },
  rowText: { flex: 1 },
});
