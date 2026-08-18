import { readOne, readRows } from "@/lib/db/query";
import { num } from "@/lib/db/convert";
import type { Overview, RegionExposure } from "@/lib/domain/types";

/**
 * Dashboard figures.
 *
 * Written as chained aggregations rather than CALL {} subqueries. Both work on
 * Neo4j 5, but chained WITH is the older and more widely implemented form, and
 * this application is talking to CognoDB's openCypher engine rather than to
 * Neo4j itself. Where a plain-Cypher formulation costs nothing, this codebase
 * prefers it.
 */
export const COUNTS_QUERY = `
  MATCH (n:Product)
  WITH count(n) AS products, sum(n.monthlyRevenueUsd) AS monthlyRevenueUsd
  MATCH (n:Part)
  WITH products, monthlyRevenueUsd, count(n) AS parts
  MATCH (n:Facility)
  WITH products, monthlyRevenueUsd, parts, count(n) AS facilities
  MATCH (n:Supplier)
  WITH products, monthlyRevenueUsd, parts, facilities, count(n) AS suppliers
  MATCH (n:Region)
  WITH products, monthlyRevenueUsd, parts, facilities, suppliers, count(n) AS regions
  MATCH (n:Material)
  WITH products, monthlyRevenueUsd, parts, facilities, suppliers, regions, count(n) AS materials
  MATCH (n:Disruption)
  WITH products, monthlyRevenueUsd, parts, facilities, suppliers, regions, materials, count(n) AS disruptions
  MATCH ()-[r]->()
  RETURN products, monthlyRevenueUsd, parts, facilities, suppliers, regions, materials, disruptions,
         count(r) AS relationships`;

/** Number of parts that exactly one plant in the world can build. */
export const SOLE_SOURCE_COUNT_QUERY = `
  MATCH (part:Part)-[:MADE_AT]->(facility:Facility)
  WITH part, count(DISTINCT facility) AS facilityCount
  WHERE facilityCount = 1
  RETURN count(part) AS soleSourcedParts`;

/**
 * Parts whose apparent second source is not really a second source.
 *
 * The ownership walk is the interesting half. `SUBSIDIARY_OF*1..4` climbs from
 * a supplier to whatever sits above it, and the `NOT (ancestor)-[:SUBSIDIARY_OF]->()`
 * filter keeps only the top of the chain, so two vendors filed under different
 * vendor numbers collapse to the same ultimate owner. A relational schema can
 * express this, but only with a recursive CTE per row and a second pass to
 * compare the roots.
 */
export const CONCENTRATION_COUNT_QUERY = `
  MATCH (part:Part)-[:MADE_AT]->(facility:Facility)-[:OPERATED_BY]->(supplier:Supplier)
  OPTIONAL MATCH (supplier)-[:SUBSIDIARY_OF*1..4]->(ancestor:Supplier)
  WHERE NOT (ancestor)-[:SUBSIDIARY_OF]->()
  WITH part, facility, supplier, coalesce(ancestor, supplier) AS owner
  MATCH (facility)-[:LOCATED_IN]->(region:Region)
  WITH part,
       count(DISTINCT facility) AS facilityCount,
       count(DISTINCT supplier) AS supplierCount,
       count(DISTINCT owner) AS ownerCount,
       count(DISTINCT region) AS regionCount
  // Two distinct findings, deliberately not merged:
  //
  //   sameOwner  - two or more *separate vendors* whose ownership chains end at
  //                one company. The vendor count matters: a part built at two
  //                plants of a single supplier was never dual-sourced, so
  //                flagging it would be noise, not insight.
  //   sameRegion - two or more plants, whoever owns them, in one geography.
  //                Independent owners are no defence against an earthquake.
  WHERE (supplierCount >= 2 AND ownerCount = 1)
     OR (facilityCount >= 2 AND regionCount = 1)
  RETURN count(part) AS concentrationFindings`;

/** How deep the bill of materials actually goes, measured rather than assumed. */
export const BOM_DEPTH_QUERY = `
  MATCH path = (product:Product)-[:CONTAINS*1..8]->(leaf:Part)
  WHERE NOT (leaf)-[:CONTAINS]->()
  RETURN max(length(path)) AS deepestBomLevels`;

