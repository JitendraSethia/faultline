import { handle, intParam } from "@/lib/api";
import { CACHE_TTL, cached } from "@/lib/cache";
import { getBom, getCriticalPaths, getProductDetail } from "@/lib/queries/product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * In Next.js 15 and later, dynamic route params arrive as a Promise so the
 * framework can begin streaming before the segment is resolved.
 */
export async function GET(request: Request, context: { params: Promise<{ sku: string }> }) {
  const { sku } = await context.params;
  const url = new URL(request.url);
  const depth = intParam(url, "depth", 2, 1, 6);

  return handle(() =>
    cached(`product:${sku}:${depth}`, CACHE_TTL.analysis, async () => {
      const [detail, bom, criticalPaths] = await Promise.all([
        getProductDetail(sku),
        getBom(sku, depth),
        getCriticalPaths(sku, 4),
      ]);
      return { detail, bom, criticalPaths };
    }),
  );
}
