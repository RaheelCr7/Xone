# XOne Main Allocation — Migration Reconciliation

## Authoritative rule

The user's **main allocation matrix** supersedes the earlier August project column.

- Prior employee master: **87**
- Prior employees accounted for after reconciliation: **87**
- Safe single-project assignments ready to create: **74**
- Known multi-project resource requiring manual split: **1**
- To Be Allocated: **4**
- Exit Path: **5**
- Missing from main allocation -> Bench: **2**
- Explicitly resigned -> no assignment: **1**
- New/unresolved unique names in main matrix: **11**
- Non-person placeholders: **3**

## Safe assignment counts by project

These counts include only employees matched to the prior 87-person master and safe to assign at 100%.

| Project | Safe 100% assignments |
|---|---:|
| Artea | 20 |
| CB Bank | 9 |
| Mauritania | 9 |
| MMG | 2 |
| CFG | 16 |
| CAB | 2 |
| WIFAK | 10 |
| Support | 6 |
| DIB | 0 |

## Special handling

### Manual split required

Ghulam Dastageer (`A1458`) appears in both **WIFAK** and **DIB**. No percentage split was supplied, so no project assignment is created for him until the allocation split is explicitly provided.

### To Be Allocated — no active assignment

- A1460 — Abdul Rauf
- A1502 — Jawad Ahmed
- A1462 — Osama Mansoori
- A1368 — Wasif Javed

### Exit Path — no active assignment, no automatic account deactivation

- A1485 — Abdul Basit
- A1494 — Arsalan Raza Azmi
- A1500 — Muhammad Talha Muzammil
- A1459 — Micah Waheed
- A1369 — Asjad Afzal

### Explicitly resigned — no active assignment

- A1284 — Areeba Junaid

### Present in prior master but absent from main allocation — leave Bench

- A1445 — Awesh Kumar
- A1505 — Muhammad Owais Danish

## New / unresolved names

These names appear in the main allocation but have no employee ID in the earlier 87-person master. They are **not auto-created**:

- Aisha: CFG
- Bilal Ansari: Mauritania
- Darsha: Artea
- Haris Baloch: CB Bank
- Haroon: CAB, WIFAK
- Hassan Rizwan: Artea
- Laiba: CAB
- Mannan: Artea
- Mohib: Mauritania
- Mubashira: CB Bank
- Munawar Hussain: MMG

## Placeholders — not users

- WIFAK: TBD 120K
- TO_BE_ALLOCATED: 3 FE
- EXIT_PATH: 1 BE

## Parenthetical dates

Values such as `7-Sep`, `8-Sep`, `30-Sep`, and `15-Oct` are preserved in `sourceNote`. The migration does **not** infer whether they mean start, transfer, release, or another planning date.

## Role mapping

Where the prior master supplied an explicit designation, it takes precedence:

- Head Of Delivery -> Head of Delivery
- Development Manager -> Development Manager
- Sr Team Lead -> Sr Team Lead
- Team Lead -> Team Lead

Otherwise:

- Web -> Web
- Mobile -> Mobile
- Backend -> Backend

August rating is retained only as source metadata and is not converted into an XOne KPI score.
