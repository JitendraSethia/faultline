import { handle, intParam } from "@/lib/api";
import { CACHE_TTL, cached } from "@/lib/cache";
import { getConcentrationFindings, getSoleSourceFindings } from "@/lib/queries/risks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = intParam(url, "limit", 40, 1, 200);

  return handle(() =>
    cached(`risks:${limit}`, CACHE_TTL.analysis, async () => {
      const [soleSource, concentration] = await Promise.all([
        getSoleSourceFindings(limit),
        getConcentrationFindings(limit),
      ]);
      return { soleSource, concentration };
    }),
  );
}
