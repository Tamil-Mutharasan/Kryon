import type {
  ApiEndpointContract,
  CompiledModelSlot,
  DecisionTreeEvalResult,
  FilterPreset,
  HardwareCategory,
  HubNode,
  LedgerItem,
  MetricPoint,
  ModelOption,
  OrderStatus,
  ShiftKey,
  ShipmentItem,
  SkuFeatureVector,
  SupplierItem,
  TickerItem,
  TimeRange,
} from '../types/kryon';
import { fmtUsd } from '../utils/format';

export const FILTER_MODES: FilterPreset[] = [
  { id: 'PAPER_HALFTONE', label: 'Paper Halftone', bgHex: '#EFECE4', fgRgb: [15, 15, 18], echoRgb: [200, 24, 32], textOnStage: '#0D0D0F', starColor: '#B81118' },
  { id: 'CRIMSON_NOIR', label: 'Crimson Noir', bgHex: '#0B0B0E', fgRgb: [242, 239, 233], echoRgb: [184, 17, 24], textOnStage: '#F2EFE9', starColor: '#DC1E26' },
  { id: 'SIGNAL_RED', label: 'Signal Red', bgHex: '#6E080D', fgRgb: [250, 247, 242], echoRgb: [16, 4, 6], textOnStage: '#FAF7F2', starColor: '#FAF7F2' },
  { id: 'THERMAL_ENGRAVE', label: 'Thermal Engrave', bgHex: '#0A0809', fgRgb: [220, 30, 38], echoRgb: [242, 239, 233], textOnStage: '#F2EFE9', starColor: '#DC1E26' },
];

export const OVERVIEW_MODELS: ModelOption[] = [
  { id: 'rtx5090', label: 'RTX 5090' },
  { id: 'ddr5_ram', label: 'DDR5 RAM' },
  { id: 'cpu_die', label: 'CPU DIE' },
  { id: 'nvme_gen5', label: 'NVME-5' },
  { id: 'turbo_fan', label: 'TURBINE' },
];

export const LEDGER_MODELS: ModelOption[] = [
  { id: 'atx_psu', label: 'ATX 3.1 PSU' },
  { id: 'rack_4u', label: '4U RACK' },
  { id: 'vapor_cooler', label: 'VAPOR COOLER' },
];

export const LOGISTICS_MODELS: ModelOption[] = [
  { id: 'freighter_jet', label: 'FREIGHTER JET' },
  { id: 'cargo_vessel', label: 'CARGO VESSEL' },
  { id: 'sat_globe', label: 'SAT-LINK GLOBE' },
];

export const SUPPLIER_MODELS: ModelOption[] = [
  { id: 'wafer_300mm', label: '300MM WAFER' },
  { id: 'euv_optics', label: 'EUV OPTICS' },
  { id: 'cowos_robot', label: 'COWOS ROBOT' },
];

export const SETTINGS_MODELS: ModelOption[] = [
  { id: 'data_hypercube', label: 'HYPERCUBE' },
  { id: 'auth_vault', label: 'AUTH VAULT' },
  { id: 'optic_helix', label: 'OPTIC HELIX' },
];

export const ENGINE_MODELS: ModelOption[] = [
  { id: 'decision_tree', label: 'DECISION TREE' },
  { id: 'forest_grid', label: 'FOREST GRID' },
  { id: 'arena_slab', label: 'REDRAM ARENA' },
];

export const INITIAL_COMPILED_MODELS: CompiledModelSlot[] = [
  {
    id: 'M-01',
    name: 'eoq_regressor.dll',
    runtime: 'rust-native',
    depth: 8,
    trees: 25,
    features: 6,
    dtype: 'f64',
    latencyMs: 0.04,
    active: true,
    endpoint: '/api/v1/engine/infer',
    desc: 'Compiled native Rust EOQ regressor binary (6 f64 features).',
  },
  {
    id: 'M-02',
    name: 'delay_regressor_v2.dll',
    runtime: 'rust-native',
    depth: 8,
    trees: 25,
    features: 12,
    dtype: 'f64',
    latencyMs: 0.12,
    active: true,
    endpoint: '/api/v1/engine/infer',
    desc: 'Compiled native Rust delivery delay regressor v2 (12 f64 features).',
  },
  {
    id: 'M-03',
    name: 'late_classifier.dll',
    runtime: 'rust-native',
    depth: 12,
    trees: 50,
    features: 12,
    dtype: 'f64',
    latencyMs: 0.18,
    active: true,
    endpoint: '/api/v1/engine/infer',
    desc: 'Compiled native Rust late-delivery probability classifier (12 f64 features).',
  },
];

export const evaluateDecisionTree = (f: SkuFeatureVector): DecisionTreeEvalResult => {
  const ratio = f.stockRatio;
  const ltVar = f.ltVarianceDays;
  const burn = f.dailyBurn;
  const otd = f.supplierOtd;
  const batchCost = f.unitCost * f.batchQty;

  const nodes: string[] = ['N0'];
  const trace: string[] = [];
  let verdict: DecisionTreeEvalResult['verdict'] = 'HOLD_NOMINAL';
  let risk = 18;
  let eoqMult = 1.0;

  if (ratio <= 0.65) {
    nodes.push('N1');
    trace.push(`N0[ratio=${ratio.toFixed(2)}<=0.65]`);
    if (ltVar >= 2.0) {
      nodes.push('L0');
      trace.push(`N1[ltVar=+${ltVar.toFixed(1)}d>=2.0d]`);
      verdict = 'EXPEDITE_AIR';
      risk = Math.min(99, Math.round(88 + (0.65 - ratio) * 16 + ltVar * 1.4));
      eoqMult = 1.35;
    } else {
      nodes.push('L1');
      trace.push(`N1[ltVar=+${ltVar.toFixed(1)}d<2.0d]`);
      verdict = 'QUEUE_PO';
      risk = Math.min(89, Math.round(72 + (0.65 - ratio) * 20 + (burn > 15 ? 5 : 0)));
      eoqMult = 1.15;
    }
  } else {
    nodes.push('N2');
    trace.push(`N0[ratio=${ratio.toFixed(2)}>0.65]`);
    if (batchCost > 50000 && ratio < 1.05) {
      nodes.push('L2');
      trace.push(`N2[capex=${fmtUsd(batchCost)}>$50K]`);
      verdict = 'L4_CAPEX_GATE';
      risk = Math.min(78, Math.round(58 + (1.05 - ratio) * 28 + (otd < 95 ? 6 : 0)));
      eoqMult = 1.0;
    } else {
      nodes.push('L3');
      trace.push(`N2[buffer=NOMINAL,otd=${otd.toFixed(1)}%]`);
      verdict = 'HOLD_NOMINAL';
      risk = Math.max(8, Math.min(48, Math.round(36 - (ratio - 0.65) * 24 + (100 - otd))));
      eoqMult = 0.9;
    }
  }

  trace.push(verdict);
  return {
    activeNodes: nodes,
    traceStr: trace.join(' -> '),
    verdict,
    riskScore: risk,
    recommendedEoq: Math.max(20, Math.round((f.batchQty || 120) * eoqMult)),
  };
};

