"""Persistent embedded redb storage for Kryon backend (backend/data/kryon.redb).

Stores msgspec JSON-encoded bytes inside 7 typed redb tables:
  - ledger       (skuId -> SKU record incl. version, poLifecycle, poId, l4Reason, backupSplitPct)
  - shipments    (shipmentId -> shipment record)
  - suppliers    (supplierId -> supplier record)
  - hubs         (hubId -> hub record)
  - metrics      ("current" -> metrics series snapshot)
  - audit_log    (zero-padded seq key -> audit entry, bounded to latest 120)
  - idempotency  (idempotency_key -> {seq, status, body}, bounded to latest 256)

Seeds once on initial boot if the ledger table is empty; preserves all mutations across restarts.
"""

from __future__ import annotations

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from datetime import datetime, timezone
import base64
import hashlib
import hmac
import os
from pathlib import Path
import re
import secrets
import threading
import time
from typing import Any
import uuid

import msgspec
import redb

DB_DIR = Path(__file__).resolve().parent / "data"
DB_PATH = Path(os.getenv("KRYON_DB_PATH", str(DB_DIR / "kryon.redb")))
KEY_PATH = Path(__file__).resolve().parent / ".kryon.key"
ENC_MAGIC = b"KRY1"
PBKDF2_ITERS = 200_000


def _load_or_create_db_key() -> bytes:
    """Load 256-bit AES-GCM key from KRYON_DB_KEY env var or local .kryon.key file."""
    env_key = os.getenv("KRYON_DB_KEY", "").strip()
    if env_key:
        if len(env_key) == 64:
            try:
                return bytes.fromhex(env_key)
            except ValueError as exc:
                raise ValueError("KRYON_DB_KEY hex string is invalid.") from exc
        try:
            padded = env_key + "=" * (-len(env_key) % 4)
            decoded = base64.urlsafe_b64decode(padded.encode("ascii"))
            if len(decoded) == 32:
                return decoded
        except Exception as exc:
            raise ValueError("KRYON_DB_KEY must be a 64-char hex or 32-byte base64url key.") from exc
        raise ValueError("KRYON_DB_KEY must decode to exactly 32 bytes (256 bits).")

    if KEY_PATH.is_file():
        raw_txt = KEY_PATH.read_text(encoding="utf-8").strip()
        if len(raw_txt) == 64:
            try:
                return bytes.fromhex(raw_txt)
            except ValueError as exc:
                raise ValueError(f"Corrupted key file at {KEY_PATH}.") from exc
        raise ValueError(f"Invalid key length in {KEY_PATH} (expected 64 hex chars).")

    key = os.urandom(32)
    KEY_PATH.write_text(key.hex(), encoding="utf-8")
    try:
        os.chmod(KEY_PATH, 0o600)
    except OSError:
        pass
    return key


_AEAD = AESGCM(_load_or_create_db_key())


def hash_password(password: str, salt_hex: str | None = None) -> tuple[str, str]:
    """Return (salt_hex, pbkdf2_sha256_hex) with 16-byte random salt and 200k iterations."""
    salt = salt_hex or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(salt),
        PBKDF2_ITERS,
    ).hex()
    return salt, digest


def verify_password(password: str, salt_hex: str, expected_hash_hex: str) -> bool:
    """Constant-time salted PBKDF2-HMAC-SHA256 verification."""
    try:
        _, computed = hash_password(password, salt_hex)
    except Exception:
        return False
    return hmac.compare_digest(computed, expected_hash_hex)

MAX_AUDIT_LOG = 120
MAX_IDEMPOTENCY = 256

TBL_LEDGER = redb.TableDefinition("ledger", redb.str, redb.bytes)
TBL_SHIPMENTS = redb.TableDefinition("shipments", redb.str, redb.bytes)
TBL_SUPPLIERS = redb.TableDefinition("suppliers", redb.str, redb.bytes)
TBL_HUBS = redb.TableDefinition("hubs", redb.str, redb.bytes)
TBL_METRICS = redb.TableDefinition("metrics", redb.str, redb.bytes)
TBL_AUDIT_LOG = redb.TableDefinition("audit_log", redb.str, redb.bytes)
TBL_IDEMPOTENCY = redb.TableDefinition("idempotency", redb.str, redb.bytes)
TBL_SESSIONS = redb.TableDefinition("sessions", redb.str, redb.bytes)
TBL_ALERTS_META = redb.TableDefinition("alerts_meta", redb.str, redb.bytes)
TBL_USERS = redb.TableDefinition("users", redb.str, redb.bytes)

SEED_USERS: list[dict[str, Any]] = [
    {
        "username": "operator@kryon.sys",
        "password": "Kryon#2026",
        "operator": {
            "id": "OP-04",
            "name": "Elena Rostova",
            "email": "operator@kryon.sys",
            "clearance": "L4-COMMAND",
        },
    },
    {
        "username": "buyer@kryon.sys",
        "password": "KryonBuy#2026",
        "operator": {
            "id": "OP-07",
            "name": "Marcus Chen",
            "email": "buyer@kryon.sys",
            "clearance": "L2-OPERATOR",
        },
    },
]

MAX_DECISION_FEED = 50
DEDUPE_WINDOW_S = 60.0

SEED_DECISION_FEED: list[dict[str, Any]] = [
    {
        "id": 1,
        "ts": "14:22 UTC",
        "sku": "KRY-5090-FE",
        "severity": "critical",
        "message": "CoWoS allocation dip (-22%) — expedite 180 RTX 5090 units.",
        "count": 1,
    },
    {
        "id": 2,
        "ts": "14:04 UTC",
        "sku": "KRY-G7-32G",
        "severity": "critical",
        "message": "SK hynix GDDR7 bin-1 yield revision (+2.6d lead time).",
        "count": 1,
    },
    {
        "id": 3,
        "ts": "13:55 UTC",
        "sku": "KRY-CWOS-L",
        "severity": "critical",
        "message": "TSMC CoWoS-L interposer wafer stock below 45-wafer floor.",
        "count": 1,
    },
]

_encoder = msgspec.json.Encoder()
_decoder = msgspec.json.Decoder()


def _enc(obj: Any) -> bytes:
    """Serialize via msgspec JSON and encrypt with AES-256-GCM (KRY1 + 12B nonce + ct/tag)."""
    plaintext = _encoder.encode(obj)
    nonce = os.urandom(12)
    ciphertext = _AEAD.encrypt(nonce, plaintext, None)
    return ENC_MAGIC + nonce + ciphertext


def _dec(raw: bytes | bytearray | memoryview) -> Any:
    """Decrypt AES-256-GCM envelope and decode msgspec JSON (also supports legacy plaintext during migration)."""
    buf = bytes(raw)
    if buf.startswith(ENC_MAGIC):
        if len(buf) < 4 + 12 + 16:
            raise ValueError("Truncated encrypted payload.")
        nonce = buf[4:16]
        ciphertext = buf[16:]
        plaintext = _AEAD.decrypt(nonce, ciphertext, None)
        return _decoder.decode(plaintext)
    # Legacy unencrypted JSON fallback strictly for automatic boot migration.
    return _decoder.decode(buf)


def utc_now_str() -> str:
    now = datetime.now(timezone.utc)
    return f"{now.hour:02d}:{now.minute:02d} UTC"


def generate_po_id(sku_id: str) -> str:
    h = 0
    for ch in sku_id:
        h = (h * 31 + ord(ch)) % 9000
    return f"PO-2026-{1000 + h:04d}"


class ConflictError(Exception):
    """Raised when If-Match / version does not match the current SKU version."""


class NotFoundError(Exception):
    """Raised when a SKU or shipment ID does not exist."""


class ValidationError(Exception):
    """Raised when request parameters violate domain or lifecycle constraints."""


ALLOWED_PO_TRANSITIONS: dict[str, frozenset[str]] = {
    "NONE": frozenset(("DRAFT", "PENDING_L4")),
    "DRAFT": frozenset(("PENDING_L4", "ISSUED")),
    "PENDING_L4": frozenset(("ISSUED",)),
    "ISSUED": frozenset(("IN_TRANSIT", "PENDING_L4")),
    "IN_TRANSIT": frozenset(("GRN_RECEIVED",)),
    "GRN_RECEIVED": frozenset(("MATCHED_3WAY",)),
    "MATCHED_3WAY": frozenset(),
}

ALLOWED_ORDER_ACTIONS = frozenset(
    ("APPROVE_PO", "FLAG_AUDIT", "OVERRIDE_QTY", "PO_STAGE", "SPLIT_PO", "ADJUST_STOCK")
)
ALLOWED_BULK_ACTIONS = frozenset(("APPROVE_PO", "FLAG_AUDIT"))
TELEMETRY_MIN_INTERVAL_S = 4.0


def _recalc_risk_and_status(target: dict[str, Any]) -> str:
    """Recompute riskScore and derived stock-health status from current on-hand stock."""
    stock = max(0, int(target.get("stock", 0)))
    rpt = max(1, int(target.get("reorderPoint", 1)))
    floor = max(1, int(target.get("safetyStock", 1)))
    if stock >= rpt:
        risk = max(8, min(35, round(35 - min(1.0, (stock / rpt) - 1.0) * 20)))
        health = "Optimal"
    elif stock >= floor:
        risk = max(36, min(68, round(68 - (stock / rpt) * 30)))
        health = "Restock Alert"
    else:
        risk = max(70, min(95, round(95 - (stock / floor) * 20)))
        health = "Critical"
    target["riskScore"] = int(risk)
    return health


