/**
 * `UpdateSheet` — SPEC-UI-UX.md §6.26 (UI-110 / UI-111, CR-30). One sheet that walks through the update: the prompt
 * (Update now · Remind me later · Skip this version), the download, "Allow CoinFlow to install updates" (only when
 * Android's switch is off), "Ready to install", and the error states. All state is `useUpdateFlow`; every button calls
 * `services/updates/controller.ts`.
 */

import { BottomSheetView } from '@gorhom/bottom-sheet';
import { useEffect } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { formatMegabytes } from '@/domain/app-update';
import {
  cancelDownload,
  dismissUpdateSheet,
  installNow,
  openInBrowser,
  openInstallSettings,
  refreshPermission,
  remindLater,
  retry,
  skipVersion,
  startUpdate,
} from '@/services/updates/controller';
import type { UpdateErrorKind } from '@/services/updates/feed';
import { getInstalledVersion } from '@/services/updates/installed-version';
import { useSheetRegistry } from '@/stores/sheet-registry';
import { useUpdateFlow } from '@/stores/update-flow';

import { Button } from '@/ui/button';
import { Icon } from '@/ui/icon';
import { ThemedText } from '@/ui/themed-text';

const ERROR_COPY: Record<UpdateErrorKind, { title: string; body: string; canRetry: boolean }> = {
  network: {
    title: 'The download didn’t finish',
    body: 'Check your connection and try again. Nothing on your phone was changed.',
    canRetry: true,
  },
  size: {
    title: 'The file didn’t match the release',
    body: 'It was deleted, so nothing on your phone was changed. Try again, or download it in your browser.',
    canRetry: true,
  },
  hash: {
    title: 'The file didn’t match the release',
    body: 'It was deleted, so nothing on your phone was changed. Try again, or download it in your browser.',
    canRetry: true,
  },
  checksum_missing: {
    title: 'Can’t check this download',
    body: 'This release has no published file check, so CoinFlow can’t verify it here. You can download it in your browser instead.',
    canRetry: false,
  },
  storage: {
    title: 'Not enough space',
    body: 'Free up some space on this phone and try again.',
    canRetry: true,
  },
  signature: {
    title: 'This copy can’t be updated',
    body: 'This copy of CoinFlow was signed differently, so Android won’t update it. Download the update in your browser and install it from there.',
    canRetry: false,
  },
  install_failed: {
    title: 'Android couldn’t install it',
    body: 'Try again, or download the update in your browser.',
    canRetry: true,
  },
};

const bare = (v: string) => v.replace(/^v/, '');