export const extractSkuFeatures = (sku: LedgerItem): SkuFeatureVector => {
  const ltVar = parseFloat(String(sku.ltVariance).replace(/[^0-9.-]/g, '')) || 0;
  const dailyBurn =
    sku.burnRate14d && sku.burnRate14d.length >= 2
      ? Math.max(
          1,
          Math.round(
            (sku.burnRate14d[0] - sku.burnRate14d[sku.burnRate14d.length - 1]) /
              (sku.burnRate14d.length - 1)
          )
        )
      : 6;
  return {
    stockRatio: Number((sku.stock / Math.max(1, sku.reorderPoint)).toFixed(2)),
    dailyBurn,
    leadTimeDays: sku.leadTimeDays,
    ltVarianceDays: ltVar,
    supplierOtd: sku.reliability,
    unitCost: sku.unitCost,
    batchQty: sku.batchQty,
  };
};

const TICKER_SPECS: Array<{ skuId: string; sym: string; delta: string; up: boolean }> = [
  { skuId: 'KRY-5090-FE', sym: 'RTX-5090-32G', delta: '+4.8%', up: false },
  { skuId: 'KRY-G7-32G', sym: 'GDDR7-32GBPS', delta: '+7.2%', up: false },
  { skuId: 'KRY-9950-X3', sym: 'RYZEN-9950X3D', delta: '-1.4%', up: true },
  { skuId: 'KRY-U9-285K', sym: 'CORE-U9-285K', delta: '-2.1%', up: true },
  { skuId: 'KRY-DDR5-8K', sym: 'DDR5-8000-64G', delta: '+3.1%', up: false },
  { skuId: 'KRY-CWOS-L', sym: 'COWOS-L-WAFER', delta: '+5.6%', up: false },
  { skuId: 'KRY-PSU-1600', sym: 'ATX31-1600W', delta: '+1.2%', up: false },
];

export const HARDWARE_CATEGORIES: HardwareCategory[] = [
  'GPU',
  'VRAM',
  'FOUNDRY',
  'SUBSTRATE',
  'CPU',
  'MEMORY',
  'POWER',
  'THERMAL',
  'STORAGE',
  'NETWORK',
  'CHASSIS',
];

export const STATUS_OPTIONS: OrderStatus[] = [
  'Critical', 'Restock Alert', 'In Transit', 'Pending Approval', 'Optimal',
];

