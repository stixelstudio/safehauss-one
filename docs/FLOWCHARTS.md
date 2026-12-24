# Flowcharts (Mermaid; render on GitHub or mermaid.live)

Shapes used: `([start/end])`, `[action]`, `{decision}` with Yes/No labels, `[/input/]`.

Rendered SVGs (checked: all 8 render without errors): `docs/diagrams/flow-1.svg` master · `flow-2` create booking · `flow-3` Kajang arrival · `flow-4` KK arrival · `flow-5` checkout/refund · `flow-6` money in/out · `flow-7` housekeeping · `flow-8` ERD.

## 1. Master lifecycle
```mermaid
flowchart TD
 A([Booking received]) --> B[/Host fills ONE form: unit, dates, pax, guest, amounts/]
 B --> D[/Source LAST: Direct · Agoda · Airbnb/]
 D --> E{Nights free on all resources?}
 E -->|No| B
 E -->|Yes| F[Save booking + personal link + WhatsApp text + INV if billable]
 F --> G[Guest opens ONE portal]
 G --> H[/Arrival details + agree house rules/]
 H --> I{Amount due to host?}
 I -->|Yes| J[/DuitNow QR or bank transfer + proof/]
 J --> K{Host sees real bank credit?}
 K -->|No| L[Reject / request correction / show balance]
 L --> J
 K -->|Yes| M[Approve once: transaction + OR/DR + one RV]
 I -->|No| N[Preparation]
 M --> N
 N --> O{Access conditions met?}
 O -->|No| P[Show pending reason + help]
 P --> O
 O -->|Yes| Q[Release codes · self check-in]
 Q --> R[Stay: gallery, guides, requests, issues]
 R --> S[/Self checkout: checklist + key photo/]
 S --> T{Deposit held?}
 T -->|Yes| U[/Refund destination: bank or own QR/]
 T -->|No| V[Checkout recorded · codes revoked]
 U --> V
 V --> W[Housekeeping inspection task]
 V --> AH[Cleaning · laundry · stock tasks]
 W --> X{Deposit held?}
 X -->|No| Y([Guest journey closed])
 X -->|Yes| Z{Evidence-based deduction?}
 Z -->|No| AA[Full refund]
 Z -->|Yes| AB[Host sets deductions ≤ held]
 AB --> AC[Partial or zero]
 AA --> AD{Refund > 0?}
 AC --> AD
 AD -->|Yes| AE[Host transfers in bank app → confirms with ref/proof]
 AE --> AF[RF + DS to guest · PV internal]
 AD -->|No| AG[DS only]
 AF --> Y
 AG --> Y
 AH --> AI{Inspection ok, linen ready, no block?}
 AI -->|No| AH
 AI -->|Yes| AJ([Unit ready])
```

## 2. Host — create booking (one form)
```mermaid
flowchart TD
 S([New booking]) --> U[/Pick unit: Kajang · KK Room 1 · Room 2 · Entire Home/]
 U --> DT[/Dates, times default 3 PM and 11 AM, pax/]
 DT --> C1{Pax ≤ capacity and dates valid?}
 C1 -->|No| DT
 C1 -->|Yes| GU[/Name + WhatsApp, optional email/]
 GU --> AM[/Internal value, deposit default RM100, extras/]
 AM --> SRC[/Source last + optional platform ref/]
 SRC --> P{Source Direct?}
 P -->|Yes| CH1[Charges: accommodation + deposit + extras]
 P -->|No| POL{Off-platform allowed for this property & source?}
 POL -->|Yes| CH2[Charges: deposit + extras only]
 POL -->|No| CH3[No direct charges · RM0 · flag shown]
 CH1 --> TX{Atomic lock of all nights succeeds?}
 CH2 --> TX
 CH3 --> TX
 TX -->|No: conflict| ERR[Show who holds the night] --> DT
 TX -->|Yes| OK[Booking + link + WhatsApp text + INV if charges]
 OK --> E([Copy link / open WhatsApp])
```

## 3a. Guest — Kajang 2 arrival (car vs e-hailing)
```mermaid
flowchart TD
 S([Arrive Canopy Hills]) --> M{Transport?}
 M -->|Car| G1[Guardhouse · VISITOR lane right · show management Visitor QR]
 G1 --> G2[Visitor parking Block B L1]
 G2 --> MB[Mail Room Block B → keypad mailbox → card]
 MB --> CH{Go up first or move car?}
 CH -->|Up first| LB[L1 lift lobby → tap card → Level 8]
 CH -->|Move car| RL[Exit → re-enter RESIDENT lane left with card → L5 bay]
 RL --> L5[Grey door at end, not BOMBA door → lift → Level 8]
 M -->|E-hailing| DR[Drop-off at guardhouse → Mail Room Block B → card]
 DR --> LB
 LB --> DOOR[Unit: smart lock → door PIN]
 L5 --> DOOR
 DOOR --> E([I'm inside])
```

