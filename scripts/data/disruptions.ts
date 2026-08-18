/**
 * Historical disruption events, attached to regions rather than to plants.
 *
 * These are drawn from things that actually happened to the electronics supply
 * chain. They exist so that "this region is risky" is backed by a record the
 * user can read, instead of being an opaque score. The events are real; the
 * plants they touch in this dataset are fictional, so the graph links a
 * disruption to the *region*, and the traversal works out which plants sat
 * there at the time.
 */
export interface DisruptionSpec {
  id: string;
  name: string;
  type:
    | "Earthquake"
    | "Flood"
    | "Fire"
    | "Drought"
    | "Export control"
    | "Armed conflict"
    | "Power failure"
    | "Pandemic"
    | "Logistics";
  year: number;
  /** How long regional output was materially impaired. */
  downtimeDays: number;
  /** 0-100. */
  severity: number;
  summary: string;
  regionCodes: string[];
}

export const DISRUPTIONS: DisruptionSpec[] = [
  { id: "DIS-2011-TH-FLOOD", name: "Chao Phraya basin floods", type: "Flood", year: 2011, downtimeDays: 135, severity: 92, summary: "Industrial estates north of Bangkok were submerged for months; hard-drive and component output collapsed worldwide.", regionCodes: ["TH-AYA"] },
  { id: "DIS-2016-JP-QUAKE", name: "Kumamoto earthquakes", type: "Earthquake", year: 2016, downtimeDays: 62, severity: 84, summary: "Two large shocks days apart halted image-sensor and semiconductor output in Kyushu.", regionCodes: ["JP-KUM"] },
  { id: "DIS-2021-JP-FIRE", name: "Automotive fab fire", type: "Fire", year: 2021, downtimeDays: 118, severity: 79, summary: "A cleanroom fire at a major analogue fab removed months of automotive chip supply.", regionCodes: ["JP-YKK", "JP-KUM"] },
  { id: "DIS-2021-US-FREEZE", name: "Winter Storm Uri grid failure", type: "Power failure", year: 2021, downtimeDays: 30, severity: 71, summary: "The Texas grid failed; fabs lost power and process chemicals froze, scrapping work in progress.", regionCodes: ["US-TXA"] },
  { id: "DIS-2021-TW-DROUGHT", name: "Taiwan water shortage", type: "Drought", year: 2021, downtimeDays: 210, severity: 63, summary: "The worst drought in half a century forced fabs onto trucked-in water for ultrapure processing.", regionCodes: ["TW-HSZ", "TW-TNN"] },
  { id: "DIS-2022-UA-WAR", name: "Neon supply collapse", type: "Armed conflict", year: 2022, downtimeDays: 400, severity: 95, summary: "Air-separation plants supplying about half the world's semiconductor-grade neon went offline.", regionCodes: ["UA-ODS"] },
  { id: "DIS-2022-CN-LOCKDOWN", name: "Yangtze delta lockdowns", type: "Pandemic", year: 2022, downtimeDays: 68, severity: 74, summary: "Closed-loop manufacturing and trucking restrictions cut output and stranded finished goods.", regionCodes: ["CN-SUZ", "CN-SZX"] },
  { id: "DIS-2022-CN-POWER", name: "Sichuan heatwave curtailment", type: "Power failure", year: 2022, downtimeDays: 21, severity: 58, summary: "Hydropower shortfalls during a record heatwave forced industrial power rationing.", regionCodes: ["CN-CQG"] },
  { id: "DIS-2023-CN-GAGE", name: "Gallium and germanium export licensing", type: "Export control", year: 2023, downtimeDays: 180, severity: 81, summary: "Export licences were required for gallium and germanium, both overwhelmingly refined in one country.", regionCodes: ["CN-IMN"] },
  { id: "DIS-2023-CN-GRAPHITE", name: "Graphite export licensing", type: "Export control", year: 2023, downtimeDays: 150, severity: 72, summary: "Anode-grade graphite was brought under export permit control.", regionCodes: ["CN-IMN"] },
  { id: "DIS-2024-US-HELENE", name: "Hurricane Helene, Spruce Pine", type: "Flood", year: 2024, downtimeDays: 88, severity: 89, summary: "Flooding shut the mines supplying the high-purity quartz used for semiconductor crucibles.", regionCodes: ["US-NCS"] },
  { id: "DIS-2024-RED-SEA", name: "Red Sea diversions", type: "Logistics", year: 2024, downtimeDays: 240, severity: 55, summary: "Vessels rerouted around the Cape, adding roughly two weeks to Asia-Europe transit.", regionCodes: ["MA-TAN", "IN-KAN", "SG-JUR"] },
  { id: "DIS-2022-RU-METALS", name: "Sanctions on Russian metals", type: "Export control", year: 2022, downtimeDays: 365, severity: 68, summary: "Palladium, nickel and aluminium flows were disrupted by sanctions and self-sanctioning by buyers.", regionCodes: ["RU-KRA"] },
  { id: "DIS-2023-ZA-GRID", name: "Load shedding, South Africa", type: "Power failure", year: 2023, downtimeDays: 300, severity: 61, summary: "Sustained rolling blackouts cut platinum-group metal refining output.", regionCodes: ["ZA-NWP"] },
  { id: "DIS-2018-CD-ROADS", name: "Katanga corridor closures", type: "Logistics", year: 2018, downtimeDays: 74, severity: 66, summary: "Border and road closures stranded cobalt hydroxide en route to the coast.", regionCodes: ["CD-KAT"] },
  { id: "DIS-2023-IL-CONFLICT", name: "Regional conflict mobilisation", type: "Armed conflict", year: 2023, downtimeDays: 45, severity: 60, summary: "Reservist call-ups and airspace restrictions slowed fab operations and tool servicing.", regionCodes: ["IL-KIR"] },
  { id: "DIS-2020-GLOBAL-COVID", name: "COVID-19 first wave", type: "Pandemic", year: 2020, downtimeDays: 96, severity: 88, summary: "Simultaneous plant closures across every manufacturing region; the event that started most supply-chain mapping programmes.", regionCodes: ["CN-SZX", "MY-PEN", "PH-LAG", "VN-BNH", "MX-JAL", "IN-KAN"] },
];
