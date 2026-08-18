import type { Capability } from "./suppliers";

/**
 * The product catalogue and its bill of materials.
 *
 * The important structural fact: `children` points from a part to other parts,
 * so `Part -[:CONTAINS]-> Part` is *recursive and of unknown depth*. A phone's
 * SoC package contains a die, which contains a wafer, which consumes quartz
 * from one valley in North Carolina. Nothing in this file declares "level 1",
 * "level 2" or "level 3"; the depth is whatever the data turns out to be, and
 * queries discover it rather than assume it.
 *
 * A few sourcing decisions are pinned by hand (`sources`) rather than left to
 * the seeder. Those are the scenarios the app exists to surface - a genuine
 * single point of failure, and two vendors that look independent but share a
 * parent. Leaving them to chance would make the demo unreliable.
 */

export interface PartSourceSpec {
  facilityId: string;
  sharePct: number;
  leadTimeDays: number;
}

export interface PartSpec {
  pn: string;
  name: string;
  category: string;
  /** The kind of plant that can build this part. */
  capability: Capability;
  standardCostUsd: number;
  /** Sub-parts consumed per unit of this part. */
  children?: { pn: string; qty: number }[];
  /** Raw materials consumed per unit. */
  materials?: { id: string; gramsPerUnit: number }[];
  /** Hand-pinned sourcing. Takes priority over `sourceCount`. */
  sources?: PartSourceSpec[];
  /** How many plants the seeder should spread this part across. */
  sourceCount?: number;
}

export interface ProductSpec {
  sku: string;
  name: string;
  line: string;
  category: string;
  msrpUsd: number;
  unitsPerMonth: number;
  launchYear: number;
  children: { pn: string; qty: number }[];
}

// ===========================================================================
// Tier 0 - inputs that every semiconductor on earth depends on.
// These are what make an upstream shock cross into every product line.
// ===========================================================================
const FOUNDATION: PartSpec[] = [
  {
    pn: "PN-WAFER-300", name: "300 mm prime silicon wafer", category: "Semiconductor input",
    capability: "chemical", standardCostUsd: 118, sourceCount: 3,
    materials: [{ id: "MAT-QZ", gramsPerUnit: 240 }, { id: "MAT-PSI", gramsPerUnit: 1350 }],
  },
  {
    pn: "PN-PHOTORESIST", name: "ArF immersion photoresist (1 L lot)", category: "Semiconductor input",
    capability: "chemical", standardCostUsd: 940,
    materials: [{ id: "MAT-PDR", gramsPerUnit: 1000 }],
    // Pinned single source: one plant in Yokkaichi supplies the whole model.
    sources: [{ facilityId: "FAC-ZKM-YKK1", sharePct: 100, leadTimeDays: 84 }],
  },
  {
    pn: "PN-NEON-GAS", name: "Semiconductor-grade neon (m3)", category: "Industrial gas",
    capability: "industrial-gas", standardCostUsd: 61,
    materials: [{ id: "MAT-NEON", gramsPerUnit: 900 }],
    sources: [{ facilityId: "FAC-OIG-ODS1", sharePct: 100, leadTimeDays: 62 }],
  },
  {
    pn: "PN-SUBSTRATE-ABF", name: "ABF build-up package substrate", category: "Substrate",
    capability: "pcb-substrate", standardCostUsd: 7.4, sourceCount: 2,
    materials: [{ id: "MAT-CU", gramsPerUnit: 3.1 }, { id: "MAT-FLP", gramsPerUnit: 0.8 }],
  },
  {
    pn: "PN-TIM-FILM", name: "Thermal interface film", category: "Thermal",
    capability: "chemical", standardCostUsd: 0.9, sourceCount: 2,
    materials: [{ id: "MAT-FLP", gramsPerUnit: 0.4 }],
  },
];

/** Every logic die shares the same three upstream inputs. */
const dieInputs = (waferQty: number) => [
  { pn: "PN-WAFER-300", qty: waferQty },
  { pn: "PN-PHOTORESIST", qty: 0.004 },
  { pn: "PN-NEON-GAS", qty: 0.06 },
];

// ===========================================================================
// Tier 1 - silicon dies.
// ===========================================================================
const DIES: PartSpec[] = [
  {
    pn: "PN-DIE-SOC-N3", name: "Kestrel K3 application processor die (3 nm)", category: "Logic die",
    capability: "wafer-fab", standardCostUsd: 96, children: dieInputs(0.0016),
    materials: [{ id: "MAT-GA", gramsPerUnit: 0.02 }],
    // Leading-edge nodes really do come from one campus.
    sources: [{ facilityId: "FAC-FSW-HSZ1", sharePct: 100, leadTimeDays: 112 }],
  },
  {
    pn: "PN-DIE-SOC-N5", name: "Kestrel K2 application processor die (5 nm)", category: "Logic die",
    capability: "wafer-fab", standardCostUsd: 58, children: dieInputs(0.0021),
    sources: [
      { facilityId: "FAC-FSW-HSZ2", sharePct: 72, leadTimeDays: 98 },
      { facilityId: "FAC-FSW-TNN1", sharePct: 28, leadTimeDays: 104 },
    ],
  },
  { pn: "PN-DIE-MODEM", name: "5G baseband modem die (4 nm)", category: "Logic die", capability: "wafer-fab", standardCostUsd: 34, children: dieInputs(0.0018), sourceCount: 2 },
  { pn: "PN-DIE-DRAM", name: "LPDDR5X DRAM die (16 Gb)", category: "Memory die", capability: "wafer-fab", standardCostUsd: 4.2, children: dieInputs(0.0009), sourceCount: 2 },
  { pn: "PN-DIE-NAND", name: "3D NAND die (232-layer, 1 Tb)", category: "Memory die", capability: "wafer-fab", standardCostUsd: 6.8, children: dieInputs(0.0011), sourceCount: 2 },
  { pn: "PN-DIE-PMIC", name: "Power management die", category: "Analog die", capability: "wafer-fab", standardCostUsd: 2.1, children: dieInputs(0.0006), sourceCount: 3 },
  { pn: "PN-DIE-DDIC", name: "Display driver die", category: "Analog die", capability: "wafer-fab", standardCostUsd: 3.3, children: dieInputs(0.0007), sourceCount: 2 },
  { pn: "PN-DIE-IMG", name: "Stacked CMOS image sensor die", category: "Sensor die", capability: "wafer-fab", standardCostUsd: 11.5, children: dieInputs(0.0014), sourceCount: 2 },
  {
    pn: "PN-DIE-RF-PA", name: "GaAs RF power amplifier die", category: "RF die", capability: "wafer-fab",
    standardCostUsd: 1.9, children: dieInputs(0.0005), sourceCount: 2,
    materials: [{ id: "MAT-GA", gramsPerUnit: 0.6 }],
  },
  { pn: "PN-DIE-WIFI", name: "Wi-Fi 7 / Bluetooth combo die", category: "Logic die", capability: "wafer-fab", standardCostUsd: 5.6, children: dieInputs(0.0008), sourceCount: 2 },
  { pn: "PN-DIE-TOUCH", name: "Touch controller die", category: "Analog die", capability: "wafer-fab", standardCostUsd: 1.4, children: dieInputs(0.0005), sourceCount: 2 },
  { pn: "PN-DIE-BMS", name: "Battery management die", category: "Analog die", capability: "wafer-fab", standardCostUsd: 1.7, children: dieInputs(0.0005), sourceCount: 2 },
  { pn: "PN-DIE-AUDIO", name: "Audio codec die", category: "Analog die", capability: "wafer-fab", standardCostUsd: 1.2, children: dieInputs(0.0004), sourceCount: 2 },
  { pn: "PN-DIE-IMU", name: "6-axis MEMS IMU die", category: "Sensor die", capability: "wafer-fab", standardCostUsd: 0.9, children: dieInputs(0.0004), sourceCount: 2 },
  { pn: "PN-DIE-NFC", name: "NFC / secure element die", category: "Logic die", capability: "wafer-fab", standardCostUsd: 1.1, children: dieInputs(0.0004), sourceCount: 2 },
  {
    pn: "PN-DIE-SIC-PWR", name: "Silicon-carbide power die", category: "Power die", capability: "wafer-fab",
    standardCostUsd: 14.2, children: dieInputs(0.0022), sourceCount: 2,
    materials: [{ id: "MAT-SIC", gramsPerUnit: 6 }],
  },
];