/**
 * Region exposure, in three cheap queries plus arithmetic here.
 *
 * The first version of this was one large Cypher statement, and it was wrong in
 * two separate ways that only showed up against the real instance.
 *
 * The first was a portability bug. It combined a grouping key and an aggregate
 * inside a single expression - `builtHere + collect(DISTINCT materialPart)`.
 * Neo4j accepts that; CognoDB's engine silently evaluates it to null, so every
 * region fell out of the result and the dashboard showed an empty table with a
 * 200 response. The fix is to aggregate in one step and concatenate in the next,
 * which is clearer anyway. It is worth remembering as a general rule: keep
 * aggregates in their own projection.
 *
 * The second was analytical. Ranking regions by the revenue they can *reach*
 * produced eight regions tied at 100% of the catalogue, because a wafer fab in
 * Hsinchu is genuinely upstream of every product. True, and useless as a
 * ranking. So the exposure is now weighted the same way the simulator weights
 * it: a product is as broken as its worst missing part, and a region's exposure
 * is the sum over products of revenue times that worst supply gap. Regions that
 * hold a sole-source input still come out at 100% - which is the real finding -
 * but everything below them now separates.
 *
 * Splitting it into three queries costs nothing: they have no dependencies on
 * each other, so they run concurrently in a single round trip. Against an
 * instance with a ~1 second round-trip time, round trips are the budget.
 */

/** Region attributes, for display. */
export const REGION_META_QUERY = `
  MATCH (region:Region)
  RETURN region.code AS code,
         region.name AS name,
         region.country AS country,
         region.geopoliticalRisk AS geopoliticalRisk,
         region.naturalHazardRisk AS naturalHazardRisk`;

/**
 * Every part each region can disrupt, and how much of that part's supply the
 * region holds. The two branches are the two routes into a region:
 *
 *   1. the part is built at a plant located there, so the region holds the sum
 *      of those plants' shares;
 *   2. the part consumes a material the region supplies, so the region holds
 *      that material's share of world supply.
 *
 * `UNION ALL` rather than `UNION` because a part legitimately appears on both
 * branches, and the caller keeps the worse of the two rather than deduplicating
 * blindly.
 */
export const REGION_SEED_PARTS_QUERY = `
  MATCH (part:Part)-[made:MADE_AT]->(:Facility)-[:LOCATED_IN]->(region:Region)
  WITH region, part, sum(made.sharePct) AS lostPct
  RETURN region.code AS regionCode, part.partNumber AS partNumber, lostPct
  UNION ALL
  MATCH (part:Part)-[:REQUIRES]->(:Material)-[sourced:SOURCED_FROM]->(region:Region)
  WITH region, part, max(sourced.globalSharePct) AS lostPct
  RETURN region.code AS regionCode, part.partNumber AS partNumber, lostPct`;

/**
 * The part-to-product closure, computed once for the whole graph.
 *
 * This is the one query in the application that deliberately expands from the
 * unbound side, because there is no bound side - it is a global closure, and
 * every part needs its answer. Everything else that traverses starts from a
 * node the caller named.
 */
export const PART_PRODUCT_CLOSURE_QUERY = `
  MATCH (product:Product)-[:CONTAINS*1..6]->(part:Part)
  RETURN part.partNumber AS partNumber,
         product.sku AS sku,
         product.monthlyRevenueUsd AS monthlyRevenueUsd`;

/** Plant and material counts per region, for the table's context columns. */
export const REGION_ASSET_COUNTS_QUERY = `
  MATCH (region:Region)
  OPTIONAL MATCH (region)<-[:LOCATED_IN]-(facility:Facility)
  WITH region, count(DISTINCT facility) AS facilityCount
  OPTIONAL MATCH (region)<-[:SOURCED_FROM]-(material:Material)
  RETURN region.code AS code, facilityCount, count(DISTINCT material) AS materialCount`;

/**
 * Rank regions by weighted revenue exposure.
 *
 * The combination happens here rather than in Cypher because it is a fold over
 * two result sets that the database would have to materialise anyway, and
 * because expressing "worst gap per product per region" in one statement needs
 * three levels of aggregation for no gain.
 */
