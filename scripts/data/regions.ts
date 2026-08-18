/**
 * Manufacturing and mining regions.
 *
 * Risk scores are 0-100 and are *illustrative*. They are modelled on the kinds
 * of factors real supply-chain teams track (export controls, earthquake and
 * typhoon exposure, port congestion) but they are not sourced from a live risk
 * feed, and the supplier names in this dataset are fictional. The README says
 * so explicitly; nothing in the UI claims otherwise.
 */
export interface RegionSpec {
  code: string;
  name: string;
  country: string;
  macroRegion: "APAC" | "EMEA" | "Americas";
  /** Export controls, sanctions exposure, political instability. */
  geopoliticalRisk: number;
  /** Earthquake / typhoon / flood / drought exposure. */
  naturalHazardRisk: number;
  hazardType: string;
  /** Port congestion, single-corridor dependence, customs friction. */
  logisticsRisk: number;
}

export const REGIONS: RegionSpec[] = [
  // --- East Asia: the dense core of electronics manufacturing --------------
  { code: "TW-HSZ", name: "Hsinchu", country: "Taiwan", macroRegion: "APAC", geopoliticalRisk: 78, naturalHazardRisk: 72, hazardType: "Earthquake, drought", logisticsRisk: 40 },
  { code: "TW-TNN", name: "Tainan", country: "Taiwan", macroRegion: "APAC", geopoliticalRisk: 78, naturalHazardRisk: 68, hazardType: "Earthquake, typhoon", logisticsRisk: 42 },
  { code: "CN-SZX", name: "Shenzhen", country: "China", macroRegion: "APAC", geopoliticalRisk: 66, naturalHazardRisk: 38, hazardType: "Typhoon", logisticsRisk: 34 },
  { code: "CN-SUZ", name: "Suzhou", country: "China", macroRegion: "APAC", geopoliticalRisk: 66, naturalHazardRisk: 30, hazardType: "Flood", logisticsRisk: 32 },
  { code: "CN-CQG", name: "Chongqing", country: "China", macroRegion: "APAC", geopoliticalRisk: 64, naturalHazardRisk: 44, hazardType: "Flood, heat curtailment", logisticsRisk: 46 },
  { code: "CN-IMN", name: "Baotou, Inner Mongolia", country: "China", macroRegion: "APAC", geopoliticalRisk: 82, naturalHazardRisk: 24, hazardType: "Drought", logisticsRisk: 52 },
  { code: "CN-XJG", name: "Xinjiang", country: "China", macroRegion: "APAC", geopoliticalRisk: 88, naturalHazardRisk: 22, hazardType: "Drought", logisticsRisk: 58 },
  { code: "KR-GUM", name: "Gumi", country: "South Korea", macroRegion: "APAC", geopoliticalRisk: 48, naturalHazardRisk: 30, hazardType: "Typhoon", logisticsRisk: 26 },
  { code: "KR-ICN", name: "Icheon", country: "South Korea", macroRegion: "APAC", geopoliticalRisk: 48, naturalHazardRisk: 26, hazardType: "Flood", logisticsRisk: 24 },
  { code: "JP-KUM", name: "Kumamoto", country: "Japan", macroRegion: "APAC", geopoliticalRisk: 18, naturalHazardRisk: 84, hazardType: "Earthquake, volcanic ash", logisticsRisk: 22 },
  { code: "JP-YKK", name: "Yokkaichi", country: "Japan", macroRegion: "APAC", geopoliticalRisk: 18, naturalHazardRisk: 66, hazardType: "Earthquake, tsunami", logisticsRisk: 20 },

  // --- South & Southeast Asia: the diversification destinations ------------
  { code: "MY-PEN", name: "Penang", country: "Malaysia", macroRegion: "APAC", geopoliticalRisk: 26, naturalHazardRisk: 20, hazardType: "Flood", logisticsRisk: 28 },
  { code: "SG-JUR", name: "Jurong", country: "Singapore", macroRegion: "APAC", geopoliticalRisk: 14, naturalHazardRisk: 12, hazardType: "Flood", logisticsRisk: 12 },
  { code: "VN-BNH", name: "Bac Ninh", country: "Vietnam", macroRegion: "APAC", geopoliticalRisk: 34, naturalHazardRisk: 40, hazardType: "Typhoon, flood", logisticsRisk: 44 },
  { code: "TH-AYA", name: "Ayutthaya", country: "Thailand", macroRegion: "APAC", geopoliticalRisk: 30, naturalHazardRisk: 74, hazardType: "Flood", logisticsRisk: 36 },
  { code: "PH-LAG", name: "Laguna", country: "Philippines", macroRegion: "APAC", geopoliticalRisk: 32, naturalHazardRisk: 70, hazardType: "Typhoon, volcanic", logisticsRisk: 48 },
  { code: "ID-SUL", name: "Sulawesi", country: "Indonesia", macroRegion: "APAC", geopoliticalRisk: 40, naturalHazardRisk: 66, hazardType: "Earthquake", logisticsRisk: 62 },
  { code: "IN-KAN", name: "Kanchipuram", country: "India", macroRegion: "APAC", geopoliticalRisk: 24, naturalHazardRisk: 34, hazardType: "Cyclone, flood", logisticsRisk: 40 },
  { code: "IN-NOI", name: "Noida", country: "India", macroRegion: "APAC", geopoliticalRisk: 24, naturalHazardRisk: 22, hazardType: "Heat", logisticsRisk: 38 },
  { code: "IN-PUN", name: "Pune", country: "India", macroRegion: "APAC", geopoliticalRisk: 24, naturalHazardRisk: 26, hazardType: "Flood", logisticsRisk: 36 },

  // --- EMEA ----------------------------------------------------------------
  { code: "DE-DRE", name: "Dresden", country: "Germany", macroRegion: "EMEA", geopoliticalRisk: 16, naturalHazardRisk: 18, hazardType: "Flood", logisticsRisk: 18 },
  { code: "IE-KLD", name: "Kildare", country: "Ireland", macroRegion: "EMEA", geopoliticalRisk: 12, naturalHazardRisk: 12, hazardType: "Storm", logisticsRisk: 20 },
  { code: "IL-KIR", name: "Kiryat Gat", country: "Israel", macroRegion: "EMEA", geopoliticalRisk: 74, naturalHazardRisk: 26, hazardType: "Earthquake", logisticsRisk: 44 },
  { code: "PL-WRO", name: "Wroclaw", country: "Poland", macroRegion: "EMEA", geopoliticalRisk: 34, naturalHazardRisk: 16, hazardType: "Flood", logisticsRisk: 22 },
  { code: "CZ-PLZ", name: "Plzen", country: "Czechia", macroRegion: "EMEA", geopoliticalRisk: 26, naturalHazardRisk: 14, hazardType: "Flood", logisticsRisk: 20 },
  { code: "UA-ODS", name: "Odesa", country: "Ukraine", macroRegion: "EMEA", geopoliticalRisk: 96, naturalHazardRisk: 18, hazardType: "Storm", logisticsRisk: 88 },
  { code: "RU-KRA", name: "Krasnoyarsk", country: "Russia", macroRegion: "EMEA", geopoliticalRisk: 92, naturalHazardRisk: 20, hazardType: "Wildfire", logisticsRisk: 78 },
  { code: "ZA-NWP", name: "North West Province", country: "South Africa", macroRegion: "EMEA", geopoliticalRisk: 46, naturalHazardRisk: 24, hazardType: "Drought, grid failure", logisticsRisk: 64 },
  { code: "CD-KAT", name: "Katanga", country: "DR Congo", macroRegion: "EMEA", geopoliticalRisk: 90, naturalHazardRisk: 30, hazardType: "Flood", logisticsRisk: 86 },
  { code: "MA-TAN", name: "Tangier", country: "Morocco", macroRegion: "EMEA", geopoliticalRisk: 28, naturalHazardRisk: 30, hazardType: "Earthquake", logisticsRisk: 30 },

  // --- Americas ------------------------------------------------------------
  { code: "US-AZC", name: "Chandler, Arizona", country: "United States", macroRegion: "Americas", geopoliticalRisk: 12, naturalHazardRisk: 28, hazardType: "Drought, heat", logisticsRisk: 16 },
  { code: "US-ORH", name: "Hillsboro, Oregon", country: "United States", macroRegion: "Americas", geopoliticalRisk: 12, naturalHazardRisk: 34, hazardType: "Earthquake, wildfire", logisticsRisk: 16 },
  { code: "US-TXA", name: "Austin, Texas", country: "United States", macroRegion: "Americas", geopoliticalRisk: 12, naturalHazardRisk: 40, hazardType: "Grid failure, freeze", logisticsRisk: 18 },
  { code: "US-NCS", name: "Spruce Pine, North Carolina", country: "United States", macroRegion: "Americas", geopoliticalRisk: 12, naturalHazardRisk: 58, hazardType: "Hurricane, flood", logisticsRisk: 30 },
  { code: "MX-JAL", name: "Guadalajara", country: "Mexico", macroRegion: "Americas", geopoliticalRisk: 36, naturalHazardRisk: 34, hazardType: "Earthquake", logisticsRisk: 26 },
  { code: "BR-MAN", name: "Manaus", country: "Brazil", macroRegion: "Americas", geopoliticalRisk: 32, naturalHazardRisk: 38, hazardType: "Flood, drought", logisticsRisk: 58 },
  { code: "CL-ANF", name: "Antofagasta", country: "Chile", macroRegion: "Americas", geopoliticalRisk: 28, naturalHazardRisk: 62, hazardType: "Earthquake, water stress", logisticsRisk: 44 },
  { code: "AU-WAP", name: "Pilbara, Western Australia", country: "Australia", macroRegion: "APAC", geopoliticalRisk: 10, naturalHazardRisk: 44, hazardType: "Cyclone", logisticsRisk: 34 },
];
