/**
 * FILE PURPOSE
 * ------------
 * The Settings tab — a static, grouped list of links (My accounts, Categories, Merchant rules, Payment
 * methods, SMS & notifications, Data, About), each pushing its own subpage route under
 * `src/app/`. This screen itself has almost no logic beyond the row list and the one live
 * permission-status subtitle described below.
 *
 * §30.15's own text says the SMS & notifications subtitle reads `useSetting` — but §22.4's
 * architecture principle is that permission status is "read live from the OS, never stored",
 * and every other consumer (Home, Review Queue, this row's own subpage) already reads it live
 * via `usePermissionStatus`. Followed the stronger, repeatedly-stated architecture principle
 * over that one screen-spec line rather than caching a value the rest of the app deliberately
 * never caches.
 */

import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors, Spacing } from '@/constants/theme';
import { resolveDefaultCategory, useCategories } from '@/db/repositories/categories';
import { useSetting } from '@/db/repositories/settings';
import { useUpdateState } from '@/features/updates/use-update-state';
import { usePermissionStatus } from '@/hooks/use-permission-status';

import { Icon, type IconName } from '@/ui/icon';
import { ThemedText } from '@/ui/themed-text';

type SettingsRow = { label: string; icon: IconName; href: string; subtitle?: string; warn?: boolean; dot?: boolean };

function Row({ label, icon, href, subtitle, warn, dot }: SettingsRow) {
  // `href` is a plain `string` prop (not a literal per row) so this one component can serve all
  // six rows — every value passed in is one of this file's own hardcoded, already-real routes,
  // just not statically inferable as expo-router's generated `Href` union from here.
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(href as never)} style={styles.row}>
      <View style={styles.tile}>
        <Icon name={icon} size={18} />
      </View>
      <ThemedText type="body" themeColor="text" style={styles.label}>
        {label}
      </ThemedText>
      {subtitle ? (
        <View style={styles.subtitleGroup}>
          {warn ? <Icon name="triangle-alert" size={14} color="text3" /> : null}
          {dot ? <View accessibilityLabel="New version available" style={styles.dot} /> : null}
          <ThemedText type="caption" themeColor="text3">
            {subtitle}
          </ThemedText>
        </View>
      ) : null}
      <Icon name="chevron-right" size={16} color="text3" />
    </Pressable>
  );
}

export default function SettingsScreen() {
  const permission = usePermissionStatus();
  const smsOn = permission.sms === 'granted';
  const { data: categoryList } = useCategories();
  const defaultId = useSetting<string | null>('defaultCategoryId');
  const defaultName = resolveDefaultCategory(defaultId.value, categoryList ?? [])?.name;
  const defaultIncomeId = useSetting<string | null>('defaultIncomeCategoryId'); // CR-28
  const defaultIncomeName = resolveDefaultCategory(defaultIncomeId.value, categoryList ?? [], 'income')?.name;
  const version = Constants.expoConfig?.version ?? '—';
  const updates = useUpdateState(); // CR-44 — the App updates row's dot

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <ThemedText type="title">Settings</ThemedText>
      </View>
      {/* CR-34: twelve rows no longer fit every phone — the list scrolls */}
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.section}>
          <Row label="My accounts" icon="landmark" href="/my-accounts" />
          <Row label="Categories" icon="tag" href="/categories" />
          <Row label="Default expense category" icon="bookmark" href="/default-category" subtitle={defaultName ?? 'Not set'} />
          <Row
            label="Default income category"
            icon="bookmark"
            href="/default-category?kind=income"
            subtitle={defaultIncomeName ?? 'Not set'}
          />
          <Row label="Payment methods" icon="wallet" href="/payment-methods" />
          <Row
            label="SMS & notifications"
            icon="shield-check"
            href="/sms-notifications"
            subtitle={smsOn ? 'On' : 'Off'}
            warn={!smsOn}
          />
          {/* UI-101: "Account" now means one of YOUR accounts — these rules are about the other party */}
          <Row label="Merchant rules" icon="history" href="/account-rules" />
          <Row label="Splits & people" icon="users" href="/splits-people" />
          <Row label="Widgets" icon="layout-grid" href="/widgets" />
          <Row label="Data" icon="download" href="/data" />
          <Row
            label="App updates"
            icon="arrow-down-to-line"
            href="/app-updates"
            subtitle={updates.updateWaiting ? 'New version available' : undefined} // the footer already shows the version
            dot={updates.updateWaiting}
          />
          <Row label="About" icon="help-circle" href="/about" />
        </View>
        <ThemedText type="caption" themeColor="text3" style={styles.version}>
          Version {version}
        </ThemedText>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.three },
  body: { paddingHorizontal: Spacing.three, paddingTop: Spacing.five },
  section: {
    borderRadius: 14,
    backgroundColor: Colors.dark.surface2,
    paddingHorizontal: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 56,
  },
  tile: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: Colors.dark.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.dark.primary },
  subtitleGroup: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  version: { textAlign: 'center', paddingVertical: Spacing.four },
});
