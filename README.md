# Faultline

**Take a factory or a region offline, and see what stops shipping.**

Faultline is a supply-chain rupture analyser built on a graph database. You pick a
plant — say the only sintered-magnet works in Baotou — and it traces every part
that plant feeds, follows those parts up through however many levels of the bill
of materials it takes, and tells you which finished products stop, how much
monthly revenue that is, and whether anything else in the world can make the
missing part.

It also keeps a standing risk register that answers the question nobody's ERP
answers: *which of our "dual-sourced" parts are only dual-sourced on paper?*

Built for the Wexa AI take-home assignment, on **CognoDB** (openCypher over Bolt)
with the official Neo4j JavaScript driver.

- **Live demo:** https://jitendra-sethia-eight.vercel.app/
- **Screen recording:** _add your recording link here_

If you would rather read than run: [**docs/PROJECT-GUIDE.md**](docs/PROJECT-GUIDE.md)
explains the whole thing from first principles, including what the data means and
why each modelling decision was made.

---

## Contents

- [Why this use case](#why-this-use-case)
- [Why a graph database?](#why-a-graph-database)
- [The data model](#the-data-model)
- [The queries that matter](#the-queries-that-matter)
- [Running it](#running-it)
- [Project structure](#project-structure)
- [What broke against the real instance](#what-broke-against-the-real-instance)
- [Engineering notes](#engineering-notes)
- [About the data](#about-the-data)
- [Screenshots](#screenshots)

---

## Why this use case

Every large disruption of the last fifteen years — the Thai floods, Kumamoto,
the neon collapse, the Spruce Pine quartz mines going under water — followed the
same script. A company knew its direct suppliers perfectly well. It did not know
that four of its products shared a sub-assembly, three levels down, that came
from one building.

That gap is not a reporting problem. It is a *shape* problem. Purchasing systems
are organised around the relationship a company has a contract for: buyer →
supplier → part. The risk lives in the relationships nobody has a contract for:
part → sub-part → sub-sub-part → material → the one valley it comes out of.

Faultline models the second shape, and every screen in it is a traversal.

## Why a graph database?

The honest test is not "could you do this in SQL" — you can do anything in SQL.
It is whether the natural expression of the question survives the translation.
Here are the four questions the app is built around, and what each one costs in
each model.

### 1. The bill of materials has no fixed depth

A phone contains a camera system, which contains a main camera module, which
contains an OIS actuator, which contains a neodymium magnet. A resistor sits one
level down. A silicon wafer sits five. Nothing in the schema declares how deep
any branch goes — the depth is a property of the data, and it changes when an
engineer adds a sub-assembly.

```cypher
MATCH (product:Product)-[:CONTAINS*1..6]->(part:Part)
```

In a relational schema this is a recursive common table expression: an anchor
query, a recursive term, a `UNION ALL`, and a cycle guard you have to write
yourself. It works. But every query that touches the BOM pays that cost again,
the recursion is opaque to the optimiser, and the moment you want to *combine*
it with another condition the CTE has to be materialised and joined.

**The graph does not pay a translation cost, because a variable-length pattern
is a first-class thing rather than a workaround.**

### 2. Quantities multiply along a path, and paths converge

How many of that magnet are in one phone? The camera system has one main camera,
which has one OIS actuator, which has two magnets — so two, along that path. But
the same magnet is also in the speaker (one each, two speakers) and in the haptic
actuator (two). The true answer is the sum over every distinct path, of the
product of the quantities along that path.

```cypher
MATCH path = (:Product {sku: $sku})-[:CONTAINS*1..6]->(part:Part)
WITH part, reduce(q = 1.0, rel IN relationships(path) | q * rel.qtyPerUnit) AS qty
RETURN part.name, sum(qty) AS qtyPerProduct
```

`reduce` walks the relationships of a matched path and folds them. A recursive
CTE has to carry a running product as a column and hope you got the arithmetic
right across the `UNION ALL` boundary; and it cannot distinguish "the same part
reached twice" from "two different parts" without extra bookkeeping.

### 3. Two vendors, one owner — arbitrary-depth chains, compared to each other

This is the query that made a graph the right answer rather than merely a
convenient one.

A part is bought from Plzen Passive Components and Wroclaw Passive Line. Two
vendor numbers, two countries, two invoices. Both are subsidiaries of Meridian
Technik AG. One board decision, one strike, one insolvency, and both sources go
at once. The dataset deliberately contains a worse case: Kumamoto Imaging Devices
and Zenkai Optics share both an owner *and* a city, and neither name hints at the
other.

```cypher
MATCH (part:Part)-[:MADE_AT]->(facility:Facility)-[:OPERATED_BY]->(supplier:Supplier)
OPTIONAL MATCH (supplier)-[:SUBSIDIARY_OF*1..4]->(ancestor:Supplier)
WHERE NOT (ancestor)-[:SUBSIDIARY_OF]->()          // keep only the top of the chain
WITH part, facility, supplier, coalesce(ancestor, supplier) AS owner
MATCH (facility)-[:LOCATED_IN]->(region:Region)
WITH part,
     count(DISTINCT facility) AS facilityCount,
     count(DISTINCT supplier) AS supplierCount,
     count(DISTINCT owner)    AS ownerCount,
     count(DISTINCT region)   AS regionCount
WHERE (supplierCount >= 2 AND ownerCount = 1)   // separate vendors, one owner
   OR (facilityCount >= 2 AND regionCount = 1)  // independent owners, one geography
RETURN part
```

The vendor count in the first branch is doing real work. A part built at two
plants of the *same* supplier was never dual-sourced in the first place, so
flagging it would be noise. The finding is specifically about two vendor numbers
a buyer believes are independent.

Read what that asks for: climb an ownership chain of unknown length, from each of
several starting points, keep only the roots, and then compare the roots *to each
other*. In SQL that is a recursive CTE evaluated per supplier, materialised, then
self-joined and grouped. Here the chain walk, the root test, and the comparison
are three consecutive lines, and they compose with the rest of the query
naturally.

### 4. Two completely different routes end at the same place

A region can reach a product two ways. It can host a plant that builds a part
(`Region ← Facility ← Part`). Or it can supply a raw material that a part
consumes, with the part built on the other side of the world
(`Region ← Material ← Part`). Gallium refined in Inner Mongolia stops a phone
assembled in Vietnam.

Both routes converge on the same `Part` nodes and then take the same path upward.
In a relational schema these are different join trees against different tables,
unioned; the second one usually does not exist at all, because purchasing systems
have no reason to model where a supplier's supplier digs. In the graph they are
two patterns ending on the same node, and the traversal upward is shared.

### Where a relational database would still win

Stated plainly, because "graphs are always better" is not a defensible position:

- **Aggregate reporting over flat facts.** Monthly spend by category by quarter is
  a `GROUP BY`. Cypher can do it; a columnar store does it far better.
- **Transactional integrity across many rows.** Purchase orders, invoices, ledger
  entries — that is what relational databases were built for.
- **Anything that never traverses.** The `Product` list page in this app is a
  table scan with an `ORDER BY`. It gains nothing from being in a graph.

The right architecture for a real company is both: the ERP stays relational, and
a graph like this one is projected from it for the questions above. This project
is the graph half.

---

## The data model

Seven labels, ten relationship types. The whole model fits in one picture because
the interesting complexity is in the *data*, not the schema — `CONTAINS` pointing
at its own label is what generates the depth.

```mermaid
graph TD
    Product["<b>Product</b><br/>sku · name · line · msrpUsd<br/>unitsPerMonth · monthlyRevenueUsd"]
    Part["<b>Part</b><br/>partNumber · name · category<br/>capability · standardCostUsd"]
    Facility["<b>Facility</b><br/>facilityId · name · capabilities<br/>capacityIndex · requalificationWeeks"]
    Supplier["<b>Supplier</b><br/>supplierId · name · financialGrade"]
    Region["<b>Region</b><br/>code · name · country<br/>geopoliticalRisk · naturalHazardRisk"]
    Material["<b>Material</b><br/>materialId · name · materialClass<br/>criticality · substitutability"]
    Disruption["<b>Disruption</b><br/>disruptionId · name · year<br/>severity · downtimeDays"]

    Product -->|"CONTAINS { qtyPerUnit }"| Part
    Part -->|"CONTAINS { qtyPerUnit }<br/><i>recursive, unbounded depth</i>"| Part
    Part -->|"MADE_AT { sharePct, leadTimeDays, unitCostUsd }"| Facility
    Part -->|"REQUIRES { gramsPerUnit }"| Material
    Part -.->|"ALTERNATE_FOR { qualified, costDeltaPct }"| Part
    Facility -->|"OPERATED_BY"| Supplier
    Facility -->|"LOCATED_IN"| Region
    Supplier -->|"SUBSIDIARY_OF<br/><i>recursive, unbounded depth</i>"| Supplier
    Material -->|"SOURCED_FROM { globalSharePct }"| Region
    Disruption -->|"IMPACTED { severity, downtimeDays }"| Region
```

If the diagram does not render, the same thing in text:

```
                    ┌──────────┐
                    │ Product  │
                    └────┬─────┘
                         │ CONTAINS {qtyPerUnit}
                         ▼
                    ┌──────────┐  CONTAINS {qtyPerUnit}
                    │   Part   │ ─────────┐  (self-referential: this is the
                    └──┬────┬──┘ ◄────────┘   arbitrary-depth bill of materials)
          MADE_AT      │    │   REQUIRES {gramsPerUnit}
   {sharePct,          │    └──────────────────────► ┌──────────┐
    leadTimeDays,      ▼                             │ Material │
    unitCostUsd}  ┌──────────┐                       └────┬─────┘
                  │ Facility │                            │ SOURCED_FROM
                  └──┬────┬──┘                            │ {globalSharePct}
       OPERATED_BY   │    │  LOCATED_IN                   │
                     ▼    └───────────► ┌──────────┐ ◄────┘
              ┌──────────┐              │  Region  │ ◄──── IMPACTED ── Disruption
              │ Supplier │ ──┐          └──────────┘
              └──────────┘ ◄─┘ SUBSIDIARY_OF
                               (self-referential: corporate ownership chains)
```

### Two self-referential relationships, and why

Both `Part -[:CONTAINS]-> Part` and `Supplier -[:SUBSIDIARY_OF]-> Supplier` point
a label at itself, and both are where the value is:

| Relationship | Depth in this dataset | What it makes possible |
| --- | --- | --- |
| `CONTAINS` | 4 `Part → Part` levels (5 hops below a `Product`) | Blast radius, BOM explosion, critical path |
| `SUBSIDIARY_OF` | up to 2 levels | Ultimate-owner resolution, the concentration finding |

The BOM depth is **measured at load time, not assumed** — the seed script walks
the graph, asserts it is acyclic, and reports the deepest chain it found. That
matters because a cycle in the BOM would make every variable-length traversal in
the app either hang or return nonsense, and the failure would show up during a
demo rather than at load time.

### Dataset size

| | Count |
| --- | --- |
| Nodes | 757 |
| Relationships | 2,635 |
| Regions | 38 |
| Materials | 24 |
| Suppliers | 50 (7 corporate groups, 19 subsidiary links) |
| Facilities | 58 |
| Parts | 559 |
| Products | 11 |
| Historical disruptions | 17 |

Deliberately bounded. The free CognoDB `c0` instance is a burstable 0.5 vCPU with
256 MB of RAM, and the brief asks for a dataset that demonstrates the use case
clearly rather than the largest one that fits. Every query here is written to
scale; the data volume is sized so a reviewer can load it in seconds and so the
diagrams stay legible.

---

## The queries that matter

Every query the application runs is exported to [`cypher/`](./cypher) by
`npm run cypher:export`, generated **from the same constants the app executes**,
so the documentation cannot drift from the code. The four worth reading first:

### Blast radius — the multi-hop traversal

[`cypher/03-simulation.cypher`](./cypher/03-simulation.cypher) · `AFFECTED_PRODUCTS`

```cypher
MATCH (seed:Part)
WHERE seed.partNumber IN $seedPartNumbers
MATCH path = (product:Product)-[:CONTAINS*1..6]->(seed)
WITH product, seed, min(length(path)) AS hops
WITH product, collect({partNumber: seed.partNumber, hops: hops}) AS via, min(hops) AS nearestHops
RETURN product.sku, product.name, product.monthlyRevenueUsd, nearestHops, size(via) AS affectedPartCount, via
ORDER BY product.monthlyRevenueUsd DESC
```

`min(length(path))` is there because a part is usually reachable by several
routes through the same product, and the honest answer to "how far down is this"
is the shortest one.

### Concentration — the query SQL finds worst

[`cypher/02-risk-register.cypher`](./cypher/02-risk-register.cypher) · `CONCENTRATION`

Explained in full [above](#3-two-vendors-one-owner--arbitrary-depth-chains-compared-to-each-other).

### BOM explosion — quantities multiplied along paths

[`src/lib/queries/product.ts`](./src/lib/queries/product.ts) · `BOM_QUERIES`

Explained in full [above](#2-quantities-multiply-along-a-path-and-paths-converge).

### Critical path — accumulating cost along an unbounded chain

[`cypher/05-product.cypher`](./cypher/05-product.cypher) · `CRITICAL_PATH`

```cypher
MATCH path = (:Product {sku: $sku})-[:CONTAINS*1..6]->(leaf:Part)
WHERE NOT (leaf)-[:CONTAINS]->()
WITH path, nodes(path)[1..] AS chain
UNWIND chain AS link
MATCH (link)-[made:MADE_AT]->(:Facility)
WITH path, chain, link, min(made.leadTimeDays) AS fastestLeadTimeDays
WITH path, chain, sum(fastestLeadTimeDays) AS cumulativeLeadTimeDays, collect({...}) AS steps
RETURN cumulativeLeadTimeDays, [node IN chain | node.partNumber] AS chainOrder, steps
ORDER BY cumulativeLeadTimeDays DESC
LIMIT $limit
```

For every route from the product down to a part nothing else feeds, sum the
manufacturing lead time at each link, taking the *fastest* plant available at
that step. The longest such sum is how long it takes to build the product from
raw materials, and shortening anything off that chain changes nothing. The chain
has no fixed length, the cost accumulates along it, and picking the fastest plant
per link is an aggregate evaluated *inside* the traversal.

### On parameters

There is no string-concatenated Cypher anywhere in this repository. Every
statement is a constant and every value travels as a Bolt parameter. The one
place that needs care is the depth bound of a variable-length pattern, which
Cypher requires to be a literal — the planner needs it at compile time, so
`[:CONTAINS*1..$depth]` is a syntax error rather than a parameter.

Where depth is user-controllable (the BOM explorer's level selector), the safe
technique is **selection, not interpolation**: `selectByDepth` in
[`src/lib/db/query.ts`](./src/lib/db/query.ts) holds a fixed map of pre-written
statements and picks one after validating the key. A user-supplied value chooses
a statement; it never becomes part of one.

---

## Running it

### 1. Create a CognoDB instance

1. Sign up at **[console.cognodb.com/signup](https://console.cognodb.com/signup)** — the free tier needs no card.
2. Create a free **`c0`** instance and pick a region. It provisions in under a minute.
3. Copy the connection details. **The password is shown exactly once** — save it immediately.
   You will have a URI of the form `bolt+s://<instance-id>.databases.cognodb.cloud`
   and the user `cognodb`.

### 2. Configure and install

```bash
git clone <this-repo>
cd faultline
npm install
cp .env.example .env.local
```

Then edit `.env.local`:

```dotenv
COGNODB_URI=bolt+s://your-instance-id.databases.cognodb.cloud
COGNODB_USER=cognodb
COGNODB_PASSWORD=your-generated-password
COGNODB_DATABASE=neo4j
```

`.env.local` is git-ignored. No credential is committed anywhere in this
repository, and the seed script redacts the instance id before logging it.

### 3. Load the data

```bash
npm run seed
```

This applies 7 uniqueness constraints and 7 indexes, clears any existing data in
bounded batches, and writes 757 nodes and 2,635 relationships through
`UNWIND $rows` in chunks of 400. It finishes with a verification query and prints
what the database actually contains.

You can check the dataset without touching a database at all:

```bash
npm run seed:check     # builds and validates the dataset, opens no connection
npm run seed -- --keep # load without clearing first
```

### 4. Run

```bash
npm run dev            # http://localhost:3000
```

### Other commands

| Command | What it does |
| --- | --- |
| `npm run build` | Production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run cypher:export` | Regenerate `cypher/` from the query constants |
| `npm run profile` | Time every query against your instance, flagging slow ones |
| `npm run screenshots` | Regenerate `docs/screenshots/` (needs `npm run dev` running) |

### Deploying to Vercel

Import the repository, then add `COGNODB_URI`, `COGNODB_USER`,
`COGNODB_PASSWORD` and `COGNODB_DATABASE` as environment variables. No other
configuration is needed — every API route already declares
`export const runtime = "nodejs"`, because Bolt is a TCP protocol and the Edge
runtime has no raw sockets.

---

## Project structure

```
faultline/
├── cypher/                      Generated. Every query the app runs, documented.
├── docs/
│   ├── PROJECT-GUIDE.md         The whole project explained in plain language
│   ├── INTERVIEW.md             Design decisions, defended
│   └── screenshots/
├── scripts/
│   ├── data/                    The hand-written catalogue
│   │   ├── regions.ts           38 manufacturing and mining regions with risk scores
│   │   ├── materials.ts         24 raw materials and where world supply comes from
│   │   ├── suppliers.ts         49 suppliers, 7 corporate groups, 58 plants
│   │   ├── catalog.ts           Products and the recursive bill of materials
│   │   ├── passives.ts          Generated passive components (a real BOM is mostly these)
│   │   └── disruptions.ts       17 historical events
│   ├── lib/
│   │   ├── rng.ts               Seeded PRNG - the dataset is byte-identical every run
│   │   └── dataset.ts           Pure function: catalogue -> row arrays, with validation
│   ├── seed.ts                  The only file here that touches the database
│   ├── export-cypher.ts         Generates cypher/ from the query constants
│   ├── profile.ts               Times every query against the live instance
│   └── screenshots.ts           Regenerates the README screenshots
└── src/
    ├── app/
    │   ├── api/                 Route handlers - one concern each
    │   ├── page.tsx             Overview
    │   ├── simulate/            The rupture simulator
    │   ├── risks/               The standing risk register
    │   ├── products/            Catalogue and the BOM explorer
    │   └── parts/               Part detail and recovery options
    ├── components/
    │   ├── strata-diagram.tsx   The layered graph renderer
    │   ├── masthead.tsx         Navigation, search, live connection status
    │   └── ui.tsx               Shared primitives
    └── lib/
        ├── env.ts               Zod-validated configuration, lazily
        ├── cache.ts             Small TTL memo in front of the free-tier instance
        ├── api.ts               One place where results and failures become HTTP
        ├── db/
        │   ├── driver.ts        Driver singleton, pool sized for serverless
        │   ├── query.ts         Read/write helpers, parameters only
        │   ├── convert.ts       Bolt types -> plain JSON (64-bit integers, paths)
        │   └── errors.ts        The closed set of failures the UI can render
        ├── queries/             All Cypher lives here, as constants
        └── domain/types.ts      What the API returns
```

The rule the layout follows: **Cypher only exists in `src/lib/queries/`, and
nothing above that layer knows the database exists.** A React component receives
plain objects with plain numbers.

---

## What broke against the real instance

Three things worked locally in theory and did not survive contact with a live
CognoDB instance. They are worth reading because each one changed the code.

### 1. A portability bug that returned 200 and no data

The original region-exposure query combined a grouping key and an aggregate
inside a single expression:

```cypher
WITH region, facilities, materials, builtHere + collect(DISTINCT materialPart) AS seeds
```

Neo4j accepts this. CognoDB's engine evaluates it to `null`, so `seeds` was
null, `UNWIND null` produced no rows, every region fell out, and the endpoint
returned a cheerful `200` with an empty list. No error anywhere.

Splitting the aggregation and the concatenation into separate projections fixes
it, and reads better:

```cypher
WITH region, facilities, materials, builtHere, collect(DISTINCT materialPart) AS viaMaterial
WITH region, facilities, materials, builtHere + viaMaterial AS seeds
```

The general rule this taught: **keep aggregates in their own projection.** The
codebase now follows it everywhere.

### 2. Traversal direction mattered by 3×

`(product)-[:CONTAINS*1..6]->(seed)` and `(seed)<-[:CONTAINS*1..6]-(product)`
are the same query. Against the real instance they were not the same speed.
Written product-first, the planner expanded forward from all eleven products,
which fans out combinatorially through a board with two hundred children:

| Formulation | Time (31 seed parts) |
| --- | --- |
| `(product:Product)-[:CONTAINS*1..6]->(seed)` | 3,230 ms |
| `(seed)<-[:CONTAINS*1..6]-(product:Product)` | **1,077 ms** |

The second number is essentially all network latency — the server work dropped
to about 100 ms. Every traversal in the app now starts from the node the caller
named. The one deliberate exception is the global part-to-product closure, which
has no bound side, and it is why that query has its own endpoint.

`npm run profile` times every query against your instance and prints the slow
ones.

### 3. Round trips are the budget, not query cost

`RETURN 1` takes about 950 ms against this instance. That is pure round-trip
latency, and it dwarfs almost every query in the application. Optimising Cypher
further would have been the wrong lever entirely; the fix was to reduce the
*number* of times we ask.

The simulator was restructured into three waves of concurrent queries instead of
five sequential stages, and the dashboard's expensive query was moved off
`/api/overview` onto its own endpoint so the headline counters do not wait for
it. Measured, end to end:

| | Before | After |
| --- | --- | --- |
| Region shock (cold) | 7.7 s | **4.5 s** |
| Plant shock (cold) | 5.4 s | **3.3 s** |
| Any endpoint (cached) | — | **~17 ms** |

If you are demoing this, click through the pages once first. Everything is
cached for 30–60 seconds after the first hit.

## Engineering notes

Things a reviewer might otherwise have to ask about.

**Configuration is validated lazily, not at import.** A Next.js production build
imports every server module, and builds run without runtime secrets. Validating
eagerly turns a missing variable into a build failure with an unhelpful stack
trace; validating lazily turns it into a clean 503 that the UI explains.

**64-bit integers are converted explicitly.** Bolt integers are 64-bit and
JavaScript numbers lose precision past 2⁵³, so the driver returns an `Integer`
wrapper. `src/lib/db/convert.ts` converts at one boundary: safe values become
numbers, anything outside the safe range becomes a string, so no digit is ever
silently lost. Doing it here rather than setting `disableLosslessIntegers`
globally keeps the decision visible and applies it to values nested inside nodes
and paths too.

**The driver is a `globalThis` singleton.** `next dev` hot-reloads modules on
every edit, and a module-scoped `let` would leak a connection pool per reload
until the free tier's 200-connection ceiling was hit. On Vercel the same
singleton lets a warm container skip the TLS handshake between invocations. The
pool is capped at 8 per container, because a serverless deployment does not own
the database.

**Failures are a closed set.** Seven error codes, each mapping to one HTTP status
and one thing the UI can say. The client branches on the code, never on a message
string, so "your instance is asleep" and "no such part" produce genuinely
different screens. The masthead polls `/api/health` so a paused instance shows up
as a red dot rather than as a stack trace.

**Everything is cached for 30–300 seconds.** The data changes only when someone
runs the seed script, and the dashboard alone issues five queries, two of which
traverse the whole bill of materials. A small in-process TTL memo is the
difference between a snappy demo and one that visibly thinks. Deliberately not
Redis — that would be infrastructure without a problem to solve.

**Loading state is derived, not stored.** `useApi` keeps one snapshot tagged with
the request that produced it; anything whose tag does not match the current
request is by definition still loading. One piece of state, no way for the flag
and the data to disagree, and no `setState` in an effect body.

**The seed script validates before it writes.** Every part reference, facility
id, material id and region code is resolved in memory first, and the BOM is
proved acyclic, before a single statement reaches CognoDB. `MERGE` on a
non-existent node quietly creates a blank one, so a bad reference would otherwise
become a graph that lies rather than an error.

**The dataset is deterministic.** Every random-looking decision comes from a
seeded PRNG, so re-running the seed produces byte-identical data. Screenshots,
the demo, and a reviewer's own run all agree.

**No vendor-specific procedures.** Search is a scan with `CONTAINS` rather than
`db.index.fulltext.queryNodes`, and the dashboard uses chained aggregations
rather than `CALL {}` subqueries. The app is talking to CognoDB's openCypher
engine, not to Neo4j, so where a portable formulation costs nothing it is used.
At a few hundred nodes the scan is well under a millisecond; at millions the
right answer would be a text index, not a bigger scan.

### On the design

The blast-radius diagram is a hand-written SVG rather than a force-directed
graph library, because the data is genuinely layered: every node sits an exact
number of BOM levels above the plant that failed, and nothing ever points
downward. Laying it out as strata — the failure as the fault at the bottom,
each level of assembly as a stratum above it, finished goods at the surface —
means vertical position carries real information, the picture is identical every
time it loads, and there is no physics loop running in the reader's browser.
Layout is three passes: bucket by tier, order each tier by the barycentre of what
it rests on to reduce edge crossings, then place. Connections are drawn as
angular fractures rather than smooth curves, because that is what a crack
propagating through rock does.

The palette is drawn from rock and mineral rather than dashboard neon —
limestone in the light theme, wet basalt in the dark one. The three accent
colours each carry exactly one meaning and are never decorative: **magma** is
supply that is gone, **copper** is supply that still exists, **sulphur** is an
option that exists but is not qualified.

Each accent is defined three times per theme — the accent itself, a border tone,
and a fill tint — rather than being derived with opacity modifiers. A single
colour at 25% opacity behaves completely differently on paper than on basalt, so
the themes mix their own tints instead of sharing one. The theme is applied by a
synchronous script in the document head, before first paint, so a returning
visitor who chose dark never sees the page flash light first.

---

## About the data

**Supplier, plant and product names are fictional.** They are shaped like real
ones because the point of the dataset is the *structure* — holding companies
quietly owning plants a buyer files under separate vendor numbers — but no real
company is named, and no risk score is attributed to a real business.

**Regions, raw materials, world supply shares and historical disruptions are
modelled on real ones.** The rare-earth concentration in Inner Mongolia, the
high-purity quartz in Spruce Pine, the neon supply out of Odesa, the 2011 Thai
floods and the 2016 Kumamoto earthquakes are all real. The exact percentages are
illustrative and are not sourced from a live risk feed.

**Revenue-at-risk is a stated heuristic, not a forecast.** A product is treated
as being as broken as its worst missing part: if any part beneath it loses 100%
of supply, all of that product's revenue is exposed; if the worst gap is 40%,
40% is. That assumes no inventory buffer and no partial-build strategy, which is
the conservative reading and is stated as such in the UI.

---

## Screenshots

Generated with `npm run screenshots` (Playwright, fixed viewport) so they can be
regenerated after a UI change rather than re-taken by hand.

### Overview — the headline finding, computed live

Not a hard-coded headline: it is the top row of a query that ranks every
single-source part by the revenue that transitively sits above it.

![Overview](docs/screenshots/overview.png)

### Simulator — a rupture propagating up through the strata

The fault is at the bottom, each stratum is a level of assembly, finished goods
are at the surface. One magnet plant in Baotou reaches all eleven products.

![Simulator](docs/screenshots/simulate.png)

### Simulator — a region shock, including the materials route

Inner Mongolia hits parts that are not built there and whose suppliers are not
based there. They simply consume neodymium and gallium.

![Region shock](docs/screenshots/simulate-region.png)

### Risk register — concentration findings

Ordered by severity: sharing an owner *and* a region is worse than either alone.

![Risk register](docs/screenshots/risks.png)

### Product — bill-of-materials explosion and critical path

![Product](docs/screenshots/product.png)

### Part — sources, ultimate ownership, and recovery options

![Part](docs/screenshots/part.png)

### Both themes

Light is the default. Dark is one click away in the masthead and is remembered
across visits. The same scenario as above, in dark:

![Region shock, dark theme](docs/screenshots/simulate-region-dark.png)
