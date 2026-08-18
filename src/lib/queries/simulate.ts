import { readOne, readRows } from "@/lib/db/query";
import { num } from "@/lib/db/convert";
import { AppError } from "@/lib/db/errors";
import type {
  AffectedPart,
  AffectedProduct,
  GraphEdge,
  GraphNode,
  Simulation,
  SimulationGraph,
  SimulationTarget,
} from "@/lib/domain/types";

/**
 * "Take this plant (or this region) offline. What stops shipping?"
 *
 * The answer is a traversal, and it is the reason this application is built on
 * a graph. The chain is Region <- Facility <- Part <- Part <- ... <- Product,
 * and the number of `Part <- Part` steps is not known in advance: it depends on
 * how deep the bill of materials happens to be for the part that plant makes.
 *
 * The work is split into small, single-purpose queries rather than one large
 * one. Each is independently readable, independently cached by the planner, and
 * several of them run concurrently.
 */

// Note on the `*1..6` bounds that appear in the traversals below.
//
// Cypher requires the bounds of a variable-length pattern to be literals: the
// planner needs them at compile time to choose an expansion strategy, so
// `[:CONTAINS*1..$depth]` is a syntax error rather than a parameter. The 6 is
// therefore written out, and it is deliberately generous - the seed script
// measures the real bill of materials at four Part->Part levels (five hops
// below a Product), so there is headroom for a deeper sub-assembly before
// anything would silently truncate.
//
// If depth ever needed to be user-controlled, the safe technique is selection
// rather than interpolation: keep a fixed map of pre-written statements and
// pick one after validating the key, which is what `selectByDepth` in
// src/lib/db/query.ts does for the bill-of-materials explorer. No user-supplied
// text ever reaches a Cypher string anywhere in this codebase.

/** Above this many nodes a rendered diagram stops being readable. */
const MAX_GRAPH_NODES = 110;

// ---------------------------------------------------------------------------
// Target lookups
// ---------------------------------------------------------------------------

export const FACILITY_TARGET_QUERY = `
  MATCH (facility:Facility {facilityId: $facilityId})-[:LOCATED_IN]->(region:Region)
  MATCH (facility)-[:OPERATED_BY]->(supplier:Supplier)
  OPTIONAL MATCH (supplier)-[:SUBSIDIARY_OF*1..4]->(ancestor:Supplier)
  WHERE NOT (ancestor)-[:SUBSIDIARY_OF]->()
  RETURN facility.facilityId AS id,
         facility.name AS name,
         facility.headcount AS headcount,
         facility.capacityIndex AS capacityIndex,
         facility.requalificationWeeks AS requalificationWeeks,
         supplier.name AS supplierName,
         coalesce(ancestor.name, supplier.name) AS ultimateOwnerName,
         region.code AS regionCode,
         region.name AS regionName,
         region.country AS country,
         region.hazardType AS hazardType,
         region.geopoliticalRisk AS geopoliticalRisk,
         region.naturalHazardRisk AS naturalHazardRisk`;

export const REGION_TARGET_QUERY = `
  MATCH (region:Region {code: $regionCode})
  OPTIONAL MATCH (region)<-[:LOCATED_IN]-(facility:Facility)
  RETURN region.code AS id,
         region.name AS name,
         region.country AS country,
         region.macroRegion AS macroRegion,
         region.hazardType AS hazardType,
         region.geopoliticalRisk AS geopoliticalRisk,
         region.naturalHazardRisk AS naturalHazardRisk,
         region.logisticsRisk AS logisticsRisk,
         count(facility) AS facilityCount`;

// ---------------------------------------------------------------------------
// Directly affected parts
// ---------------------------------------------------------------------------

/**
 * Parts this plant builds, and how much of each part's supply goes away with it.
 *
 * The OPTIONAL MATCH is what turns a list of parts into a risk assessment: it
 * adds up the share held by every *other* plant that can build the same part,
 * so a part with a 40% second source reads very differently from one where the
 * disrupted plant is the only option.
 */
