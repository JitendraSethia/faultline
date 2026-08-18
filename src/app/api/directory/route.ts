import { handle } from "@/lib/api";
import { CACHE_TTL, cached } from "@/lib/cache";
import { getFacilityOptions, getProductOptions, getRegionOptions } from "@/lib/queries/directory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Everything the pickers need, in one round trip.
 *
 * Three small lists fetched together beat three requests: the client needs all
 * of them before it can render a usable control, so splitting them would only
 * add latency and three more loading states to design.
 */
export async function GET() {
  return handle(() =>
    cached("directory", CACHE_TTL.directory, async () => {
      const [facilities, regions, products] = await Promise.all([
        getFacilityOptions(),
        getRegionOptions(),
        getProductOptions(),
      ]);
      return { facilities, regions, products };
    }),
  );
}
