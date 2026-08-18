# Defending Faultline

Everything you might be asked, with an answer grounded in code you can point at.
The assignment says explicitly: *"Use of AI coding assistants is fine — you must
be able to explain and defend every part of your submission."* This is that
defence.

Read it once end to end, then re-read §1, §3, §12 and §13 the morning of.

---

## Contents

1. [The 60-second pitch](#1-the-60-second-pitch)
2. [Why this use case](#2-why-this-use-case)
3. [Why a graph — and where a graph loses](#3-why-a-graph--and-where-a-graph-loses)
4. [Data model: every decision, defended](#4-data-model-every-decision-defended)
5. [The queries, line by line](#5-the-queries-line-by-line)
6. [Cypher mechanics they may quiz you on](#6-cypher-mechanics-they-may-quiz-you-on)
7. [The driver, Bolt, and CognoDB](#7-the-driver-bolt-and-cognodb)
8. [Application architecture](#8-application-architecture)
9. [The seed pipeline](#9-the-seed-pipeline)
10. [The frontend and the diagram](#10-the-frontend-and-the-diagram)
11. [Performance, security, and failure](#11-performance-security-and-failure)
12. [Four things that broke, and what each taught](#12-four-things-that-broke-and-what-each-taught)
13. [Hard questions, honest answers](#13-hard-questions-honest-answers)
14. [Demo script](#14-demo-script)
15. [Glossary](#15-glossary)

---

## 1. The 60-second pitch

> Faultline is a supply-chain rupture analyser. You take a factory or a region
> offline and it tells you what stops shipping.
>
> The reason it needs a graph is the bill of materials. A phone contains a camera
> system, which contains a camera module, which contains an actuator, which
> contains a neodymium magnet. Nothing in the schema says how deep that goes —
> it depends on the data. So the central question, "what does this factory
> ultimately feed", is a variable-length traversal, and every screen in the app
> is built on one.
>
> The finding I'm most pleased with is the concentration check. It takes parts
> that look dual-sourced, climbs each supplier's ownership chain to its ultimate
> parent, and flags the ones where both "independent" vendors roll up to the same
> company. In the dataset there's a part sourced from two vendors in two
> countries that are both subsidiaries of one holding company, and another where
> both plants are in the same Japanese city under the same owner — with names
> that give no hint of the connection.
>
> It's Next.js and TypeScript on CognoDB, using the official Neo4j driver over
> Bolt, deployed on Vercel.

**Practise this out loud.** It sets the frame for everything else.

---

## 2. Why this use case

**Q: Why supply chains?**

Because the interesting questions are structurally about connections, and the
failure mode is famous: every company knows its direct suppliers and almost none
know their tier-3 exposure. The 2011 Thai floods, the 2016 Kumamoto earthquakes,
the 2022 neon collapse and the 2024 Spruce Pine flooding all followed the same
script — a shared component three or four levels down that nobody had mapped.

That gap is a *shape* problem, not a reporting problem. Purchasing systems are
organised around the relationship you have a contract for: buyer → supplier →
part. The risk lives in the relationships nobody has a contract for.

**Q: Why not something more obvious, like a social network or movie
recommendations?**

Those are the demos every graph database ships with, so they demonstrate that I
can follow a tutorial rather than that I can judge when a graph earns its place.
I wanted a domain where I could argue the model, not just implement it.

**Q: Is the data real?**

The structure and the geography are. Regions, raw materials, world supply shares
and the seventeen historical disruptions are all real events and real
concentrations. Supplier, plant and product names are fictional — deliberately.
The dataset attaches risk scores and financial grades to companies, and doing
that to real named businesses would be fabricating a record about them. It's
stated in the README and on the overview page.

---

## 3. Why a graph — and where a graph loses

This is the question the brief asks for explicitly, so expect it. Four arguments,
in descending order of strength.

### Argument 1 — unbounded depth (strongest)

```cypher
MATCH (product:Product)-[:CONTAINS*1..6]->(part:Part)
```

The BOM depth is a property of the data, not the schema. In this dataset it is
four `Part → Part` levels, and the seed script *measures* it rather than assuming
it. In SQL this is a recursive CTE: anchor query, recursive term, `UNION ALL`,
and a cycle guard you write yourself. Every query that touches the BOM pays that
cost again, and the recursion is opaque to the optimiser.

### Argument 2 — accumulating along a path

`reduce(q = 1.0, rel IN relationships(path) | q * rel.qtyPerUnit)` multiplies
quantities along a path; `sum()` then adds across the several paths that reach
the same part. A recursive CTE has to carry the running product as a column and
cannot easily distinguish "the same part reached twice" from "two parts".

### Argument 3 — comparing the roots of several chains (the killer)

The concentration query climbs an ownership chain of unknown length from each of
several starting points, keeps only the roots, and compares the roots *to each
other*. In SQL: a recursive CTE per supplier, materialised, self-joined, grouped.
In Cypher it is three consecutive lines that compose with the rest of the query.

### Argument 4 — two different routes converging

A region reaches a product either through a plant (`Region ← Facility ← Part`)
or through a raw material (`Region ← Material ← Part`) — gallium refined in Inner
Mongolia stopping a phone assembled in Vietnam. Both converge on the same `Part`
nodes and share the traversal upward. In relational terms these are different
join trees, unioned, and the second usually isn't modelled at all.

### Where a relational database wins

**Say this unprompted.** Claiming graphs are always better is the fastest way to
look junior.

- **Aggregate reporting over flat facts.** Monthly spend by category by quarter is
  a `GROUP BY`. A columnar store beats Cypher badly.
- **Transactional integrity across many rows.** Purchase orders, invoices, ledgers.
- **Anything that never traverses.** The product list page in this app is a scan
  with an `ORDER BY`. It gains nothing from being in a graph.

**The real architecture** is both: the ERP stays relational, and a graph is
projected from it for the traversal questions. This project is the graph half.

### If they push: "couldn't you just materialise a closure table?"

Yes, and for a read-mostly BOM that is a genuinely reasonable optimisation — you
precompute every (ancestor, descendant, depth) triple. Three caveats:

1. It costs O(n²) rows in the worst case and has to be rebuilt on every BOM edit.
2. It answers reachability but loses the *path*, so quantity-along-path and
   cumulative-lead-time queries still need the real structure.
3. It is the graph, denormalised, maintained by hand. That's an argument for
   using a graph database, not against.

---

## 4. Data model: every decision, defended

Seven labels, ten relationship types. `src/lib/queries/` never sees anything else.

### Why `Facility` is separate from `Supplier`

Because disruptions are physical and ownership is legal, and they do not line up.
A supplier operates plants in several regions; an earthquake hits a plant, not a
company. If parts pointed straight at suppliers, "what does this earthquake
break" would be unanswerable. The chain is
`Part -[:MADE_AT]-> Facility -[:LOCATED_IN]-> Region` for the physical fact and
`Facility -[:OPERATED_BY]-> Supplier` for the legal one.

### Why `MADE_AT` carries `sharePct`

Because it turns a list into a risk assessment. A part with a 40% second source
and a part where the disrupted plant is the only option are completely different
problems, and without the share on the edge they look identical. `leadTimeDays`
and `unitCostUsd` are on the edge for the same reason: they are properties of the
*arrangement*, not of the part or the plant. The same part costs different money
at different plants.

### Why `ALTERNATE_FOR` has a `qualified` boolean

Because it is the difference between a purchasing decision and a six-month
re-validation programme. An unqualified alternate is not a recovery option this
quarter, and a recovery view that doesn't distinguish them is lying.

### Why `Material` is its own label rather than a `Part` property

Two reasons. Materials have their own geography — `Material -[:SOURCED_FROM]-> Region`
with a world-supply share — which is the second route into a region and the whole
point of that layer. And materials are shared by many parts, so as a property you
would be storing the same string hundreds of times with no way to attach the
supply-share edges.

### Why `Disruption` attaches to `Region`, not to `Facility`

Because the events are real and the plants are fictional. Saying "the 2016
Kumamoto earthquake hit Kumamoto Sensor Fab" would be inventing a fact about a
real event. Attaching it to the region and letting the traversal work out which
plants sat there is both honest and more useful — it generalises to plants added
later.

### Why the natural keys instead of a generic `id`

Every label uses its real business identifier: `sku`, `partNumber`, `facilityId`,
`code`, `materialId`. It makes the uniqueness constraints meaningful, it makes
the error you get from a bad seed row immediately readable, and it means URLs are
`/parts/PN-MAG-N52H` rather than `/parts/4c7f…`. The cost is the `coalesce` chain
in the search query, which is five lines and worth it.

### What I'd add with more time

- `Contract` between `Supplier` and the OEM, with volume commitments and penalties,
  so "can we actually shift volume" has an answer rather than an assumption.
- Time-versioned edges (`validFrom`/`validTo` on `MADE_AT`), so you could ask what
  the exposure looked like last quarter.
- `Inventory` on parts, which would turn revenue-at-risk from a stated heuristic
  into a real time-to-stockout calculation.

---

## 5. The queries, line by line

### Blast radius — `AFFECTED_PRODUCTS`

```cypher
MATCH (seed:Part)
WHERE seed.partNumber IN $seedPartNumbers
MATCH path = (product:Product)-[:CONTAINS*1..6]->(seed)
WITH product, seed, min(length(path)) AS hops
WITH product,
     collect({partNumber: seed.partNumber, hops: hops}) AS via,
     min(hops) AS nearestHops
RETURN product.sku AS sku, product.name AS name, product.line AS line,
       product.monthlyRevenueUsd AS monthlyRevenueUsd,
       nearestHops, size(via) AS affectedPartCount, via
ORDER BY monthlyRevenueUsd DESC
```

- **Line 1–2**: the seeds are parts the disruption hits directly, computed by a
  separate query. Passing them as a list parameter keeps each statement single-purpose.
- **Line 3**: the traversal. Note the direction — `Product` *contains* `Part`, so
  going from a part up to a product traverses the relationship backwards. The
  planner starts from `seed` because it is bound, and expands in reverse.
- **Line 4**: `min(length(path))` because a part is usually reachable by several
  routes through the same product. First aggregation, grouped by `(product, seed)`.
- **Line 5–7**: second aggregation, grouped by `product` alone, collecting which
  seeds reached it.
- **`size(via)`** is the number of distinct affected parts under that product.

**Why two `WITH` stages?** Because the two aggregations have different grouping
keys. Trying to do it in one would give you the minimum hops across all seeds,
which is not what you want per-seed.

### Direct impact — `FACILITY_DIRECT_PARTS`

```cypher
MATCH (part:Part)-[made:MADE_AT]->(:Facility {facilityId: $facilityId})
OPTIONAL MATCH (part)-[alternateSource:MADE_AT]->(other:Facility)
WHERE other.facilityId <> $facilityId
WITH part, made, sum(alternateSource.sharePct) AS remainingSharePct
RETURN ..., made.sharePct AS lostSharePct, remainingSharePct
```

The `OPTIONAL MATCH` is the whole point. It sums the share held by every *other*
plant that can build the same part. `remainingSharePct = 0` means sole source.
`sum()` over an optional match that found nothing is `0`, not `null`, which is
why there's no `coalesce`.

### Concentration — the flagship

Walked through in the README. The three lines to be able to explain cold:

```cypher
OPTIONAL MATCH (supplier)-[:SUBSIDIARY_OF*1..4]->(ancestor:Supplier)
WHERE NOT (ancestor)-[:SUBSIDIARY_OF]->()
WITH part, facility, supplier, coalesce(ancestor, supplier) AS owner
```

1. Climb the ownership chain, any length up to 4. For a chain A→B→C this matches
   both B and C.
2. Keep only the top — a node with no outgoing `SUBSIDIARY_OF` is a root. This is
   a **pattern predicate**: it tests whether a pattern exists without binding it.
3. A supplier with no parent *is* its own ultimate owner, hence the `coalesce`.

Then `count(DISTINCT owner) = 1` with `count(DISTINCT facility) >= 2` is the
finding. The `regionCount = 1` branch catches the geographic version.

**If they ask why `*1..4` and not `*`:** unbounded is legal but has no upper
bound on the work if the data ever contained a cycle. Four is deeper than any
real ownership chain in this dataset (max 2) with plenty of headroom, and it
gives the planner something to work with. Belt and braces.

### BOM explosion — quantities along paths

```cypher
MATCH path = (:Product {sku: $sku})-[:CONTAINS*1..3]->(part:Part)
WITH part, reduce(q = 1.0, rel IN relationships(path) | q * rel.qtyPerUnit) AS qty,
     length(path) AS level
WITH part, sum(qty) AS qtyPerProduct, min(level) AS level
```

- `relationships(path)` gives the edges in order.
- `reduce` folds them into a running product — this is the *multiply along the
  path* step.
- `sum(qty)` across paths is the *converging routes* step: the magnet reached via
  the speaker, the haptic actuator and the camera is one number, not three rows.
- `min(level)` is the shallowest place the part appears, used for indentation.

**Be ready for:** "why is `q = 1.0` and not `1`?" Because integer arithmetic
would floor the fractional quantities (0.0016 wafers per die). Starting the
accumulator as a float forces float arithmetic throughout.

### Critical path

```cypher
MATCH path = (:Product {sku: $sku})-[:CONTAINS*1..6]->(leaf:Part)
WHERE NOT (leaf)-[:CONTAINS]->()
WITH path, nodes(path)[1..] AS chain
UNWIND chain AS link
MATCH (link)-[made:MADE_AT]->(:Facility)
WITH path, chain, link, min(made.leadTimeDays) AS fastestLeadTimeDays
WITH path, chain, sum(fastestLeadTimeDays) AS cumulativeLeadTimeDays, collect({...}) AS steps
```

- `WHERE NOT (leaf)-[:CONTAINS]->()` — leaf test, another pattern predicate.
- `nodes(path)[1..]` drops the `Product` and keeps the parts.
- `UNWIND` explodes the chain into rows so each link can be looked up.
- First aggregation: per link, the *fastest* plant (`min`) — best case at that step.
- Second aggregation: per path, the sum. Grouping key is `(path, chain)`.

Then `ORDER BY cumulativeLeadTimeDays DESC LIMIT $limit` gives the critical path.

**Why the order gets restored in TypeScript:** `UNWIND` and `collect` do not
guarantee order, so the query also returns `[node IN chain | node.partNumber] AS
chainOrder` — taken from the path itself — and `getCriticalPaths` reorders the
collected steps by it. See `src/lib/queries/product.ts`.

---

## 6. Cypher mechanics they may quiz you on

| Thing | Answer |
| --- | --- |
| `MATCH` vs `OPTIONAL MATCH` | `MATCH` drops the row if the pattern doesn't match; `OPTIONAL MATCH` keeps it with `null`s. It's the left outer join. |
| `MERGE` vs `CREATE` | `MERGE` is match-or-create on the whole pattern. The seed uses `MERGE` for nodes (idempotent reloads) and `MATCH`+`MERGE` for relationships, so a bad reference errors instead of creating an orphan. |
| Why `MERGE` on relationships is risky | `MERGE (a)-[:R]->(b)` where `a` or `b` isn't bound will *create* them. That's why every relationship statement in `seed.ts` matches both endpoints first. |
| `WITH` | Pipes one query part into the next. It's the only place you can aggregate mid-query, and it's how you change the grouping key. |
| Implicit grouping | Any non-aggregate expression in a `WITH`/`RETURN` that also contains an aggregate becomes a grouping key. There is no `GROUP BY`. |
| `length()` vs `size()` | `length()` is for paths (number of relationships). `size()` is for lists and strings. |
| `count(n)` vs `count(DISTINCT n)` | Row count vs distinct-value count. Traversals produce duplicate rows constantly, so `DISTINCT` is usually what you want. |
| `reduce()` | Fold over a list. Used here to multiply quantities and sum revenue. |
| Pattern predicate | `WHERE NOT (n)-[:R]->()` — tests existence without binding. Used for the root test and the leaf test. |
| Why depth can't be a parameter | The planner needs the bound at compile time to pick an expansion strategy, so `[:R*1..$d]` is a syntax error. See `selectByDepth`. |
| Node vs relationship properties | On the node if it's true of the thing; on the relationship if it's true of the *arrangement*. `standardCostUsd` is on `Part`; `unitCostUsd` is on `MADE_AT`, because the same part costs different money at different plants. |
| Constraints and indexes | Uniqueness constraints create a backing index. The seed also adds range indexes on the properties used for lookup and ordering. |
| Direction | Relationships are always directed in storage. `-[:R]-` traverses either way at query time; here every traversal is directed, which is cheaper. |

---

## 7. The driver, Bolt, and CognoDB

**Q: What is CognoDB and why did the Neo4j driver just work?**

CognoDB is a managed graph database that speaks openCypher over the Bolt wire
protocol (5.0–5.4). Bolt is Neo4j's binary protocol, so the official Neo4j
drivers are the client — there is no CognoDB SDK. Point the driver at the
`bolt+s://` URI with the `cognodb` user and it connects. `bolt+s` means Bolt with
TLS and full certificate verification.

**Q: Why a `globalThis` singleton for the driver?**

The driver owns a TCP connection pool and is designed to live for the process.
Two environments break that: `next dev` hot-reloads modules on every edit, so a
module-scoped `let` would leak a pool per reload until the free tier's
200-connection ceiling was hit; and Vercel keeps warm containers between
invocations, where reusing the pool skips the TLS handshake. See
`src/lib/db/driver.ts`.

**Q: Why `maxConnectionPoolSize: 8`?**

The free `c0` allows 200 connections total, and a serverless deployment can have
many containers alive at once. Each one keeps a deliberately small pool rather
than assuming it owns the database.

**Q: Why `executeQuery` instead of sessions?**

`driver.executeQuery` (5.8+) runs the query in a managed transaction, handles
session lifecycle, and retries transient failures automatically. It also takes
`routing: READ`, which lets the server skip write-lock bookkeeping and would
route to a follower in a cluster. Explicit sessions are only worth it when you
need several statements in one transaction — which is why the seed script uses
`executeQuery` per batch but the batches are chunked.

**Q: Why the transaction timeout?**

A runaway traversal on a 0.5 vCPU instance would otherwise hold a connection
until the client gave up. `transactionConfig: { timeout: 20_000 }` makes the
*server* kill it, which frees the connection properly.

**Q: What's the deal with 64-bit integers?**

Bolt integers are 64-bit; JavaScript numbers are IEEE-754 doubles and lose
precision past 2⁵³. The driver returns an `Integer` wrapper rather than silently
corrupting values. `src/lib/db/convert.ts` converts at one boundary: in-range
values become numbers, out-of-range become strings. I deliberately didn't set
`disableLosslessIntegers` globally — that hides the decision and applies it
everywhere including inside nested nodes and paths.

**Q: Why must the API routes run on the Node runtime?**

Bolt is a raw TCP protocol. The Edge runtime has no sockets, so the driver fails
at import. Every route declares `export const runtime = "nodejs"`.

---

## 8. Application architecture

**The layering rule:** Cypher exists only in `src/lib/queries/`. Nothing above
that layer knows a database exists — API routes call typed functions, and React
components receive plain objects with plain numbers.

**Q: Why client-side fetching rather than server components?**

Two reasons, one of them a trade-off I'd own. The brief grades loading, empty and
error states explicitly, and client fetching makes all three real and
demonstrable rather than hidden behind streaming SSR. And the simulator changes
scenario constantly — refetching JSON is much cheaper than re-rendering the route.

The cost is a slower first paint and no SSR for SEO. For an internal analytical
tool neither matters. If this were a public marketing site I'd flip it.

**Q: Why is the scenario in the URL?**

So a specific rupture can be linked, bookmarked and pasted into a report.
`/simulate?kind=facility&id=FAC-YHM-IMN1` is the whole state. That also makes the
API a `GET` — no side effects, result is a pure function of the parameters, so it
is cacheable and shareable.

**Q: Why an in-process cache and not Redis?**

The data changes only when someone runs the seed script. The dashboard alone
issues five queries, two of which traverse the whole BOM. A 60-second TTL memo
per container is the difference between a snappy demo and one that visibly
thinks. Redis would be infrastructure without a problem to solve — a stale read
here is at worst 60 seconds of a dataset that changes once a day.

The cache stores *after* the producer resolves, so a transient database failure
never becomes a minute of cached errors.

**Q: Walk me through the error handling.**

Seven codes in `src/lib/db/errors.ts`, each mapping to one HTTP status and one
thing the UI can say. `toAppError` translates driver errors: `ServiceUnavailable`
and `SessionExpired` become `DB_UNREACHABLE` (503, retryable);
`Neo.ClientError.Security.*` becomes `DB_AUTH`; the rest become `QUERY_FAILED`.
Every route funnels through `handle()`, which serialises the error and logs only
5xx. The client branches on the **code**, never on the message, so "your instance
is asleep" and "no such part" produce genuinely different screens. The masthead
polls `/api/health` every 30 seconds so a paused instance shows as a red dot.

**Q: Why is env validation lazy?**

A Next.js production build imports every server module, and Vercel builds run
without runtime secrets. Eager validation turns a missing variable into a build
failure with an unhelpful stack trace. Lazy validation turns it into a clean 503
that the UI explains, with the exact variable names.

---

## 9. The seed pipeline

**Q: Walk me through it.**

`scripts/lib/dataset.ts` is a pure function — catalogue in, flat row arrays out.
It performs no I/O, which means `npm run seed:check` validates the entire dataset
without a database connection. `scripts/seed.ts` is the only file that talks to
CognoDB.

It: applies 7 constraints and 7 indexes → clears existing data in batches of 1000
→ writes nodes then relationships through `UNWIND $rows` in chunks of 400 → runs
a verification count.

**Q: Why `UNWIND` instead of a statement per row?**

2,634 relationships as 2,634 round trips would take minutes and recompile the
query plan every time. `UNWIND $rows AS row` sends one statement with an array
parameter, so the server caches one plan and reuses it for the whole batch.

**Q: Why batches of 400?**

Peak transaction memory. A 256 MB instance doesn't want 2,600 relationship
creations in one transaction.

**Q: Why validate before writing?**

`MERGE` on a non-existent node quietly creates a blank one. A typo'd part number
would become a nameless `Part` node and the graph would silently lie. Validating
in memory first means a bad reference is an error with the exact row in it.

**Q: What's the cycle check for?**

Every variable-length traversal in the app assumes the BOM is a DAG. On a cyclic
graph they either don't terminate or return nonsense — and the failure would show
up during a demo, not at load time. `assertAcyclicAndMeasureDepth` does a DFS
with a "currently on the path" set; re-entering a node on the path is by
definition a cycle. It returns the deepest chain as a by-product, which is how
the README knows the depth is 4 rather than assuming it.

**Q: Why a seeded PRNG?**

So the dataset is byte-identical on every run. Otherwise the screenshots, the
demo and a reviewer's own run would all disagree. It's `mulberry32` seeded via
FNV-1a over a fixed string — 20 lines, no dependency.

**Q: Why are 300-odd passive components generated rather than written by hand?**

Because that's the real shape. A smartphone BOM is roughly a thousand line items
and most of them are capacitors and resistors. Modelling only the interesting
parts would give a graph whose *structure* is wrong — boards with eight children
instead of a hundred and eighty — and "how many parts does a shutdown touch"
would come out far too optimistic. A third of the capacitor catalogue is pinned
to two plants that are both owned by Meridian Technik, which reproduces the
concentration problem at realistic scale.

---

## 10. The frontend and the diagram

**Q: Why did you hand-write the graph renderer instead of using a library?**

Because the data is genuinely layered. Every node sits an exact number of BOM
levels above the plant that failed, and nothing ever points downward — so vertical
position can carry real information. A force simulation throws that away and
gives you a blob whose layout is different every time, plus a physics loop
running in the reader's browser.

Laying it out as strata — the failure as the fault at the bottom, each level of
assembly as a stratum above, finished goods at the surface — means the picture is
deterministic, readable, and honest about the structure.

**Q: How does the layout work?**

Three passes, in `src/components/strata-diagram.tsx`:

1. **Bucket** nodes by tier, capping each tier at 12 so it stays legible. The API
   already returns direct parts worst-first and products by revenue, so "first N"
   is "most consequential N". Anything dropped is reported in the gutter and the
   tables below are complete.
2. **Order** each tier by the *barycentre* of the nodes it rests on — the mean
   x-position of its children. That's the standard heuristic for reducing edge
   crossings in a layered graph (it's the core of Sugiyama layout). Sweeping
   upward from tier 0 once is enough at this size.
3. **Place**: the widest tier sets the canvas width, narrower tiers are centred.

**Q: Where do the tiers come from?**

The server computes them, in `buildGraph`. `tier(node) = 1 + max(tier(child))`
over its affected children, with the origin at 0. Memoised DFS, safe because the
seed guarantees acyclicity. Products are then forced to the top row so they read
as one layer.

**Q: The animation?**

The fractures draw upward, staggered by tier, so the rupture visibly propagates.
It uses SVG `pathLength="1"`, which normalises any path length to 1 so
`stroke-dasharray: 1; stroke-dashoffset: 1 → 0` animates exactly without
measuring the DOM. It's disabled under `prefers-reduced-motion`.

**Q: How does the theme switch work?**

The theme is a `data-theme` attribute on `<html>` that the CSS keys off. Three
things make it worth a sentence:

1. It is applied by a synchronous script in the document head, before first
   paint. An effect or a provider runs after the browser has already painted, so
   a returning visitor who chose dark would see light flash first.
2. The toggle reads its state with `useSyncExternalStore`, not `useState` in an
   effect. The theme genuinely lives outside React — in the DOM and in
   localStorage — and that hook is built for exactly that case. It also avoids
   the extra render pass, which is why React's lint rules flag the alternative.
3. Each accent colour is defined three times per theme (accent, border, tint)
   rather than derived with opacity modifiers, because the same colour at 25%
   opacity behaves completely differently on paper than on basalt.

**Q: Why those colours?**

The palette is mineral rather than dashboard-neon — basalt ground, bone text,
lichen grey. Three accents, each with exactly one meaning, never decorative:
**magma** is supply that is gone, **copper** is supply that still exists,
**sulphur** is an option that exists but isn't qualified. Once you've seen the
supply bar once you don't need a legend.

**Q: Accessibility?**

Semantic table markup with `scope="col"`; the diagram has a `role="img"` and a
description, and its interactive nodes are keyboard-focusable with Enter/Space
handlers; visible focus rings; `aria-current` on the active nav item; live-region
loading states; reduced motion respected. Colour is never the only signal — the
supply bar always sits next to the percentage.

**Q: What's `useApi` doing that `useState` + `useEffect` wouldn't?**

Loading is *derived*, not stored. It keeps one snapshot tagged with the request
that produced it; anything whose tag doesn't match the current request is by
definition loading. That's one piece of state instead of three, no way for the
flag and the data to disagree, and no `setState` in an effect body — which React's
newer lint rules flag because it causes cascading renders. The abort controller
stops a slow first response from overwriting a fast second one.

---

## 11. Performance, security, and failure

**Q: What's the slowest query and why?**

The part-to-product closure, `PART_PRODUCT_CLOSURE` — about 4 seconds. It is the
only traversal in the app with no bound node to start from: it expands forward
from all eleven products through the entire bill of materials, because the
dashboard needs the answer for every part at once.

Two things follow from that. It lives on its own endpoint (`/api/regions`) so
the dashboard counters paint without waiting for it, and it is cached for 60
seconds.

At real scale I'd precompute it — a nightly job writing a
`Region -[:EXPOSES {revenueAtRisk}]-> Product` edge, turning the traversal into a
lookup. That is the standard graph answer: materialise the expensive traversal
as an edge. It is worth it precisely because this data changes daily and is read
constantly.

**Q: How would this scale to a million parts?**

- The traversal queries are fine — they start from bound nodes and expand locally.
  Graph traversal cost is proportional to the *result* size, not the database size.
- The dashboard aggregates would not be. Those get precomputed.
- `MAX_GRAPH_NODES` and the per-tier cap already keep the diagram bounded.
- Search would move from a `CONTAINS` scan to a text index.
- The bigger question is write throughput on BOM updates, which is where I'd want
  the relational system of record and a projection into the graph.

**Q: Injection?**

Impossible by construction: every statement is a module-level constant and every
value travels as a Bolt parameter. There is no string concatenation anywhere. The
one place that could have been a hole is the user-controlled BOM depth, and that
uses `selectByDepth` — a fixed map of pre-written statements, chosen by a
validated key. A user value picks a statement; it never becomes part of one.

**Q: Secrets?**

`.env*` is git-ignored with `!.env.example` re-included. The password is never
logged — the seed script even redacts the instance id from its connection line.
The driver only ever runs server-side; no credential reaches the browser, which is
also why the API routes exist at all rather than querying from the client.

**Q: What happens if CognoDB is down?**

`verifyConnectivity` fails, `toAppError` maps `ServiceUnavailable` to
`DB_UNREACHABLE`, the route returns a 503 with `retryable: true`, the page renders
an error block with a working "Try again", and the masthead dot goes red. Nothing
throws an unhandled exception and nothing renders a blank screen. You can
demonstrate this by pausing the instance mid-demo — it's worth doing.

**Q: Tests?**

Not in this submission, and I'd rather say so than pretend. What I'd write first,
in order: (1) `buildDataset` is a pure function, so its validation and cycle
detection are trivially unit-testable and that's where the highest-value bugs
would be; (2) `toPlain` against fixtures of every Bolt type; (3) `toAppError`
against real driver error codes; (4) an integration test that seeds a throwaway
instance and asserts each query's row shape. The architecture was built for that —
the pure/impure split in the seed pipeline exists partly for testability.

---

## 12. Four things that broke, and what each taught

**This is your best material.** It is the honest answer to "what was hard",
"walk me through a bug you fixed", and "how do you know it works". Candidates
who can only describe what they built sound like they followed a recipe;
candidates who can describe what broke sound like they built it.

Every one of these was found by running against the live instance, not by
reading the code.

### 12.1 A query that returned `200 OK` and no data

The dashboard's region table was empty in production while every other page
worked. The endpoint returned `200`. Nothing logged an error.

The cause was one line:

```cypher
WITH region, facilities, materials, builtHere + collect(DISTINCT materialPart) AS seeds
```

That combines a grouping key (`builtHere`) and an aggregate (`collect(...)`)
inside a *single expression*. Neo4j accepts it. CognoDB's openCypher engine
evaluates the whole expression to `null` — so `seeds` was null, `UNWIND null`
produced zero rows, every region fell out of the result, and the query
succeeded at returning nothing.

**How I found it:** built the query up stage by stage against the real instance
and printed the row count at each step. Stages A through D returned 5 rows;
stage E returned 0. Then reproduced it in six lines in isolation to confirm the
cause rather than guessing.

**The fix:** aggregate in one projection, concatenate in the next.

```cypher
WITH region, facilities, materials, builtHere, collect(DISTINCT materialPart) AS viaMaterial
WITH region, facilities, materials, builtHere + viaMaterial AS seeds
```

**What it taught:** "openCypher compatible" is not the same as "Neo4j
compatible", and the dangerous incompatibilities are the silent ones. A query
that errors tells you something is wrong; one that returns null does not. The
codebase now keeps aggregates in their own projection as a rule.

*If they ask why you didn't catch it in testing:* fair, and the answer is that
an integration test asserting each query returns a non-empty result set would
have caught it immediately. That is item 4 on the test list in §11 for exactly
this reason.

### 12.2 Traversal direction cost 3×

`(product)-[:CONTAINS*1..6]->(seed)` and `(seed)<-[:CONTAINS*1..6]-(product)`
are semantically identical. They were not equally fast:

| Formulation | Time, 31 seed parts |
| --- | --- |
| product-first | 3,230 ms |
| seed-first | **1,077 ms** |

Written product-first, the planner expanded forward from all eleven products,
which fans out combinatorially through a board with ~200 children, then filtered
to paths ending at a seed. Written seed-first, it starts from an index seek on
`partNumber` and expands backward — where each part has only a handful of
parents. The second number is almost entirely network latency; server time
dropped to about 100 ms.

**What it taught:** in a graph, *start from what you know*. The bound node
should be on the left. Every traversal in the app now does this; the one
exception is the global part-to-product closure, which genuinely has no bound
side, and that is exactly why it is the slowest query and has its own endpoint.

### 12.3 Round trips, not query cost, were the budget

`RETURN 1` takes ~950 ms against this instance. That is pure round-trip latency.

This inverted the whole optimisation strategy: shaving milliseconds off Cypher
was pointless next to reducing how many times the app goes and asks. The
simulator was restructured from five sequential stages into three waves of
concurrent queries, and the dashboard's expensive query moved to its own
endpoint so the counters do not wait for it.

| | Before | After |
| --- | --- | --- |
| Region shock, cold | 7.7 s | **4.5 s** |
| Plant shock, cold | 5.4 s | **3.3 s** |
| Cached | — | **~17 ms** |

**What it taught:** measure before optimising, and measure the right thing. I
wrote `npm run profile` for this — it times every query and flags the slow ones
— because "it feels slow" is not a diagnosis. *Mention the profiling script;
it is a strong signal.*

*If they ask why latency is 950 ms:* the free instance is in a distant region
from where I am. In production you would co-locate the app and the database, and
that number would be single-digit milliseconds — at which point the concurrency
work still helps but matters far less.

### 12.4 A modelling bug the UI exposed

The risk register was showing findings that read "**1 suppliers** · Meridian
Technik AG". A finding about two vendors sharing an owner, with one vendor in
it, is nonsense.

Two separate mistakes:

1. **The data was wrong.** I had modelled Plzen and Wroclaw as two *plants of one
   supplier*. That is not the interesting case — nobody is fooled when a vendor
   lists two of its own addresses. The finding is about two separate vendor
   numbers with separate invoices in separate countries. Wroclaw Passive Line is
   now its own supplier under the same parent.
2. **The query was too loose.** `facilityCount >= 2 AND ownerCount = 1` catches
   any part built at two plants of a single supplier, which is single-vendor
   sourcing, not hidden concentration. Tightened to
   `supplierCount >= 2 AND ownerCount = 1`.

I also added a severity ordering, because a part whose vendors share an owner
*and* a region is strictly worse than one where only one of those is true — you
lose corporate independence and geographic independence together. That change
moved the genuinely interesting findings (the Kumamoto image sensor and camera
module, flagged on both counts) from row 45 to row 1.

**What it taught:** the UI is a test. Rendering "1 suppliers" made a modelling
error visible that reading the Cypher had not. Worth saying out loud — it is an
argument for building the interface early rather than last.

---

## 13. Hard questions, honest answers

**"How much of this did you write versus the AI?"**

Answer directly and without embarrassment. Something like: *"I used an AI
assistant heavily — the brief says that's fine. What's mine is the judgement: the
use case, the data model, the decision to model facilities separately from
suppliers, the concentration query as the thing worth building the app around,
and the choice to lay the diagram out as strata rather than use a force graph. I
can walk you through any line of it."* Then invite them to pick a file.

**Be ready for them to actually pick one.** The three most likely: the
concentration query, `strata-diagram.tsx`, and `dataset.ts`. Read those three
properly.

**"Your revenue-at-risk number is made up."**

Partly, and it says so in the UI. It's a stated heuristic: a product is as broken
as its worst missing part, assuming no inventory buffer and no partial builds.
That's the conservative reading. To make it real you'd need inventory levels and
a build plan, which is why `Inventory` is on my list of things to add. What the
number *is* good for is ranking — the ordering it produces is meaningful even
where the magnitude isn't.

**"Why is the dataset so small?"**

Deliberate. The free `c0` is 0.5 vCPU and 256 MB, and the brief asks for a
dataset that demonstrates the use case clearly. 756 nodes and 2,634 relationships
loads in seconds, keeps the diagrams legible, and exercises every query path. The
queries are written to scale; the data volume is sized for the tier. I can push
it to a few hundred thousand by widening the generated component catalogue if
you'd like to see it.

**"Why not use APOC?"**

`apoc.path.expand` would have made the variable-depth work cleaner, and if I were
on Neo4j I'd probably use it. But APOC is a Neo4j plugin, not part of openCypher,
and I'm on CognoDB. Assuming it exists would be assuming a Neo4j-specific
extension is present on a different engine. The same reasoning kept me off
full-text index procedures and `CALL {}` subqueries — where a portable
formulation costs nothing, I used it.

**"What's the weakest part of this?"**

Pick one and own it. Candidates, in order of how well they reflect on you:

- *No automated tests.* True, and the honest reason is 48 hours. §11 has the plan.
- *The dashboard's region-exposure query doesn't scale.* True, known, and the fix
  is precomputation — which I can describe precisely.
- *Client-side fetching costs first paint.* A deliberate trade for demonstrable
  loading states in an internal tool; I'd flip it for a public page.

**"Show me something you'd do differently."**

The revenue-at-risk heuristic should be a first-class, named, documented model in
its own module with the assumptions as parameters, rather than a comment and a
multiplication in `assemble()`. Right now the assumption is discoverable but not
configurable, and a real user would want to say "assume four weeks of buffer".

**"What did you find hardest?"**

Good honest answer: deciding what *not* to model. The first version had contracts,
inventory, shipments and time-versioned edges. All of them are real, and all of
them would have made the demo worse — the point of the graph is the depth of the
BOM and the ownership chains, and every extra label diluted that. Cutting back to
seven labels was the best decision in the project.

---

## 14. Demo script

Six minutes. Practise it — a fumbled demo undoes a good codebase.

**0:00 — Frame it.** "Faultline answers one question: if this factory stops, what
stops shipping." Point at the connection dot: "that's live — it's querying
CognoDB right now."

**0:30 — The headline.** The overview hero is computed live, not hard-coded.
"That sentence is the top row of a query that ranks every single-source part by
the revenue that transitively sits above it." Click **Take this plant offline**.

**1:15 — The rupture.** Let the animation finish. Read the diagram bottom-up:
"the fault is at the bottom, each stratum is a level of assembly, finished goods
are at the surface. The magnet is made in one plant in Baotou; it's in the
speaker, the haptic actuator and two camera actuators; those are in nine of
eleven products." Hover a node to isolate one chain.

**2:00 — The number.** "$X million a month, Y% of the catalogue. That's a stated
heuristic — no inventory buffer — and the app says so."

**2:30 — The region version.** Switch to **A region** → Inner Mongolia. "This is
the route a purchasing system doesn't have. These parts aren't made here and
their suppliers aren't based here. They just consume neodymium and gallium, and
this region is 84% and 94% of world supply." Point at the disruption history:
"and the export licensing in 2023 actually happened."

**3:30 — The flagship finding.** Go to **Risk register → Concentration**. "These
parts look dual-sourced. Kumamoto Imaging Devices and Zenkai Optics are separate
vendor numbers — and both are subsidiaries of Zenkai Holdings, in the same city.
Nothing in the names tells you that. The query climbs each ownership chain to its
root and compares the roots."

**4:30 — Depth.** **Products → Kestrel Phone X2**. Switch the BOM to full
explosion. "Quantities are multiplied along each path and summed across paths —
that magnet appears via three different routes and this is one honest number."
Then the critical path panel: "longest cumulative lead time, taking the fastest
plant at every step. That's what actually sets the build time."

**5:30 — Recovery.** Click a sole-sourced part → recovery options. "Qualified
versus not qualified is the difference between a purchase order and a six-month
revalidation."

**6:00 — Close.** "Every screen you've seen is a traversal. That's the argument
for the graph."

**If you have a spare minute:** pause the CognoDB instance from the console and
reload. Red dot, clean error, working retry. Very few candidates demo their
failure path.

---

## 15. Glossary

Terms you'll be using; make sure they're second nature.

- **BOM (bill of materials)** — the recursive parts list of a product.
- **Tier-n supplier** — your supplier's supplier's supplier. The whole problem.
- **Sole source / single point of failure** — exactly one plant can make the part.
- **Dual-sourced** — two suppliers can. *Genuinely* dual-sourced means two
  suppliers with different owners in different places.
- **Qualified alternate** — a substitute engineering has already signed off, so
  swapping is a purchasing decision rather than a revalidation programme.
- **Requalification** — the process of approving a new plant for an existing part.
  Weeks to over a year for semiconductors.
- **Lead time** — order to delivery, per manufacturing step.
- **Critical path** — the longest cumulative chain; the one that sets the schedule.
- **OSAT** — outsourced semiconductor assembly and test; the packaging step.
- **Fab** — a wafer fabrication plant.
- **Bolt** — Neo4j's binary wire protocol. `bolt+s` is Bolt over verified TLS.
- **openCypher** — the open specification of the Cypher query language.
- **DAG** — directed acyclic graph. What the BOM must be for the traversals to work.
- **Barycentre heuristic** — ordering a layer by the mean position of its
  neighbours, to reduce edge crossings in a layered graph drawing.
