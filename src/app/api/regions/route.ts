import { handle, intParam } from "@/lib/api";
import { CACHE_TTL, cached } from "@/lib/cache";
import { getRegionExposure } from "@/lib/queries/overview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Region exposure, on its own endpoint.
 *
 * This is the most expensive thing the application computes: it needs the
 * part-to-product closure for the whole graph, which is the one traversal with
 * no bound node to start from. Keeping it off /api/overview means the dashboard
 * counters paint in one round trip while this fills in behind its own loading
 * state, instead of every number on the page waiting for the slowest one.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = intParam(url, "limit", 8, 1, 40);

  return handle(() => cached(`regions:${limit}`, CACHE_TTL.analysis, () => getRegionExposure(limit)));
}
