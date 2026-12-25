/**
 * FILE PURPOSE
 * ------------
 * The actual bottom-sheet modal that renders whichever sheet is currently open (Add/Edit/
 * Confirm transaction, category picker/editor, filter, account rule editor). There is exactly
 * ONE `BottomSheetModal` for the whole app, mounted once at the root — it just swaps its
 * content based on `useSheetRegistry().current` (`src/stores/sheet-registry.ts`) rather than
 * each sheet being its own separately-mounted modal.
 *
 * WHERE IT FITS
 * -------------
 * Mounted once in `src/app/_layout.tsx`. Anywhere in the app that wants to show a sheet just
 * calls `useSheetRegistry.getState().open('add', {...})` — this component is what actually
 * notices that change and presents the right content. This file is dense with fixes for subtle
 * timing bugs around opening/closing sheets in quick succession — see the specific notes below
 * for each one; they're the kind of thing worth reading before changing how sheets present or
 * dismiss.
 *
 * Wires `'confirm'`, `'add'`, `'edit'` (all three routed to the one mode-aware
 * `TransactionSheetBody`), `'categoryPicker'` (F3/F4), `'createCategory'`/`'editCategory'` (F6,
 * both routed to the one mode-aware `CategoryEditorSheet`), `'filter'` (F5, §6.9), and
 * `'editAccountRule'` (F8, §30.16 — Account rules screen's editor).
 *
 * V-6 discard-guard: rather than intercepting the swipe-down/scrim-tap gesture mid-flight (hard
 * to do cleanly with `@gorhom`'s gesture pipeline), this **disables** pan-down-to-close and
 * scrim-tap-to-close while the active draft is dirty — forcing the explicit **Cancel** button,
 * which does the dirty-check + discard `ConfirmDialog` itself (see `transaction-sheet.tsx`). Same
 * outcome (can't lose unsaved input by accident), simpler mechanism than spec's literal
 * "swipe wired to requestClose".
 *
 * `handleDismiss` must read the *live* registry (`useSheetRegistry.getState().current`), never the
 * `current` in its own closure: gorhom keeps the `onDismiss` it was given when the sheet was
 * presented, so the closure value is stale. Trusting it re-presented the sheet right after Cancel
 * (it reappeared with no content) and made every swipe-down bounce back. A swipe/scrim close of a
 * clean sheet now routes through `requestClose()`, so the category picker returns to its parent and
 * everything else closes. Closing for good also resets the shared Add/Edit/Confirm draft, which
 * a plain untouched close never used to clear.
 *
 * Dismiss/present are serialized, not raced: closing one sheet and opening the next (e.g.
 * cancelling an edit, then immediately tapping a different row) used to silently drop the new
 * sheet's content if the tap landed before the previous one's close *animation* actually
 * finished — `.dismiss()` takes real time, but `current` (and so `.present()`) can change well
 * before that animation completes. `@gorhom`'s portal-render gate checks whether the shared
 * modal is still mid-close at the moment new content is registered, not at present()-call time,
 * so a present() that races an in-flight dismiss registers nothing and is never retried. Fixed
 * by deferring `.present()` until the modal's own `onDismiss` confirms the previous close has
 * actually completed, rather than firing it the instant `current` changes.
 *
 * Hardware/gesture **back** while a sheet is open used to fall through to whatever's behind it
 * (the underlying route, or — with nothing left to pop — straight out of the app) rather than
 * closing the sheet, since nothing intercepted it: `@gorhom`'s sheet is an overlay, not part of
 * the route stack `expo-router`'s own back handling knows about. A `BackHandler` listener here
 * now intercepts back presses while a sheet is open and routes them through
 * `useSheetRegistry().requestClose()` — the *same* Cancel handler each sheet body registers for
 * its own Cancel button (dirty-check + discard `ConfirmDialog`, V-6), not a bypass of it: back
 * should surface the same "discard changes?" prompt Cancel does, not silently no-op or silently
 * close. Lets the press through untouched when no sheet is open.
 */

import {
  BottomSheetBackdrop,
  BottomSheetModal,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useEffect, useMemo, useRef } from 'react';
import { BackHandler } from 'react-native';
import { Easing } from 'react-native-reanimated';

import { Colors, Radius } from '@/constants/theme';
import { useAccountDraft, useAccountRuleDraft, useAddSheetDraft, useCategoryDraft, useSheetRegistry } from '@/stores';
import { useSplitDraft } from '@/stores/split-draft';
import { useUpdateFlow } from '@/stores/update-flow';

