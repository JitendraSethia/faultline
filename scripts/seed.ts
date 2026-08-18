import { config as loadEnv } from "dotenv";
import { buildDataset } from "./lib/dataset";
import { getDriver, closeDriver, verifyConnectivity } from "../src/lib/db/driver";
import { getEnv } from "../src/lib/env";

/**
 * Loads the Faultline dataset into CognoDB.
 *
 *   npm run seed             wipe and reload
 *   npm run seed -- --keep   load without wiping first
 *   npm run seed -- --check  build and validate the dataset, touch no database
 *
 * Everything is written through UNWIND over a parameter array. There is no
 * string interpolation anywhere in this file: the Cypher statements are
 * constants, and the data travels as Bolt parameters. That is what lets the
 * server cache one query plan and reuse it for all 4,000-odd rows, and it is
 * the same rule the application code follows.
 */

// The seed script is a plain Node process, so it does not get Next.js's
// automatic .env.local loading. Load it explicitly, .env.local first.
loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".env", quiet: true });

const BATCH_SIZE = 400;

// ---------------------------------------------------------------------------
// Schema. Constraints double as indexes, and they stop a typo in the data from
// silently producing two nodes for the same real-world thing.
// ---------------------------------------------------------------------------
const CONSTRAINTS = [
  "CREATE CONSTRAINT product_sku IF NOT EXISTS FOR (n:Product) REQUIRE n.sku IS UNIQUE",
  "CREATE CONSTRAINT part_pn IF NOT EXISTS FOR (n:Part) REQUIRE n.partNumber IS UNIQUE",
  "CREATE CONSTRAINT facility_id IF NOT EXISTS FOR (n:Facility) REQUIRE n.facilityId IS UNIQUE",
  "CREATE CONSTRAINT supplier_id IF NOT EXISTS FOR (n:Supplier) REQUIRE n.supplierId IS UNIQUE",
  "CREATE CONSTRAINT region_code IF NOT EXISTS FOR (n:Region) REQUIRE n.code IS UNIQUE",
  "CREATE CONSTRAINT material_id IF NOT EXISTS FOR (n:Material) REQUIRE n.materialId IS UNIQUE",
  "CREATE CONSTRAINT disruption_id IF NOT EXISTS FOR (n:Disruption) REQUIRE n.disruptionId IS UNIQUE",
];

const INDEXES = [
  "CREATE INDEX part_category IF NOT EXISTS FOR (n:Part) ON (n.category)",
  "CREATE INDEX part_capability IF NOT EXISTS FOR (n:Part) ON (n.capability)",
  "CREATE INDEX part_name IF NOT EXISTS FOR (n:Part) ON (n.name)",
  "CREATE INDEX product_name IF NOT EXISTS FOR (n:Product) ON (n.name)",
  "CREATE INDEX facility_name IF NOT EXISTS FOR (n:Facility) ON (n.name)",
  "CREATE INDEX supplier_name IF NOT EXISTS FOR (n:Supplier) ON (n.name)",
  "CREATE INDEX region_country IF NOT EXISTS FOR (n:Region) ON (n.country)",
];

// ---------------------------------------------------------------------------
// Node writes.
// ---------------------------------------------------------------------------
const NODE_STATEMENTS: { label: string; cypher: string; key: keyof ReturnType<typeof buildDataset>["nodes"] }[] = [
  {
    label: "Region",
    key: "regions",
    cypher: `
      UNWIND $rows AS row
      MERGE (n:Region {code: row.code})
      SET n.name = row.name,
          n.country = row.country,
          n.macroRegion = row.macroRegion,
          n.geopoliticalRisk = row.geopoliticalRisk,
          n.naturalHazardRisk = row.naturalHazardRisk,
          n.hazardType = row.hazardType,
          n.logisticsRisk = row.logisticsRisk`,
  },
  {
    label: "Material",
    key: "materials",
    cypher: `
      UNWIND $rows AS row
      MERGE (n:Material {materialId: row.id})
      SET n.name = row.name,
          n.materialClass = row.materialClass,
          n.unit = row.unit,
          n.criticality = row.criticality,
          n.substitutability = row.substitutability`,
  },
  {
    label: "Supplier",
    key: "suppliers",
    cypher: `
      UNWIND $rows AS row
      MERGE (n:Supplier {supplierId: row.id})
      SET n.name = row.name,
          n.hqRegionCode = row.hqRegionCode,
          n.financialGrade = row.financialGrade,
          n.foundedYear = row.foundedYear`,
  },
  {
    label: "Facility",
    key: "facilities",
    cypher: `
      UNWIND $rows AS row
      MERGE (n:Facility {facilityId: row.id})
      SET n.name = row.name,
          n.capabilities = row.capabilities,
          n.capacityIndex = row.capacityIndex,
          n.headcount = row.headcount,
          n.requalificationWeeks = row.requalificationWeeks`,
  },
  {
    label: "Part",
    key: "parts",
    cypher: `
      UNWIND $rows AS row
      MERGE (n:Part {partNumber: row.pn})
      SET n.name = row.name,
          n.category = row.category,
          n.capability = row.capability,
          n.standardCostUsd = row.standardCostUsd`,
  },
  {
    label: "Product",
    key: "products",
    cypher: `
      UNWIND $rows AS row
      MERGE (n:Product {sku: row.sku})
      SET n.name = row.name,
          n.line = row.line,
          n.category = row.category,
          n.msrpUsd = row.msrpUsd,
          n.unitsPerMonth = row.unitsPerMonth,
          n.launchYear = row.launchYear,
          n.monthlyRevenueUsd = row.monthlyRevenueUsd`,
  },
  {
    label: "Disruption",
    key: "disruptions",
    cypher: `
      UNWIND $rows AS row
      MERGE (n:Disruption {disruptionId: row.id})
      SET n.name = row.name,
          n.disruptionType = row.type,
          n.year = row.year,
          n.downtimeDays = row.downtimeDays,
          n.severity = row.severity,
          n.summary = row.summary`,
  },
];