// ===========================================================================
// Tier 2 - packaged semiconductors.
// ===========================================================================
const pkg = (
  pn: string, name: string, cost: number, children: { pn: string; qty: number }[],
  extra: Partial<PartSpec> = {},
): PartSpec => ({
  pn, name, category: "Packaged semiconductor", capability: "advanced-packaging",
  standardCostUsd: cost, sourceCount: 2,
  children: [...children, { pn: "PN-SUBSTRATE-ABF", qty: 1 }, { pn: "PN-TIM-FILM", qty: 1 }],
  materials: [{ id: "MAT-AU", gramsPerUnit: 0.012 }],
  ...extra,
});

const PACKAGES: PartSpec[] = [
  pkg("PN-PKG-SOC-K3", "K3 application processor (FCBGA)", 128, [{ pn: "PN-DIE-SOC-N3", qty: 1 }]),
  pkg("PN-PKG-SOC-K2", "K2 application processor (FCBGA)", 79, [{ pn: "PN-DIE-SOC-N5", qty: 1 }]),
  pkg("PN-PKG-MODEM", "5G modem package", 46, [{ pn: "PN-DIE-MODEM", qty: 1 }]),
  pkg("PN-PKG-DRAM-12", "LPDDR5X 12 GB package", 41, [{ pn: "PN-DIE-DRAM", qty: 6 }]),
  pkg("PN-PKG-DRAM-8", "LPDDR5X 8 GB package", 28, [{ pn: "PN-DIE-DRAM", qty: 4 }]),
  pkg("PN-PKG-NAND-256", "256 GB NAND package", 22, [{ pn: "PN-DIE-NAND", qty: 2 }]),
  pkg("PN-PKG-NAND-512", "512 GB NAND package", 39, [{ pn: "PN-DIE-NAND", qty: 4 }]),
  pkg("PN-PKG-PMIC", "Power management IC", 3.6, [{ pn: "PN-DIE-PMIC", qty: 1 }]),
  pkg("PN-PKG-DDIC", "Display driver IC", 5.1, [{ pn: "PN-DIE-DDIC", qty: 1 }]),
  pkg("PN-PKG-WIFI", "Wi-Fi 7 combo module", 8.9, [{ pn: "PN-DIE-WIFI", qty: 1 }]),
  pkg("PN-PKG-AUDIO", "Audio codec package", 2.4, [{ pn: "PN-DIE-AUDIO", qty: 1 }]),
  pkg("PN-PKG-NFC", "NFC secure element package", 2.2, [{ pn: "PN-DIE-NFC", qty: 1 }]),
  pkg("PN-PKG-IMU", "6-axis IMU package", 1.8, [{ pn: "PN-DIE-IMU", qty: 1 }]),
  pkg("PN-PKG-BMS", "Battery management IC", 3.1, [{ pn: "PN-DIE-BMS", qty: 1 }]),
  pkg("PN-PKG-TOUCH", "Touch controller package", 2.6, [{ pn: "PN-DIE-TOUCH", qty: 1 }]),
  pkg("PN-PKG-SIC", "SiC traction power module", 27, [{ pn: "PN-DIE-SIC-PWR", qty: 6 }]),
];

// ===========================================================================
// Tier 2 - magnetics. The single point of failure the whole demo hinges on.
// ===========================================================================
const MAGNETICS: PartSpec[] = [
  {
    pn: "PN-MAG-N52H", name: "N52H sintered NdFeB magnet", category: "Magnet", capability: "magnet",
    standardCostUsd: 0.62,
    materials: [{ id: "MAT-ND", gramsPerUnit: 2.4 }, { id: "MAT-DY", gramsPerUnit: 0.31 }],
    // One plant, in the same region that refines the neodymium it consumes.
    sources: [{ facilityId: "FAC-YHM-IMN1", sharePct: 100, leadTimeDays: 56 }],
  },
  {
    pn: "PN-MAG-SMCO", name: "Sm-Co magnet (qualified alternate)", category: "Magnet", capability: "magnet",
    standardCostUsd: 1.34, materials: [{ id: "MAT-CO", gramsPerUnit: 1.7 }],
    sources: [
      { facilityId: "FAC-YHM-IMN2", sharePct: 65, leadTimeDays: 49 },
      { facilityId: "FAC-HJP-KR1", sharePct: 35, leadTimeDays: 38 },
    ],
  },
  {
    pn: "PN-MAG-FERRITE", name: "Ferrite magnet (de-rated alternate)", category: "Magnet", capability: "magnet",
    standardCostUsd: 0.11, sourceCount: 2,
  },
  { pn: "PN-COIL-VC", name: "Voice coil winding", category: "Electromechanical", capability: "precision-machining", standardCostUsd: 0.24, sourceCount: 3, materials: [{ id: "MAT-CU", gramsPerUnit: 1.9 }] },
];