export const INITIAL_LEDGER_DATA: LedgerItem[] = [
  { id: 'KRY-5090-FE', name: 'GeForce RTX 5090 32GB GDDR7', category: 'GPU', supplier: 'Foxconn Precision PCG', origin: 'Shenzhen, CN', shipFromHub: 'SZX', stock: 42, reorderPoint: 95, safetyStock: 75, batchQty: 180, unitCost: 1820.0, leadTimeDays: 18, ltVariance: '+3.4d', riskScore: 97, status: 'Critical', reliability: 94.2, burnRate14d: [118, 112, 106, 99, 93, 88, 82, 76, 70, 64, 58, 52, 47, 42], rationale: 'GB202 CoWoS allocation dipped 22% while stock fell below the 75-unit floor. Expedite 180 units via air freight.', auditHistory: [{ ts: '14:22 UTC', msg: 'CoWoS packaging bottleneck detected at TSMC-TW (+3.4d).' }, { ts: '11:05 UTC', msg: 'Stock fell below 75-unit safety floor.' }, { ts: '08:12 UTC', msg: 'Automated alert staged expedite PO #5090-A.' }] },
  { id: 'KRY-CWOS-L', name: 'TSMC CoWoS-L Silicon Interposer Wafers', category: 'FOUNDRY', supplier: 'TSMC Foundry Corp', origin: 'Hsinchu, TW', shipFromHub: 'TPE', stock: 28, reorderPoint: 65, safetyStock: 45, batchQty: 110, unitCost: 1940.0, leadTimeDays: 24, ltVariance: '+3.8d', riskScore: 96, status: 'Critical', reliability: 98.9, burnRate14d: [76, 72, 68, 64, 60, 56, 52, 49, 45, 41, 38, 35, 31, 28], rationale: 'Interposer stock (28) is below the 45-wafer safety floor. Expedite 110-wafer fab allocation.', auditHistory: [{ ts: '14:15 UTC', msg: 'Fab 18B interposer queue escalated.' }] },
  { id: 'KRY-G7-32G', name: '32Gbps GDDR7 Memory Modules (SK hynix)', category: 'VRAM', supplier: 'SK hynix Semiconductor', origin: 'Suwon, KR', shipFromHub: 'ICN', stock: 1240, reorderPoint: 2400, safetyStock: 1800, batchQty: 4500, unitCost: 14.8, leadTimeDays: 21, ltVariance: '+2.6d', riskScore: 94, status: 'Critical', reliability: 92.6, burnRate14d: [2980, 2850, 2720, 2590, 2460, 2320, 2190, 2050, 1920, 1780, 1640, 1510, 1375, 1240], rationale: 'Suwon GDDR7 bin-1 yield revision added +2.6d lead time with stock below 1,800 reels.', auditHistory: [{ ts: '14:04 UTC', msg: 'Bin-1 yield advisory ingested.' }, { ts: '09:20 UTC', msg: 'RTX 5090 line draw increased +18% WoW.' }] },
  { id: 'KRY-NIC-100', name: '100GbE Dual-Port SFP28 Network Card', category: 'NETWORK', supplier: 'Foxconn Precision PCG', origin: 'Penang, MY', shipFromHub: 'PEN', stock: 36, reorderPoint: 80, safetyStock: 55, batchQty: 140, unitCost: 515.0, leadTimeDays: 20, ltVariance: '+3.1d', riskScore: 93, status: 'Critical', reliability: 94.2, burnRate14d: [88, 84, 80, 76, 72, 68, 64, 60, 56, 52, 48, 44, 40, 36], rationale: 'Stock (36) dipped below safety floor (55) alongside a +3.1d SerDes lead-time spike.', auditHistory: [{ ts: '14:10 UTC', msg: 'AI cluster buildout consumed 24 spare units.' }] },
  { id: 'KRY-VC-5090', name: 'CNC Vapor-Chamber GPU Coldplate', category: 'THERMAL', supplier: 'CoolIT Thermal Systems', origin: 'Munich, DE', shipFromHub: 'MUC', stock: 94, reorderPoint: 190, safetyStock: 140, batchQty: 300, unitCost: 74.0, leadTimeDays: 15, ltVariance: '+2.8d', riskScore: 91, status: 'Critical', reliability: 96.8, burnRate14d: [218, 209, 200, 190, 181, 171, 162, 152, 142, 132, 122, 113, 103, 94], rationale: 'Cooling-line reserve fell below 140 units. Dispatch urgent 300-unit CNC coldplate lot.', auditHistory: [{ ts: '13:55 UTC', msg: 'Copper sintering press maintenance (+2.8d).' }] },
  { id: 'KRY-HBM3E-8', name: 'HBM3E 8-Hi 24GB Stacked DRAM Cube', category: 'VRAM', supplier: 'SK hynix Semiconductor', origin: 'Suwon, KR', shipFromHub: 'ICN', stock: 185, reorderPoint: 290, safetyStock: 210, batchQty: 400, unitCost: 340.0, leadTimeDays: 22, ltVariance: '+2.4d', riskScore: 84, status: 'Restock Alert', reliability: 92.6, burnRate14d: [315, 305, 295, 285, 274, 264, 254, 244, 234, 224, 214, 204, 195, 185], rationale: 'HBM3E stack draw elevated across workstation GPUs. Queue 400-cube replenishment.', auditHistory: [{ ts: '13:40 UTC', msg: 'TSV bonding queue extended +2.4d.' }] },
  { id: 'KRY-5080-OC', name: 'GeForce RTX 5080 16GB GDDR7 OC', category: 'GPU', supplier: 'Foxconn Precision PCG', origin: 'Taipei, TW', shipFromHub: 'TPE', stock: 88, reorderPoint: 120, safetyStock: 80, batchQty: 220, unitCost: 940.0, leadTimeDays: 14, ltVariance: '+1.8d', riskScore: 76, status: 'Restock Alert', reliability: 94.2, burnRate14d: [142, 138, 134, 130, 125, 120, 116, 112, 108, 104, 100, 96, 92, 88], rationale: 'Inventory crossed below 120-unit reorder threshold. Schedule replenishment for 220 units.', auditHistory: [{ ts: '13:18 UTC', msg: 'Crossed 120-unit reorder threshold.' }] },
  { id: 'KRY-PCB-24L', name: '24-Layer Megtron-8 Low-Loss PCB Blank', category: 'SUBSTRATE', supplier: 'TSMC Foundry Corp', origin: 'Hsinchu, TW', shipFromHub: 'TPE', stock: 310, reorderPoint: 420, safetyStock: 300, batchQty: 600, unitCost: 92.0, leadTimeDays: 19, ltVariance: '+1.9d', riskScore: 73, status: 'Restock Alert', reliability: 98.9, burnRate14d: [452, 441, 430, 419, 408, 397, 386, 375, 364, 353, 342, 331, 321, 310], rationale: 'Stock is within 10 units of safety floor (300). Queue 600-blank fabrication order.', auditHistory: [{ ts: '11:12 UTC', msg: 'Megtron-8 resin lead-time updated.' }] },
  { id: 'KRY-PSU-1600', name: '1600W ATX 3.1 Titanium Modular PSU', category: 'POWER', supplier: 'Seasonic Power Labs', origin: 'Taipei, TW', shipFromHub: 'TPE', stock: 112, reorderPoint: 150, safetyStock: 100, batchQty: 200, unitCost: 385.0, leadTimeDays: 17, ltVariance: '+1.6d', riskScore: 71, status: 'Pending Approval', reliability: 97.4, burnRate14d: [168, 164, 160, 155, 151, 146, 142, 138, 133, 129, 125, 120, 116, 112], rationale: 'Batch total ($77,000) exceeds automatic $50K ceiling. Awaiting manager approval.', auditHistory: [{ ts: '12:50 UTC', msg: 'Routed to manual approval queue.' }] },
  { id: 'KRY-DDR5-8K', name: 'Hynix A-Die DDR5-8000 64GB (2x32) Kit', category: 'MEMORY', supplier: 'Micron Memory Group', origin: 'Taichung, TW', shipFromHub: 'TPE', stock: 290, reorderPoint: 360, safetyStock: 240, batchQty: 500, unitCost: 238.0, leadTimeDays: 13, ltVariance: '+1.2d', riskScore: 68, status: 'Restock Alert', reliability: 95.8, burnRate14d: [410, 401, 392, 383, 374, 365, 356, 346, 337, 328, 318, 309, 299, 290], rationale: 'A-Die kit velocity trending +14% MoM. Stock below 360 reorder target.', auditHistory: [{ ts: '11:32 UTC', msg: 'XMP/EXPO validation lot approved.' }] },
  { id: 'KRY-VRM-110A', name: '110A Smart Power Stage DrMOS Array', category: 'POWER', supplier: 'Delta Electronics', origin: 'Suzhou, CN', shipFromHub: 'SZX', stock: 490, reorderPoint: 520, safetyStock: 350, batchQty: 800, unitCost: 18.5, leadTimeDays: 12, ltVariance: '+1.0d', riskScore: 61, status: 'Restock Alert', reliability: 95.1, burnRate14d: [590, 582, 574, 566, 558, 550, 542, 535, 527, 519, 512, 504, 497, 490], rationale: '24-phase board production increased DrMOS consumption. Stage 800-reel replenishment.', auditHistory: [{ ts: '10:55 UTC', msg: 'Suzhou fab lot reserved.' }] },
  { id: 'KRY-CHS-4U', name: '4U Machined Aluminum GPU Rack Chassis', category: 'CHASSIS', supplier: 'Delta Electronics', origin: 'Rotterdam, NL', shipFromHub: 'RTM', stock: 76, reorderPoint: 70, safetyStock: 50, batchQty: 120, unitCost: 440.0, leadTimeDays: 15, ltVariance: '+2.1d', riskScore: 58, status: 'In Transit', reliability: 95.1, burnRate14d: [112, 109, 106, 103, 101, 98, 95, 92, 90, 87, 84, 82, 79, 76], rationale: 'Maritime lot SHP-9043-PC rerouted around Rotterdam crane congestion.', auditHistory: [{ ts: '09:44 UTC', msg: 'Rotterdam crane delay advisory attached.' }] },
  { id: 'KRY-TIM-LM', name: 'Gallium Liquid Metal TIM 5g Syringe', category: 'THERMAL', supplier: 'ASE OSAT Packaging', origin: 'Munich, DE', shipFromHub: 'MUC', stock: 580, reorderPoint: 700, safetyStock: 480, batchQty: 900, unitCost: 19.4, leadTimeDays: 10, ltVariance: '+0.7d', riskScore: 54, status: 'Pending Approval', reliability: 96.4, burnRate14d: [740, 728, 715, 703, 691, 678, 666, 654, 642, 629, 617, 605, 592, 580], rationale: 'Air-freight hazmat clearance requires manual confirmation before dispatch.', auditHistory: [{ ts: '10:02 UTC', msg: 'UN3082 hazmat manifest staged.' }] },
  { id: 'KRY-9950-X3', name: 'Ryzen 9 9950X3D Zen 5 CCD 16-Core', category: 'CPU', supplier: 'TSMC Foundry Corp', origin: 'Hsinchu, TW', shipFromHub: 'TPE', stock: 164, reorderPoint: 160, safetyStock: 110, batchQty: 240, unitCost: 580.0, leadTimeDays: 16, ltVariance: '+0.9d', riskScore: 46, status: 'In Transit', reliability: 98.9, burnRate14d: [224, 219, 215, 210, 205, 201, 196, 191, 186, 182, 177, 172, 168, 164], rationale: 'Batch SHP-9042-TW (240 units) clearing Penang OSAT ahead of safety floor.', auditHistory: [{ ts: '10:40 UTC', msg: '3D V-Cache bonding passed final QA.' }] },
  { id: 'KRY-X870-E', name: 'X870E 24-Phase VRM Workstation Board', category: 'CPU', supplier: 'Delta Electronics', origin: 'Suzhou, CN', shipFromHub: 'SZX', stock: 265, reorderPoint: 180, safetyStock: 120, batchQty: 200, unitCost: 495.0, leadTimeDays: 12, ltVariance: '+0.4d', riskScore: 24, status: 'Optimal', reliability: 95.1, burnRate14d: [310, 307, 303, 300, 296, 293, 289, 286, 282, 279, 275, 272, 268, 265], rationale: 'Dual-PCIe 5.0 x16 board inventory is healthy with 31+ days coverage.', auditHistory: [{ ts: '04:30 UTC', msg: 'BIOS AGESA 1.2.0.2 pre-flashed.' }] },
  { id: 'KRY-NVME-4T', name: 'PCIe 5.0 4TB NVMe E26 Controller SSD', category: 'STORAGE', supplier: 'Micron Memory Group', origin: 'Taichung, TW', shipFromHub: 'TPE', stock: 540, reorderPoint: 380, safetyStock: 260, batchQty: 450, unitCost: 312.0, leadTimeDays: 10, ltVariance: '+0.3d', riskScore: 21, status: 'Optimal', reliability: 95.8, burnRate14d: [615, 610, 604, 598, 592, 586, 580, 574, 568, 562, 557, 551, 545, 540], rationale: '14.5GB/s Gen5 stock sits +42% over reorder floor with zero thermal flags.', auditHistory: [{ ts: '05:40 UTC', msg: 'NAND firmware rev 4.1 flashed.' }] },
  { id: 'KRY-U9-285K', name: 'Core Ultra 9 285K Arrow Lake LGA1851', category: 'CPU', supplier: 'ASE OSAT Packaging', origin: 'Penang, MY', shipFromHub: 'PEN', stock: 312, reorderPoint: 200, safetyStock: 140, batchQty: 300, unitCost: 520.0, leadTimeDays: 11, ltVariance: '-0.2d', riskScore: 18, status: 'Optimal', reliability: 96.4, burnRate14d: [360, 356, 353, 349, 345, 342, 338, 334, 330, 326, 323, 319, 315, 312], rationale: 'Stock is +56% above target with 34 days of assembly coverage.', auditHistory: [{ ts: '06:15 UTC', msg: 'Cycle count verified at Austin TX DC.' }] },
  { id: 'KRY-AIO-420', name: '420mm Copper Cryo-Block AIO Cooler', category: 'THERMAL', supplier: 'CoolIT Thermal Systems', origin: 'Shenzhen, CN', shipFromHub: 'SZX', stock: 420, reorderPoint: 280, safetyStock: 190, batchQty: 320, unitCost: 198.0, leadTimeDays: 9, ltVariance: '-0.4d', riskScore: 15, status: 'Optimal', reliability: 96.8, burnRate14d: [480, 475, 471, 466, 462, 457, 452, 448, 443, 438, 434, 429, 424, 420], rationale: 'Pressure-tested zero-leak lot received ahead of SLA.', auditHistory: [{ ts: '07:05 UTC', msg: 'Helium leak QA scan 100% pass.' }] },
  { id: 'KRY-CBL-12V', name: '12V-2x6 600W Braided Power Harness', category: 'POWER', supplier: 'Seasonic Power Labs', origin: 'Penang, MY', shipFromHub: 'PEN', stock: 1680, reorderPoint: 1100, safetyStock: 750, batchQty: 1500, unitCost: 21.5, leadTimeDays: 7, ltVariance: '+0.1d', riskScore: 12, status: 'Optimal', reliability: 97.4, burnRate14d: [1920, 1902, 1884, 1865, 1847, 1829, 1810, 1791, 1773, 1754, 1736, 1717, 1698, 1680], rationale: 'High-current H++ terminal harnesses stocked comfortably above floor.', auditHistory: [{ ts: '03:20 UTC', msg: 'Thermal pin-resistance QA nominal.' }] },
  { id: 'KRY-LCP-140', name: '140mm LCP Static-Pressure Fan (PWM)', category: 'THERMAL', supplier: 'CoolIT Thermal Systems', origin: 'Taipei, TW', shipFromHub: 'TPE', stock: 2150, reorderPoint: 1400, safetyStock: 950, batchQty: 2000, unitCost: 28.5, leadTimeDays: 8, ltVariance: '+0.0d', riskScore: 11, status: 'Optimal', reliability: 96.8, burnRate14d: [2440, 2418, 2396, 2374, 2351, 2329, 2306, 2284, 2262, 2239, 2217, 2195, 2172, 2150], rationale: '48 days supply on hand with acoustics inside 19.2 dBA spec.', auditHistory: [{ ts: '05:00 UTC', msg: 'PWM curve batch verification complete.' }] },
];

