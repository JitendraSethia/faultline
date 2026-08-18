import { readOne, readRows } from "@/lib/db/query";
import { num } from "@/lib/db/convert";
import { AppError } from "@/lib/db/errors";
import type { PartDetail, PartSource, RecoveryOption } from "@/lib/domain/types";

/**
 * Everything about one part: who builds it, what it is made of, what it goes
 * into, and what could replace it.
 */

export const PART_NODE_QUERY = `
  MATCH (part:Part {partNumber: $partNumber})
  RETURN part.partNumber AS partNumber,
         part.name AS name,
         part.category AS category,
         part.capability AS capability,
         part.standardCostUsd AS standardCostUsd`;

/**
 * The plants that build this part, each resolved all the way up to its ultimate
 * owner.
 *
 * The ownership walk is what makes the source list honest. Listing "Plzen
 * Passive Components" and "Wroclaw Passive Line" side by side reads like two
 * vendors; showing that both roll up to Meridian Technik AG reads like one.
 */
export const PART_SOURCES_QUERY = `
  MATCH (:Part {partNumber: $partNumber})-[made:MADE_AT]->(facility:Facility)
  MATCH (facility)-[:OPERATED_BY]->(supplier:Supplier)
  MATCH (facility)-[:LOCATED_IN]->(region:Region)
  OPTIONAL MATCH (supplier)-[:SUBSIDIARY_OF*1..4]->(ancestor:Supplier)
  WHERE NOT (ancestor)-[:SUBSIDIARY_OF]->()
  RETURN facility.facilityId AS facilityId,
         facility.name AS facilityName,
         facility.requalificationWeeks AS requalificationWeeks,
         supplier.supplierId AS supplierId,
         supplier.name AS supplierName,
         coalesce(ancestor.supplierId, supplier.supplierId) AS ultimateOwnerId,
         coalesce(ancestor.name, supplier.name) AS ultimateOwnerName,
         region.code AS regionCode,
         region.name AS regionName,
         region.country AS country,
         made.sharePct AS sharePct,
         made.leadTimeDays AS leadTimeDays,
         made.unitCostUsd AS unitCostUsd
  ORDER BY sharePct DESC`;

export const PART_MATERIALS_QUERY = `
  MATCH (:Part {partNumber: $partNumber})-[req:REQUIRES]->(material:Material)
  RETURN material.materialId AS materialId,
         material.name AS name,
         req.gramsPerUnit AS gramsPerUnit,
         material.criticality AS criticality
  ORDER BY criticality DESC`;

export const PART_NEIGHBOURS_QUERY = `
  MATCH (part:Part {partNumber: $partNumber})
  OPTIONAL MATCH (parent:Part)-[up:CONTAINS]->(part)
  WITH part, collect(DISTINCT {partNumber: parent.partNumber, name: parent.name, qtyPerUnit: up.qtyPerUnit}) AS usedIn
  OPTIONAL MATCH (part)-[down:CONTAINS]->(child:Part)
  RETURN usedIn,
         collect(DISTINCT {partNumber: child.partNumber, name: child.name, qtyPerUnit: down.qtyPerUnit}) AS children`;

/**
 * Which finished goods this part ends up inside, and how many levels away.
 *
 * `min(length(path))` is there because a part is frequently reachable by more
 * than one route through the same product; the shortest one is the honest
 * answer to "how far down is this".
 */
export const PART_PRODUCTS_QUERY = `
  MATCH path = (:Part {partNumber: $partNumber})<-[:CONTAINS*1..6]-(product:Product)
  WITH product, min(length(path)) AS hops
  RETURN product.sku AS sku,
         product.name AS name,
         product.monthlyRevenueUsd AS monthlyRevenueUsd,
         hops
  ORDER BY monthlyRevenueUsd DESC`;

/**
 * Recovery options: approved substitutes, and where they could be built.
 *
 * `$excludedRegionCodes` carries the regions the caller considers unavailable
 * (usually the ones they just simulated a shock in). Plants inside them are
 * still returned, but flagged, because "there is an alternate, and it is made
 * in the same place that just went down" is exactly the finding a recovery plan
 * must not miss.
 */