// ===========================================================================
// Tier 2/3 - camera chain.
// ===========================================================================
const CAMERA: PartSpec[] = [
  {
    pn: "PN-SENS-50MP", name: "50 MP image sensor module", category: "Camera", capability: "camera-module",
    standardCostUsd: 19.4, children: [{ pn: "PN-DIE-IMG", qty: 1 }, { pn: "PN-FILTER-IR", qty: 1 }],
    // Looks dual-sourced. Both plants sit in Kumamoto AND under Zenkai Holdings.
    sources: [
      { facilityId: "FAC-KID-KUM1", sharePct: 58, leadTimeDays: 70 },
      { facilityId: "FAC-ZKO-KUM1", sharePct: 42, leadTimeDays: 74 },
    ],
  },
  { pn: "PN-SENS-12MP", name: "12 MP image sensor module", category: "Camera", capability: "camera-module", standardCostUsd: 7.2, children: [{ pn: "PN-DIE-IMG", qty: 1 }, { pn: "PN-FILTER-IR", qty: 1 }], sourceCount: 3 },
  { pn: "PN-FILTER-IR", name: "IR cut filter", category: "Optics", capability: "camera-module", standardCostUsd: 0.35, sourceCount: 3 },
  { pn: "PN-LENS-7P", name: "7-element aspheric lens stack", category: "Optics", capability: "camera-module", standardCostUsd: 4.8, sourceCount: 2 },
  { pn: "PN-LENS-5P", name: "5-element lens stack", category: "Optics", capability: "camera-module", standardCostUsd: 2.1, sourceCount: 3 },
  { pn: "PN-ACT-VCM", name: "VCM autofocus actuator", category: "Electromechanical", capability: "precision-machining", standardCostUsd: 1.6, children: [{ pn: "PN-MAG-N52H", qty: 1 }, { pn: "PN-COIL-VC", qty: 1 }], sourceCount: 2 },
  { pn: "PN-ACT-OIS", name: "Optical image stabilisation actuator", category: "Electromechanical", capability: "precision-machining", standardCostUsd: 3.9, children: [{ pn: "PN-MAG-N52H", qty: 2 }, { pn: "PN-COIL-VC", qty: 2 }], sourceCount: 2 },
  { pn: "PN-CAM-HOUSING", name: "Camera housing and shield can", category: "Mechanical", capability: "precision-machining", standardCostUsd: 0.7, sourceCount: 3 },
  { pn: "PN-CAM-MAIN", name: "Main camera module (50 MP, OIS)", category: "Camera module", capability: "camera-module", standardCostUsd: 32, sourceCount: 2, children: [{ pn: "PN-SENS-50MP", qty: 1 }, { pn: "PN-LENS-7P", qty: 1 }, { pn: "PN-ACT-VCM", qty: 1 }, { pn: "PN-ACT-OIS", qty: 1 }, { pn: "PN-CAM-HOUSING", qty: 1 }] },
  { pn: "PN-CAM-ULTRAWIDE", name: "Ultra-wide camera module", category: "Camera module", capability: "camera-module", standardCostUsd: 13, sourceCount: 2, children: [{ pn: "PN-SENS-12MP", qty: 1 }, { pn: "PN-LENS-5P", qty: 1 }, { pn: "PN-ACT-VCM", qty: 1 }, { pn: "PN-CAM-HOUSING", qty: 1 }] },
  { pn: "PN-CAM-TELE", name: "Periscope telephoto module", category: "Camera module", capability: "camera-module", standardCostUsd: 24, sourceCount: 2, children: [{ pn: "PN-SENS-12MP", qty: 1 }, { pn: "PN-LENS-7P", qty: 1 }, { pn: "PN-ACT-OIS", qty: 1 }, { pn: "PN-CAM-HOUSING", qty: 1 }] },
  { pn: "PN-CAM-FRONT", name: "Front camera module", category: "Camera module", capability: "camera-module", standardCostUsd: 6.4, sourceCount: 3, children: [{ pn: "PN-SENS-12MP", qty: 1 }, { pn: "PN-LENS-5P", qty: 1 }, { pn: "PN-CAM-HOUSING", qty: 1 }] },
];

// ===========================================================================
// Tier 2/3 - display chain.
// ===========================================================================
const DISPLAY: PartSpec[] = [
  { pn: "PN-EMITTER-SET", name: "OLED emitter material set", category: "Display material", capability: "chemical", standardCostUsd: 2.9, sourceCount: 2, materials: [{ id: "MAT-OLE", gramsPerUnit: 0.4 }] },
  { pn: "PN-TFT-BACKPLANE", name: "LTPO TFT backplane", category: "Display", capability: "display-fab", standardCostUsd: 11.2, sourceCount: 2, materials: [{ id: "MAT-IN", gramsPerUnit: 0.9 }, { id: "MAT-PI", gramsPerUnit: 2.2 }] },
  { pn: "PN-POLARIZER", name: "Circular polariser film", category: "Display", capability: "display-fab", standardCostUsd: 1.8, sourceCount: 3 },
  { pn: "PN-TFE-STACK", name: "Thin-film encapsulation stack", category: "Display", capability: "display-fab", standardCostUsd: 2.4, sourceCount: 2 },
  { pn: "PN-COVER-GLASS", name: "Ion-exchanged cover glass", category: "Mechanical", capability: "precision-machining", standardCostUsd: 4.1, sourceCount: 3 },
  { pn: "PN-TOUCH-DIG", name: "On-cell touch digitiser", category: "Display", capability: "display-fab", standardCostUsd: 3.2, sourceCount: 2, materials: [{ id: "MAT-IN", gramsPerUnit: 0.5 }] },
  { pn: "PN-OLED-61", name: '6.1" LTPO OLED panel', category: "Display panel", capability: "display-fab", standardCostUsd: 47, children: [{ pn: "PN-TFT-BACKPLANE", qty: 1 }, { pn: "PN-EMITTER-SET", qty: 1 }, { pn: "PN-POLARIZER", qty: 1 }, { pn: "PN-TFE-STACK", qty: 1 }], sources: [{ facilityId: "FAC-HJD-GUM1", sharePct: 62, leadTimeDays: 45 }, { facilityId: "FAC-SOE-SUZ1", sharePct: 38, leadTimeDays: 41 }] },
  { pn: "PN-OLED-67", name: '6.7" OLED panel', category: "Display panel", capability: "display-fab", standardCostUsd: 39, children: [{ pn: "PN-TFT-BACKPLANE", qty: 1 }, { pn: "PN-EMITTER-SET", qty: 1 }, { pn: "PN-POLARIZER", qty: 1 }], sourceCount: 2 },
  { pn: "PN-OLED-110", name: '11" tablet OLED panel', category: "Display panel", capability: "display-fab", standardCostUsd: 78, children: [{ pn: "PN-TFT-BACKPLANE", qty: 1 }, { pn: "PN-EMITTER-SET", qty: 2 }, { pn: "PN-POLARIZER", qty: 1 }, { pn: "PN-TFE-STACK", qty: 1 }], sourceCount: 2 },
  { pn: "PN-OLED-140", name: '14" notebook OLED panel', category: "Display panel", capability: "display-fab", standardCostUsd: 121, children: [{ pn: "PN-TFT-BACKPLANE", qty: 1 }, { pn: "PN-EMITTER-SET", qty: 2 }, { pn: "PN-POLARIZER", qty: 1 }, { pn: "PN-TFE-STACK", qty: 1 }], sourceCount: 2 },
  { pn: "PN-OLED-160", name: '16" notebook OLED panel', category: "Display panel", capability: "display-fab", standardCostUsd: 168, children: [{ pn: "PN-TFT-BACKPLANE", qty: 1 }, { pn: "PN-EMITTER-SET", qty: 3 }, { pn: "PN-POLARIZER", qty: 1 }, { pn: "PN-TFE-STACK", qty: 1 }], sourceCount: 2 },
  { pn: "PN-OLED-19", name: '1.9" wearable OLED panel', category: "Display panel", capability: "display-fab", standardCostUsd: 14, children: [{ pn: "PN-TFT-BACKPLANE", qty: 1 }, { pn: "PN-EMITTER-SET", qty: 1 }], sourceCount: 2 },
  { pn: "PN-MICRO-OLED", name: "4K micro-OLED display (per eye)", category: "Display panel", capability: "display-fab", standardCostUsd: 195, children: [{ pn: "PN-TFT-BACKPLANE", qty: 1 }, { pn: "PN-EMITTER-SET", qty: 1 }, { pn: "PN-TFE-STACK", qty: 1 }], sources: [{ facilityId: "FAC-HJD-GUM1", sharePct: 100, leadTimeDays: 88 }] },
];