export const SILICON_TICKER_ITEMS: TickerItem[] = TICKER_SPECS.map((spec) => {
  const matched = INITIAL_LEDGER_DATA.find((sku) => sku.id === spec.skuId);
  return {
    ...spec,
    price: matched ? fmtUsd(matched.unitCost, 2) : '$0.00',
  };
});

export const METRICS_BY_SHIFT_AND_RANGE: Record<ShiftKey, Record<TimeRange, MetricPoint[]>> = {
  A: {
    '24H': [{ label: '00:00', volume: 420, safety: 350, savings: 24.2 }, { label: '04:00', volume: 390, safety: 350, savings: 28.4 }, { label: '08:00', volume: 580, safety: 350, savings: 34.8 }, { label: '12:00', volume: 740, safety: 350, savings: 42.1 }, { label: '16:00', volume: 650, safety: 350, savings: 48.6 }, { label: '20:00', volume: 520, safety: 350, savings: 54.0 }],
    '7D': [{ label: 'MON', volume: 1920, safety: 1450, savings: 128.4 }, { label: 'TUE', volume: 2240, safety: 1450, savings: 156.8 }, { label: 'WED', volume: 2010, safety: 1450, savings: 174.2 }, { label: 'THU', volume: 2680, safety: 1450, savings: 212.5 }, { label: 'FRI', volume: 2450, safety: 1450, savings: 238.1 }, { label: 'SAT', volume: 1710, safety: 1450, savings: 254.6 }, { label: 'SUN', volume: 1890, safety: 1450, savings: 271.9 }],
    '30D': [{ label: 'W1', volume: 7620, safety: 5900, savings: 440.0 }, { label: 'W2', volume: 8490, safety: 5900, savings: 568.4 }, { label: 'W3', volume: 8150, safety: 5900, savings: 674.2 }, { label: 'W4', volume: 9520, safety: 5900, savings: 812.8 }, { label: 'W5', volume: 8940, safety: 5900, savings: 916.5 }, { label: 'W6', volume: 9880, safety: 5900, savings: 1024.2 }],
  },
  B: {
    '24H': [{ label: '00:00', volume: 510, safety: 400, savings: 31.0 }, { label: '04:00', volume: 470, safety: 400, savings: 36.2 }, { label: '08:00', volume: 640, safety: 400, savings: 45.4 }, { label: '12:00', volume: 810, safety: 400, savings: 54.8 }, { label: '16:00', volume: 720, safety: 400, savings: 62.1 }, { label: '20:00', volume: 610, safety: 400, savings: 68.5 }],
    '7D': [{ label: 'MON', volume: 2150, safety: 1600, savings: 142.0 }, { label: 'TUE', volume: 2490, safety: 1600, savings: 178.4 }, { label: 'WED', volume: 2320, safety: 1600, savings: 196.2 }, { label: 'THU', volume: 2890, safety: 1600, savings: 238.5 }, { label: 'FRI', volume: 2640, safety: 1600, savings: 262.0 }, { label: 'SAT', volume: 1980, safety: 1600, savings: 281.4 }, { label: 'SUN', volume: 2110, safety: 1600, savings: 298.8 }],
    '30D': [{ label: 'W1', volume: 8220, safety: 6200, savings: 492.0 }, { label: 'W2', volume: 9010, safety: 6200, savings: 612.4 }, { label: 'W3', volume: 8740, safety: 6200, savings: 728.0 }, { label: 'W4', volume: 10240, safety: 6200, savings: 884.6 }, { label: 'W5', volume: 9680, safety: 6200, savings: 992.2 }, { label: 'W6', volume: 10520, safety: 6200, savings: 1110.5 }],
  },
  C: {
    '24H': [{ label: '00:00', volume: 360, safety: 310, savings: 19.4 }, { label: '04:00', volume: 340, safety: 310, savings: 23.1 }, { label: '08:00', volume: 490, safety: 310, savings: 29.8 }, { label: '12:00', volume: 620, safety: 310, savings: 35.6 }, { label: '16:00', volume: 570, safety: 310, savings: 41.2 }, { label: '20:00', volume: 440, safety: 310, savings: 45.9 }],
    '7D': [{ label: 'MON', volume: 1640, safety: 1280, savings: 104.2 }, { label: 'TUE', volume: 1890, safety: 1280, savings: 126.8 }, { label: 'WED', volume: 1750, safety: 1280, savings: 141.0 }, { label: 'THU', volume: 2210, safety: 1280, savings: 169.4 }, { label: 'FRI', volume: 2040, safety: 1280, savings: 188.2 }, { label: 'SAT', volume: 1490, safety: 1280, savings: 202.5 }, { label: 'SUN', volume: 1620, safety: 1280, savings: 215.7 }],
    '30D': [{ label: 'W1', volume: 6420, safety: 5100, savings: 382.0 }, { label: 'W2', volume: 7180, safety: 5100, savings: 468.4 }, { label: 'W3', volume: 6890, safety: 5100, savings: 554.2 }, { label: 'W4', volume: 8040, safety: 5100, savings: 668.8 }, { label: 'W5', volume: 7620, safety: 5100, savings: 749.5 }, { label: 'W6', volume: 8310, safety: 5100, savings: 828.2 }],
  },
};

