import { readRows } from "@/lib/db/query";
import { int } from "@/lib/db/convert";
import type { EntityKind, SearchHit } from "@/lib/domain/types";

/**
 * Cross-label search over the six things a user can navigate to.
 *
 * Two notes on the choices here.
 *
 * The identifier is pulled out with a coalesce chain because each label uses
 * its own natural key (sku, partNumber, facilityId, ...). Giving every node a
 * generic `id` property would have made this line shorter and the model worse:
 * the uniqueness constraints, and the error you get when a seed row is wrong,
 * are both more useful when the key is the real business identifier.
 *
 * The match itself is a scan with CONTAINS rather than a full-text index.
 * Neo4j's full-text indexes are reached through vendor-specific procedures
 * (`db.index.fulltext.queryNodes`), and this application deliberately stays on
 * portable openCypher. At this dataset's size the scan costs well under a
 * millisecond; if the graph grew to millions of nodes the right answer would be
 * a TEXT index or a dedicated search service, not a bigger scan.
 */
export const SEARCH_QUERY = `
  MATCH (n)
  WHERE (n:Product OR n:Part OR n:Facility OR n:Supplier OR n:Region OR n:Material)
    AND (
      toLower(n.name) CONTAINS $needle
      OR toLower(coalesce(n.partNumber, n.sku, n.facilityId, n.supplierId, n.code, n.materialId, '')) CONTAINS $needle
    )
  RETURN labels(n)[0] AS kind,
         coalesce(n.partNumber, n.sku, n.facilityId, n.supplierId, n.code, n.materialId) AS id,
         n.name AS name,
         coalesce(n.category, n.country, n.materialClass, n.financialGrade, '') AS subtitle
  ORDER BY toLower(n.name)
  LIMIT $limit`;

export async function search(term: string, limit = 25): Promise<SearchHit[]> {
  const needle = term.trim().toLowerCase();
  if (needle.length < 2) return [];

  const rows = await readRows<{ kind: string; id: string; name: string; subtitle: string }>(
    SEARCH_QUERY,
    // LIMIT will not accept a float, and every JavaScript number is a float as
    // far as Bolt is concerned, so the bound is converted to a Bolt integer.
    { needle, limit: int(limit) },
  );

  return rows.map((row) => ({
    kind: row.kind as EntityKind,
    id: row.id,
    name: row.name,
    subtitle: row.subtitle || null,
  }));
}