// ===========================================================================
// Tier 2/3 - energy.
// ===========================================================================
const BATTERY: PartSpec[] = [
  { pn: "PN-CATHODE-NMC", name: "NMC811 cathode active material", category: "Battery material", capability: "chemical", standardCostUsd: 6.2, sourceCount: 2, materials: [{ id: "MAT-CO", gramsPerUnit: 4.1 }, { id: "MAT-NI", gramsPerUnit: 28 }, { id: "MAT-LI", gramsPerUnit: 7.3 }] },
  { pn: "PN-ANODE-GRAPHITE", name: "Spherical graphite anode", category: "Battery material", capability: "chemical", standardCostUsd: 2.8, sourceCount: 2, materials: [{ id: "MAT-GR", gramsPerUnit: 34 }] },
  { pn: "PN-SEPARATOR", name: "Ceramic-coated separator film", category: "Battery material", capability: "chemical", standardCostUsd: 1.4, sourceCount: 2 },
  { pn: "PN-ELECTROLYTE", name: "LiPF6 electrolyte", category: "Battery material", capability: "chemical", standardCostUsd: 1.1, sourceCount: 2, materials: [{ id: "MAT-FLP", gramsPerUnit: 3.2 }, { id: "MAT-LI", gramsPerUnit: 1.4 }] },
  { pn: "PN-CELL-4500", name: "4500 mAh Li-ion pouch cell", category: "Battery cell", capability: "battery-cell", standardCostUsd: 14.6, sourceCount: 2, children: [{ pn: "PN-CATHODE-NMC", qty: 1 }, { pn: "PN-ANODE-GRAPHITE", qty: 1 }, { pn: "PN-SEPARATOR", qty: 1 }, { pn: "PN-ELECTROLYTE", qty: 1 }] },
  { pn: "PN-CELL-6000", name: "6000 mAh Li-ion cell", category: "Battery cell", capability: "battery-cell", standardCostUsd: 19.2, sourceCount: 2, children: [{ pn: "PN-CATHODE-NMC", qty: 1.4 }, { pn: "PN-ANODE-GRAPHITE", qty: 1.4 }, { pn: "PN-SEPARATOR", qty: 1 }, { pn: "PN-ELECTROLYTE", qty: 1.3 }] },
  { pn: "PN-CELL-500", name: "500 mAh wearable cell", category: "Battery cell", capability: "battery-cell", standardCostUsd: 3.4, sourceCount: 2, children: [{ pn: "PN-CATHODE-NMC", qty: 0.2 }, { pn: "PN-ANODE-GRAPHITE", qty: 0.2 }, { pn: "PN-SEPARATOR", qty: 1 }, { pn: "PN-ELECTROLYTE", qty: 0.2 }] },
  { pn: "PN-CELL-90", name: "90 mAh earbud cell", category: "Battery cell", capability: "battery-cell", standardCostUsd: 1.2, sourceCount: 2, children: [{ pn: "PN-CATHODE-NMC", qty: 0.05 }, { pn: "PN-ANODE-GRAPHITE", qty: 0.05 }, { pn: "PN-ELECTROLYTE", qty: 0.05 }] },
  { pn: "PN-CELL-21700", name: "21700 cylindrical cell (e-bike)", category: "Battery cell", capability: "battery-cell", standardCostUsd: 4.9, sourceCount: 2, children: [{ pn: "PN-CATHODE-NMC", qty: 0.6 }, { pn: "PN-ANODE-GRAPHITE", qty: 0.6 }, { pn: "PN-SEPARATOR", qty: 1 }, { pn: "PN-ELECTROLYTE", qty: 0.5 }] },
  { pn: "PN-PCM-PROT", name: "Cell protection circuit module", category: "Electronics", capability: "test-assembly", standardCostUsd: 0.8, sourceCount: 3 },
];

// ===========================================================================
// Tier 2/3 - boards, interconnect, RF, acoustics, mechanical.
// ===========================================================================
const BOARDS: PartSpec[] = [
  { pn: "PN-PCB-HDI-12", name: "12-layer HDI main board", category: "PCB", capability: "pcb-substrate", standardCostUsd: 12.8, materials: [{ id: "MAT-CU", gramsPerUnit: 9.4 }], sources: [{ facilityId: "FAC-JSW-JUR1", sharePct: 55, leadTimeDays: 34 }, { facilityId: "FAC-ARC-NOI1", sharePct: 45, leadTimeDays: 30 }] },
  { pn: "PN-PCB-HDI-10", name: "10-layer HDI board", category: "PCB", capability: "pcb-substrate", standardCostUsd: 8.9, sourceCount: 3, materials: [{ id: "MAT-CU", gramsPerUnit: 7.1 }] },
  { pn: "PN-PCB-RIGID-6", name: "6-layer rigid board", category: "PCB", capability: "pcb-substrate", standardCostUsd: 3.4, sourceCount: 3, materials: [{ id: "MAT-CU", gramsPerUnit: 4.2 }] },
  { pn: "PN-FPC-DISPLAY", name: "Display flexible printed circuit", category: "Interconnect", capability: "connector", standardCostUsd: 1.9, sourceCount: 3, materials: [{ id: "MAT-PI", gramsPerUnit: 1.1 }] },
  { pn: "PN-FPC-CAMERA", name: "Camera flexible printed circuit", category: "Interconnect", capability: "connector", standardCostUsd: 1.4, sourceCount: 3, materials: [{ id: "MAT-PI", gramsPerUnit: 0.8 }] },
  { pn: "PN-FPC-BATTERY", name: "Battery flexible printed circuit", category: "Interconnect", capability: "connector", standardCostUsd: 1.1, sourceCount: 3 },
  { pn: "PN-CONN-USBC", name: "USB-C receptacle", category: "Connector", capability: "connector", standardCostUsd: 0.54, sourceCount: 3, materials: [{ id: "MAT-AU", gramsPerUnit: 0.008 }] },
  { pn: "PN-CONN-BTB", name: "0.35 mm board-to-board connector", category: "Connector", capability: "connector", standardCostUsd: 0.19, sourceCount: 3, materials: [{ id: "MAT-AU", gramsPerUnit: 0.003 }] },
  { pn: "PN-SIM-TRAY", name: "SIM tray assembly", category: "Mechanical", capability: "precision-machining", standardCostUsd: 0.28, sourceCount: 3 },
  { pn: "PN-CABLE-HARNESS", name: "Internal cable harness", category: "Interconnect", capability: "connector", standardCostUsd: 2.2, sourceCount: 3, materials: [{ id: "MAT-CU", gramsPerUnit: 14 }] },
];

