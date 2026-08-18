/**
 * Suppliers, the corporate groups they belong to, and the physical plants they
 * operate.
 *
 * All company names are fictional. They are shaped like real supplier names on
 * purpose, because the point of the dataset is the *structure*: a handful of
 * holding companies quietly own plants that a buyer would file under different
 * vendor numbers. That is exactly the shape that makes "we are dual-sourced"
 * an illusion, and it is the reason `SUBSIDIARY_OF` exists in the model.
 *
 * Note that several subsidiaries are deliberately named nothing like their
 * parent (Nanyue Assembly Services -> Yuhang Industrial Group). A name-matching
 * heuristic in a spreadsheet would never catch those. A graph traversal does.
 */

/** Capabilities let the seeder match a part to plants that can actually build it. */
export type Capability =
  | "wafer-fab"
  | "advanced-packaging"
  | "display-fab"
  | "camera-module"
  | "battery-cell"
  | "passive-components"
  | "connector"
  | "pcb-substrate"
  | "chemical"
  | "magnet"
  | "precision-machining"
  | "rf-module"
  | "final-assembly"
  | "test-assembly"
  | "mine-refinery"
  | "industrial-gas";

export interface FacilitySpec {
  id: string;
  name: string;
  regionCode: string;
  capabilities: Capability[];
  /** Relative output capacity, 1-100. Used to weight sourcing shares. */
  capacityIndex: number;
  headcount: number;
  /** Rough duplication cost of qualifying a replacement plant, in weeks. */
  requalificationWeeks: number;
}

export interface SupplierSpec {
  id: string;
  name: string;
  hqRegionCode: string;
  /** Parent company id, if this supplier is owned by another one. */
  parentId?: string;
  /** Internal credit grade, AAA (safest) to C. */
  financialGrade: "AAA" | "AA" | "A" | "BBB" | "BB" | "B" | "C";
  foundedYear: number;
  facilities: FacilitySpec[];
}

