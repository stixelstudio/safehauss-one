# Master Checkpoint — P05 Finance (24 Dec 2026)

## What works now (server + DB, really runs)
- **Finance → Overview**
  - Shows cash in, cash out, **net cash movement (labelled "not profit")**, deposits held (owed to guests), what guests still owe, platform payouts expected/received, and bills to pay.
  - Alerts for: payout mismatches, OTA bookings not in any payout yet, and bank lines not yet ticked.
  - Filters for date and property.
- **Platform payouts (Airbnb / Agoda)**
  - Enter the statement: gross, fee and adjustment per booking, giving the expected net.
  - Then record the actual bank credit. This creates **one** bank-in entry and one RV.
  - The platform fee is shown as a cost. It is **never a bank cash-out**, and revenue is not counted twice.
  - Partial or aggregated payouts are allocated line by line.
  - A short or over credit is **held** until the host writes the reason. The reason is saved as an adjustment, never as a silent match.
  - Duplicate payout refs, bank refs and bookings are refused. Guests never see any of this.
- **Money out**
  - One form covering all 13 categories in the masterlist (housekeeping, laundry/linen, toiletries, kitchen, cleaning/fragrance, maintenance, utilities, equipment, transport, marketing/admin, other).
  - Choose one property or **split across properties**.
  - Payee can be typed freely or picked from the list.
  - Attach the real receipt.
  - "Possible asset" flag for the accountant.
  - A bill can be **payable** (no PV) or **paid**. A PV is created only once paid, and only with a receipt attached.
  - Void is allowed only before payment.
  - Duplicate warning (same amount, date, category and payee).
- **Other money in**: supplier refund or other, creates an RV.
- **Owner & host**
  - Separate payees, bank details encrypted and masked. Revealing them is audited.
  - Separate agreements per property:
    - **Owner:** fixed per month, or % share.
    - **Host:** per completed booking, fixed per month, or %.
    - The % can be of gross, net of platform fees, or net after costs.
  - Overlapping agreements are refused, and a signed copy can be uploaded.
  - **Settlement:** preview the calculation, listing each booking as eligible or excluded with the reason (e.g. "awaiting platform payout"). Then draft → approve → **confirm transfer**.
  - Payment creates **OS** (owner) or **HC** (host), plus **PC** to the payee and **PV** internally. That is one bank transfer and one PV.
  - Refundable deposits are never included. A second settlement for the same period is refused.
- **Bank ledger**
  - Every bank movement with its reference and voucher.
  - Tick boxes against the bank statement, and a possible-duplicate list.
  - **Reverse** a wrong record: an opposite entry is added, the original documents are voided, and the guest or payee gets a **credit note (CN)**. The booking balance becomes due again. Nothing is deleted.
- **Report**
  - Management view: gross, platform fees, deposit retained, expenses by category, owner, host, and result before tax. It also shows cash and deposit liability.
  - CSV export, with the export audited.
  - Labelled for **accountant review**.
- **Accountant role**: can read and export, but cannot write, reverse or reveal bank details.

## Tests
- `npm test`: **38/38 pass**. New in `tests/finance.test.js`: F01, F02, F03, F04, F05, F07 and D02.
- Browser E2E: **68/68 pass**. New finance checks:
  - expense with receipt creates a PV;
  - an unpaid split bill has no PV;
  - marking paid without a receipt is refused;
  - payee, agreement, then settlement preview, approve and transfer, giving HC + PC + PV;
  - ledger and report;
  - layout fits at 390px and 320px.
- New samples in `docs/samples/`: `OS`, `HC`, `PC`, `CN`, `PV-expense`, `RV-payout` (all STAGING).

## Honest limits
- **Accounting treatment is not decided.** The report is a management view. Revenue timing, principal-vs-agent for owner income, deposit retention and tax must be reviewed by your accountant before production.
- **No bank or platform API.** Every number is entered from the statement or bank app.
- **Issuer details are still mock (STAGING).** The SafeHauss / SWSB legal entity, registration number and SST status are not configured.
- **Agreement terms are only examples in the tests.** Real rates come from your signed agreements.
- **No automatic monthly settlement schedule.** Settlements are created manually per period.
- **Some reversals are not supported:** reversing a deposit refund. Use a new transaction plus a note.
- **Stock and replenishment (F06), the maintenance schedule and per-turnover cost** come in P06. The asset register only stores the flag; depreciation policy is for the accountant.

## Next
**P06 Operations:**
- stock OK/Low/Empty with a shopping list;
- maintenance schedule (aircond, deep clean, pest control, locks);
- availability blocks when a unit is unsafe;
- housekeeping rates and cost per turnover;
- review prompt and notifications.
