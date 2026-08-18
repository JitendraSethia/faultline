/**
 * The shapes the API returns. Deliberately plain: no Neo4j types survive past
 * the query layer, so a React component never has to know what a Bolt Integer
 * is, and the same objects can be serialised straight to JSON.
 */

export type EntityKind = "Product" | "Part" | "Facility" | "Supplier" | "Region" | "Material";

export interface SearchHit {
  kind: EntityKind;
  id: string;
  name: string;
  subtitle: string | null;
}

export interface GraphCounts {
  products: number;
  parts: number;
  facilities: number;
  suppliers: number;
  regions: number;
  materials: number;
  disruptions: number;
  relationships: number;
}

export interface Overview {
  counts: GraphCounts;
  monthlyRevenueUsd: number;
  soleSourcedParts: number;
  concentrationFindings: number;
  deepestBomLevels: number;
  topExposedRegions: RegionExposure[];
}

export interface RegionExposure {
  code: string;
  name: string;
  country: string;
  geopoliticalRisk: number;
  naturalHazardRisk: number;
  facilityCount: number;
  materialCount: number;
  productCount: number;
  revenueAtRiskUsd: number;
}

/** One plant that makes a part, with the commercial terms of that arrangement. */
export interface PartSource {
  facilityId: string;
  facilityName: string;
  supplierId: string;
  supplierName: string;
  ultimateOwnerId: string;
  ultimateOwnerName: string;
  regionCode: string;
  regionName: string;
  country: string;
  sharePct: number;
  leadTimeDays: number;
  unitCostUsd: number;
  requalificationWeeks: number;
}

export interface AffectedPart {
  partNumber: string;
  name: string;
  category: string;
  /** Share of this part's supply that the disruption removes. */
  lostSharePct: number;
  /** Share still available from plants that are not affected. */
  remainingSharePct: number;
  /** True when nothing else can make this part at all. */
  soleSource: boolean;
  leadTimeDays: number;
  /** Set when the part is hit through a raw material rather than a plant. */
  viaMaterial: string | null;
}

export interface AffectedProduct {
  sku: string;
  name: string;
  line: string;
  monthlyRevenueUsd: number;
  /** Worst single-part supply loss anywhere beneath this product, 0-100. */
  worstLostSharePct: number;
  /** How many bill-of-materials levels down the nearest affected part sits. */
  nearestHops: number;
  affectedPartCount: number;
  revenueAtRiskUsd: number;
  sampleParts: { partNumber: string; name: string; lostSharePct: number }[];
}

export interface SimulationTarget {
  kind: "Facility" | "Region";
  id: string;
  name: string;
  subtitle: string;
  detail: Record<string, string | number>;
}

export interface GraphNode {
  id: string;
  kind: EntityKind;
  label: string;
  /** Layer in the rendered diagram: 0 = origin of the shock, higher = closer to the customer. */
  tier: number;
  emphasis: "origin" | "direct" | "indirect" | "product";
  meta?: string;
}

export interface GraphEdge {
  source: string;
  target: string;
  kind: "CONTAINS" | "MADE_AT" | "REQUIRES" | "SOURCED_FROM" | "LOCATED_IN";
  label?: string;
}

export interface SimulationGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  truncated: boolean;
}

export interface Simulation {
  target: SimulationTarget;
  directParts: AffectedPart[];
  affectedProducts: AffectedProduct[];
  materials: { materialId: string; name: string; globalSharePct: number; partCount: number }[];
  disruptionHistory: { id: string; name: string; year: number; disruptionType: string; downtimeDays: number; summary: string }[];
  totals: {
    directPartCount: number;
    totalPartCount: number;
    productCount: number;
    monthlyRevenueAtRiskUsd: number;
    revenueSharePct: number;
    soleSourcedPartCount: number;
  };
  graph: SimulationGraph;
}

export interface SoleSourceFinding {
  partNumber: string;
  name: string;
  category: string;
  facilityId: string;
  facilityName: string;
  supplierName: string;
  regionName: string;
  country: string;
  geopoliticalRisk: number;
  naturalHazardRisk: number;
  requalificationWeeks: number;
  leadTimeDays: number;
  productCount: number;
  revenueExposedUsd: number;
  hasQualifiedAlternate: boolean;
}

export interface ConcentrationFinding {
  partNumber: string;
  name: string;
  category: string;
  supplierCount: number;
  ownerCount: number;
  regionCount: number;
  sameOwner: boolean;
  sameRegion: boolean;
  ultimateOwners: string[];
  suppliers: string[];
  regions: string[];
  productCount: number;
  revenueExposedUsd: number;
}

export interface BomLine {
  partNumber: string;
  name: string;
  category: string;
  level: number;
  qtyPerProduct: number;
  standardCostUsd: number;
  extendedCostUsd: number;
  sourceCount: number;
}

export interface CriticalPath {
  cumulativeLeadTimeDays: number;
  chain: { partNumber: string; name: string; leadTimeDays: number }[];
}

export interface ProductDetail {
  sku: string;
  name: string;
  line: string;
  category: string;
  msrpUsd: number;
  unitsPerMonth: number;
  monthlyRevenueUsd: number;
  launchYear: number;
  distinctParts: number;
  bomCostUsd: number;
  soleSourcedParts: number;
}

export interface PartDetail {
  partNumber: string;
  name: string;
  category: string;
  capability: string;
  standardCostUsd: number;
  sources: PartSource[];
  materials: { materialId: string; name: string; gramsPerUnit: number; criticality: number }[];
  usedIn: { partNumber: string; name: string; qtyPerUnit: number }[];
  children: { partNumber: string; name: string; qtyPerUnit: number }[];
  products: { sku: string; name: string; monthlyRevenueUsd: number; hops: number }[];
  alternates: RecoveryOption[];
}

export interface RecoveryOption {
  partNumber: string;
  name: string;
  qualified: boolean;
  costDeltaPct: number;
  performanceNote: string;
  sources: {
    facilityName: string;
    supplierName: string;
    regionName: string;
    country: string;
    sharePct: number;
    leadTimeDays: number;
  }[];
  /** False when every plant that could build the alternate sits in the disrupted area. */
  availableOutsideDisruption: boolean;
}