export const FACILITY_DIRECT_PARTS_QUERY = `
  MATCH (part:Part)-[made:MADE_AT]->(:Facility {facilityId: $facilityId})
  OPTIONAL MATCH (part)-[alternateSource:MADE_AT]->(other:Facility)
  WHERE other.facilityId <> $facilityId
  WITH part, made, sum(alternateSource.sharePct) AS remainingSharePct
  RETURN part.partNumber AS partNumber,
         part.name AS name,
         part.category AS category,
         made.sharePct AS lostSharePct,
         remainingSharePct AS remainingSharePct,
         made.leadTimeDays AS leadTimeDays,
         null AS viaMaterial
  ORDER BY lostSharePct DESC, name`;

/** Parts built at any plant inside the region. */
export const REGION_DIRECT_PARTS_QUERY = `
  MATCH (part:Part)-[made:MADE_AT]->(:Facility)-[:LOCATED_IN]->(:Region {code: $regionCode})
  WITH part, sum(made.sharePct) AS lostSharePct, min(made.leadTimeDays) AS leadTimeDays
  OPTIONAL MATCH (part)-[elsewhere:MADE_AT]->(:Facility)-[:LOCATED_IN]->(otherRegion:Region)
  WHERE otherRegion.code <> $regionCode
  WITH part, lostSharePct, leadTimeDays, sum(elsewhere.sharePct) AS remainingSharePct
  RETURN part.partNumber AS partNumber,
         part.name AS name,
         part.category AS category,
         lostSharePct,
         remainingSharePct,
         leadTimeDays,
         null AS viaMaterial
  ORDER BY lostSharePct DESC, name`;

/**
 * Parts hit through the materials layer rather than through a plant.
 *
 * This is the route that a supplier-centric relational schema does not have.
 * The part is not made here and its supplier is not based here; it simply
 * consumes a material that this region digs out of the ground. The share of
 * world supply the region holds becomes the share of the part at risk.
 */
export const REGION_MATERIAL_PARTS_QUERY = `
  MATCH (part:Part)-[:REQUIRES]->(material:Material)-[sourced:SOURCED_FROM]->(:Region {code: $regionCode})
  WITH part, material, sourced
  ORDER BY sourced.globalSharePct DESC
  WITH part, head(collect(material.name)) AS viaMaterial, max(sourced.globalSharePct) AS lostSharePct
  RETURN part.partNumber AS partNumber,
         part.name AS name,
         part.category AS category,
         lostSharePct,
         100 - lostSharePct AS remainingSharePct,
         null AS leadTimeDays,
         viaMaterial
  ORDER BY lostSharePct DESC, name`;

// ---------------------------------------------------------------------------
// Propagation upward through the bill of materials
// ---------------------------------------------------------------------------

/**
 * Every sub-assembly that transitively contains one of the affected parts.
 *
 * This is the multi-hop traversal at the centre of the application. `*1..6`
 * walks an unknown number of CONTAINS levels; the same question in SQL needs a
 * recursive common table expression, and the query has to be re-planned every
 * time the bill of materials gets a level deeper.
 */
/**
 * A note on the direction these traversals are written in.
 *
 * `(a)-[:CONTAINS*1..6]->(b)` and `(b)<-[:CONTAINS*1..6]-(a)` mean exactly the
 * same thing, and on a small graph they usually plan the same way. Against the
 * real instance they did not: written product-first, the planner expanded
 * forward from all eleven products, which fans out combinatorially through a
 * board with two hundred children, and the query took 3.2 seconds for 31 seed
 * parts. Written from the seed - which the caller has already bound by
 * partNumber, so it is an index seek - the same query returns the same rows in
 * about 100 ms of server time.
 *
 * So: every traversal in this file starts from the node the caller named, and
 * expands outward. It costs nothing to write and it is the difference between a
 * demo that feels instant and one that does not.
 */
export const ANCESTOR_PARTS_QUERY = `
  MATCH (seed:Part)
  WHERE seed.partNumber IN $seedPartNumbers
  MATCH (seed)<-[:CONTAINS*1..6]-(ancestor:Part)
  RETURN DISTINCT ancestor.partNumber AS partNumber,
                  ancestor.name AS name,
                  ancestor.category AS category`;

