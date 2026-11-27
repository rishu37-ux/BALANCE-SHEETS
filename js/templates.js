/*
 * Ready-made charts of accounts for different kinds of business,
 * plus a sample-data generator so a new user can see a working example.
 */
(function (root) {
  'use strict';

  const BUSINESS_TYPES = [
    { id: 'retail',        name: 'Retail / Shop',             hi: 'दुकान / रिटेल',        icon: '🛒', desc: 'Kirana, garments, electronics, medical store — buy & sell goods' },
    { id: 'wholesale',     name: 'Wholesale / Distribution',  hi: 'होलसेल / डिस्ट्रीब्यूशन', icon: '📦', desc: 'Trading, distributors, stockists, dealers' },
    { id: 'services',      name: 'Services',                  hi: 'सर्विसेज',              icon: '🛠️', desc: 'Repair, salon, agency, IT services, transport, events' },
    { id: 'consultancy',   name: 'Consultancy / Professional', hi: 'कंसल्टेंसी / प्रोफेशनल', icon: '💼', desc: 'CA, lawyer, architect, doctor, business consultant' },
    { id: 'manufacturing', name: 'Manufacturing',             hi: 'मैन्युफैक्चरिंग',        icon: '🏭', desc: 'Factory, workshop, production unit' },
    { id: 'restaurant',    name: 'Restaurant / Food',         hi: 'रेस्टोरेंट / फूड',        icon: '🍽️', desc: 'Restaurant, café, cloud kitchen, caterer' },
    { id: 'freelancer',    name: 'Freelancer / Individual',   hi: 'फ्रीलांसर',             icon: '💻', desc: 'Designer, developer, writer, tutor, creator' },
    { id: 'generic',       name: 'Any Other Business',        hi: 'कोई भी अन्य काम',       icon: '📒', desc: 'General template — customise as you like' },
  ];

  const ENTITY_TYPES = [
    { id: 'proprietor',  name: 'Sole Proprietorship' },
    { id: 'partnership', name: 'Partnership / LLP' },
    { id: 'company',     name: 'Private / Public Limited Company' },
  ];

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const equity = {
    proprietor: [["Owner's Capital", 'capital'], ['Drawings', 'capital']],
    partnership: [["Partner A - Capital", 'capital'], ["Partner B - Capital", 'capital'], ["Partner A - Drawings", 'capital'], ["Partner B - Drawings", 'capital']],
    company: [['Equity Share Capital', 'capital'], ['General Reserve', 'reserves']],
  };

  const common = [
    ['Cash in Hand', 'cash'],
    ['Bank Account', 'bank'],
    ['Sundry Debtors (Customers)', 'debtors'],
    ['Sundry Creditors (Suppliers)', 'creditors'],
    ['Furniture & Fixtures', 'fixed'],
    ['Computers & Office Equipment', 'fixed'],
    ['Security Deposits', 'ncasset'],
    ['Advances to Staff / Suppliers', 'loansadv'],
    ['Prepaid Expenses', 'otherca'],
    ['Bank Loan (Term Loan)', 'ltloan'],
    ['Bank Overdraft / Cash Credit', 'stloan'],
    ['Outstanding Expenses', 'provisions'],
    ['Salary Payable', 'provisions'],
    ['Interest Received', 'otherinc'],
    ['Discount Received', 'otherinc'],
    ['Miscellaneous Income', 'otherinc'],
    ['Rent', 'indirectexp'],
    ['Salaries', 'indirectexp'],
    ['Electricity Charges', 'indirectexp'],
    ['Telephone & Internet', 'indirectexp'],
    ['Office Expenses', 'indirectexp'],
    ['Printing & Stationery', 'indirectexp'],
    ['Travelling & Conveyance', 'indirectexp'],
    ['Advertisement & Marketing', 'indirectexp'],
    ['Repairs & Maintenance', 'indirectexp'],
    ['Professional & Legal Fees', 'indirectexp'],
    ['Bank Charges', 'indirectexp'],
    ['Interest on Loan', 'indirectexp'],
    ['Depreciation', 'indirectexp'],
    ['Insurance', 'indirectexp'],
  ];

  const byType = {
    retail: [
      ['Stock-in-Hand', 'stock'], ['Sales', 'sales'], ['Sales Returns', 'sales'],
      ['Purchases', 'purchases'], ['Purchase Returns', 'purchases'],
      ['Freight Inward', 'directexp'], ['UPI / Card Settlement Receivable', 'otherca'],
      ['Shop Fit-out', 'fixed'], ['Discount Allowed', 'indirectexp'], ['Packing Material', 'indirectexp'],
    ],
    wholesale: [
      ['Stock-in-Hand', 'stock'], ['Sales', 'sales'], ['Sales Returns', 'sales'],
      ['Purchases', 'purchases'], ['Purchase Returns', 'purchases'],
      ['Freight Inward', 'directexp'], ['Loading & Unloading', 'directexp'],
      ['Vehicles', 'fixed'], ['Godown Rent', 'indirectexp'], ['Freight Outward', 'indirectexp'],
      ['Commission Paid', 'indirectexp'], ['Discount Allowed', 'indirectexp'], ['Commission Received', 'otherinc'],
    ],
    services: [
      ['Service Income', 'sales'], ['Subcontractor Charges', 'directexp'], ['Service Materials & Consumables', 'directexp'],
      ['Tools & Equipment', 'fixed'], ['TDS Receivable', 'otherca'], ['Advance from Customers', 'othercl'],
      ['Software Subscriptions', 'indirectexp'], ['Vehicle Running Expenses', 'indirectexp'],
    ],
    consultancy: [
      ['Consultancy Fees', 'sales'], ['Retainer Fees', 'sales'], ['Reimbursement of Expenses', 'sales'],
      ['Associate / Sub-consultant Fees', 'directexp'], ['TDS Receivable', 'otherca'], ['Advance from Clients', 'othercl'],
      ['Software Subscriptions', 'indirectexp'], ['Books & Periodicals', 'indirectexp'], ['Membership & Subscriptions', 'indirectexp'],
      ['Client Entertainment', 'indirectexp'],
    ],
    manufacturing: [
      ['Raw Material Stock', 'stock'], ['Work-in-Progress', 'stock'], ['Finished Goods Stock', 'stock'],
      ['Sales', 'sales'], ['Sales Returns', 'sales'], ['Scrap Sales', 'sales'],
      ['Raw Material Purchases', 'purchases'], ['Purchase Returns', 'purchases'],
      ['Factory Wages', 'directexp'], ['Power & Fuel', 'directexp'], ['Carriage Inward', 'directexp'], ['Factory Expenses', 'directexp'],
      ['Land & Building', 'fixed'], ['Plant & Machinery', 'fixed'], ['Vehicles', 'fixed'],
      ['Freight Outward', 'indirectexp'], ['Discount Allowed', 'indirectexp'],
    ],
    restaurant: [
      ['Kitchen Stock (Food & Beverages)', 'stock'], ['Food Sales', 'sales'], ['Beverage Sales', 'sales'], ['Online Delivery Sales', 'sales'],
      ['Food & Beverage Purchases', 'purchases'], ['Kitchen Gas & Fuel', 'directexp'], ['Kitchen Staff Wages', 'directexp'],
      ['Kitchen Equipment', 'fixed'], ['Delivery Platform Receivable', 'otherca'],
      ['Delivery Platform Commission', 'indirectexp'], ['Housekeeping & Cleaning', 'indirectexp'],
    ],
    freelancer: [
      ['Professional Income', 'sales'], ['Freelance Platform Receivable', 'otherca'], ['TDS Receivable', 'otherca'],
      ['Outsourcing Charges', 'directexp'], ['Software & Tools', 'indirectexp'], ['Platform Fees', 'indirectexp'],
    ],
    generic: [
      ['Stock-in-Hand', 'stock'], ['Sales / Income', 'sales'], ['Service Income', 'sales'], ['Purchases', 'purchases'],
      ['Direct Expenses', 'directexp'],
    ],
  };

  const gstAccounts = [
    ['Input CGST', 'otherca'], ['Input SGST', 'otherca'], ['Input IGST', 'otherca'],
    ['Output CGST', 'duties'], ['Output SGST', 'duties'], ['Output IGST', 'duties'],
  ];

  function uid(prefix) {
    return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  function buildChart(businessType, entityType, gst) {
    const list = [].concat(equity[entityType] || equity.proprietor, byType[businessType] || byType.generic, common, gst ? gstAccounts : []);
    const seen = new Set();
    return list.filter(([n]) => !seen.has(n) && seen.add(n)).map(([name, groupId]) => ({
      id: uid('a'), name, groupId, opening: 0, openingSide: ['asset'].includes((root.Acc || require('./accounting')).GROUP_MAP[groupId].type) ? 'Dr' : 'Cr',
    }));
  }

  function newCompany(opts) {
    return {
      id: uid('c'),
      name: opts.name || 'My Business',
      businessType: opts.businessType || 'generic',
      entityType: opts.entityType || 'proprietor',
      fyStartMonth: Number(opts.fyStartMonth) || 4,
      currency: opts.currency || 'INR',
      gst: !!opts.gst,
      address: opts.address || '',
      gstin: '', pan: '',
      accounts: buildChart(opts.businessType, opts.entityType, opts.gst),
      entries: [],
      stockValuations: [],
      seq: 0,
      createdAt: new Date().toISOString(),
    };
  }

  /** Adds a realistic set of sample transactions for the current FY. */
  function addSampleData(c, today) {
    const Acc = root.Acc || require('./accounting');
    const fs = Acc.fyStart(today, c.fyStartMonth);
    const d = n => { const x = Acc.addDays(fs, n); return x > today ? today : x; };
    const find = (groupId, hint) => {
      const inG = c.accounts.filter(a => a.groupId === groupId);
      return (hint && inG.find(a => a.name.toLowerCase().includes(hint))) || inG[0];
    };
    const cap = find('capital', 'capital');
    const cash = find('cash'), bank = find('bank'), debt = find('debtors'), cred = find('creditors');
    const sales = find('sales'), purch = find('purchases'), direct = find('directexp');
    const fixed = find('fixed', 'computer') || find('fixed'), loan = find('ltloan');
    const rent = find('indirectexp', 'rent'), sal = find('indirectexp', 'salar'), elec = find('indirectexp', 'electric');
    const depr = find('indirectexp', 'depreciation'), interest = find('indirectexp', 'interest');
    const draw = c.accounts.find(a => a.groupId === 'capital' && /drawing/i.test(a.name));
    const outGst = find('duties', 'cgst'), outSgst = find('duties', 'sgst');
    const inGst = find('otherca', 'input cgst'), inSgst = find('otherca', 'input sgst');
    const stockAcc = find('stock');
    const isTrade = !!purch;
    const scale = { retail: 1, wholesale: 3, services: 0.8, consultancy: 1.2, manufacturing: 4, restaurant: 0.9, freelancer: 0.4, generic: 1 }[c.businessType] || 1;
    const r = v => Math.round(v * scale / 100) * 100;

    // opening balances
    cap.opening = r(550000); cap.openingSide = 'Cr';
    bank.opening = r(350000); bank.openingSide = 'Dr';
    cash.opening = r(75000); cash.openingSide = 'Dr';
    fixed.opening = r(125000); fixed.openingSide = 'Dr';
    if (stockAcc) { stockAcc.opening = 0; }

    const E = [];
    const add = (date, type, narration, lines) => E.push({ date, type, narration, lines });
    const gstLines = (base, rate, outAcc, out2) => {
      if (!c.gst || !outAcc) return [];
      const half = Math.round(base * rate / 2) / 100;
      return [[outAcc, half], [out2, half]];
    };

    add(d(2), 'Receipt', 'Bank loan received', [[bank.id, r(200000), 0], [loan.id, 0, r(200000)]]);
    add(d(5), 'Payment', 'Purchased office computers', [[fixed.id, r(60000), 0], [bank.id, 0, r(60000)]]);
    if (isTrade) {
      const p1 = r(300000), g1 = gstLines(p1, 18, inGst, inSgst);
      add(d(8), 'Purchase', 'Goods purchased on credit', [[purch.id, p1, 0], ...g1.map(([a, v]) => [a.id, v, 0]), [cred.id, 0, p1 + g1.reduce((s, x) => s + x[1], 0)]]);
    }
    const s1 = r(220000), gs1 = gstLines(s1, 18, outGst, outSgst);
    add(d(20), 'Sales', 'Cash / UPI sales', [[bank.id, s1 + gs1.reduce((s, x) => s + x[1], 0), 0], [sales.id, 0, s1], ...gs1.map(([a, v]) => [a.id, 0, v])]);
    const s2 = r(260000), gs2 = gstLines(s2, 18, outGst, outSgst);
    add(d(35), 'Sales', 'Credit sales to customers', [[debt.id, s2 + gs2.reduce((s, x) => s + x[1], 0), 0], [sales.id, 0, s2], ...gs2.map(([a, v]) => [a.id, 0, v])]);
    add(d(50), 'Receipt', 'Payment received from customers', [[bank.id, r(180000), 0], [debt.id, 0, r(180000)]]);
    if (isTrade) add(d(55), 'Payment', 'Paid to suppliers', [[cred.id, r(200000), 0], [bank.id, 0, r(200000)]]);
    if (direct) add(d(40), 'Payment', direct.name, [[direct.id, r(30000), 0], [cash.id, 0, r(15000)], [bank.id, 0, r(15000)]]);
    add(d(30), 'Payment', 'Rent paid', [[rent.id, r(36000), 0], [bank.id, 0, r(36000)]]);
    add(d(31), 'Payment', 'Staff salaries', [[sal.id, r(60000), 0], [bank.id, 0, r(60000)]]);
    add(d(32), 'Payment', 'Electricity bill', [[elec.id, r(6000), 0], [cash.id, 0, r(6000)]]);
    add(d(60), 'Payment', 'Loan interest', [[interest.id, r(4500), 0], [bank.id, 0, r(4500)]]);
    if (draw) add(d(45), 'Payment', 'Owner withdrawal for personal use', [[draw.id, r(20000), 0], [cash.id, 0, r(20000)]]);
    add(d(62), 'Journal', 'Depreciation on fixed assets', [[depr.id, r(9000), 0], [fixed.id, 0, r(9000)]]);

    E.forEach(e => {
      c.seq = (c.seq || 0) + 1;
      c.entries.push({ id: uid('e'), seq: c.seq, date: e.date, type: e.type, ref: '', narration: e.narration,
        lines: e.lines.map(([accountId, dr, cr]) => ({ accountId, dr, cr })) });
    });
    if (stockAcc && isTrade) c.stockValuations.push({ id: uid('s'), date: d(62), value: r(140000), note: 'Physical stock count' });
    return c;
  }

  const api = { BUSINESS_TYPES, ENTITY_TYPES, MONTHS, buildChart, newCompany, addSampleData, uid };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Templates = api;
})(typeof window !== 'undefined' ? window : globalThis);
