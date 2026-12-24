# Master Checkpoint — P04 (24 Dec 2026)

## What works now (server + DB, really runs)

**Guest self-checkout** — Self checkout & refund section, opens from the check-in day:
- **Checklist:** aircond, lights, rubbish, dishes, belongings, doors/windows, key returned. Every item must be ticked.
- **Key photo:** a photo of the key/card in the mailbox, or a reason if no photo is possible.
- **Refund destination:** bank (with bank list) or the guest's **own** DuitNow QR. The host's QR is refused. The guest may skip this and add it later; checkout is still recorded.
- **On submit:**
  - guest status becomes checked out;
  - **access codes are closed**;
  - the guest link stays open for documents and refund status;
  - 3 tasks are created (inspection, cleaning, laundry) with a **72-hour housekeeping link**.
- **Host:** can record a manual checkout, with a reason that is audited.

**Housekeeping link (`/hk/…`)** — EN/BM:
- **Inspection** before cleaning: each category is OK or an Issue. An issue needs a description and a **required photo**.
- **Cleaning and laundry** are separate tasks.
- **Unit status:** "Ready" only when inspection, cleaning and laundry are all done and there is no block.
- **Privacy:** no guest name, phone, bank details or amounts. The link has no route for deductions.

**Inspect & refund (host)**
- Today shows a card at each step: inspection → decision → verify recipient → transfer.
- **Decision sheet:**
  - findings with photos;
  - "All good — full refund", or deductions, each with a reason, amount and evidence (inspection photo or an upload);
  - refund shown live as you type.
  - Suggested amounts are labelled **not approved policy**.
- **Rules:** total deductions must not exceed the deposit held, so a refund is never negative.
- **Recipient:** shown masked. "Show full details" is audited. "Name matches in my bank app" marks the recipient verified.
- **Transfer:** "Confirm refund transferred" takes the bank reference and an optional slip. It creates **one** outgoing transaction plus:
  - **RF** (refund receipt) and **DS** (deposit settlement) for the guest;
  - **PV** (payment voucher), internal.
- **Zero refund:** DS only. No RF, no PV, no transfer.
- **Failed transfer:** recorded as failed, no documents issued, safe to retry. The host can require re-verification.
- **Guest asks for a review:** status becomes "disputed" and the host must decide again. The earlier decision is kept as history.
- **Overpayment credit:** returned together with the deposit refund.

**Guest after checkout**
- Deposit received, itemised deductions (with photo links), refund amount, status and masked destination.
- PDF documents: RF and DS (never PV/RV).

## Tests
- `npm test`: **31/31 pass**: A03, H01–H05, R01–R06, plus all earlier tests.
- Browser E2E: **58/58 pass**. The full flow runs: checkout → housekeeping link → issue with photo → decide RM10 deduction → reveal → verify → transfer → guest sees "Refunded RM90" plus RF/DS.
- The E2E now also fails on any red error toast. This caught and fixed a real UI race (late response after switching views).
- Samples: `docs/samples/sample-{DS,RF,PV}-staging.pdf`.

## Honest limits
- **No bank API.** Refunds are a manual transfer in the bank app, then confirmed in SafeHauss. No real money moves in staging.
- **No refund deadline yet.** The refund deadline (SLA) per property is not enforced or shown (Kajang mentions 3 days; KK is unconfirmed). It is in the pending owner decisions.
- **Housekeeping link:** it is a bearer link valid for 72 hours, with no per-person login. Assigning payees and rates comes in P05/P06.
- **Stock check (OK/Low/Empty):** not built yet. P06.
- **Deduction catalogue:** only suggestions, not approved policy. The house-rules version is stored on each deduction.

## Next
**P05 Finance:**
- OTA payout allocations (gross / fee / net);
- owner and host settlements (OS/HC + PC + PV);
- expenses with real receipts;
- void / credit note / reversal;
- ledger and bank reconciliation.