import { AccountSheet } from '@/features/accounts/account-sheet';
import { MoveUnassignedSheet } from '@/features/accounts/move-unassigned-sheet';
import { AnalyticsAccountsSheet } from '@/features/analytics/accounts-sheet';
import { AnalyticsCategoriesSheet } from '@/features/analytics/categories-sheet';
import { CategoryEditorSheet } from '@/features/categories/category-editor-sheet';
import { CategoryPickerSheet } from '@/features/categories/category-picker-sheet';
import { AccountRuleEditorSheet } from '@/features/settings/account-rule-editor-sheet';
import { MergeSheet } from '@/features/splits/merge-sheet';
import { SplitSheet } from '@/features/splits/split-sheet';
import { FilterSheet } from '@/features/transactions/filter-sheet';
import { TransactionSheetBody } from '@/features/transactions/transaction-sheet';
import { ImportStatementSheet } from '@/features/statement-import/import-sheet';
import { UpdateSheet } from '@/features/updates/update-sheet';

// SPEC-UI-UX.md §3.5 — sheet slide-up/dismiss is the `slow` (320ms) token; @gorhom's Android
// default (250ms `Easing.out(exp)`) decelerates hard right at the end of the motion, which reads
// as an abrupt stop on dismiss. `standard` (`cubic-bezier(.2,0,0,1)`) applied to both directions.
const SHEET_ANIMATION_CONFIG = { duration: 320, easing: Easing.bezier(0.2, 0, 0, 1) };

function Backdrop(props: BottomSheetBackdropProps & { dirty: boolean }) {
  const { dirty, ...rest } = props;
  return (
    <BottomSheetBackdrop
      {...rest}
      appearsOnIndex={0}
      disappearsOnIndex={-1}
      pressBehavior={dirty ? 'none' : 'close'}
    />
  );
}