const RF: PartSpec[] = [
  { pn: "PN-FILTER-BAW", name: "BAW RF filter", category: "RF", capability: "rf-module", standardCostUsd: 1.3, sourceCount: 2 },
  { pn: "PN-SWITCH-ANT", name: "Antenna switch module", category: "RF", capability: "rf-module", standardCostUsd: 0.75, sourceCount: 2 },
  { pn: "PN-RF-FEM", name: "RF front-end module", category: "RF module", capability: "rf-module", standardCostUsd: 9.4, sourceCount: 2, children: [{ pn: "PN-DIE-RF-PA", qty: 2 }, { pn: "PN-FILTER-BAW", qty: 6 }, { pn: "PN-SWITCH-ANT", qty: 2 }] },
  { pn: "PN-ANT-MMWAVE", name: "mmWave antenna-in-package module", category: "RF module", capability: "rf-module", standardCostUsd: 7.8, sourceCount: 2, children: [{ pn: "PN-SUBSTRATE-ABF", qty: 1 }] },
];

const ACOUSTIC: PartSpec[] = [
  { pn: "PN-SPK-MICRO", name: "Micro speaker (15 x 11 mm)", category: "Acoustic", capability: "test-assembly", standardCostUsd: 1.1, sourceCount: 3, children: [{ pn: "PN-MAG-N52H", qty: 1 }, { pn: "PN-COIL-VC", qty: 1 }] },
  { pn: "PN-SPK-BALANCED", name: "Balanced armature driver", category: "Acoustic", capability: "test-assembly", standardCostUsd: 2.4, sourceCount: 2, children: [{ pn: "PN-MAG-N52H", qty: 1 }, { pn: "PN-COIL-VC", qty: 1 }] },
  { pn: "PN-MIC-MEMS", name: "MEMS microphone", category: "Acoustic", capability: "test-assembly", standardCostUsd: 0.42, sourceCount: 3 },
  { pn: "PN-ACT-LRA", name: "Linear resonant haptic actuator", category: "Electromechanical", capability: "precision-machining", standardCostUsd: 1.8, sourceCount: 2, children: [{ pn: "PN-MAG-N52H", qty: 2 }, { pn: "PN-COIL-VC", qty: 1 }] },
  { pn: "PN-MOTOR-BLDC", name: "250 W brushless hub motor", category: "Electromechanical", capability: "precision-machining", standardCostUsd: 78, sourceCount: 2, children: [{ pn: "PN-MAG-N52H", qty: 28 }, { pn: "PN-COIL-VC", qty: 12 }] },
];

const MECHANICAL: PartSpec[] = [
  { pn: "PN-FRAME-AL", name: "Aluminium mid-frame", category: "Mechanical", capability: "precision-machining", standardCostUsd: 6.7, sourceCount: 3, materials: [{ id: "MAT-AL", gramsPerUnit: 42 }] },
  { pn: "PN-BACK-GLASS", name: "Textured rear glass", category: "Mechanical", capability: "precision-machining", standardCostUsd: 3.2, sourceCount: 3 },
  { pn: "PN-GASKET-SET", name: "IP68 gasket set", category: "Mechanical", capability: "precision-machining", standardCostUsd: 0.44, sourceCount: 3 },
  { pn: "PN-FASTENER-KIT", name: "Fastener and bracket kit", category: "Mechanical", capability: "precision-machining", standardCostUsd: 0.31, sourceCount: 3 },
  { pn: "PN-CHASSIS-CNC", name: "CNC unibody chassis", category: "Mechanical", capability: "precision-machining", standardCostUsd: 38, sourceCount: 2, materials: [{ id: "MAT-AL", gramsPerUnit: 620 }] },
  { pn: "PN-HINGE-ASSY", name: "Notebook hinge assembly", category: "Mechanical", capability: "precision-machining", standardCostUsd: 5.6, sourceCount: 2 },
  { pn: "PN-KEYBOARD", name: "Backlit keyboard assembly", category: "Mechanical", capability: "test-assembly", standardCostUsd: 11.4, sourceCount: 2 },
  { pn: "PN-TRACKPAD", name: "Force-sensing trackpad", category: "Mechanical", capability: "test-assembly", standardCostUsd: 9.2, sourceCount: 2, children: [{ pn: "PN-ACT-LRA", qty: 1 }] },
  { pn: "PN-COOLING-VC", name: "Vapour chamber cooling assembly", category: "Thermal", capability: "precision-machining", standardCostUsd: 7.4, sourceCount: 2, materials: [{ id: "MAT-CU", gramsPerUnit: 46 }] },
  { pn: "PN-ENCLOSURE-BUDS", name: "Earbud shell and charging case", category: "Mechanical", capability: "precision-machining", standardCostUsd: 4.3, sourceCount: 3, children: [{ pn: "PN-MAG-N52H", qty: 4 }] },
  { pn: "PN-STRAP-WATCH", name: "Watch strap and lug set", category: "Mechanical", capability: "precision-machining", standardCostUsd: 3.8, sourceCount: 3 },
  { pn: "PN-FRAME-EBIKE", name: "Aluminium e-bike frame", category: "Mechanical", capability: "precision-machining", standardCostUsd: 142, sourceCount: 2, materials: [{ id: "MAT-AL", gramsPerUnit: 3200 }] },
  { pn: "PN-HEADSET-OPTICS", name: "Pancake optics assembly", category: "Optics", capability: "camera-module", standardCostUsd: 64, sourceCount: 2, children: [{ pn: "PN-LENS-7P", qty: 2 }] },
];