/** Finished goods reachable from the affected parts, with the route recorded. */
export const AFFECTED_PRODUCTS_QUERY = `
  MATCH (seed:Part)
  WHERE seed.partNumber IN $seedPartNumbers
  MATCH path = (seed)<-[:CONTAINS*1..6]-(product:Product)
  WITH product, seed, min(length(path)) AS hops
  WITH product,
       collect({partNumber: seed.partNumber, hops: hops}) AS via,
       min(hops) AS nearestHops
  RETURN product.sku AS sku,
         product.name AS name,
         product.line AS line,
         product.monthlyRevenueUsd AS monthlyRevenueUsd,
         nearestHops,
         size(via) AS affectedPartCount,
         via
  ORDER BY monthlyRevenueUsd DESC`;

/**
 * The CONTAINS edges that exist *between nodes we already decided to show*.
 *
 * Fetching the edges separately from the nodes keeps the diagram query flat and
 * cheap: it is two single-hop scans over a bounded id list, with no path
 * expansion at all. The layout algorithm then derives the tiers from these
 * edges on the server, so the browser receives a graph that is already laid out
 * in layers rather than a blob it has to force-simulate.
 */
export const SUBGRAPH_EDGES_QUERY = `
  MATCH (parent:Part)-[rel:CONTAINS]->(child:Part)
  WHERE parent.partNumber IN $partNumbers AND child.partNumber IN $partNumbers
  RETURN parent.partNumber AS source, child.partNumber AS target, rel.qtyPerUnit AS qty
  UNION ALL
  MATCH (product:Product)-[rel:CONTAINS]->(child:Part)
  WHERE product.sku IN $skus AND child.partNumber IN $partNumbers
  RETURN product.sku AS source, child.partNumber AS target, rel.qtyPerUnit AS qty`;

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

export const REGION_MATERIALS_QUERY = `
  MATCH (material:Material)-[sourced:SOURCED_FROM]->(:Region {code: $regionCode})
  OPTIONAL MATCH (part:Part)-[:REQUIRES]->(material)
  RETURN material.materialId AS materialId,
         material.name AS name,
         sourced.globalSharePct AS globalSharePct,
         count(DISTINCT part) AS partCount
  ORDER BY globalSharePct DESC`;

export const REGION_DISRUPTIONS_QUERY = `
  MATCH (disruption:Disruption)-[impact:IMPACTED]->(:Region {code: $regionCode})
  RETURN disruption.disruptionId AS id,
         disruption.name AS name,
         disruption.year AS year,
         disruption.disruptionType AS disruptionType,
         impact.downtimeDays AS downtimeDays,
         disruption.summary AS summary
  ORDER BY disruption.year DESC`;

export const TOTAL_REVENUE_QUERY = `
  MATCH (product:Product)
  RETURN sum(product.monthlyRevenueUsd) AS totalMonthlyRevenueUsd`;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function simulateFacilityShock(facilityId: string): Promise<Simulation> {
  // Wave one. Neither of these depends on the other, so they go together.
  const [target, directRows] = await Promise.all([
    readOne<Record<string, unknown>>(FACILITY_TARGET_QUERY, { facilityId }),
    readRows<Record<string, unknown>>(FACILITY_DIRECT_PARTS_QUERY, { facilityId }),
  ]);

  if (!target) throw new AppError("NOT_FOUND", `No facility with id "${facilityId}".`);

  const simulationTarget: SimulationTarget = {
    kind: "Facility",
    id: String(target.id),
    name: String(target.name),
    subtitle: `${target.supplierName} · ${target.regionName}, ${target.country}`,
    detail: {
      Operator: String(target.supplierName),
      "Ultimate owner": String(target.ultimateOwnerName),
      Region: `${target.regionName}, ${target.country}`,
      Headcount: num(target.headcount),
      "Capacity index": num(target.capacityIndex),
      "Requalification (weeks)": num(target.requalificationWeeks),
      "Primary hazard": String(target.hazardType),
      "Geopolitical risk": num(target.geopoliticalRisk),
      "Natural hazard risk": num(target.naturalHazardRisk),
    },
  };

  return assemble(simulationTarget, directRows.map(toAffectedPart), String(target.regionCode));
}