export function SheetHost() {
  const ref = useRef<BottomSheetModal>(null);
  const { current, close } = useSheetRegistry();
  const splitDirty = useSplitDraft((s) => s.dirty);
  // V2: a changed split also counts as unsaved input in the Confirm / Edit sheets that own it.
  const addSheetDirty = useAddSheetDraft((s) => s.dirty) || splitDirty;
  const categoryDirty = useCategoryDraft((s) => s.dirty);
  const accountRuleDirty = useAccountRuleDraft((s) => s.dirty);
  const accountDirty = useAccountDraft((s) => s.dirty);
  // CR-44: while an update downloads or Android's confirm screen is up, a swipe / scrim tap must not close the sheet
  // (Cancel does, and also stops the download).
  const updateBusy = useUpdateFlow((s) => s.phase === 'downloading' || s.phase === 'installing');
  const isAccountSheet = current === 'createAccount' || current === 'editAccount';
  const isCategoryEditor = current === 'createCategory' || current === 'editCategory';
  // `filter` shares neither draft store — falling through to `addSheetDirty` here used to mean
  // the Filter sheet's swipe/scrim-tap-to-close could be disabled by a stale `dirty:true` left
  // over from an unrelated Add/Confirm/Edit session, since that flag isn't cleared just because
  // a different sheet opened. Filter has no discard-guard of its own (worst case of an accidental
  // close is re-picking the same filters), so it's never dirty.
  const dirty = isCategoryEditor
    ? categoryDirty
    : isAccountSheet
      ? accountDirty
      : current === 'appUpdate'
        ? updateBusy
        : current === 'filter' || current === 'merge' || current === 'moveUnassigned' || current === 'importStatement'
          ? false
          : current === 'editAccountRule'
            ? accountRuleDirty
            : addSheetDirty;
  const hasPresented = useRef(false);
  const dismissing = useRef(false);

  const currentRef = useRef(current);
  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!currentRef.current) return false; // no sheet open — let default back navigation happen
      useSheetRegistry.getState().requestClose();
      return true; // handled — don't let it fall through to the route behind the sheet
    });
    return () => sub.remove();
  }, []);

  // Set by `handleDismiss` when the user closed the sheet themselves (swipe-down / scrim tap), so
  // the sheet is already gone by the time `current` catches up — the effect below must not
  // `.dismiss()` a sheet that isn't showing.
  const closedByUser = useRef(false);

  useEffect(() => {
    const alreadyClosed = closedByUser.current;
    closedByUser.current = false;

    // The sheet has closed for good (nothing new is opening in its place): drop the shared
    // Add/Edit/Confirm draft. Save and discard already reset it, but a plain close — swipe,
    // scrim tap, back, or Cancel on an untouched sheet — used to leave it `active`, so the next
    // Add could open pre-filled with a previous Confirm/Edit session's data.
    if (!current) {
      useAddSheetDraft.getState().reset();
      useSplitDraft.getState().reset(); // V2: the in-progress split lives only as long as its parent session
    }

    if (dismissing.current) {
      // A previous sheet is still mid-close. Presenting now would race gorhom's
      // portal-render gate and silently drop this sheet's content (see file header) —
      // `handleDismiss` (below) re-checks `current` once the close actually finishes
      // and presents it then instead.
      return;
    }
    if (current) {
      hasPresented.current = true;
      ref.current?.present();
    } else if (hasPresented.current && !alreadyClosed) {
      // Only dismiss a sheet that has actually been presented before — calling
      // `.dismiss()` on a never-presented `BottomSheetModal` leaves gorhom's internal
      // `statusRef` stuck at `DISMISSING` forever (its `handleDismiss` has no guard for
      // "never opened"), which then makes every future `.present()` silently no-op:
      // the imperative call succeeds, but the portal render that actually shows the
      // sheet's content is gated on that status and never runs again.
      dismissing.current = true;
      ref.current?.dismiss();
    }
  }, [current]);

  const handleDismiss = () => {
    const closedProgrammatically = dismissing.current;
    dismissing.current = false;

    if (!closedProgrammatically) {
      // The user dismissed the sheet (swipe-down / scrim tap) — nothing here asked for it, so
      // `current` is still set. Presenting it again (the branch below) made the sheet slide
      // back up right after every swipe-down. Route it through `requestClose` instead — the
      // same path hardware back takes — so a sub-sheet like the category picker returns to its
      // parent rather than dismissing the whole stack, and everything else just closes.
      // Swipe/scrim are disabled while a sheet is dirty, so no discard prompt can be needed.
      const before = useSheetRegistry.getState().current;
      closedByUser.current = true;
      useSheetRegistry.getState().requestClose();
      if (useSheetRegistry.getState().current === before) {
        // The handler didn't change what's open (nothing to return to) — just close it.
        close();
      }
      return;
    }

    // Read the live registry, not `current` from this closure: gorhom holds on to the `onDismiss`
    // it was handed when the sheet was presented, so `current` here is the value from back then
    // (still e.g. 'add') even though the sheet has since been closed. Trusting it re-presented the
    // sheet straight after Cancel — it came back with no content — and caused the earlier
    // swipe-down bounce-back too.
    if (useSheetRegistry.getState().current) {
      // Something new was requested while the previous sheet was still closing —
      // present it now that the close has actually finished, rather than the stale
      // attempt from the effect above (which deferred instead of racing it).
      ref.current?.present();
    } else {
      close();
    }
  };

  const sizing = useMemo(() => {
    if (current === 'confirm' || current === 'add' || current === 'edit' || current === 'split' || current === 'merge')
      return { snapPoints: ['92%'], enableDynamicSizing: false };
    return { snapPoints: undefined, enableDynamicSizing: true };
  }, [current]);

  return (
    <BottomSheetModal
      ref={ref}
      snapPoints={sizing.snapPoints}
      enableDynamicSizing={sizing.enableDynamicSizing}
      animationConfigs={SHEET_ANIMATION_CONFIG}
      enablePanDownToClose={!dirty}
      backgroundStyle={{ backgroundColor: Colors.dark.surface, borderRadius: Radius.sheet }}
      handleIndicatorStyle={{ backgroundColor: Colors.dark.hairline }}
      backdropComponent={(props) => <Backdrop {...props} dirty={dirty} />}
      onDismiss={handleDismiss}
    >
      {current === 'confirm' ? <TransactionSheetBody mode="confirm" /> : null}
      {current === 'add' ? <TransactionSheetBody mode="add" /> : null}
      {current === 'edit' ? <TransactionSheetBody mode="edit" /> : null}
      {current === 'categoryPicker' ? <CategoryPickerSheet /> : null}
      {isCategoryEditor ? <CategoryEditorSheet /> : null}
      {current === 'filter' ? <FilterSheet /> : null}
      {current === 'editAccountRule' ? <AccountRuleEditorSheet /> : null}
      {current === 'split' ? <SplitSheet /> : null}
      {current === 'merge' ? <MergeSheet /> : null}
      {isAccountSheet ? <AccountSheet /> : null}
      {current === 'analyticsAccounts' ? <AnalyticsAccountsSheet /> : null}
      {current === 'analyticsCategories' ? <AnalyticsCategoriesSheet /> : null}
      {current === 'moveUnassigned' ? <MoveUnassignedSheet /> : null}
      {current === 'appUpdate' ? <UpdateSheet /> : null}
      {current === 'importStatement' ? <ImportStatementSheet /> : null}
    </BottomSheetModal>
  );
}
