"use client";

import Link from "next/link";
import { useState } from "react";
import { Panel, ScrollArea, StateBlock, Tag, Td, Th } from "@/components/ui";
import { useApi } from "@/lib/client/api";
import { count, days, money } from "@/lib/format";
import type { ConcentrationFinding, SoleSourceFinding } from "@/lib/domain/types";

type Tab = "concentration" | "sole-source";

/**
 * The standing register. Two findings, each with the reasoning shown rather
 * than a score to trust: the point is that a reader can disagree with a row and
 * go check it, which is only possible if the row says why it is here.
 */
export default function RisksPage() {
  const [tab, setTab] = useState<Tab>("concentration");
  const risks = useApi<{ soleSource: SoleSourceFinding[]; concentration: ConcentrationFinding[] }>("/api/risks?limit=60");

  return (
    <div className="space-y-6">
      <header className="max-w-3xl pt-2">
        <p className="eyebrow">Standing findings</p>
        <h1 className="display mt-2 text-[28px] leading-tight">Risk register</h1>
        <p className="mt-3 text-[14px] leading-relaxed text-lichen">
          Both tables are derived from the graph on every load. Nothing here is maintained by hand, so a change to the
          data changes the register.
        </p>
      </header>

      <div className="flex gap-0.5 border-b border-rule">
        {(
          [
            { id: "concentration" as const, label: "Concentration", hint: "Looks dual-sourced, is not" },
            { id: "sole-source" as const, label: "Single points of failure", hint: "One plant, no alternative" },
          ]
        ).map((option) => (
          <button
            key={option.id}
            onClick={() => setTab(option.id)}
            aria-current={tab === option.id ? "true" : undefined}
            className={`-mb-px border-b-2 px-4 py-2.5 text-left transition-colors ${
              tab === option.id ? "border-magma text-bone" : "border-transparent text-lichen hover:text-bone"
            }`}
          >
            <span className="block text-[13px]">{option.label}</span>
            <span className="mt-0.5 block text-[11px] text-lichen-dim">{option.hint}</span>
          </button>
        ))}
      </div>

      {risks.error ? (
        <Panel>
          <StateBlock
            state="error"
            title="Could not build the register"
            message={risks.error.message}
            action={
              <button
                onClick={risks.reload}
                className="rounded-xs border border-rule-bright px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-lichen hover:text-bone"
              >
                Try again
              </button>
            }
          />
        </Panel>
      ) : risks.loading ? (
        <Panel>
          <StateBlock state="loading" title="Walking ownership chains and bills of materials" />
        </Panel>
      ) : tab === "concentration" ? (
        <ConcentrationTable findings={risks.data?.concentration ?? []} />
      ) : (
        <SoleSourceTable findings={risks.data?.soleSource ?? []} />
      )}
    </div>
  );
}