export async function simulateRegionShock(regionCode: string): Promise<Simulation> {
  // Wave one: the region code is the input, so all three go together.
  const [target, madeHere, viaMaterials] = await Promise.all([
    readOne<Record<string, unknown>>(REGION_TARGET_QUERY, { regionCode }),
    readRows<Record<string, unknown>>(REGION_DIRECT_PARTS_QUERY, { regionCode }),
    readRows<Record<string, unknown>>(REGION_MATERIAL_PARTS_QUERY, { regionCode }),
  ]);

  if (!target) throw new AppError("NOT_FOUND", `No region with code "${regionCode}".`);

  // A part can be hit both ways at once - built in the region *and* dependent on
  // a material the region supplies. Keep the worse of the two rather than
  // double-counting it, and preserve whichever explanation is the loud one.
  const byPartNumber = new Map<string, AffectedPart>();
  for (const row of [...madeHere, ...viaMaterials].map(toAffectedPart)) {
    const existing = byPartNumber.get(row.partNumber);
    if (!existing || row.lostSharePct > existing.lostSharePct) byPartNumber.set(row.partNumber, row);
  }

  const simulationTarget: SimulationTarget = {
    kind: "Region",
    id: String(target.id),
    name: `${target.name}, ${target.country}`,
    subtitle: `${target.macroRegion} · ${num(target.facilityCount)} plants in the dataset`,
    detail: {
      Country: String(target.country),
      "Macro region": String(target.macroRegion),
      Plants: num(target.facilityCount),
      "Primary hazard": String(target.hazardType),
      "Geopolitical risk": num(target.geopoliticalRisk),
      "Natural hazard risk": num(target.naturalHazardRisk),
      "Logistics risk": num(target.logisticsRisk),
    },
  };

  const direct = [...byPartNumber.values()].sort((a, b) => b.lostSharePct - a.lostSharePct);
  return assemble(simulationTarget, direct, regionCode);
}

/**
 * Shared second half: propagate the directly affected parts up to finished
 * goods, price the damage, and build a diagram of what happened.
 */
