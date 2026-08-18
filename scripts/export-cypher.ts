import io from "node:fs";
import path from "node:path";

import * as overview from "../src/lib/queries/overview";
import * as risks from "../src/lib/queries/risks";
import * as simulate from "../src/lib/queries/simulate";
import * as part from "../src/lib/queries/part";
import * as product from "../src/lib/queries/product";
import * as directory from "../src/lib/queries/directory";
import * as search from "../src/lib/queries/search";

/**
 * Writes every query the application runs into cypher/ as a readable file.
 *
 * The reason this is a script rather than a folder of hand-maintained .cypher
 * files: documentation that is copied by hand drifts. Here the source of truth
 * is the exported constant the application actually executes, so a query cannot
 * be changed without the documented version changing with it. Run it with
 * `npm run cypher:export`; the output is committed so the repository can be
 * read without running anything.
 *
 * The bill-of-materials statements are the one exception - they live in a
 * private map inside product.ts because Cypher needs a literal depth bound, so
 * they are described here rather than exported.
 */

interface Section {
  file: string;
  title: string;
  intro: string;
  queries: { name: string; purpose: string; cypher: string }[];
}

const SECTIONS: Section[] = [
  {
    file: "01-overview.cypher",
    title: "Dashboard",
    intro:
      "Counts and headline risk figures. Written as chained aggregations rather than CALL {} subqueries, to stay on the most widely implemented subset of openCypher.",
    queries: [
      { name: "COUNTS", purpose: "Node counts per label plus total relationships and monthly revenue.", cypher: overview.COUNTS_QUERY },
      { name: "SOLE_SOURCE_COUNT", purpose: "How many parts exactly one plant can build.", cypher: overview.SOLE_SOURCE_COUNT_QUERY },
      {
        name: "CONCENTRATION_COUNT",
        purpose: "How many parts look multi-sourced but roll up to one owner or one region.",
        cypher: overview.CONCENTRATION_COUNT_QUERY,
      },
      { name: "BOM_DEPTH", purpose: "The deepest product-to-leaf chain, measured rather than assumed.", cypher: overview.BOM_DEPTH_QUERY },
      { name: "REGION_META", purpose: "Region attributes, for display.", cypher: overview.REGION_META_QUERY },
      {
        name: "REGION_SEED_PARTS",
        purpose:
          "Every part a region can disrupt and how much of that part's supply it holds, via both routes: plants located there, and raw materials it supplies to parts built elsewhere.",
        cypher: overview.REGION_SEED_PARTS_QUERY,
      },
      {
        name: "PART_PRODUCT_CLOSURE",
        purpose:
          "The whole part-to-product closure, computed once. The only traversal in the app that expands from the unbound side, because there is no bound side.",
        cypher: overview.PART_PRODUCT_CLOSURE_QUERY,
      },
      { name: "REGION_ASSET_COUNTS", purpose: "Plant and material counts per region.", cypher: overview.REGION_ASSET_COUNTS_QUERY },
    ],
  },
  {
    file: "02-risk-register.cypher",
    title: "Risk register",
    intro:
      "The two standing findings. CONCENTRATION is the query a relational schema handles worst: it compares the roots of several arbitrary-depth ownership chains against each other.",
    queries: [
      { name: "SOLE_SOURCE", purpose: "Single points of failure, ranked by the revenue that transitively sits above them.", cypher: risks.SOLE_SOURCE_QUERY },
      { name: "CONCENTRATION", purpose: "Parts whose apparent second source is not independent.", cypher: risks.CONCENTRATION_QUERY },
    ],
  },
  {
    file: "03-simulation.cypher",
    title: "Rupture simulation",
    intro:
      "Take a plant or a region offline and propagate the damage upward. ANCESTOR_PARTS and AFFECTED_PRODUCTS are the multi-hop traversals at the centre of the application.",
    queries: [
      { name: "FACILITY_TARGET", purpose: "The plant, its operator, its ultimate owner and its region.", cypher: simulate.FACILITY_TARGET_QUERY },
      { name: "REGION_TARGET", purpose: "The region and how many plants sit in it.", cypher: simulate.REGION_TARGET_QUERY },
      {
        name: "FACILITY_DIRECT_PARTS",
        purpose: "Parts built at the plant, with the share of supply that survives elsewhere.",
        cypher: simulate.FACILITY_DIRECT_PARTS_QUERY,
      },
      { name: "REGION_DIRECT_PARTS", purpose: "Parts built anywhere inside the region.", cypher: simulate.REGION_DIRECT_PARTS_QUERY },
      {
        name: "REGION_MATERIAL_PARTS",
        purpose: "Parts hit through the materials layer - made elsewhere, but dependent on what this region digs up.",
        cypher: simulate.REGION_MATERIAL_PARTS_QUERY,
      },
      { name: "ANCESTOR_PARTS", purpose: "Every sub-assembly that transitively contains an affected part.", cypher: simulate.ANCESTOR_PARTS_QUERY },
      { name: "AFFECTED_PRODUCTS", purpose: "Finished goods reachable from the affected parts, with the shortest route recorded.", cypher: simulate.AFFECTED_PRODUCTS_QUERY },
      { name: "SUBGRAPH_EDGES", purpose: "Single-hop edges among the nodes the diagram will draw.", cypher: simulate.SUBGRAPH_EDGES_QUERY },
      { name: "REGION_MATERIALS", purpose: "Materials the region supplies, and how much of world supply that is.", cypher: simulate.REGION_MATERIALS_QUERY },
      { name: "REGION_DISRUPTIONS", purpose: "Historical events that hit this region.", cypher: simulate.REGION_DISRUPTIONS_QUERY },
      { name: "TOTAL_REVENUE", purpose: "Denominator for the share-of-revenue figure.", cypher: simulate.TOTAL_REVENUE_QUERY },
    ],
  },
  {
    file: "04-part.cypher",
    title: "Part detail and recovery",
    intro: "Everything about one part, including approved substitutes and whether they can be built outside a disrupted area.",
    queries: [
      { name: "PART_NODE", purpose: "The part itself.", cypher: part.PART_NODE_QUERY },
      { name: "PART_SOURCES", purpose: "Plants that build it, each resolved to its ultimate owner.", cypher: part.PART_SOURCES_QUERY },
      { name: "PART_MATERIALS", purpose: "Raw materials it consumes.", cypher: part.PART_MATERIALS_QUERY },
      { name: "PART_NEIGHBOURS", purpose: "One level up and one level down.", cypher: part.PART_NEIGHBOURS_QUERY },
      { name: "PART_PRODUCTS", purpose: "Finished goods it ends up inside, and how many levels away.", cypher: part.PART_PRODUCTS_QUERY },
      { name: "PART_ALTERNATES", purpose: "Approved substitutes and where they could be built.", cypher: part.PART_ALTERNATES_QUERY },
    ],
  },
  {
    file: "05-product.cypher",
    title: "Product explorer",
    intro:
      "The bill-of-materials explosion is not exported here: Cypher requires a literal bound on a variable-length pattern, so the four depth variants live in a private map in src/lib/queries/product.ts and are selected by key after validation. The critical-path query below is the interesting one either way.",
    queries: [
      {
        name: "CRITICAL_PATH",
        purpose:
          "Longest cumulative lead time from the product down to a leaf, taking the fastest available plant at every step.",
        cypher: product.CRITICAL_PATH_QUERY,
      },
      { name: "PRODUCT_DETAIL", purpose: "Product attributes plus its distinct part count across all levels.", cypher: product.PRODUCT_DETAIL_QUERY },
      {
        name: "PRODUCT_SOLE_SOURCE_COUNT",
        purpose: "How many parts beneath this product have exactly one plant.",
        cypher: product.PRODUCT_SOLE_SOURCE_COUNT_QUERY,
      },
    ],
  },
  {
    file: "06-lookups.cypher",
    title: "Lookups",
    intro: "Pure lookups with no traversal, used to populate pickers and the search box.",
    queries: [
      { name: "FACILITY_OPTIONS", purpose: "Every plant with its operator, region and part count.", cypher: directory.FACILITY_OPTIONS_QUERY },
      { name: "REGION_OPTIONS", purpose: "Every region with plant and material counts.", cypher: directory.REGION_OPTIONS_QUERY },
      { name: "PRODUCT_OPTIONS", purpose: "Every finished good.", cypher: directory.PRODUCT_OPTIONS_QUERY },
      { name: "SEARCH", purpose: "Cross-label search on name or natural key.", cypher: search.SEARCH_QUERY },
    ],
  },
];

