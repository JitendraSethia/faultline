import { handle, requiredParam } from "@/lib/api";
import { AppError } from "@/lib/db/errors";
import { CACHE_TTL, cached } from "@/lib/cache";
import { simulateFacilityShock, simulateRegionShock } from "@/lib/queries/simulate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/simulate?kind=facility&id=FAC-YHM-IMN1
 * GET /api/simulate?kind=region&id=CN-IMN
 *
 * A GET rather than a POST: the request has no side effects, the result is a
 * pure function of the two parameters, and making it a URL means a specific
 * scenario can be linked to and shared.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);

  return handle(async () => {
    const kind = requiredParam(url, "kind");
    const id = requiredParam(url, "id");

    if (kind !== "facility" && kind !== "region") {
      throw new AppError("BAD_REQUEST", `Unknown simulation kind "${kind}". Expected "facility" or "region".`);
    }

    return cached(`simulate:${kind}:${id}`, CACHE_TTL.simulation, () =>
      kind === "facility" ? simulateFacilityShock(id) : simulateRegionShock(id),
    );
  });
}
