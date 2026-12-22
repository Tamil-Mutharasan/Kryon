# 04 — Explainability & Responsible AI (Criterion 6)

## Global Feature Importance (Fill from Training Script)

| Rank | `eoq_regressor` (6 features) | Importance | `delay_regressor_v2` (12 features) | Importance | `late_classifier` (12 features) | Importance |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `[TODO: feature]` | `[TODO: value]` | `[TODO: feature]` | `[TODO: value]` | `[TODO: feature]` | `[TODO: value]` |
| 2 | `[TODO: feature]` | `[TODO: value]` | `[TODO: feature]` | `[TODO: value]` | `[TODO: feature]` | `[TODO: value]` |
| 3 | `[TODO: feature]` | `[TODO: value]` | `[TODO: feature]` | `[TODO: value]` | `[TODO: feature]` | `[TODO: value]` |
| 4 | `[TODO: feature]` | `[TODO: value]` | `[TODO: feature]` | `[TODO: value]` | `[TODO: feature]` | `[TODO: value]` |
| 5 | `[TODO: feature]` | `[TODO: value]` | `[TODO: feature]` | `[TODO: value]` | `[TODO: feature]` | `[TODO: value]` |

## Local Explanation Walkthrough — `KRY-5090-FE`

Verified live output from the final audit (`POST /api/v1/engine/infer`, `195.0 µs`, `engine=rust-native-v2`):

- **SKU:** `KRY-5090-FE` — GeForce RTX 5090 32GB GDDR7 (`GPU` → DataCo `"Computers"`, hub `SZX` → `("Pacific Asia", "Eastern Asia")`, unit cost `$1,820.00`, supplier Foxconn Precision PCG `94.2%` OTD, lead time `18d`, variance `+3.4d`).
- **Model Outputs:**
  - `recommendedEoq`: **`135`** units (rescaled via clamped `burn_scale` & `lt_scale`)
  - `predictedDelayDays`: **`2.7d`**
  - `lateRiskPct`: **`58.5%`** → **`MEDIUM`** (`35–65%` band)
  - `verdict`: **`L4_CAPEX_GATE`** (rule layer combines ML predictions with the `$250,000` CapEx threshold)
- **What-If Sensitivity (`POST /api/v1/engine/simulate`, `226.0 µs`, read-only `seq 6==6`):**
  - Under `+40%` demand, `-10%` supplier OTD, and `+7d` lead time:
    - `eoqDelta`: **`+61`** units
    - `delayDeltaDays`: **`+0.01d`**
    - `lateRiskDeltaPct`: **`+8.0%`**
    - `valueDelta`: **`+$111,020.00`**
- **UI Presentation:** `LedgerInspector.tsx` shows the numeric ML outputs (`ML EOQ`, `Pred Delay`, `Late Risk %`) separately from the plain-English recommendation and staged `batchQty` so operators can verify both numbers before signing off.

## Fairness & Subgroup Check (Regions, Markets, Categories)

DataCo contains historical performance disparities across geographies and categories (for example, training OTD means already present in `backend/engine.py`: `Canada = 49.41%`, `Eastern Asia = 46.43%`, `Central Africa = 39.94%`; `Computers = 48.08%`, `Cameras  = 38.59%`).

| Slice | Count (`n`) | Accuracy | ROC-AUC | Recall (Late=`1`) | FPR |
| --- | --- | --- | --- | --- | --- |
| Market: `Pacific Asia` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` |
| Market: `Europe` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` |
| Market: `USCA` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` |
| Market: `LATAM` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` |
| Market: `Africa` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` |
| Category: `Computers` / `Electronics` / `Consumer Electronics` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` | `[TODO]` |

## Privacy & Security Controls

- **Encryption at Rest:** AES-256-GCM (`KRY1` + 12-byte nonce + tag) on all 10 `redb` value tables. Final audit scan: `212,992` bytes, `0` plaintext leaks, `119` `KRY1` envelopes.
- **Auth & RBAC:** Salted `PBKDF2-HMAC-SHA256` (`200,000` iterations, 16-byte random salt), `hmac.compare_digest`, Bearer token revocation on logout, server-enforced `403` for `L2-OPERATOR` on POs `≥ $250,000`.
- **Auditability:** All PO approvals, L4 reason codes, overrides, split-PO changes, reroutes, sign-ins, registrations, and undos append to the bounded encrypted `audit_log` (exportable as CSV/JSON).

## Known Limits

- **Domain Gap:** Retail DataCo training data ≠ industrial silicon supply chains; outputs are calibrated signals, not guaranteed forecasts.
- **Low Delay R² (`0.2926`):** Real-world port strikes, customs holds, and foundry allocation cuts are not observable in DataCo features.
- **Static Lookup Maps:** `CAT_OTD_MAP` / `REGION_OTD_MAP` do not auto-retrain on live `redb` outcomes yet; periodic offline retraining is required to counter drift.
- **Human-in-the-Loop Requirement:** Operators remain accountable for PO approvals, split-PO ratios, and freight reroutes.