SEED_LEDGER: list[dict[str, Any]] = [
    {"id": "KRY-5090-FE", "name": "GeForce RTX 5090 32GB GDDR7", "category": "GPU", "supplier": "Foxconn Precision PCG", "origin": "Shenzhen, CN", "shipFromHub": "SZX", "stock": 42, "reorderPoint": 95, "safetyStock": 75, "batchQty": 180, "unitCost": 1820.0, "leadTimeDays": 18, "ltVariance": "+3.4d", "riskScore": 97, "status": "Critical", "reliability": 94.2, "burnRate14d": [118, 112, 106, 99, 93, 88, 82, 76, 70, 64, 58, 52, 47, 42], "rationale": "GB202 CoWoS allocation dipped 22% while stock fell below the 75-unit floor. Expedite 180 units via air freight.", "version": 1, "poLifecycle": "DRAFT", "auditHistory": [{"ts": "14:22 UTC", "msg": "CoWoS packaging bottleneck detected at TSMC-TW (+3.4d)."}, {"ts": "11:05 UTC", "msg": "Stock fell below 75-unit safety floor."}, {"ts": "08:12 UTC", "msg": "Automated alert staged expedite PO #5090-A."}]},
    {"id": "KRY-CWOS-L", "name": "TSMC CoWoS-L Silicon Interposer Wafers", "category": "FOUNDRY", "supplier": "TSMC Foundry Corp", "origin": "Hsinchu, TW", "shipFromHub": "TPE", "stock": 28, "reorderPoint": 65, "safetyStock": 45, "batchQty": 110, "unitCost": 1940.0, "leadTimeDays": 24, "ltVariance": "+3.8d", "riskScore": 96, "status": "Critical", "reliability": 98.9, "burnRate14d": [76, 72, 68, 64, 60, 56, 52, 49, 45, 41, 38, 35, 31, 28], "rationale": "Interposer stock (28) is below the 45-wafer safety floor. Expedite 110-wafer fab allocation.", "version": 1, "poLifecycle": "DRAFT", "auditHistory": [{"ts": "14:15 UTC", "msg": "Fab 18B interposer queue escalated."}]},
    {"id": "KRY-G7-32G", "name": "32Gbps GDDR7 Memory Modules (SK hynix)", "category": "VRAM", "supplier": "SK hynix Semiconductor", "origin": "Suwon, KR", "shipFromHub": "ICN", "stock": 1240, "reorderPoint": 2400, "safetyStock": 1800, "batchQty": 4500, "unitCost": 14.8, "leadTimeDays": 21, "ltVariance": "+2.6d", "riskScore": 94, "status": "Critical", "reliability": 92.6, "burnRate14d": [2980, 2850, 2720, 2590, 2460, 2320, 2190, 2050, 1920, 1780, 1640, 1510, 1375, 1240], "rationale": "Suwon GDDR7 bin-1 yield revision added +2.6d lead time with stock below 1,800 reels.", "version": 1, "poLifecycle": "DRAFT", "auditHistory": [{"ts": "14:04 UTC", "msg": "Bin-1 yield advisory ingested."}, {"ts": "09:20 UTC", "msg": "RTX 5090 line draw increased +18% WoW."}]},
    {"id": "KRY-NIC-100", "name": "100GbE Dual-Port SFP28 Network Card", "category": "NETWORK", "supplier": "Foxconn Precision PCG", "origin": "Penang, MY", "shipFromHub": "PEN", "stock": 36, "reorderPoint": 80, "safetyStock": 55, "batchQty": 140, "unitCost": 515.0, "leadTimeDays": 20, "ltVariance": "+3.1d", "riskScore": 93, "status": "Critical", "reliability": 94.2, "burnRate14d": [88, 84, 80, 76, 72, 68, 64, 60, 56, 52, 48, 44, 40, 36], "rationale": "Stock (36) dipped below safety floor (55) alongside a +3.1d SerDes lead-time spike.", "version": 1, "poLifecycle": "DRAFT", "auditHistory": [{"ts": "14:10 UTC", "msg": "AI cluster buildout consumed 24 spare units."}]},
    {"id": "KRY-VC-5090", "name": "CNC Vapor-Chamber GPU Coldplate", "category": "THERMAL", "supplier": "CoolIT Thermal Systems", "origin": "Munich, DE", "shipFromHub": "MUC", "stock": 94, "reorderPoint": 190, "safetyStock": 140, "batchQty": 300, "unitCost": 74.0, "leadTimeDays": 15, "ltVariance": "+2.8d", "riskScore": 91, "status": "Critical", "reliability": 96.8, "burnRate14d": [218, 209, 200, 190, 181, 171, 162, 152, 142, 132, 122, 113, 103, 94], "rationale": "Cooling-line reserve fell below 140 units. Dispatch urgent 300-unit CNC coldplate lot.", "version": 1, "poLifecycle": "DRAFT", "auditHistory": [{"ts": "13:55 UTC", "msg": "Copper sintering press maintenance (+2.8d)."}]},
    {"id": "KRY-HBM3E-8", "name": "HBM3E 8-Hi 24GB Stacked DRAM Cube", "category": "VRAM", "supplier": "SK hynix Semiconductor", "origin": "Suwon, KR", "shipFromHub": "ICN", "stock": 185, "reorderPoint": 290, "safetyStock": 210, "batchQty": 400, "unitCost": 340.0, "leadTimeDays": 22, "ltVariance": "+2.4d", "riskScore": 84, "status": "Restock Alert", "reliability": 92.6, "burnRate14d": [315, 305, 295, 285, 274, 264, 254, 244, 234, 224, 214, 204, 195, 185], "rationale": "HBM3E stack draw elevated across workstation GPUs. Queue 400-cube replenishment.", "version": 1, "poLifecycle": "DRAFT", "auditHistory": [{"ts": "13:40 UTC", "msg": "TSV bonding queue extended +2.4d."}]},
    {"id": "KRY-5080-OC", "name": "GeForce RTX 5080 16GB GDDR7 OC", "category": "GPU", "supplier": "Foxconn Precision PCG", "origin": "Taipei, TW", "shipFromHub": "TPE", "stock": 88, "reorderPoint": 120, "safetyStock": 80, "batchQty": 220, "unitCost": 940.0, "leadTimeDays": 14, "ltVariance": "+1.8d", "riskScore": 76, "status": "Restock Alert", "reliability": 94.2, "burnRate14d": [142, 138, 134, 130, 125, 120, 116, 112, 108, 104, 100, 96, 92, 88], "rationale": "Inventory crossed below 120-unit reorder threshold. Schedule replenishment for 220 units.", "version": 1, "poLifecycle": "DRAFT", "auditHistory": [{"ts": "13:18 UTC", "msg": "Crossed 120-unit reorder threshold."}]},
    {"id": "KRY-PCB-24L", "name": "24-Layer Megtron-8 Low-Loss PCB Blank", "category": "SUBSTRATE", "supplier": "TSMC Foundry Corp", "origin": "Hsinchu, TW", "shipFromHub": "TPE", "stock": 310, "reorderPoint": 420, "safetyStock": 300, "batchQty": 600, "unitCost": 92.0, "leadTimeDays": 19, "ltVariance": "+1.9d", "riskScore": 73, "status": "Restock Alert", "reliability": 98.9, "burnRate14d": [452, 441, 430, 419, 408, 397, 386, 375, 364, 353, 342, 331, 321, 310], "rationale": "Stock is within 10 units of safety floor (300). Queue 600-blank fabrication order.", "version": 1, "poLifecycle": "DRAFT", "auditHistory": [{"ts": "11:12 UTC", "msg": "Megtron-8 resin lead-time updated."}]},
    {"id": "KRY-PSU-1600", "name": "1600W ATX 3.1 Titanium Modular PSU", "category": "POWER", "supplier": "Seasonic Power Labs", "origin": "Taipei, TW", "shipFromHub": "TPE", "stock": 112, "reorderPoint": 150, "safetyStock": 100, "batchQty": 200, "unitCost": 385.0, "leadTimeDays": 17, "ltVariance": "+1.6d", "riskScore": 71, "status": "Pending Approval", "reliability": 97.4, "burnRate14d": [168, 164, 160, 155, 151, 146, 142, 138, 133, 129, 125, 120, 116, 112], "rationale": "Batch total ($77,000) exceeds automatic $50K ceiling. Awaiting manager approval.", "version": 1, "poLifecycle": "PENDING_L4", "auditHistory": [{"ts": "12:50 UTC", "msg": "Routed to manual approval queue."}]},
    {"id": "KRY-DDR5-8K", "name": "Hynix A-Die DDR5-8000 64GB (2x32) Kit", "category": "MEMORY", "supplier": "Micron Memory Group", "origin": "Taichung, TW", "shipFromHub": "TPE", "stock": 290, "reorderPoint": 360, "safetyStock": 240, "batchQty": 500, "unitCost": 238.0, "leadTimeDays": 13, "ltVariance": "+1.2d", "riskScore": 68, "status": "Restock Alert", "reliability": 95.8, "burnRate14d": [410, 401, 392, 383, 374, 365, 356, 346, 337, 328, 318, 309, 299, 290], "rationale": "A-Die kit velocity trending +14% MoM. Stock below 360 reorder target.", "version": 1, "poLifecycle": "DRAFT", "auditHistory": [{"ts": "11:32 UTC", "msg": "XMP/EXPO validation lot approved."}]},
    {"id": "KRY-VRM-110A", "name": "110A Smart Power Stage DrMOS Array", "category": "POWER", "supplier": "Delta Electronics", "origin": "Suzhou, CN", "shipFromHub": "SZX", "stock": 490, "reorderPoint": 520, "safetyStock": 350, "batchQty": 800, "unitCost": 18.5, "leadTimeDays": 12, "ltVariance": "+1.0d", "riskScore": 61, "status": "Restock Alert", "reliability": 95.1, "burnRate14d": [590, 582, 574, 566, 558, 550, 542, 535, 527, 519, 512, 504, 497, 490], "rationale": "24-phase board production increased DrMOS consumption. Stage 800-reel replenishment.", "version": 1, "poLifecycle": "DRAFT", "auditHistory": [{"ts": "10:55 UTC", "msg": "Suzhou fab lot reserved."}]},
    {"id": "KRY-CHS-4U", "name": "4U Machined Aluminum GPU Rack Chassis", "category": "CHASSIS", "supplier": "Delta Electronics", "origin": "Rotterdam, NL", "shipFromHub": "RTM", "stock": 76, "reorderPoint": 70, "safetyStock": 50, "batchQty": 120, "unitCost": 440.0, "leadTimeDays": 15, "ltVariance": "+2.1d", "riskScore": 58, "status": "In Transit", "reliability": 95.1, "burnRate14d": [112, 109, 106, 103, 101, 98, 95, 92, 90, 87, 84, 82, 79, 76], "rationale": "Maritime lot SHP-9043-PC rerouted around Rotterdam crane congestion.", "version": 1, "poLifecycle": "IN_TRANSIT", "auditHistory": [{"ts": "09:44 UTC", "msg": "Rotterdam crane delay advisory attached."}]},
    {"id": "KRY-TIM-LM", "name": "Gallium Liquid Metal TIM 5g Syringe", "category": "THERMAL", "supplier": "ASE OSAT Packaging", "origin": "Munich, DE", "shipFromHub": "MUC", "stock": 580, "reorderPoint": 700, "safetyStock": 480, "batchQty": 900, "unitCost": 19.4, "leadTimeDays": 10, "ltVariance": "+0.7d", "riskScore": 54, "status": "Pending Approval", "reliability": 96.4, "burnRate14d": [740, 728, 715, 703, 691, 678, 666, 654, 642, 629, 617, 605, 592, 580], "rationale": "Air-freight hazmat clearance requires manual confirmation before dispatch.", "version": 1, "poLifecycle": "PENDING_L4", "auditHistory": [{"ts": "10:02 UTC", "msg": "UN3082 hazmat manifest staged."}]},
    {"id": "KRY-9950-X3", "name": "Ryzen 9 9950X3D Zen 5 CCD 16-Core", "category": "CPU", "supplier": "TSMC Foundry Corp", "origin": "Hsinchu, TW", "shipFromHub": "TPE", "stock": 164, "reorderPoint": 160, "safetyStock": 110, "batchQty": 240, "unitCost": 580.0, "leadTimeDays": 16, "ltVariance": "+0.9d", "riskScore": 46, "status": "In Transit", "reliability": 98.9, "burnRate14d": [224, 219, 215, 210, 205, 201, 196, 191, 186, 182, 177, 172, 168, 164], "rationale": "Batch SHP-9042-TW (240 units) clearing Penang OSAT ahead of safety floor.", "version": 1, "poLifecycle": "IN_TRANSIT", "auditHistory": [{"ts": "10:40 UTC", "msg": "3D V-Cache bonding passed final QA."}]},
    {"id": "KRY-X870-E", "name": "X870E 24-Phase VRM Workstation Board", "category": "CPU", "supplier": "Delta Electronics", "origin": "Suzhou, CN", "shipFromHub": "SZX", "stock": 265, "reorderPoint": 180, "safetyStock": 120, "batchQty": 200, "unitCost": 495.0, "leadTimeDays": 12, "ltVariance": "+0.4d", "riskScore": 24, "status": "Optimal", "reliability": 95.1, "burnRate14d": [310, 307, 303, 300, 296, 293, 289, 286, 282, 279, 275, 272, 268, 265], "rationale": "Dual-PCIe 5.0 x16 board inventory is healthy with 31+ days coverage.", "version": 1, "poLifecycle": "NONE", "auditHistory": [{"ts": "04:30 UTC", "msg": "BIOS AGESA 1.2.0.2 pre-flashed."}]},
    {"id": "KRY-NVME-4T", "name": "PCIe 5.0 4TB NVMe E26 Controller SSD", "category": "STORAGE", "supplier": "Micron Memory Group", "origin": "Taichung, TW", "shipFromHub": "TPE", "stock": 540, "reorderPoint": 380, "safetyStock": 260, "batchQty": 450, "unitCost": 312.0, "leadTimeDays": 10, "ltVariance": "+0.3d", "riskScore": 21, "status": "Optimal", "reliability": 95.8, "burnRate14d": [615, 610, 604, 598, 592, 586, 580, 574, 568, 562, 557, 551, 545, 540], "rationale": "14.5GB/s Gen5 stock sits +42% over reorder floor with zero thermal flags.", "version": 1, "poLifecycle": "NONE", "auditHistory": [{"ts": "05:40 UTC", "msg": "NAND firmware rev 4.1 flashed."}]},
    {"id": "KRY-U9-285K", "name": "Core Ultra 9 285K Arrow Lake LGA1851", "category": "CPU", "supplier": "ASE OSAT Packaging", "origin": "Penang, MY", "shipFromHub": "PEN", "stock": 312, "reorderPoint": 200, "safetyStock": 140, "batchQty": 300, "unitCost": 520.0, "leadTimeDays": 11, "ltVariance": "-0.2d", "riskScore": 18, "status": "Optimal", "reliability": 96.4, "burnRate14d": [360, 356, 353, 349, 345, 342, 338, 334, 330, 326, 323, 319, 315, 312], "rationale": "Stock is +56% above target with 34 days of assembly coverage.", "version": 1, "poLifecycle": "NONE", "auditHistory": [{"ts": "06:15 UTC", "msg": "Cycle count verified at Austin TX DC."}]},
    {"id": "KRY-AIO-420", "name": "420mm Copper Cryo-Block AIO Cooler", "category": "THERMAL", "supplier": "CoolIT Thermal Systems", "origin": "Shenzhen, CN", "shipFromHub": "SZX", "stock": 420, "reorderPoint": 280, "safetyStock": 190, "batchQty": 320, "unitCost": 198.0, "leadTimeDays": 9, "ltVariance": "-0.4d", "riskScore": 15, "status": "Optimal", "reliability": 96.8, "burnRate14d": [480, 475, 471, 466, 462, 457, 452, 448, 443, 438, 434, 429, 424, 420], "rationale": "Pressure-tested zero-leak lot received ahead of SLA.", "version": 1, "poLifecycle": "NONE", "auditHistory": [{"ts": "07:05 UTC", "msg": "Helium leak QA scan 100% pass."}]},
    {"id": "KRY-CBL-12V", "name": "12V-2x6 600W Braided Power Harness", "category": "POWER", "supplier": "Seasonic Power Labs", "origin": "Penang, MY", "shipFromHub": "PEN", "stock": 1680, "reorderPoint": 1100, "safetyStock": 750, "batchQty": 1500, "unitCost": 21.5, "leadTimeDays": 7, "ltVariance": "+0.1d", "riskScore": 12, "status": "Optimal", "reliability": 97.4, "burnRate14d": [1920, 1902, 1884, 1865, 1847, 1829, 1810, 1791, 1773, 1754, 1736, 1717, 1698, 1680], "rationale": "High-current H++ terminal harnesses stocked comfortably above floor.", "version": 1, "poLifecycle": "NONE", "auditHistory": [{"ts": "03:20 UTC", "msg": "Thermal pin-resistance QA nominal."}]},
    {"id": "KRY-LCP-140", "name": "140mm LCP Static-Pressure Fan (PWM)", "category": "THERMAL", "supplier": "CoolIT Thermal Systems", "origin": "Taipei, TW", "shipFromHub": "TPE", "stock": 2150, "reorderPoint": 1400, "safetyStock": 950, "batchQty": 2000, "unitCost": 28.5, "leadTimeDays": 8, "ltVariance": "+0.0d", "riskScore": 11, "status": "Optimal", "reliability": 96.8, "burnRate14d": [2440, 2418, 2396, 2374, 2351, 2329, 2306, 2284, 2262, 2239, 2217, 2195, 2172, 2150], "rationale": "48 days supply on hand with acoustics inside 19.2 dBA spec.", "version": 1, "poLifecycle": "NONE", "auditHistory": [{"ts": "05:00 UTC", "msg": "PWM curve batch verification complete."}]},
]