// ===========================================================================
// Tier 1 - the major assemblies that sit directly under a product.
// ===========================================================================
const ASSEMBLIES: PartSpec[] = [
  {
    pn: "PN-ASSY-LOGIC-FLAGSHIP", name: "Flagship logic board assembly", category: "Assembly", capability: "test-assembly",
    standardCostUsd: 268, sourceCount: 2,
    children: [
      { pn: "PN-PCB-HDI-12", qty: 1 }, { pn: "PN-PKG-SOC-K3", qty: 1 }, { pn: "PN-PKG-DRAM-12", qty: 1 },
      { pn: "PN-PKG-NAND-512", qty: 1 }, { pn: "PN-PKG-PMIC", qty: 2 }, { pn: "PN-PKG-WIFI", qty: 1 },
      { pn: "PN-PKG-MODEM", qty: 1 }, { pn: "PN-PKG-AUDIO", qty: 1 }, { pn: "PN-PKG-NFC", qty: 1 },
      { pn: "PN-PKG-IMU", qty: 1 }, { pn: "PN-RF-FEM", qty: 2 }, { pn: "PN-ANT-MMWAVE", qty: 2 },
      { pn: "PN-CONN-BTB", qty: 6 },
    ],
  },
  {
    pn: "PN-ASSY-LOGIC-MIDRANGE", name: "Mid-range logic board assembly", category: "Assembly", capability: "test-assembly",
    standardCostUsd: 152, sourceCount: 2,
    children: [
      { pn: "PN-PCB-HDI-10", qty: 1 }, { pn: "PN-PKG-SOC-K2", qty: 1 }, { pn: "PN-PKG-DRAM-8", qty: 1 },
      { pn: "PN-PKG-NAND-256", qty: 1 }, { pn: "PN-PKG-PMIC", qty: 1 }, { pn: "PN-PKG-WIFI", qty: 1 },
      { pn: "PN-PKG-MODEM", qty: 1 }, { pn: "PN-PKG-AUDIO", qty: 1 }, { pn: "PN-PKG-IMU", qty: 1 },
      { pn: "PN-RF-FEM", qty: 1 }, { pn: "PN-CONN-BTB", qty: 4 },
    ],
  },
  {
    pn: "PN-ASSY-LOGIC-NOTEBOOK", name: "Notebook logic board assembly", category: "Assembly", capability: "test-assembly",
    standardCostUsd: 341, sourceCount: 2,
    children: [
      { pn: "PN-PCB-HDI-12", qty: 1 }, { pn: "PN-PKG-SOC-K3", qty: 1 }, { pn: "PN-PKG-DRAM-12", qty: 2 },
      { pn: "PN-PKG-NAND-512", qty: 2 }, { pn: "PN-PKG-PMIC", qty: 3 }, { pn: "PN-PKG-WIFI", qty: 1 },
      { pn: "PN-PKG-AUDIO", qty: 1 }, { pn: "PN-CONN-BTB", qty: 8 }, { pn: "PN-COOLING-VC", qty: 1 },
    ],
  },
  {
    pn: "PN-ASSY-LOGIC-COMPACT", name: "Compact logic board assembly", category: "Assembly", capability: "test-assembly",
    standardCostUsd: 44, sourceCount: 3,
    children: [
      { pn: "PN-PCB-RIGID-6", qty: 1 }, { pn: "PN-PKG-SOC-K2", qty: 1 }, { pn: "PN-PKG-DRAM-8", qty: 1 },
      { pn: "PN-PKG-PMIC", qty: 1 }, { pn: "PN-PKG-WIFI", qty: 1 }, { pn: "PN-PKG-IMU", qty: 1 },
      { pn: "PN-CONN-BTB", qty: 2 },
    ],
  },
  { pn: "PN-ASSY-DISPLAY-61", name: '6.1" display assembly', category: "Assembly", capability: "display-fab", standardCostUsd: 68, sourceCount: 2, children: [{ pn: "PN-OLED-61", qty: 1 }, { pn: "PN-COVER-GLASS", qty: 1 }, { pn: "PN-TOUCH-DIG", qty: 1 }, { pn: "PN-PKG-DDIC", qty: 1 }, { pn: "PN-FPC-DISPLAY", qty: 1 }] },
  { pn: "PN-ASSY-DISPLAY-67", name: '6.7" display assembly', category: "Assembly", capability: "display-fab", standardCostUsd: 57, sourceCount: 2, children: [{ pn: "PN-OLED-67", qty: 1 }, { pn: "PN-COVER-GLASS", qty: 1 }, { pn: "PN-TOUCH-DIG", qty: 1 }, { pn: "PN-PKG-DDIC", qty: 1 }, { pn: "PN-FPC-DISPLAY", qty: 1 }] },
  { pn: "PN-ASSY-DISPLAY-110", name: '11" display assembly', category: "Assembly", capability: "display-fab", standardCostUsd: 104, sourceCount: 2, children: [{ pn: "PN-OLED-110", qty: 1 }, { pn: "PN-COVER-GLASS", qty: 1 }, { pn: "PN-TOUCH-DIG", qty: 1 }, { pn: "PN-PKG-DDIC", qty: 1 }, { pn: "PN-FPC-DISPLAY", qty: 1 }] },
  { pn: "PN-ASSY-DISPLAY-140", name: '14" display assembly', category: "Assembly", capability: "display-fab", standardCostUsd: 149, sourceCount: 2, children: [{ pn: "PN-OLED-140", qty: 1 }, { pn: "PN-COVER-GLASS", qty: 1 }, { pn: "PN-PKG-DDIC", qty: 1 }, { pn: "PN-FPC-DISPLAY", qty: 1 }] },
  { pn: "PN-ASSY-DISPLAY-160", name: '16" display assembly', category: "Assembly", capability: "display-fab", standardCostUsd: 201, sourceCount: 2, children: [{ pn: "PN-OLED-160", qty: 1 }, { pn: "PN-COVER-GLASS", qty: 1 }, { pn: "PN-PKG-DDIC", qty: 1 }, { pn: "PN-FPC-DISPLAY", qty: 1 }] },
  { pn: "PN-ASSY-DISPLAY-19", name: '1.9" wearable display assembly', category: "Assembly", capability: "display-fab", standardCostUsd: 24, sourceCount: 2, children: [{ pn: "PN-OLED-19", qty: 1 }, { pn: "PN-COVER-GLASS", qty: 1 }, { pn: "PN-TOUCH-DIG", qty: 1 }, { pn: "PN-PKG-DDIC", qty: 1 }] },
  { pn: "PN-ASSY-CAMERA-PRO", name: "Triple camera system", category: "Assembly", capability: "camera-module", standardCostUsd: 76, sourceCount: 2, children: [{ pn: "PN-CAM-MAIN", qty: 1 }, { pn: "PN-CAM-ULTRAWIDE", qty: 1 }, { pn: "PN-CAM-TELE", qty: 1 }, { pn: "PN-CAM-FRONT", qty: 1 }, { pn: "PN-FPC-CAMERA", qty: 3 }] },
  { pn: "PN-ASSY-CAMERA-DUAL", name: "Dual camera system", category: "Assembly", capability: "camera-module", standardCostUsd: 41, sourceCount: 2, children: [{ pn: "PN-CAM-MAIN", qty: 1 }, { pn: "PN-CAM-ULTRAWIDE", qty: 1 }, { pn: "PN-CAM-FRONT", qty: 1 }, { pn: "PN-FPC-CAMERA", qty: 2 }] },
  { pn: "PN-ASSY-BATTERY-PHONE", name: "Phone battery pack", category: "Assembly", capability: "battery-cell", standardCostUsd: 21, sourceCount: 2, children: [{ pn: "PN-CELL-4500", qty: 1 }, { pn: "PN-PKG-BMS", qty: 1 }, { pn: "PN-PCM-PROT", qty: 1 }, { pn: "PN-FPC-BATTERY", qty: 1 }] },
  { pn: "PN-ASSY-BATTERY-LARGE", name: "Notebook battery pack", category: "Assembly", capability: "battery-cell", standardCostUsd: 48, sourceCount: 2, children: [{ pn: "PN-CELL-6000", qty: 2 }, { pn: "PN-PKG-BMS", qty: 1 }, { pn: "PN-PCM-PROT", qty: 2 }, { pn: "PN-FPC-BATTERY", qty: 1 }] },
  { pn: "PN-ASSY-BATTERY-EBIKE", name: "E-bike battery pack (720 Wh)", category: "Assembly", capability: "battery-cell", standardCostUsd: 312, sourceCount: 2, children: [{ pn: "PN-CELL-21700", qty: 50 }, { pn: "PN-PKG-BMS", qty: 2 }, { pn: "PN-PCM-PROT", qty: 4 }, { pn: "PN-CABLE-HARNESS", qty: 1 }] },
  { pn: "PN-ASSY-ENCLOSURE-PHONE", name: "Phone enclosure set", category: "Assembly", capability: "precision-machining", standardCostUsd: 11, sourceCount: 3, children: [{ pn: "PN-FRAME-AL", qty: 1 }, { pn: "PN-BACK-GLASS", qty: 1 }, { pn: "PN-GASKET-SET", qty: 1 }, { pn: "PN-FASTENER-KIT", qty: 1 }, { pn: "PN-SIM-TRAY", qty: 1 }] },
  { pn: "PN-ASSY-AUDIO-HAPTIC", name: "Audio and haptics assembly", category: "Assembly", capability: "test-assembly", standardCostUsd: 6.9, sourceCount: 3, children: [{ pn: "PN-SPK-MICRO", qty: 2 }, { pn: "PN-MIC-MEMS", qty: 3 }, { pn: "PN-ACT-LRA", qty: 1 }] },
  { pn: "PN-ASSY-IO-PHONE", name: "Phone I/O assembly", category: "Assembly", capability: "connector", standardCostUsd: 3.1, sourceCount: 3, children: [{ pn: "PN-CONN-USBC", qty: 1 }, { pn: "PN-CONN-BTB", qty: 4 }, { pn: "PN-CABLE-HARNESS", qty: 1 }] },
  { pn: "PN-ASSY-DRIVETRAIN-EBIKE", name: "E-bike drivetrain assembly", category: "Assembly", capability: "precision-machining", standardCostUsd: 214, sourceCount: 2, children: [{ pn: "PN-MOTOR-BLDC", qty: 1 }, { pn: "PN-PKG-SIC", qty: 1 }, { pn: "PN-PCB-RIGID-6", qty: 1 }, { pn: "PN-CABLE-HARNESS", qty: 1 }] },
];

