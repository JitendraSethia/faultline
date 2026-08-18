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
  WHERE facilityCount >= 2 AND (ownerCount = 1 OR regionCount = 1)
  RETURN count(part) AS concentrationFindings`;

/** How deep the bill of materials actually goes, measured rather than assumed. */
export const BOM_DEPTH_QUERY = `
  MATCH path = (product:Product)-[:CONTAINS*1..8]->(leaf:Part)
  WHERE NOT (leaf)-[:CONTAINS]->()
  RETURN max(length(path)) AS deepestBomLevels`;

/**
 * The regions carrying the most revenue exposure.
 *
 * A region can reach a product two different ways: it hosts a plant that makes
 * a part, or it supplies a raw material that a part consumes. Both routes end
 * at the same finished goods, so the query unions them and then counts each
 * product once. Modelling only the first route - which is what a supplier table
 * in a relational schema would give you - misses the entire materials layer.
 */
export const REGION_EXPOSURE_QUERY = `
  MATCH (region:Region)
  OPTIONAL MATCH (region)<-[:LOCATED_IN]-(facility:Facility)
  WITH region, collect(DISTINCT facility) AS facilities
  OPTIONAL MATCH (region)<-[:SOURCED_FROM]-(material:Material)
  WITH region, facilities, collect(DISTINCT material) AS materials

  // Route 1: parts physically built here.
  OPTIONAL MATCH (seedPart:Part)-[:MADE_AT]->(f:Facility)-[:LOCATED_IN]->(region)
  WITH region, facilities, materials, collect(DISTINCT seedPart) AS builtHere

  // Route 2: parts that consume a material this region supplies.
  OPTIONAL MATCH (materialPart:Part)-[:REQUIRES]->(m:Material)-[:SOURCED_FROM]->(region)
  WITH region, facilities, materials, builtHere + collect(DISTINCT materialPart) AS seeds

  UNWIND seeds AS seed
  OPTIONAL MATCH (product:Product)-[:CONTAINS*1..6]->(seed)
  WITH region, facilities, materials, collect(DISTINCT product) AS products
  RETURN region.code AS code,
         region.name AS name,
         region.country AS country,
         region.geopoliticalRisk AS geopoliticalRisk,
         region.naturalHazardRisk AS naturalHazardRisk,
         size(facilities) AS facilityCount,
         size(materials) AS materialCount,
         size(products) AS productCount,
         reduce(total = 0.0, p IN products | total + p.monthlyRevenueUsd) AS revenueAtRiskUsd
  ORDER BY revenueAtRiskUsd DESC, facilityCount DESC
  LIMIT $limit`;

export async function getOverview(): Promise<Overview> {
  // Five independent read queries. Running them concurrently keeps the
  // dashboard's latency at the slowest one instead of their sum, and the
  // driver's connection pool is sized to absorb the parallelism.
  const [counts, soleSource, concentration, depth, regions] = await Promise.all([
    readOne<Record<string, unknown>>(COUNTS_QUERY),
    readOne<Record<string, unknown>>(SOLE_SOURCE_COUNT_QUERY),
    readOne<Record<string, unknown>>(CONCENTRATION_COUNT_QUERY),
    readOne<Record<string, unknown>>(BOM_DEPTH_QUERY),
    readRows<Record<string, unknown>>(REGION_EXPOSURE_QUERY, { limit: 8 }),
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
    topExposedRegions: regions.map(toRegionExposure),
  };
}

function toRegionExposure(row: Record<string, unknown>): RegionExposure {
  return {
    code: String(row.code),
    name: String(row.name),
    country: String(row.country),
    geopoliticalRisk: num(row.geopoliticalRisk),
    naturalHazardRisk: num(row.naturalHazardRisk),
    facilityCount: num(row.facilityCount),
    materialCount: num(row.materialCount),
    productCount: num(row.productCount),
    revenueAtRiskUsd: num(row.revenueAtRiskUsd),
  };
}