SEED_HUBS: list[dict[str, Any]] = [
    {"id": "LAX", "name": "Los Angeles Air", "x": 112, "y": 192, "coords": "33.9°N 118.4°W", "status": "Nominal"},
    {"id": "AUS", "name": "Austin TX DC", "x": 176, "y": 208, "coords": "30.3°N 97.7°W", "status": "Nominal"},
    {"id": "RTM", "name": "Rotterdam Port", "x": 462, "y": 118, "coords": "51.9°N 4.5°E", "status": "Strike Delay"},
    {"id": "MUC", "name": "Munich EU Hub", "x": 506, "y": 138, "coords": "48.1°N 11.6°E", "status": "Nominal"},
    {"id": "SIN", "name": "Singapore Port", "x": 752, "y": 296, "coords": "1.3°N 103.8°E", "status": "Nominal"},
    {"id": "PEN", "name": "Penang OSAT", "x": 742, "y": 268, "coords": "5.4°N 100.3°E", "status": "Nominal"},
    {"id": "SZX", "name": "Shenzhen PCG", "x": 786, "y": 218, "coords": "22.5°N 114.1°E", "status": "Nominal"},
    {"id": "TPE", "name": "Taipei Cargo", "x": 834, "y": 198, "coords": "25.0°N 121.5°E", "status": "Bottleneck"},
    {"id": "ICN", "name": "Suwon Memory", "x": 848, "y": 156, "coords": "37.3°N 127.0°E", "status": "Yield Alert"},
    {"id": "NRT", "name": "Tokyo Narita", "x": 896, "y": 162, "coords": "35.7°N 140.4°E", "status": "Nominal"},
]

SEED_SHIPMENTS: list[dict[str, Any]] = [
    {"id": "SHP-9041-TW", "mode": "AIR", "cargo": "RTX 5090 Lot #29", "carrier": "China Airlines Cargo", "from": "TPE", "to": "LAX", "altFrom": "SZX", "sku": "KRY-5090-FE", "etaVariance": "+3h 40m", "status": "Critical Delay", "rerouted": False, "temp": "18.6°C", "humidity": "41% RH", "progress": 0.44},
    {"id": "SHP-9042-TW", "mode": "AIR", "cargo": "Ryzen 9950X3D Trays", "carrier": "EVA Air Freight", "from": "TPE", "to": "NRT", "altFrom": "TPE", "sku": "KRY-9950-X3", "etaVariance": "+0h 15m", "status": "On Schedule", "rerouted": False, "temp": "19.1°C", "humidity": "39% RH", "progress": 0.72},
    {"id": "SHP-9043-PC", "mode": "SEA", "cargo": "1600W ATX 3.1 + 4U Racks", "carrier": "Maersk Autonomous", "from": "RTM", "to": "AUS", "altFrom": "MUC", "sku": "KRY-CHS-4U", "etaVariance": "+4h 20m", "status": "Critical Delay", "rerouted": False, "temp": "20.4°C", "humidity": "46% RH", "progress": 0.38},
    {"id": "SHP-9044-KR", "mode": "AIR", "cargo": "GDDR7 32Gbps IC Reels", "carrier": "Korean Air Tech", "from": "ICN", "to": "SZX", "altFrom": "NRT", "sku": "KRY-G7-32G", "etaVariance": "+2h 35m", "status": "Delayed", "rerouted": False, "temp": "17.8°C", "humidity": "38% RH", "progress": 0.52},
    {"id": "SHP-9045-DE", "mode": "AIR", "cargo": "Vapor-Chamber Coldplates", "carrier": "Lufthansa Cargo", "from": "MUC", "to": "AUS", "altFrom": "MUC", "sku": "KRY-VC-5090", "etaVariance": "+0h 10m", "status": "On Schedule", "rerouted": False, "temp": "18.2°C", "humidity": "40% RH", "progress": 0.84},
    {"id": "SHP-9046-JP", "mode": "AIR", "cargo": "DDR5-8000 A-Die Kits", "carrier": "ANA Cargo Tech", "from": "NRT", "to": "LAX", "altFrom": "NRT", "sku": "KRY-DDR5-8K", "etaVariance": "+0h 18m", "status": "On Schedule", "rerouted": False, "temp": "20.0°C", "humidity": "42% RH", "progress": 0.66},
    {"id": "SHP-9047-TW", "mode": "SEA", "cargo": "CoWoS-L Interposer Wafers", "carrier": "Evergreen Tech Line", "from": "TPE", "to": "RTM", "altFrom": "SIN", "sku": "KRY-CWOS-L", "etaVariance": "+3h 15m", "status": "Critical Delay", "rerouted": False, "temp": "19.8°C", "humidity": "37% RH", "progress": 0.49},
    {"id": "SHP-9048-US", "mode": "AIR", "cargo": "Core Ultra 9 285K Lot", "carrier": "FedEx Priority", "from": "PEN", "to": "AUS", "altFrom": "PEN", "sku": "KRY-U9-285K", "etaVariance": "+0h 05m", "status": "On Schedule", "rerouted": False, "temp": "19.5°C", "humidity": "40% RH", "progress": 0.89},
    {"id": "SHP-9049-KR", "mode": "SEA", "cargo": "PCIe 5.0 4TB NVMe Lot", "carrier": "HMM Autonomous", "from": "ICN", "to": "LAX", "altFrom": "NRT", "sku": "KRY-NVME-4T", "etaVariance": "+1h 45m", "status": "Delayed", "rerouted": False, "temp": "20.1°C", "humidity": "43% RH", "progress": 0.34},
    {"id": "SHP-9050-CN", "mode": "SEA", "cargo": "X870E Workstation Boards", "carrier": "COSCO Precision", "from": "SZX", "to": "MUC", "altFrom": "SIN", "sku": "KRY-X870-E", "etaVariance": "+0h 22m", "status": "On Schedule", "rerouted": False, "temp": "20.7°C", "humidity": "44% RH", "progress": 0.61},
]

