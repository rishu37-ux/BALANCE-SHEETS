// Run: node tests/finals.test.js
const assert = require('assert');
const F = require('../js/finals');
const Acc = require('../js/accounting');
const T = require('../js/templates');
let failures = 0;
const test = (n, fn) => { try { fn(); console.log('ok  -', n); } catch (e) { failures++; console.log('FAIL-', n, '\n     ', e.message); } };

test('expressions', () => {
  assert.strictEqual(F.evalExpr('116640-54606'), 62034);
  assert.strictEqual(F.evalExpr('=1,000+500'), 1500);
  assert.strictEqual(F.evalExpr(''), 0);
  assert.ok(isNaN(F.evalExpr('alert(1)')));
});

test('T-format statement: profit, capital, depreciation and totals tie', () => {
  const c = T.newCompany({ businessType: 'services' });
  const s = F.newStatement(c, { yearEnd: '2026-03-31' });
  s.incomes[0].amt = '1409741';
  s.expenses[0].amt = '375000';
  s.fixedAssets[0].cost = '60000';            // 40% -> 24000
  s.capital.opening = '354104'; s.capital.drawings = '690210-2900';
  const r = F.compute([s], s);
  assert.strictEqual(r.totalDep, 24000);
  assert.strictEqual(r.netProfit, 1409741 - 375000 - 24000);
  assert.strictEqual(r.capital.closing, 354104 + r.netProfit - 687310);
  // make it balance with debtors
  s.assetSections[0].items[1].amt = String(r.totalLiab - r.totalAssets);
  assert.ok(F.compute([s], s).balanced);
});

test('trading account gross profit flows to P&L and closing stock to BS', () => {
  const c = T.newCompany({ businessType: 'retail' });
  const s = F.newStatement(c, { yearEnd: '2026-03-31' });
  s.trading.openingStock = '10000'; s.trading.debits[0].amt = '80000'; s.trading.credits[0].amt = '100000'; s.trading.closingStock = '20000';
  const r = F.compute([s], s);
  assert.strictEqual(r.trading.gp, 30000);
  assert.strictEqual(r.netProfit, 30000 - r.totalDep);
  assert.strictEqual(r.closingStock, 20000);
});

test('roll forward carries capital and written-down values', () => {
  const c = T.newCompany({ businessType: 'services' });
  const s = F.newStatement(c, { yearEnd: '2026-03-31' });
  s.capital.opening = '100000'; s.incomes[0].amt = '50000'; s.fixedAssets[0].cost = '60000';
  const n = F.rollForward([s], s, 'Estimated');
  const r = F.compute([s, n], n);
  assert.strictEqual(n.yearEnd, '2027-03-31');
  assert.strictEqual(r.capital.opening, F.compute([s], s).capital.closing);
  assert.strictEqual(F.evalExpr(n.fixedAssets[0].cost), 36000);
});

test('statement built from books balances', () => {
  for (const bt of T.BUSINESS_TYPES) {
    const c = T.newCompany({ businessType: bt.id, gst: true }); T.addSampleData(c, '2026-11-27');
    const s = F.fromBooks(c, Acc, '2027-03-31', {});
    const r = F.compute([s], s);
    assert.ok(r.balanced, bt.id + ' diff ' + r.diff);
    assert.strictEqual(Math.round(r.netProfit * 100), Acc.profitAndLoss(c, '2026-04-01', '2027-03-31').netProfit);
  }
});

test('Excel T-format import (synthetic workbook)', () => {
  const cells = {
    P: { A1: 'ABC TRADERS', A2: 'PROFIT & LOSS ACCOUNT FOR THE YEAR ENDED 31-03-2026', A4: 'PARTICULARS', B4: 'AMOUNT', C4: 'PARTICULARS', D4: 'AMOUNT',
      A5: 'TO SALARIES', B5: { v: 300, f: '100+200' }, C5: 'BY FEES', D5: 1000, A6: 'TO DEPRECIATION', B6: 100, A7: 'TO NET PROFIT', B7: { v: 600, f: 'D9-SUM(B5:B6)' },
      A9: 'TOTAL', C9: 'TOTAL', C11: 'FOR ABC TRADERS', C12: 'A. KUMAR', C13: 'PROP.' },
    B: { A1: 'ABC TRADERS', A2: 'BALANCE SHEET AS AT 31ST MARCH 2026', A4: 'LIABILITIES', C4: 'ASSETS',
      A5: 'PROP. CAPITAL', B5: 500, A6: 'ADD NET PROFIT', B6: { v: 600, f: 'Sheet1!B7' }, B7: { v: 1100, f: 'SUM(B5:B6)' }, A8: 'LESS DRAWINGS', B8: 200, B9: { v: 900, f: 'B7-B8' },
      C5: 'FIXED ASSETS', C6: 'Furniture', D6: 1000, C7: 'LESS DEP.', D7: { v: 100, f: 'D6*10/100' }, D8: { v: 900, f: 'D6-D7' },
      A11: 'CURRENT LIABILITIES', A12: 'CREDITORS', B12: 100, C11: 'SUNDRY DEBTORS', D11: 100, A14: 'TOTAL', C14: 'TOTAL' },
  };
  const wrap = o => ({ rows: 16, cell: a => (o[a] === undefined ? undefined : typeof o[a] === 'object' ? o[a] : { v: o[a] }) });
  const p = F.parseWorkbook([wrap(cells.P), wrap(cells.B)]);
  assert.strictEqual(p.statements.length, 1);
  assert.strictEqual(p.signName, 'A. KUMAR');
  const s = p.statements[0], r = F.compute(p.statements, s);
  assert.strictEqual(s.expenses[0].amt, '100+200');
  assert.strictEqual(r.netProfit, 600);
  assert.strictEqual(s.fixedAssets[0].rate, '10');
  assert.ok(r.balanced, 'diff ' + r.diff);
});

console.log(failures ? `\n${failures} failing` : '\nall passed');
process.exit(failures ? 1 : 0);