// ---------------------------------------------------------------------------
// Relationship writes. Each one MATCHes both endpoints - never MERGEs them - so
// that a bad reference fails loudly instead of creating an orphan node.
// ---------------------------------------------------------------------------
const REL_STATEMENTS: { label: string; cypher: string; key: keyof ReturnType<typeof buildDataset>["rels"] }[] = [
  {
    label: "Product-[:CONTAINS]->Part",
    key: "productContains",
    cypher: `
      UNWIND $rows AS row
      MATCH (product:Product {sku: row.sku})
      MATCH (part:Part {partNumber: row.pn})
      MERGE (product)-[rel:CONTAINS]->(part)
      SET rel.qtyPerUnit = row.qty`,
  },
  {
    label: "Part-[:CONTAINS]->Part",
    key: "partContains",
    cypher: `
      UNWIND $rows AS row
      MATCH (parent:Part {partNumber: row.parentPn})
      MATCH (child:Part {partNumber: row.childPn})
      MERGE (parent)-[rel:CONTAINS]->(child)
      SET rel.qtyPerUnit = row.qty`,
  },
  {
    label: "Part-[:MADE_AT]->Facility",
    key: "madeAt",
    cypher: `
      UNWIND $rows AS row
      MATCH (part:Part {partNumber: row.pn})
      MATCH (facility:Facility {facilityId: row.facilityId})
      MERGE (part)-[rel:MADE_AT]->(facility)
      SET rel.sharePct = row.sharePct,
          rel.leadTimeDays = row.leadTimeDays,
          rel.unitCostUsd = row.unitCostUsd`,
  },
  {
    label: "Part-[:REQUIRES]->Material",
    key: "requires",
    cypher: `
      UNWIND $rows AS row
      MATCH (part:Part {partNumber: row.pn})
      MATCH (material:Material {materialId: row.materialId})
      MERGE (part)-[rel:REQUIRES]->(material)
      SET rel.gramsPerUnit = row.gramsPerUnit`,
  },
  {
    label: "Material-[:SOURCED_FROM]->Region",
    key: "sourcedFrom",
    cypher: `
      UNWIND $rows AS row
      MATCH (material:Material {materialId: row.materialId})
      MATCH (region:Region {code: row.regionCode})
      MERGE (material)-[rel:SOURCED_FROM]->(region)
      SET rel.globalSharePct = row.globalSharePct`,
  },
  {
    label: "Facility-[:OPERATED_BY]->Supplier",
    key: "operatedBy",
    cypher: `
      UNWIND $rows AS row
      MATCH (facility:Facility {facilityId: row.facilityId})
      MATCH (supplier:Supplier {supplierId: row.supplierId})
      MERGE (facility)-[:OPERATED_BY]->(supplier)`,
  },
  {
    label: "Facility-[:LOCATED_IN]->Region",
    key: "locatedIn",
    cypher: `
      UNWIND $rows AS row
      MATCH (facility:Facility {facilityId: row.facilityId})
      MATCH (region:Region {code: row.regionCode})
      MERGE (facility)-[:LOCATED_IN]->(region)`,
  },
  {
    label: "Supplier-[:SUBSIDIARY_OF]->Supplier",
    key: "subsidiaryOf",
    cypher: `
      UNWIND $rows AS row
      MATCH (child:Supplier {supplierId: row.childId})
      MATCH (parent:Supplier {supplierId: row.parentId})
      MERGE (child)-[:SUBSIDIARY_OF]->(parent)`,
  },
  {
    label: "Part-[:ALTERNATE_FOR]->Part",
    key: "alternateFor",
    cypher: `
      UNWIND $rows AS row
      MATCH (part:Part {partNumber: row.partPn})
      MATCH (alternate:Part {partNumber: row.alternatePn})
      MERGE (alternate)-[rel:ALTERNATE_FOR]->(part)
      SET rel.qualified = row.qualified,
          rel.costDeltaPct = row.costDeltaPct,
          rel.performanceNote = row.performanceNote`,
  },
  {
    label: "Disruption-[:IMPACTED]->Region",
    key: "impacted",
    cypher: `
      UNWIND $rows AS row
      MATCH (disruption:Disruption {disruptionId: row.disruptionId})
      MATCH (region:Region {code: row.regionCode})
      MERGE (disruption)-[rel:IMPACTED]->(region)
      SET rel.severity = row.severity,
          rel.downtimeDays = row.downtimeDays`,
  },
];