function ConcentrationTable({ findings }: { findings: ConcentrationFinding[] }) {
  if (findings.length === 0) {
    return (
      <Panel>
        <StateBlock
          state="empty"
          title="No concentration findings"
          message="Every multi-sourced part has genuinely independent owners in genuinely different places."
        />
      </Panel>
    );
  }

  return (
    <Panel
      eyebrow="Two or more plants that are not actually independent"
      title={`Top ${findings.length} findings`}
      bodyClassName=""
    >
      <p className="border-b border-rule px-4 py-3 text-[12px] leading-relaxed text-lichen">
        A part is flagged when two or more <em className="not-italic text-bone">separate vendors</em> roll up to one
        ultimate owner through any number of ownership hops, or when every plant sits in one region. Vendor names are
        often unrelated to the parent, which is exactly why a name-matching check in a spreadsheet misses these.
        Ordered by severity first — sharing an owner <em className="not-italic text-bone">and</em> a region is worse than
        either alone — then by revenue. Capacitors and resistors dominate the list because that is where the real
        concentration is: a third of the passive catalogue is bought from two vendors that share a parent.
      </p>
      <ScrollArea>
        <table className="w-full min-w-[980px] border-collapse">
          <thead>
            <tr>
              <Th>Part</Th>
              <Th>Why it is flagged</Th>
              <Th>Rolls up to</Th>
              <Th align="right">Vendors</Th>
              <Th align="right">Plants</Th>
              <Th align="right">Products</Th>
              <Th align="right">Revenue exposed</Th>
            </tr>
          </thead>
          <tbody>
            {findings.map((finding) => (
              <tr key={finding.partNumber} className="transition-colors hover:bg-shelf/60">
                <Td>
                  <Link href={`/parts/${encodeURIComponent(finding.partNumber)}`} className="hover:underline">
                    {finding.name}
                  </Link>
                  <p className="mt-1 font-mono text-[10px] text-lichen-dim">{finding.partNumber}</p>
                </Td>
                <Td>
                  <div className="flex flex-wrap gap-1.5">
                    {finding.sameOwner && (
                      <Tag
                        tone="loss"
                        title={`${finding.supplierCount} separate vendors, ${finding.ownerCount} ultimate owner`}
                      >
                        same owner
                      </Tag>
                    )}
                    {finding.sameRegion && (
                      <Tag tone="caution" title="Every plant is in one region">
                        same region
                      </Tag>
                    )}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-lichen-dim">{finding.suppliers.join(" · ")}</p>
                </Td>
                <Td>
                  <span className="text-[13px]">{finding.ultimateOwners.join(", ")}</span>
                  <p className="mt-1 text-[11px] text-lichen-dim">{finding.regions.join(" · ")}</p>
                </Td>
                <Td align="right" mono className={finding.sameOwner ? "text-magma" : ""}>
                  {finding.supplierCount}
                </Td>
                <Td align="right" mono>
                  {finding.facilityCount}
                </Td>
                <Td align="right" mono>
                  {count(finding.productCount)}
                </Td>
                <Td align="right" mono className="text-magma">
                  {money(finding.revenueExposedUsd)}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
    </Panel>
  );
}

function SoleSourceTable({ findings }: { findings: SoleSourceFinding[] }) {
  if (findings.length === 0) {
    return (
      <Panel>
        <StateBlock state="empty" title="No single points of failure" message="Every part has at least two plants that can build it." />
      </Panel>
    );
  }

  return (
    <Panel eyebrow="One plant, nowhere else to go" title={`Top ${findings.length} findings`} bodyClassName="">
      <p className="border-b border-rule px-4 py-3 text-[12px] leading-relaxed text-lichen">
        Ranked by the revenue of every finished good that transitively contains the part, not by part count. A
        sole-sourced screw and a sole-sourced processor are both single points; only one of them matters.
      </p>
      <ScrollArea>
        <table className="w-full min-w-[980px] border-collapse">
          <thead>
            <tr>
              <Th>Part</Th>
              <Th>Only source</Th>
              <Th align="right">Requalify</Th>
              <Th align="right">Lead time</Th>
              <Th align="right">Products</Th>
              <Th align="right">Revenue exposed</Th>
              <Th>Recovery</Th>
            </tr>
          </thead>
          <tbody>
            {findings.map((finding) => (
              <tr key={finding.partNumber} className="transition-colors hover:bg-shelf/60">
                <Td>
                  <Link href={`/parts/${encodeURIComponent(finding.partNumber)}`} className="hover:underline">
                    {finding.name}
                  </Link>
                  <p className="mt-1 font-mono text-[10px] text-lichen-dim">{finding.partNumber}</p>
                </Td>
                <Td>
                  <Link
                    href={`/simulate?kind=facility&id=${encodeURIComponent(finding.facilityId)}`}
                    className="text-[13px] hover:underline"
                  >
                    {finding.facilityName}
                  </Link>
                  <p className="mt-1 text-[11px] text-lichen-dim">
                    {finding.supplierName} · {finding.regionName}, {finding.country}
                  </p>
                </Td>
                <Td align="right" mono>
                  {finding.requalificationWeeks}w
                </Td>
                <Td align="right" mono>
                  {days(finding.leadTimeDays)}
                </Td>
                <Td align="right" mono>
                  {count(finding.productCount)}
                </Td>
                <Td align="right" mono className="text-magma">
                  {money(finding.revenueExposedUsd)}
                </Td>
                <Td>
                  {finding.hasQualifiedAlternate ? (
                    <Tag tone="intact">qualified alternate</Tag>
                  ) : (
                    <Tag tone="loss">no alternate</Tag>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
    </Panel>
  );
}
