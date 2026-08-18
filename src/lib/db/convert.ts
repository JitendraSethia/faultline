import neo4j, { type Record as Neo4jRecord } from "neo4j-driver";

/**
 * Bolt's type system is richer than JSON's, so driver results cannot be handed
 * straight to `NextResponse.json()`.
 *
 * The important case is integers. Bolt integers are 64-bit; JavaScript numbers
 * are IEEE-754 doubles and lose precision past 2^53. The driver therefore
 * returns an `Integer` wrapper ({low, high}) rather than silently corrupting
 * values. We convert explicitly at this one boundary: safe values become
 * numbers, and anything outside the safe range becomes a string so no digit is
 * ever lost.
 *
 * Doing this in one place (rather than setting `disableLosslessIntegers`
 * globally) means the conversion is visible, testable, and applies to nested
 * values inside nodes, relationships and paths too.
 */
export function toPlain(value: unknown): unknown {
  if (value === null || value === undefined) return null;

  if (neo4j.isInt(value)) {
    return value.inSafeRange() ? value.toNumber() : value.toString();
  }

  // Temporal and spatial values all have a faithful string form.
  if (
    neo4j.isDate(value) ||
    neo4j.isDateTime(value) ||
    neo4j.isLocalDateTime(value) ||
    neo4j.isLocalTime(value) ||
    neo4j.isTime(value) ||
    neo4j.isDuration(value) ||
    neo4j.isPoint(value)
  ) {
    return value.toString();
  }

  if (neo4j.isNode(value)) {
    return {
      // elementId is the stable, cluster-safe identifier. The legacy numeric
      // id is deprecated and can be reused after deletion, so it is not used.
      elementId: value.elementId,
      labels: [...value.labels],
      properties: toPlain(value.properties),
    };
  }

  if (neo4j.isRelationship(value)) {
    return {
      elementId: value.elementId,
      type: value.type,
      startElementId: value.startNodeElementId,
      endElementId: value.endNodeElementId,
      properties: toPlain(value.properties),
    };
  }

  if (neo4j.isPath(value)) {
    return {
      length: value.length,
      start: toPlain(value.start),
      end: toPlain(value.end),
      segments: value.segments.map((segment) => ({
        start: toPlain(segment.start),
        relationship: toPlain(segment.relationship),
        end: toPlain(segment.end),
      })),
    };
  }

  if (Array.isArray(value)) return value.map(toPlain);

  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      out[key] = toPlain(nested);
    }
    return out;
  }

  return value;
}

/** Turn one driver record into a plain object keyed by the RETURN aliases. */
export function recordToObject<T>(record: Neo4jRecord): T {
  const out: Record<string, unknown> = {};
  for (const key of record.keys) {
    out[String(key)] = toPlain(record.get(key));
  }
  return out as T;
}

/**
 * Coerce a value that Cypher may return as an Integer, a float, or null into a
 * plain number. Used by the mapping functions so each query file does not have
 * to repeat the check.
 */
export function num(value: unknown, fallback = 0): number {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "number") return Number.isFinite(value) ? value : fallback;
  if (neo4j.isInt(value)) return value.toNumber();
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Cypher parameters that feed LIMIT/SKIP must be Bolt integers, not floats. */
export function int(value: number) {
  return neo4j.int(Math.trunc(value));
}