async function main() {
  const args = new Set(process.argv.slice(2));
  const checkOnly = args.has("--check");
  const keepExisting = args.has("--keep");

  console.log("Building dataset...");
  const dataset = buildDataset();
  const { nodes, rels, stats } = dataset;

  console.log(`  ${stats.nodeCount} nodes, ${stats.relCount} relationships`);
  console.log(`  deepest bill-of-materials chain: ${stats.maxBomDepth} levels`);
  for (const [label, rows] of Object.entries(nodes)) console.log(`    ${label.padEnd(12)} ${rows.length}`);
  for (const [label, rows] of Object.entries(rels)) console.log(`    ${label.padEnd(18)} ${rows.length}`);

  if (checkOnly) {
    console.log("\n--check: dataset is internally consistent. No database was contacted.");
    return;
  }

  const env = getEnv();
  console.log(`\nConnecting to ${redactUri(env.COGNODB_URI)} (database "${env.COGNODB_DATABASE}")...`);
  await verifyConnectivity();
  console.log("  connected");

  console.log("\nApplying schema...");
  for (const statement of [...CONSTRAINTS, ...INDEXES]) {
    await run(statement);
  }
  console.log(`  ${CONSTRAINTS.length} constraints, ${INDEXES.length} indexes`);

  if (!keepExisting) {
    console.log("\nClearing existing data...");
    let removed = 0;
    for (;;) {
      // Deleting in bounded batches keeps peak transaction memory low, which
      // matters on a 256 MB instance.
      const result = await run<{ deleted: number }>(
        "MATCH (n) WITH n LIMIT 1000 DETACH DELETE n RETURN count(n) AS deleted",
      );
      const deleted = Number(result[0]?.deleted ?? 0);
      removed += deleted;
      if (deleted === 0) break;
    }
    console.log(`  removed ${removed} nodes`);
  }

  console.log("\nWriting nodes...");
  for (const statement of NODE_STATEMENTS) {
    const rows = nodes[statement.key];
    await writeBatched(statement.cypher, rows);
    console.log(`  ${statement.label.padEnd(12)} ${rows.length}`);
  }

  console.log("\nWriting relationships...");
  for (const statement of REL_STATEMENTS) {
    const rows = rels[statement.key];
    await writeBatched(statement.cypher, rows);
    console.log(`  ${statement.label.padEnd(34)} ${rows.length}`);
  }

  console.log("\nVerifying...");
  const [counts] = await run<{ nodes: number; rels: number }>(
    "MATCH (n) WITH count(n) AS nodes MATCH ()-[r]->() RETURN nodes, count(r) AS rels",
  );
  console.log(`  database now holds ${counts.nodes} nodes and ${counts.rels} relationships`);

  if (Number(counts.nodes) !== stats.nodeCount || Number(counts.rels) !== stats.relCount) {
    console.warn(
      `  note: expected ${stats.nodeCount}/${stats.relCount}. A mismatch is normal only if you passed --keep.`,
    );
  }

  console.log("\nDone. Start the app with: npm run dev");
}

/** Send rows in chunks so no single transaction gets large. */
async function writeBatched(cypher: string, rows: unknown[]) {
  for (let offset = 0; offset < rows.length; offset += BATCH_SIZE) {
    await run(cypher, { rows: rows.slice(offset, offset + BATCH_SIZE) });
  }
}

async function run<T = Record<string, unknown>>(cypher: string, params: Record<string, unknown> = {}) {
  const env = getEnv();
  const { records } = await getDriver().executeQuery(cypher, params, {
    database: env.COGNODB_DATABASE,
    transactionConfig: { timeout: 120_000 },
  });
  return records.map((record) => record.toObject() as T);
}

/** Never print the host's full identity or any credential material to a log. */
function redactUri(uri: string) {
  return uri.replace(/\/\/([^.@]+)/, "//<instance>");
}

main()
  .catch((error) => {
    console.error("\nSeeding failed.");
    console.error(error instanceof Error ? error.message : error);
    if (error instanceof Error && error.cause) console.error("Caused by:", error.cause);
    process.exitCode = 1;
  })
  .finally(async () => {
    // A driver with an open pool keeps the Node event loop alive forever.
    await closeDriver();
  });