export function UpdateSheet() {
  const phase = useUpdateFlow((s) => s.phase);
  const info = useUpdateFlow((s) => s.info);
  const progress = useUpdateFlow((s) => s.progress);
  const errorKind = useUpdateFlow((s) => s.errorKind);

  // The sheet's own close path (back button / swipe when allowed): the same as "Not now" — it cancels a running download.
  useEffect(() => {
    useSheetRegistry.getState().setOnRequestClose(() => {
      void dismissUpdateSheet();
    });
    return () => useSheetRegistry.getState().setOnRequestClose(null);
  }, []);

  // Coming back from Android's "Install unknown apps" page moves "Allow installs" on to "Ready to install" (UI-111).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refreshPermission();
    });
    return () => sub.remove();
  }, []);

  if (!info || phase === 'idle') return <BottomSheetView style={styles.root}>{null}</BottomSheetView>;

  const version = bare(info.version);
  const pct = progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  return (
    <BottomSheetView style={styles.root}>
      {phase === 'prompt' ? (
        <>
          <ThemedText type="title">New version available</ThemedText>
          <View style={styles.lead}>
            <ThemedText type="label" themeColor="text">
              CoinFlow {version}
            </ThemedText>
            <View style={styles.chip}>
              <ThemedText type="caption" themeColor="text">
                {formatMegabytes(info.apkSize)}
              </ThemedText>
            </View>
          </View>
          <ThemedText type="body" themeColor="text2">
            You have {getInstalledVersion()}.
          </ThemedText>
          <View style={styles.actions}>
            <Button onPress={() => startUpdate(info)}>Update now</Button>
            <View style={styles.pair}>
              <Button variant="ghost" onPress={() => remindLater(info)} style={styles.half}>
                Remind me later
              </Button>
              <Button variant="ghost" onPress={() => skipVersion(info)} style={styles.half}>
                Skip this version
              </Button>
            </View>
          </View>
        </>
      ) : null}

      {phase === 'downloading' ? (
        <>
          <ThemedText type="title">Downloading CoinFlow {version}</ThemedText>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: pct }}
            style={styles.track}
          >
            <View style={[styles.fill, { width: `${pct}%` }]} />
          </View>
          <View style={styles.meta}>
            <ThemedText type="caption" themeColor="text2">
              {formatMegabytes(progress.done)} of {formatMegabytes(progress.total || info.apkSize)}
            </ThemedText>
            <ThemedText type="caption" themeColor="text2">
              {pct}%
            </ThemedText>
          </View>
          <ThemedText type="body" themeColor="text2">
            Keep the app open. Feel free to use the app while the download is going on.
          </ThemedText>
          <View style={styles.actions}>
            <Button variant="ghost" onPress={() => void cancelDownload()}>
              Cancel
            </Button>
          </View>
        </>
      ) : null}

      {phase === 'permission' ? (
        <>
          <ThemedText type="title">Allow CoinFlow to install updates</ThemedText>
          <ThemedText type="body" themeColor="text2">
            Permission to install apps from unknown sources is required as CoinFlow isn’t from the Play Store.
          </ThemedText>
          <View style={styles.steps}>
            <Step n={1}>
              Tap <Bold>Open settings</Bold>
            </Step>
            <Step n={2}>
              Turn on <Bold>Allow from this source</Bold>
            </Step>
            <Step n={3}>
              Come back to this screen and press <Bold>Install</Bold>
            </Step>
          </View>
          <View style={styles.actions}>
            <Button onPress={openInstallSettings}>Open settings</Button>
            <TextLink onPress={() => openInBrowser(info)}>Download in browser instead</TextLink>
          </View>
        </>
      ) : null}

      {phase === 'ready' ? (
        <>
          <ThemedText type="title">Ready to install</ThemedText>
          <ThemedText type="body" themeColor="text2">
            Android will ask you to confirm. CoinFlow closes while it updates. Your transactions and settings stay as they
            are. Open it again afterwards.
          </ThemedText>
          <View style={styles.verified}>
            <Icon name="circle-check" size={16} color="text" />
            <ThemedText type="caption" themeColor="text2" style={styles.verifiedText}>
              File checked. It matches the published release.
            </ThemedText>
          </View>
          <View style={styles.actions}>
            <Button onPress={() => void installNow()}>Install</Button>
            <Button variant="ghost" onPress={() => void dismissUpdateSheet()}>
              Not now
            </Button>
          </View>
        </>
      ) : null}

      {phase === 'installing' ? (
        <>
          <ThemedText type="title">Installing…</ThemedText>
          <ThemedText type="body" themeColor="text2">
            Confirm the update on Android’s screen. CoinFlow closes while it updates.
          </ThemedText>
          <View style={styles.actions}>
            <Button variant="disabled">Waiting for Android</Button>
          </View>
        </>
      ) : null}

      {phase === 'error' && errorKind ? (
        <>
          <ThemedText type="title">{ERROR_COPY[errorKind].title}</ThemedText>
          <ThemedText type="body" themeColor="text2">
            {ERROR_COPY[errorKind].body}
          </ThemedText>
          <View style={styles.actions}>
            {ERROR_COPY[errorKind].canRetry ? <Button onPress={retry}>Try again</Button> : null}
            <Button variant={ERROR_COPY[errorKind].canRetry ? 'ghost' : 'primary'} onPress={() => openInBrowser(info)}>
              Download in browser
            </Button>
            <TextLink onPress={() => void dismissUpdateSheet()}>Close</TextLink>
          </View>
        </>
      ) : null}
    </BottomSheetView>
  );
}

function Bold({ children }: { children: string }) {
  return (
    <ThemedText type="body" themeColor="text" style={styles.bold}>
      {children}
    </ThemedText>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepNum}>
        <ThemedText type="caption" themeColor="text" style={styles.bold}>
          {String(n)}
        </ThemedText>
      </View>
      <ThemedText type="body" themeColor="text" style={styles.stepText}>
        {children}
      </ThemedText>
    </View>
  );
}

function TextLink({ onPress, children }: { onPress: () => void; children: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={8} style={styles.link}>
      <ThemedText type="label" themeColor="text2" style={styles.linkText}>
        {children}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.four, gap: Spacing.two },
  lead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  chip: { backgroundColor: Colors.dark.surface3, borderRadius: Radius.pill, paddingHorizontal: Spacing.two, paddingVertical: Spacing.half },
  actions: { gap: Spacing.two, paddingTop: Spacing.two },
  pair: { flexDirection: 'row', gap: Spacing.two },
  half: { flex: 1, paddingHorizontal: Spacing.two },
  track: { height: 8, borderRadius: 8, backgroundColor: Colors.dark.surface3, overflow: 'hidden', marginTop: Spacing.two },
  fill: { height: '100%', borderRadius: 8, backgroundColor: Colors.dark.primary },
  meta: { flexDirection: 'row', justifyContent: 'space-between' },
  steps: { gap: Spacing.two, paddingVertical: Spacing.one },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  stepNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.dark.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { flex: 1 },
  bold: { fontWeight: '700' },
  verified: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    backgroundColor: Colors.dark.surface2,
    borderRadius: Radius.control,
    padding: Spacing.two + Spacing.one,
  },
  verifiedText: { flex: 1 },
  link: { alignSelf: 'center', paddingVertical: Spacing.one },
  linkText: { textDecorationLine: 'underline' },
});