export const PARTS: PartSpec[] = [
  ...FOUNDATION, ...DIES, ...PACKAGES, ...MAGNETICS, ...CAMERA,
  ...DISPLAY, ...BATTERY, ...BOARDS, ...RF, ...ACOUSTIC, ...MECHANICAL, ...ASSEMBLIES,
];

// ===========================================================================
// Finished goods.
// ===========================================================================
export const PRODUCTS: ProductSpec[] = [
  {
    sku: "KST-PHX2", name: "Kestrel Phone X2", line: "Phone", category: "Smartphone",
    msrpUsd: 1099, unitsPerMonth: 1_850_000, launchYear: 2025,
    children: [
      { pn: "PN-ASSY-LOGIC-FLAGSHIP", qty: 1 }, { pn: "PN-ASSY-DISPLAY-61", qty: 1 },
      { pn: "PN-ASSY-CAMERA-PRO", qty: 1 }, { pn: "PN-ASSY-BATTERY-PHONE", qty: 1 },
      { pn: "PN-ASSY-ENCLOSURE-PHONE", qty: 1 }, { pn: "PN-ASSY-AUDIO-HAPTIC", qty: 1 },
      { pn: "PN-ASSY-IO-PHONE", qty: 1 },
    ],
  },
  {
    sku: "KST-PHX2M", name: "Kestrel Phone X2 Max", line: "Phone", category: "Smartphone",
    msrpUsd: 1299, unitsPerMonth: 940_000, launchYear: 2025,
    children: [
      { pn: "PN-ASSY-LOGIC-FLAGSHIP", qty: 1 }, { pn: "PN-ASSY-DISPLAY-67", qty: 1 },
      { pn: "PN-ASSY-CAMERA-PRO", qty: 1 }, { pn: "PN-ASSY-BATTERY-PHONE", qty: 1 },
      { pn: "PN-ASSY-ENCLOSURE-PHONE", qty: 1 }, { pn: "PN-ASSY-AUDIO-HAPTIC", qty: 1 },
      { pn: "PN-ASSY-IO-PHONE", qty: 1 },
    ],
  },
  {
    sku: "KST-PHA4", name: "Kestrel Phone A4", line: "Phone", category: "Smartphone",
    msrpUsd: 449, unitsPerMonth: 4_200_000, launchYear: 2026,
    children: [
      { pn: "PN-ASSY-LOGIC-MIDRANGE", qty: 1 }, { pn: "PN-ASSY-DISPLAY-67", qty: 1 },
      { pn: "PN-ASSY-CAMERA-DUAL", qty: 1 }, { pn: "PN-ASSY-BATTERY-PHONE", qty: 1 },
      { pn: "PN-ASSY-ENCLOSURE-PHONE", qty: 1 }, { pn: "PN-ASSY-AUDIO-HAPTIC", qty: 1 },
      { pn: "PN-ASSY-IO-PHONE", qty: 1 },
    ],
  },
  {
    sku: "KST-BK14", name: "Kestrel Book 14", line: "Notebook", category: "Laptop",
    msrpUsd: 1299, unitsPerMonth: 620_000, launchYear: 2025,
    children: [
      { pn: "PN-ASSY-LOGIC-NOTEBOOK", qty: 1 }, { pn: "PN-ASSY-DISPLAY-140", qty: 1 },
      { pn: "PN-ASSY-BATTERY-LARGE", qty: 1 }, { pn: "PN-CHASSIS-CNC", qty: 1 },
      { pn: "PN-HINGE-ASSY", qty: 1 }, { pn: "PN-KEYBOARD", qty: 1 }, { pn: "PN-TRACKPAD", qty: 1 },
      { pn: "PN-SPK-MICRO", qty: 4 }, { pn: "PN-MIC-MEMS", qty: 3 }, { pn: "PN-CAM-FRONT", qty: 1 },
      { pn: "PN-CONN-USBC", qty: 3 },
    ],
  },
  {
    sku: "KST-BK16P", name: "Kestrel Book 16 Pro", line: "Notebook", category: "Laptop",
    msrpUsd: 2499, unitsPerMonth: 240_000, launchYear: 2026,
    children: [
      { pn: "PN-ASSY-LOGIC-NOTEBOOK", qty: 1 }, { pn: "PN-ASSY-DISPLAY-160", qty: 1 },
      { pn: "PN-ASSY-BATTERY-LARGE", qty: 1 }, { pn: "PN-CHASSIS-CNC", qty: 1 },
      { pn: "PN-HINGE-ASSY", qty: 1 }, { pn: "PN-KEYBOARD", qty: 1 }, { pn: "PN-TRACKPAD", qty: 1 },
      { pn: "PN-SPK-MICRO", qty: 6 }, { pn: "PN-MIC-MEMS", qty: 3 }, { pn: "PN-CAM-FRONT", qty: 1 },
      { pn: "PN-CONN-USBC", qty: 4 }, { pn: "PN-COOLING-VC", qty: 1 },
    ],
  },
  {
    sku: "KST-TB11", name: "Kestrel Tab 11", line: "Tablet", category: "Tablet",
    msrpUsd: 699, unitsPerMonth: 780_000, launchYear: 2025,
    children: [
      { pn: "PN-ASSY-LOGIC-MIDRANGE", qty: 1 }, { pn: "PN-ASSY-DISPLAY-110", qty: 1 },
      { pn: "PN-ASSY-BATTERY-LARGE", qty: 1 }, { pn: "PN-CAM-MAIN", qty: 1 },
      { pn: "PN-CAM-FRONT", qty: 1 }, { pn: "PN-FRAME-AL", qty: 1 },
      { pn: "PN-SPK-MICRO", qty: 4 }, { pn: "PN-MIC-MEMS", qty: 2 }, { pn: "PN-CONN-USBC", qty: 1 },
    ],
  },
  {
    sku: "KST-WT3", name: "Kestrel Watch S3", line: "Wearable", category: "Smartwatch",
    msrpUsd: 399, unitsPerMonth: 1_300_000, launchYear: 2026,
    children: [
      { pn: "PN-ASSY-LOGIC-COMPACT", qty: 1 }, { pn: "PN-ASSY-DISPLAY-19", qty: 1 },
      { pn: "PN-CELL-500", qty: 1 }, { pn: "PN-PCM-PROT", qty: 1 }, { pn: "PN-STRAP-WATCH", qty: 1 },
      { pn: "PN-ACT-LRA", qty: 1 }, { pn: "PN-SPK-MICRO", qty: 1 }, { pn: "PN-MIC-MEMS", qty: 2 },
      { pn: "PN-PKG-NFC", qty: 1 }, { pn: "PN-GASKET-SET", qty: 1 },
    ],
  },
  {
    sku: "KST-BDP", name: "Kestrel Buds Pro", line: "Audio", category: "Earbuds",
    msrpUsd: 229, unitsPerMonth: 2_600_000, launchYear: 2026,
    children: [
      { pn: "PN-ASSY-LOGIC-COMPACT", qty: 2 }, { pn: "PN-CELL-90", qty: 2 },
      { pn: "PN-SPK-BALANCED", qty: 2 }, { pn: "PN-MIC-MEMS", qty: 6 },
      { pn: "PN-ENCLOSURE-BUDS", qty: 1 }, { pn: "PN-CONN-USBC", qty: 1 },
      { pn: "PN-PKG-AUDIO", qty: 2 },
    ],
  },
  {
    sku: "KST-XR1", name: "Kestrel Vision XR", line: "Spatial", category: "Headset",
    msrpUsd: 2999, unitsPerMonth: 85_000, launchYear: 2026,
    children: [
      { pn: "PN-ASSY-LOGIC-FLAGSHIP", qty: 1 }, { pn: "PN-MICRO-OLED", qty: 2 },
      { pn: "PN-HEADSET-OPTICS", qty: 1 }, { pn: "PN-ASSY-BATTERY-LARGE", qty: 1 },
      { pn: "PN-CAM-ULTRAWIDE", qty: 6 }, { pn: "PN-SPK-MICRO", qty: 2 },
      { pn: "PN-MIC-MEMS", qty: 6 }, { pn: "PN-COOLING-VC", qty: 1 }, { pn: "PN-CONN-USBC", qty: 1 },
    ],
  },
  {
    sku: "KST-HH2", name: "Kestrel Home Hub 2", line: "Home", category: "Smart display",
    msrpUsd: 179, unitsPerMonth: 900_000, launchYear: 2025,
    children: [
      { pn: "PN-ASSY-LOGIC-COMPACT", qty: 1 }, { pn: "PN-ASSY-DISPLAY-110", qty: 1 },
      { pn: "PN-SPK-MICRO", qty: 2 }, { pn: "PN-MIC-MEMS", qty: 4 },
      { pn: "PN-CAM-FRONT", qty: 1 }, { pn: "PN-CABLE-HARNESS", qty: 1 },
      { pn: "PN-PCB-RIGID-6", qty: 1 },
    ],
  },
  {
    sku: "KST-EB1", name: "Kestrel Ride E-Bike", line: "Mobility", category: "E-bike",
    msrpUsd: 2199, unitsPerMonth: 42_000, launchYear: 2026,
    children: [
      { pn: "PN-ASSY-DRIVETRAIN-EBIKE", qty: 1 }, { pn: "PN-ASSY-BATTERY-EBIKE", qty: 1 },
      { pn: "PN-FRAME-EBIKE", qty: 1 }, { pn: "PN-ASSY-DISPLAY-19", qty: 1 },
      { pn: "PN-ASSY-LOGIC-COMPACT", qty: 1 }, { pn: "PN-CONN-USBC", qty: 1 },
    ],
  },
];

