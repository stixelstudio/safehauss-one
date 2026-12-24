# Master Checkpoint — P06 Operations (24 Dec 2026)

## What works now (server + DB, really runs)
- **Ops tab** (new in the host menu). Today shows an "Operations" card when maintenance is overdue or stock is low or empty.
- **Stock & shopping**
  - A stock list per property, grouped as toiletries, kitchen, cleaning/fragrance and linen. One tap adds a **suggested starter list**, which you can edit.
  - Each item is marked OK, Low or Empty, and every change is logged.
  - **Housekeeping** can mark stock from their task link after checkout (EN/BM). They see only their own property's items: no money and no guest data.
  - **Shopping list** is built automatically from Low and Empty items.
  - **"I bought these…"** needs the actual receipt. It creates **one** expense (with a PV if already paid) and sets the items back to OK. A retry does not record the purchase twice.
- **Maintenance**
  - A **suggested schedule** with editable intervals:
    - aircond every 120 days;
    - deep clean every 60 days;
    - pest control every 120 days;
    - lock battery, plumbing and appliance checks every 30 days.
  - Each task can be one-off or recurring. Status shows as On schedule, Due this week or Overdue.
  - **Mark done:** enter the service date and vendor. If there is a cost, the invoice is required and a bill is created (PV only once paid). The next due date moves forward and history is kept.
  - **Unsafe / not ready → block unit:** stops new bookings with a reason. Shared KK rooms are included (a Room 1 repair also blocks the Entire home).
    - A block is **refused if a guest is already booked** — booked guests are never moved.
    - "Unit ready — release block" reopens the dates.
- **Turnover costs**
  - Standard cleaning and laundry rate per property, with an optional payee.
  - When the task is marked done, **one bill to pay** is recorded per turnover. A finished task is not a payment, so no PV is issued until you pay it.
  - Cost per turnover and average for the period.
  - Normal cleaning and laundry are never charged to the guest.
- **Reports** (CSV export, audited):
  - **occupancy per unit:** a night counts when any part of the unit is taken, because the KK Entire home and its rooms share space;
  - deposits held, with ageing (0–3 days, 4–7 days, over 7 days);
  - turnover cost;
  - maintenance;
  - stock to buy;
  - Airbnb/Agoda bookings not yet in a payout.
- **Filing & export**
  - **Staging filing adapter:**
    - saves every PDF into a **private server folder**, using the masterlist folder plan (`03 Finance Documents/YYYY/{Invoices & Receipts, RV, PV, Refunds & Settlements}`);
    - file names follow `20261224_SH-RV-2026-0001_Kajang2_ReceiptVoucher_RM450.00.pdf` — no guest name or bank number;
    - each file gets a sha256 checksum and mode 0600, and filing a second time adds nothing.
    - It is clearly labelled **not Google Drive**.
  - **Finance OS export:**
    - JSON and CSV journal lines (debit/credit) for each bank movement, OTA revenue (gross, fee, receivable) and retained deposit, with transaction, voucher, booking and bank reference IDs;
    - checks that every journal balances and keys are unique;
    - legal entity shows as **UNCONFIRMED**, and the account mapping is a **proposal**;
    - nothing is sent anywhere.

## Bugs found and fixed in this phase
- The file name for a guest-payment RV showed **RM0.00**, because that RV stores allocations rather than a total. It now uses the real transaction amount, and a test checks it.
- An old test (B01) failed randomly about 4% of the time. It searched for "qr" inside a message that contains a random link token. The token is now excluded from that check.
- Browser tests sometimes read an **old toast** still on screen. They now wait for the expected message.

## Tests
- `npm test`: **44/44 pass**. New in `tests/ops.test.js`:
  - F06 stock flow;
  - turnover rates;
  - maintenance and unit block;
  - ops reports and CSV;
  - filing adapter;
  - Finance OS export.
- Browser E2E: **82/82 pass**. New checks:
  - suggested list;
  - housekeeping stock check (fits at 320px);
  - shopping list;
  - purchase with receipt → PV;
  - maintenance done;
  - block and release;
  - rates;
  - occupancy report;
  - filing;
  - journals balance;
  - Ops page fits at 390px and 320px with the 6-item bottom menu.

## Honest limits
- **Google Drive:** I created a new folder in your Drive, `SAFEHAUSS_ONE_V9.1`, with the masterlist subfolders and `_STAGING`. The app files into it through a new signed Apps Script bridge (`docs/DRIVE_SETUP.md`). **It is not connected yet:** you need to deploy the script and set two server settings. The bridge is tested against a local mock that checks signatures the same way, but has **not yet run against real Google**. Until it is connected, the app files into its private server folder.
- **Finance OS export is a draft interface.** Account codes, entity, revenue recognition and owner principal/agent treatment must be confirmed by your accountant.
  - Expenses are exported when paid (cash basis). Unpaid bills are not exported as journals.
  - OTA revenue is recognised when the payout is received.
- **Suggested stock lists and maintenance intervals are proposals,** not your policy.
- **The housekeeping link has no per-person login.** It is a bearer link valid for 72 hours. Rates are per property, not per cleaner, and there is no automatic monthly payout to the cleaner.
- **No PDF version of the reports yet.** Only CSV.
- **No automatic notifications** (WhatsApp/email) for overdue maintenance or low stock. They appear only in Today.

## Next
**P07 Integration & UX/security QA:**
- every negative and edge test;
- accessibility pass;
- media integrity;
- recalculating every amount and document;
- role and permission tests;
- backup/restore test;
- timed tasks (booking, arrival, checkout).
