import { REGIONS } from "../data/regions";
import { MATERIALS } from "../data/materials";
import { SUPPLIERS, ALL_FACILITIES, facilitiesWithCapability, type Capability } from "../data/suppliers";
import { PARTS, PRODUCTS, ALTERNATES, type PartSpec } from "../data/catalog";
import { generatePassives, generatePassiveAttachments } from "../data/passives";
import { DISRUPTIONS } from "../data/disruptions";
import { createRng } from "./rng";

/**
 * Turns the hand-written catalogue into flat row arrays, one per node label and
 * one per relationship type, ready to be handed to Cypher through UNWIND.
 *
 * This module performs no I/O. It is a pure function of the source data and a
 * fixed seed, which means the whole dataset can be built, inspected and
 * validated without a database connection - and the validation below runs
 * before a single write reaches CognoDB.
 */

export interface NodeRows {
  regions: Record<string, unknown>[];
  materials: Record<string, unknown>[];
  suppliers: Record<string, unknown>[];
  facilities: Record<string, unknown>[];
  parts: Record<string, unknown>[];
  products: Record<string, unknown>[];
  disruptions: Record<string, unknown>[];
}

export interface RelRows {
  productContains: { sku: string; pn: string; qty: number }[];
  partContains: { parentPn: string; childPn: string; qty: number }[];
  madeAt: { pn: string; facilityId: string; sharePct: number; leadTimeDays: number; unitCostUsd: number }[];
  requires: { pn: string; materialId: string; gramsPerUnit: number }[];
  sourcedFrom: { materialId: string; regionCode: string; globalSharePct: number }[];
  operatedBy: { facilityId: string; supplierId: string }[];
  locatedIn: { facilityId: string; regionCode: string }[];
  subsidiaryOf: { childId: string; parentId: string }[];
  alternateFor: { partPn: string; alternatePn: string; qualified: boolean; costDeltaPct: number; performanceNote: string }[];
  impacted: { disruptionId: string; regionCode: string; severity: number; downtimeDays: number }[];
}

export interface Dataset {
  nodes: NodeRows;
  rels: RelRows;
  stats: { nodeCount: number; relCount: number; maxBomDepth: number };
}

/** Typical procurement lead time by the kind of plant involved, in days. */
const BASE_LEAD_TIME: Record<Capability, number> = {
  "wafer-fab": 92,
  "advanced-packaging": 46,
  "display-fab": 40,
  "camera-module": 35,
  "battery-cell": 34,
  "passive-components": 24,
  connector: 18,
  "pcb-substrate": 30,
  chemical: 45,
  magnet: 44,
  "precision-machining": 22,
  "rf-module": 40,
  "final-assembly": 12,
  "test-assembly": 20,
  "mine-refinery": 70,
  "industrial-gas": 55,
};

