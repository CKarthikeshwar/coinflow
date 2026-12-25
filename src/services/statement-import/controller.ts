/**
 * FILE PURPOSE
 * ------------
 * Drives the Import flow from the button press to the snackbar (SPEC-UI-UX.md §6.27, §48.6): pick a file, read it,
 * work out the account, build the preview, and finally add the ticked rows to the Review Queue.
 *
 * WHERE IT FITS
 * -------------
 * Called by Settings › Data (`startImport`), the import sheet (`chooseAccount`, `createAccountFor`), and the preview
 * page (`setRangeMode`, `shiftRange`, `confirmImport`). State lives in `stores/statement-import-flow.ts`; the file
 * stays on the phone — nothing here touches the network.
 *
 * IMPORTANT
 * ---------
 * Nothing is written to the database until `confirmImport`. The preview and every step before it are read-only.
 */

import { endOfDay, startOfDay } from 'date-fns';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { router } from 'expo-router';

import { createAccount } from '@/db/repositories/accounts';
import { defaultNickname } from '@/domain/accounts/account-key';
import { chosenIndexes, useImportFlow } from '@/stores/statement-import-flow';
import { useSheetRegistry } from '@/stores/sheet-registry';
import { useToast } from '@/stores/toast';

import { rememberStatementAccount, resolveStatementAccounts } from './accounts';
import { commitImport, undoImport } from './commit';
import { buildPreview } from './preview';
import { readStatement, statementLast4s } from './read';

const SNACKBAR_MS = 6000;
// Android reports a CSV under several types depending on the file manager, so ask for all of them.
const CSV_TYPES = ['text/csv', 'text/comma-separated-values', 'application/csv', 'application/vnd.ms-excel', 'text/plain'];

function flow() {
  return useImportFlow.getState();
}

/** Settings › Data › Import a statement. */
export async function startImport(): Promise<void> {
  let picked: DocumentPicker.DocumentPickerResult;
  try {
    picked = await DocumentPicker.getDocumentAsync({ type: CSV_TYPES, copyToCacheDirectory: true, multiple: false });
  } catch {
    useToast.getState().show('Couldn’t open the file picker.');
    return;
  }
  if (picked.canceled || !picked.assets[0]) return;
  const asset = picked.assets[0];

  let text: string;
  try {
    text = await new File(asset.uri).text();
  } catch {
    useToast.getState().show('Couldn’t read that file. Nothing was added.');
    return;
  }

  const read = readStatement(text);
  if (read.kind === 'unrecognised') {
    useSheetRegistry.getState().open('importStatement', { kind: 'wrongFile', found: read.found });
    return;
  }

  const last4s = statementLast4s(read.statement.rows);
  const { map, unresolved } = resolveStatementAccounts(last4s);
  flow().reset();
  flow().set({ fileName: asset.name ?? null, statement: read.statement, accountMap: map, askLast4: unresolved });
  if (unresolved.length > 0) {
    useSheetRegistry.getState().open('importStatement', { kind: 'account' });
    return;
  }
  await showPreview();
}

/** The user picked an account for the ending currently being asked about. */
export async function chooseAccount(last4: string, accountId: string): Promise<void> {
  rememberStatementAccount(last4, accountId);
  const f = flow();
  f.set({ accountMap: { ...f.accountMap, [last4]: accountId }, askLast4: f.askLast4.filter((l) => l !== last4) });
  if (flow().askLast4.length > 0) return; // the sheet moves on to the next ending
  useSheetRegistry.getState().close();
  await showPreview();
}

/** "Create account XX9672": adds a bank account with those digits (marked New in My accounts) and uses it. */
export async function createAccountFor(last4: string): Promise<void> {
  const account = createAccount({ kind: 'bank', nickname: defaultNickname(null, last4), last4, autoCreated: true });
  await chooseAccount(last4, account.id);
}

async function showPreview(): Promise<void> {
  const f = flow();
  if (!f.statement) return;
  f.set({ busy: true });
  const preview = await buildPreview(f.statement, f.accountMap, f.rangeMode === 'custom' ? f.range : null);
  f.set({
    preview,
    busy: false,
    tab: preview.classified.fresh.length > 0 || preview.classified.already.length === 0 ? 'fresh' : 'already',
    unticked: new Set(),
    tickedMaybe: new Set(),
  });
  router.push('/import-statement' as never);
}

/** Recompute the preview after the date range changed (read-only). */
async function refreshPreview(): Promise<void> {
  const f = flow();
  if (!f.statement) return;
  const preview = await buildPreview(f.statement, f.accountMap, f.rangeMode === 'custom' ? f.range : null);
  f.set({ preview, unticked: new Set(), tickedMaybe: new Set() });
}

export async function setRangeMode(mode: 'whole' | 'custom'): Promise<void> {
  const f = flow();
  if (!f.preview) return;
  if (mode === 'whole') {
    f.set({ rangeMode: 'whole', range: null });
  } else {
    f.set({ rangeMode: 'custom', range: f.range ?? { from: startOfDay(f.preview.fileFrom).getTime(), to: endOfDay(f.preview.fileTo).getTime() } });
  }
  await refreshPreview();
}

/** Move one end of the custom range by whole days, never outside the file's own dates, never crossing. */
export async function shiftRange(end: 'from' | 'to', days: number): Promise<void> {
  const f = flow();
  if (!f.preview || !f.range) return;
  const DAY = 24 * 60 * 60 * 1000;
  const lo = startOfDay(f.preview.fileFrom).getTime();
  const hi = endOfDay(f.preview.fileTo).getTime();
  let { from, to } = f.range;
  if (end === 'from') from = Math.min(Math.max(startOfDay(from + days * DAY).getTime(), lo), startOfDay(to).getTime());
  else to = Math.max(Math.min(endOfDay(to + days * DAY).getTime(), hi), endOfDay(from).getTime());
  f.set({ range: { from, to } });
  await refreshPreview();
}

/** Add N to Review Queue → back to Data, with the snackbar ("74 added to Review Queue" · Undo · View). */
export function confirmImport(): void {
  const f = flow();
  if (!f.preview) return;
  const chosen = chosenIndexes();
  if (chosen.size === 0) return;
  const { batchId, added } = commitImport(f.preview, chosen);
  f.reset();
  router.back();
  useToast.getState().show(
    `${added} added to Review Queue`,
    {
      label: 'Undo',
      onPress: () => {
        const removed = undoImport(batchId);
        useToast.getState().show(removed > 0 ? `Removed ${removed}` : 'Nothing left to remove');
      },
    },
    SNACKBAR_MS,
    { label: 'View', onPress: () => router.push('/review-queue' as never) },
  );
}

export function leaveImport(): void {
  flow().reset();
  router.back();
}
