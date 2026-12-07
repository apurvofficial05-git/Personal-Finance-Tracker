# MONETRA

**Every Rupee. Every Decision. Under Control.**

MONETRA is a responsive, browser-based personal finance workspace built with HTML, CSS, vanilla JavaScript, Chart.js, and Lucide icons. It runs without a backend; profile preferences, transactions, budgets, and savings goals are saved in this browser's `localStorage`.

## Run locally

Open `index.html` in a modern browser. Chart.js and Lucide are loaded from their public CDNs, so an internet connection is needed for charts and icons. Google Fonts are also loaded online; system sans-serif fonts are used as a fallback.

## Features

- Dashboard with available balance, tracked net worth, monthly income and expenses, cash flow, category spending, and data-derived insights.
- Transaction creation, editing, deletion, search, category/type/date filters, sorting, and CSV export.
- Overall and category budgets with 80% and exceeded-limit notices.
- Multiple savings goals with target dates, contributions, editing, and deletion.
- Twelve-month income, expense, and savings analytics with financial-health indicators.
- Dark and light themes, INR/USD/EUR display preferences, opening balance, and optional assets/liabilities.
- Responsive navigation and layouts for desktop and mobile.

## Financial definitions

- **Available balance** = opening balance + all recorded income − all recorded expenses.
- **Net worth** = assets − liabilities, shown only after both values are entered in Settings.
- **Monthly savings** = income − expenses recorded in the calendar month.
- **Savings rate** = monthly savings ÷ monthly income × 100 (zero when there is no recorded income).
- Currency selection changes display formatting only; it does not convert stored amounts.

Transactions use one selected display currency. For accurate reports, avoid mixing amounts in different currencies in a single workspace.

## Privacy and data

MONETRA has no application backend and does not transmit financial records. Data persists in this browser profile only. Clearing browser storage or using another browser/device will not carry this data over. Use **Settings → Export CSV** to save transaction records before resetting browser data.

## Project files

- `index.html` — application structure and dialogs
- `style.css` — themes, components, and responsive layouts
- `script.js` — state, calculations, persistence, rendering, and interactions