export const GLOBAL_HUBS: HubNode[] = [
  { id: 'LAX', name: 'Los Angeles Air', x: 112, y: 192, coords: '33.9°N 118.4°W', status: 'Nominal' },
  { id: 'AUS', name: 'Austin TX DC', x: 176, y: 208, coords: '30.3°N 97.7°W', status: 'Nominal' },
  { id: 'RTM', name: 'Rotterdam Port', x: 462, y: 118, coords: '51.9°N 4.5°E', status: 'Strike Delay' },
  { id: 'MUC', name: 'Munich EU Hub', x: 506, y: 138, coords: '48.1°N 11.6°E', status: 'Nominal' },
  { id: 'SIN', name: 'Singapore Port', x: 752, y: 296, coords: '1.3°N 103.8°E', status: 'Nominal' },
  { id: 'PEN', name: 'Penang OSAT', x: 742, y: 268, coords: '5.4°N 100.3°E', status: 'Nominal' },
  { id: 'SZX', name: 'Shenzhen PCG', x: 786, y: 218, coords: '22.5°N 114.1°E', status: 'Nominal' },
  { id: 'TPE', name: 'Taipei Cargo', x: 834, y: 198, coords: '25.0°N 121.5°E', status: 'Bottleneck' },
  { id: 'ICN', name: 'Suwon Memory', x: 848, y: 156, coords: '37.3°N 127.0°E', status: 'Yield Alert' },
  { id: 'NRT', name: 'Tokyo Narita', x: 896, y: 162, coords: '35.7°N 140.4°E', status: 'Nominal' },
];