async function assemble(
  target: SimulationTarget,
  directParts: AffectedPart[],
  regionCode: string,
): Promise<Simulation> {
  const seedPartNumbers = directParts.map((part) => part.partNumber);
  const hasSeeds = seedPartNumbers.length > 0;

  // One round trip for everything that can be known at this point. Against an
  // instance with a ~1 second round-trip time the query cost is almost
  // irrelevant next to the number of times we go and ask - so the work is
  // arranged into as few waves as the data dependencies allow. This is wave
  // two of three; the caller did wave one, and the diagram's edges are wave
  // three, because they depend on which nodes survive selection.
  const [materialRows, disruptionRows, totalRevenueRow, ancestorRows, productRows] = await Promise.all([
    readRows<Record<string, unknown>>(REGION_MATERIALS_QUERY, { regionCode }),
    readRows<Record<string, unknown>>(REGION_DISRUPTIONS_QUERY, { regionCode }),
    readOne<{ totalMonthlyRevenueUsd: unknown }>(TOTAL_REVENUE_QUERY),
    hasSeeds
      ? readRows<Record<string, unknown>>(ANCESTOR_PARTS_QUERY, { seedPartNumbers })
      : Promise.resolve([] as Record<string, unknown>[]),
    hasSeeds
      ? readRows<Record<string, unknown>>(AFFECTED_PRODUCTS_QUERY, { seedPartNumbers })
      : Promise.resolve([] as Record<string, unknown>[]),
  ]);

  const materials = materialRows.map((row) => ({
    materialId: String(row.materialId),
    name: String(row.name),
    globalSharePct: num(row.globalSharePct),
    partCount: num(row.partCount),
  }));

  const disruptionHistory = disruptionRows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    year: num(row.year),
    disruptionType: String(row.disruptionType),
    downtimeDays: num(row.downtimeDays),
    summary: String(row.summary),
  }));

  const totalMonthlyRevenueUsd = num(totalRevenueRow?.totalMonthlyRevenueUsd);

  // Nothing is made here and no material sourced here reaches a part, so
  // nothing propagates.
  if (!hasSeeds) {
    return {
      target,
      directParts: [],
      affectedProducts: [],
      materials,
      disruptionHistory,
      totals: {
        directPartCount: 0,
        totalPartCount: 0,
        productCount: 0,
        monthlyRevenueAtRiskUsd: 0,
        revenueSharePct: 0,
        soleSourcedPartCount: 0,
      },
      graph: { nodes: [], edges: [], truncated: false },
    };
  }

  const lossByPartNumber = new Map(directParts.map((part) => [part.partNumber, part]));

  const affectedProducts: AffectedProduct[] = productRows.map((row) => {
    const via = (row.via as { partNumber: string; hops: unknown }[]) ?? [];

    // A product is only as broken as its worst missing part. If any part
    // beneath it is 100% gone, the whole line stops; if the worst gap is 40%,
    // we treat 40% of that product's revenue as exposed. That is a stated
    // heuristic, not a forecast - it assumes no inventory buffer and no
    // partial-build strategy, which is the conservative reading.
    let worstLostSharePct = 0;
    const contributors: { partNumber: string; name: string; lostSharePct: number }[] = [];

    for (const entry of via) {
      const part = lossByPartNumber.get(entry.partNumber);
      if (!part) continue;
      worstLostSharePct = Math.max(worstLostSharePct, part.lostSharePct);
      contributors.push({ partNumber: part.partNumber, name: part.name, lostSharePct: part.lostSharePct });
    }

    contributors.sort((a, b) => b.lostSharePct - a.lostSharePct);
    const monthlyRevenueUsd = num(row.monthlyRevenueUsd);

    return {
      sku: String(row.sku),
      name: String(row.name),
      line: String(row.line),
      monthlyRevenueUsd,
      worstLostSharePct,
      nearestHops: num(row.nearestHops),
      affectedPartCount: num(row.affectedPartCount),
      revenueAtRiskUsd: (monthlyRevenueUsd * worstLostSharePct) / 100,
      sampleParts: contributors.slice(0, 6),
    };
  });

  const ancestors = ancestorRows.map((row) => ({
    partNumber: String(row.partNumber),
    name: String(row.name),
    category: String(row.category),
  }));

  const graph = await buildGraph(target, directParts, ancestors, affectedProducts);

  const monthlyRevenueAtRiskUsd = affectedProducts.reduce((total, product) => total + product.revenueAtRiskUsd, 0);
  const allPartNumbers = new Set([...seedPartNumbers, ...ancestors.map((a) => a.partNumber)]);

  return {
    target,
    directParts,
    affectedProducts,
    materials,
    disruptionHistory,
    totals: {
      directPartCount: directParts.length,
      totalPartCount: allPartNumbers.size,
      productCount: affectedProducts.length,
      monthlyRevenueAtRiskUsd,
      revenueSharePct: totalMonthlyRevenueUsd > 0 ? (monthlyRevenueAtRiskUsd / totalMonthlyRevenueUsd) * 100 : 0,
      soleSourcedPartCount: directParts.filter((part) => part.soleSource).length,
    },
    graph,
  };
}

/**
 * Choose what to draw and lay it out in tiers.
 *
 * Selection comes first: a region-wide shock can touch four hundred parts, and
 * four hundred boxes is not a diagram. We keep the origin, every finished good,
 * the worst-hit direct parts, and the sub-assemblies that actually connect
 * them, then say plainly in the UI when something was left out.
 */
