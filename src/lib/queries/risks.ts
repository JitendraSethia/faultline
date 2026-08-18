import { readRows } from "@/lib/db/query";
import { int, num } from "@/lib/db/convert";
import type { ConcentrationFinding, SoleSourceFinding } from "@/lib/domain/types";

/**
 * The standing risk register: the two findings this application exists to
 * produce, computed from the graph rather than maintained by hand.
 */

/**
 * Parts that exactly one plant on earth can build, ranked by the revenue that
 * sits above them.
 *
 * The ranking is the part that needs the graph. Counting sole-sourced parts is
 * easy in any database - it is a GROUP BY with HAVING count = 1. Knowing which
 * of them *matters* means summing the revenue of every finished good that
 * transitively contains the part, and "transitively" is where a relational
 * schema starts writing recursive CTEs. Here it is one variable-length pattern.
 */
export const SOLE_SOURCE_QUERY = `
  MATCH (part:Part)-[:MADE_AT]->(anyFacility:Facility)
  WITH part, count(DISTINCT anyFacility) AS facilityCount
  WHERE facilityCount = 1

  MATCH (part)-[made:MADE_AT]->(facility:Facility)-[:OPERATED_BY]->(supplier:Supplier)
  MATCH (facility)-[:LOCATED_IN]->(region:Region)

  OPTIONAL MATCH (alternate:Part)-[substitution:ALTERNATE_FOR]->(part)
  WHERE substitution.qualified
  WITH part, made, facility, supplier, region, count(alternate) AS qualifiedAlternates

  OPTIONAL MATCH (part)<-[:CONTAINS*1..6]-(product:Product)
  WITH part, made, facility, supplier, region, qualifiedAlternates,
       collect(DISTINCT product) AS products

  RETURN part.partNumber AS partNumber,
         part.name AS name,
         part.category AS category,
         facility.facilityId AS facilityId,
         facility.name AS facilityName,
         supplier.name AS supplierName,
         region.name AS regionName,
         region.country AS country,
         region.geopoliticalRisk AS geopoliticalRisk,
         region.naturalHazardRisk AS naturalHazardRisk,
         facility.requalificationWeeks AS requalificationWeeks,
         made.leadTimeDays AS leadTimeDays,
         size(products) AS productCount,
         reduce(total = 0.0, p IN products | total + p.monthlyRevenueUsd) AS revenueExposedUsd,
         qualifiedAlternates > 0 AS hasQualifiedAlternate
  ORDER BY revenueExposedUsd DESC, partNumber
  LIMIT $limit`;

/**
 * Parts that look dual-sourced and are not.
 *
 * This is the query a relational schema handles worst, and the one most worth
 * demonstrating. Two conditions are checked at once:
 *
 *   - every "independent" supplier climbs, through an unknown number of
 *     SUBSIDIARY_OF hops, to the same ultimate owner; or
 *   - every plant, whoever owns it, sits in the same region, so one earthquake
 *     takes them all.
 *
 * The first condition is the hard one. Ownership chains are of arbitrary depth,
 * a subsidiary is often named nothing like its parent, and the answer depends
 * on comparing the *roots* of several chains against each other. In SQL that is
 * a recursive CTE evaluated once per supplier and then self-joined. Here the
 * chain walk is `[:SUBSIDIARY_OF*1..4]`, the root test is
 * `NOT (ancestor)-[:SUBSIDIARY_OF]->()`, and the comparison is
 * `count(DISTINCT owner) = 1`.
 */
export const CONCENTRATION_QUERY = `
  MATCH (part:Part)-[:MADE_AT]->(facility:Facility)-[:OPERATED_BY]->(supplier:Supplier)

  OPTIONAL MATCH (supplier)-[:SUBSIDIARY_OF*1..4]->(ancestor:Supplier)
  WHERE NOT (ancestor)-[:SUBSIDIARY_OF]->()
  WITH part, facility, supplier, coalesce(ancestor, supplier) AS owner

  MATCH (facility)-[:LOCATED_IN]->(region:Region)
  WITH part,
       count(DISTINCT facility) AS facilityCount,
       count(DISTINCT supplier) AS supplierCount,
       count(DISTINCT owner) AS ownerCount,
       count(DISTINCT region) AS regionCount,
       collect(DISTINCT owner.name) AS ultimateOwners,
       collect(DISTINCT supplier.name) AS suppliers,
       collect(DISTINCT region.name + ', ' + region.country) AS regions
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

  OPTIONAL MATCH (part)<-[:CONTAINS*1..6]-(product:Product)
  WITH part, facilityCount, supplierCount, ownerCount, regionCount,
       ultimateOwners, suppliers, regions, collect(DISTINCT product) AS products

  RETURN part.partNumber AS partNumber,
         part.name AS name,
         part.category AS category,
         facilityCount,
         supplierCount,
         ownerCount,
         regionCount,
         (supplierCount >= 2 AND ownerCount = 1) AS sameOwner,
         (regionCount = 1) AS sameRegion,
         ultimateOwners,
         suppliers,
         regions,
         size(products) AS productCount,
         reduce(total = 0.0, p IN products | total + p.monthlyRevenueUsd) AS revenueExposedUsd,
         // Severity, so the ordering reflects how bad a finding is rather than
         // only how much revenue sits above it. Two vendors that share an owner
         // *and* a region is strictly worse than either alone: you lose the
         // corporate independence and the geographic independence together.
         (CASE
            WHEN supplierCount >= 2 AND ownerCount = 1 AND regionCount = 1 THEN 2
            WHEN supplierCount >= 2 AND ownerCount = 1 THEN 1
            ELSE 0
          END) AS severity
  ORDER BY severity DESC, revenueExposedUsd DESC, partNumber
  LIMIT $limit`;

export async function getSoleSourceFindings(limit = 40): Promise<SoleSourceFinding[]> {
  const rows = await readRows<Record<string, unknown>>(SOLE_SOURCE_QUERY, { limit: int(limit) });

  return rows.map((row) => ({
    partNumber: String(row.partNumber),
    name: String(row.name),
    category: String(row.category),
    facilityId: String(row.facilityId),
    facilityName: String(row.facilityName),
    supplierName: String(row.supplierName),
    regionName: String(row.regionName),
    country: String(row.country),
    geopoliticalRisk: num(row.geopoliticalRisk),
    naturalHazardRisk: num(row.naturalHazardRisk),
    requalificationWeeks: num(row.requalificationWeeks),
    leadTimeDays: num(row.leadTimeDays),
    productCount: num(row.productCount),
    revenueExposedUsd: num(row.revenueExposedUsd),
    hasQualifiedAlternate: Boolean(row.hasQualifiedAlternate),
  }));
}

export async function getConcentrationFindings(limit = 40): Promise<ConcentrationFinding[]> {
  const rows = await readRows<Record<string, unknown>>(CONCENTRATION_QUERY, { limit: int(limit) });

  return rows.map((row) => ({
    partNumber: String(row.partNumber),
    name: String(row.name),
    category: String(row.category),
    facilityCount: num(row.facilityCount),
    supplierCount: num(row.supplierCount),
    ownerCount: num(row.ownerCount),
    regionCount: num(row.regionCount),
    sameOwner: Boolean(row.sameOwner),
    sameRegion: Boolean(row.sameRegion),
    ultimateOwners: (row.ultimateOwners as string[]) ?? [],
    suppliers: (row.suppliers as string[]) ?? [],
    regions: (row.regions as string[]) ?? [],
    productCount: num(row.productCount),
    revenueExposedUsd: num(row.revenueExposedUsd),
  }));
}
