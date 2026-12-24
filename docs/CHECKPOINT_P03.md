# Master Checkpoint — P03 (24 Dec 2026)

## What works now (server + DB, really runs)

### Payment Centre (direct guests)
1. The guest opens their link. While an amount is due, they see the bank, account name, account number (each with a Copy button) and the host's DuitNow QR.
2. The guest uploads a proof. The file type is checked from its bytes, JPEG EXIF/GPS data is removed, and the limit is 6 MB. The guest then sees **"Being checked"**.
3. The host sees a **"Proof to check"** card at the top of Today. The host opens it and sees the proof image next to the expected lines. The host types the amount received and the bank reference from their bank app, then taps **Approve & record**.
4. Approving creates **one** bank transaction. It is allocated to accommodation first, then extras, then the deposit. Anything above that is held as an overpayment credit.
5. Approving also issues documents:
   - an **OR** for rent and extras and a **DR** for the deposit (both for the guest);
   - exactly **one internal RV**.
6. After approval, the bank details and QR disappear from the guest page.

**Guards**
- A duplicate bank reference is refused.
- An image that was already used is held for review.
- Double clicks, concurrent clicks and retries produce one transaction.
- "Ask for new proof" and "Reject" show the host's message to the guest.

### Documents
- English A4 PDFs: INV, OR, DR and RV.
- Brand logo and colours; "verified against bank credit" block.
- On staging, a **STAGING** banner and a mock issuer are added.
- Guests can download only their own guest documents.
- Samples are in `docs/samples/`.

### Access codes
- Codes are stored encrypted.
- **Kajang:** mailbox number, mailbox PIN, door PIN, parking bay, Wi-Fi.
- **KK:** mailbox PIN per room. Entire Home sees both rooms.
- **When codes are shown:** arrival form and rules done, nothing owed, and from **12:00 PM on check-in day** until check-out time.
- **Early release:** the host can release early, but must give a reason, which is audited.
- **Hide / expiry:** the host can hide the codes. They also expire automatically after check-out.
- Code values are never logged.

### Kajang Visitor QR
- For guests arriving by car, the host registers the plate with management and uploads the QR that management issues.
- The guest sees that QR in the Self check-in section.
- The app never generates a QR of its own.
- Not available for KK.

### Settings (More)
- Payment details shown to guests, per property.
- Access codes, per property.

## Tests
- `npm test`: **21/21 pass** (12 core + 9 for P03).
- Browser E2E (Chromium): **47/47 pass**. This includes the full flow: arrival → pay → proof → host approve → PDFs → codes → Visitor QR. Responsive layouts were checked at 320 and 1024 px.

## Honest limits
- All bank details, QR images and codes are **DEMO** values. The real values are entered by the owner only at go-live.
- Overpayment credit is recorded; it is settled together with the deposit refund in P04.
- Void, credit note and reversal flows come in P05.
- Issuer details (registration, address) for production PDFs are not configured yet.
- PDFs use the built-in Helvetica font, not Plus Jakarta Sans. Embedding the brand font is planned for P07.
- The Visitor QR is still shown after a payment reversal. That rule arrives with P05 reversals.

## Next
**P04:** check-out form (photos, keys returned), inspection, deposit deductions with evidence, refund destination (guest QR/bank, hidden from housekeeping), refund attempts, and housekeeping task links.
