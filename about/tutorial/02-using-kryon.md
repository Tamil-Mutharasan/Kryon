# 02 — Using KRYON

## 1. Sign In or Create Account

The login screen (`/login`) starts with blank fields. There is no auto-fill button.

Seeded accounts created on first boot in the encrypted `users` table:

| Username / Email | Password | Operator | ID | Role | Approval Limit |
| --- | --- | --- | --- | --- | --- |
| `operator@kryon.sys` | `Kryon#2026` | Elena Rostova | `OP-04` | `L4-COMMAND` | Unlimited (`≥ $250,000` allowed) |
| `buyer@kryon.sys` | `KryonBuy#2026` | Marcus Chen | `OP-07` | `L2-OPERATOR` | Strictly below `$250,000` (`403` at `≥ $250,000`) |

These seeded credentials (`Kryon#2026`, `KryonBuy#2026`) are for local dev/demo use only; rotate or remove them before any public deployment.

Self-service registration (**Create an account** → `POST /api/v1/auth/register`):
- Username/email: 3–64 chars (`a-z`, `0-9`, `@._-`), lowercased and trimmed. Duplicates return `409`.
- Password: minimum 8 characters. Shorter values return `400`.
- New accounts always receive `L2-OPERATOR` (`maxApprovalUsd: 250000`).
- Registration writes `REGISTER` and `SIGN_IN` to `audit_log` and logs the user in immediately with a Bearer token (`kry_...`).

Log out from the top bar icon. It plays the exit shutter animation, calls `POST /api/v1/auth/logout` to delete the token from `redb`, clears `kryon_session`, and redirects to `/login`.

## 2. Overview Dashboard (`/dashboard`)

- **Ticker:** Derived directly from live `redb` SKU unit costs and lead-time variances.
- **Shift Selector (`A · UTC`, `B · APAC`, `C · EMEA`):** Loads shift-scoped metrics via `GET /api/v1/metrics?shift=<A|B|C>&range=<24H|7D|30D>`.
- **KPI Strip:** Live on-hand valuation (`sum(stock * unitCost)`), auto-restock accuracy, average cycle time, and critical SKU count.
- **Working Capital Strip:** Flags excess stock (`> 90` days of supply or `> 1.5x` reorder point).
- **Priority Anomaly Cards (`ClothTear`):** Built dynamically from live `Critical` SKUs and delayed shipments. Supports **Ack** and **Snooze 1h** (persisted via `POST /api/v1/alerts/ack` and `POST /api/v1/alerts/snooze`).
- **Stream Toggle & Simulate Alert:** Controls live WebSocket telemetry (`/ws/telemetry`). Clicking **Simulate Alert** persists a new event via `POST /api/v1/alerts/simulate`.
- **Top Bar Status Pill:** Displays `LIVE · WS`, `OFFLINE`, or `LAST SYNC` age. If the backend is unreachable, an error banner appears with a **Retry Sync** button; mock fallback data is never shown.

## 3. Running Single and Batch Inference

The frontend calls `POST /api/v1/engine/batch` on load and after ledger mutations to score every SKU in `redb`. Each prediction includes:
- `recommendedEoq` (units)
- `predictedDelayDays` (days)
- `lateRiskPct` (`0.0`–`100.0`) and `lateRiskLevel` (`LOW` `< 35%`, `MEDIUM` `35–65%`, `HIGH` `> 65%`)
- `verdict` (`EXPEDITE_AIR`, `QUEUE_PO`, `L4_CAPEX_GATE`, `HOLD_NOMINAL`)
- `riskScore` (`0–99`)
- `inferenceUs` (measured wall time per SKU in microseconds)
- `modelVersion` (`rust-native-v2`)

Direct API calls:

```powershell
# Health and model metrics
curl http://127.0.0.1:8080/api/v1/engine/health

# Single SKU
curl -X POST http://127.0.0.1:8080/api/v1/engine/infer -H "Content-Type: application/json" -d "{\"skuId\":\"KRY-5090-FE\"}"

# Full ledger batch
curl -X POST http://127.0.0.1:8080/api/v1/engine/batch -H "Content-Type: application/json" -d "{\"count\":20}"
```

## 4. What-If Disruption Simulator

Inside the Ledger row inspector (`LedgerInspector.tsx`), expand **What-If Disruption Simulator**.
- Sliders: **Demand Spike** (`-30%` to `+100%`), **Supplier OTD Drop** (`0%` to `25%`), **Added Lead-Time Days** (`0` to `30d`).
- Presets: `Reset`, `Demand Surge (+40%)`, `Port Delay (+10d)`, `Vendor Slip (-12% OTD)`.
- Debounces `180ms`, then calls `POST /api/v1/engine/simulate` (Bearer auth required).
- Read-only: runs both baseline and simulated feature vectors through the three Rust DLLs without writing to `redb` or incrementing `data_seq`.
- Shows baseline → simulated EOQ, predicted delay, late risk %, estimated PO value, and flags **Triggers L4 Gate** when simulated order value is `≥ $250,000`.