export const INITIAL_SHIPMENTS: ShipmentItem[] = [
  { id: 'SHP-9041-TW', mode: 'AIR', cargo: 'RTX 5090 Lot #29', carrier: 'China Airlines Cargo', from: 'TPE', to: 'LAX', altFrom: 'SZX', sku: 'KRY-5090-FE', etaVariance: '+3h 40m', status: 'Critical Delay', rerouted: false, temp: '18.6°C', humidity: '41% RH', progress: 0.44 },
  { id: 'SHP-9042-TW', mode: 'AIR', cargo: 'Ryzen 9950X3D Trays', carrier: 'EVA Air Freight', from: 'TPE', to: 'NRT', altFrom: 'TPE', sku: 'KRY-9950-X3', etaVariance: '+0h 15m', status: 'On Schedule', rerouted: false, temp: '19.1°C', humidity: '39% RH', progress: 0.72 },
  { id: 'SHP-9043-PC', mode: 'SEA', cargo: '1600W ATX 3.1 + 4U Racks', carrier: 'Maersk Autonomous', from: 'RTM', to: 'AUS', altFrom: 'MUC', sku: 'KRY-CHS-4U', etaVariance: '+4h 20m', status: 'Critical Delay', rerouted: false, temp: '20.4°C', humidity: '46% RH', progress: 0.38 },
  { id: 'SHP-9044-KR', mode: 'AIR', cargo: 'GDDR7 32Gbps IC Reels', carrier: 'Korean Air Tech', from: 'ICN', to: 'SZX', altFrom: 'NRT', sku: 'KRY-G7-32G', etaVariance: '+2h 35m', status: 'Delayed', rerouted: false, temp: '17.8°C', humidity: '38% RH', progress: 0.52 },
  { id: 'SHP-9045-DE', mode: 'AIR', cargo: 'Vapor-Chamber Coldplates', carrier: 'Lufthansa Cargo', from: 'MUC', to: 'AUS', altFrom: 'MUC', sku: 'KRY-VC-5090', etaVariance: '+0h 10m', status: 'On Schedule', rerouted: false, temp: '18.2°C', humidity: '40% RH', progress: 0.84 },
  { id: 'SHP-9046-JP', mode: 'AIR', cargo: 'DDR5-8000 A-Die Kits', carrier: 'ANA Cargo Tech', from: 'NRT', to: 'LAX', altFrom: 'NRT', sku: 'KRY-DDR5-8K', etaVariance: '+0h 18m', status: 'On Schedule', rerouted: false, temp: '20.0°C', humidity: '42% RH', progress: 0.66 },
  { id: 'SHP-9047-TW', mode: 'SEA', cargo: 'CoWoS-L Interposer Wafers', carrier: 'Evergreen Tech Line', from: 'TPE', to: 'RTM', altFrom: 'SIN', sku: 'KRY-CWOS-L', etaVariance: '+3h 15m', status: 'Critical Delay', rerouted: false, temp: '19.8°C', humidity: '37% RH', progress: 0.49 },
  { id: 'SHP-9048-US', mode: 'AIR', cargo: 'Core Ultra 9 285K Lot', carrier: 'FedEx Priority', from: 'PEN', to: 'AUS', altFrom: 'PEN', sku: 'KRY-U9-285K', etaVariance: '+0h 05m', status: 'On Schedule', rerouted: false, temp: '19.5°C', humidity: '40% RH', progress: 0.89 },
  { id: 'SHP-9049-KR', mode: 'SEA', cargo: 'PCIe 5.0 4TB NVMe Lot', carrier: 'HMM Autonomous', from: 'ICN', to: 'LAX', altFrom: 'NRT', sku: 'KRY-NVME-4T', etaVariance: '+1h 45m', status: 'Delayed', rerouted: false, temp: '20.1°C', humidity: '43% RH', progress: 0.34 },
  { id: 'SHP-9050-CN', mode: 'SEA', cargo: 'X870E Workstation Boards', carrier: 'COSCO Precision', from: 'SZX', to: 'MUC', altFrom: 'SIN', sku: 'KRY-X870-E', etaVariance: '+0h 22m', status: 'On Schedule', rerouted: false, temp: '20.7°C', humidity: '44% RH', progress: 0.61 },
];

export const INITIAL_SUPPLIERS: SupplierItem[] = [
  { id: 'SUP-01', name: 'TSMC Foundry Corp', region: 'Hsinchu, TW', tier: 'Tier-1 Foundry', otd: 98.9, otdTrend6m: [98.4, 98.6, 98.7, 98.6, 98.8, 98.9], defectPpm: 42, ltVariance: '+0.8d', activePOs: 18 },
  { id: 'SUP-02', name: 'Foxconn Precision PCG', region: 'Shenzhen, CN', tier: 'Tier-1 Assembly', otd: 94.2, otdTrend6m: [96.1, 95.8, 95.4, 94.9, 94.5, 94.2], defectPpm: 118, ltVariance: '+1.6d', activePOs: 21 },
  { id: 'SUP-03', name: 'SK hynix Semiconductor', region: 'Suwon, KR', tier: 'Tier-1 Memory', otd: 92.6, otdTrend6m: [95.4, 94.9, 94.2, 93.6, 93.1, 92.6], defectPpm: 164, ltVariance: '+2.4d', activePOs: 14 },
  { id: 'SUP-04', name: 'Micron Memory Group', region: 'Taichung, TW', tier: 'Tier-1 Memory', otd: 95.8, otdTrend6m: [95.1, 95.2, 95.5, 95.4, 95.6, 95.8], defectPpm: 88, ltVariance: '+0.9d', activePOs: 11 },
  { id: 'SUP-05', name: 'ASE OSAT Packaging', region: 'Penang, MY', tier: 'Tier-1 OSAT', otd: 96.4, otdTrend6m: [95.8, 96.0, 96.1, 96.2, 96.3, 96.4], defectPpm: 91, ltVariance: '+0.6d', activePOs: 10 },
  { id: 'SUP-06', name: 'Seasonic Power Labs', region: 'Taipei, TW', tier: 'Tier-1 Power', otd: 97.4, otdTrend6m: [96.9, 97.0, 97.2, 97.1, 97.3, 97.4], defectPpm: 68, ltVariance: '+0.5d', activePOs: 9 },
  { id: 'SUP-07', name: 'CoolIT Thermal Systems', region: 'Munich, DE', tier: 'Tier-2 Thermal', otd: 96.8, otdTrend6m: [97.4, 97.2, 97.1, 97.0, 96.9, 96.8], defectPpm: 79, ltVariance: '+0.7d', activePOs: 13 },
  { id: 'SUP-08', name: 'Delta Electronics', region: 'Suzhou, CN', tier: 'Tier-1 Boards', otd: 95.1, otdTrend6m: [95.9, 95.7, 95.5, 95.4, 95.2, 95.1], defectPpm: 106, ltVariance: '+1.1d', activePOs: 12 },
];

