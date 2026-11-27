/*
 * Accounting engine — double-entry bookkeeping.
 *
 * Everything is computed from three inputs per company:
 *   - accounts (with opening balances for balance-sheet accounts)
 *   - journal entries (every entry must have equal debits and credits)
 *   - optional closing-stock valuations (periodic inventory method)
 *
 * All amounts are handled internally as integer paise (1/100 of the
 * currency unit) so totals never drift because of floating point.
 * Signed balances follow the convention: Debit = positive, Credit = negative.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- groups
  // type: asset | liability | equity | income | expense
  // bs:   Balance-sheet heading (Schedule III style)  funds | ncl | cl | nca | ca
  // pl:   P&L heading  direct | indirect
  const GROUPS = [
    { id: 'capital',     name: 'Capital / Share Capital',               type: 'equity',    bs: 'funds' },
    { id: 'reserves',    name: 'Reserves & Surplus',                    type: 'equity',    bs: 'funds' },
    { id: 'ltloan',      name: 'Long-term Borrowings',                  type: 'liability', bs: 'ncl' },
    { id: 'ncliab',      name: 'Other Long-term Liabilities',           type: 'liability', bs: 'ncl' },
    { id: 'stloan',      name: 'Short-term Borrowings (OD / CC)',       type: 'liability', bs: 'cl' },
    { id: 'creditors',   name: 'Trade Payables (Sundry Creditors)',     type: 'liability', bs: 'cl' },
    { id: 'duties',      name: 'Duties & Taxes Payable',                type: 'liability', bs: 'cl' },
    { id: 'provisions',  name: 'Provisions & Outstanding Expenses',     type: 'liability', bs: 'cl' },
    { id: 'othercl',     name: 'Other Current Liabilities',             type: 'liability', bs: 'cl' },
    { id: 'fixed',       name: 'Fixed Assets (Property, Plant & Equipment)', type: 'asset', bs: 'nca' },
    { id: 'invest',      name: 'Investments',                           type: 'asset',     bs: 'nca' },
    { id: 'ncasset',     name: 'Other Non-current Assets',              type: 'asset',     bs: 'nca' },
    { id: 'stock',       name: 'Inventory (Stock-in-Hand)',             type: 'asset',     bs: 'ca' },
    { id: 'debtors',     name: 'Trade Receivables (Sundry Debtors)',    type: 'asset',     bs: 'ca' },
    { id: 'cash',        name: 'Cash-in-Hand',                          type: 'asset',     bs: 'ca' },
    { id: 'bank',        name: 'Bank Accounts',                         type: 'asset',     bs: 'ca' },
    { id: 'loansadv',    name: 'Short-term Loans & Advances',           type: 'asset',     bs: 'ca' },
    { id: 'otherca',     name: 'Other Current Assets',                  type: 'asset',     bs: 'ca' },
    { id: 'sales',       name: 'Revenue from Operations',               type: 'income',    pl: 'direct' },
    { id: 'otherinc',    name: 'Other Income',                          type: 'income',    pl: 'indirect' },
    { id: 'purchases',   name: 'Purchases',                             type: 'expense',   pl: 'direct' },
    { id: 'directexp',   name: 'Direct Expenses',                       type: 'expense',   pl: 'direct' },
    { id: 'indirectexp', name: 'Indirect Expenses',                     type: 'expense',   pl: 'indirect' },
  ];
  const GROUP_MAP = Object.fromEntries(GROUPS.map(g => [g.id, g]));

  const BS_HEADINGS = {
    funds: "Owners' / Shareholders' Funds",
    ncl: 'Non-current Liabilities',
    cl: 'Current Liabilities',
    nca: 'Non-current Assets',
    ca: 'Current Assets',
  };

  // ---------------------------------------------------------------- helpers
  const toP = v => Math.round((Number(v) || 0) * 100);

  function addDays(dateStr, n) {
    const d = new Date(dateStr + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function addYears(dateStr, n) {
    const y = +dateStr.slice(0, 4) + n;
    let s = y + dateStr.slice(4);
    // 29 Feb in a non-leap year -> 28 Feb
    if (s.slice(5) === '02-29' && new Date(s + 'T00:00:00Z').getUTCMonth() !== 1) s = y + '-02-28';
    return s;
  }
  function fyStart(dateStr, startMonth) {
    const sm = startMonth || 4;
    const y = +dateStr.slice(0, 4), m = +dateStr.slice(5, 7);
    const sy = m >= sm ? y : y - 1;
    return `${sy}-${String(sm).padStart(2, '0')}-01`;
  }
  function fyEnd(dateStr, startMonth) {
    return addDays(addYears(fyStart(dateStr, startMonth), 1), -1);
  }
  function isValidDate(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
      new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
  }

  const groupOf = acc => GROUP_MAP[acc.groupId];
  const isPL = acc => { const g = groupOf(acc); return !!g && (g.type === 'income' || g.type === 'expense'); };
  const isStock = acc => acc.groupId === 'stock';

  function openingP(acc) {
    if (isPL(acc)) return 0;
    const p = toP(acc.opening);
    return acc.openingSide === 'Cr' ? -p : p;
  }

  function sortedEntries(c) {
    return c.entries.slice().sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : (a.seq || 0) - (b.seq || 0));
  }

  // ---------------------------------------------------------------- balances
  /** Signed closing balances (opening + entries up to `date` inclusive). */
  function balancesUpTo(c, date) {
    const b = {};
    c.accounts.forEach(a => { b[a.id] = openingP(a); });
    c.entries.forEach(e => {
      if (date && e.date > date) return;
      e.lines.forEach(l => {
        if (!(l.accountId in b)) b[l.accountId] = 0;
        b[l.accountId] += toP(l.dr) - toP(l.cr);
      });
    });
    return b;
  }

  /** Signed movements of entries dated between from and to (inclusive). */
  function movements(c, from, to) {
    const b = {};
    c.accounts.forEach(a => { b[a.id] = 0; });
    c.entries.forEach(e => {
      if ((from && e.date < from) || (to && e.date > to)) return;
      e.lines.forEach(l => {
        if (!(l.accountId in b)) b[l.accountId] = 0;
        b[l.accountId] += toP(l.dr) - toP(l.cr);
      });
    });
    return b;
  }

  function openingDifferenceP(c) {
    return c.accounts.reduce((s, a) => s + openingP(a), 0);
  }

  // ---------------------------------------------------------------- stock
  function bookStockP(c, date) {
    const b = balancesUpTo(c, date);
    return c.accounts.filter(isStock).reduce((s, a) => s + b[a.id], 0);
  }
  /** Latest physical stock valuation on or before `date`, or null. */
  function valuationAt(c, date) {
    let best = null;
    (c.stockValuations || []).forEach(v => {
      if (v.date <= date && (!best || v.date > best.date)) best = v;
    });
    return best ? toP(best.value) : null;
  }
  function stockAdjP(c, date) {
    const v = valuationAt(c, date);
    return v === null ? 0 : v - bookStockP(c, date);
  }
  function hasStock(c) {
    return c.accounts.some(isStock) || (c.stockValuations || []).length > 0;
  }

  // ---------------------------------------------------------------- profit
  function bookProfitUpToP(c, date) {
    const b = balancesUpTo(c, date);
    return -c.accounts.filter(isPL).reduce((s, a) => s + b[a.id], 0);
  }
  /** Cumulative net profit from inception to `date` (incl. stock valuation). */
  function profitUpToP(c, date) {
    return bookProfitUpToP(c, date) + stockAdjP(c, date);
  }

  // ---------------------------------------------------------------- reports
  function accountsIn(c, groupId) {
    return c.accounts.filter(a => a.groupId === groupId);
  }

  /** Profit & Loss (with Trading account section) for a period. */
  function profitAndLoss(c, from, to) {
    const mv = movements(c, from, to);
    const prev = addDays(from, -1);
    const rows = (groupId, sign) => accountsIn(c, groupId)
      .map(a => ({ key: a.id, label: a.name, amount: sign * mv[a.id] }))
      .filter(r => r.amount !== 0);
    const sum = rs => rs.reduce((s, r) => s + r.amount, 0);

    const revenue = rows('sales', -1);
    const purchases = rows('purchases', 1);
    const directExp = rows('directexp', 1);
    const otherIncome = rows('otherinc', -1);
    const indirectExp = rows('indirectexp', 1);

    const stock = hasStock(c);
    const bookOpen = bookStockP(c, prev), bookClose = bookStockP(c, to);
    const vOpen = valuationAt(c, prev), vClose = valuationAt(c, to);
    const openingStock = stock ? (vOpen !== null ? vOpen : bookOpen) : 0;
    const closingStock = stock ? (vClose !== null ? vClose : bookClose) : 0;
    const stockJournal = stock ? bookClose - bookOpen : 0; // stock bought/adjusted directly via journal

    const totalRevenue = sum(revenue);
    const costOfSales = openingStock + stockJournal + sum(purchases) + sum(directExp) - closingStock;
    const grossProfit = totalRevenue - costOfSales;
    const totalOtherIncome = sum(otherIncome);
    const totalIndirect = sum(indirectExp);
    const netProfit = grossProfit + totalOtherIncome - totalIndirect;

    return {
      from, to, hasStock: stock,
      revenue, purchases, directExp, otherIncome, indirectExp,
      openingStock, closingStock, stockJournal,
      totalRevenue, totalPurchases: sum(purchases), totalDirectExp: sum(directExp),
      costOfSales, grossProfit, totalOtherIncome, totalIndirect, netProfit,
      totalIncome: totalRevenue + totalOtherIncome,
    };
  }

  /** Balance sheet as on a date (Schedule III grouping). */
  function balanceSheet(c, asOf) {
    const fs = fyStart(asOf, c.fyStartMonth);
    const b = balancesUpTo(c, asOf);
    const vClose = valuationAt(c, asOf);
    const groups = {};

    GROUPS.filter(g => g.bs).forEach(g => {
      const sign = g.type === 'asset' ? 1 : -1;
      let rows = accountsIn(c, g.id)
        .map(a => ({ key: a.id, label: a.name, amount: sign * b[a.id] }))
        .filter(r => r.amount !== 0);
      if (g.id === 'stock' && vClose !== null) {
        const stockAccs = accountsIn(c, 'stock');
        rows = [{
          key: stockAccs.length === 1 ? stockAccs[0].id : '_stock',
          label: (stockAccs.length === 1 ? stockAccs[0].name : 'Closing Stock') + ' (as per valuation)',
          amount: vClose,
        }].filter(r => r.amount !== 0);
      }
      groups[g.id] = rows;
    });

    const priorProfit = profitUpToP(c, addDays(fs, -1));
    const currentProfit = profitUpToP(c, asOf) - priorProfit;
    if (priorProfit !== 0) groups.reserves.push({ key: '_pl_bf', label: 'Profit & Loss A/c (brought forward)', amount: priorProfit });
    groups.reserves.push({ key: '_pl_cur', label: currentProfit >= 0 ? 'Net Profit for the period' : 'Net Loss for the period', amount: currentProfit, pl: true });

    const sumGroup = id => groups[id].reduce((s, r) => s + r.amount, 0);
    const headings = {};
    Object.keys(BS_HEADINGS).forEach(h => {
      const gs = GROUPS.filter(g => g.bs === h).map(g => ({
        id: g.id, name: g.name, rows: groups[g.id], total: sumGroup(g.id),
      }));
      headings[h] = { title: BS_HEADINGS[h], groups: gs, total: gs.reduce((s, g) => s + g.total, 0) };
    });

    let totalAssets = headings.nca.total + headings.ca.total;
    let totalLiabilities = headings.funds.total + headings.ncl.total + headings.cl.total;
    const difference = totalAssets - totalLiabilities; // only non-zero if opening balances don't tally
    return {
      asOf, fyStart: fs, headings, priorProfit, currentProfit,
      totalAssets, totalLiabilities, difference,
      balanced: difference === 0,
    };
  }

  /** Trial balance as on a date (P&L accounts for the financial year to date). */
  function trialBalance(c, asOf) {
    const fs = fyStart(asOf, c.fyStartMonth);
    const b = balancesUpTo(c, asOf);
    const mv = movements(c, fs, asOf);
    const rows = [];
    GROUPS.forEach(g => {
      accountsIn(c, g.id).forEach(a => {
        const v = isPL(a) ? mv[a.id] : b[a.id];
        if (v !== 0) rows.push({ key: a.id, label: a.name, group: g.name, dr: v > 0 ? v : 0, cr: v < 0 ? -v : 0 });
      });
    });
    const prior = bookProfitUpToP(c, addDays(fs, -1));
    if (prior !== 0) rows.push({ key: '_pl_bf', label: 'Profit & Loss A/c (opening)', group: 'Reserves & Surplus', dr: prior < 0 ? -prior : 0, cr: prior > 0 ? prior : 0 });
    const od = openingDifferenceP(c);
    if (od !== 0) rows.push({ key: '_od', label: 'Difference in Opening Balances', group: 'Suspense', dr: od < 0 ? -od : 0, cr: od > 0 ? od : 0 });
    const totalDr = rows.reduce((s, r) => s + r.dr, 0);
    const totalCr = rows.reduce((s, r) => s + r.cr, 0);
    return { asOf, fyStart: fs, rows, totalDr, totalCr, balanced: totalDr === totalCr, closingStockMemo: valuationAt(c, asOf) };
  }

  /** Ledger of one account for a period with running balance. */
  function ledger(c, accountId, from, to) {
    const acc = c.accounts.find(a => a.id === accountId);
    if (!acc) return null;
    const nameOf = id => (c.accounts.find(a => a.id === id) || { name: '(deleted)' }).name;
    let opening;
    if (isPL(acc)) {
      const fs = fyStart(from, c.fyStartMonth);
      opening = fs < from ? movements(c, fs, addDays(from, -1))[accountId] || 0 : 0;
    } else {
      opening = balancesUpTo(c, addDays(from, -1))[accountId] || 0;
    }
    let run = opening, totalDr = 0, totalCr = 0;
    const rows = [];
    sortedEntries(c).forEach(e => {
      if (e.date < from || e.date > to) return;
      const mine = e.lines.filter(l => l.accountId === accountId);
      if (!mine.length) return;
      const others = [...new Set(e.lines.filter(l => l.accountId !== accountId).map(l => nameOf(l.accountId)))];
      mine.forEach(l => {
        const dr = toP(l.dr), cr = toP(l.cr);
        run += dr - cr; totalDr += dr; totalCr += cr;
        rows.push({ entryId: e.id, date: e.date, type: e.type, ref: e.ref, narration: e.narration,
          particulars: others.join(', ') || '—', dr, cr, balance: run });
      });
    });
    return { account: acc, from, to, opening, rows, totalDr, totalCr, closing: run };
  }

  /** Returns a list of human-readable problems with an entry (empty = OK). */
  function validateEntry(c, e) {
    const errs = [];
    if (!isValidDate(e.date)) errs.push('Enter a valid date.');
    const lines = (e.lines || []).filter(l => l.accountId || toP(l.dr) || toP(l.cr));
    if (lines.length < 2) errs.push('An entry needs at least one debit and one credit line.');
    let dr = 0, cr = 0;
    lines.forEach((l, i) => {
      const d = toP(l.dr), k = toP(l.cr);
      if (!l.accountId || !c.accounts.some(a => a.id === l.accountId)) errs.push(`Line ${i + 1}: choose an account.`);
      if (d < 0 || k < 0) errs.push(`Line ${i + 1}: amounts cannot be negative.`);
      if (d && k) errs.push(`Line ${i + 1}: use either Debit or Credit, not both.`);
      if (!d && !k) errs.push(`Line ${i + 1}: enter an amount.`);
      dr += d; cr += k;
    });
    if (!lines.some(l => toP(l.dr) > 0) || !lines.some(l => toP(l.cr) > 0)) errs.push('An entry needs at least one debit and one credit.');
    if (dr !== cr) errs.push(`Debits (${(dr / 100).toFixed(2)}) and credits (${(cr / 100).toFixed(2)}) must be equal.`);
    return errs;
  }

  /** Key ratios for the dashboard. */
  function ratios(c, from, to) {
    const bs = balanceSheet(c, to);
    const pl = profitAndLoss(c, from, to);
    const h = bs.headings;
    const g = id => { for (const k in h) { const x = h[k].groups.find(gg => gg.id === id); if (x) return x.total; } return 0; };
    const ca = h.ca.total, cl = h.cl.total;
    const debt = g('ltloan') + g('stloan');
    const equity = h.funds.total;
    const div = (a, b) => (b === 0 ? null : a / b);
    return {
      currentRatio: div(ca, cl),
      quickRatio: div(ca - g('stock'), cl),
      debtEquity: div(debt, equity),
      grossMargin: div(pl.grossProfit, pl.totalRevenue),
      netMargin: div(pl.netProfit, pl.totalRevenue),
      cash: g('cash') + g('bank'),
      receivables: g('debtors'),
      payables: g('creditors'),
      workingCapital: ca - cl,
    };
  }

  const api = {
    GROUPS, GROUP_MAP, BS_HEADINGS,
    toP, addDays, addYears, fyStart, fyEnd, isValidDate,
    isPL, isStock, openingP, sortedEntries,
    balancesUpTo, movements, openingDifferenceP,
    bookStockP, valuationAt, stockAdjP, hasStock,
    bookProfitUpToP, profitUpToP,
    profitAndLoss, balanceSheet, trialBalance, ledger, validateEntry, ratios,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Acc = api;
})(typeof window !== 'undefined' ? window : globalThis);
