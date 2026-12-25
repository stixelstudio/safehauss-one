# P00 — Source & Brand Inventory (read-only)

Date: 24 Dec 2026 (MYT) · Scope: SafeHauss V9.1 ONE (new project `safehauss-one`).
The legacy system was **only read**. No write, push, deploy or permission change was made to the legacy repo, Sheet, Apps Script, Drive folders or live links.

## 1. Source access, with evidence

| Source | Access | Evidence |
|---|---|---|
| Legacy repo `stixelstudio/safehauss` (local read-only clone) | ✅ Read | `styles.css` tokens (§2), `js/data.js` content, `assets/` files hashed in `ASSET_MANIFEST.csv` (248 rows, SHA-256) |
| Public site kajang2/kk/host pages | ✅ Same files as repo (served by GitHub Pages) | Pages built from the repo above |
| Kajang 2 Media Master (Drive `1pdpOJNEs--9e4PDkSHitvEMwgZAA-54d`) | ✅ Folder listed; indexes readable | `START_HERE_README.txt` (8 Nov 2026: 344 photos, 185 unique, 4 folders), `ORIGINAL_TO_RENAMED_FILE_MAP.csv`, `CURATED_CROSS_FOLDER_COPIES.csv`, `ROTATED_PHOTO_MATCHES.csv`, `PHOTO_CHECKLIST_MISSING_OR_VERIFY.xlsx` |
| Kajang Media Master image binaries | ⏸ Not imported | Not needed for P02: the redacted guest-safe derivatives already on the public site are used. Originals stay in Drive; `03_ADMIN_ONLY` is never used. |
| Legacy DB Sheet, Apps Script folders, old V2.0 folder | 🔒 Not opened for V9.1 | Out of scope (read-only reference only; nothing to migrate until P09 approval) |
| YouTube videos (10) | ✅ IDs from legacy content; posters copied | Links not re-tested from this sandbox (YouTube host is blocked here) |
| Maps | ✅ `maps.app.goo.gl/BaPhj651rHYHW4ZF8` (Kajang), `maps.app.goo.gl/dY5bj2EKNeamYUkg6` (KK) | From legacy content |

## 2. Brand identity — exact values (from legacy `styles.css`)

| Token | HEX | Use in V9.1 |
|---|---|---|
| paper / cream / ivory | `#FFFFFF` `#FFFCF8` `#FAF7F2` | page, card, section background |
| mocha 900 / 800 / 700 / 500 / 300 | `#2F2620` `#48382F` `#604B3E` `#8C7166` `#B8A296` | text, primary button, accents |
| sand 500 / 300 / 100 / 50 | `#C5A988` `#DCCBB8` `#F1E9DF` `#F8F4EE` | borders, chips, tints |
| gold | `#C9A36B` | line-art deco, highlights |
| blush · sage 50/100/700 · sky 50/700 | `#F6E8EA` · `#F1F7F3` `#E4EFE7` `#356A57` · `#EEF4FA` `#3E5F80` | soft section accents |
| ok bg/fg/line | `#E8F3EC` `#2D6650` `#C2DCCB` | status: paid/ready |
| warn bg/fg/line | `#FDF4DC` `#7A5608` `#F0DCA2` | status: pending/review |
| bad bg/fg/line | `#FBE6E3` `#9A3329` `#EEC2BB` | status: rejected/blocked |
| info bg/fg/line | `#EBF2F9` `#35587A` `#CADBEB` | status: info |
| ink / ink-2 / ink-3 | `#2B231E` `#5C4F48` `#6F625B` | body text |
| line / line-2 | `#EEE7DF` `#F4EFE9` | dividers |
| brand-logo / logo-sand | `#8D7166` `#CEBFAE` | logo colours |
| brand-primary (+hover) | `#2F2620` (`#1E1814`) | primary CTA |
| control-border / focus | `#958479` / `#604B3E` | inputs, focus ring |
| Radii | 12 / 16 / 22 / 28 px | cards, sheets |

