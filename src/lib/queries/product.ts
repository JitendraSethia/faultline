import { readOne, readRows, selectByDepth } from "@/lib/db/query";
import { int, num } from "@/lib/db/convert";
import { AppError } from "@/lib/db/errors";
import type { BomLine, CriticalPath, ProductDetail } from "@/lib/domain/types";

/**
 * The bill-of-materials explorer.
 *
 * Two questions live here, and both are the kind a graph answers in a line and
 * a relational schema answers in a page.
 */

/**
 * Explode a product into its parts, at a chosen number of levels.
 *
 * The interesting expression is `reduce(...)`, which walks the relationships of
 * each matched path and *multiplies* the per-unit quantities together. A phone
 * contains one camera system; the camera system contains one main camera; the
 * main camera contains one OIS actuator; the actuator contains two magnets - so
 * the phone contains two of that magnet, and the number is only obtainable by
 * multiplying along the path.
 *
 * Then `sum()` handles the second subtlety: the same part is usually reachable
 * by several different routes (that magnet is also in the speaker and in the
 * haptic actuator), and the true quantity is the total across all of them, not
 * the quantity along any one path.
 *
 * The four statements below differ only in the depth bound, because Cypher
 * requires that bound to be a literal. `selectByDepth` picks one after
 * validating the requested level against these keys, so a user-supplied value
 * chooses a statement but never becomes part of one.
 */
const BOM_QUERIES: Readonly<Record<number, string>> = {
  1: `
    MATCH path = (:Product {sku: $sku})-[:CONTAINS*1..1]->(part:Part)
    WITH part, reduce(q = 1.0, rel IN relationships(path) | q * rel.qtyPerUnit) AS qty, length(path) AS level
    WITH part, sum(qty) AS qtyPerProduct, min(level) AS level
    OPTIONAL MATCH (part)-[:MADE_AT]->(facility:Facility)
    RETURN part.partNumber AS partNumber, part.name AS name, part.category AS category,
           level, qtyPerProduct, part.standardCostUsd AS standardCostUsd,
           qtyPerProduct * part.standardCostUsd AS extendedCostUsd,
           count(DISTINCT facility) AS sourceCount
    ORDER BY level, extendedCostUsd DESC`,
  2: `
    MATCH path = (:Product {sku: $sku})-[:CONTAINS*1..2]->(part:Part)
    WITH part, reduce(q = 1.0, rel IN relationships(path) | q * rel.qtyPerUnit) AS qty, length(path) AS level
    WITH part, sum(qty) AS qtyPerProduct, min(level) AS level
    OPTIONAL MATCH (part)-[:MADE_AT]->(facility:Facility)
    RETURN part.partNumber AS partNumber, part.name AS name, part.category AS category,
           level, qtyPerProduct, part.standardCostUsd AS standardCostUsd,
           qtyPerProduct * part.standardCostUsd AS extendedCostUsd,
           count(DISTINCT facility) AS sourceCount
    ORDER BY level, extendedCostUsd DESC`,
  3: `
    MATCH path = (:Product {sku: $sku})-[:CONTAINS*1..3]->(part:Part)
    WITH part, reduce(q = 1.0, rel IN relationships(path) | q * rel.qtyPerUnit) AS qty, length(path) AS level
    WITH part, sum(qty) AS qtyPerProduct, min(level) AS level
    OPTIONAL MATCH (part)-[:MADE_AT]->(facility:Facility)
    RETURN part.partNumber AS partNumber, part.name AS name, part.category AS category,
           level, qtyPerProduct, part.standardCostUsd AS standardCostUsd,
           qtyPerProduct * part.standardCostUsd AS extendedCostUsd,
           count(DISTINCT facility) AS sourceCount
    ORDER BY level, extendedCostUsd DESC`,
  6: `
    MATCH path = (:Product {sku: $sku})-[:CONTAINS*1..6]->(part:Part)
    WITH part, reduce(q = 1.0, rel IN relationships(path) | q * rel.qtyPerUnit) AS qty, length(path) AS level
    WITH part, sum(qty) AS qtyPerProduct, min(level) AS level
    OPTIONAL MATCH (part)-[:MADE_AT]->(facility:Facility)
    RETURN part.partNumber AS partNumber, part.name AS name, part.category AS category,
           level, qtyPerProduct, part.standardCostUsd AS standardCostUsd,
           qtyPerProduct * part.standardCostUsd AS extendedCostUsd,
           count(DISTINCT facility) AS sourceCount
    ORDER BY level, extendedCostUsd DESC`,
};

/** The levels the UI is allowed to ask for. 6 means "everything". */
export const BOM_DEPTH_OPTIONS = [1, 2, 3, 6] as const;

/**
 * The chain that decides how long it takes to build this product from scratch.
 *
 * For every route from the product down to a part nobody else feeds, add up the
 * manufacturing lead time of each link, taking the *fastest* available plant at
 * each step. The longest such sum is the critical path: shortening anything
 * else changes nothing.
 *
 * This is a genuinely awkward question for a relational database. The chain has
 * no fixed length, the cost accumulates along it, and picking the fastest plant
 * per link is an aggregate evaluated inside the traversal.
 */
