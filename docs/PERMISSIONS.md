# Permission & state matrix

## Who can see / do what (enforced server-side)

| Capability | Guest link | Housekeeping link | Host | Accountant | Admin |
|---|---|---|---|---|---|
| Own booking summary, dates, unit | ✅ own only | unit + dates only | ✅ | ✅ read | ✅ |
| Guest name / phone | own | first name only | ✅ | ✅ | ✅ |
| Amount payable to host (direct lines) | ✅ | ❌ | ✅ | ✅ | ✅ |
| Internal value / OTA gross / fee / payout / commission / profit | ❌ | ❌ | ✅ | ✅ | ✅ |
| Host DuitNow QR + bank details | ✅ only when an amount is due | ❌ | ✅ | ✅ | ✅ |
| Submit payment proof | ✅ | ❌ | – | ❌ | – |
| Approve payment / issue OR·DR·RV | ❌ | ❌ | ✅ | ❌ | ✅ |
| Access codes (mailbox, door, Wi-Fi password, bay) | ✅ after policy release, until checkout | ❌ | ✅ | ❌ | ✅ |
| Kajang visitor QR (management-issued) | ✅ own, car only | ❌ | upload | ❌ | ✅ |
| Gallery / guides / house rules | ✅ any time | ✅ | ✅ | ✅ | ✅ |
| Refund destination (bank / own QR) | submit + masked view | ❌ never | reveal + verify | masked | ✅ |
| Inspection findings + evidence | itemised outcome | ✅ create (own task) | ✅ | read | ✅ |
| Deduction amounts / refund decision | view result | ❌ | ✅ | ❌ | ✅ |
| Confirm refund transferred (RF/DS/PV) | ❌ | ❌ | ✅ | ❌ | ✅ |
| Finance: payouts, expenses, settlements | ❌ | ❌ | ✅ | read + export | ✅ |
| Settings, host codes, source policies | ❌ | ❌ | read | ❌ | ✅ |

## Independent statuses (never collapsed)

| Track | Values |
|---|---|
| Booking | draft · confirmed · cancelled · no_show · completed |
| Guest | preparing · ready · checked_in · checked_out |
| Payment (computed from ledger) | not_required · unpaid · partial · under_review · paid · overpaid · disputed |
| Access | pending · authorized · released · revoked · expired |
| Deposit (computed) | not_required · pending · held · partially_settled · settled |
| Refund | awaiting_inspection · awaiting_details · under_review · ready · transferred · failed · zero · disputed |
| Inspection | pending · in_progress · passed · issues_found · reviewed |
| Cleaning / laundry | pending · in_progress · completed |
| Unit | occupied · dirty · cleaning · ready · blocked_maintenance |
| OTA payout | expected · partial · received · unmatched · reconciled |
| Financial close | open · pending · closed |