- **Logo:** `safehauss-logo.png` (1298×540), `safehauss-logo-light.png`, `safehauss-mark.png` (345×540) — copied byte-for-byte (SHA-256 in manifest).
- **Font:** Plus Jakarta Sans, self-hosted WOFF2 (latin + latin-ext), SIL OFL.
- **Graphic identity:** gold line-art house motif (re-used as CSS only, same stroke colour `#C9A36B`).
- Not reused: legacy layout, components, JS logic, the old purple proposal (never part of the real brand).

## 3. Media inventory (guest-safe, legacy public & redacted)

| Property | Inside | Building | Facilities | Surroundings | Video tours | Tutorial videos | Guide photos |
|---|---|---|---|---|---|---|---|
| Kajang 2 (Canopy Hills) | 26 | 5 | 16 | 6 | **none (hidden)** | 8 | 125 |
| Sutera Bay KK | 34 (R1 9 · R2 22 · shared 3) | 7 | 3 | 4 | Room 1 `Memg7IbnD4U`, Room 2 `h_rmujLgfPs` | — | 4 |

Rules applied in the new Gallery: Room 1 booking sees Room 1 + shared photos and the Room 1 tour only; Room 2 likewise; Entire Home sees both, each labelled. Kajang Video Tour category is hidden (no real tour exists). Tutorial videos live in Guides, not Gallery.

## 4. Visual-fidelity plan

1. One `brand.css` holds exactly the HEX tokens above; components use tokens only (test checks no foreign colour literals).
2. Logos/fonts/photos are the original files (hash-verified); only resized derivatives already produced by the legacy site are served; no crops, AI fills or stock.
3. New layout/navigation: guest = one page with Next Action + accordions; host = sidebar (laptop) / bottom nav (mobile) with Today · Bookings · Calendar · Finance · More.
4. UX03 evidence: side-by-side screenshots legacy vs new at 390 and 1440 px (P07).

## 5. Missing / to-verify register

| # | Item | Status | Next action |
|---|---|---|---|
| M1 | `kj-visitor-l1-in.jpg` (gallery + guide reference) | ✅ Resolved 25 Dec 2026 | Made from Master Image `SHKJ2_TG_P039_Visitor_L1_Temporary_Parking.jpg` (no readable plate, no faces) |
| M2 | Resident card reader close-up (Kajang) | Checklist P1 "needs photo" | Owner photo; guide step shows text only until then |
| M3 | Parking bay assignment (P082 shows a bay) | Verify | Bay number stored as private secret, never hard-coded |
| M4 | Grab drop-off route photo; pedestrian exit after card return; visitor gate on car checkout | Need photo/test | Steps marked "pending verification" in staging |
| M5 | Smart-door keypad icon | ✅ Owner confirmed 25 Dec 2026 | Press the CARD icon first to wake the screen, then enter the PIN (guide already says so) |
| M6 | Bathroom 1 vs 2 labels (Kajang) | Verify | Captions say "Bathroom" only |
| M7 | Pool/gym/rooftop current guest access | ✅ Owner confirmed open 25 Dec 2026 | Gym (L6, 6 AM–11 PM) and Sky Garden (L S/27, anytime with card) added from the V6 guide; gym photos added |
| M8 | Kajang room tour video | Does not exist | Category hidden |
| M9 | KK original full-resolution photos | Only web derivatives | Fine for Gallery; originals optional |
| M10 | Host DuitNow QR + bank details for staging | Not provided (and must not be the real one in demo) | Staging uses a labelled **DEMO** QR placeholder |
| M11 | Legal issuer for PDFs | ✅ Provided 25 Dec 2026 | Superteam World Sdn. Bhd. (1496875-D), TIN C 202301002956 — used once STAGING is switched off (owner approval) |
| M12 | Owner/host agreements, commission basis, cleaning/laundry rates | ✅ Provided 25 Dec 2026 | Quick setup in Finance › Owner & host (names typed in the app) |
| M13 | OTA off-platform deposit policy (Airbnb/Agoda) | ✅ Owner decision 25 Dec 2026 | Deposit + extras collected in the web app (switch ON) |
| M14 | Refund SLA KK | ✅ Owner confirmed: max 3 days (same as Kajang) | Per-property setting = 3 |