/**
 * Approved substitutes. `qualified` means engineering has already signed the
 * part off, so a swap is a purchasing decision rather than a six-month
 * re-validation programme. That distinction is the whole point of the recovery
 * view: an unqualified alternate is not a recovery option this quarter.
 */
export const ALTERNATES: {
  partPn: string;
  alternatePn: string;
  qualified: boolean;
  costDeltaPct: number;
  performanceNote: string;
}[] = [
  { partPn: "PN-MAG-N52H", alternatePn: "PN-MAG-SMCO", qualified: true, costDeltaPct: 116, performanceNote: "Equivalent flux, higher temperature stability, 2.2x cost" },
  { partPn: "PN-MAG-N52H", alternatePn: "PN-MAG-FERRITE", qualified: false, costDeltaPct: -82, performanceNote: "Roughly a third of the flux density; needs a redesign of the actuator" },
  { partPn: "PN-PKG-SOC-K3", alternatePn: "PN-PKG-SOC-K2", qualified: true, costDeltaPct: -38, performanceNote: "Previous generation, about 22% lower sustained performance" },
  { partPn: "PN-PKG-DRAM-12", alternatePn: "PN-PKG-DRAM-8", qualified: true, costDeltaPct: -32, performanceNote: "Lower capacity configuration" },
  { partPn: "PN-PKG-NAND-512", alternatePn: "PN-PKG-NAND-256", qualified: true, costDeltaPct: -44, performanceNote: "Lower capacity configuration" },
  { partPn: "PN-OLED-61", alternatePn: "PN-OLED-67", qualified: false, costDeltaPct: -17, performanceNote: "Different diagonal; requires new enclosure tooling" },
  { partPn: "PN-CELL-4500", alternatePn: "PN-CELL-6000", qualified: false, costDeltaPct: 31, performanceNote: "Does not fit the current enclosure" },
  { partPn: "PN-SENS-50MP", alternatePn: "PN-SENS-12MP", qualified: true, costDeltaPct: -63, performanceNote: "Significant reduction in still-image detail" },
  { partPn: "PN-LENS-7P", alternatePn: "PN-LENS-5P", qualified: true, costDeltaPct: -56, performanceNote: "More edge softness and flare" },
  { partPn: "PN-PCB-HDI-12", alternatePn: "PN-PCB-HDI-10", qualified: false, costDeltaPct: -30, performanceNote: "Insufficient routing density for the flagship board" },
  { partPn: "PN-SPK-MICRO", alternatePn: "PN-SPK-BALANCED", qualified: false, costDeltaPct: 118, performanceNote: "Different acoustic tuning and mounting" },
];
