# Checkpoint — P08 Release preparation (25 Dec 2026)

## Results
- `npm test`: **73/73 pass** (8 suites, each ends with the independent books check).
- Apps Script emulator: **9/9 pass**, including go-live on Apps Script.
- Browser E2E: **129/129** (Node) and **130/130** (Apps Script bundle).
- Live backend: schema 9, STAGING still ON. No UX score is claimed.

## What is new since P07
- **Documents**: rounded cream/brown PDF design for every document; Host Allowance Slip; document register (Finance › Documents).
- **Issuer**: Superteam World Sdn. Bhd. (1496875-D), TIN C 202301002956 — printed once STAGING is off.
- **Access**: host release shows codes from 05:00 on check-in day; deposit always required; Kajang 2 also needs the arrival form (car plate).
- **Guest content**: Kajang 2 gym and Sky Garden, Visitor L1 photo; Sutera Bay damage & penalty table (late checkout follows the in-app hourly fee).
- **Owner & host money**: Quick setup (names typed in the app, not in code); owner RM per night (per unit); host commission per night + cleaning per unit + laundry when washed; wallets for owners and host; withdraw any time with the bank slip; bills and upkeep (maintenance fee, Indah Water / electricity, aircond service, repairs) taken from the owner share once each.
- **Monthly bills**: Kajang 2 maintenance RM165 and Indah Water RM16; Sutera Bay JMB RM673 and electricity (amount each month).
- **Import**: past bookings CSV (`public/csv/past-bookings.csv`), preview then import.
- **WhatsApp**: friendlier manual messages with emoji and a short BM summary.
- **Kajang 2 booking form**: suggested direct rate RM180 Sun–Thu nights, RM190 Fri & Sat nights.

## Go-live (owner approved 25 Dec 2026 — done by the host in the app)
1. Finish the phone tests on staging (booking → proof → release → checkout → refund; withdraw with slip).
2. More › **Go live** → host code → type `GO LIVE` (leave "Clear test data" ticked).
3. The app saves a backup in Drive › 99 Backups & Previous Versions › App database, clears test data, and turns STAGING off.
4. Fill Finance › Owner & host › **Quick setup**, set the access codes and payment details for real, and start taking bookings.

No change to Code.gs is needed: the Apps Script loader picks up each new backend from GitHub Pages within about 5 minutes.

## Still open
- Route photos (Sutera Bay lobby → mailboxes, lift, level 10 corridor, room doors, parking, drop-off; Kajang 2 walk from guardhouse to Block B).
- Accountant review of the money treatment.
- P09 migration from the old system — deferred; past orders go in by CSV.
- Automatic WhatsApp sending — stays manual. iCal sync — skipped.
