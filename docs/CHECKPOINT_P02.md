# Master Checkpoint — P02 (24 Dec 2026)

## Owner decisions recorded
- **24 Dec 2026:** off-platform deposits for Airbnb/Agoda stay **OFF** for both properties (`source_policies.allow_offplatform = 0`). OTA guests see RM0 payable to the host.
- KK: no vehicle questions (only an informational note about paid parking). Kajang car arrivals still ask for the plate number, which the guardhouse needs for the visitor QR.

## What works now (really runs, server + DB)
- **Host (`/host`):**
  - code login;
  - **Today / Action Centre**: one card per booking, listing what it still needs, with *Send link* and *Open*;
  - **Bookings**: search, upcoming/past;
  - **Calendar**: resource × night; Entire Home fills both KK rooms; blocks;
  - **More**: source policy status and logout;
  - **Finance**: an honest placeholder (P05).
- **New booking (one form, source last):** a live "Guest pays host" summary; the OTA gate notice; created in about 0.4 s by script. It then shows a WhatsApp-ready message with Copy and Open WhatsApp; nothing is sent automatically. Conflicts are shown inline with the booking that holds the dates.
- **Booking detail:** statuses, payable lines, internal value (host only), re-send the same link, change dates/room, cancel, no-show, revoke/reissue.
- **Guest (`/g/<token>`):**
  - no login; EN/BM; one Next Action;
  - sections: My booking, Arrival (Kajang car → plate; KK → no car questions; ETA "not sure"; rules agreement), Payment & documents, Location & parking, Self check-in (Kajang car/e-hailing, quick and step-by-step, tutorial videos; KK steps), House rules, **Gallery**, House guide & facilities, Checkout list, Help (WhatsApp).
- **Gallery:** preview, then a category grid, then a lightbox (swipe, keyboard, Esc, thumbnails, captions). Room tours load only after Play, using `youtube-nocookie`.

## Tests
- `npm test`: API **12/12 pass**.
- `tests/ui.e2e.js` (Chromium): **38/38 pass**, covering responsive layouts at 1440/1024/768/390/375/320, no CSP violations and no JS errors.
- Screenshots are in `docs/screenshots/`.

## Not yet / limits
- No payment QR or bank details yet: the guest sees an honest "being set up" note.
- Not yet built: proof upload, approvals, PDFs, release of access codes, visitor QR upload (all P03); checkout form (P04).
- YouTube playback could not be verified in this sandbox (host blocked); only the embed behaviour was tested.
- No real-user timing yet.

## Still pending from the owner
- Staging host: Render, Railway, Fly or a VPS.
- A new GitHub repo `safehauss-one` (form offered).
- A DuitNow QR and bank details for staging. Use a **demo** image only; never the real one.

## Next prompt
"Continue P03: Payment Centre (host QR/bank, proof upload, one-click Approve & Record → OR/DR + one RV, partial/overpay/duplicate), English A4 PDFs, access-code release policy, Kajang visitor QR upload."
