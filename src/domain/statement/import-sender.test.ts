import { batchIdOf, importKeyMaterial, importSender, isImportSender, newBatchId } from './import-sender';

describe('import sender tag', () => {
  it('round-trips the batch id', () => {
    const s = importSender('phonepe', 'lq2x9a');
    expect(s).toBe('import:phonepe:lq2x9a');
    expect(isImportSender(s)).toBe(true);
    expect(batchIdOf(s)).toBe('lq2x9a');
  });
  it('never mistakes a bank sender for an import', () => {
    expect(isImportSender('JD-CANBNK-S')).toBe(false);
    expect(isImportSender(null)).toBe(false);
    expect(batchIdOf('JD-CANBNK-S')).toBeNull();
  });
  it('makes a short base-36 batch id', () => {
    expect(newBatchId(1_800_000_000_000)).toMatch(/^[0-9a-z]+$/);
  });
});

describe('importKeyMaterial', () => {
  const base = { accountId: 'a1', amountMinor: 5000, occurredAt: 1_800_000_000_000, direction: 'debit', ordinal: 0 };
  it('is the same for the same payment and differs by ordinal', () => {
    expect(importKeyMaterial(base)).toBe(importKeyMaterial({ ...base }));
    expect(importKeyMaterial(base)).not.toBe(importKeyMaterial({ ...base, ordinal: 1 }));
  });
  it('buckets by minute', () => {
    expect(importKeyMaterial({ ...base, occurredAt: base.occurredAt + 59_000 })).toBe(
      importKeyMaterial({ ...base, occurredAt: base.occurredAt + 1_000 }),
    );
  });
  it('differs by account, amount and direction', () => {
    expect(importKeyMaterial({ ...base, accountId: 'a2' })).not.toBe(importKeyMaterial(base));
    expect(importKeyMaterial({ ...base, amountMinor: 1 })).not.toBe(importKeyMaterial(base));
    expect(importKeyMaterial({ ...base, direction: 'credit' })).not.toBe(importKeyMaterial(base));
  });
});
