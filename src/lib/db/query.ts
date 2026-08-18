import neo4j from "neo4j-driver";
import { getEnv } from "@/lib/env";
import { getDriver } from "./driver";
import { recordToObject } from "./convert";
import { AppError, toAppError } from "./errors";

/**
 * A query is always a *constant* Cypher string plus a parameter object. No
 * caller ever builds Cypher by concatenating user input - that is both the
 * assignment's requirement and the reason the query planner can cache a plan
 * per statement instead of recompiling for every distinct input.
 */
export type QueryParams = Record<string, unknown>;

const DEFAULT_TIMEOUT_MS = 20_000;

/** Run a read-only query and map every record to a plain object. */
export async function readRows<T>(
  cypher: string,
  params: QueryParams = {},
  options: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<T[]> {
  const env = getEnv();

  try {
    const { records } = await getDriver().executeQuery(cypher, params, {
      database: env.COGNODB_DATABASE,
      // Declaring the query read-only lets the server skip write-lock
      // bookkeeping, and would route to a follower in a clustered deployment.
      routing: neo4j.routing.READ,
      transactionConfig: {
        // A runaway traversal on a 0.5 vCPU instance would otherwise hold a
        // connection open until the client gives up. The server kills it.
        timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      },
      signal: options.signal,
    });

    return records.map((record) => recordToObject<T>(record));
  } catch (error) {
    throw toAppError(error);
  }
}

/** Run a read-only query expected to produce at most one row. */
export async function readOne<T>(
  cypher: string,
  params: QueryParams = {},
  options: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<T | null> {
  const rows = await readRows<T>(cypher, params, options);
  return rows[0] ?? null;
}

/** Run a write query. Used only by the seed script and schema setup. */
export async function writeRows<T>(
  cypher: string,
  params: QueryParams = {},
  options: { timeoutMs?: number } = {},
): Promise<T[]> {
  const env = getEnv();

  try {
    const { records } = await getDriver().executeQuery(cypher, params, {
      database: env.COGNODB_DATABASE,
      routing: neo4j.routing.WRITE,
      transactionConfig: { timeout: options.timeoutMs ?? 60_000 },
    });
    return records.map((record) => recordToObject<T>(record));
  } catch (error) {
    throw toAppError(error);
  }
}

/**
 * Cypher does not accept a parameter as the bound of a variable-length pattern
 * - `[:CONTAINS*1..$depth]` is a syntax error, because the planner needs the
 * bound at compile time to pick an expansion strategy.
 *
 * The safe way to make depth user-controllable is therefore *selection*, not
 * interpolation: the caller supplies a fixed map of pre-written statements and
 * we choose one after validating the key. No user-supplied text ever reaches
 * the Cypher string.
 */
export function selectByDepth(
  variants: Readonly<Record<number, string>>,
  requestedDepth: number,
): string {
  const depth = Math.trunc(requestedDepth);
  const statement = variants[depth];

  if (!statement) {
    const allowed = Object.keys(variants).join(", ");
    throw new AppError("BAD_REQUEST", `Depth must be one of: ${allowed}.`);
  }

  return statement;
}