export const SUPPLIERS: SupplierSpec[] = [
  // =========================================================================
  // GROUP 1 - Hanjeong Group (Korea). Displays, precision modules, chemicals.
  // =========================================================================
  { id: "SUP-HJG", name: "Hanjeong Group", hqRegionCode: "KR-ICN", financialGrade: "AA", foundedYear: 1958, facilities: [] },
  {
    id: "SUP-HJD", name: "Hanjeong Display Systems", hqRegionCode: "KR-GUM", parentId: "SUP-HJG", financialGrade: "AA", foundedYear: 1994,
    facilities: [
      { id: "FAC-HJD-GUM1", name: "Gumi OLED Fab A3", regionCode: "KR-GUM", capabilities: ["display-fab"], capacityIndex: 92, headcount: 6100, requalificationWeeks: 42 },
      { id: "FAC-HJD-VN1", name: "Bac Ninh Display Module Plant", regionCode: "VN-BNH", capabilities: ["display-fab", "test-assembly"], capacityIndex: 61, headcount: 4200, requalificationWeeks: 22 },
    ],
  },
  {
    id: "SUP-HJP", name: "Hanjeong Precision", hqRegionCode: "VN-BNH", parentId: "SUP-HJG", financialGrade: "A", foundedYear: 2003,
    facilities: [
      { id: "FAC-HJP-VN1", name: "Bac Ninh Precision Works", regionCode: "VN-BNH", capabilities: ["precision-machining", "camera-module"], capacityIndex: 58, headcount: 3300, requalificationWeeks: 18 },
      { id: "FAC-HJP-KR1", name: "Gumi Actuator Plant", regionCode: "KR-GUM", capabilities: ["precision-machining", "magnet"], capacityIndex: 47, headcount: 1500, requalificationWeeks: 24 },
    ],
  },
  {
    id: "SUP-HJC", name: "Hanjeong Advanced Chemicals", hqRegionCode: "KR-ICN", parentId: "SUP-HJG", financialGrade: "A", foundedYear: 1988,
    facilities: [
      { id: "FAC-HJC-ICN1", name: "Icheon Specialty Chemicals", regionCode: "KR-ICN", capabilities: ["chemical"], capacityIndex: 54, headcount: 900, requalificationWeeks: 36 },
    ],
  },

  // =========================================================================
  // GROUP 2 - Zenkai Holdings (Japan). Optics, materials, image sensors.
  // =========================================================================
  { id: "SUP-ZKH", name: "Zenkai Holdings", hqRegionCode: "JP-YKK", financialGrade: "AAA", foundedYear: 1947, facilities: [] },
  {
    id: "SUP-ZKO", name: "Zenkai Optics", hqRegionCode: "JP-KUM", parentId: "SUP-ZKH", financialGrade: "AA", foundedYear: 1971,
    facilities: [
      { id: "FAC-ZKO-KUM1", name: "Kumamoto Lens Works", regionCode: "JP-KUM", capabilities: ["camera-module", "precision-machining"], capacityIndex: 71, headcount: 2400, requalificationWeeks: 30 },
      { id: "FAC-ZKO-PH1", name: "Laguna Optical Assembly", regionCode: "PH-LAG", capabilities: ["camera-module", "test-assembly"], capacityIndex: 44, headcount: 2900, requalificationWeeks: 16 },
    ],
  },
  {
    id: "SUP-ZKM", name: "Zenkai Materials", hqRegionCode: "JP-YKK", parentId: "SUP-ZKH", financialGrade: "AAA", foundedYear: 1962,
    facilities: [
      { id: "FAC-ZKM-YKK1", name: "Yokkaichi Photoresist Plant", regionCode: "JP-YKK", capabilities: ["chemical"], capacityIndex: 88, headcount: 1100, requalificationWeeks: 52 },
      { id: "FAC-ZKM-YKK2", name: "Yokkaichi Polymer Line", regionCode: "JP-YKK", capabilities: ["chemical"], capacityIndex: 49, headcount: 620, requalificationWeeks: 34 },
    ],
  },
  {
    // Named after its city, not its owner - the classic hidden-parent case.
    id: "SUP-KID", name: "Kumamoto Imaging Devices", hqRegionCode: "JP-KUM", parentId: "SUP-ZKH", financialGrade: "AA", foundedYear: 1985,
    facilities: [
      { id: "FAC-KID-KUM1", name: "Kumamoto Sensor Fab", regionCode: "JP-KUM", capabilities: ["wafer-fab", "camera-module"], capacityIndex: 83, headcount: 3800, requalificationWeeks: 48 },
    ],
  },

  // =========================================================================
  // GROUP 3 - Yuhang Industrial Group (China). Magnets, interconnect, EMS.
  // =========================================================================
  { id: "SUP-YHG", name: "Yuhang Industrial Group", hqRegionCode: "CN-SZX", financialGrade: "BBB", foundedYear: 1996, facilities: [] },
  {
    id: "SUP-YHM", name: "Yuhang Magnetics", hqRegionCode: "CN-IMN", parentId: "SUP-YHG", financialGrade: "BB", foundedYear: 2001,
    facilities: [
      { id: "FAC-YHM-IMN1", name: "Baotou Sintered Magnet Plant", regionCode: "CN-IMN", capabilities: ["magnet"], capacityIndex: 90, headcount: 2100, requalificationWeeks: 26 },
      { id: "FAC-YHM-IMN2", name: "Baotou Magnet Plant No. 2", regionCode: "CN-IMN", capabilities: ["magnet"], capacityIndex: 63, headcount: 1400, requalificationWeeks: 26 },
    ],
  },
  {
    id: "SUP-YHI", name: "Yuhang Interconnect", hqRegionCode: "CN-SZX", parentId: "SUP-YHG", financialGrade: "BBB", foundedYear: 2005,
    facilities: [
      { id: "FAC-YHI-SZX1", name: "Shenzhen Connector Plant", regionCode: "CN-SZX", capabilities: ["connector"], capacityIndex: 76, headcount: 5200, requalificationWeeks: 12 },
    ],
  },
  {
    // Second "independent-looking" vendor in the same group.
    id: "SUP-NYA", name: "Nanyue Assembly Services", hqRegionCode: "CN-SZX", parentId: "SUP-YHG", financialGrade: "BB", foundedYear: 2011,
    facilities: [
      { id: "FAC-NYA-SZX1", name: "Shenzhen Final Assembly Line 4", regionCode: "CN-SZX", capabilities: ["final-assembly", "test-assembly"], capacityIndex: 87, headcount: 21000, requalificationWeeks: 14 },
      { id: "FAC-NYA-CQG1", name: "Chongqing Assembly Campus", regionCode: "CN-CQG", capabilities: ["final-assembly"], capacityIndex: 69, headcount: 16000, requalificationWeeks: 14 },
    ],
  },
  {
    id: "SUP-GZC", name: "Ganzhou Cell Works", hqRegionCode: "CN-CQG", parentId: "SUP-YHG", financialGrade: "BB", foundedYear: 2008,
    facilities: [
      { id: "FAC-GZC-CQG1", name: "Chongqing Cell Gigafactory", regionCode: "CN-CQG", capabilities: ["battery-cell"], capacityIndex: 85, headcount: 7400, requalificationWeeks: 38 },
    ],
  },

  // =========================================================================
  // GROUP 4 - Northgate Semiconductor (USA).
  // =========================================================================
  { id: "SUP-NGS", name: "Northgate Semiconductor", hqRegionCode: "US-AZC", financialGrade: "AA", foundedYear: 1979, facilities: [] },
  {
    id: "SUP-NGF", name: "Northgate Foundry Services", hqRegionCode: "US-AZC", parentId: "SUP-NGS", financialGrade: "AA", foundedYear: 1990,
    facilities: [
      { id: "FAC-NGF-AZC1", name: "Chandler Fab 12", regionCode: "US-AZC", capabilities: ["wafer-fab"], capacityIndex: 74, headcount: 3900, requalificationWeeks: 60 },
      { id: "FAC-NGF-ORH1", name: "Hillsboro Pilot Line", regionCode: "US-ORH", capabilities: ["wafer-fab"], capacityIndex: 38, headcount: 1600, requalificationWeeks: 60 },
    ],
  },
  {
    id: "SUP-CAD", name: "Chandler Analog Devices", hqRegionCode: "US-AZC", parentId: "SUP-NGS", financialGrade: "A", foundedYear: 1998,
    facilities: [
      { id: "FAC-CAD-AZC1", name: "Chandler Mixed-Signal Fab", regionCode: "US-AZC", capabilities: ["wafer-fab"], capacityIndex: 52, headcount: 1200, requalificationWeeks: 48 },
      { id: "FAC-CAD-TXA1", name: "Austin Analog Fab", regionCode: "US-TXA", capabilities: ["wafer-fab"], capacityIndex: 45, headcount: 1050, requalificationWeeks: 48 },
    ],
  },

  // =========================================================================
  // GROUP 5 - Meridian Technik (Germany).
  // =========================================================================
  { id: "SUP-MDT", name: "Meridian Technik AG", hqRegionCode: "DE-DRE", financialGrade: "AA", foundedYear: 1966, facilities: [] },
  {
    id: "SUP-MDS", name: "Meridian Sensorik", hqRegionCode: "DE-DRE", parentId: "SUP-MDT", financialGrade: "AA", foundedYear: 1989,
    facilities: [
      { id: "FAC-MDS-DRE1", name: "Dresden Sensor Fab", regionCode: "DE-DRE", capabilities: ["wafer-fab"], capacityIndex: 57, headcount: 2200, requalificationWeeks: 50 },
    ],
  },
  {
    id: "SUP-PPC", name: "Plzen Passive Components", hqRegionCode: "CZ-PLZ", parentId: "SUP-MDT", financialGrade: "A", foundedYear: 1994,
    facilities: [
      { id: "FAC-PPC-PLZ1", name: "Plzen MLCC Plant", regionCode: "CZ-PLZ", capabilities: ["passive-components"], capacityIndex: 62, headcount: 1800, requalificationWeeks: 10 },
    ],
  },
  {
    // A separate legal entity with its own vendor number, in a different
    // country, under the same parent as Plzen. This is the shape the whole
    // concentration finding is about: a buyer sees two suppliers and two
    // jurisdictions, and one board controls both. Modelling it as two plants of
    // one supplier would have been a much weaker claim - nobody is fooled by a
    // vendor listing two of its own addresses.
    id: "SUP-WPL", name: "Wroclaw Passive Line", hqRegionCode: "PL-WRO", parentId: "SUP-MDT", financialGrade: "A", foundedYear: 2001,
    facilities: [
      { id: "FAC-PPC-WRO1", name: "Wroclaw Passive Plant", regionCode: "PL-WRO", capabilities: ["passive-components"], capacityIndex: 48, headcount: 1300, requalificationWeeks: 10 },
    ],
  },

  // =========================================================================
  // GROUP 6 - Selat Holdings (Singapore/Malaysia).
  // =========================================================================
  { id: "SUP-SLH", name: "Selat Holdings", hqRegionCode: "SG-JUR", financialGrade: "A", foundedYear: 1984, facilities: [] },
  {
    id: "SUP-PTA", name: "Penang Test & Assembly", hqRegionCode: "MY-PEN", parentId: "SUP-SLH", financialGrade: "A", foundedYear: 1992,
    facilities: [
      { id: "FAC-PTA-PEN1", name: "Penang OSAT Campus", regionCode: "MY-PEN", capabilities: ["advanced-packaging", "test-assembly"], capacityIndex: 79, headcount: 6800, requalificationWeeks: 28 },
      { id: "FAC-PTA-PEN2", name: "Penang Test Hall B", regionCode: "MY-PEN", capabilities: ["test-assembly"], capacityIndex: 51, headcount: 2400, requalificationWeeks: 14 },
    ],
  },
  {
    id: "SUP-JSW", name: "Jurong Substrate Works", hqRegionCode: "SG-JUR", parentId: "SUP-SLH", financialGrade: "A", foundedYear: 2000,
    facilities: [
      { id: "FAC-JSW-JUR1", name: "Jurong Substrate Fab", regionCode: "SG-JUR", capabilities: ["pcb-substrate"], capacityIndex: 66, headcount: 1900, requalificationWeeks: 32 },
    ],
  },

  // =========================================================================
  // GROUP 7 - Aravalli Electronics (India).
  // =========================================================================
  { id: "SUP-ARE", name: "Aravalli Electronics Ltd", hqRegionCode: "IN-PUN", financialGrade: "BBB", foundedYear: 1991, facilities: [] },
  {
    id: "SUP-ARC", name: "Aravalli Circuits", hqRegionCode: "IN-NOI", parentId: "SUP-ARE", financialGrade: "BBB", foundedYear: 2007,
    facilities: [
      { id: "FAC-ARC-NOI1", name: "Noida PCB Plant", regionCode: "IN-NOI", capabilities: ["pcb-substrate"], capacityIndex: 55, headcount: 2600, requalificationWeeks: 16 },
      { id: "FAC-ARC-KAN1", name: "Kanchipuram Board Assembly", regionCode: "IN-KAN", capabilities: ["pcb-substrate", "test-assembly"], capacityIndex: 60, headcount: 5100, requalificationWeeks: 16 },
    ],
  },
  {
    id: "SUP-DCS", name: "Deccan Cable Systems", hqRegionCode: "IN-PUN", parentId: "SUP-ARE", financialGrade: "BB", foundedYear: 2012,
    facilities: [
      { id: "FAC-DCS-PUN1", name: "Pune Cable & Flex Plant", regionCode: "IN-PUN", capabilities: ["connector"], capacityIndex: 43, headcount: 1700, requalificationWeeks: 8 },
    ],
  },

  // =========================================================================
  // Independent suppliers.
  // =========================================================================
  {
    id: "SUP-FSW", name: "Formosa Silicon Works", hqRegionCode: "TW-HSZ", financialGrade: "AAA", foundedYear: 1987,
    facilities: [
      { id: "FAC-FSW-HSZ1", name: "Hsinchu Fab 18 (N3)", regionCode: "TW-HSZ", capabilities: ["wafer-fab"], capacityIndex: 99, headcount: 9800, requalificationWeeks: 78 },
      { id: "FAC-FSW-HSZ2", name: "Hsinchu Fab 15 (N5)", regionCode: "TW-HSZ", capabilities: ["wafer-fab"], capacityIndex: 94, headcount: 8600, requalificationWeeks: 72 },
      { id: "FAC-FSW-TNN1", name: "Tainan Fab 20", regionCode: "TW-TNN", capabilities: ["wafer-fab"], capacityIndex: 88, headcount: 7900, requalificationWeeks: 72 },
    ],
  },
  {
    id: "SUP-HAP", name: "Hsinchu Advanced Packaging", hqRegionCode: "TW-HSZ", financialGrade: "AA", foundedYear: 1997,
    facilities: [
      { id: "FAC-HAP-HSZ1", name: "Hsinchu CoWoS Line", regionCode: "TW-HSZ", capabilities: ["advanced-packaging"], capacityIndex: 91, headcount: 4400, requalificationWeeks: 56 },
      { id: "FAC-HAP-TNN1", name: "Tainan Packaging Plant", regionCode: "TW-TNN", capabilities: ["advanced-packaging", "test-assembly"], capacityIndex: 64, headcount: 3100, requalificationWeeks: 40 },
    ],
  },
  {
    id: "SUP-ICM", name: "Icheon Memory Partners", hqRegionCode: "KR-ICN", financialGrade: "AA", foundedYear: 1983,
    facilities: [
      { id: "FAC-ICM-ICN1", name: "Icheon DRAM Fab M16", regionCode: "KR-ICN", capabilities: ["wafer-fab"], capacityIndex: 95, headcount: 8200, requalificationWeeks: 66 },
      { id: "FAC-ICM-CQG1", name: "Chongqing Memory Packaging", regionCode: "CN-CQG", capabilities: ["advanced-packaging"], capacityIndex: 58, headcount: 3400, requalificationWeeks: 30 },
    ],
  },
  {
    id: "SUP-YNW", name: "Yokkaichi NAND Works", hqRegionCode: "JP-YKK", financialGrade: "A", foundedYear: 1993,
    facilities: [
      { id: "FAC-YNW-YKK1", name: "Yokkaichi Fab 7 (3D NAND)", regionCode: "JP-YKK", capabilities: ["wafer-fab"], capacityIndex: 86, headcount: 6300, requalificationWeeks: 64 },
    ],
  },
  {
    id: "SUP-KGL", name: "Kiryat Gat Logic", hqRegionCode: "IL-KIR", financialGrade: "A", foundedYear: 1999,
    facilities: [
      { id: "FAC-KGL-KIR1", name: "Kiryat Gat Fab 28", regionCode: "IL-KIR", capabilities: ["wafer-fab"], capacityIndex: 70, headcount: 4100, requalificationWeeks: 62 },
    ],
  },
  {
    id: "SUP-KWF", name: "Kildare Wafer Fab", hqRegionCode: "IE-KLD", financialGrade: "A", foundedYear: 2002,
    facilities: [
      { id: "FAC-KWF-KLD1", name: "Kildare Fab 34", regionCode: "IE-KLD", capabilities: ["wafer-fab"], capacityIndex: 61, headcount: 3000, requalificationWeeks: 62 },
    ],
  },
  {
    id: "SUP-SOE", name: "Suzhou Optoelectronics", hqRegionCode: "CN-SUZ", financialGrade: "BBB", foundedYear: 2004,
    facilities: [
      { id: "FAC-SOE-SUZ1", name: "Suzhou LCD/OLED Fab", regionCode: "CN-SUZ", capabilities: ["display-fab"], capacityIndex: 73, headcount: 5600, requalificationWeeks: 36 },
      { id: "FAC-SOE-SUZ2", name: "Suzhou Touch Sensor Line", regionCode: "CN-SUZ", capabilities: ["display-fab", "passive-components"], capacityIndex: 50, headcount: 2200, requalificationWeeks: 18 },
    ],
  },
  {
    id: "SUP-BNM", name: "Bac Ninh Module Works", hqRegionCode: "VN-BNH", financialGrade: "BB", foundedYear: 2013,
    facilities: [
      { id: "FAC-BNM-BNH1", name: "Bac Ninh Module Plant 2", regionCode: "VN-BNH", capabilities: ["test-assembly", "camera-module"], capacityIndex: 56, headcount: 8800, requalificationWeeks: 14 },
    ],
  },
  {
    id: "SUP-APM", name: "Ayutthaya Precision Molding", hqRegionCode: "TH-AYA", financialGrade: "BBB", foundedYear: 1995,
    facilities: [
      { id: "FAC-APM-AYA1", name: "Ayutthaya Molding Plant", regionCode: "TH-AYA", capabilities: ["precision-machining"], capacityIndex: 52, headcount: 2900, requalificationWeeks: 12 },
    ],
  },
  {
    id: "SUP-LSA", name: "Laguna Semiconductor Assembly", hqRegionCode: "PH-LAG", financialGrade: "BBB", foundedYear: 1990,
    facilities: [
      { id: "FAC-LSA-LAG1", name: "Laguna OSAT Plant", regionCode: "PH-LAG", capabilities: ["advanced-packaging", "test-assembly"], capacityIndex: 59, headcount: 6100, requalificationWeeks: 26 },
    ],
  },
  {
    id: "SUP-GEM", name: "Guadalajara Electronics Manufacturing", hqRegionCode: "MX-JAL", financialGrade: "BBB", foundedYear: 1998,
    facilities: [
      { id: "FAC-GEM-JAL1", name: "Guadalajara Final Assembly", regionCode: "MX-JAL", capabilities: ["final-assembly", "pcb-substrate"], capacityIndex: 64, headcount: 9700, requalificationWeeks: 14 },
    ],
  },
  {
    id: "SUP-MAS", name: "Manaus Assembly Services", hqRegionCode: "BR-MAN", financialGrade: "BB", foundedYear: 2006,
    facilities: [
      { id: "FAC-MAS-MAN1", name: "Manaus Assembly Plant", regionCode: "BR-MAN", capabilities: ["final-assembly"], capacityIndex: 41, headcount: 4300, requalificationWeeks: 14 },
    ],
  },
  {
    id: "SUP-TAN", name: "Tangier Cable & Harness", hqRegionCode: "MA-TAN", financialGrade: "BB", foundedYear: 2010,
    facilities: [
      { id: "FAC-TAN-TAN1", name: "Tangier Harness Plant", regionCode: "MA-TAN", capabilities: ["connector"], capacityIndex: 46, headcount: 3600, requalificationWeeks: 8 },
    ],
  },
  {
    id: "SUP-AMS", name: "Austin Mixed-Signal", hqRegionCode: "US-TXA", financialGrade: "A", foundedYear: 2001,
    facilities: [
      { id: "FAC-AMS-TXA1", name: "Austin RF Fab", regionCode: "US-TXA", capabilities: ["wafer-fab", "rf-module"], capacityIndex: 53, headcount: 1400, requalificationWeeks: 46 },
    ],
  },
  {
    id: "SUP-HPT", name: "Hillsboro Process Technologies", hqRegionCode: "US-ORH", financialGrade: "A", foundedYear: 1996,
    facilities: [
      { id: "FAC-HPT-ORH1", name: "Hillsboro Specialty Fab", regionCode: "US-ORH", capabilities: ["wafer-fab", "rf-module"], capacityIndex: 49, headcount: 1800, requalificationWeeks: 46 },
    ],
  },

  // =========================================================================
  // Upstream: mining, refining and industrial gas.
  // =========================================================================
  {
    id: "SUP-BRE", name: "Baotou Rare Earth Refining", hqRegionCode: "CN-IMN", financialGrade: "BB", foundedYear: 1975,
    facilities: [
      { id: "FAC-BRE-IMN1", name: "Baotou Separation Plant", regionCode: "CN-IMN", capabilities: ["mine-refinery", "chemical"], capacityIndex: 96, headcount: 3200, requalificationWeeks: 88 },
    ],
  },
  {
    id: "SUP-KCR", name: "Katanga Cobalt Refining", hqRegionCode: "CD-KAT", financialGrade: "B", foundedYear: 1989,
    facilities: [
      { id: "FAC-KCR-KAT1", name: "Katanga Hydromet Refinery", regionCode: "CD-KAT", capabilities: ["mine-refinery"], capacityIndex: 78, headcount: 4600, requalificationWeeks: 70 },
    ],
  },
  {
    id: "SUP-PLP", name: "Pilbara Lithium Partners", hqRegionCode: "AU-WAP", financialGrade: "A", foundedYear: 2011,
    facilities: [
      { id: "FAC-PLP-WAP1", name: "Pilbara Spodumene Mine", regionCode: "AU-WAP", capabilities: ["mine-refinery"], capacityIndex: 81, headcount: 1900, requalificationWeeks: 60 },
    ],
  },
  {
    id: "SUP-ACL", name: "Antofagasta Copper & Lithium", hqRegionCode: "CL-ANF", financialGrade: "BBB", foundedYear: 1972,
    facilities: [
      { id: "FAC-ACL-ANF1", name: "Atacama Brine Operation", regionCode: "CL-ANF", capabilities: ["mine-refinery"], capacityIndex: 76, headcount: 2400, requalificationWeeks: 60 },
    ],
  },
  {
    id: "SUP-SNW", name: "Sulawesi Nickel Works", hqRegionCode: "ID-SUL", financialGrade: "BB", foundedYear: 2015,
    facilities: [
      { id: "FAC-SNW-SUL1", name: "Sulawesi HPAL Plant", regionCode: "ID-SUL", capabilities: ["mine-refinery"], capacityIndex: 84, headcount: 5800, requalificationWeeks: 64 },
    ],
  },
  {
    id: "SUP-SPQ", name: "Spruce Pine Quartz Company", hqRegionCode: "US-NCS", financialGrade: "A", foundedYear: 1955,
    facilities: [
      { id: "FAC-SPQ-NCS1", name: "Spruce Pine Purification Plant", regionCode: "US-NCS", capabilities: ["mine-refinery"], capacityIndex: 93, headcount: 700, requalificationWeeks: 96 },
    ],
  },
  {
    id: "SUP-OIG", name: "Odesa Industrial Gases", hqRegionCode: "UA-ODS", financialGrade: "C", foundedYear: 1968,
    facilities: [
      { id: "FAC-OIG-ODS1", name: "Odesa Air Separation Unit", regionCode: "UA-ODS", capabilities: ["industrial-gas"], capacityIndex: 67, headcount: 480, requalificationWeeks: 44 },
    ],
  },
  {
    id: "SUP-KRM", name: "Krasnoyarsk Metals", hqRegionCode: "RU-KRA", financialGrade: "B", foundedYear: 1961,
    facilities: [
      { id: "FAC-KRM-KRA1", name: "Krasnoyarsk Smelter", regionCode: "RU-KRA", capabilities: ["mine-refinery"], capacityIndex: 80, headcount: 6200, requalificationWeeks: 72 },
    ],
  },
  {
    id: "SUP-NWP", name: "North West Platinum", hqRegionCode: "ZA-NWP", financialGrade: "BB", foundedYear: 1980,
    facilities: [
      { id: "FAC-NWP-NWP1", name: "Rustenburg PGM Refinery", regionCode: "ZA-NWP", capabilities: ["mine-refinery"], capacityIndex: 72, headcount: 8100, requalificationWeeks: 68 },
    ],
  },
];

/** Flat view of every plant, with the supplier that runs it. */
export const ALL_FACILITIES = SUPPLIERS.flatMap((supplier) =>
  supplier.facilities.map((facility) => ({ ...facility, supplierId: supplier.id })),
);

/** Plants that can build a given kind of part. */
export function facilitiesWithCapability(capability: Capability) {
  return ALL_FACILITIES.filter((facility) => facility.capabilities.includes(capability));
}