SEED_SUPPLIERS: list[dict[str, Any]] = [
    {"id": "SUP-01", "name": "TSMC Foundry Corp", "region": "Hsinchu, TW", "tier": "Tier-1 Foundry", "otd": 98.9, "otdTrend6m": [98.4, 98.6, 98.7, 98.6, 98.8, 98.9], "defectPpm": 42, "ltVariance": "+0.8d", "activePOs": 18},
    {"id": "SUP-02", "name": "Foxconn Precision PCG", "region": "Shenzhen, CN", "tier": "Tier-1 Assembly", "otd": 94.2, "otdTrend6m": [96.1, 95.8, 95.4, 94.9, 94.5, 94.2], "defectPpm": 118, "ltVariance": "+1.6d", "activePOs": 21},
    {"id": "SUP-03", "name": "SK hynix Semiconductor", "region": "Suwon, KR", "tier": "Tier-1 Memory", "otd": 92.6, "otdTrend6m": [95.4, 94.9, 94.2, 93.6, 93.1, 92.6], "defectPpm": 164, "ltVariance": "+2.4d", "activePOs": 14},
    {"id": "SUP-04", "name": "Micron Memory Group", "region": "Taichung, TW", "tier": "Tier-1 Memory", "otd": 95.8, "otdTrend6m": [95.1, 95.2, 95.5, 95.4, 95.6, 95.8], "defectPpm": 88, "ltVariance": "+0.9d", "activePOs": 11},
    {"id": "SUP-05", "name": "ASE OSAT Packaging", "region": "Penang, MY", "tier": "Tier-1 OSAT", "otd": 96.4, "otdTrend6m": [95.8, 96.0, 96.1, 96.2, 96.3, 96.4], "defectPpm": 91, "ltVariance": "+0.6d", "activePOs": 10},
    {"id": "SUP-06", "name": "Seasonic Power Labs", "region": "Taipei, TW", "tier": "Tier-1 Power", "otd": 97.4, "otdTrend6m": [96.9, 97.0, 97.2, 97.1, 97.3, 97.4], "defectPpm": 68, "ltVariance": "+0.5d", "activePOs": 9},
    {"id": "SUP-07", "name": "CoolIT Thermal Systems", "region": "Munich, DE", "tier": "Tier-2 Thermal", "otd": 96.8, "otdTrend6m": [97.4, 97.2, 97.1, 97.0, 96.9, 96.8], "defectPpm": 79, "ltVariance": "+0.7d", "activePOs": 13},
    {"id": "SUP-08", "name": "Delta Electronics", "region": "Suzhou, CN", "tier": "Tier-1 Boards", "otd": 95.1, "otdTrend6m": [95.9, 95.7, 95.5, 95.4, 95.2, 95.1], "defectPpm": 106, "ltVariance": "+1.1d", "activePOs": 12},
]

METRICS_SERIES: dict[str, dict[str, list[dict[str, Any]]]] = {
    "A": {
        "24H": [{"label": "00:00", "volume": 420, "safety": 350, "savings": 24.2}, {"label": "04:00", "volume": 390, "safety": 350, "savings": 28.4}, {"label": "08:00", "volume": 580, "safety": 350, "savings": 34.8}, {"label": "12:00", "volume": 740, "safety": 350, "savings": 42.1}, {"label": "16:00", "volume": 650, "safety": 350, "savings": 48.6}, {"label": "20:00", "volume": 520, "safety": 350, "savings": 54.0}],
        "7D": [{"label": "MON", "volume": 1920, "safety": 1450, "savings": 128.4}, {"label": "TUE", "volume": 2240, "safety": 1450, "savings": 156.8}, {"label": "WED", "volume": 2010, "safety": 1450, "savings": 174.2}, {"label": "THU", "volume": 2680, "safety": 1450, "savings": 212.5}, {"label": "FRI", "volume": 2450, "safety": 1450, "savings": 238.1}, {"label": "SAT", "volume": 1710, "safety": 1450, "savings": 254.6}, {"label": "SUN", "volume": 1890, "safety": 1450, "savings": 271.9}],
        "30D": [{"label": "W1", "volume": 7620, "safety": 5900, "savings": 440.0}, {"label": "W2", "volume": 8490, "safety": 5900, "savings": 568.4}, {"label": "W3", "volume": 8150, "safety": 5900, "savings": 674.2}, {"label": "W4", "volume": 9520, "safety": 5900, "savings": 812.8}, {"label": "W5", "volume": 8940, "safety": 5900, "savings": 916.5}, {"label": "W6", "volume": 9880, "safety": 5900, "savings": 1024.2}],
    },
    "B": {
        "24H": [{"label": "00:00", "volume": 510, "safety": 400, "savings": 31.0}, {"label": "04:00", "volume": 470, "safety": 400, "savings": 36.2}, {"label": "08:00", "volume": 640, "safety": 400, "savings": 45.4}, {"label": "12:00", "volume": 810, "safety": 400, "savings": 54.8}, {"label": "16:00", "volume": 720, "safety": 400, "savings": 62.1}, {"label": "20:00", "volume": 610, "safety": 400, "savings": 68.5}],
        "7D": [{"label": "MON", "volume": 2150, "safety": 1600, "savings": 142.0}, {"label": "TUE", "volume": 2490, "safety": 1600, "savings": 178.4}, {"label": "WED", "volume": 2320, "safety": 1600, "savings": 196.2}, {"label": "THU", "volume": 2890, "safety": 1600, "savings": 238.5}, {"label": "FRI", "volume": 2640, "safety": 1600, "savings": 262.0}, {"label": "SAT", "volume": 1980, "safety": 1600, "savings": 281.4}, {"label": "SUN", "volume": 2110, "safety": 1600, "savings": 298.8}],
        "30D": [{"label": "W1", "volume": 8220, "safety": 6200, "savings": 492.0}, {"label": "W2", "volume": 9010, "safety": 6200, "savings": 612.4}, {"label": "W3", "volume": 8740, "safety": 6200, "savings": 728.0}, {"label": "W4", "volume": 10240, "safety": 6200, "savings": 884.6}, {"label": "W5", "volume": 9680, "safety": 6200, "savings": 992.2}, {"label": "W6", "volume": 10520, "safety": 6200, "savings": 1110.5}],
    },
    "C": {
        "24H": [{"label": "00:00", "volume": 360, "safety": 310, "savings": 19.4}, {"label": "04:00", "volume": 340, "safety": 310, "savings": 23.1}, {"label": "08:00", "volume": 490, "safety": 310, "savings": 29.8}, {"label": "12:00", "volume": 620, "safety": 310, "savings": 35.6}, {"label": "16:00", "volume": 570, "safety": 310, "savings": 41.2}, {"label": "20:00", "volume": 440, "safety": 310, "savings": 45.9}],
        "7D": [{"label": "MON", "volume": 1640, "safety": 1280, "savings": 104.2}, {"label": "TUE", "volume": 1890, "safety": 1280, "savings": 126.8}, {"label": "WED", "volume": 1750, "safety": 1280, "savings": 141.0}, {"label": "THU", "volume": 2210, "safety": 1280, "savings": 169.4}, {"label": "FRI", "volume": 2040, "safety": 1280, "savings": 188.2}, {"label": "SAT", "volume": 1490, "safety": 1280, "savings": 202.5}, {"label": "SUN", "volume": 1620, "safety": 1280, "savings": 215.7}],
        "30D": [{"label": "W1", "volume": 6420, "safety": 5100, "savings": 382.0}, {"label": "W2", "volume": 7180, "safety": 5100, "savings": 468.4}, {"label": "W3", "volume": 6890, "safety": 5100, "savings": 554.2}, {"label": "W4", "volume": 8040, "safety": 5100, "savings": 668.8}, {"label": "W5", "volume": 7620, "safety": 5100, "savings": 749.5}, {"label": "W6", "volume": 8310, "safety": 5100, "savings": 828.2}],
    },
}


