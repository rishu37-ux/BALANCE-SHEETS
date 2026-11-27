// Run: node tests/engine.test.js
const assert = require('assert');
const Acc = require('../js/accounting');
const T = require('../js/templates');

const today = '2026-11-27';
let failures = 0;
const test = (name, fn) => { try { fn(); console.log('ok  -', name); } catch (e) { failures++; console.log('FAIL-', name, '\n     ', e.message); } };

for (const bt of T.BUSINESS_TYPES) for (const et of T.ENTITY_TYPES) for (const gst of [true, false]) {
  const c = T.newCompany({ name: 'T', businessType: bt.id, entityType: et.id, gst });
  T.addSampleData(c, today);
  test(`${bt.id}/${et.id}/gst=${gst}: entries valid, TB & BS balance, P&L ties`, () => {
    c.entries.forEach(e => assert.deepStrictEqual(Acc.validateEntry(c, e), [], e.narration));
    assert.strictEqual(Acc.openingDifferenceP(c), 0);
    const tb = Acc.trialBalance(c, today);
    assert.ok(tb.balanced, 'TB not balanced');
    const bs = Acc.balanceSheet(c, today);
    assert.ok(bs.balanced, 'BS diff ' + bs.difference);
    const fs = Acc.fyStart(today, c.fyStartMonth);
    const pl = Acc.profitAndLoss(c, fs, today);
    assert.strictEqual(pl.netProfit, bs.currentProfit, 'P&L vs BS profit');
  });
}

test('opening difference is reported, not hidden', () => {
  const c = T.newCompany({ businessType: 'retail', entityType: 'proprietor' });
  c.accounts.find(a => a.groupId === 'cash').opening = 1000;
  const bs = Acc.balanceSheet(c, today);
  assert.strictEqual(bs.difference, 100000);
  assert.strictEqual(Acc.trialBalance(c, today).balanced, true);
});

test('closing stock valuation flows to P&L and BS across years', () => {
  const c = T.newCompany({ businessType: 'retail', entityType: 'proprietor' });
  const id = n => c.accounts.find(a => a.name === n).id;
  c.accounts.find(a => a.name === "Owner's Capital").opening = 100000; c.accounts.find(a => a.name === "Owner's Capital").openingSide = 'Cr';
  c.accounts.find(a => a.name === 'Bank Account').opening = 100000;
  const e = (date, lines) => c.entries.push({ id: Math.random() + '', date, type: 'Journal', lines: lines.map(([n, dr, cr]) => ({ accountId: id(n), dr, cr })) });
  e('2025-05-01', [['Purchases', 60000, 0], ['Bank Account', 0, 60000]]);
  e('2025-06-01', [['Bank Account', 50000, 0], ['Sales', 0, 50000]]);
  c.stockValuations.push({ date: '2026-03-31', value: 30000 });
  // FY 25-26: profit = 50000 - (60000 - 30000) = 20000
  let pl = Acc.profitAndLoss(c, '2025-04-01', '2026-03-31');
  assert.strictEqual(pl.netProfit, 2000000);
  assert.strictEqual(pl.closingStock, 3000000);
  // FY 26-27: opening stock 30000, buy 10000 direct into stock via journal, sell 45000, closing 5000
  e('2026-05-01', [['Stock-in-Hand', 10000, 0], ['Bank Account', 0, 10000]]);
  e('2026-06-01', [['Bank Account', 45000, 0], ['Sales', 0, 45000]]);
  c.stockValuations.push({ date: '2026-11-01', value: 5000 });
  pl = Acc.profitAndLoss(c, '2026-04-01', today);
  assert.strictEqual(pl.openingStock, 3000000);
  assert.strictEqual(pl.netProfit, (45000 - (30000 + 10000 - 5000)) * 100);
  const bs = Acc.balanceSheet(c, today);
  assert.ok(bs.balanced, 'diff ' + bs.difference);
  assert.strictEqual(bs.priorProfit, 2000000);
  assert.strictEqual(bs.currentProfit, pl.netProfit);
});

test('validation catches unbalanced and malformed entries', () => {
  const c = T.newCompany({ businessType: 'services' });
  const [a, b] = c.accounts;
  assert.ok(Acc.validateEntry(c, { date: '2026-01-01', lines: [{ accountId: a.id, dr: 100 }, { accountId: b.id, cr: 99 }] }).length);
  assert.ok(Acc.validateEntry(c, { date: '2026-02-30', lines: [{ accountId: a.id, dr: 100 }, { accountId: b.id, cr: 100 }] }).length);
  assert.ok(Acc.validateEntry(c, { date: '2026-01-01', lines: [{ accountId: a.id, dr: 100, cr: 100 }, { accountId: b.id, cr: 0 }] }).length);
  assert.deepStrictEqual(Acc.validateEntry(c, { date: '2026-01-01', lines: [{ accountId: a.id, dr: 0.1 }, { accountId: a.id, dr: 0.2 }, { accountId: b.id, cr: 0.3 }] }), []);
});

test('ledger running balance', () => {
  const c = T.newCompany({ businessType: 'retail', gst: true }); T.addSampleData(c, today);
  const bank = c.accounts.find(a => a.groupId === 'bank');
  const fs = Acc.fyStart(today, 4);
  const l = Acc.ledger(c, bank.id, fs, today);
  assert.strictEqual(l.closing, Acc.balancesUpTo(c, today)[bank.id]);
});

console.log(failures ? `\n${failures} failing` : '\nall passed');
process.exit(failures ? 1 : 0);