export async function getRegionExposure(limit: number): Promise<RegionExposure[]> {
  const [meta, seeds, closure, assets] = await Promise.all([
    readRows<Record<string, unknown>>(REGION_META_QUERY),
    readRows<Record<string, unknown>>(REGION_SEED_PARTS_QUERY),
    readRows<Record<string, unknown>>(PART_PRODUCT_CLOSURE_QUERY),
    readRows<Record<string, unknown>>(REGION_ASSET_COUNTS_QUERY),
  ]);

  // partNumber -> the finished goods above it
  const productsOfPart = new Map<string, { sku: string; revenue: number }[]>();
  for (const row of closure) {
    const partNumber = String(row.partNumber);
    const list = productsOfPart.get(partNumber);
    const entry = { sku: String(row.sku), revenue: num(row.monthlyRevenueUsd) };
    if (list) list.push(entry);
    else productsOfPart.set(partNumber, [entry]);
  }

  // regionCode -> sku -> the worst supply gap that region can inflict on it
  const worstGap = new Map<string, Map<string, { share: number; revenue: number }>>();
  for (const row of seeds) {
    const regionCode = String(row.regionCode);
    // A share can exceed 100 if several plants in one region each hold a slice.
    const lost = Math.min(100, num(row.lostPct));

    let perProduct = worstGap.get(regionCode);
    if (!perProduct) {
      perProduct = new Map();
      worstGap.set(regionCode, perProduct);
    }

    for (const product of productsOfPart.get(String(row.partNumber)) ?? []) {
      const existing = perProduct.get(product.sku);
      if (!existing || lost > existing.share) {
        perProduct.set(product.sku, { share: lost, revenue: product.revenue });
      }
    }
  }

  const assetsByCode = new Map(assets.map((row) => [String(row.code), row]));

  return meta
    .map((row) => {
      const code = String(row.code);
      const perProduct = worstGap.get(code);
      const asset = assetsByCode.get(code);

      let revenueAtRiskUsd = 0;
      if (perProduct) {
        for (const { share, revenue } of perProduct.values()) revenueAtRiskUsd += (revenue * share) / 100;
      }

      return {
        code,
        name: String(row.name),
        country: String(row.country),
        geopoliticalRisk: num(row.geopoliticalRisk),
        naturalHazardRisk: num(row.naturalHazardRisk),
        facilityCount: num(asset?.facilityCount),
        materialCount: num(asset?.materialCount),
        productCount: perProduct?.size ?? 0,
        revenueAtRiskUsd,
      };
    })
    .sort((a, b) => b.revenueAtRiskUsd - a.revenueAtRiskUsd || b.facilityCount - a.facilityCount)
    .slice(0, limit);
}

export async function getOverview(): Promise<Overview> {
  // Four independent read queries, run concurrently so the endpoint costs one
  // round trip rather than four.
  //
  // Region exposure is deliberately *not* in here. It needs the whole
  // part-to-product closure, which is the one genuinely expensive query in the
  // application, and folding it in would hold the counters hostage to it. It
  // has its own endpoint so the dashboard can paint immediately and let the
  // slow panel fill in behind its own loading state.
  const [counts, soleSource, concentration, depth] = await Promise.all([
    readOne<Record<string, unknown>>(COUNTS_QUERY),
    readOne<Record<string, unknown>>(SOLE_SOURCE_COUNT_QUERY),
    readOne<Record<string, unknown>>(CONCENTRATION_COUNT_QUERY),
    readOne<Record<string, unknown>>(BOM_DEPTH_QUERY),
  ]);

  return {
    counts: {
      products: num(counts?.products),
      parts: num(counts?.parts),
      facilities: num(counts?.facilities),
      suppliers: num(counts?.suppliers),
      regions: num(counts?.regions),
      materials: num(counts?.materials),
      disruptions: num(counts?.disruptions),
      relationships: num(counts?.relationships),
    },
    monthlyRevenueUsd: num(counts?.monthlyRevenueUsd),
    soleSourcedParts: num(soleSource?.soleSourcedParts),
    concentrationFindings: num(concentration?.concentrationFindings),
    deepestBomLevels: num(depth?.deepestBomLevels),
  };
}