class KryonStore:
    """Thread-safe persistent redb store with optimistic locking & idempotency caching."""

    def __init__(self, db_path: Path = DB_PATH) -> None:
        self._lock = threading.RLock()
        self.started_at = time.time()
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.db = redb.Database.create(str(self.db_path))
        self._audit_seq = 0
        self._idem_seq = 0
        self._data_seq = 1
        self._last_event_scope = "all"
        self._last_tick_ts = 0.0
        self._last_tick_payload: dict[str, Any] | None = None
        self.defect_ppm_by_supplier: dict[str, float] = {}
        self._init_and_seed_once()

    def _bump_seq(self, scope: str = "all") -> int:
        self._data_seq += 1
        self._last_event_scope = scope
        return self._data_seq

    def get_sync_status(self) -> dict[str, Any]:
        with self._lock:
            return {
                "seq": self._data_seq,
                "scope": self._last_event_scope,
                "ts": utc_now_str(),
            }

    def _seed_users_if_empty(self, t_users: redb.Table) -> None:
        if t_users.first() is not None:
            return
        for u in SEED_USERS:
            username = u["username"].strip().lower()
            salt, pw_hash = hash_password(u["password"])
            t_users.insert(
                username,
                _enc(
                    {
                        "username": username,
                        "salt": salt,
                        "passwordHash": pw_hash,
                        "operator": u["operator"],
                    }
                ),
            )

    def _migrate_plaintext_if_needed(self) -> None:
        """If legacy unencrypted records exist, rewrite into a fresh encrypted redb file so zero plaintext pages remain."""
        all_defs = (
            ("ledger", TBL_LEDGER),
            ("shipments", TBL_SHIPMENTS),
            ("suppliers", TBL_SUPPLIERS),
            ("hubs", TBL_HUBS),
            ("metrics", TBL_METRICS),
            ("audit_log", TBL_AUDIT_LOG),
            ("idempotency", TBL_IDEMPOTENCY),
            ("sessions", TBL_SESSIONS),
            ("alerts_meta", TBL_ALERTS_META),
            ("users", TBL_USERS),
        )
        needs_rewrite = False
        unreadable = False
        snapshot: dict[str, list[tuple[str, Any]]] = {}

        try:
            with self.db.begin_read() as rtx:
                for name, dfn in all_defs:
                    tbl = rtx.open_table(dfn)
                    rows: list[tuple[str, Any]] = []
                    for k, raw in tbl.range():
                        raw_bytes = bytes(raw)
                        if not raw_bytes.startswith(ENC_MAGIC):
                            needs_rewrite = True
                        rows.append((k, _dec(raw_bytes)))
                    snapshot[name] = rows
        except (InvalidTag, Exception) as exc:
            # Table missing on older DB -> let _init_and_seed_once create it; key mismatch/corruption -> recreate cleanly.
            if isinstance(exc, (InvalidTag, ValueError)):
                print(
                    f"[KryonStore] WARNING: Existing redb at {self.db_path} could not be decrypted "
                    f"with current key ({type(exc).__name__}); recreating cleanly from seed.",
                    flush=True,
                )
                unreadable = True
                needs_rewrite = False
            else:
                # Some tables may not exist yet in an older redb file; create them first then recheck.
                with self.db.begin_write() as tx:
                    for _, dfn in all_defs:
                        tx.open_table(dfn)
                try:
                    with self.db.begin_read() as rtx:
                        for name, dfn in all_defs:
                            tbl = rtx.open_table(dfn)
                            rows = []
                            for k, raw in tbl.range():
                                raw_bytes = bytes(raw)
                                if not raw_bytes.startswith(ENC_MAGIC):
                                    needs_rewrite = True
                                rows.append((k, _dec(raw_bytes)))
                            snapshot[name] = rows
                except Exception as exc2:
                    print(
                        f"[KryonStore] WARNING: Recreating unreadable redb ({type(exc2).__name__}).",
                        flush=True,
                    )
                    unreadable = True
                    needs_rewrite = False

        if not unreadable and not needs_rewrite:
            return

        # Release handle and recreate fresh encrypted database file so zero old plaintext bytes stay in freelist pages.
        del self.db
        try:
            if self.db_path.exists():
                self.db_path.unlink()
        except OSError:
            pass
        self.db = redb.Database.create(str(self.db_path))

        if needs_rewrite and not unreadable:
            print(
                f"[KryonStore] Migrated legacy plaintext redb at {self.db_path} to AES-256-GCM encryption at rest.",
                flush=True,
            )
            with self.db.begin_write() as tx:
                for name, dfn in all_defs:
                    tbl = tx.open_table(dfn)
                    for k, obj in snapshot.get(name, []):
                        tbl.insert(k, _enc(obj))

    def _init_and_seed_once(self) -> None:
        with self._lock:
            self._migrate_plaintext_if_needed()
            with self.db.begin_write() as tx:
                t_ledger = tx.open_table(TBL_LEDGER)
                t_ship = tx.open_table(TBL_SHIPMENTS)
                t_sup = tx.open_table(TBL_SUPPLIERS)
                t_hub = tx.open_table(TBL_HUBS)
                t_met = tx.open_table(TBL_METRICS)
                t_aud = tx.open_table(TBL_AUDIT_LOG)
                t_idem = tx.open_table(TBL_IDEMPOTENCY)
                tx.open_table(TBL_SESSIONS)
                t_alerts = tx.open_table(TBL_ALERTS_META)
                t_users = tx.open_table(TBL_USERS)

                # Seed once only if ledger table is empty.
                if t_ledger.first() is None:
                    for item in SEED_LEDGER:
                        t_ledger.insert(item["id"], _enc(item))
                    for shp in SEED_SHIPMENTS:
                        t_ship.insert(shp["id"], _enc(shp))
                    for sup in SEED_SUPPLIERS:
                        t_sup.insert(sup["id"], _enc(sup))
                    for hub in SEED_HUBS:
                        t_hub.insert(hub["id"], _enc(hub))
                    t_met.insert("current", _enc(METRICS_SERIES))
                    if len(t_aud) == 0:
                        self._append_audit(
                            t_aud,
                            "PO",
                            "KRY-5090-FE",
                            "STAGE_DRAFT",
                            "Automated expedite draft staged (180 units) due to CoWoS bottleneck.",
                            actor="SYS-AUTO",
                        )
                        self._append_audit(
                            t_aud,
                            "LOGISTICS",
                            "SHP-9043-PC",
                            "DELAY_FLAG",
                            "Rotterdam crane delay detected (+4h 20m ETA variance).",
                            actor="SYS-FEED",
                        )

                self._seed_users_if_empty(t_users)

                if t_alerts.get("state") is None:
                    t_alerts.insert("state", _enc({"ackedAlerts": [], "snoozedAlerts": {}}))
                if t_alerts.get("events") is None:
                    t_alerts.insert("events", _enc(SEED_DECISION_FEED))

                last_aud = t_aud.last()
                if last_aud is not None:
                    try:
                        self._audit_seq = int(last_aud[0])
                    except ValueError:
                        self._audit_seq = len(t_aud)

                max_idem_seq = 0
                for _, raw in t_idem.range():
                    rec = _dec(raw)
                    seq = int(rec.get("seq", 0))
                    if seq > max_idem_seq:
                        max_idem_seq = seq
                self._idem_seq = max_idem_seq

                self.defect_ppm_by_supplier = {}
                for _, raw in t_sup.range():
                    sup = _dec(raw)
                    self.defect_ppm_by_supplier[sup["name"]] = float(sup["defectPpm"])

    def _append_audit(
        self,
        t_aud: redb.Table,
        category: str,
        entity_id: str,
        action: str,
        detail: str,
        actor: str = "OP-04",
    ) -> None:
        self._audit_seq += 1
        key = f"{self._audit_seq:012d}"
        entry = {
            "id": self._audit_seq,
            "ts": utc_now_str(),
            "category": category,
            "entityId": entity_id,
            "action": action,
            "detail": detail,
            "actor": actor,
        }
        t_aud.insert(key, _enc(entry))
        while len(t_aud) > MAX_AUDIT_LOG:
            if t_aud.pop_first() is None:
                break

    def reset_db(self) -> dict[str, Any]:
        """Clear and re-seed all tables cleanly (preserving encrypted users & seeded accounts)."""
        with self._lock:
            with self.db.begin_write() as tx:
                for dfn in (
                    TBL_LEDGER,
                    TBL_SHIPMENTS,
                    TBL_SUPPLIERS,
                    TBL_HUBS,
                    TBL_METRICS,
                    TBL_AUDIT_LOG,
                    TBL_IDEMPOTENCY,
                    TBL_ALERTS_META,
                    TBL_USERS,
                ):
                    tx.delete_table(dfn)
                t_ledger = tx.open_table(TBL_LEDGER)
                t_ship = tx.open_table(TBL_SHIPMENTS)
                t_sup = tx.open_table(TBL_SUPPLIERS)
                t_hub = tx.open_table(TBL_HUBS)
                t_met = tx.open_table(TBL_METRICS)
                tx.open_table(TBL_AUDIT_LOG)
                tx.open_table(TBL_IDEMPOTENCY)
                t_alerts = tx.open_table(TBL_ALERTS_META)
                t_users = tx.open_table(TBL_USERS)

                for item in SEED_LEDGER:
                    t_ledger.insert(item["id"], _enc(item))
                for shp in SEED_SHIPMENTS:
                    t_ship.insert(shp["id"], _enc(shp))
                for sup in SEED_SUPPLIERS:
                    t_sup.insert(sup["id"], _enc(sup))
                for hub in SEED_HUBS:
                    t_hub.insert(hub["id"], _enc(hub))
                t_met.insert("current", _enc(METRICS_SERIES))
                t_alerts.insert("state", _enc({"ackedAlerts": [], "snoozedAlerts": {}}))
                t_alerts.insert("events", _enc(SEED_DECISION_FEED))
                self._seed_users_if_empty(t_users)

            self._audit_seq = 0
            self._idem_seq = 0
            self.defect_ppm_by_supplier = {s["name"]: float(s["defectPpm"]) for s in SEED_SUPPLIERS}
            with self.db.begin_write() as tx:
                t_aud = tx.open_table(TBL_AUDIT_LOG)
                self._append_audit(
                    t_aud,
                    "PO",
                    "KRY-5090-FE",
                    "STAGE_DRAFT",
                    "Automated expedite draft staged (180 units) due to CoWoS bottleneck.",
                    actor="SYS-AUTO",
                )
            self._bump_seq("all")
            return {"reset": True, "skus": len(SEED_LEDGER), "shipments": len(SEED_SHIPMENTS)}

    def register_user(
        self,
        username: str,
        password: str,
        full_name: str = "",
        role_title: str = "",
    ) -> dict[str, Any]:
        """Register a new L2-OPERATOR account into the encrypted users table."""
        norm_user = str(username or "").strip().lower()
        if not re.fullmatch(r"[a-z0-9@._-]{3,64}", norm_user):
            raise ValidationError(
                "Username must be 3–64 characters using letters, numbers, @, ., _, or -."
            )
        pw = str(password or "")
        if len(pw) < 8:
            raise ValidationError("Password must be at least 8 characters")
        display_name = str(full_name or "").strip()
        if not display_name:
            display_name = norm_user.split("@")[0].replace(".", " ").replace("_", " ").title()
        safe_title = str(role_title or "").strip()

        with self._lock:
            with self.db.begin_write() as tx:
                t_users = tx.open_table(TBL_USERS)
                if t_users.get(norm_user) is not None:
                    raise ConflictError("An account with this username already exists")

                op_id = f"OP-{10 + (len(t_users) % 89):02d}"
                operator: dict[str, Any] = {
                    "id": op_id,
                    "name": display_name,
                    "email": norm_user,
                    "clearance": "L2-OPERATOR",
                    "maxApprovalUsd": 250000,
                }
                if safe_title:
                    operator["roleTitle"] = safe_title

                salt, pw_hash = hash_password(pw)
                t_users.insert(
                    norm_user,
                    _enc(
                        {
                            "username": norm_user,
                            "salt": salt,
                            "passwordHash": pw_hash,
                            "operator": operator,
                        }
                    ),
                )
                t_aud = tx.open_table(TBL_AUDIT_LOG)
                self._append_audit(
                    t_aud,
                    "AUTH",
                    op_id,
                    "REGISTER",
                    f"New L2-OPERATOR account registered: {display_name} ({norm_user}).",
                    actor=op_id,
                )
            self._bump_seq("audit")
            return operator

    def verify_credentials(self, username: str, password: str) -> dict[str, Any] | None:
        """Constant-time salted PBKDF2-HMAC-SHA256 credential verification against encrypted users table."""
        lookup = username.strip().lower()
        if not lookup or not password:
            return None
        with self._lock:
            with self.db.begin_read() as rtx:
                t_users = rtx.open_table(TBL_USERS)
                raw = t_users.get(lookup)
                if raw is None:
                    # Constant-work dummy hash prevents trivial username timing enumeration.
                    hash_password(password, "00" * 16)
                    return None
                rec = _dec(raw)
        salt = str(rec.get("salt", ""))
        pw_hash = str(rec.get("passwordHash", ""))
        if not verify_password(password, salt, pw_hash):
            return None
        # Never return salt or passwordHash.
        return dict(rec.get("operator", {}))

    def create_session(self, operator: dict[str, Any], log_audit: bool = False) -> dict[str, Any]:
        token = f"kry_{secrets.token_urlsafe(32)}"
        session = {
            "token": token,
            "operator": operator,
            "createdAt": int(time.time() * 1000),
        }
        with self._lock:
            with self.db.begin_write() as tx:
                t_ses = tx.open_table(TBL_SESSIONS)
                t_ses.insert(token, _enc(session))
                if log_audit:
                    t_aud = tx.open_table(TBL_AUDIT_LOG)
                    self._append_audit(
                        t_aud,
                        "AUTH",
                        str(operator.get("id", "OP")),
                        "SIGN_IN",
                        f"Operator {operator.get('name', 'unknown')} signed in ({operator.get('clearance', '')}).",
                        actor=str(operator.get("id", "OP")),
                    )
            if log_audit:
                self._bump_seq("audit")
        return {"token": token, "operator": operator}

    def get_session(self, token: str | None) -> dict[str, Any] | None:
        if not token:
            return None
        with self._lock:
            with self.db.begin_read() as rtx:
                t_ses = rtx.open_table(TBL_SESSIONS)
                raw = t_ses.get(token)
                return _dec(raw) if raw is not None else None

    def delete_session(self, token: str | None) -> bool:
        if not token:
            return False
        with self._lock:
            with self.db.begin_write() as tx:
                t_ses = tx.open_table(TBL_SESSIONS)
                existed = t_ses.get(token) is not None
                if existed:
                    t_ses.remove(token)
                return existed

    def _prune_snoozes(self, raw_map: dict[str, Any] | None) -> dict[str, int]:
        if not isinstance(raw_map, dict):
            return {}
        now_ms = int(time.time() * 1000)
        return {
            str(k): int(v)
            for k, v in raw_map.items()
            if isinstance(v, (int, float)) and int(v) > now_ms
        }

    def get_alerts_state(self) -> dict[str, Any]:
        with self._lock:
            with self.db.begin_read() as rtx:
                t_alerts = rtx.open_table(TBL_ALERTS_META)
                raw_state = t_alerts.get("state")
                raw_events = t_alerts.get("events")
                state = _dec(raw_state) if raw_state is not None else {}
                events = _dec(raw_events) if raw_events is not None else []
        return {
            "ackedAlerts": list(state.get("ackedAlerts") or [])[-100:],
            "snoozedAlerts": self._prune_snoozes(state.get("snoozedAlerts")),
            "decisionFeed": list(events)[:MAX_DECISION_FEED],
        }

    def ack_alert(self, alert_id: str) -> dict[str, Any]:
        if not alert_id:
            raise ValidationError("alert id is required.")
        with self._lock:
            with self.db.begin_write() as tx:
                t_alerts = tx.open_table(TBL_ALERTS_META)
                raw = t_alerts.get("state")
                state = _dec(raw) if raw is not None else {"ackedAlerts": [], "snoozedAlerts": {}}
                acked = list(state.get("ackedAlerts") or [])
                if alert_id not in acked:
                    acked.append(alert_id)
                state["ackedAlerts"] = acked[-100:]
                state["snoozedAlerts"] = self._prune_snoozes(state.get("snoozedAlerts"))
                t_alerts.insert("state", _enc(state))
            self._bump_seq("alerts")
        return self.get_alerts_state()

    def snooze_alert(self, alert_id: str, duration_ms: int = 3_600_000) -> dict[str, Any]:
        if not alert_id:
            raise ValidationError("alert id is required.")
        safe_dur = max(60_000, min(86_400_000 * 7, int(duration_ms)))
        until_ms = int(time.time() * 1000) + safe_dur
        with self._lock:
            with self.db.begin_write() as tx:
                t_alerts = tx.open_table(TBL_ALERTS_META)
                raw = t_alerts.get("state")
                state = _dec(raw) if raw is not None else {"ackedAlerts": [], "snoozedAlerts": {}}
                snoozed = self._prune_snoozes(state.get("snoozedAlerts"))
                snoozed[alert_id] = until_ms
                state["snoozedAlerts"] = snoozed
                t_alerts.insert("state", _enc(state))
            self._bump_seq("alerts")
        return self.get_alerts_state()

    def clear_dismissed_alerts(self) -> dict[str, Any]:
        with self._lock:
            with self.db.begin_write() as tx:
                t_alerts = tx.open_table(TBL_ALERTS_META)
                t_alerts.insert("state", _enc({"ackedAlerts": [], "snoozedAlerts": {}}))
            self._bump_seq("alerts")
        return self.get_alerts_state()

    def push_decision_event(self, sku: str, severity: str, message: str) -> dict[str, Any]:
        now_ms = int(time.time() * 1000)
        ts = utc_now_str()
        with self._lock:
            with self.db.begin_write() as tx:
                t_alerts = tx.open_table(TBL_ALERTS_META)
                raw = t_alerts.get("events")
                events = list(_dec(raw)) if raw is not None else []
                dup_idx = next(
                    (
                        idx
                        for idx, ev in enumerate(events)
                        if ev.get("sku") == sku and (now_ms - int(ev.get("lastTsMs", 0))) < int(DEDUPE_WINDOW_S * 1000)
                    ),
                    -1,
                )
                if dup_idx != -1:
                    ev = dict(events[dup_idx])
                    ev["ts"] = ts
                    ev["lastTsMs"] = now_ms
                    ev["severity"] = severity
                    ev["message"] = message
                    ev["count"] = int(ev.get("count", 1)) + 1
                    events[dup_idx] = ev
                else:
                    events.insert(
                        0,
                        {
                            "id": now_ms,
                            "ts": ts,
                            "lastTsMs": now_ms,
                            "sku": sku,
                            "severity": severity,
                            "message": message,
                            "count": 1,
                        },
                    )
                t_alerts.insert("events", _enc(events[:MAX_DECISION_FEED]))
            self._bump_seq("alerts")
        return self.get_alerts_state()

    def apply_undo(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Persist an Undo rollback directly in redb and log it in audit_log."""
        kind = str(payload.get("kind", "")).strip()
        label = str(payload.get("label", kind)).strip()
        with self._lock:
            with self.db.begin_write() as tx:
                t_ledger = tx.open_table(TBL_LEDGER)
                t_ship = tx.open_table(TBL_SHIPMENTS)
                t_aud = tx.open_table(TBL_AUDIT_LOG)

                if kind == "reroute":
                    shp_id = str(payload.get("shipmentId", "")).strip()
                    raw = t_ship.get(shp_id)
                    if raw is None:
                        raise NotFoundError(f"Shipment {shp_id} not found")
                    shp = _dec(raw)
                    shp["rerouted"] = bool(payload.get("prevRerouted", False))
                    shp["status"] = str(payload.get("prevStatus", "Critical Delay"))
                    shp["etaVariance"] = str(payload.get("prevEtaVariance", "+0h 00m"))
                    t_ship.insert(shp_id, _enc(shp))
                    self._append_audit(t_aud, "LOGISTICS", shp_id, "UNDO_REROUTE", f"Reverted: {label}")
                    self._bump_seq("shipments")
                    return {"ok": True, "kind": kind, "shipment": shp}

                if kind == "bulk_action":
                    items = payload.get("items") or []
                    for entry in items:
                        sku_id = str(entry.get("skuId", ""))
                        raw = t_ledger.get(sku_id)
                        if raw is None:
                            continue
                        item = _dec(raw)
                        item["status"] = entry.get("prevStatus", item["status"])
                        if "prevPoLifecycle" in entry:
                            item["poLifecycle"] = entry.get("prevPoLifecycle")
                        if "prevPoId" in entry:
                            item["poId"] = entry.get("prevPoId")
                        item["version"] = int(item.get("version", 1)) + 1
                        t_ledger.insert(sku_id, _enc(item))
                    self._append_audit(t_aud, "PO", f"BULK ({len(items)})", "UNDO_BULK", f"Reverted: {label}")
                    self._bump_seq("ledger")
                    return {"ok": True, "kind": kind, "count": len(items)}

                sku_id = str(payload.get("skuId", "")).strip()
                if not sku_id:
                    raise ValidationError("skuId is required for undo.")
                raw = t_ledger.get(sku_id)
                if raw is None:
                    raise NotFoundError(f"SKU {sku_id} not found")
                item = _dec(raw)

                if kind in ("sku_action", "po_stage"):
                    if "prevStatus" in payload:
                        item["status"] = payload["prevStatus"]
                    if "prevBatchQty" in payload and payload["prevBatchQty"] is not None:
                        item["batchQty"] = int(payload["prevBatchQty"])
                    if "prevPoLifecycle" in payload:
                        item["poLifecycle"] = payload["prevPoLifecycle"]
                    if "prevPoId" in payload:
                        item["poId"] = payload["prevPoId"]
                    if "prevL4Reason" in payload:
                        item["l4Reason"] = payload["prevL4Reason"]
                    if "prevStock" in payload and payload["prevStock"] is not None:
                        item["stock"] = int(payload["prevStock"])
                    if "prevGrnReceivedPoId" in payload:
                        item["grnReceivedPoId"] = payload["prevGrnReceivedPoId"]
                    if isinstance(payload.get("prevAuditHistory"), list):
                        item["auditHistory"] = payload["prevAuditHistory"][:25]
                elif kind == "split_pct":
                    item["backupSplitPct"] = max(0, min(50, int(payload.get("prevSplitPct", 0))))
                elif kind == "adjust_stock":
                    item["stock"] = max(0, int(payload.get("prevStock", item["stock"])))
                    if "prevStatus" in payload:
                        item["status"] = payload["prevStatus"]
                    if "prevRiskScore" in payload:
                        item["riskScore"] = int(payload["prevRiskScore"])
                    if isinstance(payload.get("prevAuditHistory"), list):
                        item["auditHistory"] = payload["prevAuditHistory"][:25]
                elif kind == "policy_commit":
                    item["reorderPoint"] = max(1, int(payload.get("prevReorderPoint", item["reorderPoint"])))
                    item["batchQty"] = max(1, int(payload.get("prevBatchQty", item["batchQty"])))
                else:
                    raise ValidationError(f"Unsupported undo kind '{kind}'.")

                item["version"] = int(item.get("version", 1)) + 1
                t_ledger.insert(sku_id, _enc(item))
                self._append_audit(t_aud, "OVERRIDE", sku_id, "UNDO", f"Reverted: {label}")
            self._bump_seq("ledger")
            return {"ok": True, "kind": kind, "item": item}

    def get_cached_response(self, key: str | None) -> tuple[int, dict[str, Any]] | None:
        if not key:
            return None
        with self._lock:
            with self.db.begin_read() as rtx:
                t_idem = rtx.open_table(TBL_IDEMPOTENCY)
                raw = t_idem.get(key)
                if raw is None:
                    return None
                rec = _dec(raw)
                return (int(rec.get("status", 200)), rec.get("body", {}))

    def set_cached_response(self, key: str | None, status: int, body: dict[str, Any]) -> None:
        if not key:
            return
        with self._lock:
            with self.db.begin_write() as tx:
                t_idem = tx.open_table(TBL_IDEMPOTENCY)
                self._idem_seq += 1
                rec = {"seq": self._idem_seq, "status": int(status), "body": body}
                t_idem.insert(key, _enc(rec))
                if len(t_idem) > MAX_IDEMPOTENCY:
                    # Drop the oldest entries by seq to stay strictly bounded.
                    entries: list[tuple[int, str]] = []
                    for k, raw in t_idem.range():
                        entries.append((int(_dec(raw).get("seq", 0)), k))
                    entries.sort()
                    to_drop = len(entries) - MAX_IDEMPOTENCY
                    for _, old_k in entries[:to_drop]:
                        t_idem.remove(old_k)

    def get_ledger(self) -> list[dict[str, Any]]:
        with self._lock:
            with self.db.begin_read() as rtx:
                t_ledger = rtx.open_table(TBL_LEDGER)
                items = [_dec(raw) for _, raw in t_ledger.range()]
        items.sort(key=lambda i: (-int(i.get("riskScore", 0)), str(i.get("id", ""))))
        return items

    def get_sku(self, sku_id: str) -> dict[str, Any] | None:
        with self._lock:
            with self.db.begin_read() as rtx:
                t_ledger = rtx.open_table(TBL_LEDGER)
                raw = t_ledger.get(sku_id)
                return _dec(raw) if raw is not None else None

    def get_routes(self) -> dict[str, Any]:
        with self._lock:
            with self.db.begin_read() as rtx:
                t_hub = rtx.open_table(TBL_HUBS)
                t_ship = rtx.open_table(TBL_SHIPMENTS)
                hubs = [_dec(raw) for _, raw in t_hub.range()]
                shipments = [_dec(raw) for _, raw in t_ship.range()]
        disruptions = [h["id"] for h in hubs if h["status"] != "Nominal"]
        return {"hubs": hubs, "shipments": shipments, "disruptions": disruptions}

    def get_suppliers(self) -> list[dict[str, Any]]:
        with self._lock:
            with self.db.begin_read() as rtx:
                t_sup = rtx.open_table(TBL_SUPPLIERS)
                return [_dec(raw) for _, raw in t_sup.range()]

    def get_audit_log(self) -> list[dict[str, Any]]:
        with self._lock:
            with self.db.begin_read() as rtx:
                t_aud = rtx.open_table(TBL_AUDIT_LOG)
                return [_dec(raw) for _, raw in t_aud.range(reverse=True)]

    def get_metrics(self, shift: str = "A", rng: str = "7D") -> dict[str, Any]:
        with self._lock:
            with self.db.begin_read() as rtx:
                t_ledger = rtx.open_table(TBL_LEDGER)
                t_ship = rtx.open_table(TBL_SHIPMENTS)
                t_met = rtx.open_table(TBL_METRICS)
                ledger_items = [_dec(raw) for _, raw in t_ledger.range()]
                shipments = [_dec(raw) for _, raw in t_ship.range()]
                raw_met = t_met.get("current")
                met_series = _dec(raw_met) if raw_met is not None else METRICS_SERIES
        s_key = shift if shift in met_series else "A"
        r_key = rng if rng in met_series[s_key] else "7D"
        on_hand = sum(float(i["stock"]) * float(i["unitCost"]) for i in ledger_items)
        critical_count = sum(1 for i in ledger_items if i.get("status") == "Critical")
        pending_po_count = sum(
            1 for i in ledger_items if i.get("status") == "Pending Approval" or i.get("poLifecycle") == "PENDING_L4"
        )
        delayed_shipments = sum(
            1 for s in shipments if s.get("status") in ("Critical Delay", "Delayed", "Customs Hold")
        )
        excess_items: list[tuple[float, str]] = []
        for i in ledger_items:
            burn = i.get("burnRate14d") or []
            daily = max(0.25, (float(burn[0]) - float(burn[-1])) / (len(burn) - 1)) if len(burn) >= 2 else 6.0
            days_supply = float(i["stock"]) / daily
            if days_supply > 90 or float(i["stock"]) > float(i["reorderPoint"]) * 1.5:
                excess_items.append((float(i["stock"]) * float(i["unitCost"]), str(i["id"])))
        excess_items.sort(reverse=True)
        qtd_pool_map = {"A": 18.42, "B": 21.15, "C": 15.88}
        acc_map = {"A": "98.9%", "B": "99.1%", "C": "98.4%"}
        cycle_map = {"A": "16.2 hrs", "B": "14.8 hrs", "C": "19.1 hrs"}
        return {
            "shift": s_key,
            "range": r_key,
            "onHandValuation": round(on_hand, 2),
            "qtdPoolM": qtd_pool_map[s_key],
            "accuracyPct": acc_map[s_key],
            "cycleHrs": cycle_map[s_key],
            "criticalCount": critical_count,
            "pendingPoCount": pending_po_count,
            "delayedShipmentsCount": delayed_shipments,
            "excessCapitalTotal": round(sum(v for v, _ in excess_items), 2),
            "excessCapitalCount": len(excess_items),
            "topExcessSkuId": excess_items[0][1] if excess_items else None,
            "seq": self._data_seq,
            "series": met_series[s_key][r_key],
        }

    def create_order(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            raw_name = str(payload.get("name", "Custom Hardware SKU")).strip()
            if not raw_name:
                raise ValidationError("Component name is required.")
            try:
                stock = int(payload.get("stock", 40))
                reorder_pt = int(payload.get("reorderPoint", 120))
                safety_stock = int(payload.get("safetyStock", round(reorder_pt * 0.7)))
                batch_qty = int(payload.get("batchQty", 160))
                unit_cost = float(payload.get("unitCost", 499.0))
                lead_time_days = int(payload.get("leadTimeDays", 14))
                risk_score = int(payload.get("riskScore", 52))
                reliability = float(payload.get("reliability", 96.4))
            except (TypeError, ValueError) as exc:
                raise ValidationError("Invalid numeric field in requisition payload.") from exc
            if stock < 0:
                raise ValidationError("stock must be >= 0.")
            if reorder_pt <= 0 or batch_qty <= 0 or unit_cost <= 0:
                raise ValidationError("reorderPoint, batchQty, and unitCost must be > 0.")

            sku_id = str(payload.get("id") or f"KRY-{uuid.uuid4().hex[:4].upper()}-RQ").strip()
            if not sku_id:
                sku_id = f"KRY-{uuid.uuid4().hex[:4].upper()}-RQ"

            new_item: dict[str, Any] = {
                "id": sku_id,
                "name": raw_name,
                "category": str(payload.get("category", "GPU")),
                "supplier": str(payload.get("supplier", "Foxconn Precision PCG")),
                "origin": str(payload.get("origin", "Austin, US")),
                "shipFromHub": str(payload.get("shipFromHub", "AUS")),
                "stock": stock,
                "reorderPoint": reorder_pt,
                "safetyStock": max(0, safety_stock),
                "batchQty": batch_qty,
                "unitCost": unit_cost,
                "leadTimeDays": max(1, lead_time_days),
                "ltVariance": str(payload.get("ltVariance", "+0.6d")),
                "riskScore": max(0, min(99, risk_score)),
                "status": str(payload.get("status", "Pending Approval")),
                "reliability": max(0.0, min(100.0, reliability)),
                "burnRate14d": list(payload.get("burnRate14d") or [80] * 14),
                "rationale": str(payload.get("rationale", "Manual purchase requisition submitted for review.")),
                "version": 1,
                "poLifecycle": "PENDING_L4",
                "poId": generate_po_id(sku_id),
                "backupSplitPct": 0,
                "auditHistory": [{"ts": utc_now_str(), "msg": "Requisition submitted by OP-04."}],
            }
            with self.db.begin_write() as tx:
                t_ledger = tx.open_table(TBL_LEDGER)
                t_aud = tx.open_table(TBL_AUDIT_LOG)
                t_ledger.insert(sku_id, _enc(new_item))
                self._append_audit(
                    t_aud,
                    "PO",
                    sku_id,
                    "CREATE_REQ",
                    f"New requisition: {new_item['name']} ({new_item['batchQty']} u).",
                )
            self._bump_seq("ledger")
            return new_item

    def apply_order_action(
        self,
        sku_id: str,
        action: str,
        qty: int | None = None,
        stage: str | None = None,
        l4_reason: str | None = None,
        backup_split_pct: int | None = None,
        stock: int | None = None,
        delta: int | None = None,
        expected_version: int | None = None,
    ) -> dict[str, Any]:
        if action not in ALLOWED_ORDER_ACTIONS:
            raise ValidationError(f"Unsupported order action '{action}'.")
        with self._lock:
            with self.db.begin_write() as tx:
                t_ledger = tx.open_table(TBL_LEDGER)
                t_aud = tx.open_table(TBL_AUDIT_LOG)
                raw = t_ledger.get(sku_id)
                if raw is None:
                    raise NotFoundError(f"SKU {sku_id} not found")
                target = _dec(raw)
                current_ver = int(target.get("version", 1))
                if expected_version is not None and int(expected_version) != current_ver:
                    raise ConflictError(
                        f"Version mismatch for {sku_id}: expected {expected_version}, current {current_ver}"
                    )

                if qty is not None:
                    try:
                        next_qty = int(qty)
                    except (TypeError, ValueError) as exc:
                        raise ValidationError("qty must be an integer.") from exc
                    if next_qty <= 0:
                        raise ValidationError("qty must be > 0.")
                else:
                    next_qty = int(target["batchQty"])

                current_stage = str(target.get("poLifecycle") or "NONE")
                next_po_id = target.get("poId") or generate_po_id(sku_id)
                ts = utc_now_str()

                if action == "PO_STAGE":
                    if not stage or stage not in ALLOWED_PO_TRANSITIONS:
                        raise ValidationError(f"Invalid PO stage '{stage}'.")
                    if stage != current_stage:
                        allowed = ALLOWED_PO_TRANSITIONS.get(current_stage, frozenset())
                        if stage not in allowed:
                            raise ValidationError(
                                f"Illegal PO lifecycle transition for {sku_id}: {current_stage} -> {stage}."
                            )
                    target["poLifecycle"] = stage
                    target["poId"] = next_po_id
                    if stage == "GRN_RECEIVED" and current_stage == "IN_TRANSIT":
                        if target.get("grnReceivedPoId") != next_po_id:
                            prev_stock = int(target.get("stock", 0))
                            received_qty = max(0, int(target.get("batchQty", 0)))
                            next_stock = prev_stock + received_qty
                            target["stock"] = next_stock
                            target["grnReceivedPoId"] = next_po_id
                            burn = list(target.get("burnRate14d") or [])
                            if burn:
                                target["burnRate14d"] = burn[1:] + [next_stock]
                            health = _recalc_risk_and_status(target)
                            target["status"] = health
                            msg = (
                                f"{next_po_id} GRN RECEIVED (+{received_qty} u: "
                                f"{prev_stock} -> {next_stock} stock, status={health})."
                            )
                            self._append_audit(
                                t_aud,
                                "PO",
                                next_po_id,
                                "GRN_RECEIVED",
                                f"{sku_id} +{received_qty} u ({prev_stock} -> {next_stock} stock)",
                            )
                        else:
                            msg = f"{next_po_id} already received (stock unchanged)."
                            self._append_audit(t_aud, "PO", next_po_id, "PO_STAGE", f"{sku_id} -> {stage}")
                    else:
                        if stage == "MATCHED_3WAY":
                            target["status"] = _recalc_risk_and_status(target)
                        elif stage in ("IN_TRANSIT", "ISSUED"):
                            target["status"] = "In Transit"
                        elif stage == "PENDING_L4":
                            target["status"] = "Pending Approval"
                        msg = f"{next_po_id} advanced to {stage.replace('_', ' ')}."
                        self._append_audit(t_aud, "PO", next_po_id, "PO_STAGE", f"{sku_id} -> {stage}")
                elif action == "APPROVE_PO":
                    if current_stage in ("ISSUED", "IN_TRANSIT", "GRN_RECEIVED", "MATCHED_3WAY"):
                        raise ValidationError(
                            f"PO {next_po_id} for {sku_id} is already in stage {current_stage}."
                        )
                    batch_total = next_qty * float(target.get("unitCost", 0.0))
                    if batch_total >= 250_000.0 and not (l4_reason and str(l4_reason).strip()):
                        raise ValidationError(
                            f"L4 reason code is required for POs >= $250,000 ({sku_id}: ${batch_total:,.2f})."
                        )
                    target["batchQty"] = next_qty
                    target["status"] = "In Transit"
                    target["poLifecycle"] = "ISSUED"
                    target["poId"] = next_po_id
                    if l4_reason:
                        target["l4Reason"] = str(l4_reason).strip()
                    msg = f"{next_po_id} ISSUED ({next_qty} units)" + (
                        f" · L4: {target['l4Reason']}" if l4_reason else ""
                    )
                    self._append_audit(t_aud, "PO", sku_id, "APPROVE_PO", msg)
                elif action == "FLAG_AUDIT":
                    target["batchQty"] = next_qty
                    target["status"] = "Pending Approval"
                    target["poLifecycle"] = "PENDING_L4"
                    target["poId"] = next_po_id
                    msg = f"Flagged for L4 audit ({next_qty} units)"
                    self._append_audit(t_aud, "PO", sku_id, "FLAG_AUDIT", msg)
                elif action == "SPLIT_PO":
                    if backup_split_pct is None:
                        raise ValidationError("backupSplitPct is required for SPLIT_PO.")
                    try:
                        pct = int(backup_split_pct)
                    except (TypeError, ValueError) as exc:
                        raise ValidationError("backupSplitPct must be an integer.") from exc
                    if pct < 0 or pct > 50:
                        raise ValidationError("backupSplitPct must be between 0 and 50.")
                    target["backupSplitPct"] = pct
                    msg = f"Dual-source split set to {100 - pct}/{pct} (primary/backup)."
                    self._append_audit(t_aud, "OVERRIDE", sku_id, "DUAL_SOURCE_SPLIT", msg)
                elif action == "ADJUST_STOCK":
                    if stock is None and delta is None:
                        raise ValidationError("Either 'stock' or 'delta' is required for ADJUST_STOCK.")
                    prev_stock = int(target.get("stock", 0))
                    try:
                        if stock is not None:
                            next_stock = int(stock)
                        else:
                            next_stock = prev_stock + int(delta)  # type: ignore[arg-type]
                    except (TypeError, ValueError) as exc:
                        raise ValidationError("stock and delta must be integers.") from exc
                    if next_stock < 0:
                        raise ValidationError(
                            f"Resulting stock cannot be negative ({prev_stock} -> {next_stock})."
                        )
                    target["stock"] = next_stock
                    burn = list(target.get("burnRate14d") or [])
                    if burn:
                        target["burnRate14d"] = burn[1:] + [next_stock]
                    health = _recalc_risk_and_status(target)
                    if target.get("status") not in ("In Transit", "Pending Approval"):
                        target["status"] = health
                    diff = next_stock - prev_stock
                    sign = "+" if diff >= 0 else ""
                    msg = f"On-hand stock adjusted {prev_stock} -> {next_stock} ({sign}{diff} u)."
                    self._append_audit(t_aud, "OVERRIDE", sku_id, "ADJUST_STOCK", msg)
                else:  # OVERRIDE_QTY
                    target["batchQty"] = next_qty
                    msg = f"Batch qty overridden to {next_qty} units"
                    self._append_audit(t_aud, "OVERRIDE", sku_id, "OVERRIDE_QTY", msg)

                target["version"] = current_ver + 1
                hist = target.get("auditHistory") or []
                hist.insert(0, {"ts": ts, "msg": msg})
                target["auditHistory"] = hist[:25]
                t_ledger.insert(sku_id, _enc(target))
                self._bump_seq("ledger")

                return {
                    "skuId": sku_id,
                    "version": target["version"],
                    "stock": int(target.get("stock", 0)),
                    "riskScore": int(target.get("riskScore", 0)),
                    "newStatus": target["status"],
                    "poLifecycle": target.get("poLifecycle", "NONE"),
                    "poId": target.get("poId"),
                    "backupSplitPct": int(target.get("backupSplitPct", 0)),
                    "item": target,
                }

    def apply_bulk_action(self, ids: list[str], action: str) -> dict[str, Any]:
        if action not in ALLOWED_BULK_ACTIONS:
            raise ValidationError(f"Unsupported bulk action '{action}'.")
        if not ids:
            raise ValidationError("ids must be a non-empty list.")
        with self._lock:
            processed = 0
            new_status = "In Transit" if action == "APPROVE_PO" else "Pending Approval"
            new_stage = "ISSUED" if action == "APPROVE_PO" else "PENDING_L4"
            with self.db.begin_write() as tx:
                t_ledger = tx.open_table(TBL_LEDGER)
                t_aud = tx.open_table(TBL_AUDIT_LOG)
                for sku_id in ids:
                    raw = t_ledger.get(sku_id)
                    if raw is None:
                        continue
                    item = _dec(raw)
                    item["status"] = new_status
                    item["poLifecycle"] = new_stage
                    item["poId"] = item.get("poId") or generate_po_id(sku_id)
                    item["version"] = int(item.get("version", 1)) + 1
                    t_ledger.insert(sku_id, _enc(item))
                    processed += 1
                self._append_audit(
                    t_aud,
                    "PO",
                    f"BULK ({processed})",
                    action,
                    f"Applied {action} to {', '.join(ids)}",
                )
            self._bump_seq("ledger")
            return {"processed": processed, "action": action, "newStatus": new_status}

    def reroute_shipment(self, shipment_id: str) -> dict[str, Any]:
        with self._lock:
            with self.db.begin_write() as tx:
                t_ship = tx.open_table(TBL_SHIPMENTS)
                t_aud = tx.open_table(TBL_AUDIT_LOG)
                raw = t_ship.get(shipment_id)
                if raw is None:
                    raise NotFoundError(f"Shipment {shipment_id} not found")
                shp = _dec(raw)
                shp["rerouted"] = True
                shp["status"] = "Rerouted"
                shp["etaVariance"] = "+0h 32m (Rerouted)"
                corridor = f"{shp['altFrom']} -> {shp['to']}"
                t_ship.insert(shipment_id, _enc(shp))
                self._append_audit(
                    t_aud,
                    "LOGISTICS",
                    shipment_id,
                    "AUTO_REROUTE",
                    f"Corridor switched to {corridor}.",
                )
                self._bump_seq("shipments")
                return {
                    "shipmentId": shipment_id,
                    "status": "Rerouted",
                    "newCorridor": corridor,
                    "shipment": shp,
                }

    def commit_policy(
        self,
        sku_id: str,
        rpt: int,
        batch: int,
        expected_version: int | None = None,
    ) -> dict[str, Any]:
        if int(rpt) <= 0 or int(batch) <= 0:
            raise ValidationError("rpt and batch must be > 0.")
        with self._lock:
            with self.db.begin_write() as tx:
                t_ledger = tx.open_table(TBL_LEDGER)
                t_aud = tx.open_table(TBL_AUDIT_LOG)
                raw = t_ledger.get(sku_id)
                if raw is None:
                    raise NotFoundError(f"SKU {sku_id} not found")
                target = _dec(raw)
                current_ver = int(target.get("version", 1))
                if expected_version is not None and int(expected_version) != current_ver:
                    raise ConflictError(
                        f"Version mismatch for {sku_id}: expected {expected_version}, current {current_ver}"
                    )
                target["reorderPoint"] = int(rpt)
                target["batchQty"] = int(batch)
                target["version"] = current_ver + 1
                t_ledger.insert(sku_id, _enc(target))
                self._append_audit(
                    t_aud,
                    "POLICY",
                    sku_id,
                    "POLICY_COMMIT",
                    f"Committed RPT {rpt} / Batch {batch} units.",
                )
                self._bump_seq("ledger")
                return {
                    "skuId": sku_id,
                    "version": target["version"],
                    "reorderPoint": target["reorderPoint"],
                    "batchQty": target["batchQty"],
                }

    def tick_random_delta(self) -> dict[str, Any]:
        with self._lock:
            now = time.monotonic()
            # Throttle disk writes across multiple connected WS clients.
            if self._last_tick_payload is not None and (now - self._last_tick_ts) < TELEMETRY_MIN_INTERVAL_S:
                return self._last_tick_payload

            target_id = SEED_LEDGER[int(time.time()) % 6]["id"]
            with self.db.begin_write() as tx:
                t_ledger = tx.open_table(TBL_LEDGER)
                raw = t_ledger.get(target_id)
                if raw is None:
                    return {"skuId": target_id, "ts": utc_now_str()}
                target = _dec(raw)
                delta = 1 + (int(time.time() * 10) % 3)
                next_stock = max(5, int(target["stock"]) - delta)
                actual_delta = next_stock - int(target["stock"])
                target["stock"] = next_stock
                burn = list(target.get("burnRate14d") or [])
                if burn:
                    target["burnRate14d"] = burn[1:] + [next_stock]
                next_ver = int(target.get("version", 1)) + (1 if actual_delta != 0 else 0)
                target["version"] = next_ver
                if actual_delta != 0:
                    t_ledger.insert(target_id, _enc(target))
                payload = {
                    "skuId": target_id,
                    "stock": next_stock,
                    "burnDelta": actual_delta,
                    "riskScore": int(target["riskScore"]),
                    "status": target["status"],
                    "version": next_ver,
                    "ts": utc_now_str(),
                }
                self._last_tick_ts = now
                self._last_tick_payload = payload
                return payload