export const API_ENDPOINT_CONTRACTS: ApiEndpointContract[] = [
  { method: 'POST', path: '/api/v1/auth/login', desc: 'Authenticate L4 operator and persist session token in redb.', response: '{ "token": "kry_...", "operator": { "id": "OP-04", "clearance": "L4-COMMAND" } }' },
  { method: 'GET', path: '/api/v1/auth/session', desc: 'Validate active Bearer session token against redb sessions table.', response: '{ "token": "kry_...", "operator": { "id": "OP-04" } }' },
  { method: 'POST', path: '/api/v1/auth/logout', desc: 'Revoke active Bearer session token in redb.', response: '{ "ok": true, "revoked": true }' },
  { method: 'GET', path: '/api/v1/health', desc: 'Backend service, SLA & ML inference liveness probe.', response: '{ "status": "NOMINAL", "sla": 99.94, "uptimeSec": 842100 }' },
  { method: 'GET', path: '/api/v1/sync/status', desc: 'Current monotonic redb mutation sequence for live sync/polling.', response: '{ "seq": 14, "scope": "ledger", "ts": "14:22 UTC" }' },
  { method: 'GET', path: '/api/v1/metrics', desc: 'Shift-scoped KPIs, live on-hand valuation, excess capital & series.', response: '{ "shift": "A", "onHandValuation": 1050776, "qtdPoolM": 18.42, "series": [...] }' },
  { method: 'GET', path: '/api/v1/ledger', desc: 'Fetch all PC hardware SKUs directly from redb.', response: '{ "items": [{ "id": "KRY-5090-FE", "stock": 42, "version": 1, "status": "Critical" }] }' },
  { method: 'POST', path: '/api/v1/orders', desc: 'Create requisition in redb (requires Idempotency-Key header).', response: '{ "id": "KRY-8821-RQ", "version": 1, "status": "Pending Approval" }' },
  { method: 'POST', path: '/api/v1/orders/:id/action', desc: 'APPROVE_PO / FLAG_AUDIT / OVERRIDE_QTY / PO_STAGE / SPLIT_PO / ADJUST_STOCK (If-Match -> 409 on conflict).', response: '{ "skuId": "KRY-5090-FE", "version": 2, "newStatus": "In Transit" }' },
  { method: 'POST', path: '/api/v1/orders/bulk', desc: 'Execute bulk action in redb (requires Idempotency-Key header).', response: '{ "processed": 4, "action": "APPROVE_PO" }' },
  { method: 'GET', path: '/api/v1/logistics/routes', desc: 'Retrieve hubs and shipments directly from redb.', response: '{ "hubs": [...], "shipments": [...], "disruptions": ["RTM", "TPE"] }' },
  { method: 'POST', path: '/api/v1/logistics/reroute', desc: 'Autonomous corridor reroute persisted in redb.', response: '{ "shipmentId": "SHP-9043-PC", "status": "Rerouted", "newCorridor": "MUC -> AUS" }' },
  { method: 'GET', path: '/api/v1/suppliers', desc: 'Fetch Tier-1/Tier-2 silicon vendors + 6m OTD trends from redb.', response: '{ "suppliers": [{ "id": "SUP-01", "otd": 98.9, "otdTrend6m": [...] }] }' },
  { method: 'GET', path: '/api/v1/audit', desc: 'Fetch immutable persisted audit log (latest 120) from redb.', response: '{ "entries": [{ "id": 1, "category": "PO", "entityId": "KRY-5090-FE" }] }' },
  { method: 'GET', path: '/api/v1/alerts/state', desc: 'Fetch acknowledged alerts, snoozes & live decision feed from redb.', response: '{ "ackedAlerts": [], "snoozedAlerts": {}, "decisionFeed": [...] }' },
  { method: 'POST', path: '/api/v1/alerts/ack', desc: 'Persist alert acknowledgment in redb.', response: '{ "ackedAlerts": [...], "snoozedAlerts": {}, "decisionFeed": [...] }' },
  { method: 'POST', path: '/api/v1/alerts/snooze', desc: 'Persist 1h alert snooze in redb.', response: '{ "ackedAlerts": [...], "snoozedAlerts": { "KRY-5090-FE": 179... } }' },
  { method: 'POST', path: '/api/v1/state/undo', desc: 'Persist Undo rollback directly in redb and log to audit_log.', response: '{ "ok": true, "kind": "sku_action" }' },
  { method: 'POST', path: '/api/v1/simulator/commit', desc: 'Commit simulated reorder policy (Headers: Idempotency-Key, If-Match).', response: '{ "skuId": "KRY-5090-FE", "version": 2, "reorderPoint": 139, "batchQty": 274 }' },
  { method: 'GET', path: '/api/v1/engine/health', desc: 'Native Rust inference engine health, version, schema hash & p99 latency.', response: '{ "model_version": "rust-native-v2", "feature_schema_hash": "0x9A4F2C18", "p99_inference_us": 420, "fallback_active": false, "drift_status": "NOMINAL" }' },
  { method: 'POST', path: '/api/v1/engine/infer', desc: 'Single-SKU native Rust DLL EOQ, delay & late-risk prediction.', response: '{ "verdict": "EXPEDITE_AIR", "riskScore": 97, "recommendedEoq": 243, "predictedDelayDays": 2.1, "lateRiskPct": 60.5 }' },
  { method: 'POST', path: '/api/v1/engine/batch', desc: 'Batch native Rust DLL scoring across all SKUs in redb.', response: '[{ "id": "KRY-5090-FE", "recommendedEoq": 243, "predictedDelayDays": 2.1, "lateRiskPct": 60.5, "verdict": "EXPEDITE_AIR" }]' },
  { method: 'POST', path: '/api/v1/engine/simulate', desc: 'Read-only What-If disruption simulation across all 3 native Rust DLLs.', response: '{ "skuId": "KRY-5090-FE", "baseline": {...}, "simulated": {...}, "deltas": {...}, "inferenceUs": 680 }' },
  { method: 'POST', path: '/api/v1/dev/reset', desc: 'Re-seed redb tables cleanly to initial demo state.', response: '{ "reset": true, "skus": 20, "shipments": 10 }' },
  { method: 'WS', path: '/ws/telemetry', desc: 'Real-time invalidation events + live stock deltas from redb.', response: '{ "type": "invalidate", "seq": 14, "scope": "ledger", "ts": "14:22 UTC" }' },
];

/* ============================================================================
 * PHASE 2: BOM DEPENDENCY GRAPH, PO LIFECYCLE & LANDED COST / MOQ ENGINE
 * ============================================================================ */
export const L4_CAPEX_THRESHOLD_USD = 250_000;

export const L4_REASON_CODES = [
  'Expedite Assembly',
  'Yield Drop Hedge',
  'Contract Pre-Buy',
  'Manual Override',
] as const;

export const PO_LIFECYCLE_STEPS = [
  { id: 'DRAFT', label: 'DRAFT' },
  { id: 'ISSUED', label: 'ISSUED' },
  { id: 'IN_TRANSIT', label: 'IN TRANSIT' },
  { id: 'GRN_RECEIVED', label: 'GRN RCVD' },
  { id: 'MATCHED_3WAY', label: '3-WAY MATCH' },
] as const;

/** Maps parent finished SKU -> required upstream component SKUs. */
export const BOM_PARENTS: Record<string, string[]> = {
  'KRY-5090-FE': ['KRY-CWOS-L', 'KRY-G7-32G', 'KRY-VC-5090', 'KRY-PCB-24L'],
  'KRY-5080-OC': ['KRY-HBM3E-8', 'KRY-PCB-24L'],
  'KRY-X870-E': ['KRY-VRM-110A'],
  'KRY-PSU-1600': ['KRY-VRM-110A'],
};

/** Reverse map: upstream component SKU -> downstream finished SKUs dependent on it. */
export const BOM_CHILDREN: Record<string, string[]> = (() => {
  const rev: Record<string, string[]> = {};
  for (const [parent, children] of Object.entries(BOM_PARENTS)) {
    for (const child of children) {
      if (!rev[child]) rev[child] = [];
      rev[child].push(parent);
    }
  }
  return rev;
})();

