import { parseCsv } from './csv';
import { parseAmountMinor, parseStatementDateTime, readPhonePeCsv } from './phonepe-csv';

// Invented rows with the same shapes as a real PhonePe export: preamble, header, quoted cells, an emoji payee,
// a decimal amount, an `OL…` bill payment, a credit, and the legal footer.
const HEADER = 'Date,Time,Transaction Details,Transaction ID,UTR,Transaction Type,Credit/debit instrument,Amount';
const row = (d: string, t: string, details: string, type: string, instr: string, amt: string, id = 'T26121115394088') =>
  `"${d}","${t}","${details}","${id}","298664026992","${type}","${instr}","${amt}"`;

const FILE = [
  'Transaction Statement for 9000000000',
  'Duration,"11 Nov, 2026 - 11 Dec, 2026"',
  '',
  HEADER,
  row('Dec 11, 2026', '03:39 pm', 'Paid to SRI SAI TIFFINS', 'DEBIT', 'Paid by XX9672', '20'),
  row('Dec 10, 2026', '07:53 pm', 'Received from PRIYA S', 'CREDIT', 'Credited to XX9672', '4900'),
  row('Dec 10, 2026', '03:04 pm', 'Paid to Adavi 🌿', 'DEBIT', 'Paid by XX9672', '1000'),
  row('Dec 09, 2026', '07:15 am', 'Paid to Milk, Curd & Co', 'DEBIT', 'Paid by XX9672', '9.36'),
  row('Dec 09, 2026', '12:00 am', 'Payment to Jio Prepaid', 'DEBIT', 'Paid by XX9672', '399', 'OL2612091200'),
  row('Dec 08, 2026', '12:05 pm', 'Paid to NOON PLACE', 'REFUND', 'Paid by XX9672', '50'),
  'This is an automatically generated statement. Customer(s) are requested to immediately notify PhonePe in case',
  'of any errors in the statement at https://support.phonepe.com/statement and visit https://www.phonepe.com/',
  'Disclaimer : Do not fall prey to fictitious offers of winning prizes, money circulation schemes and cheap funds,',
  'etc. through SMS, emails and calls.',
].join('\r\n');

describe('parseCsv', () => {
  it('handles quotes, doubled quotes, commas and line breaks inside quotes, CRLF and a BOM', () => {
    expect(parseCsv('\ufeffa,"b,c","d ""q"""\r\n1,"two\nlines",3\n')).toEqual([
      ['a', 'b,c', 'd "q"'],
      ['1', 'two\nlines', '3'],
    ]);
  });
  it('ignores blank lines', () => {
    expect(parseCsv('a,b\n\n\nc,d')).toEqual([['a', 'b'], ['c', 'd']]);
  });
});

describe('parseAmountMinor', () => {
  it.each([
    ['20', 2000],
    ['9.36', 936],
    ['943.95', 94395],
    ['88.2', 8820],
    ['1,083.60', 108360],
    ['₹ 5', 500],
  ])('%s → %d', (raw, minor) => expect(parseAmountMinor(raw)).toBe(minor));
  it.each(['', '0', '-5', 'abc', '1.234', '1.2.3'])('rejects %p', (raw) => expect(parseAmountMinor(raw)).toBeNull());
});

describe('parseStatementDateTime', () => {
  it('reads local time, including 12 am / 12 pm', () => {
    expect(parseStatementDateTime('Dec 11, 2026', '03:39 pm')).toBe(new Date(2026, 11, 11, 15, 39).getTime());
    expect(parseStatementDateTime('Dec 9, 2026', '12:00 am')).toBe(new Date(2026, 11, 9, 0, 0).getTime());
    expect(parseStatementDateTime('Dec 9, 2026', '12:30 pm')).toBe(new Date(2026, 11, 9, 12, 30).getTime());
  });
  it('rejects nonsense', () => {
    expect(parseStatementDateTime('2026-12-11', '15:39')).toBeNull();
    expect(parseStatementDateTime('Xyz 11, 2026', '03:39 pm')).toBeNull();
  });
});

describe('readPhonePeCsv', () => {
  const result = readPhonePeCsv(FILE);

  it('finds the header by name past a 3-line preamble and stops before the footer', () => {
    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    expect(result.statement.rows).toHaveLength(5);
  });

  it('reads direction, exact paise, account digits and payee', () => {
    if (result.kind !== 'ok') throw new Error('not ok');
    const [first, credit, emoji, decimal, bill] = result.statement.rows;
    expect(first).toMatchObject({ direction: 'debit', amountMinor: 2000, accountLast4: '9672', payee: 'SRI SAI TIFFINS' });
    expect(first.occurredAt).toBe(new Date(2026, 11, 11, 15, 39).getTime());
    expect(credit).toMatchObject({ direction: 'credit', amountMinor: 490000, payee: 'PRIYA S' });
    expect(emoji.payee).toBe('Adavi 🌿');
    expect(decimal).toMatchObject({ amountMinor: 936, payee: 'Milk, Curd & Co' });
    expect(bill.payee).toBe('Payment to Jio Prepaid');
  });

  it('gives each row a stable index and counts unreadable payment rows as skipped', () => {
    if (result.kind !== 'ok') throw new Error('not ok');
    expect(result.statement.rows.map((r) => r.index)).toEqual([0, 1, 2, 3, 4]);
    expect(result.statement.skipped).toBe(1); // the REFUND row
  });

  it('is not fooled by Windows or Unix line endings', () => {
    const lf = readPhonePeCsv(FILE.replace(/\r\n/g, '\n'));
    expect(lf.kind === 'ok' && lf.statement.rows.length).toBe(5);
  });

  it('says "unrecognised" for a different file and reports what it found', () => {
    const other = readPhonePeCsv('Txn Date,Narration,Withdrawal,Deposit\n01/12/2026,UPI/123,500,');
    expect(other).toEqual({ kind: 'unrecognised', found: 'Txn Date, Narration, Withdrawal' });
  });

  it('says "unrecognised" for an empty file', () => {
    expect(readPhonePeCsv('').kind).toBe('unrecognised');
  });

  it('has no account digits when the instrument cell is missing them', () => {
    const r = readPhonePeCsv([HEADER, row('Dec 11, 2026', '03:39 pm', 'Paid to X', 'DEBIT', 'Paid by wallet', '5')].join('\n'));
    expect(r.kind === 'ok' && r.statement.rows[0].accountLast4).toBeNull();
  });
});