export function buildDataset(): Dataset {
  const rng = createRng("faultline-dataset-v1");

  const passives = generatePassives();
  const allParts: PartSpec[] = [...PARTS, ...passives];

  const partByPn = new Map(allParts.map((part) => [part.pn, part]));
  const facilityById = new Map(ALL_FACILITIES.map((facility) => [facility.id, facility]));
  const regionByCode = new Map(REGIONS.map((region) => [region.code, region]));
  const materialById = new Map(MATERIALS.map((material) => [material.id, material]));
  const supplierById = new Map(SUPPLIERS.map((supplier) => [supplier.id, supplier]));

  // -------------------------------------------------------------------------
  // Referential integrity. Every one of these would otherwise become a silently
  // missing relationship: MERGE on a non-existent node creates a blank one, and
  // the graph would quietly lie. Failing here is much cheaper than debugging a
  // query later.
  // -------------------------------------------------------------------------
  const problems: string[] = [];

  const requirePart = (pn: string, context: string) => {
    if (!partByPn.has(pn)) problems.push(`${context}: unknown part "${pn}"`);
  };

  for (const part of allParts) {
    for (const child of part.children ?? []) requirePart(child.pn, `part ${part.pn} children`);
    for (const material of part.materials ?? []) {
      if (!materialById.has(material.id)) problems.push(`part ${part.pn}: unknown material "${material.id}"`);
    }
    for (const source of part.sources ?? []) {
      const facility = facilityById.get(source.facilityId);
      if (!facility) {
        problems.push(`part ${part.pn}: unknown facility "${source.facilityId}"`);
      } else if (!facility.capabilities.includes(part.capability)) {
        problems.push(`part ${part.pn}: facility ${facility.id} cannot do "${part.capability}"`);
      }
    }
    if (!part.sources && facilitiesWithCapability(part.capability).length === 0) {
      problems.push(`part ${part.pn}: no facility has capability "${part.capability}"`);
    }
  }

  for (const product of PRODUCTS) {
    for (const child of product.children) requirePart(child.pn, `product ${product.sku} children`);
  }
  for (const alternate of ALTERNATES) {
    requirePart(alternate.partPn, "alternates");
    requirePart(alternate.alternatePn, "alternates");
  }
  for (const facility of ALL_FACILITIES) {
    if (!regionByCode.has(facility.regionCode)) problems.push(`facility ${facility.id}: unknown region "${facility.regionCode}"`);
    if (!supplierById.has(facility.supplierId)) problems.push(`facility ${facility.id}: unknown supplier "${facility.supplierId}"`);
  }
  for (const supplier of SUPPLIERS) {
    if (supplier.parentId && !supplierById.has(supplier.parentId)) problems.push(`supplier ${supplier.id}: unknown parent "${supplier.parentId}"`);
    if (!regionByCode.has(supplier.hqRegionCode)) problems.push(`supplier ${supplier.id}: unknown HQ region`);
  }
  for (const material of MATERIALS) {
    for (const source of material.sourcedFrom) {
      if (!regionByCode.has(source.regionCode)) problems.push(`material ${material.id}: unknown region "${source.regionCode}"`);
    }
  }
  for (const disruption of DISRUPTIONS) {
    for (const code of disruption.regionCodes) {
      if (!regionByCode.has(code)) problems.push(`disruption ${disruption.id}: unknown region "${code}"`);
    }
  }

  if (problems.length > 0) {
    throw new Error(`Dataset is inconsistent:\n  - ${problems.join("\n  - ")}`);
  }

  // -------------------------------------------------------------------------
  // Bill-of-materials edges, plus a hard guarantee that the BOM is acyclic.
  //
  // This matters more than it looks. Every "explode this product" and "what
  // does this factory feed" query uses an unbounded-ish variable-length
  // traversal. On a cyclic graph those either never terminate or return
  // nonsense, and the failure appears at query time on a live demo rather than
  // at load time. So the invariant is checked here, once, where it is cheap.
  // -------------------------------------------------------------------------
  const partContains: RelRows["partContains"] = [];
  for (const part of allParts) {
    for (const child of part.children ?? []) {
      partContains.push({ parentPn: part.pn, childPn: child.pn, qty: child.qty });
    }
  }
  for (const attachment of generatePassiveAttachments(passives)) {
    partContains.push({ parentPn: attachment.parentPn, childPn: attachment.childPn, qty: attachment.qty });
  }

  const childrenOf = new Map<string, string[]>();
  for (const edge of partContains) {
    const list = childrenOf.get(edge.parentPn);
    if (list) list.push(edge.childPn);
    else childrenOf.set(edge.parentPn, [edge.childPn]);
  }

  const maxBomDepth = assertAcyclicAndMeasureDepth(childrenOf, allParts.map((part) => part.pn));

  // -------------------------------------------------------------------------
  // Sourcing. Parts with pinned sources keep them; the rest are spread across
  // plants that can actually build them, weighted by capacity.
  // -------------------------------------------------------------------------
  const madeAt: RelRows["madeAt"] = [];

  for (const part of allParts) {
    const pinned = part.sources;

    if (pinned) {
      for (const source of pinned) {
        madeAt.push({
          pn: part.pn,
          facilityId: source.facilityId,
          sharePct: source.sharePct,
          leadTimeDays: source.leadTimeDays,
          unitCostUsd: round(part.standardCostUsd * rng.float(0.94, 1.08, 4), 4),
        });
      }
      continue;
    }

    const candidates = facilitiesWithCapability(part.capability);
    const wanted = Math.min(part.sourceCount ?? 2, candidates.length);

    // Weighted, deterministic choice: big plants win more often, but not always.
    const ranked = [...candidates]
      .map((facility) => ({ facility, score: facility.capacityIndex * rng.float(0.55, 1.45, 4) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, wanted)
      .map((entry) => entry.facility);

    const shares = splitShares(ranked.length, rng);

    ranked.forEach((facility, index) => {
      const region = regionByCode.get(facility.regionCode);
      const base = BASE_LEAD_TIME[part.capability];
      const logisticsPenalty = Math.round((region?.logisticsRisk ?? 30) / 6);

      madeAt.push({
        pn: part.pn,
        facilityId: facility.id,
        sharePct: shares[index],
        leadTimeDays: base + logisticsPenalty + rng.int(-4, 9),
        unitCostUsd: round(part.standardCostUsd * rng.float(0.9, 1.14, 4), 4),
      });
    });
  }

  // -------------------------------------------------------------------------
  // Assemble the rows.
  // -------------------------------------------------------------------------
  const nodes: NodeRows = {
    regions: REGIONS.map((region) => ({ ...region })),
    materials: MATERIALS.map(({ sourcedFrom, ...rest }) => ({ ...rest })),
    suppliers: SUPPLIERS.map(({ facilities, parentId, ...rest }) => ({ ...rest })),
    facilities: ALL_FACILITIES.map(({ supplierId, regionCode, capabilities, ...rest }) => ({
      ...rest,
      capabilities: [...capabilities],
    })),
    parts: allParts.map(({ children, materials, sources, sourceCount, ...rest }) => ({ ...rest })),
    products: PRODUCTS.map(({ children, ...rest }) => ({
      ...rest,
      monthlyRevenueUsd: rest.msrpUsd * rest.unitsPerMonth,
    })),
    disruptions: DISRUPTIONS.map(({ regionCodes, ...rest }) => ({ ...rest })),
  };

  const rels: RelRows = {
    productContains: PRODUCTS.flatMap((product) =>
      product.children.map((child) => ({ sku: product.sku, pn: child.pn, qty: child.qty })),
    ),
    partContains,
    madeAt,
    requires: allParts.flatMap((part) =>
      (part.materials ?? []).map((material) => ({
        pn: part.pn,
        materialId: material.id,
        gramsPerUnit: material.gramsPerUnit,
      })),
    ),
    sourcedFrom: MATERIALS.flatMap((material) =>
      material.sourcedFrom.map((source) => ({
        materialId: material.id,
        regionCode: source.regionCode,
        globalSharePct: source.globalSharePct,
      })),
    ),
    operatedBy: ALL_FACILITIES.map((facility) => ({ facilityId: facility.id, supplierId: facility.supplierId })),
    locatedIn: ALL_FACILITIES.map((facility) => ({ facilityId: facility.id, regionCode: facility.regionCode })),
    subsidiaryOf: SUPPLIERS.filter((supplier) => supplier.parentId).map((supplier) => ({
      childId: supplier.id,
      parentId: supplier.parentId as string,
    })),
    alternateFor: ALTERNATES.map((alternate) => ({ ...alternate })),
    impacted: DISRUPTIONS.flatMap((disruption) =>
      disruption.regionCodes.map((regionCode) => ({
        disruptionId: disruption.id,
        regionCode,
        severity: disruption.severity,
        downtimeDays: disruption.downtimeDays,
      })),
    ),
  };

  const nodeCount = Object.values(nodes).reduce((total, rows) => total + rows.length, 0);
  const relCount = Object.values(rels).reduce((total, rows) => total + rows.length, 0);

  return { nodes, rels, stats: { nodeCount, relCount, maxBomDepth } };
}

/**
 * Depth-first search that throws on the first cycle it finds and otherwise
 * returns the longest root-to-leaf chain in the BOM. The "grey" set holds the
 * nodes on the current path, so re-entering one is by definition a cycle.
 */
function assertAcyclicAndMeasureDepth(childrenOf: Map<string, string[]>, allPns: string[]): number {
  const onPath = new Set<string>();
  const depthCache = new Map<string, number>();

  const walk = (pn: string, trail: string[]): number => {
    if (onPath.has(pn)) {
      throw new Error(`Bill of materials contains a cycle: ${[...trail, pn].join(" -> ")}`);
    }

    const cached = depthCache.get(pn);
    if (cached !== undefined) return cached;

    onPath.add(pn);
    let deepest = 0;
    for (const child of childrenOf.get(pn) ?? []) {
      deepest = Math.max(deepest, 1 + walk(child, [...trail, pn]));
    }
    onPath.delete(pn);

    depthCache.set(pn, deepest);
    return deepest;
  };

  let maxDepth = 0;
  for (const pn of allPns) maxDepth = Math.max(maxDepth, walk(pn, []));
  return maxDepth;
}

/** Split 100% across n suppliers: a clear primary, then progressively smaller shares. */
function splitShares(count: number, rng: ReturnType<typeof createRng>): number[] {
  if (count === 1) return [100];

  const raw: number[] = [];
  let remaining = 100;

  for (let i = 0; i < count - 1; i += 1) {
    const share = i === 0 ? rng.int(45, 68) : rng.int(15, Math.max(16, remaining - 12));
    raw.push(Math.min(share, remaining - (count - 1 - i) * 5));
    remaining -= raw[i];
  }
  raw.push(remaining);

  return raw;
}

function round(value: number, decimals: number) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
