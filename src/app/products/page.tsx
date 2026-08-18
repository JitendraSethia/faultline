"use client";

import Link from "next/link";
import { Panel, ScrollArea, StateBlock, Td, Th } from "@/components/ui";
import { useApi } from "@/lib/client/api";
import { count, money, moneyExact } from "@/lib/format";
import type { FacilityOption, ProductOption, RegionOption } from "@/lib/queries/directory";

export default function ProductsPage() {
  const directory = useApi<{ products: ProductOption[]; facilities: FacilityOption[]; regions: RegionOption[] }>(
    "/api/directory",
  );

  return (
    <div className="space-y-6">
      <header className="max-w-3xl pt-2">
        <p className="eyebrow">Finished goods</p>
        <h1 className="display mt-2 text-[28px] leading-tight">Products</h1>
        <p className="mt-3 text-[14px] leading-relaxed text-lichen">
          Open a product to explode its bill of materials level by level, and to see the chain that decides how long it
          takes to build one from scratch.
        </p>
      </header>

      <Panel bodyClassName="">
        {directory.error ? (
          <StateBlock
            state="error"
            title="Could not load products"
            message={directory.error.message}
            action={
              <button
                onClick={directory.reload}
                className="rounded-xs border border-rule-bright px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-lichen hover:text-bone"
              >
                Try again
              </button>
            }
          />
        ) : directory.loading ? (
          <StateBlock state="loading" title="Loading the catalogue" />
        ) : (
          <ScrollArea>
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr>
                  <Th>Product</Th>
                  <Th>Line</Th>
                  <Th align="right">Price</Th>
                  <Th align="right">Units / month</Th>
                  <Th align="right">Revenue / month</Th>
                </tr>
              </thead>
              <tbody>
                {(directory.data?.products ?? []).map((product) => (
                  <tr key={product.sku} className="transition-colors hover:bg-shelf/60">
                    <Td>
                      <Link href={`/products/${encodeURIComponent(product.sku)}`} className="hover:underline">
                        {product.name}
                      </Link>
                      <p className="mt-1 font-mono text-[10px] text-lichen-dim">{product.sku}</p>
                    </Td>
                    <Td>{product.line}</Td>
                    <Td align="right" mono>
                      {moneyExact(product.msrpUsd)}
                    </Td>
                    <Td align="right" mono>
                      {count(product.unitsPerMonth)}
                    </Td>
                    <Td align="right" mono>
                      {money(product.monthlyRevenueUsd)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollArea>
        )}
      </Panel>
    </div>
  );
}