## 5. Procurement Ledger, PO Lifecycle & `$250,000` L4 Gate (`/ledger`)

- **Filters & Saved Views:** Multi-select categories, statuses, vendor filter, search (`/`), `Critical Watch`, `>$100K Pending`, `BOM Bottlenecks`, and `Compact / Comfortable` row density.
- **Keyboard Triage:** `1–5` switch tabs, `/` search, `⌘K`/`Ctrl+K` command palette, `j`/`k` move row cursor, `Enter` open inspector, `Space` check row, `a` approve PO, `f` flag audit, `⌘Z`/`Ctrl+Z` undo, `?` shortcut legend.
- **Create Requisition:** Click **New Requisition** (`POST /api/v1/orders`). Generates `KRY-XXXX-RQ` and a PO ID in `PENDING_L4`.
- **PO Lifecycle:** Strict transition order enforced in `backend/storage.py`:
  `NONE -> DRAFT / PENDING_L4 -> ISSUED -> IN_TRANSIT -> GRN_RECEIVED -> MATCHED_3WAY`
  Moving `IN_TRANSIT -> GRN_RECEIVED` atomically increments on-hand `stock += batchQty` (guarded against double-receipt by `grnReceivedPoId`).
- **Manual Stock Adjustment:** Use the on-hand stock control in the inspector (`ADJUST_STOCK`). Negative stock returns `422`.
- **`$250,000` L4 Approval Gate:** When `qty * unitCost >= 250000` (for example `KRY-5090-FE`: `180 * $1,820 = $327,600`):
  - No token → `401`
  - `L2-OPERATOR` (`buyer@kryon.sys` or self-registered account) → `403`
  - `L4-COMMAND` without `l4Reason` → `422`
  - `L4-COMMAND` with `l4Reason` (`Expedite Assembly`, `Yield Drop Hedge`, `Contract Pre-Buy`, `Manual Override`) → `200`, advances to `ISSUED`
- **Dual-Source Split-PO (`70/30` etc.):** On SKUs listed in `BACKUP_SUPPLIER_MAP`, adjust the split ratio (`0%` to `50%` backup). Primary and backup quantities always sum to the exact order quantity, blended unit cost / lead time / OTD update live, and `SPLIT_PO` persists in `redb`.
- **BOM Blast-Radius:** Shows upstream components at risk and downstream finished SKUs blocked with clickable jump chips.
- **PO Voucher:** Generates a standalone print-ready HTML voucher (including split allocation when active) for PDF printing.

## 6. Logistics (`/logistics`) & Suppliers (`/suppliers`)

- **Logistics:** Displays 10 hubs and 10 shipments from `redb`, filterable by `ALL`, `AIR`, `SEA`, and `DISRUPTED`. Clicking **Autonomous Reroute** (`POST /api/v1/logistics/reroute`) switches the shipment to its alternate origin hub, sets status to `Rerouted`, persists to `redb`, and removes it from priority anomaly cards.
- **Suppliers:**
  - **Supplier Concentration & Single-Source Risk:** Live share of total portfolio valuation per vendor. Flags `CONCENTRATED` (`> 25%` share) and `SINGLE-SOURCE` (Critical SKU with no backup vendor). **Mitigate (Split-PO)** jumps straight to that supplier's highest-value SKU in the Ledger inspector.
  - **EOQ Policy Simulator:** Adjust demand surge, lead-time delay, and safety buffer multiplier, then commit updated `reorderPoint` / `batchQty` via `POST /api/v1/simulator/commit`.
  - **6-Month OTD Sparklines:** Read from live `suppliers` records.

## 7. Undo, Audit Log, and Exports

- **Undo (`Ctrl+Z` / toast `Undo`):** Stores up to 10 reversible delta patches in memory and calls `POST /api/v1/state/undo` so rollbacks persist in `redb` and append an `UNDO` entry in `audit_log`.
- **Audit Log Drawer:** Click **Audit Log** on `/ledger` to filter and search up to 120 persisted entries (`ALL`, `PO`, `LOGISTICS`, `POLICY`, `OVERRIDE`, `AUTH`).
- **Live Backend Exports (Bearer token required):**
  - Ledger: **Export CSV** / **JSON** on `/ledger` → `GET /api/v1/export/ledger?format=csv|json`
  - Audit: **Audit CSV** / **Audit JSON** on `/settings` → `GET /api/v1/export/audit?format=csv|json`
  - Returns `Content-Disposition: attachment; filename="kryon-<kind>-YYYY-MM-DD.<fmt>"`.

## 8. Resetting the Database

In **Settings** (`/settings`), click **Reset Backend DB** → **Confirm Reset**, or call:

```powershell
curl -X POST http://127.0.0.1:8080/api/v1/dev/reset
```

This drops and re-seeds all 9 mutable tables (`ledger`, `shipments`, `suppliers`, `hubs`, `metrics`, `audit_log`, `idempotency`, `alerts_meta`, `users`) with the 20 SKUs, 10 shipments, 10 hubs, 8 suppliers, initial audit event, and the 2 seeded accounts (`operator@kryon.sys`, `buyer@kryon.sys`).