export const getDefaultPoLifecycle = (item: LedgerItem): NonNullable<LedgerItem['poLifecycle']> => {
  if (item.poLifecycle) return item.poLifecycle;
  if (item.status === 'In Transit') return 'IN_TRANSIT';
  if (item.status === 'Pending Approval') return 'PENDING_L4';
  if (item.status === 'Critical' || item.status === 'Restock Alert') return 'DRAFT';
  return 'NONE';
};

export const generatePoId = (skuId: string): string => {
  let hash = 0;
  for (let i = 0; i < skuId.length; i++) {
    hash = (hash * 31 + skuId.charCodeAt(i)) % 9000;
  }
  return `PO-2026-${String(1000 + hash).padStart(4, '0')}`;
};

export interface LandedCostBreakdown {
  baseUnit: number;
  freightUnit: number;
  freightPct: number;
  tariffUnit: number;
  tariffPct: number;
  rebatePct: number;
  rebateUnit: number;
  landedUnit: number;
  baseTotal: number;
  totalLanded: number;
  corridorLabel: string;
}

const HUB_CORRIDOR_RATES: Record<string, { freightPct: number; tariffPct: number; label: string }> = {
  SZX: { freightPct: 3.8, tariffPct: 7.5, label: 'CN → US (Air/Ocean)' },
  TPE: { freightPct: 3.2, tariffPct: 2.5, label: 'TW → US (Tech Corridor)' },
  ICN: { freightPct: 3.0, tariffPct: 1.5, label: 'KR → US (APAC Express)' },
  NRT: { freightPct: 2.9, tariffPct: 1.5, label: 'JP → US (Trans-Pac)' },
  PEN: { freightPct: 2.8, tariffPct: 1.0, label: 'MY → US (OSAT Hub)' },
  SIN: { freightPct: 2.7, tariffPct: 1.0, label: 'SG → US (Free Port)' },
  MUC: { freightPct: 2.6, tariffPct: 3.0, label: 'DE → US (EU Air)' },
  RTM: { freightPct: 2.4, tariffPct: 3.0, label: 'NL → US (Trans-Atl)' },
  LAX: { freightPct: 0.9, tariffPct: 0.0, label: 'US Domestic (West)' },
  AUS: { freightPct: 0.4, tariffPct: 0.0, label: 'US Domestic (Local)' },
};

export const computeLandedCost = (item: LedgerItem, qty: number): LandedCostBreakdown => {
  const rate = HUB_CORRIDOR_RATES[item.shipFromHub] || {
    freightPct: 2.5,
    tariffPct: 2.0,
    label: `${item.shipFromHub} → AUS`,
  };
  const baseUnit = item.unitCost;
  const freightPct = item.status === 'Critical' ? rate.freightPct + 1.2 : rate.freightPct;
  const tariffPct = rate.tariffPct;
  const rebatePct = qty >= 1000 ? 7 : qty >= 500 ? 4 : 0;

  const freightUnit = Number(((baseUnit * freightPct) / 100).toFixed(2));
  const tariffUnit = Number(((baseUnit * tariffPct) / 100).toFixed(2));
  const rebateUnit = Number(((baseUnit * rebatePct) / 100).toFixed(2));
  const landedUnit = Math.max(0.01, Number((baseUnit + freightUnit + tariffUnit - rebateUnit).toFixed(2)));

  return {
    baseUnit,
    freightUnit,
    freightPct: Number(freightPct.toFixed(1)),
    tariffUnit,
    tariffPct,
    rebatePct,
    rebateUnit,
    landedUnit,
    baseTotal: baseUnit * qty,
    totalLanded: landedUnit * qty,
    corridorLabel: rate.label,
  };
};

export const estimateDaysOfSupply = (item: LedgerItem): number => {
  const burn = item.burnRate14d;
  if (!burn || burn.length < 2) return 30;
  const daily = Math.max(0.25, (burn[0] - burn[burn.length - 1]) / (burn.length - 1));
  return Math.round(item.stock / daily);
};

/* ============================================================================
 * PHASE 3: DUAL-SOURCING SPLIT-PO ALLOCATION MAP
 * ============================================================================ */
export interface BackupSupplierSpec {
  supplier: string;
  costDeltaPct: number;
  ltDeltaDays: number;
  otd: number;
}

export const BACKUP_SUPPLIER_MAP: Record<string, BackupSupplierSpec> = {
  'KRY-G7-32G': { supplier: 'Micron Memory Group', costDeltaPct: 3.5, ltDeltaDays: -2.5, otd: 95.8 },
  'KRY-HBM3E-8': { supplier: 'Micron Memory Group', costDeltaPct: 4.0, ltDeltaDays: -2.0, otd: 95.8 },
  'KRY-5090-FE': { supplier: 'Delta Electronics', costDeltaPct: 5.0, ltDeltaDays: -3.0, otd: 95.1 },
  'KRY-CWOS-L': { supplier: 'ASE OSAT Packaging', costDeltaPct: 6.5, ltDeltaDays: -4.0, otd: 96.4 },
  'KRY-VC-5090': { supplier: 'Delta Electronics', costDeltaPct: 2.5, ltDeltaDays: -1.5, otd: 95.1 },
};

export interface DualSourceMetrics {
  backupName: string;
  primaryPct: number;
  backupPct: number;
  primaryQty: number;
  backupQty: number;
  blendedUnitCost: number;
  blendedLeadTime: number;
  blendedOtd: number;
}

export const computeDualSourceMetrics = (
  item: LedgerItem,
  qty: number,
  backupSplitPct: number
): DualSourceMetrics | null => {
  const spec = BACKUP_SUPPLIER_MAP[item.id];
  if (!spec) return null;
  const bPct = Math.max(0, Math.min(50, backupSplitPct));
  const pPct = 100 - bPct;
  const bRatio = bPct / 100;
  const pRatio = pPct / 100;
  const backupQty = Math.round(qty * bRatio);
  const primaryQty = qty - backupQty;
  const backupUnitCost = item.unitCost * (1 + spec.costDeltaPct / 100);
  const backupLeadTime = Math.max(3, item.leadTimeDays + spec.ltDeltaDays);
  // Dual-sourcing also adds a small supply-redundancy OTD cushion when split >= 30%.
  const diversityBonus = bPct >= 30 ? 0.6 : 0;

  return {
    backupName: spec.supplier,
    primaryPct: pPct,
    backupPct: bPct,
    primaryQty,
    backupQty,
    blendedUnitCost: Number((item.unitCost * pRatio + backupUnitCost * bRatio).toFixed(2)),
    blendedLeadTime: Number((item.leadTimeDays * pRatio + backupLeadTime * bRatio).toFixed(1)),
    blendedOtd: Number(Math.min(99.6, item.reliability * pRatio + spec.otd * bRatio + diversityBonus).toFixed(1)),
  };
};