async function buildGraph(
  target: SimulationTarget,
  directParts: AffectedPart[],
  ancestors: { partNumber: string; name: string; category: string }[],
  products: AffectedProduct[],
): Promise<SimulationGraph> {
  const productBudget = products.length;
  const seedBudget = Math.max(8, Math.floor((MAX_GRAPH_NODES - productBudget - 1) * 0.45));

  const keptSeeds = directParts.slice(0, seedBudget);
  const keptSeedNumbers = new Set(keptSeeds.map((part) => part.partNumber));

  const ancestorBudget = Math.max(0, MAX_GRAPH_NODES - productBudget - keptSeeds.length - 1);
  const keptAncestors = ancestors
    .filter((ancestor) => !keptSeedNumbers.has(ancestor.partNumber))
    .slice(0, ancestorBudget);

  const truncated = keptSeeds.length < directParts.length || keptAncestors.length < ancestors.length;

  const partNumbers = [...keptSeedNumbers, ...keptAncestors.map((a) => a.partNumber)];
  const skus = products.map((product) => product.sku);

  const edgeRows = partNumbers.length
    ? await readRows<{ source: string; target: string; qty: unknown }>(SUBGRAPH_EDGES_QUERY, { partNumbers, skus })
    : [];

  const nodeIds = new Set<string>([target.id, ...partNumbers, ...skus]);
  const edges: GraphEdge[] = [];
  const childrenOf = new Map<string, string[]>();

  for (const row of edgeRows) {
    if (!nodeIds.has(row.source) || !nodeIds.has(row.target)) continue;
    edges.push({ source: row.source, target: row.target, kind: "CONTAINS" });
    const list = childrenOf.get(row.source);
    if (list) list.push(row.target);
    else childrenOf.set(row.source, [row.target]);
  }

  // The origin sits below every part it makes.
  for (const part of keptSeeds) {
    edges.push({
      source: part.partNumber,
      target: target.id,
      kind: part.viaMaterial ? "REQUIRES" : "MADE_AT",
      label: part.viaMaterial ?? undefined,
    });
    const list = childrenOf.get(part.partNumber);
    if (list) list.push(target.id);
    else childrenOf.set(part.partNumber, [target.id]);
  }

  // Tier = distance above the origin, measured as the longest chain downward.
  // Memoised depth-first, which is safe because the seed script guarantees the
  // CONTAINS graph is acyclic.
  const tierCache = new Map<string, number>([[target.id, 0]]);
  const resolving = new Set<string>();

  const tierOf = (id: string): number => {
    const cached = tierCache.get(id);
    if (cached !== undefined) return cached;
    if (resolving.has(id)) return 1; // defensive: should be unreachable on a DAG

    resolving.add(id);
    let tier = 1;
    for (const child of childrenOf.get(id) ?? []) tier = Math.max(tier, tierOf(child) + 1);
    resolving.delete(id);

    tierCache.set(id, tier);
    return tier;
  };

  const nodes: GraphNode[] = [
    {
      id: target.id,
      kind: target.kind,
      label: target.name,
      tier: 0,
      emphasis: "origin",
      meta: target.subtitle,
    },
    ...keptSeeds.map<GraphNode>((part) => ({
      id: part.partNumber,
      kind: "Part",
      label: part.name,
      tier: tierOf(part.partNumber),
      emphasis: "direct",
      meta: part.viaMaterial ? `via ${part.viaMaterial}` : `${Math.round(part.lostSharePct)}% of supply`,
    })),
    ...keptAncestors.map<GraphNode>((ancestor) => ({
      id: ancestor.partNumber,
      kind: "Part",
      label: ancestor.name,
      tier: tierOf(ancestor.partNumber),
      emphasis: "indirect",
      meta: ancestor.category,
    })),
    ...products.map<GraphNode>((product) => ({
      id: product.sku,
      kind: "Product",
      label: product.name,
      tier: tierOf(product.sku),
      emphasis: "product",
      meta: `${Math.round(product.worstLostSharePct)}% supply gap`,
    })),
  ];

  // Products must read as the top row even when a shortcut edge would place one
  // lower than a sub-assembly it sits beside.
  const topTier = Math.max(...nodes.map((node) => node.tier));
  for (const node of nodes) {
    if (node.kind === "Product") node.tier = topTier;
  }

  return { nodes, edges, truncated };
}

function toAffectedPart(row: Record<string, unknown>): AffectedPart {
  const remainingSharePct = num(row.remainingSharePct);
  return {
    partNumber: String(row.partNumber),
    name: String(row.name),
    category: String(row.category),
    lostSharePct: num(row.lostSharePct),
    remainingSharePct,
    soleSource: remainingSharePct <= 0,
    leadTimeDays: num(row.leadTimeDays),
    viaMaterial: row.viaMaterial ? String(row.viaMaterial) : null,
  };
}