export const CRITICAL_PATH_QUERY = `
  MATCH path = (:Product {sku: $sku})-[:CONTAINS*1..6]->(leaf:Part)
  WHERE NOT (leaf)-[:CONTAINS]->()
  WITH path, nodes(path)[1..] AS chain

  UNWIND chain AS link
  MATCH (link)-[made:MADE_AT]->(:Facility)
  WITH path, chain, link, min(made.leadTimeDays) AS fastestLeadTimeDays

  WITH path, chain, sum(fastestLeadTimeDays) AS cumulativeLeadTimeDays,
       collect({partNumber: link.partNumber, name: link.name, leadTimeDays: fastestLeadTimeDays}) AS steps
  RETURN cumulativeLeadTimeDays,
         [node IN chain | node.partNumber] AS chainOrder,
         steps
  ORDER BY cumulativeLeadTimeDays DESC
  LIMIT $limit`;

export const PRODUCT_DETAIL_QUERY = `
  MATCH (product:Product {sku: $sku})
  OPTIONAL MATCH (product)-[:CONTAINS*1..6]->(part:Part)
  WITH product, collect(DISTINCT part) AS parts
  RETURN product.sku AS sku,
         product.name AS name,
         product.line AS line,
         product.category AS category,
         product.msrpUsd AS msrpUsd,
         product.unitsPerMonth AS unitsPerMonth,
         product.monthlyRevenueUsd AS monthlyRevenueUsd,
         product.launchYear AS launchYear,
         size(parts) AS distinctParts`;

export const PRODUCT_SOLE_SOURCE_COUNT_QUERY = `
  MATCH (:Product {sku: $sku})-[:CONTAINS*1..6]->(part:Part)
  MATCH (part)-[:MADE_AT]->(facility:Facility)
  WITH part, count(DISTINCT facility) AS facilityCount
  WHERE facilityCount = 1
  RETURN count(part) AS soleSourcedParts`;

export async function getBom(sku: string, depth: number): Promise<BomLine[]> {
  const statement = selectByDepth(BOM_QUERIES, depth);
  const rows = await readRows<Record<string, unknown>>(statement, { sku });

  return rows.map((row) => ({
    partNumber: String(row.partNumber),
    name: String(row.name),
    category: String(row.category),
    level: num(row.level),
    qtyPerProduct: num(row.qtyPerProduct),
    standardCostUsd: num(row.standardCostUsd),
    extendedCostUsd: num(row.extendedCostUsd),
    sourceCount: num(row.sourceCount),
  }));
}

export async function getCriticalPaths(sku: string, limit = 5): Promise<CriticalPath[]> {
  const rows = await readRows<Record<string, unknown>>(CRITICAL_PATH_QUERY, { sku, limit: int(limit) });

  return rows.map((row) => {
    // The UNWIND above loses the order of the chain, so it is restored from the
    // path itself rather than trusted from the aggregate.
    const order = (row.chainOrder as string[]) ?? [];
    const steps = (row.steps as { partNumber: string; name: string; leadTimeDays: unknown }[]) ?? [];
    const byPartNumber = new Map(steps.map((step) => [step.partNumber, step]));

    return {
      cumulativeLeadTimeDays: num(row.cumulativeLeadTimeDays),
      chain: order
        .map((partNumber) => byPartNumber.get(partNumber))
        .filter((step): step is { partNumber: string; name: string; leadTimeDays: unknown } => Boolean(step))
        .map((step) => ({
          partNumber: step.partNumber,
          name: step.name,
          leadTimeDays: num(step.leadTimeDays),
        })),
    };
  });
}

export async function getProductDetail(sku: string): Promise<ProductDetail> {
  const [detail, soleSource, fullBom] = await Promise.all([
    readOne<Record<string, unknown>>(PRODUCT_DETAIL_QUERY, { sku }),
    readOne<{ soleSourcedParts: unknown }>(PRODUCT_SOLE_SOURCE_COUNT_QUERY, { sku }),
    getBom(sku, 6),
  ]);

  if (!detail) throw new AppError("NOT_FOUND", `No product with SKU "${sku}".`);

  return {
    sku: String(detail.sku),
    name: String(detail.name),
    line: String(detail.line),
    category: String(detail.category),
    msrpUsd: num(detail.msrpUsd),
    unitsPerMonth: num(detail.unitsPerMonth),
    monthlyRevenueUsd: num(detail.monthlyRevenueUsd),
    launchYear: num(detail.launchYear),
    distinctParts: num(detail.distinctParts),
    // Summed here rather than in Cypher: the query already returns every line's
    // extended cost, so a second aggregation round trip would buy nothing.
    bomCostUsd: fullBom.reduce((total, line) => total + line.extendedCostUsd, 0),
    soleSourcedParts: num(soleSource?.soleSourcedParts),
  };
}