## 3b. Guest — Sutera Bay KK arrival
```mermaid
flowchart TD
 S([Arrive Sutera Bay Tower A]) --> LB[Lobby → mailbox on the left]
 LB --> K{Which booking?}
 K -->|Room 1| K1[Take ROOM 1 key/card only]
 K -->|Room 2| K2[Take ROOM 2 key/card only]
 K -->|Entire Home| K3[Take both sets]
 K1 --> LF[Lift on the right → tap → Level 10]
 K2 --> LF
 K3 --> LF
 LF --> E([Enter your room])
```

## 4. Checkout · inspection · refund
```mermaid
flowchart TD
 S([Checkout]) --> CL[/Checklist + photo of key in mailbox/]
 CL --> DEP{Deposit held?}
 DEP -->|No| DONE[Checkout recorded]
 DEP -->|Yes| RD{Refund details given?}
 RD -->|Yes| DONE
 RD -->|No| WAIT[Checkout recorded · refund = awaiting details]
 WAIT --> DONE
 DONE --> HK[Housekeeping link: inspection]
 HK --> IN{All OK?}
 IN -->|Yes| FULL[Host: full refund]
 IN -->|No| ISS[Findings + photo evidence, no amounts]
 ISS --> DED[Host: deductions RM10–100 each, total ≤ held]
 DED --> AMT{Refund > 0?}
 FULL --> AMT
 AMT -->|No| ZERO[DS only · refund = zero]
 AMT -->|Yes| VER{Recipient verified?}
 VER -->|No| HOLD[Hold · re-verify]
 HOLD --> VER
 VER -->|Yes| BANK[Host transfers manually in bank app]
 BANK --> OK{Transfer succeeded?}
 OK -->|No| FAIL[refund = failed · retry safely]
 FAIL --> BANK
 OK -->|Yes| CONF[Confirm with ref/proof → RF + DS + PV]
 CONF --> E([Deposit settled])
 ZERO --> E
```

## 5. Money in / money out
```mermaid
flowchart LR
 subgraph IN [Money In]
  P1[/Guest proof/] --> V1{Bank credit verified?}
  V1 -->|No| R1[Reject / correct / duplicate hold]
  V1 -->|Yes| T1[ONE transaction in] --> A1[Allocate: rent · deposit liability · extra · overpay]
  A1 --> D1[OR + DR to guest · ONE RV internal]
  O1[/OTA payout: ref, lines gross−fee=net/] --> V2{Bank received = expected net?}
  V2 -->|No| H2[Reconciliation hold + reason]
  V2 -->|Yes| T2[ONE transaction in = net] --> D2[RV · settle OTA receivable · fee recorded, not cash out]
 end
 subgraph OUT [Money Out]
  E1[/Expense: property, category, payee, receipt/] --> PD{Actually paid?}
  PD -->|No| PAY[Payable, no PV]
  PD -->|Yes| T3[ONE transaction out] --> D3[PV]
  S1[/Owner settlement · Host commission per agreement/] --> AP{Approved & transferred?}
  AP -->|Yes| T4[Transaction out] --> D4[OS or HC + PV + PC]
  RF1[Deposit refund confirmed] --> T5[Transaction out] --> D5[RF + DS + PV]
 end
```

## 6. Housekeeping & readiness
```mermaid
flowchart TD
 S([Checkout submitted]) --> T1[Task: inspection]
 S --> T2[Task: cleaning]
 S --> T3[Task: laundry / linen]
 T1 --> I{Inspection result}
 I -->|All OK| P[passed → host refund card]
 I -->|Issues| F[issues_found + evidence → host deduction card]
 T2 --> C[cleaning completed]
 T3 --> L[linen ready]
 T2 --> STK[/Stock OK · Low · Empty/]
 STK --> SL[Shopping list if Low/Empty]
 P --> RD{Inspection + cleaning + linen done, no maintenance block?}
 F --> RD
 C --> RD
 L --> RD
 RD -->|Yes| RDY([Unit ready])
 RD -->|No| WT[Not ready · shown on Today]
```

## 7. ERD (core)
```mermaid
erDiagram
 properties ||--o{ resources : has
 properties ||--o{ units : sells
 units }o--o{ resources : "unit_resources (Entire Home = 2)"
 properties ||--o{ source_policies : "per source"
 guests ||--o{ bookings : makes
 units ||--o{ bookings : for
 bookings ||--o{ resource_nights : locks
 blocks ||--o{ resource_nights : locks
 bookings ||--o{ access_tokens : "guest / task link"
 bookings ||--o| arrivals : has
 bookings ||--o{ charges : "owed to host"
 bookings ||--o{ payment_proofs : uploads
 transactions ||--o{ allocations : splits
 allocations }o--o| charges : settles
 bookings ||--o{ deposit_deductions : retains
 bookings ||--o{ refund_destinations : gives
 refund_destinations ||--o{ refund_attempts : "paid via"
 bookings ||--o| checkouts : submits
 bookings ||--o{ housekeeping_tasks : triggers
 housekeeping_tasks ||--o{ inspection_findings : records
 ota_payouts ||--o{ ota_payout_lines : "per booking"
 ota_payouts |o--o| transactions : "received as"
 payees ||--o{ agreements : has
 payees ||--o{ settlements : receives
 settlements |o--o| transactions : "paid by"
 expenses |o--o| transactions : "paid by"
 documents }o--o| transactions : evidences
 documents }o--o| bookings : about
```
