/**
 * Raw and processed input materials, plus where the world actually gets them.
 *
 * This layer is what makes the graph interesting. A part is made at a factory,
 * but the factory itself depends on inputs whose *geography is completely
 * different from the factory's*. A phone assembled in Vietnam can still be
 * stopped by an export licence in Inner Mongolia. Only a traversal that crosses
 * both layers surfaces that.
 */
export interface MaterialSpec {
  id: string;
  name: string;
  materialClass:
    | "Rare earth"
    | "Battery metal"
    | "Industrial metal"
    | "Precious metal"
    | "Semiconductor input"
    | "Polymer"
    | "Industrial gas";
  unit: string;
  /** How damaging a shortage is, 0-100. */
  criticality: number;
  /** How easy it is to swap for something else, 0-100 (higher = easier). */
  substitutability: number;
  /** Share of global supply by region code. Should sum to <= 100. */
  sourcedFrom: { regionCode: string; globalSharePct: number }[];
}

export const MATERIALS: MaterialSpec[] = [
  {
    id: "MAT-ND",
    name: "Neodymium (NdPr oxide)",
    materialClass: "Rare earth",
    unit: "kg",
    criticality: 92,
    substitutability: 12,
    sourcedFrom: [
      { regionCode: "CN-IMN", globalSharePct: 84 },
      { regionCode: "AU-WAP", globalSharePct: 11 },
      { regionCode: "US-NCS", globalSharePct: 5 },
    ],
  },
  {
    id: "MAT-DY",
    name: "Dysprosium",
    materialClass: "Rare earth",
    unit: "kg",
    criticality: 95,
    substitutability: 8,
    sourcedFrom: [{ regionCode: "CN-IMN", globalSharePct: 91 }, { regionCode: "AU-WAP", globalSharePct: 9 }],
  },
  {
    id: "MAT-CO",
    name: "Cobalt sulphate",
    materialClass: "Battery metal",
    unit: "t",
    criticality: 88,
    substitutability: 25,
    sourcedFrom: [
      { regionCode: "CD-KAT", globalSharePct: 71 },
      { regionCode: "ID-SUL", globalSharePct: 14 },
      { regionCode: "AU-WAP", globalSharePct: 6 },
    ],
  },
  {
    id: "MAT-LI",
    name: "Battery-grade lithium carbonate",
    materialClass: "Battery metal",
    unit: "t",
    criticality: 86,
    substitutability: 15,
    sourcedFrom: [
      { regionCode: "AU-WAP", globalSharePct: 47 },
      { regionCode: "CL-ANF", globalSharePct: 31 },
      { regionCode: "CN-IMN", globalSharePct: 15 },
    ],
  },
  {
    id: "MAT-NI",
    name: "Class 1 nickel",
    materialClass: "Battery metal",
    unit: "t",
    criticality: 74,
    substitutability: 35,
    sourcedFrom: [
      { regionCode: "ID-SUL", globalSharePct: 52 },
      { regionCode: "RU-KRA", globalSharePct: 18 },
      { regionCode: "AU-WAP", globalSharePct: 9 },
    ],
  },
  {
    id: "MAT-GR",
    name: "Spherical graphite (anode)",
    materialClass: "Battery metal",
    unit: "t",
    criticality: 83,
    substitutability: 20,
    sourcedFrom: [{ regionCode: "CN-IMN", globalSharePct: 88 }, { regionCode: "MA-TAN", globalSharePct: 7 }],
  },
  {
    id: "MAT-GA",
    name: "Gallium (4N)",
    materialClass: "Semiconductor input",
    unit: "kg",
    criticality: 90,
    substitutability: 18,
    sourcedFrom: [{ regionCode: "CN-IMN", globalSharePct: 94 }, { regionCode: "JP-YKK", globalSharePct: 4 }],
  },
  {
    id: "MAT-GE",
    name: "Germanium",
    materialClass: "Semiconductor input",
    unit: "kg",
    criticality: 80,
    substitutability: 30,
    sourcedFrom: [{ regionCode: "CN-IMN", globalSharePct: 68 }, { regionCode: "RU-KRA", globalSharePct: 14 }],
  },
  {
    id: "MAT-TA",
    name: "Tantalum powder",
    materialClass: "Industrial metal",
    unit: "kg",
    criticality: 72,
    substitutability: 28,
    sourcedFrom: [{ regionCode: "CD-KAT", globalSharePct: 44 }, { regionCode: "BR-MAN", globalSharePct: 20 }],
  },
  {
    id: "MAT-QZ",
    name: "High-purity quartz (crucible grade)",
    materialClass: "Semiconductor input",
    unit: "t",
    criticality: 97,
    substitutability: 5,
    // The real-world example of a whole industry resting on one valley.
    sourcedFrom: [{ regionCode: "US-NCS", globalSharePct: 92 }, { regionCode: "BR-MAN", globalSharePct: 4 }],
  },
  {
    id: "MAT-PSI",
    name: "Solar/electronic grade polysilicon",
    materialClass: "Semiconductor input",
    unit: "t",
    criticality: 78,
    substitutability: 22,
    sourcedFrom: [
      { regionCode: "CN-XJG", globalSharePct: 45 },
      { regionCode: "DE-DRE", globalSharePct: 18 },
      { regionCode: "US-TXA", globalSharePct: 12 },
    ],
  },
  {
    id: "MAT-NEON",
    name: "Semiconductor-grade neon",
    materialClass: "Industrial gas",
    unit: "m3",
    criticality: 89,
    substitutability: 16,
    sourcedFrom: [{ regionCode: "UA-ODS", globalSharePct: 48 }, { regionCode: "CN-SUZ", globalSharePct: 30 }],
  },
  {
    id: "MAT-PDR",
    name: "ArF immersion photoresist",
    materialClass: "Semiconductor input",
    unit: "L",
    criticality: 93,
    substitutability: 10,
    sourcedFrom: [{ regionCode: "JP-YKK", globalSharePct: 72 }, { regionCode: "KR-ICN", globalSharePct: 16 }],
  },
  {
    id: "MAT-PD",
    name: "Palladium",
    materialClass: "Precious metal",
    unit: "kg",
    criticality: 70,
    substitutability: 40,
    sourcedFrom: [{ regionCode: "RU-KRA", globalSharePct: 40 }, { regionCode: "ZA-NWP", globalSharePct: 38 }],
  },
  {
    id: "MAT-PT",
    name: "Platinum",
    materialClass: "Precious metal",
    unit: "kg",
    criticality: 58,
    substitutability: 45,
    sourcedFrom: [{ regionCode: "ZA-NWP", globalSharePct: 72 }, { regionCode: "RU-KRA", globalSharePct: 11 }],
  },
  {
    id: "MAT-AU",
    name: "Gold (bonding wire grade)",
    materialClass: "Precious metal",
    unit: "kg",
    criticality: 46,
    substitutability: 60,
    sourcedFrom: [{ regionCode: "ZA-NWP", globalSharePct: 22 }, { regionCode: "AU-WAP", globalSharePct: 18 }, { regionCode: "CN-IMN", globalSharePct: 12 }],
  },
  {
    id: "MAT-CU",
    name: "Copper cathode",
    materialClass: "Industrial metal",
    unit: "t",
    criticality: 62,
    substitutability: 55,
    sourcedFrom: [{ regionCode: "CL-ANF", globalSharePct: 28 }, { regionCode: "CD-KAT", globalSharePct: 12 }],
  },
  {
    id: "MAT-AL",
    name: "Aerospace-grade aluminium billet",
    materialClass: "Industrial metal",
    unit: "t",
    criticality: 44,
    substitutability: 65,
    sourcedFrom: [{ regionCode: "RU-KRA", globalSharePct: 24 }, { regionCode: "AU-WAP", globalSharePct: 16 }, { regionCode: "MA-TAN", globalSharePct: 6 }],
  },
  {
    id: "MAT-IN",
    name: "Indium (ITO target)",
    materialClass: "Industrial metal",
    unit: "kg",
    criticality: 76,
    substitutability: 24,
    sourcedFrom: [{ regionCode: "CN-IMN", globalSharePct: 58 }, { regionCode: "KR-ICN", globalSharePct: 22 }],
  },
  {
    id: "MAT-FLP",
    name: "Fluoropolymer (PFA) resin",
    materialClass: "Polymer",
    unit: "t",
    criticality: 66,
    substitutability: 38,
    sourcedFrom: [{ regionCode: "JP-YKK", globalSharePct: 34 }, { regionCode: "DE-DRE", globalSharePct: 26 }, { regionCode: "US-TXA", globalSharePct: 18 }],
  },
  {
    id: "MAT-PI",
    name: "Polyimide film",
    materialClass: "Polymer",
    unit: "t",
    criticality: 54,
    substitutability: 48,
    sourcedFrom: [{ regionCode: "KR-GUM", globalSharePct: 41 }, { regionCode: "JP-KUM", globalSharePct: 29 }],
  },
  {
    id: "MAT-OLE",
    name: "OLED blue emitter dopant",
    materialClass: "Semiconductor input",
    unit: "kg",
    criticality: 87,
    substitutability: 14,
    sourcedFrom: [{ regionCode: "KR-ICN", globalSharePct: 46 }, { regionCode: "DE-DRE", globalSharePct: 31 }, { regionCode: "JP-KUM", globalSharePct: 15 }],
  },
  {
    id: "MAT-SAP",
    name: "Sapphire boule",
    materialClass: "Semiconductor input",
    unit: "kg",
    criticality: 42,
    substitutability: 62,
    sourcedFrom: [{ regionCode: "CN-SUZ", globalSharePct: 55 }, { regionCode: "TW-TNN", globalSharePct: 18 }],
  },
  {
    id: "MAT-SIC",
    name: "Silicon carbide substrate",
    materialClass: "Semiconductor input",
    unit: "wafer",
    criticality: 81,
    substitutability: 26,
    sourcedFrom: [{ regionCode: "US-NCS", globalSharePct: 42 }, { regionCode: "JP-YKK", globalSharePct: 21 }, { regionCode: "CN-SUZ", globalSharePct: 19 }],
  },
];