export const PART_ALTERNATES_QUERY = `
  MATCH (alternate:Part)-[substitution:ALTERNATE_FOR]->(:Part {partNumber: $partNumber})
  OPTIONAL MATCH (alternate)-[made:MADE_AT]->(facility:Facility)
  OPTIONAL MATCH (facility)-[:OPERATED_BY]->(supplier:Supplier)
  OPTIONAL MATCH (facility)-[:LOCATED_IN]->(region:Region)
  WITH alternate, substitution,
       collect({
         facilityName: facility.name,
         supplierName: supplier.name,
         regionCode: region.code,
         regionName: region.name,
         country: region.country,
         sharePct: made.sharePct,
         leadTimeDays: made.leadTimeDays
       }) AS sources
  RETURN alternate.partNumber AS partNumber,
         alternate.name AS name,
         substitution.qualified AS qualified,
         substitution.costDeltaPct AS costDeltaPct,
         substitution.performanceNote AS performanceNote,
         sources,
         any(source IN sources WHERE NOT source.regionCode IN $excludedRegionCodes) AS availableOutsideDisruption
  ORDER BY qualified DESC, costDeltaPct ASC`;

export async function getPartDetail(partNumber: string, excludedRegionCodes: string[] = []): Promise<PartDetail> {
  const [node, sources, materials, neighbours, products, alternates] = await Promise.all([
    readOne<Record<string, unknown>>(PART_NODE_QUERY, { partNumber }),
    readRows<Record<string, unknown>>(PART_SOURCES_QUERY, { partNumber }),
    readRows<Record<string, unknown>>(PART_MATERIALS_QUERY, { partNumber }),
    readOne<Record<string, unknown>>(PART_NEIGHBOURS_QUERY, { partNumber }),
    readRows<Record<string, unknown>>(PART_PRODUCTS_QUERY, { partNumber }),
    getRecoveryOptions(partNumber, excludedRegionCodes),
  ]);

  if (!node) throw new AppError("NOT_FOUND", `No part with number "${partNumber}".`);

  return {
    partNumber: String(node.partNumber),
    name: String(node.name),
    category: String(node.category),
    capability: String(node.capability),
    standardCostUsd: num(node.standardCostUsd),
    sources: sources.map(toPartSource),
    materials: materials.map((row) => ({
      materialId: String(row.materialId),
      name: String(row.name),
      gramsPerUnit: num(row.gramsPerUnit),
      criticality: num(row.criticality),
    })),
    // An OPTIONAL MATCH that finds nothing still collects one row of nulls, so
    // the empty entries are filtered out here rather than complicating the Cypher.
    usedIn: cleanNeighbours(neighbours?.usedIn),
    children: cleanNeighbours(neighbours?.children),
    products: products.map((row) => ({
      sku: String(row.sku),
      name: String(row.name),
      monthlyRevenueUsd: num(row.monthlyRevenueUsd),
      hops: num(row.hops),
    })),
    alternates,
  };
}

export async function getRecoveryOptions(
  partNumber: string,
  excludedRegionCodes: string[] = [],
): Promise<RecoveryOption[]> {
  const rows = await readRows<Record<string, unknown>>(PART_ALTERNATES_QUERY, {
    partNumber,
    excludedRegionCodes,
  });

  return rows.map((row) => {
    const rawSources = (row.sources as Record<string, unknown>[]) ?? [];

    return {
      partNumber: String(row.partNumber),
      name: String(row.name),
      qualified: Boolean(row.qualified),
      costDeltaPct: num(row.costDeltaPct),
      performanceNote: String(row.performanceNote ?? ""),
      sources: rawSources
        .filter((source) => source.facilityName)
        .map((source) => ({
          facilityName: String(source.facilityName),
          supplierName: String(source.supplierName ?? "Unknown"),
          regionName: String(source.regionName ?? "Unknown"),
          country: String(source.country ?? ""),
          sharePct: num(source.sharePct),
          leadTimeDays: num(source.leadTimeDays),
        })),
      availableOutsideDisruption: Boolean(row.availableOutsideDisruption),
    };
  });
}

function cleanNeighbours(value: unknown): { partNumber: string; name: string; qtyPerUnit: number }[] {
  const rows = (value as Record<string, unknown>[]) ?? [];
  return rows
    .filter((row) => row && row.partNumber)
    .map((row) => ({
      partNumber: String(row.partNumber),
      name: String(row.name),
      qtyPerUnit: num(row.qtyPerUnit),
    }));
}

function toPartSource(row: Record<string, unknown>): PartSource {
  return {
    facilityId: String(row.facilityId),
    facilityName: String(row.facilityName),
    supplierId: String(row.supplierId),
    supplierName: String(row.supplierName),
    ultimateOwnerId: String(row.ultimateOwnerId),
    ultimateOwnerName: String(row.ultimateOwnerName),
    regionCode: String(row.regionCode),
    regionName: String(row.regionName),
    country: String(row.country),
    sharePct: num(row.sharePct),
    leadTimeDays: num(row.leadTimeDays),
    unitCostUsd: num(row.unitCostUsd),
    requalificationWeeks: num(row.requalificationWeeks),
  };
}
