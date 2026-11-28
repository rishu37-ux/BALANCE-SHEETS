/*
 * Final Accounts (manual) — Trading & Profit & Loss Account and Balance Sheet
 * in the traditional two-column (T) format, built from figures typed by the
 * user, the way accountants prepare them in Excel for banks / ITR.
 *
 * Every amount is stored as typed (a number or a simple sum such as
 * "116640-54606" or "1428+1473+1357"), and evaluated when computing.
 */
(function (root) {
  'use strict';

  const uid = p => (p || 'f') + '_' + Math.random().toString(36).slice(2, 9);
  const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;

  /** Safely evaluates a number or arithmetic expression (+ - * / and brackets). */
  function evalExpr(s) {
    if (s === null || s === undefined) return 0;
    if (typeof s === 'number') return s;
    s = String(s).trim().replace(/^=/, '').replace(/,/g, '').replace(/×/g, '*').replace(/÷/g, '/');
    if (!s) return 0;
    if (!/^[\d+\-*/().\s]+$/.test(s)) return NaN;
    try {
      // eslint-disable-next-line no-new-func
      const v = Function('"use strict";return (' + s + ');')();
      return typeof v === 'number' && isFinite(v) ? v : NaN;
    } catch (e) { return NaN; }
  }
  const isBlank = s => s === null || s === undefined || String(s).trim() === '';
  const isExpr = s => !isBlank(s) && /[+\-*/()]/.test(String(s).trim().replace(/^-/, '').replace(/^=/, ''));
  const item = (label, amt) => ({ id: uid('i'), label, amt: amt === undefined ? '' : String(amt) });

  const KINDS = ['Actual', 'Estimated', 'Projected', 'Provisional', 'Audited'];

  function fyLabel(yearEnd) {
    const y = +yearEnd.slice(0, 4);
    return `${y - 1}-${String(y).slice(2)}`;
  }
  function longDate(d) {
    const M = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
    const day = +d.slice(8, 10);
    const suf = [11, 12, 13].includes(day % 100) ? 'TH' : ({ 1: 'ST', 2: 'ND', 3: 'RD' }[day % 10] || 'TH');
    return `${day}${suf} ${M[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
  }
  function titles(s) {
    const tag = s.kind && s.kind !== 'Actual' ? ` (${s.kind.toUpperCase()})` : '';
    const dd = s.yearEnd.split('-').reverse().join('-');
    return {
      pl: `${s.trading && s.trading.enabled ? 'TRADING AND ' : ''}PROFIT & LOSS ACCOUNT FOR THE YEAR ENDED ${dd}${tag}`,
      bs: `BALANCE SHEET AS AT ${longDate(s.yearEnd)}${tag}`,
      unit: s.unit === 'lakhs' ? '(Amount in ₹ Lakhs)' : '',
    };
  }

  const STOCK_TYPES = ['retail', 'wholesale', 'manufacturing', 'restaurant', 'generic'];

  function newStatement(c, opts) {
    opts = opts || {};
    const trade = opts.trading !== undefined ? opts.trading : STOCK_TYPES.includes(c.businessType);
    const incomeName = { services: 'SALE OF SERVICES', consultancy: 'PROFESSIONAL / CONSULTANCY FEES', freelancer: 'PROFESSIONAL RECEIPTS' }[c.businessType] || 'SALES';
    const s = {
      id: uid('fs'), kind: opts.kind || 'Actual', yearEnd: opts.yearEnd, unit: opts.unit || 'rupees',
      trading: {
        enabled: trade, openingStock: '', closingStock: '',
        debits: trade ? [item(c.businessType === 'manufacturing' ? 'RAW MATERIAL PURCHASES' : 'PURCHASES'), item('FREIGHT / CARRIAGE INWARD')].concat(c.businessType === 'manufacturing' ? [item('FACTORY WAGES'), item('POWER & FUEL')] : []) : [],
        credits: trade ? [item('SALES')] : [],
      },
      expenses: ['STAFF SALARIES', 'RENT', 'ELECTRICITY CHARGES', 'MOBILE AND INTERNET EXPENSES', 'PRINTING AND STATIONERY', 'BANK INTEREST', 'BANK CHARGES', 'MISC. EXPENSES']
        .map(l => item(l)).concat([Object.assign(item('DEPRECIATION'), { auto: 'dep' })]),
      incomes: trade ? [item('OTHER INCOME')] : [item(incomeName)],
      capital: { label: { partnership: "PARTNERS' CAPITAL", company: 'SHARE CAPITAL & RESERVES' }[c.entityType] || 'PROP. CAPITAL', opening: '', fromId: '', introduced: '', drawings: '' },
      liabSections: [
        { id: uid('s'), title: 'LOANS', items: [item('CC LIMIT')] },
        { id: uid('s'), title: 'CURRENT LIABILITIES', items: [item('SUNDRY CREDITORS'), item('EXPENSES PAYABLE')] },
      ],
      fixedTitle: 'FIXED ASSETS',
      fixedAssets: [
        { id: uid('a'), label: 'Computers, Laptops & Printers', cost: '', rate: '40', dep: '' },
        { id: uid('a'), label: 'Furniture & Fixtures', cost: '', rate: '10', dep: '' },
        { id: uid('a'), label: 'Office Equipment', cost: '', rate: '15', dep: '' },
      ],
      assetSections: [{ id: uid('s'), title: 'CURRENT ASSETS', items: [item('CASH AND BANK BALANCE'), item('SUNDRY DEBTORS')] }],
    };
    return s;
  }

  // ----------------------------------------------------------- computation
  function compute(all, s, depth) {
    depth = depth || 0;
    const v = x => evalExpr(x);
    const bad = [];
    const val = (x, where) => { const n = v(x); if (isNaN(n)) { bad.push(where); return 0; } return n; };
    const sumItems = (list, where) => list.map(i => ({ ...i, value: val(i.amt, `${where}: ${i.label}`) }));

    // Fixed assets & depreciation
    const fixed = s.fixedAssets.map(a => {
      const cost = val(a.cost, a.label);
      const autoDep = cost * (Number(a.rate) || 0) / 100;
      const dep = isBlank(a.dep) ? autoDep : val(a.dep, `Depreciation on ${a.label}`);
      return { ...a, costV: cost, autoDep, depV: dep, net: cost - dep };
    });
    const totalDep = fixed.reduce((t, a) => t + a.depV, 0);

    // Trading account
    const T = s.trading || { enabled: false, debits: [], credits: [] };
    const tr = { enabled: !!T.enabled, opening: 0, closing: 0, debits: [], credits: [], gp: 0, total: 0 };
    if (tr.enabled) {
      tr.opening = val(T.openingStock, 'Opening stock');
      tr.closing = val(T.closingStock, 'Closing stock');
      tr.debits = sumItems(T.debits, 'Trading');
      tr.credits = sumItems(T.credits, 'Trading');
      const dr = tr.opening + tr.debits.reduce((t, i) => t + i.value, 0);
      const cr = tr.closing + tr.credits.reduce((t, i) => t + i.value, 0);
      tr.gp = cr - dr;
      tr.total = Math.max(dr, cr);
    }

    // Profit & loss account
    const expenses = s.expenses.map(i => {
      const auto = i.auto === 'dep' && isBlank(i.amt);
      return { ...i, autoValue: i.auto === 'dep' ? totalDep : undefined, value: auto ? totalDep : val(i.amt, `Expense: ${i.label}`) };
    });
    const incomes = sumItems(s.incomes, 'Income');
    const totalExp = expenses.reduce((t, i) => t + i.value, 0);
    const totalInc = incomes.reduce((t, i) => t + i.value, 0);
    const netProfit = totalInc + (tr.enabled ? tr.gp : 0) - totalExp;
    const drSide = totalExp + (tr.enabled && tr.gp < 0 ? -tr.gp : 0) + (netProfit > 0 ? netProfit : 0);

    // Capital
    const C = s.capital;
    let carried = null, carriedFrom = null;
    if (C.fromId && depth < 20) {
      const prev = all.find(x => x.id === C.fromId);
      if (prev && prev.id !== s.id) { carried = compute(all, prev, depth + 1).capital.closing; carriedFrom = prev; }
    }
    const opening = !isBlank(C.opening) ? val(C.opening, 'Capital') : (carried !== null ? carried : 0);
    const introduced = val(C.introduced, 'Capital introduced');
    const drawings = val(C.drawings, 'Drawings');
    const capital = { opening, carried, carriedFrom, introduced, profit: netProfit, subtotal: opening + introduced + netProfit, drawings };
    capital.closing = capital.subtotal - drawings;

    const sect = (list, where) => list.map(sc => {
      const items = sumItems(sc.items, where);
      return { ...sc, items, total: items.reduce((t, i) => t + i.value, 0) };
    });
    const liab = sect(s.liabSections, 'Liabilities');
    const assets = sect(s.assetSections, 'Assets');
    const closingStock = tr.enabled ? tr.closing : 0;

    const totalLiab = capital.closing + liab.reduce((t, x) => t + x.total, 0);
    const totalAssets = fixed.reduce((t, a) => t + a.net, 0) + assets.reduce((t, x) => t + x.total, 0) + closingStock;
    const diff = r2(totalLiab - totalAssets);
    return {
      trading: tr, expenses, incomes, totalExp, totalInc, netProfit, plTotal: drSide,
      fixed, totalDep, capital, liab, assets, closingStock, totalLiab, totalAssets, diff, balanced: Math.abs(diff) < 0.005, errors: bad,
    };
  }

  // ----------------------------------------------------------- roll forward
  function rollForward(all, s, kind) {
    const r = compute(all, s);
    const n = JSON.parse(JSON.stringify(s));
    n.id = uid('fs'); n.kind = kind || 'Estimated';
    const y = +s.yearEnd.slice(0, 4) + 1; n.yearEnd = `${y}${s.yearEnd.slice(4)}`;
    if (n.yearEnd.slice(5) === '02-29') n.yearEnd = `${y}-02-28`;
    n.capital.fromId = s.id; n.capital.opening = ''; n.capital.introduced = '';
    n.fixedAssets = r.fixed.map(a => ({ id: uid('a'), label: a.label, cost: String(Math.round(a.net * 1e6) / 1e6), rate: a.rate, dep: '' }));
    if (n.trading && n.trading.enabled) { n.trading.openingStock = String(Math.round(r.trading.closing * 1e6) / 1e6); }
    const reid = list => list.forEach(i => { i.id = uid('i'); });
    [n.expenses, n.incomes, n.trading.debits, n.trading.credits].forEach(reid);
    n.liabSections.concat(n.assetSections).forEach(sc => { sc.id = uid('s'); reid(sc.items); });
    n.expenses.forEach(i => { if (i.auto === 'dep') i.amt = ''; });
    return n;
  }

  // ----------------------------------------------------------- from books
  /** Builds a statement from the double-entry books (Acc engine). */
  function fromBooks(c, Acc, yearEnd, opts) {
    const fs = Acc.fyStart(yearEnd, c.fyStartMonth);
    const s = newStatement(c, Object.assign({}, opts, { yearEnd }));
    const pl = Acc.profitAndLoss(c, fs, yearEnd);
    const up = x => x.toUpperCase();
    const fromP = p => String(p / 100);
    const toItems = rows => rows.map(r => item(up(r.label), fromP(r.amount)));

    s.trading.enabled = pl.hasStock || pl.purchases.length > 0 || pl.directExp.length > 0;
    if (s.trading.enabled) {
      s.trading.openingStock = fromP(pl.openingStock);
      s.trading.closingStock = fromP(pl.closingStock);
      s.trading.debits = toItems(pl.purchases).concat(toItems(pl.directExp));
      if (pl.stockJournal) s.trading.debits.push(item('STOCK PURCHASED (DIRECT)', fromP(pl.stockJournal)));
      s.trading.credits = toItems(pl.revenue);
      s.incomes = toItems(pl.otherIncome);
    } else {
      s.trading.debits = []; s.trading.credits = [];
      s.incomes = toItems(pl.revenue).concat(toItems(pl.otherIncome));
    }
    s.expenses = toItems(pl.indirectExp);

    // Capital: owner's accounts (capital & reserves groups); drawings shown separately.
    const isDraw = a => /drawing/i.test(a.name);
    const capAccs = c.accounts.filter(a => a.groupId === 'capital' || a.groupId === 'reserves');
    const bOpen = Acc.balancesUpTo(c, Acc.addDays(fs, -1));
    const mv = Acc.movements(c, fs, yearEnd);
    const prior = Acc.profitUpToP(c, Acc.addDays(fs, -1));
    const openingP = capAccs.reduce((t, a) => t - bOpen[a.id], 0) + prior;
    const drawP = capAccs.filter(isDraw).reduce((t, a) => t + mv[a.id], 0);
    const introP = capAccs.filter(a => !isDraw(a)).reduce((t, a) => t - mv[a.id], 0);
    s.capital.opening = fromP(openingP); s.capital.drawings = drawP ? fromP(drawP) : ''; s.capital.introduced = introP ? fromP(introP) : '';

    // Balance sheet items (closing balances)
    const b = Acc.balancesUpTo(c, yearEnd);
    const rows = (groups, sign) => c.accounts.filter(a => groups.includes(a.groupId) && b[a.id] !== 0)
      .map(a => item(up(a.name), fromP(sign * b[a.id])));
    s.liabSections = [
      { id: uid('s'), title: 'LOANS', items: rows(['ltloan', 'ncliab', 'stloan'], -1) },
      { id: uid('s'), title: 'CURRENT LIABILITIES', items: rows(['creditors', 'duties', 'provisions', 'othercl'], -1) },
    ].filter(x => x.items.length);
    s.fixedAssets = [];
    s.expenses.forEach(e => { if (/^DEPRECIATION$/.test(e.label)) e.auto = undefined; });
    const fixedRows = rows(['fixed', 'invest', 'ncasset'], 1);
    s.assetSections = [
      { id: uid('s'), title: 'FIXED ASSETS & INVESTMENTS (NET)', items: fixedRows },
      { id: uid('s'), title: 'CURRENT ASSETS', items: rows(['debtors', 'cash', 'bank', 'loansadv', 'otherca'], 1)
        .concat(!s.trading.enabled ? rows(['stock'], 1) : []) },
    ].filter(x => x.items.length);
    return s;
  }

  // ----------------------------------------------------------- Excel import
  /**
   * sheets: [{ name, cell(addr) -> {v, f} | undefined, rows }]
   * Recognises T-format sheets: "...PROFIT & LOSS..." (TO ... | BY ...) and
   * "BALANCE SHEET" (LIABILITIES | ASSETS) with columns A/B and C/D.
   */
  function parseWorkbook(sheets) {
    const out = { heading: '', signFor: '', signName: '', signDesig: '', statements: [] };
    const txt = x => (x && x.v !== undefined && x.v !== null ? String(x.v).trim() : '');
    const amtOf = x => {
      if (!x) return '';
      if (x.f) {
        const f = String(x.f).replace(/^=/, '');
        if (/^[\d+\-*/().\s]+$/.test(f)) return f;
        return null; // a formula that refers to other cells: computed by us
      }
      if (typeof x.v === 'number') return String(x.v);
      const n = evalExpr(x.v); return isNaN(n) || txt(x) === '' ? '' : String(n);
    };
    const yearEndOf = t => {
      let m = t.match(/(\d{1,2})[-./](\d{1,2})[-./](\d{4})/);
      if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      const M = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
      m = t.toUpperCase().match(/(\d{1,2})\s*(?:ST|ND|RD|TH)?\s+([A-Z]{3})[A-Z]*,?\s+(\d{4})/);
      if (m && M.includes(m[2])) return `${m[3]}-${String(M.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      return null;
    };
    const kindOf = t => (KINDS.find(k => k !== 'Actual' && t.toUpperCase().includes(k.toUpperCase())) || 'Actual');
    let current = null;

    sheets.forEach(sh => {
      let title = '', titleRow = 0;
      for (let r = 1; r <= 6; r++) {
        const t = txt(sh.cell('A' + r)) + ' ' + txt(sh.cell('B' + r));
        if (/PROFIT|BALANCE\s*SHEET|TRADING/i.test(t)) { title = t.trim(); titleRow = r; break; }
      }
      if (!title) return;
      if (!out.heading && titleRow > 1) out.heading = txt(sh.cell('A1'));
      const isPL = /PROFIT|TRADING/i.test(title) && !/BALANCE\s*SHEET/i.test(title);
      let start = titleRow + 1;
      for (let r = titleRow + 1; r <= titleRow + 6; r++) {
        if (/PARTICULARS|LIABILITIES|AMOUNT/i.test(txt(sh.cell('A' + r)) + txt(sh.cell('B' + r)))) { start = r + 1; break; }
      }
      let end = start;
      const left = [], right = [];
      for (let r = start; r <= sh.rows; r++) {
        const a = txt(sh.cell('A' + r)), c = txt(sh.cell('C' + r));
        if (/^TOTAL/i.test(a) || /^TOTAL/i.test(c)) { end = r; break; }
        left.push({ label: a, cell: sh.cell('B' + r) });
        right.push({ label: c, cell: sh.cell('D' + r) });
        end = r;
      }
      // signature block after totals
      const sig = [];
      for (let r = end + 1; r <= sh.rows; r++) { const t = txt(sh.cell('C' + r)) || txt(sh.cell('A' + r)); if (t) sig.push(t); }
      if (sig.length && !out.signFor) { out.signFor = sig[0] || ''; out.signName = sig[1] || ''; out.signDesig = sig[2] || ''; }

      if (isPL) {
        const s = {
          id: uid('fs'), kind: kindOf(title), yearEnd: yearEndOf(title) || '2026-03-31', unit: 'rupees',
          trading: { enabled: false, openingStock: '', closingStock: '', debits: [], credits: [] },
          expenses: [], incomes: [], capital: { label: 'PROP. CAPITAL', opening: '', fromId: '', introduced: '', drawings: '' },
          liabSections: [], fixedTitle: 'FIXED ASSETS', fixedAssets: [], assetSections: [], _plCache: null,
        };
        const hasGP = left.concat(right).some(x => /GROSS\s*(PROFIT|LOSS)/i.test(x.label));
        const side = (rows, dr) => {
          let phase = hasGP ? 'trading' : 'pl';
          rows.forEach(x => {
            const label = x.label.replace(/^(TO|BY)\s+/i, '').trim();
            if (!label) return;
            if (/GROSS\s*(PROFIT|LOSS)/i.test(label)) { phase = 'pl'; return; }
            if (/NET\s*(PROFIT|LOSS)/i.test(label)) { if (dr) s._plCache = x.cell && typeof x.cell.v === 'number' ? x.cell.v : null; return; }
            let amt = amtOf(x.cell);
            if (/OPENING\s*STOCK/i.test(label)) { s.trading.enabled = true; s.trading.openingStock = amt || ''; return; }
            if (/CLOSING\s*STOCK/i.test(label)) { s.trading.enabled = true; s.trading.closingStock = amt || ''; return; }
            const it = item(label, amt === null ? '' : amt);
            if (/DEPRECIATION/i.test(label)) { it.auto = 'dep'; if (amt === null) it.amt = ''; }
            else if (amt === null) it.amt = x.cell && typeof x.cell.v === 'number' ? String(x.cell.v) : '';
            if (phase === 'trading') (dr ? s.trading.debits : s.trading.credits).push(it);
            else (dr ? s.expenses : s.incomes).push(it);
          });
        };
        side(left, true); side(right, false);
        if (hasGP) s.trading.enabled = true;
        const maxV = Math.max(0, ...s.expenses.concat(s.incomes).map(i => evalExpr(i.amt) || 0));
        if (maxV > 0 && maxV < 1000) s.unit = 'lakhs';
        out.statements.push(s); current = s;
      } else {
        let s = current;
        if (!s || s._hasBS) {
          s = newStatement({ businessType: 'services', entityType: 'proprietor' }, { yearEnd: yearEndOf(title) || '2026-03-31', kind: kindOf(title), trading: false });
          s.expenses = []; s.incomes = [];
          out.statements.push(s);
        }
        s._hasBS = true;
        s.liabSections = []; s.fixedAssets = []; s.assetSections = [];
        // Liabilities
        let sec = null, seenCapital = false;
        left.forEach(x => {
          const label = x.label.trim(); const amt = amtOf(x.cell);
          const has = x.cell && x.cell.v !== undefined && x.cell.v !== null && txt(x.cell) !== '';
          if (!label) return; // subtotal rows
          if (!seenCapital && /CAPITAL/i.test(label)) {
            seenCapital = true; s.capital.label = label;
            if (amt === null) s.capital.fromId = '__prev';
            s.capital.opening = amt === null ? '' : amt;
            return;
          }
          if (/NET\s*(PROFIT|LOSS)/i.test(label)) return;
          if (/DRAWING/i.test(label)) { s.capital.drawings = amt === null ? (has ? String(x.cell.v) : '') : amt; return; }
          if (/CAPITAL\s*INTRODUCED|ADDITION/i.test(label)) { s.capital.introduced = amt || ''; return; }
          if (!has) { sec = { id: uid('s'), title: label, items: [] }; s.liabSections.push(sec); return; }
          if (!sec) { sec = { id: uid('s'), title: '', items: [] }; s.liabSections.push(sec); }
          sec.items.push(item(label, amt === null ? String(x.cell.v) : amt));
        });
        // Assets
        sec = null;
        for (let i = 0; i < right.length; i++) {
          const x = right[i]; const label = x.label.trim();
          const has = x.cell && x.cell.v !== undefined && x.cell.v !== null && txt(x.cell) !== '';
          if (!label) continue;
          const next = right[i + 1];
          if (next && /LESS\s*:?\s*DEP/i.test(next.label)) {
            const f = next.cell && next.cell.f ? String(next.cell.f) : '';
            const m = f.match(/\*\s*([\d.]+)\s*\/\s*100/) || f.match(/\*\s*([\d.]+)\s*%/) || next.label.match(/([\d.]+)\s*%/);
            const amt = amtOf(x.cell);
            const a = { id: uid('a'), label, cost: amt === null ? String(x.cell.v) : amt, rate: m ? m[1] : '', dep: '' };
            const depV = next.cell && typeof next.cell.v === 'number' ? next.cell.v : null;
            if (!m && depV !== null) a.dep = String(depV);
            else if (m && depV !== null && Math.abs(evalExpr(a.cost) * Number(m[1]) / 100 - depV) > 1e-6) a.dep = String(Math.round(depV * 1e6) / 1e6);
            s.fixedAssets.push(a);
            i++;
            if (right[i + 1] && !right[i + 1].label.trim()) i++; // net value row
            continue;
          }
          if (/^CLOSING\s*STOCK/i.test(label) && s.trading.enabled) continue;
          if (!has) { sec = { id: uid('s'), title: label, items: [] }; s.assetSections.push(sec); continue; }
          if (!sec) { sec = { id: uid('s'), title: '', items: [] }; s.assetSections.push(sec); }
          const amt = amtOf(x.cell);
          sec.items.push(item(label, amt === null ? String(x.cell.v) : amt));
        }
        s.liabSections = s.liabSections.filter(z => z.items.length || z.title);
        s.assetSections = s.assetSections.filter(z => z.items.length);
        if (!s.fixedAssets.length) s.fixedTitle = 'FIXED ASSETS';
      }
    });
    // Link capital of a statement to the previous statement when the sheet used a formula
    out.statements.forEach((s, i) => {
      if (s.capital.fromId === '__prev') s.capital.fromId = i > 0 ? out.statements[i - 1].id : '';
      delete s._hasBS; delete s._plCache;
    });
    return out;
  }

  const api = { evalExpr, isBlank, isExpr, item, uid, KINDS, fyLabel, titles, newStatement, compute, rollForward, fromBooks, parseWorkbook, r2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Finals = api;
})(typeof window !== 'undefined' ? window : globalThis);
