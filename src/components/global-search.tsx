"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/client/api";
import type { SearchHit } from "@/lib/domain/types";

const KIND_PATH: Record<string, (id: string) => string | null> = {
  Product: (id) => `/products/${encodeURIComponent(id)}`,
  Part: (id) => `/parts/${encodeURIComponent(id)}`,
  Facility: (id) => `/simulate?kind=facility&id=${encodeURIComponent(id)}`,
  Region: (id) => `/simulate?kind=region&id=${encodeURIComponent(id)}`,
  Supplier: () => null,
  Material: () => null,
};

export function GlobalSearch() {
  const [term, setTerm] = useState("");
  // Results are tagged with the term that produced them, so "still searching"
  // is derived from a mismatch rather than tracked in a separate flag that
  // could disagree with the results it describes.
  const [result, setResult] = useState<{ term: string; hits: SearchHit[] } | null>(null);
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  const query = term.trim();
  const active = query.length >= 2;

  // Debounced so a five-letter query is one request, not five.
  useEffect(() => {
    if (query.length < 2) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      apiFetch<{ hits: SearchHit[] }>(`/api/search?q=${encodeURIComponent(query)}&limit=12`, controller.signal)
        .then((body) => {
          if (!controller.signal.aborted) setResult({ term: query, hits: body.hits });
        })
        .catch(() => {
          if (!controller.signal.aborted) setResult({ term: query, hits: [] });
        });
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const hits = result?.term === query ? result.hits : [];
  const searching = active && result?.term !== query;

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  return (
    <div ref={container} className="relative">
      <input
        value={term}
        onChange={(event) => {
          setTerm(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
        placeholder="Find a part, plant or region"
        aria-label="Search the supply graph"
        className="w-44 rounded-xs border border-rule bg-crust px-2.5 py-1.5 text-[12px] text-bone placeholder:text-lichen-dim focus:border-rule-bright focus:outline-none md:w-64"
      />

      {open && active && (
        <div className="absolute right-0 top-full z-50 mt-1.5 w-[22rem] rounded-sm border border-rule bg-crust shadow-2xl shadow-black/60">
          {searching && hits.length === 0 && (
            <p className="px-3 py-3 font-mono text-[11px] uppercase tracking-[0.12em] text-lichen-dim">Searching</p>
          )}

          {!searching && hits.length === 0 && (
            <p className="px-3 py-3 text-[12px] text-lichen">
              Nothing matches &ldquo;{term}&rdquo;. Try a part number, a plant, or a city.
            </p>
          )}

          <ul className="max-h-80 overflow-y-auto">
            {hits.map((hit) => {
              const href = KIND_PATH[hit.kind]?.(hit.id) ?? null;
              const body = (
                <div className="flex items-baseline gap-2 px-3 py-2">
                  <span className="w-[62px] shrink-0 font-mono text-[9px] uppercase tracking-[0.12em] text-lichen-dim">
                    {hit.kind}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{hit.name}</span>
                  {hit.subtitle && (
                    <span className="hidden shrink-0 text-[11px] text-lichen-dim sm:inline">{hit.subtitle}</span>
                  )}
                </div>
              );

              return (
                <li key={`${hit.kind}:${hit.id}`} className="border-b border-rule/60 last:border-0">
                  {href ? (
                    <Link href={href} onClick={() => setOpen(false)} className="block hover:bg-shelf">
                      {body}
                    </Link>
                  ) : (
                    <div className="opacity-70">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
