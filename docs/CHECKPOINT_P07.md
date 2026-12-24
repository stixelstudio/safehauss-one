# Master Checkpoint — P07 Integration & UX/Security QA (24 Dec 2026)

## Results
- `npm test`: **51/51 pass**, in 8 suites. Every suite now ends with an **independent books check**.
- Browser E2E: **97/97 pass**. This includes 15 new P07 checks.
- No UX score is claimed. Scoring needs the real host/guest review below.

## New QA tools (kept for every future change)
- **Books integrity checker** (`src/integrity.js`, `npm run verify:books`). It recomputes the money from the raw tables:
  - every reversal mirrors its original;
  - no duplicate bank reference or retry;
  - every guest payment is fully allocated, and no charge is overpaid;
  - the deposit is never negative, and deductions are never more than the amount held;
  - document serials are unique with no gaps;
  - every bank movement has exactly one RV or PV, and voucher amounts equal bank amounts;
  - linked expense, settlement, payout and refund amounts agree.
- **Backup & restore** (`npm run backup`, `npm run restore`): see `docs/BACKUP_RESTORE.md`.
- **QA suite** (`tests/qa.test.js`):
  - backup/restore drill;
  - role/CSRF matrix built automatically from **all 95 routes**;
  - fuzz with hostile/malformed bodies on every write route;
  - time rules;
  - path traversal;
  - public surface scan.
- **Browser:**
  - axe-core WCAG 2.1 A/AA on 10 screens;
  - XSS rendering check;
  - second-device check;
  - 430px and landscape layouts.

## Bugs found and fixed in P07
1. **500 errors on bad input (8 routes)**:
   - A body that was not a JSON object (`null`, `[]`, text) crashed handlers.
   - Missing or odd IDs (unit, property, payee, agreement) were sent straight to SQLite.

   Fix: these now return clear 400 messages. The fuzz test (all routes × 10 bad bodies) now finds no 500s.
2. **Partial platform payout RV did not add up.**
   - The RV listed every booking's full expected net, while its total was only the amount received.
   - The lines now show the part of **this** bank credit applied to each booking. Any excess appears as its own "held for review" line.

## Honest limits
- **Not yet reviewed with the real host, a real guest or a housekeeper.** The masterlist asks for this in P07. Human task times (UX02) come from that session.
- axe cannot judge text contrast over photos. Screen-reader use (VoiceOver/TalkBack) was not tested by hand.
- Tested in Chromium only (Playwright). Safari/iOS and Samsung Internet are not tested here.
- Video embeds (YouTube) are blocked by this sandbox's network, so the slow-network and video-failure checks of G04 are still partial.
- The Drive bridge is tested against a local mock only (see P06).
- The backup is a local folder. Off-server copies and a schedule must be set up on the staging host (P08).

## Next — P08 Release (needs your decisions)
- Staging host: Render, Railway, Fly or VPS.
- The GitHub repo `safehauss-one`.
- Deploying the Drive bridge.
- The real-person review.
- Production stays blocked until you approve.
