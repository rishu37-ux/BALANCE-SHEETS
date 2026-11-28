/* Final Accounts (Excel-style) editor: Trading & P&L Account and Balance Sheet in T-format */
(function () {
  'use strict';
  const App = window.App, F = window.Finals, A = window.Acc, T = window.Templates;
  const { esc, ui, actions } = App;
  const $ = s => document.querySelector(s);
  ui.fin = { id: null, view: 'both', edit: true };

  const co = () => App.co();
  const list = c => (c.finals = c.finals || []);
  const KIND_ORDER = F.KINDS;
  const sorted = c => list(c).slice().sort((a, b) => (a.yearEnd < b.yearEnd ? -1 : a.yearEnd > b.yearEnd ? 1 : KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)));
  function current(c) {
    let s = list(c).find(x => x.id === ui.fin.id);
    if (!s && list(c).length) { s = sorted(c)[0]; ui.fin.id = s.id; }
    return s || null;
  }
  const nf = v => App.money(Math.round((v + Number.EPSILON) * 100));
  const stLabel = s => `FY ${F.fyLabel(s.yearEnd)} · ${s.kind}${s.unit === 'lakhs' ? ' (₹ lakhs)' : ''}`;
  function heading(c) { return c.finHeading || c.name.toUpperCase(); }
  function sign(c) {
    const desig = { partnership: 'PARTNER', company: 'DIRECTOR' }[c.entityType] || 'PROP.';
    return { forL: c.signFor || `FOR ${c.name.toUpperCase()}`, name: c.signName || '', desig: c.signDesig || desig };
  }

  let saveTimer;
  function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(App.save, 300); }

  function getPath(obj, path) { return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj); }
  function setPath(obj, path, val) {
    const ks = path.split('.'); const last = ks.pop();
    const o = ks.reduce((x, k) => x[k], obj); o[last] = val;
  }

  // ---------------------------------------------------------------- cells
  function mk(edit) {
    const lab = (path, value, ph) => edit
      ? `<input class="cell" data-fp="${path}" value="${esc(value)}" placeholder="${esc(ph || 'Particulars')}">`
      : esc(value);
    const amt = (path, raw, computed, auto) => {
      if (!edit) return computed === null || computed === undefined ? '' : nf(computed);
      const bad = isNaN(F.evalExpr(raw));
      const hint = bad ? '<div class="hint neg">invalid number</div>'
        : F.isExpr(raw) ? `<div class="hint">= ${nf(computed)}</div>`
          : auto !== undefined && F.isBlank(raw) ? '<div class="hint">auto</div>' : '';
      return `<input class="cell num${bad ? ' bad' : ''}" inputmode="decimal" data-fp="${path}" value="${esc(raw)}" placeholder="${auto !== undefined ? esc(nf(auto)) : '0.00'}" title="You can type a sum like 1200+350-100">${hint}`;
    };
    const tools = (listPath, i, n) => edit
      ? `<span class="rowtools">${i > 0 ? `<button class="x" data-act="finMove" data-path="${listPath}" data-i="${i}" title="Move up">↑</button>` : '<span class="x" style="visibility:hidden">↑</span>'}<button class="x" data-act="finDel" data-path="${listPath}" data-i="${i}" title="Remove">✕</button></span>` : '';
    const add = (path, text) => ({ label: `<button class="btn link sm" data-act="finAdd" data-path="${path}">+ ${text}</button>`, amt: '', cls: 'addrow' });
    return { lab, amt, tools, add, edit };
  }
  const pre = (p, html) => `<span class="pre">${p}</span>${html}`;

  function tTable(L, R, heads) {
    const n = Math.max(L.length, R.length);
    const blank = { label: '', amt: '', cls: 'blank' };
    let rows = '';
    for (let i = 0; i < n; i++) {
      const l = L[i] || blank, r = R[i] || blank;
      rows += `<tr><td class="lbl ${l.cls || ''}"><div class="lc">${l.label}</div></td><td class="amt ${l.cls || ''}">${l.amt}</td>
        <td class="lbl ${r.cls || ''}"><div class="lc">${r.label}</div></td><td class="amt ${r.cls || ''}">${r.amt}</td></tr>`;
    }
    return { rows, head: `<tr><th>${heads[0]}</th><th class="num">AMOUNT</th><th>${heads[1]}</th><th class="num">AMOUNT</th></tr>` };
  }
  const totalRow = (a, b, label) => `<tr class="tot"><td class="lbl">${label || 'TOTAL'}</td><td class="amt">${nf(a)}</td><td class="lbl">${label || 'TOTAL'}</td><td class="amt">${nf(b)}</td></tr>`;

  function sheetHead(c, title, unit) {
    return `<div class="fhead"><div class="h1">${esc(heading(c))}</div><div class="h2">${esc(title)}</div>${unit ? `<div class="h3">${esc(unit)}</div>` : ''}</div>`;
  }
  function signBlock(c) {
    const g = sign(c);
    return `<div class="fsign"><div>${esc(g.forL)}</div><div class="sp"></div><div>${esc(g.name)}</div><div>${esc(g.desig)}</div></div>`;
  }

  // ---------------------------------------------------------------- P&L sheet
  function plSheet(c, s, r, edit) {
    const E = mk(edit), t = F.titles(s);
    let body = '';
    const tr = r.trading, Tt = s.trading;
    if (tr.enabled) {
      const L = [], R = [];
      L.push({ label: pre('TO', 'OPENING STOCK'), amt: E.amt('trading.openingStock', Tt.openingStock, tr.opening) });
      Tt.debits.forEach((it, i) => L.push({ label: E.tools('trading.debits', i) + pre('TO', E.lab(`trading.debits.${i}.label`, it.label)), amt: E.amt(`trading.debits.${i}.amt`, it.amt, tr.debits[i].value) }));
      if (edit) L.push(E.add('trading.debits', 'Add purchase / direct expense'));
      Tt.credits.forEach((it, i) => R.push({ label: E.tools('trading.credits', i) + pre('BY', E.lab(`trading.credits.${i}.label`, it.label)), amt: E.amt(`trading.credits.${i}.amt`, it.amt, tr.credits[i].value) }));
      if (edit) R.push(E.add('trading.credits', 'Add sales item'));
      R.push({ label: pre('BY', 'CLOSING STOCK'), amt: E.amt('trading.closingStock', Tt.closingStock, tr.closing) });
      if (tr.gp >= 0) L.push({ label: pre('TO', 'GROSS PROFIT C/D'), amt: nf(tr.gp), cls: 'calc' });
      else R.push({ label: pre('BY', 'GROSS LOSS C/D'), amt: nf(-tr.gp), cls: 'calc' });
      const tt = tTable(L, R, ['PARTICULARS', 'PARTICULARS']);
      body += tt.rows + totalRow(tr.total, tr.total) + '<tr class="gap"><td colspan="4"></td></tr>';
    }
    const L = [], R = [];
    if (tr.enabled && tr.gp < 0) L.push({ label: pre('TO', 'GROSS LOSS B/D'), amt: nf(-tr.gp), cls: 'calc' });
    if (tr.enabled && tr.gp >= 0) R.push({ label: pre('BY', 'GROSS PROFIT B/D'), amt: nf(tr.gp), cls: 'calc' });
    s.expenses.forEach((it, i) => {
      const x = r.expenses[i];
      L.push({ label: E.tools('expenses', i) + pre('TO', E.lab(`expenses.${i}.label`, it.label)), amt: E.amt(`expenses.${i}.amt`, it.amt, x.value, it.auto === 'dep' ? x.autoValue : undefined) });
    });
    if (edit) L.push(E.add('expenses', 'Add expense'));
    s.incomes.forEach((it, i) => R.push({ label: E.tools('incomes', i) + pre('BY', E.lab(`incomes.${i}.label`, it.label)), amt: E.amt(`incomes.${i}.amt`, it.amt, r.incomes[i].value) }));
    if (edit) R.push(E.add('incomes', 'Add income'));
    if (r.netProfit >= 0) L.push({ label: pre('TO', 'NET PROFIT'), amt: nf(r.netProfit), cls: 'calc strong' });
    else R.push({ label: pre('BY', 'NET LOSS'), amt: nf(-r.netProfit), cls: 'calc strong' });
    const tt = tTable(L, R, ['PARTICULARS', 'PARTICULARS']);
    body += tt.rows + totalRow(r.plTotal, r.plTotal);
    return `<div class="fsheet">${sheetHead(c, t.pl, t.unit)}<div class="table-wrap"><table class="ftable"><thead>${tt.head}</thead><tbody>${body}</tbody></table></div>${signBlock(c)}</div>`;
  }

  // ---------------------------------------------------------------- Balance sheet
  function bsSheet(c, s, r, edit, all) {
    const E = mk(edit), t = F.titles(s), C = s.capital, cap = r.capital;
    const L = [], R = [];
    let capHint = '';
    if (cap.carriedFrom && F.isBlank(C.opening)) capHint = edit ? `<div class="hint">closing capital of ${esc(stLabel(cap.carriedFrom))}</div>` : '';
    L.push({ label: E.lab('capital.label', C.label, 'CAPITAL'), amt: edit
      ? E.amt('capital.opening', C.opening, cap.opening, cap.carried !== null ? cap.carried : undefined).replace('<div class="hint">auto</div>', '') + capHint
      : nf(cap.opening) });
    L.push({ label: cap.profit >= 0 ? 'ADD NET PROFIT' : 'LESS NET LOSS', amt: nf(Math.abs(cap.profit)), cls: 'calc' });
    if (edit || cap.introduced) L.push({ label: 'ADD CAPITAL INTRODUCED', amt: E.amt('capital.introduced', C.introduced, cap.introduced) });
    L.push({ label: '', amt: nf(cap.subtotal), cls: 'calc sub' });
    L.push({ label: 'LESS DRAWINGS', amt: E.amt('capital.drawings', C.drawings, cap.drawings) });
    L.push({ label: '', amt: nf(cap.closing), cls: 'calc strong sub' });
    const sections = (key, secs, rs) => {
      secs.forEach((sc, si) => {
        if (edit) {
          L_or_R(key).push({ label: `<span class="rowtools"><button class="x" data-act="finDel" data-path="${key}" data-i="${si}" title="Remove section">✕</button></span>${E.lab(`${key}.${si}.title`, sc.title, 'Section heading (optional)')}`, amt: '', cls: 'sect' });
        } else if (sc.title) L_or_R(key).push({ label: esc(sc.title), amt: '', cls: 'sect' });
        sc.items.forEach((it, i) => L_or_R(key).push({ label: E.tools(`${key}.${si}.items`, i) + E.lab(`${key}.${si}.items.${i}.label`, it.label), amt: E.amt(`${key}.${si}.items.${i}.amt`, it.amt, rs[si].items[i].value) }));
        if (edit) L_or_R(key).push(E.add(`${key}.${si}.items`, 'Add item'));
      });
      if (edit) L_or_R(key).push({ label: `<button class="btn link sm" data-act="finAddSection" data-path="${key}">+ Add section</button>`, amt: '', cls: 'addrow' });
    };
    const L_or_R = key => (key === 'liabSections' ? L : R);
    sections('liabSections', s.liabSections, r.liab);

    if (s.fixedAssets.length || edit) R.push({ label: E.lab('fixedTitle', s.fixedTitle, 'FIXED ASSETS'), amt: '', cls: 'sect' });
    s.fixedAssets.forEach((a, i) => {
      const x = r.fixed[i];
      R.push({ label: E.tools('fixedAssets', i) + E.lab(`fixedAssets.${i}.label`, a.label, 'Asset name'), amt: E.amt(`fixedAssets.${i}.cost`, a.cost, x.costV) });
      R.push({ label: edit ? `LESS DEP. @ <input class="cell rate" data-fp="fixedAssets.${i}.rate" value="${esc(a.rate)}" inputmode="decimal">%`
        : `LESS DEP.${a.rate ? ' @ ' + esc(a.rate) + '%' : ''}`, amt: E.amt(`fixedAssets.${i}.dep`, a.dep, x.depV, x.autoDep).replace('<div class="hint">auto</div>', ''), cls: 'dep' });
      R.push({ label: '', amt: nf(x.net), cls: 'calc sub' });
    });
    if (edit) R.push({ label: '<button class="btn link sm" data-act="finAddFixed">+ Add fixed asset</button>', amt: '', cls: 'addrow' });
    sections('assetSections', s.assetSections, r.assets);
    if (r.trading.enabled) R.push({ label: 'CLOSING STOCK', amt: nf(r.closingStock) + (edit ? '<div class="hint">from Trading A/c</div>' : ''), cls: 'calc' });

    const tt = tTable(L, R, ['LIABILITIES', 'ASSETS']);
    return `<div class="fsheet">${sheetHead(c, t.bs, t.unit)}<div class="table-wrap"><table class="ftable"><thead>${tt.head}</thead>
      <tbody>${tt.rows}${totalRow(r.totalLiab, r.totalAssets)}</tbody></table></div>${signBlock(c)}</div>`;
    void all;
  }

  // ---------------------------------------------------------------- view
  function viewFinals(c) {
    const s = current(c);
    const imp = `<label class="btn" style="display:inline-flex;flex-direction:row;color:var(--ink)">📥 Import Excel<input type="file" data-finimport accept=".xlsx,.xls" hidden></label>`;
    if (!s) {
      return `<div class="panel" style="text-align:center;padding:28px 16px"><h2>Final Accounts — Trading, Profit &amp; Loss and Balance Sheet</h2>
        <p class="muted">Type your figures directly into a ready T-format (Liabilities | Assets) — totals, net profit, capital and depreciation are calculated automatically.<br>
        अपनी वैल्यूज़ सीधे डालें — Net Profit, Capital, Depreciation और Total अपने आप बनेंगे।</p>
        <div class="row" style="justify-content:center"><button class="btn primary" data-act="finNew">+ Create statement</button>${imp}</div></div>`;
    }
    const r = F.compute(list(c), s);
    const others = sorted(c).filter(x => x.id !== s.id);
    const chips = sorted(c).map(x => `<button class="btn ${x.id === s.id ? 'primary' : ''}" data-act="finSel" data-id="${x.id}">${esc(stLabel(x))}</button>`).join('');
    const status = r.errors.length ? `<div class="banner err">Please check: ${r.errors.map(esc).join(', ')}</div>` : '';
    const bal = r.balanced
      ? `<div class="banner ok">✔ Balance Sheet tallies — Liabilities ${nf(r.totalLiab)} = Assets ${nf(r.totalAssets)} · Net ${r.netProfit >= 0 ? 'Profit' : 'Loss'} ${nf(Math.abs(r.netProfit))}</div>`
      : `<div class="banner err">⚠️ Balance Sheet does not tally — Liabilities ${nf(r.totalLiab)} vs Assets ${nf(r.totalAssets)}. Difference <b>${nf(Math.abs(r.diff))}</b> (${r.diff > 0 ? 'liabilities are more' : 'assets are more'}). Check the figures.</div>`;
    const edit = ui.fin.edit;
    const v = ui.fin.view;
    return `<div class="panel no-print">
        <div class="spread"><div class="row">${chips}</div>
          <div class="row"><button class="btn" data-act="finNew">+ New statement</button>${imp}</div></div>
        <div class="row" style="margin-top:12px">
          <label>Type<select data-fs="kind">${F.KINDS.map(k => `<option ${k === s.kind ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
          <label>Year ending<input type="date" data-fs="yearEnd" value="${s.yearEnd}"></label>
          <label>Amounts in<select data-fs="unit"><option value="rupees" ${s.unit !== 'lakhs' ? 'selected' : ''}>Rupees</option><option value="lakhs" ${s.unit === 'lakhs' ? 'selected' : ''}>Lakhs</option></select></label>
          <label>Opening capital<select data-fs="capFrom"><option value="">Enter manually</option>${others.map(x => `<option value="${x.id}" ${x.id === s.capital.fromId ? 'selected' : ''}>Closing capital of ${esc(stLabel(x))}</option>`).join('')}</select></label>
          <label class="inline"><input type="checkbox" data-fp="trading.enabled" ${s.trading.enabled ? 'checked' : ''}> Trading A/c (stock, purchases, gross profit)</label>
        </div>
        <details style="margin-top:10px"><summary class="small">Heading &amp; signature</summary>
          <div class="grid g4" style="margin-top:8px">
            <label>Heading (firm name &amp; place)<input data-co="finHeading" value="${esc(heading(c))}"></label>
            <label>Signature line 1<input data-co="signFor" value="${esc(sign(c).forL)}"></label>
            <label>Name<input data-co="signName" value="${esc(sign(c).name)}"></label>
            <label>Designation<input data-co="signDesig" value="${esc(sign(c).desig)}"></label>
          </div></details>
        <div class="row" style="margin-top:12px;justify-content:space-between">
          <div class="row">
            ${[['both', 'Both'], ['pl', 'Trading & P&L'], ['bs', 'Balance Sheet']].map(([k, l]) => `<button class="btn ${v === k ? 'primary' : ''}" data-act="finView" data-v="${k}">${l}</button>`).join('')}
            <button class="btn" data-act="finEdit">${edit ? '👁 Preview' : '✏️ Edit'}</button>
          </div>
          <div class="row">
            <button class="btn" data-act="finRoll" data-kind="Estimated" title="Create next year's statement with capital and asset values carried forward">→ Next year (Estimated)</button>
            <button class="btn" data-act="finRoll" data-kind="Projected">→ Next year (Projected)</button>
            <button class="btn" data-act="finCopy" title="Duplicate this statement">⧉ Duplicate</button>
            <button class="btn" data-act="finPrint">🖨️ Print / PDF</button>
            <button class="btn" data-act="finExport">⬇️ Excel</button>
            <button class="btn danger" data-act="finDelStmt">Delete</button>
          </div></div>
      </div>
      <div class="no-print">${status}${bal}</div>
      ${edit ? '<p class="small muted no-print">✏️ Click any white cell to type. Amounts accept sums like <code>116640-54606</code> or <code>1428+1473+1357</code>. Grey cells are calculated automatically. Leave depreciation blank to use the rate.</p>' : ''}
      <div class="fwrap ${edit ? 'editing' : ''}">
        ${v !== 'bs' ? plSheet(c, s, r, edit) : ''}
        ${v !== 'pl' ? bsSheet(c, s, r, edit, list(c)) : ''}
      </div>`;
  }
  App.VIEWS.finals = viewFinals;

  // ---------------------------------------------------------------- actions
  function fyEnds() {
    const t = App.todayISO(); const c = co(); const out = [];
    const cur = A.fyEnd(t, c.fyStartMonth);
    for (let k = -3; k <= 2; k++) out.push(A.addYears(cur, k));
    return out;
  }
  function blankItem() { return F.item('', ''); }

  Object.assign(actions, {
    finSel: d => { ui.fin.id = d.id; App.render(); },
    finView: d => { ui.fin.view = d.v; App.render(); },
    finEdit: () => { ui.fin.edit = !ui.fin.edit; App.render(); },
    finNew: () => {
      const c = co(); const cur = current(c);
      const ends = fyEnds(); const def = A.addYears(A.fyEnd(App.todayISO(), c.fyStartMonth), -1);
      App.openModal(`<h2>New statement</h2><div class="grid">
        <div class="grid g2">
          <label>Financial year<select id="fnEnd">${ends.map(e => `<option value="${e}" ${e === def ? 'selected' : ''}>FY ${F.fyLabel(e)} (year ending ${App.fmtDate(e)})</option>`).join('')}</select></label>
          <label>Type<select id="fnKind">${F.KINDS.map(k => `<option>${k}</option>`).join('')}</select></label>
          <label>Amounts in<select id="fnUnit"><option value="rupees">Rupees</option><option value="lakhs">Lakhs</option></select></label>
        </div>
        <div class="small muted">Start with</div>
        <label class="inline"><input type="radio" name="fnFrom" value="blank" checked> Blank format for my business type (common heads ready to fill)</label>
        ${cur ? `<label class="inline"><input type="radio" name="fnFrom" value="copy"> Copy of ${esc(stLabel(cur))} (same heads &amp; figures)</label>` : ''}
        ${c.entries.length ? '<label class="inline"><input type="radio" name="fnFrom" value="books"> Figures from my entries / books for that year</label>' : ''}
        <div class="row" style="justify-content:flex-end"><button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" data-act="finCreate">Create</button></div></div>`);
    },
    finCreate: () => {
      const c = co(); const yearEnd = $('#fnEnd').value, kind = $('#fnKind').value, unit = $('#fnUnit').value;
      const from = (document.querySelector('input[name="fnFrom"]:checked') || {}).value;
      let s;
      if (from === 'copy') { s = JSON.parse(JSON.stringify(current(c))); s.id = F.uid('fs'); }
      else if (from === 'books') s = F.fromBooks(c, A, yearEnd, {});
      else s = F.newStatement(c, { yearEnd });
      Object.assign(s, { yearEnd, kind, unit });
      list(c).push(s); ui.fin.id = s.id; ui.fin.edit = true; ui.fin.view = 'both'; App.save(); App.closeModal(); App.render();
      App.toast('Statement created');
    },
    finRoll: d => {
      const c = co(), s = current(c);
      const n = F.rollForward(list(c), s, d.kind);
      if (d.kind === 'Projected' && list(c).some(x => x.yearEnd === n.yearEnd && x.kind === 'Estimated')) n.capital.fromId = s.id;
      list(c).push(n); ui.fin.id = n.id; App.save(); App.render();
      App.toast(`FY ${F.fyLabel(n.yearEnd)} ${d.kind} created — capital & WDV carried forward. Update the figures.`);
    },
    finCopy: () => {
      const c = co(), s = JSON.parse(JSON.stringify(current(c))); s.id = F.uid('fs');
      list(c).push(s); ui.fin.id = s.id; App.save(); App.render(); App.toast('Duplicated — change Type / Amounts in as needed');
    },
    finDelStmt: () => {
      const c = co(), s = current(c);
      if (!confirm(`Delete ${stLabel(s)}? This cannot be undone.`)) return;
      c.finals = list(c).filter(x => x.id !== s.id);
      c.finals.forEach(x => { if (x.capital.fromId === s.id) { x.capital.opening = String(F.compute(list(c).concat([s]), x).capital.opening); x.capital.fromId = ''; } });
      ui.fin.id = null; App.save(); App.render();
    },
    finAdd: d => { const s = current(co()); getPath(s, d.path).push(blankItem()); App.save(); App.render(); focusLast(d.path, getPath(s, d.path).length - 1); },
    finDel: d => {
      const s = current(co()); const arr = getPath(s, d.path); const it = arr[+d.i];
      const name = it && (it.label || it.title);
      if ((it.amt || it.cost || (it.items && it.items.length)) && !confirm(`Remove "${name || 'this row'}"?`)) return;
      arr.splice(+d.i, 1); App.save(); App.render();
    },
    finMove: d => { const arr = getPath(current(co()), d.path); const i = +d.i; [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; App.save(); App.render(); },
    finAddSection: d => { const s = current(co()); s[d.path].push({ id: F.uid('s'), title: '', items: [blankItem()] }); App.save(); App.render(); focusLast(d.path, s[d.path].length - 1, 'title'); },
    finAddFixed: () => { const s = current(co()); s.fixedAssets.push({ id: F.uid('a'), label: '', cost: '', rate: '', dep: '' }); App.save(); App.render(); focusLast('fixedAssets', s.fixedAssets.length - 1); },
    finPrint: () => {
      const was = ui.fin.edit; ui.fin.edit = false; App.render();
      const back = () => { ui.fin.edit = was; App.render(); window.removeEventListener('afterprint', back); };
      window.addEventListener('afterprint', back);
      setTimeout(() => window.print(), 50);
    },
    finExport: () => exportExcel(co()),
  });
  function focusLast(path, i, field) {
    const el = document.querySelector(`[data-fp="${path}.${i}.${field || 'label'}"]`);
    if (el) el.focus();
  }

  // ---------------------------------------------------------------- field input
  App.fieldHooks.push(e => {
    const t = e.target, c = co();
    if (t.dataset.finimport !== undefined && e.type === 'change') { if (t.files[0]) importFile(t.files[0]); return true; }
    if (!c) return false;
    const s = current(c);
    if (t.dataset.fp && s) {
      const isBox = t.type === 'checkbox';
      if (isBox ? e.type !== 'change' : e.type !== 'input') return true;
      setPath(s, t.dataset.fp, isBox ? t.checked : t.value);
      saveSoon();
      const fp = t.dataset.fp, a = t.selectionStart, b = t.selectionEnd;
      const y = window.scrollY;
      App.render();
      const el = document.querySelector(`[data-fp="${fp}"]`);
      if (el && !isBox) { el.focus({ preventScroll: true }); try { el.setSelectionRange(a, b); } catch (x) { /* ignore */ } }
      window.scrollTo(0, y);
      return true;
    }
    if (t.dataset.fs && s && e.type === 'change') {
      const k = t.dataset.fs;
      if (k === 'capFrom') { s.capital.fromId = t.value; if (t.value) s.capital.opening = ''; }
      else if (k === 'yearEnd') { if (A.isValidDate(t.value)) s.yearEnd = t.value; }
      else s[k] = t.value;
      App.save(); App.render(); return true;
    }
    return false;
  });

  // ---------------------------------------------------------------- Excel import / export
  function importFile(file) {
    if (!window.XLSX) return alert('Excel library failed to load.');
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const wb = window.XLSX.read(new Uint8Array(rd.result), { type: 'array', cellFormula: true });
        const sheets = wb.SheetNames.map(n => {
          const ws = wb.Sheets[n];
          const rows = ws['!ref'] ? window.XLSX.utils.decode_range(ws['!ref']).e.r + 1 : 0;
          return { name: n, rows, cell: a => ws[a] };
        });
        const p = F.parseWorkbook(sheets);
        if (!p.statements.length) return alert('No Profit & Loss or Balance Sheet found in this file. The sheet should have a title like "PROFIT & LOSS ACCOUNT" or "BALANCE SHEET" with Particulars/Amount columns (A–D).');
        let c = co();
        if (!c) {
          const name = (p.signFor || '').replace(/^FOR\s+/i, '').trim() || p.heading || 'My Business';
          c = T.newCompany({ name: titleCase(name), businessType: 'services', entityType: 'proprietor' });
          App.db.companies.push(c); App.db.activeId = c.id;
        }
        if (p.heading) c.finHeading = p.heading;
        if (p.signFor) c.signFor = p.signFor;
        if (p.signName) c.signName = p.signName;
        if (p.signDesig) c.signDesig = p.signDesig;
        list(c).push(...p.statements);
        ui.fin.id = p.statements[0].id; ui.fin.edit = true; ui.tab = 'finals';
        App.save(); App.render();
        const bad = p.statements.filter(s => !F.compute(list(c), s).balanced).length;
        App.toast(`Imported ${p.statements.length} statement(s)` + (bad ? ` — ${bad} not tallying, please check` : ' — all tally ✔'));
      } catch (err) { alert('Could not read this Excel file: ' + err.message); }
    };
    rd.readAsArrayBuffer(file);
  }
  const titleCase = s => s.toLowerCase().replace(/\b\w/g, ch => ch.toUpperCase());

  function exportExcel(c) {
    const X = window.XLSX; if (!X) return alert('Excel library failed to load.');
    const wb = X.utils.book_new();
    const used = new Set();
    const nameOf = base => { let n = base.replace(/[\\/?*[\]:]/g, '').slice(0, 31), k = 2; while (used.has(n)) n = base.slice(0, 28) + ' ' + k++; used.add(n); return n; };
    const num = (raw, v) => (F.isExpr(raw) ? { t: 'n', v, f: String(raw).replace(/^=/, ''), z: '0.00' } : { t: 'n', v, z: '0.00' });
    const g = sign(c);
    sorted(c).forEach(s => {
      const r = F.compute(list(c), s), t = F.titles(s);
      const head = [[heading(c)], [t.pl + (t.unit ? ' ' + t.unit : '')], [], ['PARTICULARS', 'AMOUNT', 'PARTICULARS', 'AMOUNT']];
      const zip = (L, R) => { const n = Math.max(L.length, R.length), o = []; for (let i = 0; i < n; i++) o.push([...(L[i] || ['', '']), ...(R[i] || ['', ''])]); return o; };
      let rows = head.slice();
      if (r.trading.enabled) {
        const L = [['TO OPENING STOCK', num(s.trading.openingStock, r.trading.opening)]].concat(s.trading.debits.map((it, i) => ['TO ' + it.label, num(it.amt, r.trading.debits[i].value)]));
        const R = s.trading.credits.map((it, i) => ['BY ' + it.label, num(it.amt, r.trading.credits[i].value)]).concat([['BY CLOSING STOCK', num(s.trading.closingStock, r.trading.closing)]]);
        if (r.trading.gp >= 0) L.push(['TO GROSS PROFIT C/D', r.trading.gp]); else R.push(['BY GROSS LOSS C/D', -r.trading.gp]);
        rows = rows.concat(zip(L, R), [['TOTAL', r.trading.total, 'TOTAL', r.trading.total], []]);
      }
      const L = [], R = [];
      if (r.trading.enabled) { if (r.trading.gp < 0) L.push(['TO GROSS LOSS B/D', -r.trading.gp]); else R.push(['BY GROSS PROFIT B/D', r.trading.gp]); }
      s.expenses.forEach((it, i) => L.push(['TO ' + it.label, num(it.amt, r.expenses[i].value)]));
      s.incomes.forEach((it, i) => R.push(['BY ' + it.label, num(it.amt, r.incomes[i].value)]));
      if (r.netProfit >= 0) L.push(['TO NET PROFIT', r.netProfit]); else R.push(['BY NET LOSS', -r.netProfit]);
      rows = rows.concat(zip(L, R), [[], ['TOTAL', r.plTotal, 'TOTAL', r.plTotal], [], [], ['', '', g.forL], ['', '', g.name], ['', '', g.desig]]);
      addSheet(nameOf(`P&L ${F.fyLabel(s.yearEnd)} ${s.kind}`), rows);

      const BL = [[s.capital.label, num(s.capital.opening, r.capital.opening)], [r.capital.profit >= 0 ? 'ADD NET PROFIT' : 'LESS NET LOSS', Math.abs(r.capital.profit)]];
      if (r.capital.introduced) BL.push(['ADD CAPITAL INTRODUCED', num(s.capital.introduced, r.capital.introduced)]);
      BL.push(['', r.capital.subtotal], ['LESS DRAWINGS', num(s.capital.drawings, r.capital.drawings)], ['', r.capital.closing]);
      const BR = [];
      const secRows = (secs, rs, out) => secs.forEach((sc, si) => { if (sc.title) out.push([sc.title, '']); sc.items.forEach((it, i) => out.push([it.label, num(it.amt, rs[si].items[i].value)])); });
      secRows(s.liabSections, r.liab, BL);
      if (s.fixedAssets.length) BR.push([s.fixedTitle, '']);
      s.fixedAssets.forEach((a, i) => { const x = r.fixed[i]; BR.push([a.label, num(a.cost, x.costV)], [`LESS DEP.${a.rate ? ' @ ' + a.rate + '%' : ''}`, x.depV], ['', x.net]); });
      secRows(s.assetSections, r.assets, BR);
      if (r.trading.enabled) BR.push(['CLOSING STOCK', r.closingStock]);
      const brows = [[heading(c)], [t.bs + (t.unit ? ' ' + t.unit : '')], [], ['LIABILITIES', 'AMOUNT', 'ASSETS', 'AMOUNT']]
        .concat(zip(BL, BR), [[], ['TOTAL', r.totalLiab, 'TOTAL', r.totalAssets], [], [], ['', '', g.forL], ['', '', g.name], ['', '', g.desig]]);
      addSheet(nameOf(`BS ${F.fyLabel(s.yearEnd)} ${s.kind}`), brows);
    });
    function addSheet(name, rows) {
      const ws = X.utils.aoa_to_sheet(rows.map(rw => rw.map(v => (typeof v === 'number' ? { t: 'n', v, z: '0.00' } : v))));
      ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } }];
      ws['!cols'] = [{ wch: 40 }, { wch: 15 }, { wch: 40 }, { wch: 15 }];
      X.utils.book_append_sheet(wb, ws, name);
    }
    X.writeFile(wb, `${c.name.replace(/[^\w.-]+/g, '_')}_Final_Accounts.xlsx`);
  }

  App.render();
})();
