/* Balance Sheet Studio — user interface */
(function () {
  'use strict';
  const A = window.Acc, T = window.Templates;
  const STORE = 'balance-sheet-studio:v1';
  const $ = s => document.querySelector(s);
  const app = $('#app');

  // ------------------------------------------------------------ utilities
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const round2 = v => Math.round((Number(v) || 0) * 100) / 100;
  const fmtDate = s => (s ? s.split('-').reverse().join('-') : '');

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (s && Array.isArray(s.companies)) return s;
    } catch (e) { /* ignore */ }
    return { companies: [], activeId: null };
  }
  let db = load();
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(db)); }
    catch (e) { toast('⚠️ Could not save in this browser. Please export a backup from Settings.'); }
  }
  const co = () => db.companies.find(c => c.id === db.activeId) || null;
  const accName = (c, id) => (c.accounts.find(a => a.id === id) || { name: '(deleted account)' }).name;

  function locale() { const c = co(); return c && c.currency !== 'INR' ? 'en-US' : 'en-IN'; }
  function money(p) {
    const s = (Math.abs(p) / 100).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return p < 0 ? `(${s})` : s;
  }
  const m = p => `<span class="${p < 0 ? 'neg' : ''}">${money(p)}</span>`;
  function curr(p) {
    const c = co();
    try { return new Intl.NumberFormat(locale(), { style: 'currency', currency: (c && c.currency) || 'INR', maximumFractionDigits: 0 }).format(p / 100); }
    catch (e) { return money(p); }
  }
  const drcr = p => (p === 0 ? '0.00' : money(Math.abs(p)) + (p > 0 ? ' Dr' : ' Cr'));
  const symbol = () => { try { return (0).toLocaleString(locale(), { style: 'currency', currency: co().currency }).replace(/[\d.,\s]/g, ''); } catch (e) { return ''; } };

  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function download(name, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const csv = rows => rows.map(r => r.map(v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');
  const pc = p => (p / 100).toFixed(2);

  const modal = $('#modal');
  function openModal(html) { $('#modalBody').innerHTML = html; if (!modal.open) modal.showModal(); }
  function closeModal() { modal.close(); }

  // ------------------------------------------------------------ UI state
  const ui = { tab: 'dashboard', from: null, to: null, ledgerAcc: null, bsFormat: 'vertical', compare: false, search: '', draft: null, lastCsv: null };
  function resetPeriod() {
    const c = co(); const t = todayISO();
    ui.from = A.fyStart(t, c ? c.fyStartMonth : 4); ui.to = t;
  }
  resetPeriod();

  const TABS = [
    ['dashboard', 'Dashboard'], ['finals', 'Final Accounts (Excel style)'], ['entries', 'Entries / Vouchers'], ['accounts', 'Accounts & Opening'],
    ['ledger', 'Ledger'], ['tb', 'Trial Balance'], ['pl', 'Profit & Loss'], ['bs', 'Balance Sheet'], ['settings', 'Settings & Stock'],
  ];

  // Voucher types for simple entry. dr/cr = suggested account groups.
  const VOUCHERS = {
    Sales:    { hi: 'बिक्री', dr: { label: 'Received in / Sold to (Cash, Bank or Customer)', groups: ['cash', 'bank', 'debtors', 'otherca'] },
                cr: { label: 'Sales / Income account', groups: ['sales'] }, gst: 'out', amt: 'Sale value (before GST)' },
    Purchase: { hi: 'खरीद', dr: { label: 'Purchase account (goods / stock / asset)', groups: ['purchases', 'stock', 'directexp', 'fixed'] },
                cr: { label: 'Paid from / Bought from (Cash, Bank or Supplier)', groups: ['cash', 'bank', 'creditors'] }, gst: 'in', amt: 'Purchase value (before GST)' },
    Receipt:  { hi: 'पैसा मिला', dr: { label: 'Money received in', groups: ['cash', 'bank'] },
                cr: { label: 'Received from / for', groups: ['debtors', 'otherinc', 'sales', 'capital', 'ltloan', 'stloan', 'othercl', 'loansadv'] }, amt: 'Amount received' },
    Payment:  { hi: 'पैसा दिया', dr: { label: 'Paid to / for', groups: ['creditors', 'indirectexp', 'directexp', 'capital', 'ltloan', 'stloan', 'provisions', 'duties', 'fixed', 'loansadv', 'otherca'] },
                cr: { label: 'Paid from', groups: ['cash', 'bank', 'stloan'] }, amt: 'Amount paid' },
    Expense:  { hi: 'खर्चा', dr: { label: 'Expense head', groups: ['indirectexp', 'directexp'] },
                cr: { label: 'Paid from / Payable to', groups: ['cash', 'bank', 'creditors', 'provisions'] }, gst: 'in', amt: 'Expense amount (before GST)' },
    Contra:   { hi: 'कैश ↔ बैंक', dr: { label: 'Transfer to', groups: ['cash', 'bank', 'stloan'] },
                cr: { label: 'Transfer from', groups: ['cash', 'bank', 'stloan'] }, amt: 'Amount' },
    Journal:  { hi: 'जर्नल', journal: true },
  };
  const REF_PREFIX = { Sales: 'SL', Purchase: 'PU', Receipt: 'RC', Payment: 'PY', Expense: 'EX', Contra: 'CT', Journal: 'JV' };

  function nextRef(type) {
    const c = co(); const n = c.entries.filter(e => e.type === type).length + 1;
    return `${REF_PREFIX[type] || 'V'}-${String(n).padStart(4, '0')}`;
  }
  function firstIn(c, groups) {
    for (const g of groups) { const a = c.accounts.find(x => x.groupId === g); if (a) return a.id; }
    return '';
  }
  function newDraft(type, keepDate) {
    const c = co(); const v = VOUCHERS[type];
    return {
      type, mode: v.journal ? 'journal' : 'simple', editId: null,
      date: keepDate || todayISO(), ref: nextRef(type), narration: '',
      dr: v.dr ? firstIn(c, v.dr.groups) : '', cr: v.cr ? firstIn(c, v.cr.groups) : '',
      amount: '', gstRate: '0', igst: false,
      lines: [{ accountId: '', dr: '', cr: '' }, { accountId: '', dr: '', cr: '' }],
    };
  }

  function accountOptions(c, selected, suggested) {
    const opt = a => `<option value="${a.id}"${a.id === selected ? ' selected' : ''}>${esc(a.name)}</option>`;
    let html = '<option value="">— select account —</option>';
    let rest = c.accounts;
    if (suggested) {
      const sug = c.accounts.filter(a => suggested.includes(a.groupId))
        .sort((x, y) => suggested.indexOf(x.groupId) - suggested.indexOf(y.groupId));
      if (sug.length) html += `<optgroup label="Suggested">${sug.map(opt).join('')}</optgroup>`;
      rest = c.accounts.filter(a => !suggested.includes(a.groupId));
    }
    A.GROUPS.forEach(g => {
      const list = rest.filter(a => a.groupId === g.id);
      if (list.length) html += `<optgroup label="${esc(g.name)}">${list.map(opt).join('')}</optgroup>`;
    });
    return html;
  }
  function groupOptions(selected) {
    const types = [['asset', 'Assets'], ['liability', 'Liabilities'], ['equity', 'Capital / Equity'], ['income', 'Income'], ['expense', 'Expenses']];
    return types.map(([t, l]) => `<optgroup label="${l}">${A.GROUPS.filter(g => g.type === t)
      .map(g => `<option value="${g.id}"${g.id === selected ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}</optgroup>`).join('');
  }

  // Builds the journal lines for a simple voucher (incl. GST split).
  function simpleLines(c, d) {
    const v = VOUCHERS[d.type];
    const amt = A.toP(d.amount);
    if (!d.dr || !d.cr) return { error: 'Choose both accounts.' };
    if (d.dr === d.cr) return { error: 'Both sides cannot be the same account.' };
    if (amt <= 0) return { error: 'Enter an amount greater than zero.' };
    const rate = c.gst && v.gst ? Number(d.gstRate) || 0 : 0;
    const tax = Math.round(amt * rate / 100);
    const taxLines = [];
    if (tax) {
      const side = v.gst === 'out' ? 'Output' : 'Input';
      const find = n => c.accounts.find(a => a.name.toLowerCase() === `${side} ${n}`.toLowerCase());
      const parts = d.igst ? [['IGST', tax]] : [['CGST', Math.round(tax / 2)], ['SGST', tax - Math.round(tax / 2)]];
      for (const [n, p] of parts) {
        const acc = find(n);
        if (!acc) return { error: `Account "${side} ${n}" not found. Add it in Accounts (group: ${side === 'Output' ? 'Duties & Taxes Payable' : 'Other Current Assets'}).` };
        taxLines.push({ accountId: acc.id, p });
      }
    }
    const L = (accountId, dr, cr) => ({ accountId, dr: dr / 100, cr: cr / 100 });
    let lines;
    if (v.gst === 'out' && tax) lines = [L(d.dr, amt + tax, 0), L(d.cr, 0, amt), ...taxLines.map(t => L(t.accountId, 0, t.p))];
    else if (v.gst === 'in' && tax) lines = [L(d.dr, amt, 0), ...taxLines.map(t => L(t.accountId, t.p, 0)), L(d.cr, 0, amt + tax)];
    else lines = [L(d.dr, amt, 0), L(d.cr, 0, amt)];
    return { lines };
  }
  function draftLines(c, d) {
    if (d.mode === 'journal') {
      return { lines: d.lines.filter(l => l.accountId || Number(l.dr) || Number(l.cr)).map(l => ({ accountId: l.accountId, dr: round2(l.dr), cr: round2(l.cr) })) };
    }
    return simpleLines(c, d);
  }
  function previewText(c, lines) {
    const w = Math.max(20, ...lines.map(l => accName(c, l.accountId).length + 4));
    return lines.map(l => {
      const name = l.accountId ? accName(c, l.accountId) : '(account?)';
      return Number(l.dr) ? `Dr  ${name.padEnd(w)} ${money(A.toP(l.dr)).padStart(14)}`
        : `    Cr  ${name.padEnd(w - 4)} ${''.padStart(14)} ${money(A.toP(l.cr)).padStart(14)}`;
    }).join('\n');
  }

  // ------------------------------------------------------------ shared blocks
  function periodBar(single, extra) {
    return `<div class="panel no-print row">
      ${single ? '' : `<label>From<input type="date" data-period="from" value="${ui.from}"></label>`}
      <label>${single ? 'As on' : 'To'}<input type="date" data-period="to" value="${ui.to}"></label>
      <button class="btn" data-act="period" data-p="fy">This FY</button>
      <button class="btn" data-act="period" data-p="lastfy">Last FY</button>
      ${single ? '' : '<button class="btn" data-act="period" data-p="month">This month</button><button class="btn" data-act="period" data-p="all">All dates</button>'}
      ${extra || ''}
    </div>${!single && ui.from > ui.to ? '<div class="banner err">"From" date is after "To" date.</div>' : ''}`;
  }
  function reportHead(c, title, sub) {
    return `<div class="report-head"><h2>${esc(c.name)}</h2>
      ${c.address ? `<div class="small muted">${esc(c.address)}</div>` : ''}
      ${c.gstin || c.pan ? `<div class="small muted">${c.gstin ? 'GSTIN: ' + esc(c.gstin) : ''} ${c.pan ? ' PAN: ' + esc(c.pan) : ''}</div>` : ''}
      <h3 style="margin-top:8px">${esc(title)}</h3><div class="small muted">${sub} · Amounts in ${esc(c.currency)}</div></div>`;
  }
  const reportTools = name => `<div class="no-print row" style="justify-content:flex-end;margin-bottom:8px">
      <button class="btn" data-act="print">🖨️ Print / Save PDF</button><button class="btn" data-act="csv" data-name="${name}">⬇️ Excel (CSV)</button></div>`;

  function mergeRows(cur, prev) {
    const out = cur.map(r => ({ key: r.key, label: r.label, a: r.amount, b: 0 }));
    (prev || []).forEach(r => {
      const x = out.find(o => o.key === r.key);
      if (x) x.b = r.amount; else out.push({ key: r.key, label: r.label, a: 0, b: r.amount });
    });
    return out;
  }

  // ------------------------------------------------------------ views
  function viewWelcome() {
    return `<div class="panel" style="text-align:center;padding:28px 16px">
        <h1>⚖️ Balance Sheet Studio</h1>
        <p class="muted" style="max-width:680px;margin:0 auto 6px">Create proper double-entry accounts and a balanced <b>Balance Sheet, Profit &amp; Loss and Trial Balance</b> for any type of business.</p>
        <p class="muted" style="max-width:680px;margin:0 auto">किसी भी बिज़नेस के लिए — रिटेल, सर्विसेज, कंसल्टेंसी, मैन्युफैक्चरिंग — पूरी अकाउंटिंग के हिसाब से बैलेंस शीट बनाइए। शुरू करने के लिए अपना बिज़नेस टाइप चुनें:</p>
      </div>
      <div class="cards">${T.BUSINESS_TYPES.map(b => `<button class="card" data-act="newCompany" data-type="${b.id}">
        <div class="ic">${b.icon}</div><b>${esc(b.name)}</b><small>${esc(b.hi)} — ${esc(b.desc)}</small></button>`).join('')}</div>
      <div class="panel" style="margin-top:16px;text-align:center"><b>Already have your balance sheet in Excel?</b>
        <p class="small muted">Upload it (Trading / P&amp;L + Balance Sheet in T-format) — every figure becomes editable here. अपनी Excel बैलेंस शीट अपलोड करें।</p>
        <label class="btn primary" style="display:inline-flex;flex-direction:row">📥 Import Excel (.xlsx)<input type="file" data-finimport accept=".xlsx,.xls" hidden></label></div>
      <p class="small muted" style="margin-top:16px">🔒 Your data stays in this browser on this device. Use Settings → Backup to save a copy or move it to another computer.</p>`;
  }

  function viewDashboard(c) {
    const r = A.ratios(c, ui.from, ui.to);
    const pl = A.profitAndLoss(c, ui.from, ui.to);
    const bs = A.balanceSheet(c, ui.to);
    const tb = A.trialBalance(c, ui.to);
    const od = A.openingDifferenceP(c);
    const fmtR = v => (v === null ? '—' : v.toFixed(2));
    const pct = v => (v === null ? '—' : (v * 100).toFixed(1) + '%');
    const recent = A.sortedEntries(c).reverse().slice(0, 8);
    const bt = T.BUSINESS_TYPES.find(b => b.id === c.businessType) || {};
    const status = bs.balanced && tb.balanced
      ? `<div class="banner ok">✅ Books are balanced — Assets = Liabilities + Capital (${curr(bs.totalAssets)}) and Trial Balance tallies.</div>`
      : `<div class="banner err">⚠️ Opening balances do not tally (difference ${money(Math.abs(od))} ${od > 0 ? 'Dr' : 'Cr'}). <a href="#" data-act="tab" data-tab="accounts">Fix in Accounts &amp; Opening →</a></div>`;
    const stockNote = A.hasStock(c) && !(c.stockValuations || []).some(v => v.date <= ui.to && v.date >= ui.from)
      ? `<div class="banner warn">📦 No closing-stock valuation entered for this period. For accurate profit, enter your physical stock value in <a href="#" data-act="tab" data-tab="settings">Settings &amp; Stock</a>.</div>` : '';
    const bal = A.balancesUpTo(c, ui.to);
    const negCash = c.accounts.filter(a => a.groupId === 'cash' && bal[a.id] < 0);
    const cashNote = negCash.length ? `<div class="banner warn">💵 Cash balance is negative in ${negCash.map(a => esc(a.name)).join(', ')} — cash in hand can never be below zero. Check for a missing receipt/withdrawal entry or a wrong date.</div>` : '';
    return `${periodBar(false)}
      ${status}${stockNote}${cashNote}
      <div class="grid g4" style="margin-bottom:16px">
        ${[['Revenue', pl.totalRevenue], [pl.netProfit >= 0 ? 'Net Profit' : 'Net Loss', pl.netProfit], ['Cash & Bank', r.cash],
          ['Receivables (Debtors)', r.receivables], ['Payables (Creditors)', r.payables], ['Working Capital', r.workingCapital],
          ['Total Assets', bs.totalAssets], ["Owners' Funds", bs.headings.funds.total]]
          .map(([k, v]) => `<div class="stat"><div class="k">${k}</div><div class="v ${v < 0 ? 'neg' : ''}">${curr(v)}</div></div>`).join('')}
      </div>
      <div class="grid g2">
        <div class="panel"><h3>Quick entry</h3><div class="row">
          ${Object.keys(VOUCHERS).map(t => `<button class="btn" data-act="quick" data-type="${t}">${t} <span class="muted small">${VOUCHERS[t].hi}</span></button>`).join('')}
        </div>
        <h3 style="margin-top:16px">Key ratios</h3>
        <table><tbody>
          <tr><td>Current ratio <span class="muted small">(ideal ≥ 1.5)</span></td><td class="num">${fmtR(r.currentRatio)}</td></tr>
          <tr><td>Quick ratio <span class="muted small">(ideal ≥ 1)</span></td><td class="num">${fmtR(r.quickRatio)}</td></tr>
          <tr><td>Debt / Equity</td><td class="num">${fmtR(r.debtEquity)}</td></tr>
          <tr><td>Gross profit margin</td><td class="num">${pct(r.grossMargin)}</td></tr>
          <tr><td>Net profit margin</td><td class="num">${pct(r.netMargin)}</td></tr>
        </tbody></table></div>
        <div class="panel"><div class="spread"><h3>Recent entries</h3><button class="btn link" data-act="tab" data-tab="entries">All entries →</button></div>
          ${recent.length ? `<table><tbody>${recent.map(e => `<tr><td class="small">${fmtDate(e.date)}</td><td><span class="pill">${esc(e.type)}</span> ${esc(e.narration || '')}</td>
            <td class="num">${money(e.lines.reduce((s, l) => s + A.toP(l.dr), 0))}</td></tr>`).join('')}</tbody></table>`
            : `<p class="muted">No entries yet.</p><button class="btn" data-act="sample">Load sample transactions</button>`}
        </div>
      </div>
      <details class="panel"><summary><b>How it works / कैसे काम करता है</b> <span class="muted small">— ${esc(bt.name || '')} · ${esc((T.ENTITY_TYPES.find(e => e.id === c.entityType) || {}).name || '')}</span></summary>
        <ol>
          <li><b>Accounts &amp; Opening:</b> Your chart of accounts is ready for your business type. Enter balances on the day you start (cash, bank, assets, loans, capital). Total Dr must equal total Cr. <span class="muted">शुरुआती बैलेंस डालें — Dr और Cr बराबर होने चाहिए।</span></li>
          <li><b>Entries:</b> Record every transaction — Sales, Purchase, Receipt, Payment, Expense, Contra (cash ↔ bank) or a Journal for anything else (depreciation, adjustments). Each entry is automatically double-entry; GST is split into CGST/SGST or IGST. <span class="muted">हर लेन-देन यहाँ डालें, Debit/Credit अपने आप बनते हैं।</span></li>
          <li><b>Closing stock:</b> If you keep goods, enter the physical stock value at period end (Settings &amp; Stock). Cost of goods sold = Opening stock + Purchases + Direct expenses − Closing stock.</li>
          <li><b>Reports:</b> Ledger, Trial Balance, Profit &amp; Loss and Balance Sheet (Schedule III vertical or traditional T-format, with previous-year comparison) update instantly. Print or save as PDF / Excel.</li>
          <li><b>Year-end:</b> Nothing to close manually — profit of earlier years is carried to Reserves &amp; Surplus automatically. Owner's drawings reduce capital.</li>
        </ol></details>`;
  }

  function viewEntries(c) {
    if (!ui.draft) ui.draft = newDraft('Sales');
    const d = ui.draft; const v = VOUCHERS[d.type];
    const types = Object.keys(VOUCHERS).map(t => `<button class="btn ${d.type === t ? 'primary' : ''}" data-act="vtype" data-type="${t}" ${d.editId ? 'disabled' : ''}>${t}</button>`).join('');
    const gstOn = c.gst && v.gst && d.mode === 'simple';
    const form = d.mode === 'journal' ? `
      <div class="table-wrap"><table class="lines"><thead><tr><th style="width:55%">Account</th><th>Debit (Dr)</th><th>Credit (Cr)</th><th></th></tr></thead><tbody>
      ${d.lines.map((l, i) => `<tr><td><select data-li="${i}" data-lf="accountId">${accountOptions(c, l.accountId)}</select></td>
        <td><input type="number" step="0.01" min="0" inputmode="decimal" data-li="${i}" data-lf="dr" value="${esc(l.dr)}"></td>
        <td><input type="number" step="0.01" min="0" inputmode="decimal" data-li="${i}" data-lf="cr" value="${esc(l.cr)}"></td>
        <td><button class="btn sm danger" data-act="rmLine" data-i="${i}" title="Remove line" ${d.lines.length <= 2 ? 'disabled' : ''}>✕</button></td></tr>`).join('')}
      </tbody></table></div>
      <div class="spread"><button class="btn sm" data-act="addLine">+ Add line</button><div id="jtotals" class="small"></div></div>`
      : `<div class="grid g2">
        <label>${esc(v.dr.label)} <span class="muted">— Debit</span><select data-f="dr">${accountOptions(c, d.dr, v.dr.groups)}</select></label>
        <label>${esc(v.cr.label)} <span class="muted">— Credit</span><select data-f="cr">${accountOptions(c, d.cr, v.cr.groups)}</select></label>
        <label>${esc(v.amt)}<input type="number" step="0.01" min="0" inputmode="decimal" data-f="amount" value="${esc(d.amount)}" placeholder="0.00"></label>
        ${gstOn ? `<div class="row"><label>GST rate<select data-f="gstRate">${['0', '0.25', '3', '5', '12', '18', '28'].map(r => `<option ${d.gstRate === r ? 'selected' : ''} value="${r}">${r}%</option>`).join('')}</select></label>
          <label class="inline"><input type="checkbox" data-f="igst" ${d.igst ? 'checked' : ''}> Inter-state (IGST)</label></div>` : '<div></div>'}
      </div>`;
    const list = filteredEntries(c);
    return `${d.editId ? `<div class="banner warn">✏️ Editing entry ${esc(d.ref)} — <a href="#" data-act="cancelEdit">cancel</a></div>` : ''}
      <div class="panel no-print">
        <div class="row" style="margin-bottom:12px">${types}</div>
        <div class="grid g4" style="margin-bottom:12px">
          <label>Date<input type="date" data-f="date" value="${esc(d.date)}"></label>
          <label>Voucher / Bill No.<input data-f="ref" value="${esc(d.ref)}"></label>
          <label style="grid-column:span 2">Narration / Description<input data-f="narration" value="${esc(d.narration)}" placeholder="e.g. Sold goods to Sharma Traders, bill 102"></label>
        </div>
        ${form}
        <div style="margin-top:12px"><div class="small muted">Accounting entry that will be posted:</div><div class="preview" id="preview"></div></div>
        <div id="entryErrors"></div>
        <div class="row" style="margin-top:12px;justify-content:space-between">
          <div class="row">${d.mode === 'simple' ? '<button class="btn link" data-act="toJournal">Switch to multi-line entry</button>' : ''}
            <button class="btn link" data-act="addAccount">+ New account</button></div>
          <button class="btn primary" data-act="saveEntry">${d.editId ? 'Update entry' : 'Save entry'}</button>
        </div>
      </div>
      ${periodBar(false, `<label style="flex:1;min-width:180px">Search<input data-ui="search" value="${esc(ui.search)}" placeholder="narration, account, bill no…"></label>`)}
      <div class="panel">${reportTools('daybook')}<h3>Day Book <span class="muted small">(${list.length} entries)</span></h3>
        <div class="table-wrap"><table><thead><tr><th>Date</th><th>Voucher</th><th>Particulars</th><th class="num">Debit</th><th class="num">Credit</th><th class="no-print"></th></tr></thead><tbody>
        ${list.map(e => `<tr><td class="small">${fmtDate(e.date)}</td><td><span class="pill">${esc(e.type)}</span><div class="small muted">${esc(e.ref || '')}</div></td>
          <td>${e.lines.map(l => `<div class="${Number(l.cr) ? 'indent' : ''}" style="${Number(l.cr) ? 'padding-left:18px' : ''}">${Number(l.dr) ? 'Dr' : 'Cr'} ${esc(accName(c, l.accountId))}</div>`).join('')}
            ${e.narration ? `<div class="small muted">(${esc(e.narration)})</div>` : ''}</td>
          <td class="num">${e.lines.map(l => `<div>${Number(l.dr) ? money(A.toP(l.dr)) : '&nbsp;'}</div>`).join('')}</td>
          <td class="num">${e.lines.map(l => `<div>${Number(l.cr) ? money(A.toP(l.cr)) : '&nbsp;'}</div>`).join('')}</td>
          <td class="no-print" style="white-space:nowrap"><button class="btn sm" data-act="editEntry" data-id="${e.id}">Edit</button>
            <button class="btn sm" data-act="copyEntry" data-id="${e.id}" title="Duplicate">⧉</button>
            <button class="btn sm danger" data-act="delEntry" data-id="${e.id}" title="Delete">✕</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">No entries in this period.</td></tr>'}
        </tbody></table></div></div>`;
  }
  function filteredEntries(c) {
    const q = ui.search.trim().toLowerCase();
    const list = A.sortedEntries(c).reverse().filter(e => e.date >= ui.from && e.date <= ui.to)
      .filter(e => !q || [e.type, e.ref, e.narration, ...e.lines.map(l => accName(c, l.accountId))].join(' ').toLowerCase().includes(q));
    ui.lastCsv = { name: 'day-book', rows: [['Date', 'Type', 'Voucher No', 'Narration', 'Account', 'Debit', 'Credit']]
      .concat(...list.map(e => e.lines.map(l => [e.date, e.type, e.ref, e.narration, accName(c, l.accountId), round2(l.dr) || '', round2(l.cr) || '']))) };
    return list;
  }
  function refreshDraftUI() {
    const c = co(), d = ui.draft; if (!d || !$('#preview')) return;
    const r = draftLines(c, d);
    $('#preview').textContent = r.error ? r.error : previewText(c, r.lines);
    if (d.mode === 'journal' && $('#jtotals')) {
      const dr = d.lines.reduce((s, l) => s + A.toP(l.dr), 0), cr = d.lines.reduce((s, l) => s + A.toP(l.cr), 0);
      $('#jtotals').innerHTML = `Total Dr <b>${money(dr)}</b> · Total Cr <b>${money(cr)}</b> · ${dr === cr ? '<span style="color:var(--ok)">✔ balanced</span>' : `<span class="neg">Difference ${money(Math.abs(dr - cr))}</span>`}`;
    }
  }

  function viewAccounts(c) {
    const od = A.openingDifferenceP(c);
    const totDr = c.accounts.reduce((s, a) => s + Math.max(0, A.openingP(a)), 0);
    const totCr = c.accounts.reduce((s, a) => s + Math.max(0, -A.openingP(a)), 0);
    const bal = A.balancesUpTo(c, ui.to);
    const fsMv = A.movements(c, A.fyStart(ui.to, c.fyStartMonth), ui.to);
    const used = {}; c.entries.forEach(e => e.lines.forEach(l => { used[l.accountId] = (used[l.accountId] || 0) + 1; }));
    return `<div class="panel no-print"><h3>Add a new account / ledger</h3>
        <div class="row">
          <label style="flex:2;min-width:200px">Account name<input id="naName" placeholder="e.g. Sharma Traders, HDFC Bank, Shop Rent"></label>
          <label style="flex:2;min-width:200px">Group<select id="naGroup">${groupOptions('debtors')}</select></label>
          <label style="width:140px">Opening balance<input id="naOpen" type="number" step="0.01" min="0" value=""></label>
          <label style="width:80px">Dr/Cr<select id="naSide"><option>Dr</option><option>Cr</option></select></label>
          <button class="btn primary" data-act="createAccount">Add</button>
        </div>
        <p class="small muted">Tip: create a separate account for each customer (Trade Receivables), supplier (Trade Payables), bank account and loan to see who owes what.</p>
      </div>
      <div class="banner ${od === 0 ? 'ok' : 'err'}">Opening balances — Total Dr ${money(totDr)} · Total Cr ${money(totCr)} ·
        ${od === 0 ? '✔ tallied' : `Difference <b>${money(Math.abs(od))}</b>. Opening Dr and Cr must be equal (usually adjust Owner's Capital).`}</div>
      <div class="panel"><div class="spread"><h3>Chart of Accounts</h3><span class="small muted">Closing balance as on ${fmtDate(ui.to)}</span></div>
        <p class="small muted">Opening balance = balance on the day you start keeping books here (before your first entry). Income &amp; expense accounts have no opening balance.</p>
        <div class="table-wrap"><table><thead><tr><th>Account</th><th class="num" style="width:150px">Opening</th><th style="width:70px"></th><th class="num">Closing</th><th class="no-print"></th></tr></thead><tbody>
        ${A.GROUPS.map(g => {
          const list = c.accounts.filter(a => a.groupId === g.id);
          if (!list.length) return '';
          return `<tr class="group"><td colspan="5">${esc(g.name)} <span class="muted small">· ${g.type}</span></td></tr>` + list.map(a => {
            const pl = A.isPL(a);
            const close = pl ? fsMv[a.id] : bal[a.id];
            return `<tr><td class="indent">${esc(a.name)}</td>
              <td class="num">${pl ? '<span class="muted">—</span>' : `<input type="number" step="0.01" min="0" style="width:140px" data-open="${a.id}" value="${a.opening ? esc(a.opening) : ''}" placeholder="0.00">`}</td>
              <td>${pl ? '' : `<select data-side="${a.id}"><option ${a.openingSide !== 'Cr' ? 'selected' : ''}>Dr</option><option ${a.openingSide === 'Cr' ? 'selected' : ''}>Cr</option></select>`}</td>
              <td class="num">${drcr(close)}</td>
              <td class="no-print" style="white-space:nowrap"><button class="btn sm" data-act="openLedger" data-id="${a.id}">Ledger</button>
                <button class="btn sm" data-act="editAccount" data-id="${a.id}">Edit</button>
                <button class="btn sm danger" data-act="delAccount" data-id="${a.id}" ${used[a.id] ? `disabled title="Used in ${used[a.id]} entries"` : ''}>✕</button></td></tr>`;
          }).join('');
        }).join('')}
        </tbody></table></div></div>`;
  }

  function viewLedger(c) {
    if (!ui.ledgerAcc || !c.accounts.some(a => a.id === ui.ledgerAcc)) ui.ledgerAcc = firstIn(c, ['cash', 'bank']) || (c.accounts[0] || {}).id;
    const L = A.ledger(c, ui.ledgerAcc, ui.from, ui.to);
    if (!L) return '<div class="panel">No accounts.</div>';
    ui.lastCsv = { name: 'ledger-' + L.account.name, rows: [['Date', 'Particulars', 'Voucher', 'No', 'Narration', 'Debit', 'Credit', 'Balance']]
      .concat([[ui.from, 'Opening Balance', '', '', '', '', '', drcr(L.opening)]], L.rows.map(r => [r.date, r.particulars, r.type, r.ref, r.narration, r.dr ? pc(r.dr) : '', r.cr ? pc(r.cr) : '', drcr(r.balance)]),
        [[ui.to, 'Closing Balance', '', '', '', pc(L.totalDr), pc(L.totalCr), drcr(L.closing)]]) };
    return `${periodBar(false, `<label style="flex:1;min-width:220px">Account<select data-ui="ledgerAcc">${accountOptions(c, ui.ledgerAcc)}</select></label>`)}
      <div class="panel">${reportTools('ledger')}
        ${reportHead(c, 'Ledger: ' + L.account.name, `${fmtDate(ui.from)} to ${fmtDate(ui.to)} · ${esc(A.GROUP_MAP[L.account.groupId].name)}`)}
        <div class="table-wrap"><table><thead><tr><th>Date</th><th>Particulars</th><th>Voucher</th><th class="num">Debit</th><th class="num">Credit</th><th class="num">Balance</th></tr></thead><tbody>
          <tr class="subtotal"><td>${fmtDate(ui.from)}</td><td>Opening Balance</td><td></td><td></td><td></td><td class="num">${drcr(L.opening)}</td></tr>
          ${L.rows.map(r => `<tr><td class="small">${fmtDate(r.date)}</td><td>${r.cr ? 'By' : 'To'} ${esc(r.particulars)}${r.narration ? `<div class="small muted">${esc(r.narration)}</div>` : ''}</td>
            <td class="small">${esc(r.type)} ${esc(r.ref || '')}</td><td class="num">${r.dr ? money(r.dr) : ''}</td><td class="num">${r.cr ? money(r.cr) : ''}</td><td class="num">${drcr(r.balance)}</td></tr>`).join('')}
          <tr class="total"><td></td><td>Total / Closing Balance</td><td></td><td class="num">${money(L.totalDr)}</td><td class="num">${money(L.totalCr)}</td><td class="num">${drcr(L.closing)}</td></tr>
        </tbody></table></div></div>`;
  }

  function viewTB(c) {
    const tb = A.trialBalance(c, ui.to);
    ui.lastCsv = { name: 'trial-balance', rows: [['Account', 'Group', 'Debit', 'Credit']].concat(tb.rows.map(r => [r.label, r.group, r.dr ? pc(r.dr) : '', r.cr ? pc(r.cr) : '']), [['Total', '', pc(tb.totalDr), pc(tb.totalCr)]]) };
    let lastGroup = '';
    return `${periodBar(true)}
      <div class="panel">${reportTools('tb')}
        ${reportHead(c, 'Trial Balance', `As on ${fmtDate(ui.to)} (income &amp; expenses from ${fmtDate(tb.fyStart)})`)}
        <div class="banner ${tb.balanced ? 'ok' : 'err'} no-print">${tb.balanced ? '✔ Trial balance tallies (Debit = Credit).' : 'Trial balance does not tally!'}
          ${tb.rows.some(r => r.key === '_od') ? ' Note: includes a difference in opening balances — fix it in Accounts &amp; Opening.' : ''}</div>
        <div class="table-wrap"><table><thead><tr><th>Particulars</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>
        ${tb.rows.map(r => { const gh = r.group !== lastGroup ? `<tr class="group"><td colspan="3">${esc(r.group)}</td></tr>` : ''; lastGroup = r.group;
          return gh + `<tr><td class="indent">${esc(r.label)}</td><td class="num">${r.dr ? money(r.dr) : ''}</td><td class="num">${r.cr ? money(r.cr) : ''}</td></tr>`; }).join('')}
        <tr class="total"><td>Total</td><td class="num">${money(tb.totalDr)}</td><td class="num">${money(tb.totalCr)}</td></tr>
        </tbody></table></div>
        ${tb.closingStockMemo !== null ? `<p class="small muted">Memo: Closing stock as per valuation on ${fmtDate(ui.to)}: ${money(tb.closingStockMemo)} (not part of the trial balance; used in P&amp;L and Balance Sheet).</p>` : ''}
      </div>`;
  }

  function viewPL(c) {
    const cur = A.profitAndLoss(c, ui.from, ui.to);
    const prev = ui.compare ? A.profitAndLoss(c, A.addYears(ui.from, -1), A.addYears(ui.to, -1)) : null;
    const showCost = cur.hasStock || cur.purchases.length || cur.directExp.length || (prev && (prev.purchases.length || prev.directExp.length));
    const rows = [];
    const add = (cls, label, a, b, key) => rows.push({ cls, label, a, b, key });
    const sec = (title, k, totalLabel, totalK) => {
      const rs = mergeRows(cur[k], prev && prev[k]);
      if (!rs.length && k !== 'revenue') return;
      add('head', title);
      rs.forEach(r => add('indent', r.label, r.a, r.b));
      if (totalLabel) add('subtotal', totalLabel, cur[totalK], prev && prev[totalK]);
    };
    sec('Revenue from Operations', 'revenue', 'Total Revenue (A)', 'totalRevenue');
    if (showCost) {
      add('head', 'Cost of Sales / Cost of Goods Sold');
      if (cur.hasStock) add('indent', 'Opening Stock', cur.openingStock, prev && prev.openingStock);
      mergeRows(cur.purchases, prev && prev.purchases).forEach(r => add('indent', 'Add: ' + r.label, r.a, r.b));
      if (cur.stockJournal || (prev && prev.stockJournal)) add('indent', 'Add: Stock purchased / adjusted directly', cur.stockJournal, prev && prev.stockJournal);
      mergeRows(cur.directExp, prev && prev.directExp).forEach(r => add('indent', 'Add: ' + r.label, r.a, r.b));
      if (cur.hasStock) add('indent', 'Less: Closing Stock', -cur.closingStock, prev && -prev.closingStock);
      add('subtotal', 'Cost of Sales (B)', cur.costOfSales, prev && prev.costOfSales);
      add('total', cur.grossProfit >= 0 ? 'Gross Profit (A − B)' : 'Gross Loss (A − B)', cur.grossProfit, prev && prev.grossProfit);
    }
    sec('Other Income', 'otherIncome', 'Total Other Income (C)', 'totalOtherIncome');
    sec('Indirect Expenses (Administrative, Selling, Finance)', 'indirectExp', 'Total Indirect Expenses (D)', 'totalIndirect');
    add('total', cur.netProfit >= 0 ? `Net Profit ${showCost ? '(Gross Profit + C − D)' : '(A + C − D)'}` : 'Net Loss', cur.netProfit, prev && prev.netProfit);

    ui.lastCsv = { name: 'profit-and-loss', rows: [['Particulars', `${ui.from} to ${ui.to}`].concat(prev ? ['Previous year'] : [])]
      .concat(rows.map(r => [r.label, r.a === undefined ? '' : pc(r.a)].concat(prev ? [r.b === undefined || r.b === null ? '' : pc(r.b)] : []))) };
    const td = v => `<td class="num">${v === undefined || v === null ? '' : m(v)}</td>`;
    return `${periodBar(false, `<label class="inline"><input type="checkbox" data-ui="compare" ${ui.compare ? 'checked' : ''}> Compare with previous year</label>`)}
      <div class="panel">${reportTools('pl')}
        ${reportHead(c, 'Statement of Profit & Loss', `For the period ${fmtDate(ui.from)} to ${fmtDate(ui.to)}`)}
        ${cur.hasStock && !(c.stockValuations || []).some(v => v.date <= ui.to && v.date >= ui.from) ? '<div class="banner warn no-print">No closing-stock valuation in this period — closing stock is taken from book balance. Add a valuation in Settings &amp; Stock.</div>' : ''}
        <div class="table-wrap"><table><thead><tr><th>Particulars</th><th class="num">${fmtDate(ui.from)} – ${fmtDate(ui.to)}</th>${prev ? '<th class="num">Previous year</th>' : ''}</tr></thead><tbody>
        ${rows.map(r => r.cls === 'head' ? `<tr class="head"><td colspan="${prev ? 3 : 2}">${esc(r.label)}</td></tr>`
          : `<tr class="${r.cls === 'indent' ? '' : r.cls}"><td class="${r.cls === 'indent' ? 'indent' : ''}">${esc(r.label)}</td>${td(r.a)}${prev ? td(r.b) : ''}</tr>`).join('')}
        </tbody></table></div></div>`;
  }

  function viewBS(c) {
    const cur = A.balanceSheet(c, ui.to);
    const prev = ui.compare && ui.bsFormat === 'vertical' ? A.balanceSheet(c, A.addYears(ui.to, -1)) : null;
    const extra = `<label>Format<select data-ui="bsFormat"><option value="vertical" ${ui.bsFormat === 'vertical' ? 'selected' : ''}>Vertical (Schedule III)</option>
        <option value="horizontal" ${ui.bsFormat === 'horizontal' ? 'selected' : ''}>Horizontal (T-format)</option></select></label>
      ${ui.bsFormat === 'vertical' ? `<label class="inline"><input type="checkbox" data-ui="compare" ${ui.compare ? 'checked' : ''}> Compare with previous year</label>` : ''}`;
    const diffBanner = cur.balanced ? `<div class="banner ok no-print">✔ Balanced: Total Assets = Total Capital &amp; Liabilities = ${money(cur.totalAssets)}</div>`
      : `<div class="banner err">⚠️ Opening balances do not tally — difference of ${money(Math.abs(cur.difference))} is shown separately. <a href="#" data-act="tab" data-tab="accounts" class="no-print">Fix opening balances →</a></div>`;
    const liabDiff = bs => (bs.difference > 0 ? bs.difference : 0);
    const assetDiff = bs => (bs.difference < 0 ? -bs.difference : 0);
    const csvRows = [['Particulars', ui.to].concat(prev ? [A.addYears(ui.to, -1)] : [])];
    let body;

    if (ui.bsFormat === 'vertical') {
      const td = v => `<td class="num">${v === undefined || v === null ? '' : m(v)}</td>`;
      const out = [];
      const line = (cls, label, a, b, lc) => { out.push(`<tr class="${cls}"><td class="${lc || ''}">${esc(label)}</td>${td(a)}${prev ? td(b) : ''}</tr>`); csvRows.push([label, a == null ? '' : pc(a)].concat(prev ? [b == null ? '' : pc(b)] : [])); };
      const section = (title, hs, totalKey, diffFn) => {
        out.push(`<tr class="head"><td colspan="${prev ? 3 : 2}">${title}</td></tr>`); csvRows.push([title]);
        hs.forEach((h, i) => {
          const H = cur.headings[h], P = prev && prev.headings[h];
          line('subtotal', `${i + 1}. ${H.title}`, H.total, P && P.total);
          H.groups.forEach((g, gi) => {
            const pg = P && P.groups[gi];
            if (!g.rows.length && !(pg && pg.rows.length)) return;
            line('', g.name, g.total, pg && pg.total, 'indent');
            mergeRows(g.rows, pg && pg.rows).forEach(r => line('small', r.label, r.a, prev ? r.b : undefined, 'indent2 muted'));
          });
        });
        const d = diffFn(cur), pd = prev ? diffFn(prev) : 0;
        if (d || pd) line('neg', 'Difference in Opening Balances', d, pd, 'indent');
        line('total', 'TOTAL', cur[totalKey] + d, prev && prev[totalKey] + pd);
      };
      section('I. EQUITY AND LIABILITIES', ['funds', 'ncl', 'cl'], 'totalLiabilities', liabDiff);
      section('II. ASSETS', ['nca', 'ca'], 'totalAssets', assetDiff);
      body = `<div class="table-wrap"><table><thead><tr><th>Particulars</th><th class="num">As on ${fmtDate(ui.to)}</th>${prev ? `<th class="num">As on ${fmtDate(A.addYears(ui.to, -1))}</th>` : ''}</tr></thead>
        <tbody>${out.join('')}</tbody></table></div>`;
    } else {
      const side = (hs, diff, total) => {
        const r = [];
        hs.forEach(h => cur.headings[h].groups.forEach(g => {
          if (!g.rows.length) return;
          r.push(`<tr class="subtotal"><td>${esc(g.name)}</td><td></td><td class="num">${m(g.total)}</td></tr>`);
          csvRows.push([g.name, pc(g.total)]);
          g.rows.forEach(x => { r.push(`<tr class="small"><td class="indent">${esc(x.label)}</td><td class="num">${m(x.amount)}</td><td></td></tr>`); csvRows.push(['   ' + x.label, pc(x.amount)]); });
        }));
        if (diff) { r.push(`<tr class="neg"><td>Difference in Opening Balances</td><td></td><td class="num">${money(diff)}</td></tr>`); csvRows.push(['Difference in Opening Balances', pc(diff)]); }
        return { r, total: total + diff };
      };
      csvRows.push(['CAPITAL & LIABILITIES']);
      const L = side(['funds', 'ncl', 'cl'], liabDiff(cur), cur.totalLiabilities);
      csvRows.push(['TOTAL', pc(L.total)], ['ASSETS']);
      const R = side(['nca', 'ca'], assetDiff(cur), cur.totalAssets);
      csvRows.push(['TOTAL', pc(R.total)]);
      const n = Math.max(L.r.length, R.r.length);
      const pad = arr => arr.concat(Array(n - arr.length).fill('<tr><td>&nbsp;</td><td></td><td></td></tr>')).join('');
      const tbl = (title, s) => `<table><thead><tr><th>${title}</th><th class="num">${symbol()}</th><th class="num">${symbol()}</th></tr></thead>
        <tbody>${pad(s.r)}<tr class="total"><td>Total</td><td></td><td class="num">${m(s.total)}</td></tr></tbody></table>`;
      body = `<div class="tform"><div>${tbl('Capital &amp; Liabilities', L)}</div><div>${tbl('Assets', R)}</div></div>`;
    }
    ui.lastCsv = { name: 'balance-sheet', rows: csvRows };
    return `${periodBar(true, extra)}
      <div class="panel">${reportTools('bs')}
        ${reportHead(c, 'Balance Sheet', `As on ${fmtDate(ui.to)}`)}
        ${diffBanner}${body}
        <p class="small muted" style="margin-top:10px">Net profit for the period (${fmtDate(cur.fyStart)} to ${fmtDate(ui.to)}): ${m(cur.currentProfit)} — included under Reserves &amp; Surplus.
        ${A.hasStock(c) ? (A.valuationAt(c, ui.to) !== null ? ` Inventory as per physical valuation.` : ' Inventory at book value (no valuation entered).') : ''}</p>
      </div>`;
  }

  function viewSettings(c) {
    const vals = (c.stockValuations || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    return `<div class="grid g2">
      <div class="panel"><h3>Business details</h3>
        <div class="grid">
          <label>Business name<input data-co="name" value="${esc(c.name)}"></label>
          <label>Address<textarea data-co="address" rows="2">${esc(c.address)}</textarea></label>
          <div class="grid g2"><label>GSTIN<input data-co="gstin" value="${esc(c.gstin)}"></label><label>PAN<input data-co="pan" value="${esc(c.pan)}"></label></div>
          <div class="grid g2">
            <label>Business type<select data-co="businessType">${T.BUSINESS_TYPES.map(b => `<option value="${b.id}" ${b.id === c.businessType ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
            <label>Constitution<select data-co="entityType">${T.ENTITY_TYPES.map(b => `<option value="${b.id}" ${b.id === c.entityType ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
            <label>Financial year starts<select data-co="fyStartMonth">${T.MONTHS.map((n, i) => `<option value="${i + 1}" ${i + 1 === c.fyStartMonth ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            <label>Currency<select data-co="currency">${['INR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'NPR', 'BDT', 'LKR', 'SGD', 'AUD', 'CAD'].map(x => `<option ${x === c.currency ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          </div>
          <label class="inline"><input type="checkbox" data-co="gst" ${c.gst ? 'checked' : ''}> GST registered (adds CGST / SGST / IGST accounts and GST in vouchers)</label>
          <p class="small muted">Changing the business type later does not change existing accounts — add or rename accounts in Accounts &amp; Opening.</p>
        </div></div>
      <div class="panel"><h3>📦 Closing stock valuation</h3>
        <p class="small muted">For businesses that keep goods (retail, wholesale, manufacturing, restaurant): at the end of each period, count your stock and enter its value at cost (or market value if lower). This sets closing stock in P&amp;L and Inventory in the Balance Sheet. स्टॉक गिनकर उसकी कीमत यहाँ डालें।</p>
        <div class="row"><label>Date<input type="date" id="svDate" value="${ui.to}"></label><label>Stock value<input type="number" id="svValue" step="0.01" min="0" style="width:140px"></label>
          <label style="flex:1;min-width:120px">Note<input id="svNote" placeholder="Physical count"></label><button class="btn primary" data-act="addStock">Save</button></div>
        <table style="margin-top:10px"><tbody>${vals.map(v => `<tr><td>${fmtDate(v.date)}</td><td>${esc(v.note || '')}</td><td class="num">${money(A.toP(v.value))}</td>
          <td><button class="btn sm danger" data-act="delStock" data-id="${v.id}">✕</button></td></tr>`).join('') || '<tr><td class="muted">No valuations yet.</td></tr>'}</tbody></table>
      </div>
      <div class="panel"><h3>💾 Backup &amp; restore</h3>
        <p class="small muted">Data is saved automatically in this browser only. Download a backup regularly, and use Restore to move it to another device.</p>
        <div class="row"><button class="btn" data-act="exportOne">Backup this business</button><button class="btn" data-act="exportAll">Backup all businesses</button>
          <label class="btn" style="flex-direction:row;color:var(--ink)">Restore from file…<input type="file" id="importFile" accept=".json,application/json" hidden></label></div>
      </div>
      <div class="panel"><h3>Other</h3><div class="row">
        ${c.entries.length ? '' : '<button class="btn" data-act="sample">Load sample transactions</button>'}
        <button class="btn danger" data-act="clearEntries">Delete all entries</button>
        <button class="btn danger" data-act="delCompany">Delete this business</button></div></div>
    </div>`;
  }

  // ------------------------------------------------------------ render
  const VIEWS = { dashboard: viewDashboard, entries: viewEntries, accounts: viewAccounts, ledger: viewLedger, tb: viewTB, pl: viewPL, bs: viewBS, settings: viewSettings };
  const fieldHooks = [];
  function render() {
    const c = co();
    const sel = $('#companySelect');
    sel.innerHTML = db.companies.map(x => `<option value="${x.id}" ${x.id === db.activeId ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    sel.style.display = db.companies.length ? '' : 'none';
    const tabs = $('#tabs');
    tabs.style.display = c ? '' : 'none';
    tabs.innerHTML = TABS.map(([id, l]) => `<button class="${ui.tab === id ? 'active' : ''}" data-act="tab" data-tab="${id}">${l}</button>`).join('');
    if (!c) { app.innerHTML = viewWelcome(); return; }
    ui.lastCsv = null;
    app.innerHTML = (VIEWS[ui.tab] || VIEWS.dashboard)(c);
    if (ui.tab === 'entries') refreshDraftUI();
  }

  // ------------------------------------------------------------ actions
  function newCompanyModal(type) {
    const st = { type: type || 'retail' };
    openModal(`<h2>New business</h2>
      <div class="grid">
        <label>Business name<input id="ncName" placeholder="e.g. Sharma General Store" autofocus></label>
        <div><div class="small muted" style="margin-bottom:6px">Type of business</div>
          <div class="cards" id="ncTypes">${T.BUSINESS_TYPES.map(b => `<button class="card ${b.id === st.type ? 'sel' : ''}" data-nctype="${b.id}" type="button"><span class="ic">${b.icon}</span> <b>${esc(b.name)}</b><small>${esc(b.hi)}</small></button>`).join('')}</div></div>
        <div class="grid g2">
          <label>Constitution<select id="ncEntity">${T.ENTITY_TYPES.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></label>
          <label>Financial year starts<select id="ncFy">${T.MONTHS.map((n, i) => `<option value="${i + 1}" ${i === 3 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <label>Currency<select id="ncCur">${['INR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'NPR', 'BDT', 'LKR', 'SGD', 'AUD', 'CAD'].map(x => `<option>${x}</option>`).join('')}</select></label>
          <div class="grid" style="align-content:end">
            <label class="inline"><input type="checkbox" id="ncGst"> GST registered</label>
            <label class="inline"><input type="checkbox" id="ncSample"> Add sample transactions (to try it out)</label></div>
        </div>
        <div><div class="small muted" style="margin-bottom:6px">How do you want to work? / कैसे काम करना है?</div>
          <label class="inline"><input type="radio" name="ncMode" value="finals" checked> <span><b>Final accounts</b> — type figures directly into Trading / P&amp;L and Balance Sheet (like Excel)</span></label>
          <label class="inline" style="margin-top:6px"><input type="radio" name="ncMode" value="books"> <span><b>Full bookkeeping</b> — record daily entries; statements are generated automatically</span></label></div>
        <div class="row" style="justify-content:flex-end"><button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" data-act="createCompany">Create</button></div>
      </div>`);
    $('#ncTypes').addEventListener('click', e => {
      const b = e.target.closest('[data-nctype]'); if (!b) return;
      st.type = b.dataset.nctype; modal.dataset.type = st.type;
      $('#ncTypes').querySelectorAll('.card').forEach(x => x.classList.toggle('sel', x === b));
    });
    modal.dataset.type = st.type;
  }

  function accountModal(acc) {
    const c = co();
    openModal(`<h2>${acc ? 'Edit account' : 'New account'}</h2><div class="grid">
      <label>Account name<input id="amName" value="${esc(acc ? acc.name : '')}"></label>
      <label>Group<select id="amGroup">${groupOptions(acc ? acc.groupId : 'indirectexp')}</select></label>
      ${acc ? '' : '<div class="grid g2"><label>Opening balance<input id="amOpen" type="number" step="0.01" min="0"></label><label>Dr/Cr<select id="amSide"><option>Dr</option><option>Cr</option></select></label></div>'}
      <div class="row" style="justify-content:flex-end"><button class="btn" data-act="closeModal">Cancel</button>
      <button class="btn primary" data-act="saveAccountModal" data-id="${acc ? acc.id : ''}">Save</button></div></div>`);
    if (!acc) $('#amGroup').addEventListener('change', e => { $('#amSide').value = A.GROUP_MAP[e.target.value].type === 'asset' ? 'Dr' : 'Cr'; });
    void c;
  }

  function addAccount(c, name, groupId, opening, side) {
    name = (name || '').trim();
    if (!name) return 'Enter an account name.';
    if (c.accounts.some(a => a.name.toLowerCase() === name.toLowerCase())) return 'An account with this name already exists.';
    if (!A.GROUP_MAP[groupId]) return 'Choose a group.';
    const acc = { id: T.uid('a'), name, groupId, opening: A.isPL({ groupId }) ? 0 : round2(opening), openingSide: side === 'Cr' ? 'Cr' : 'Dr' };
    c.accounts.push(acc); save();
    return acc;
  }

  function setPeriod(p) {
    const c = co(), t = todayISO();
    if (p === 'fy') { ui.from = A.fyStart(t, c.fyStartMonth); ui.to = A.fyEnd(t, c.fyStartMonth); }
    if (p === 'lastfy') { const s = A.addYears(A.fyStart(t, c.fyStartMonth), -1); ui.from = s; ui.to = A.addDays(A.fyStart(t, c.fyStartMonth), -1); }
    if (p === 'month') { ui.from = t.slice(0, 8) + '01'; ui.to = A.addDays(A.addDays(t.slice(0, 8) + '28', 4).slice(0, 8) + '01', -1); }
    if (p === 'all') {
      const ds = c.entries.map(e => e.date).sort();
      ui.from = ds[0] && ds[0] < A.fyStart(t, c.fyStartMonth) ? ds[0] : A.fyStart(t, c.fyStartMonth);
      ui.to = ds.length && ds[ds.length - 1] > t ? ds[ds.length - 1] : t;
    }
  }

  function readBackup(text) {
    const data = JSON.parse(text);
    const list = Array.isArray(data.companies) ? data.companies : data.accounts ? [data] : null;
    if (!list) throw new Error('Not a Balance Sheet Studio backup file.');
    list.forEach(c => {
      if (!Array.isArray(c.accounts) || !Array.isArray(c.entries)) throw new Error('Backup is incomplete.');
      c.stockValuations = c.stockValuations || [];
      const i = db.companies.findIndex(x => x.id === c.id);
      if (i >= 0) db.companies[i] = c; else db.companies.push(c);
    });
    db.activeId = list[0].id; save(); resetPeriod();
    return list.length;
  }

  const actions = {
    tab: d => { ui.tab = d.tab; render(); window.scrollTo(0, 0); },
    newCompany: d => newCompanyModal(d.type),
    closeModal,
    createCompany: () => {
      const name = $('#ncName').value.trim() || 'My Business';
      const c = T.newCompany({ name, businessType: modal.dataset.type, entityType: $('#ncEntity').value, fyStartMonth: $('#ncFy').value, currency: $('#ncCur').value, gst: $('#ncGst').checked });
      if ($('#ncSample').checked) T.addSampleData(c, todayISO());
      db.companies.push(c); db.activeId = c.id; save(); closeModal();
      const mode = (document.querySelector('input[name="ncMode"]:checked') || {}).value;
      resetPeriod(); ui.draft = null; ui.tab = mode === 'finals' && !c.entries.length ? 'finals' : c.entries.length ? 'dashboard' : 'accounts'; render();
      toast(c.entries.length ? 'Business created with sample data' : 'Business created — now enter your opening balances');
    },
    sample: () => {
      const c = co(); if (c.entries.length) return;
      if (!confirm('This will add sample opening balances and transactions to this business. Continue?')) return;
      T.addSampleData(c, todayISO()); save(); ui.draft = null; render(); toast('Sample transactions added');
    },
    period: d => { setPeriod(d.p); render(); },
    quick: d => { ui.draft = newDraft(d.type); ui.tab = 'entries'; render(); },
    vtype: d => { const old = ui.draft; ui.draft = newDraft(d.type, old && old.date); if (old) ui.draft.narration = old.narration; render(); },
    toJournal: () => {
      const c = co(), d = ui.draft; const r = simpleLines(c, d);
      d.lines = r.lines ? r.lines.map(l => ({ accountId: l.accountId, dr: l.dr || '', cr: l.cr || '' }))
        : [{ accountId: d.dr, dr: '', cr: '' }, { accountId: d.cr, dr: '', cr: '' }];
      d.mode = 'journal'; render();
    },
    addLine: () => { ui.draft.lines.push({ accountId: '', dr: '', cr: '' }); render(); },
    rmLine: d => { ui.draft.lines.splice(+d.i, 1); render(); },
    cancelEdit: () => { ui.draft = newDraft(ui.draft.type); render(); },
    saveEntry: () => {
      const c = co(), d = ui.draft;
      const r = draftLines(c, d);
      const box = $('#entryErrors');
      if (r.error) { box.innerHTML = `<div class="banner err" style="margin-top:10px">${esc(r.error)}</div>`; return; }
      const e = { date: d.date, type: d.type, ref: d.ref.trim(), narration: d.narration.trim(), lines: r.lines };
      const errs = A.validateEntry(c, e);
      if (errs.length) { box.innerHTML = `<div class="banner err" style="margin-top:10px">${errs.map(esc).join('<br>')}</div>`; return; }
      e.lines = e.lines.filter(l => l.accountId);
      if (d.editId) {
        const old = c.entries.find(x => x.id === d.editId);
        Object.assign(old, e);
      } else {
        c.seq = (c.seq || 0) + 1;
        c.entries.push(Object.assign({ id: T.uid('e'), seq: c.seq }, e));
      }
      save();
      const msg = d.editId ? 'Entry updated' : 'Entry saved';
      ui.draft = newDraft(d.type, d.date);
      if (d.date < ui.from || d.date > ui.to) { ui.from = A.fyStart(d.date, c.fyStartMonth); ui.to = d.date > ui.to ? d.date : ui.to; }
      render(); toast('✔ ' + msg);
    },
    editEntry: d => {
      const c = co(), e = c.entries.find(x => x.id === d.id); if (!e) return;
      ui.draft = { type: e.type in VOUCHERS ? e.type : 'Journal', mode: 'journal', editId: e.id, date: e.date, ref: e.ref || '', narration: e.narration || '',
        dr: '', cr: '', amount: '', gstRate: '0', igst: false, lines: e.lines.map(l => ({ accountId: l.accountId, dr: Number(l.dr) ? l.dr : '', cr: Number(l.cr) ? l.cr : '' })) };
      render(); window.scrollTo(0, 0);
    },
    copyEntry: d => {
      actions.editEntry(d); ui.draft.editId = null; ui.draft.date = todayISO(); ui.draft.ref = nextRef(ui.draft.type); render();
      toast('Copied — change details and save');
    },
    delEntry: d => {
      const c = co(); const e = c.entries.find(x => x.id === d.id);
      if (!e || !confirm(`Delete entry ${e.ref || ''} dated ${fmtDate(e.date)}?`)) return;
      c.entries = c.entries.filter(x => x.id !== d.id); save(); render(); toast('Entry deleted');
    },
    addAccount: () => accountModal(null),
    editAccount: d => accountModal(co().accounts.find(a => a.id === d.id)),
    saveAccountModal: d => {
      const c = co(); const name = $('#amName').value.trim(), groupId = $('#amGroup').value;
      if (d.id) {
        const acc = c.accounts.find(a => a.id === d.id);
        if (!name) return alert('Enter an account name.');
        if (c.accounts.some(a => a.id !== acc.id && a.name.toLowerCase() === name.toLowerCase())) return alert('An account with this name already exists.');
        acc.name = name; acc.groupId = groupId; if (A.isPL(acc)) acc.opening = 0; save();
      } else {
        const r = addAccount(c, name, groupId, $('#amOpen').value, $('#amSide').value);
        if (typeof r === 'string') return alert(r);
      }
      closeModal(); render(); toast('Account saved');
    },
    createAccount: () => {
      const r = addAccount(co(), $('#naName').value, $('#naGroup').value, $('#naOpen').value, $('#naSide').value);
      if (typeof r === 'string') return alert(r);
      render(); toast(`Account "${r.name}" added`);
    },
    delAccount: d => {
      const c = co(); const a = c.accounts.find(x => x.id === d.id);
      if (c.entries.some(e => e.lines.some(l => l.accountId === d.id))) return alert('This account is used in entries and cannot be deleted.');
      if (!confirm(`Delete account "${a.name}"?`)) return;
      c.accounts = c.accounts.filter(x => x.id !== d.id); save(); render();
    },
    openLedger: d => { ui.ledgerAcc = d.id; ui.tab = 'ledger'; render(); },
    print: () => window.print(),
    csv: () => { if (ui.lastCsv) download(`${co().name}-${ui.lastCsv.name}-${ui.to}.csv`.replace(/[^\w.-]+/g, '_'), '﻿' + csv(ui.lastCsv.rows), 'text/csv'); },
    addStock: () => {
      const c = co(), date = $('#svDate').value, value = $('#svValue').value;
      if (!A.isValidDate(date)) return alert('Enter a valid date.');
      if (value === '' || Number(value) < 0) return alert('Enter the stock value (0 or more).');
      c.stockValuations = (c.stockValuations || []).filter(v => v.date !== date);
      c.stockValuations.push({ id: T.uid('s'), date, value: round2(value), note: $('#svNote').value.trim() });
      save(); render(); toast('Stock valuation saved');
    },
    delStock: d => { const c = co(); c.stockValuations = c.stockValuations.filter(v => v.id !== d.id); save(); render(); },
    exportOne: () => { const c = co(); download(`${c.name}-backup-${todayISO()}.json`.replace(/[^\w.-]+/g, '_'), JSON.stringify({ app: 'balance-sheet-studio', version: 1, companies: [c] }, null, 1), 'application/json'); },
    exportAll: () => download(`balance-sheet-studio-backup-${todayISO()}.json`, JSON.stringify({ app: 'balance-sheet-studio', version: 1, companies: db.companies }, null, 1), 'application/json'),
    clearEntries: () => {
      const c = co();
      if (!confirm(`Delete ALL ${c.entries.length} entries of "${c.name}"? Accounts and opening balances are kept. This cannot be undone.`)) return;
      c.entries = []; c.stockValuations = []; save(); ui.draft = null; render();
    },
    delCompany: () => {
      const c = co();
      if (prompt(`Type the business name to delete it permanently:\n${c.name}`) !== c.name) return;
      db.companies = db.companies.filter(x => x.id !== c.id); db.activeId = (db.companies[0] || {}).id || null;
      save(); ui.draft = null; ui.tab = 'dashboard'; resetPeriod(); render();
    },
  };

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    if (el.tagName === 'A') e.preventDefault();
    const fn = actions[el.dataset.act];
    if (fn) fn(el.dataset, el);
  });
  $('#newCompanyBtn').addEventListener('click', () => newCompanyModal());
  $('#companySelect').addEventListener('change', e => { db.activeId = e.target.value; save(); resetPeriod(); ui.draft = null; render(); });

  function onField(e) {
    const t = e.target, c = co();
    for (const h of fieldHooks) if (h(e)) return;
    if (t.dataset.f && ui.draft) {
      ui.draft[t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value;
      refreshDraftUI();
    } else if (t.dataset.lf && ui.draft) {
      const l = ui.draft.lines[+t.dataset.li]; l[t.dataset.lf] = t.value;
      if ((t.dataset.lf === 'dr' || t.dataset.lf === 'cr') && t.value !== '') {
        const other = t.dataset.lf === 'dr' ? 'cr' : 'dr';
        l[other] = ''; const o = app.querySelector(`[data-li="${t.dataset.li}"][data-lf="${other}"]`); if (o) o.value = '';
      }
      refreshDraftUI();
    } else if (t.dataset.period && e.type === 'change') {
      if (A.isValidDate(t.value)) { ui[t.dataset.period] = t.value; render(); }
    } else if (t.dataset.ui) {
      if (t.dataset.ui === 'search') { if (e.type !== 'input') return; ui.search = t.value; const pos = t.selectionStart; render(); const s = app.querySelector('[data-ui="search"]'); s.focus(); s.setSelectionRange(pos, pos); return; }
      if (e.type !== 'change') return;
      ui[t.dataset.ui] = t.type === 'checkbox' ? t.checked : t.value; render();
    } else if ((t.dataset.open || t.dataset.side) && e.type === 'change') {
      const a = c.accounts.find(x => x.id === (t.dataset.open || t.dataset.side));
      if (t.dataset.open) a.opening = Math.max(0, round2(t.value)); else a.openingSide = t.value;
      save(); render();
    } else if (t.dataset.co && e.type === 'change') {
      const k = t.dataset.co;
      if (k === 'gst') {
        c.gst = t.checked;
        if (c.gst) T.buildChart('none', 'none', true).filter(x => /GST/.test(x.name) && !c.accounts.some(a => a.name === x.name)).forEach(x => c.accounts.push(x));
      } else if (k === 'fyStartMonth') { c.fyStartMonth = Number(t.value); resetPeriod(); }
      else c[k] = t.value;
      save(); render(); toast('Saved');
    } else if (t.id === 'naGroup') {
      $('#naSide').value = A.GROUP_MAP[t.value].type === 'asset' ? 'Dr' : 'Cr';
    } else if (t.id === 'importFile' && e.type === 'change' && t.files[0]) {
      const r = new FileReader();
      r.onload = () => { try { const n = readBackup(r.result); render(); toast(`Restored ${n} business(es)`); } catch (err) { alert('Could not restore: ' + err.message); } };
      r.readAsText(t.files[0]);
    }
  }
  app.addEventListener('input', onField);
  app.addEventListener('change', onField);
  window.App = { co, save, render, esc, money, curr, ui, actions, VIEWS, fieldHooks, openModal, closeModal, toast, download, todayISO, fmtDate,
    get db() { return db; } };
  window.addEventListener('storage', ev => { if (ev.key === STORE) { db = load(); render(); } });

  render();
})();
