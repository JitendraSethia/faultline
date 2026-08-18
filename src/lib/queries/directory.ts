import { readRows } from "@/lib/db/query";
import { num } from "@/lib/db/convert";

/**
 * The lists the UI needs to let someone choose what to simulate.
 *
 * Kept separate from the analytical queries because they are pure lookups: no
 * traversal, no aggregation over paths, and they change only when the dataset
 * is reseeded.
 */

export interface FacilityOption {
  facilityId: string;
  name: string;
  supplierName: string;
  regionCode: string;
  regionName: string;
  country: string;
  partCount: number;
  capacityIndex: number;
}

export interface RegionOption {
  code: string;
  name: string;
  country: string;
  macroRegion: string;
  facilityCount: number;
  materialCount: number;
  geopoliticalRisk: number;
  naturalHazardRisk: number;
}

export interface ProductOption {
  sku: string;
  name: string;
  line: string;
  msrpUsd: number;
  unitsPerMonth: number;
  monthlyRevenueUsd: number;
}

export const FACILITY_OPTIONS_QUERY = `
  MATCH (facility:Facility)-[:LOCATED_IN]->(region:Region)
  MATCH (facility)-[:OPERATED_BY]->(supplier:Supplier)
  OPTIONAL MATCH (part:Part)-[:MADE_AT]->(facility)
  RETURN facility.facilityId AS facilityId,
         facility.name AS name,
         facility.capacityIndex AS capacityIndex,
         supplier.name AS supplierName,
         region.code AS regionCode,
         region.name AS regionName,
         region.country AS country,
         count(part) AS partCount
  ORDER BY country, regionName, name`;

export const REGION_OPTIONS_QUERY = `
  MATCH (region:Region)
  OPTIONAL MATCH (region)<-[:LOCATED_IN]-(facility:Facility)
  WITH region, count(DISTINCT facility) AS facilityCount
  OPTIONAL MATCH (region)<-[:SOURCED_FROM]-(material:Material)
  RETURN region.code AS code,
         region.name AS name,
         region.country AS country,
         region.macroRegion AS macroRegion,
         region.geopoliticalRisk AS geopoliticalRisk,
         region.naturalHazardRisk AS naturalHazardRisk,
         facilityCount,
         count(DISTINCT material) AS materialCount
  ORDER BY country, name`;

export const PRODUCT_OPTIONS_QUERY = `
  MATCH (product:Product)
  RETURN product.sku AS sku,
         product.name AS name,
         product.line AS line,
         product.msrpUsd AS msrpUsd,
         product.unitsPerMonth AS unitsPerMonth,
         product.monthlyRevenueUsd AS monthlyRevenueUsd
  ORDER BY monthlyRevenueUsd DESC`;

export async function getFacilityOptions(): Promise<FacilityOption[]> {
  const rows = await readRows<Record<string, unknown>>(FACILITY_OPTIONS_QUERY);
  return rows.map((row) => ({
    facilityId: String(row.facilityId),
    name: String(row.name),
    supplierName: String(row.supplierName),
    regionCode: String(row.regionCode),
    regionName: String(row.regionName),
    country: String(row.country),
    partCount: num(row.partCount),
    capacityIndex: num(row.capacityIndex),
  }));
}

export async function getRegionOptions(): Promise<RegionOption[]> {
  const rows = await readRows<Record<string, unknown>>(REGION_OPTIONS_QUERY);
  return rows.map((row) => ({
    code: String(row.code),
    name: String(row.name),
    country: String(row.country),
    macroRegion: String(row.macroRegion),
    facilityCount: num(row.facilityCount),
    materialCount: num(row.materialCount),
    geopoliticalRisk: num(row.geopoliticalRisk),
    naturalHazardRisk: num(row.naturalHazardRisk),
  }));
}

export async function getProductOptions(): Promise<ProductOption[]> {
  const rows = await readRows<Record<string, unknown>>(PRODUCT_OPTIONS_QUERY);
  return rows.map((row) => ({
    sku: String(row.sku),
    name: String(row.name),
    line: String(row.line),
    msrpUsd: num(row.msrpUsd),
    unitsPerMonth: num(row.unitsPerMonth),
    monthlyRevenueUsd: num(row.monthlyRevenueUsd),
  }));
}
