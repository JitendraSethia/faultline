import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local", quiet: true });

import neo4j from "neo4j-driver";
import { getDriver, closeDriver } from "../src/lib/db/driver";
import { getEnv } from "../src/lib/env";
import * as simulate from "../src/lib/queries/simulate";
import * as overview from "../src/lib/queries/overview";
import { getRegionExposure } from "../src/lib/queries/overview";
import * as risks from "../src/lib/queries/risks";
import * as product from "../src/lib/queries/product";

/**
 * Times every query against the live instance.
 *
 *   npm run profile
 *
 * Exists because "it feels slow" is not a diagnosis. The free c0 instance is a
 * burstable 0.5 vCPU, so the difference between a query that expands from a
 * bound node and one that expands combinatorially from the other end is the
 * difference between 40 ms and four seconds - and you cannot tell which is
 * which by reading the Cypher.
 */

const env = getEnv();

async function time(label: string, cypher: string, params: Record<string, unknown> = {}) {
  const started = Date.now();
  try {
    const { records } = await getDriver().executeQuery(cypher, params, {
      database: env.COGNODB_DATABASE,
      transactionConfig: { timeout: 60_000 },
    });
    const ms = Date.now() - started;
    const flag = ms >= 1000 ? " <-- slow" : "";
    console.log(`${String(ms).padStart(6)} ms  ${String(records.length).padStart(5)} rows  ${label}${flag}`);
    return records;
  } catch (error) {
    console.log(`  FAIL           ${label}: ${(error as Error).message.slice(0, 140)}`);
    return [];
  }
}

async function main() {
  console.log("=== region shock: CN-IMN (Baotou) ===");
  const regionCode = "CN-IMN";

  await time("REGION_TARGET", simulate.REGION_TARGET_QUERY, { regionCode });
  const made = await time("REGION_DIRECT_PARTS", simulate.REGION_DIRECT_PARTS_QUERY, { regionCode });
  const viaMaterial = await time("REGION_MATERIAL_PARTS", simulate.REGION_MATERIAL_PARTS_QUERY, { regionCode });
  await time("REGION_MATERIALS", simulate.REGION_MATERIALS_QUERY, { regionCode });
  await time("REGION_DISRUPTIONS", simulate.REGION_DISRUPTIONS_QUERY, { regionCode });
  await time("TOTAL_REVENUE", simulate.TOTAL_REVENUE_QUERY);

  const seedPartNumbers = [...new Set([...made, ...viaMaterial].map((row) => String(row.get("partNumber"))))];
  console.log(`         ${seedPartNumbers.length} seed parts`);

  const ancestors = await time("ANCESTOR_PARTS", simulate.ANCESTOR_PARTS_QUERY, { seedPartNumbers });
  await time("AFFECTED_PRODUCTS", simulate.AFFECTED_PRODUCTS_QUERY, { seedPartNumbers });

  const partNumbers = [...seedPartNumbers, ...ancestors.map((row) => String(row.get("partNumber")))];
  await time("SUBGRAPH_EDGES", simulate.SUBGRAPH_EDGES_QUERY, { partNumbers, skus: ["KST-PHX2"] });

  console.log("\n=== facility shock: FAC-YHM-IMN1 (Baotou magnet plant) ===");
  const facilityId = "FAC-YHM-IMN1";
  await time("FACILITY_TARGET", simulate.FACILITY_TARGET_QUERY, { facilityId });
  const direct = await time("FACILITY_DIRECT_PARTS", simulate.FACILITY_DIRECT_PARTS_QUERY, { facilityId });
  const facilitySeeds = direct.map((row) => String(row.get("partNumber")));
  await time("ANCESTOR_PARTS", simulate.ANCESTOR_PARTS_QUERY, { seedPartNumbers: facilitySeeds });
  await time("AFFECTED_PRODUCTS", simulate.AFFECTED_PRODUCTS_QUERY, { seedPartNumbers: facilitySeeds });

  console.log("\n=== dashboard ===");
  await time("COUNTS", overview.COUNTS_QUERY);
  await time("SOLE_SOURCE_COUNT", overview.SOLE_SOURCE_COUNT_QUERY);
  await time("CONCENTRATION_COUNT", overview.CONCENTRATION_COUNT_QUERY);
  await time("BOM_DEPTH", overview.BOM_DEPTH_QUERY);
  await time("REGION_META", overview.REGION_META_QUERY);
  await time("REGION_SEED_PARTS", overview.REGION_SEED_PARTS_QUERY);
  await time("PART_PRODUCT_CLOSURE", overview.PART_PRODUCT_CLOSURE_QUERY);
  await time("REGION_ASSET_COUNTS", overview.REGION_ASSET_COUNTS_QUERY);
  {
    const started = Date.now();
    const ranked = await getRegionExposure(8);
    console.log(`${String(Date.now() - started).padStart(6)} ms  ${String(ranked.length).padStart(5)} rows  getRegionExposure (all four, concurrent)`);
    for (const r of ranked.slice(0, 5)) {
      console.log(`         ${r.code.padEnd(8)} ${String(r.productCount).padStart(3)} products  $${(r.revenueAtRiskUsd / 1e6).toFixed(1)}M`);
    }
  }

  console.log("\n=== risk register ===");
  await time("SOLE_SOURCE", risks.SOLE_SOURCE_QUERY, { limit: neo4j.int(60) });
  await time("CONCENTRATION", risks.CONCENTRATION_QUERY, { limit: neo4j.int(60) });

  console.log("\n=== product: KST-PHX2 ===");
  await time("PRODUCT_DETAIL", product.PRODUCT_DETAIL_QUERY, { sku: "KST-PHX2" });
  await time("PRODUCT_SOLE_SOURCE_COUNT", product.PRODUCT_SOLE_SOURCE_COUNT_QUERY, { sku: "KST-PHX2" });
  await time("CRITICAL_PATH", product.CRITICAL_PATH_QUERY, { sku: "KST-PHX2", limit: neo4j.int(4) });
}

main()
  .catch((error) => console.error(error))
  .finally(() => closeDriver());
