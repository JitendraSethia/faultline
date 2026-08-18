import { handle } from "@/lib/api";
import { CACHE_TTL, cached } from "@/lib/cache";
import { getPartDetail } from "@/lib/queries/part";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ partNumber: string }> }) {
  const { partNumber } = await context.params;
  const url = new URL(request.url);

  // Regions the caller has just simulated as unavailable, so recovery options
  // located inside them can be flagged instead of quietly recommended.
  const excluded = (url.searchParams.get("excludeRegions") ?? "")
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean);

  return handle(() =>
    cached(`part:${partNumber}:${excluded.join("|")}`, CACHE_TTL.analysis, () =>
      getPartDetail(decodeURIComponent(partNumber), excluded),
    ),
  );
}