const outputDir = path.join(process.cwd(), "cypher");
io.mkdirSync(outputDir, { recursive: true });

for (const section of SECTIONS) {
  const lines: string[] = [
    "// ---------------------------------------------------------------------------",
    `// ${section.title}`,
    "//",
    ...wrap(section.intro).map((line) => `// ${line}`),
    "//",
    "// Generated by `npm run cypher:export` from the exported constants in",
    "// src/lib/queries/. Do not edit by hand - edit the query and re-run.",
    "// ---------------------------------------------------------------------------",
    "",
  ];

  for (const query of section.queries) {
    lines.push(`// ${query.name}`);
    lines.push(...wrap(query.purpose).map((line) => `//   ${line}`));
    lines.push(dedent(query.cypher));
    lines.push(";");
    lines.push("");
  }

  const file = path.join(outputDir, section.file);
  io.writeFileSync(file, `${lines.join("\n").trimEnd()}\n`, "utf8");
  console.log(`wrote cypher/${section.file} (${section.queries.length} queries)`);
}

/** Strip the leading indentation the template literals carry from the TypeScript source. */
function dedent(cypher: string): string {
  const lines = cypher.replace(/^\n/, "").trimEnd().split("\n");
  const indents = lines.filter((line) => line.trim()).map((line) => line.match(/^ */)?.[0].length ?? 0);
  const shift = Math.min(...indents);
  return lines.map((line) => line.slice(shift)).join("\n");
}

function wrap(text: string, width = 74): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (current.length + word.length + 1 > width) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}
