# ⚖️ Balance Sheet Studio

किसी भी तरह के बिज़नेस के लिए **बैलेंस शीट, प्रॉफिट एंड लॉस और ट्रायल बैलेंस** बनाने वाला वेब ऐप। यह पूरी तरह double-entry accounting पर चलता है।
A web app for proper double-entry books and financial statements for any business.

## शुरू कैसे करें / Getting started
- `index.html` को ब्राउज़र में खोलें। इसके लिए किसी server या installation की ज़रूरत नहीं है।
- या GitHub Pages पर होस्ट करें (Settings → Pages → branch चुनें)।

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
```
हर business type, constitution और GST setting के combination पर ये चीज़ें check होती हैं: Trial Balance tally होता है, Balance Sheet balance होती है, और P&L का profit Balance Sheet से मेल खाता है।
