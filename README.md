# ⚖️ Balance Sheet Studio

किसी भी तरह के बिज़नेस के लिए **बैलेंस शीट, प्रॉफिट एंड लॉस और ट्रायल बैलेंस** बनाने वाला वेब ऐप। यह पूरी तरह double-entry accounting पर चलता है।
A web app for proper double-entry books and financial statements for any business.

## शुरू कैसे करें / Getting started
- `index.html` को ब्राउज़र में खोलें। इसके लिए किसी server या installation की ज़रूरत नहीं है।
- या GitHub Pages पर होस्ट करें (Settings → Pages → branch चुनें)।

## ⭐ Final Accounts (Excel style)
Trading / Profit & Loss Account और Balance Sheet उसी T-format में बनते हैं जैसे Excel में (Particulars | Amount | Particulars | Amount)।
- हर value सीधे टाइप करें, edit करें, row add/delete करें। Amount में `116640-54606` या `1428+1473+1357` जैसा जोड़ भी लिख सकते हैं।
- ये चीज़ें अपने आप calculate होती हैं: Net Profit, Capital (Opening + Net Profit − Drawings), हर asset पर rate के हिसाब से Depreciation, WDV और TOTAL। Balance Sheet tally न हो तो difference तुरंत दिखता है।
- Actual / Estimated / Projected statements बना सकते हैं, rupees या lakhs में। "Next year" बटन दबाने पर closing capital और WDV अगले साल में carry forward हो जाते हैं।
- **Import Excel:** अपनी पुरानी .xlsx फ़ाइल (T-format) अपलोड करें, सारी values editable बन जाती हैं।
- **Export Excel / Print-PDF:** heading और signature ("FOR firm / Name / PROP.") साथ आते हैं।

## Features
- **8 business templates:** Retail/Shop, Wholesale, Services, Consultancy/Professional, Manufacturing, Restaurant, Freelancer, Generic. हर template के साथ तैयार chart of accounts आता है।
- **Constitution:** Proprietorship (Capital + Drawings), Partnership/LLP (partner capital accounts), Company (Share Capital + Reserves).
- **Vouchers:** Sales, Purchase, Receipt, Payment, Expense, Contra, Journal (multi-line). Save करने से पहले posting का preview दिखता है।
- **GST:** CGST/SGST या IGST अपने आप split होता है (0.25%–28%).
- **Validation:** Debit = Credit नहीं होने पर entry save नहीं होती। Opening balance में अंतर हो तो उसे साफ़ दिखाया जाता है, छुपाया नहीं जाता।
- **Closing stock (periodic method):** COGS = Opening Stock + Purchases + Direct Exp − Closing Stock.
- **Reports:** Day Book, Ledger (running balance), Trial Balance, Profit & Loss (Trading section के साथ), Balance Sheet (Schedule III vertical या T-format), और पिछले साल से comparison.
- Dashboard पर ratios दिखते हैं: current, quick, debt-equity, GP% और NP%.
- **Export:** Print/PDF, Excel (CSV), JSON backup/restore. Multiple businesses भी रख सकते हैं।
- Data सिर्फ़ आपके ब्राउज़र (localStorage) में रहता है, इसलिए नियमित backup लेते रहें।

## Tests
```
node tests/engine.test.js
node tests/finals.test.js
```

Excel read/write के लिए [SheetJS](https://sheetjs.com) (Apache-2.0) `vendor/` फ़ोल्डर में रखा है, इसलिए यह offline भी चलता है।
हर business type, constitution और GST setting के combination पर ये चीज़ें check होती हैं: Trial Balance tally होता है, Balance Sheet balance होती है, और P&L का profit Balance Sheet से मेल खाता है।
