# Faultline, explained from scratch

This file explains the whole project in plain language. It assumes you know
nothing about supply chains or graph databases and builds up from there. It is
not a list of interview questions — it is the understanding you need so you can
answer *any* question, including ones nobody predicted.

Read it in order the first time. After that, use the contents to jump around.

---

## Contents

1. [What this project is, in one page](#1-what-this-project-is-in-one-page)
2. [The real-world problem](#2-the-real-world-problem)
3. [Words you need](#3-words-you-need)
4. [What a graph database is](#4-what-a-graph-database-is)
5. [Why this problem needs one](#5-why-this-problem-needs-one)
6. [The data: what is in it and where it came from](#6-the-data-what-is-in-it-and-where-it-came-from)
7. [The model: the seven things and how they connect](#7-the-model-the-seven-things-and-how-they-connect)
8. [The three stories the data tells](#8-the-three-stories-the-data-tells)
9. [Every screen, and what it is for](#9-every-screen-and-what-it-is-for)
10. [Every question the app answers, and how](#10-every-question-the-app-answers-and-how)
11. [How the software is put together](#11-how-the-software-is-put-together)
12. [How the data gets into the database](#12-how-the-data-gets-into-the-database)
13. [What happens when things go wrong](#13-what-happens-when-things-go-wrong)
14. [What broke while building it](#14-what-broke-while-building-it)
15. [Why it looks the way it does](#15-why-it-looks-the-way-it-does)
16. [What it does not do](#16-what-it-does-not-do)
17. [Numbers worth remembering](#17-numbers-worth-remembering)

---

## 1. What this project is, in one page

**Faultline is a tool that answers one question: if this factory stops working,
what products stop being made?**

You pick a factory from a dropdown. The app shows you:

- which parts that factory makes,
- which bigger parts those parts go into,
- which bigger parts *those* go into, and so on,
- until it reaches finished products a customer would buy,
- and how much monthly revenue those products represent.

It also does the same thing for a whole region — "what if there is an earthquake
in this part of Japan" — and that version is cleverer, because a region can hurt
you two different ways: it can host factories, *and* it can be where a raw
material comes out of the ground.

Alongside that, it keeps a permanent list of two kinds of danger:

1. **Single points of failure** — parts that exactly one factory in the world can
   make.
2. **Fake dual-sourcing** — parts you buy from two different suppliers, where
   both suppliers turn out to be owned by the same parent company. You think you
   have a backup. You do not.

The whole thing is a website. The data lives in a graph database called CognoDB.

---

## 2. The real-world problem

### How a product is actually made

Think about a smartphone. It is not manufactured in one place from raw
ingredients. It is assembled from big pieces, and each big piece was itself
assembled from smaller pieces.

A phone contains a **camera system**.
The camera system contains a **main camera module**.
The main camera module contains an **image stabilisation actuator** (the little
motor that steadies the lens).
That actuator contains **two neodymium magnets**.
Those magnets are made from **neodymium**, a metal that is refined almost
entirely in one region of China.

That is five levels down. Nobody at the phone company signs a contract with the
magnet factory. They sign a contract with the camera-system supplier. The magnet
factory is their supplier's supplier's supplier.

This chain is called a **bill of materials** — usually shortened to **BOM**. It
is just the recipe: what goes into what, and how many.

### Why this causes disasters

Companies know their *direct* suppliers very well. They have contracts, quality
audits, payment terms. What they typically do not know is what sits three or four
levels below that.

So this keeps happening:

- **2011, Thailand.** Floods submerged industrial estates north of Bangkok.
  Companies worldwide discovered they all depended on the same few plants for
  hard-drive components. Shortages lasted a year.
- **2016, Kumamoto, Japan.** Two big earthquakes days apart. Image-sensor
  production stopped. Phone makers who had never heard of the affected plants
  found out they could not build cameras.
- **2022, Ukraine.** Roughly half the world's semiconductor-grade neon gas came
  from air-separation plants in Odesa. Chip factories everywhere needed it. Very
  few of them knew that.
- **2024, Spruce Pine, North Carolina.** A hurricane flooded the mines that
  supply about 90% of the world's high-purity quartz. That quartz is used to make
  the crucibles that melt silicon for every semiconductor wafer on earth. One
  small Appalachian town.

Every one of these was the same story: a shared dependency, several levels down,
that nobody had mapped.

### Why this is a shape problem, not a paperwork problem

The reason it keeps happening is not laziness. It is that the systems companies
use are organised around **the relationship they have a contract for**:

> buyer → supplier → part

The risk lives in the relationships **nobody has a contract for**:

> part → sub-part → sub-sub-part → raw material → the one valley it comes from

Those are different shapes. A system built for the first shape cannot easily
answer questions about the second. Faultline models the second shape. That is the
entire point of the project.

---

## 3. Words you need

Learn these. They come up constantly.

| Word | What it means |
| --- | --- |
| **Bill of materials (BOM)** | The recipe for a product: what parts go into it, and how many of each. Recursive, because parts have their own recipes. |
| **Part** | Anything that goes into something else. A whole camera module is a part. So is a single resistor. |
| **Assembly / sub-assembly** | A part made of other parts. A camera module is a sub-assembly. |
| **Leaf part** | A part nothing else goes into. The bottom of a branch. |
| **Facility / plant** | A physical factory building in a specific place. |
| **Supplier / vendor** | A *company* you buy from. Different from a plant: one supplier can run five plants in five countries. |
| **Tier-1 / tier-2 / tier-3 supplier** | Your supplier, their supplier, their supplier's supplier. "Tier-3 exposure" is the thing nobody has. |
| **Sole source / single point of failure** | Only one plant in the world makes this part. If it stops, you stop. |
| **Dual-sourced** | Two suppliers can make it. Supposed to be safe. |
| **Qualified alternate** | A substitute part that engineering has already tested and approved. You can switch to it with a purchase order. |
| **Unqualified alternate** | A substitute that *might* work but has not been approved. Switching means months of testing. This distinction is enormous in practice. |
| **Requalification** | Approving a *new plant* to make an existing part. Takes 10 weeks for a simple part, over a year for a semiconductor. |
| **Lead time** | How long from placing an order to receiving the goods, for one manufacturing step. |
| **Critical path** | Add up the lead times along the longest chain. That total is how long it takes to build the product from scratch. Speeding up anything *not* on this chain changes nothing. |
| **Share (of supply)** | If a part is made 60% at one plant and 40% at another, those are the shares. Losing the 60% plant does not stop you completely — it halves-ish your output. |
| **Blast radius** | Everything affected when one thing fails. |
| **Ultimate owner / parent company** | Follow the ownership chain up to the top. Company A owns B, B owns C — the ultimate owner of C is A. |
| **SKU** | Stock keeping unit. A product's ID code. |
| **Fab** | A semiconductor fabrication plant, where silicon chips are made. |
| **OSAT** | Outsourced semiconductor assembly and test. The factory that packages a bare chip into something you can solder. |
| **MLCC** | Multi-layer ceramic capacitor. A tiny electrical component. A phone has hundreds of them. They matter here because they are bought in bulk from few suppliers. |

---

## 4. What a graph database is

### The idea

A **normal database** (a *relational* database, like MySQL or PostgreSQL) stores
data in tables — like spreadsheets. Rows and columns. To connect two tables you
do a **join**: "match every row in this table to rows in that table where the IDs
line up."

A **graph database** stores data as **things** and **connections between things**.

- The things are called **nodes**. Here: a Product, a Part, a Facility, a Region.
- The connections are called **relationships** (or edges). Here: CONTAINS,
  MADE_AT, LOCATED_IN.
- Both nodes and relationships can carry **properties** — extra facts. A Part has
  a name and a cost. A MADE_AT relationship has a share percentage and a lead
  time.

The key difference: in a relational database, connections are *computed* every
time you ask, by matching values. In a graph database, connections are *stored
directly*, like a physical link you can walk along.

### The everyday analogy

A relational database is a phone book. To find out who knows whom, you have to
cross-reference lists.

A graph database is a map with roads drawn on it. To find out what connects to
what, you follow the roads.

If your question is "give me everyone whose surname starts with S", the phone book
wins easily. If your question is "how do I get from here to there, and what is on
the way", the map wins — and it keeps winning harder the longer the route is.

### The language: Cypher

You query a graph database with a language called **Cypher**. It is designed to
look like ASCII art of the thing you are describing.

```
(a)-[:KNOWS]->(b)
```

That reads: node `a` has a KNOWS relationship pointing to node `b`. Round
brackets are nodes, square brackets are relationships, arrows are direction.

A real one from this project:

```
(part)-[:MADE_AT]->(facility)
```

"This part is made at this facility."

Chain them together and you have described a route:

```
(part)-[:MADE_AT]->(facility)-[:LOCATED_IN]->(region)
```

"This part is made at this facility, which is located in this region."

### The one piece of Cypher that matters most here

```
(product)-[:CONTAINS*1..6]->(part)
```

The `*1..6` means **"follow the CONTAINS relationship between one and six times,
however many it takes."**

This is called a **variable-length traversal**, and it is the single most
important thing in the project. It says: *find me every part inside this product,
no matter how deeply buried.* You do not have to know in advance whether a part
is one level down or five. You just ask.

Everything Faultline does is built on that one capability.

### CognoDB specifically

CognoDB is the graph database the assignment required. Two useful facts:

1. It speaks **openCypher** — the open standard version of the Cypher language.
2. It speaks **Bolt** — the network protocol Neo4j uses.

Because of point 2, you connect to it using the **official Neo4j driver**. There
is no special CognoDB library to learn. You point the standard Neo4j client at a
CognoDB address and it works.

(A **driver** is just the piece of software that lets your app talk to the
database. A **protocol** is the agreed format for that conversation.)

---

## 5. Why this problem needs one

The assignment asks for this argument explicitly, so it is worth understanding
properly rather than memorising. There are four reasons, and they get stronger as
you go down.

### Reason 1: nobody knows how deep the recipe goes

A resistor sits one level below the phone. A silicon wafer sits five levels
below. Nothing in the design says how deep any branch goes — it depends entirely
on what the engineers built, and it changes whenever they add a sub-assembly.

In a graph, that is `*1..6` — one expression, done.

In a relational database it is a **recursive common table expression** (recursive
CTE). Without the jargon: you write a query that calls itself repeatedly, once
per level, and you have to write your own safety check to stop it looping
forever. It works, but it is several times more code, it has to be rewritten into
every query that touches the recipe, and the database's optimiser cannot see
inside it to make it fast.

### Reason 2: quantities multiply along the chain, and chains merge

How many magnets are in one phone?

Follow one route: the phone has 1 camera system → which has 1 main camera → which
has 1 stabilisation actuator → which has 2 magnets. So 2 along that route.

But the same magnet is also in the speakers (1 each, 2 speakers) and in the
haptic buzzer (2 more). The true answer is **the sum, across every route, of the
product of the quantities along that route.**

Two separate pieces of arithmetic:
- **Multiply** as you go down a route (1 × 1 × 1 × 2 = 2).
- **Add** across the different routes (2 + 2 + 2 = 6).

Cypher has a built-in called `reduce` that walks along a route and multiplies as
it goes, and then `sum` adds across routes. Two lines.

A recursive CTE has to carry a running total as an extra column and hope you got
the arithmetic right, and it struggles to tell "the same part reached twice" from
"two different parts".

### Reason 3: comparing the tops of several ownership chains (the strongest)

This is the argument to lead with.

You buy a capacitor from **Plzen Passive Components** in Czechia and from
**Wroclaw Passive Line** in Poland. Two suppliers. Two countries. Two invoices.
Two vendor numbers in your system. Your dashboard says "dual-sourced". 

Both are subsidiaries of **Meridian Technik AG**.

One board decision, one insolvency, one strike, and both of your sources vanish
at the same moment. You were never dual-sourced.

To find this you must:

1. Start at each supplier.
2. Climb the ownership chain upwards — but you do not know how many steps it
   takes, because company structures vary.
3. Stop when you reach the top (a company nobody owns).
4. Then **compare the tops of the different chains to each other** and see if
   they are the same company.

Step 2 is a variable-length traversal. Step 4 is comparing the results of several
of those traversals against one another. In a relational database that is a
recursive CTE run separately for each supplier, saved to a temporary table, then
joined back against itself. In Cypher it is three consecutive lines that sit
naturally inside a bigger query.

And note the detail that makes it a genuinely hard problem: **the names give no
hint.** In this dataset, "Kumamoto Imaging Devices" and "Zenkai Optics" are both
owned by "Zenkai Holdings". If you tried to catch this by looking for similar
company names in a spreadsheet, you would miss it completely.

### Reason 4: two totally different routes arrive at the same place

A region can hurt you in two ways:

- **Route A:** it hosts factories that make your parts.
  `Region ← Facility ← Part`
- **Route B:** it supplies a raw material your parts consume, even though the
  part is manufactured on the other side of the world.
  `Region ← Material ← Part`

Route B is the one purchasing systems almost never model, because there is no
contract behind it. Gallium refined in Inner Mongolia stops a phone assembled in
Vietnam.

Both routes end up at the same Part nodes, and from there the journey upward to
finished products is identical. In a graph they are two patterns that meet at the
same node and share everything after. In a relational schema they are two
different sets of joins that you have to union together — and the second set
usually does not exist at all.

### Where a graph database is the *wrong* choice

**Say this yourself, before anyone asks.** Claiming one technology is always
better is the fastest way to look inexperienced.

- **Adding up numbers across lots of flat records.** "Total spend by category by
  quarter." That is what relational and columnar databases are built for, and
  they will beat a graph database badly.
- **Money and transactions.** Purchase orders, invoices, payments, accounting
  ledgers. Relational databases were invented for exactly this and are far safer
  at it.
- **Anything that never follows a connection.** The product list page in this
  very app is just "show me all products, sorted". It gains nothing at all from
  being in a graph.

**The honest answer for a real company is: use both.** Keep the ERP and the
finance system relational. Copy the connection-shaped data into a graph for the
questions above. This project is the graph half of that architecture.

### If someone pushes back: "why not just precompute a lookup table?"

They might suggest a **closure table** — precompute every (ancestor, descendant,
how-many-levels-apart) combination and store it, so lookups become instant.

That is a genuinely reasonable idea, and the right answer is to agree it has
merit and then give three caveats:

1. It can explode in size, and it must be rebuilt every time the recipe changes.
2. It tells you *what* is connected but loses the *route*, so the
   multiply-quantities-along-the-path and add-up-lead-times questions still need
   the real structure.
3. It is a graph, flattened out and maintained by hand. That is an argument for
   using a graph database, not against one.

---

## 6. The data: what is in it and where it came from

### What is invented and what is real

**This distinction matters. Be crisp about it.**

**Invented:** every company name, every factory name, every product name. There
is no such company as Zenkai Holdings and no such phone as the Kestrel Phone X2.

**Why invented:** the dataset attaches risk scores and credit grades to
companies. Doing that to real, named businesses would mean publishing made-up
claims about real organisations. So the names are fictional but *shaped* like
real ones, because what matters is the structure, not the branding.

**Real:** the regions, the raw materials, the world supply shares, and all
seventeen historical disruptions. Inner Mongolia really does refine most of the
world's neodymium. Spruce Pine really is where the high-purity quartz comes from.
The Kumamoto earthquakes really happened.

**A stated estimate:** the "revenue at risk" figure. See §10.

This is written in the README and on the app's own front page. Volunteering it
signals care.

### How big it is

| | Count |
| --- | --- |
| Nodes (things) | 757 |
| Relationships (connections) | 2,635 |
| Products | 11 |
| Parts | 559 |
| Factories | 58 |
| Suppliers | 50 |
| Regions | 38 |
| Raw materials | 24 |
| Historical disruptions | 17 |

**If asked why it is not bigger:** it is deliberate. The free CognoDB tier is a
small machine — half a CPU core and 256 MB of memory. The assignment asked for a
dataset that demonstrates the use case clearly, not the biggest one that fits.
This size loads in seconds, keeps the diagrams readable, and exercises every
query. The queries are written to scale; the data volume is sized for the free
tier.

### Where the parts came from

The interesting parts — the chips, camera modules, display panels, battery cells
— were written by hand, with realistic names and realistic recipes.

The ~300 capacitors, resistors, inductors and diodes were **generated by code**.

**This is not padding, and it is worth explaining well.** A real smartphone's
parts list is roughly a thousand line items, and the overwhelming majority of
them are these tiny passive components. If you model only the interesting parts,
the *shape* of your graph is wrong: circuit boards look like they have eight
components instead of a hundred and eighty, and the answer to "how many parts
does this factory shutdown touch" comes out far too optimistic.

They are generated from a fixed starting seed, so the data is identical every
single time it is regenerated. That matters because otherwise the screenshots,
the demo, and a reviewer's own run would all show different numbers.

---

## 7. The model: the seven things and how they connect

There are seven kinds of node and ten kinds of relationship. That is the whole
model. The complexity is in the data, not the schema.

### The seven things

| Node | What it represents | Key facts stored on it |
| --- | --- | --- |
| **Product** | A finished item sold to a customer | SKU, name, price, units sold per month, monthly revenue |
| **Part** | Anything that goes inside something else | Part number, name, category, standard cost |
| **Facility** | One physical factory building | ID, name, what it can make, capacity, headcount, how long requalification takes |
| **Supplier** | A company you buy from | ID, name, credit grade, year founded |
| **Region** | A geographic area | Code, name, country, geopolitical risk, natural hazard risk, logistics risk |
| **Material** | A raw material | ID, name, class, how critical it is, how substitutable |
| **Disruption** | A historical event | Name, year, type, severity, days of downtime, summary |

### The ten connections

| Connection | Reads as | Facts stored on the connection |
| --- | --- | --- |
| `Product -[:CONTAINS]-> Part` | "this product contains this part" | quantity per unit |
| `Part -[:CONTAINS]-> Part` | "this part contains this part" | quantity per unit |
| `Part -[:MADE_AT]-> Facility` | "this part is made at this factory" | share of supply, lead time, unit cost |
| `Part -[:REQUIRES]-> Material` | "this part needs this raw material" | grams per unit |
| `Part -[:ALTERNATE_FOR]-> Part` | "this part can substitute for that one" | qualified yes/no, cost difference, performance note |
| `Facility -[:OPERATED_BY]-> Supplier` | "this factory is run by this company" | — |
| `Facility -[:LOCATED_IN]-> Region` | "this factory sits in this region" | — |
| `Supplier -[:SUBSIDIARY_OF]-> Supplier` | "this company is owned by that company" | — |
| `Material -[:SOURCED_FROM]-> Region` | "this material comes from this region" | share of world supply |
| `Disruption -[:IMPACTED]-> Region` | "this event hit this region" | severity, days of downtime |

### The two connections that do all the work

Notice that two of them point from a thing to **the same kind of thing**:

- `Part -[:CONTAINS]-> Part`
- `Supplier -[:SUBSIDIARY_OF]-> Supplier`

These are called **self-referential** relationships, and they are where every
interesting question in this project comes from.

`CONTAINS` pointing at itself is what creates the unlimited-depth recipe. In this
dataset the deepest chain is 4 part-to-part levels (5 steps below a product), but
nothing in the design fixes that number — the seed script *measures* it rather
than assuming it.

`SUBSIDIARY_OF` pointing at itself is what creates ownership chains, which is
what makes the fake-dual-sourcing finding possible.

### Six modelling decisions, and why

These are the choices you should be able to defend, because they are the ones a
thoughtful reviewer will poke at.

**1. Why is Facility separate from Supplier?**

Because **disruptions are physical and ownership is legal, and they do not line
up.** An earthquake hits a building, not a company. One supplier might run five
plants across three countries. If parts pointed straight at suppliers, "what does
this earthquake break?" would be unanswerable.

**2. Why is the share percentage on the connection rather than on the part?**

Because it is a fact about the *arrangement*, not about the part or the factory.
The same part can be 60% from one plant and 40% from another. It only makes sense
as a property of the link between them.

The same logic puts lead time and unit cost on the connection: the same part
genuinely costs different amounts at different plants.

**3. Why does ALTERNATE_FOR have a "qualified" true/false flag?**

Because it is the difference between a phone call and a six-month project. A
qualified alternate can be ordered tomorrow. An unqualified one needs testing,
approval, possibly new tooling. A recovery plan that treats them as the same
thing is lying to you.

**4. Why is Material its own node instead of a text field on Part?**

Two reasons. Materials have their own geography — that is the whole second route
into a region. And the same material is used by many parts, so as a text field
you would repeat the same string hundreds of times with nowhere to attach the
supply-share information.

**5. Why do disruptions attach to Regions rather than Factories?**

Because the events are real and the factories are invented. Saying "the 2016
Kumamoto earthquake hit Kumamoto Sensor Fab" would be making up a fact about a
real event. Attaching it to the region and letting the query work out which
factories were there is both honest and more useful.

**6. Why use real business IDs instead of generic auto-generated ones?**

Every node uses its real-world identifier — SKU, part number, facility ID. It
makes the uniqueness rules meaningful, it makes errors readable, and it means the
web address is `/parts/PN-MAG-N52H` rather than `/parts/4c7f9a2e`.

### What would be added next, given more time

- **Contracts** between suppliers and the manufacturer, with volume commitments,
  so "can we actually move production?" has a real answer.
- **Time-stamped connections**, so you could ask what the exposure looked like
  last quarter.
- **Inventory levels** on parts, which would turn the revenue-at-risk estimate
  into a real "how many days until we run out" calculation.

---

## 8. The three stories the data tells

The dataset was built so that three specific findings are guaranteed to appear.
These are the demo. Know them cold.

### Story 1: one factory, eleven products

**The N52H sintered neodymium magnet.**

It is made at exactly one plant on earth: the Baotou Sintered Magnet Plant in
Inner Mongolia.

It goes into the speakers, the haptic buzzer, the camera autofocus actuator, the
camera stabilisation actuator, the earbud charging case, and the e-bike motor.
Those go into **all eleven products in the catalogue**.

It gets worse: the plant is in Inner Mongolia, and Inner Mongolia is also where
84% of the world's neodymium is refined. So the raw material and the factory are
exposed to the same single geography. There is no diversification anywhere in
that chain.

Requalifying a different plant takes about 26 weeks. There is a qualified
substitute — a samarium-cobalt magnet — but it costs 2.2× more.

### Story 2: two suppliers, one owner

**The 50 MP image sensor module.**

Bought from two suppliers: **Kumamoto Imaging Devices** and **Zenkai Optics**.
Different names, different vendor numbers, split 58/42. Looks like textbook
dual-sourcing.

Both are subsidiaries of **Zenkai Holdings**. And both plants are in **Kumamoto**
— the same Japanese city, which sits on a fault line and was hit by two major
earthquakes in 2016.

So the second source protects against neither corporate risk nor geographic risk.
It protects against nothing at all.

**Nothing in the names tells you this.** That is the point. A person checking for
duplicate suppliers by eye, or a script matching similar company names, would
pass straight over it. You only find it by walking the ownership chains and
comparing where they end up.

The same pattern exists at scale further down: about a third of the capacitor and
resistor catalogue is bought from Plzen Passive Components and Wroclaw Passive
Line — two companies, two countries, both owned by Meridian Technik AG.

### Story 3: the region that hits parts made nowhere near it

**Inner Mongolia.**

Only three factories in the dataset are there. But the region supplies:

- 84% of world neodymium
- 91% of world dysprosium
- 94% of world gallium
- 88% of world battery-grade graphite

Parts that consume these are manufactured in Taiwan, Korea, Vietnam, Mexico —
everywhere except Inner Mongolia. Their suppliers have no presence there. There
is no contract, no vendor number, nothing in any purchasing system connecting
them.

And in 2023, export licensing was genuinely imposed on gallium, germanium, and
graphite. That is in the app's disruption history, because it actually happened.

This story is the clearest demonstration of why the materials layer had to be
modelled separately. Without it, the app would report Inner Mongolia as a minor
region with three factories.

---

## 9. Every screen, and what it is for

### Overview (the front page)

Opens with **a sentence, not a number**. Something like *"Baotou Sintered Magnet
Plant is the only plant on earth that makes N52H sintered NdFeB magnet."*

That sentence is **computed live** — it is literally the top row of the query
that ranks every single-source part by the revenue sitting above it. If the data
changed, the headline would change. It is not typed into the page.

Below it: counts of what is in the graph, a table of the most exposed regions,
and a preview of the concentration findings.

### Simulate (the main event)

Left side: pick a factory or a region.

Middle: the **rupture diagram** (explained in §15).

Below: a table of every affected product with the revenue at risk, a table of the
parts that lose supply, the raw materials the region supplies, and any historical
disruptions that hit there.

The scenario is stored in the web address, so a specific simulation can be
bookmarked, shared, or pasted into a report.

### Risk register

Two tabs.

**Concentration** — the fake-dual-sourcing findings. Ordered by severity: sharing
an owner *and* a region is worse than either alone, so those rank first.

**Single points of failure** — parts only one plant makes, ranked by the revenue
above them. That ranking is the important bit: counting sole-sourced parts is
easy in any database. Knowing which of them *matters* requires following the
recipe upward to finished products.

### Products, and one product's detail page

The detail page explodes the bill of materials, with a control for how many
levels deep to show. Quantities are multiplied along each route and added across
routes, so each part appears once with one honest number.

Beside it, the **critical path** — the chain that actually determines how long it
takes to build the product from raw materials.

### Part detail

Everything about one part: which plants make it and with what share, who owns
those plants (resolved all the way to the ultimate parent), what raw materials it
needs, what it goes into, what goes into it, and what could replace it.

If it is sole-sourced, or if its suppliers share an owner or a region, a warning
banner explains the situation in plain language.

### Search

Top right, on every screen. Type any part, factory, region, product, supplier or
material and jump to it.

---

## 10. Every question the app answers, and how

For each one: the question, the idea, and what makes it hard.

### "If this factory stops, what stops shipping?"

1. Find the parts that factory makes, and how much of each part's supply that
   represents.
2. Follow CONTAINS *upwards*, however many levels it takes, to find every
   sub-assembly containing those parts.
3. Keep going to finished products.
4. Add up the revenue.

**The hard part** is step 2 — the number of levels is not known in advance.

### "How bad is it, in money?"

A product is treated as **as broken as its worst missing part**. If any part
below it loses 100% of supply, all of that product's revenue is at risk. If the
worst gap is 40%, then 40% is.

**Be upfront that this is a stated estimate, not a forecast.** It assumes no
warehouse stock and no ability to build partial units — which is the conservative
reading. The app says so on screen. What it is genuinely good for is *ranking*:
even where the exact amount is arguable, the ordering is meaningful.

### "Which of our dual-sourced parts are fake?"

For each part with two or more plants: find the supplier behind each plant, climb
each supplier's ownership chain to the top, and check whether the tops are the
same company. Separately, check whether all the plants are in one region.

**One subtlety worth knowing:** the check requires **two or more separate
vendors**. A part made at two plants belonging to the *same* supplier was never
dual-sourced in the first place — nobody was fooled by that, so flagging it would
be noise. This was actually a bug that got fixed (§14).

### "How many of this part are in one product?"

Multiply the quantities along each route; add across routes. §5, reason 2.

### "How long does it take to build this from scratch?"

For every route from the product down to a leaf part, add up the manufacturing
lead time at each step, using the *fastest* available plant at that step. The
longest of those totals is the critical path.

**Why this is awkward for a normal database:** the chain has no fixed length, the
cost accumulates along it, and "pick the fastest plant" is a calculation done
*inside* the walk.

### "This part is unavailable — what are my options?"

Find approved substitutes, show whether each is qualified, what it costs, what
performance you give up, and where it could be built. If a substitute can only be
made inside the region that just went down, that is flagged rather than quietly
recommended.

### "Which regions should we worry about most?"

For each region, find every part it can disrupt via both routes, work out the
worst supply gap it could inflict on each product, and add up revenue × gap.

**A finding worth mentioning:** four regions come out at 100% — Hsinchu, Baotou,
Yokkaichi, Odesa. Each independently holds a sole-source input that feeds every
product. That is not a bug in the ranking. It is the actual finding, and it is
what supply-chain mapping exercises typically discover.

---

## 11. How the software is put together

Plain-English tour. You do not need to read the code to describe this.

### The overall shape

It is one website, built with **Next.js** (a framework for building websites in
JavaScript/TypeScript). It has two halves that run in different places:

- **Server side** — runs on the hosting machine. Talks to CognoDB. Holds the
  password.
- **Browser side** — runs on the visitor's computer. Draws the screens. **Never
  touches the database and never sees the password.**

They talk to each other through an **API** — a set of web addresses like
`/api/simulate` that return data rather than a page.

**Why it is split this way:** if the browser talked to the database directly, the
password would have to be sent to every visitor. So the browser asks the server,
and the server asks the database.

### The layering rule

> All database queries live in one folder. Nothing above that folder knows a
> database exists.

The screens receive plain, ordinary data. They have no idea where it came from.
That means the database could be swapped out without touching a single screen.

### Folder tour

```
faultline/
├── cypher/          Every query, written out and explained. Auto-generated.
├── docs/            This file, the interview notes, the screenshots.
├── scripts/         Things you run by hand, not part of the website.
│   ├── data/            The invented catalogue: regions, materials,
│   │                    suppliers, products, recipes, disruptions.
│   ├── lib/             Turns that catalogue into database-ready rows,
│   │                    and checks it for mistakes.
│   ├── seed.ts          Loads the data into CognoDB.
│   ├── profile.ts       Times every query, to find slow ones.
│   ├── export-cypher.ts Regenerates the cypher/ folder.
│   └── screenshots.ts   Regenerates the README screenshots.
└── src/
    ├── app/         The screens, and the API addresses.
    ├── components/  Reusable visual pieces, including the rupture diagram.
    └── lib/
        ├── env.ts       Reads and checks the connection settings.
        ├── cache.ts     Remembers recent answers for a minute.
        ├── db/          Everything about talking to the database.
        └── queries/     Every database query in the project.
```

### One clever detail worth mentioning

The `cypher/` folder — the documentation of every query — is **generated
automatically from the actual queries the app runs**.

Why: hand-copied documentation drifts. Someone changes a query and forgets to
update the docs, and now the docs are lying. Generating them means that cannot
happen.

### Why the browser fetches data rather than the server pre-rendering it

This is a genuine trade-off and you should own both sides.

**Chosen:** the browser asks for data after the page loads. This makes loading
spinners, empty states and error messages real and visible — and the assignment
grades those explicitly. It also means changing the simulation scenario re-fetches
a small amount of data instead of rebuilding the page.

**The cost:** the first paint is slower, and search engines see less. For an
internal analysis tool, neither matters. For a public marketing site, the
decision would flip.

### Caching

Every answer is remembered for 30–60 seconds.

**Why:** the data only changes when someone re-runs the loading script. The front
page alone asks four questions, and the database is a small free-tier machine.
Without caching, every click re-runs everything.

**Why not something bigger like Redis:** that would be adding infrastructure with
no problem to solve. A stale answer here is at worst 60 seconds old, on data that
changes once a day.

**Practical demo tip:** click through every page once before recording. After
that, everything responds in about 17 milliseconds.

---

## 12. How the data gets into the database

One command: `npm run seed`.

What it does, in order:

1. **Builds the dataset in memory** — reads the invented catalogue and turns it
   into flat rows.
2. **Checks it** — see below.
3. **Sets up the database** — creates uniqueness rules and indexes (an index is a
   lookup shortcut, like a book's index).
4. **Clears out old data**, in small batches so it does not exhaust the small
   machine's memory.
5. **Writes everything**, in chunks of 400 rows.
6. **Verifies** — asks the database to count what it now holds and compares.

### The checking step, and why it matters

Before a single write reaches the database, the script confirms that every part
reference, factory ID, material ID and region code actually exists.

**Why this matters more than it sounds:** the command used to write connections
will, if given a name it does not recognise, **silently create a blank node with
that name**. So a single typo would not produce an error — it would produce a
graph containing a nameless part, and every later query would quietly give
slightly wrong answers. Checking first turns a silent corruption into a loud
error message.

### The loop check

The script also proves the recipe contains **no loops** — that no part
transitively contains itself.

**Why:** every "follow the connections upward" query assumes there are no loops.
On a looping graph they either never finish or return nonsense — and you would
find out during a live demo rather than at load time. Checking once, at load
time, is cheap. As a by-product it measures the deepest chain, which is how the
README can state the depth as a measured fact rather than an assumption.

### Why data is written in batches

Writing 2,635 connections one at a time would mean 2,635 separate conversations
with the database, each one making it re-read and re-plan the instruction. Sending
one instruction with a list of 400 items attached lets the database plan once and
apply it 400 times.

This is also the answer to a likely question about **security**: the instruction
is always a fixed piece of text, and the data always travels separately as
*parameters*. Text and data are never glued together. That is what makes
injection attacks impossible here, and it is a rule the whole project follows —
there is no glued-together query anywhere in it.

---

## 13. What happens when things go wrong

The assignment asks specifically for graceful handling when the database is
unreachable. Here is what happens.

There are **seven possible failure types**, each with its own message:

| Type | Means | What the user sees |
| --- | --- | --- |
| Not configured | Connection settings missing | Which settings are missing and where to get them |
| Unreachable | Database paused or network blocked | "Cannot reach the instance" + a working retry |
| Rejected credentials | Wrong password | "Check your username and password" |
| Timed out | Query took too long | "Try narrowing the search" |
| Query failed | A bug in our code | Generic message; full details logged server-side |
| Bad request | Invalid input | Explains what was wrong with the input |
| Not found | Valid request, no such item | "No such part" |

**The important design point:** the browser decides what to show based on the
failure *type*, never by reading the message text. So "your database is asleep"
and "no such part" produce genuinely different screens with different actions.

There is also a small dot in the top-right corner that checks the database every
30 seconds. If the instance is paused, it turns red immediately.

**A strong thing to do in the demo:** pause the CognoDB instance from the console
mid-recording and reload. Red dot, clean error message, working retry button. Very
few candidates show their failure path working.

### Security

- The password lives in a file that is excluded from version control. It has
  never been committed. Only a template file with placeholder values is in the
  repository.
- The password is never printed to a log. The loading script even hides the
  instance address before printing it.
- The database is only ever reached from the server. No credential ever reaches a
  browser.

---

## 14. What broke while building it

**This is the most valuable section for you.** Anyone can describe what they
built. Being able to describe what broke, how you found it, and what you changed
is what separates someone who understands their project from someone who
assembled it.

All four were found by running against the real database, not by reading code.

### 1. A query that returned "success" and no data

The front page's region table was empty, while every other page worked. No error
appeared anywhere — the request succeeded and returned an empty list.

**The cause:** one line combined two incompatible kinds of expression — a
grouping value and a summarising function — inside a single calculation. Neo4j
accepts this. CognoDB's engine quietly evaluates the whole thing to "nothing", so
every region dropped out of the result and the query cheerfully succeeded at
returning zero rows.

**How it was found:** the query was rebuilt one stage at a time against the real
database, printing the row count after each stage. Four stages returned five rows;
the fifth returned zero. Then it was reproduced in six lines to confirm the cause
rather than guess at it.

**The fix:** do the summarising in one step, and the combining in the next.

**The lesson:** "supports openCypher" is not the same as "behaves exactly like
Neo4j", and the dangerous incompatibilities are the *silent* ones. A query that
errors tells you something is wrong. One that returns nothing does not.

### 2. Writing the same query backwards made it three times faster

Two ways of writing an identical question:

- "starting from all products, walk down to the part" — **3,230 milliseconds**
- "starting from the part, walk up to products" — **1,077 milliseconds**

Same results. Same meaning.

**Why:** in the first version the database started from all eleven products and
walked outward through a circuit board with two hundred components, exploring an
enormous number of routes before filtering. In the second it started from the
handful of parts it already knew about — each of which has only a few parents —
and walked up.

Better still: of that 1,077 ms, about 950 ms is just network time. The actual
database work dropped to roughly 100 ms.

**The lesson: in a graph, start from what you already know.** Every query in the
app now begins at the node the user actually named.

### 3. The real bottleneck was not the queries at all

A test that asks the database to do nothing whatsoever — literally "return the
number 1" — took **950 milliseconds**.

That is pure network round-trip time, because the free instance is far away. It
completely dwarfed the cost of almost every actual query.

**This inverted the whole approach.** Making the queries cleverer was pointless
compared with reducing *how many times the app goes and asks*.

So the simulator was restructured from five sequential steps into three waves of
simultaneous questions, and the one genuinely expensive query was moved onto its
own address so the front page's headline numbers do not wait for it.

| | Before | After |
| --- | --- | --- |
| Region simulation | 7.7 s | 4.5 s |
| Factory simulation | 5.4 s | 3.3 s |
| Anything, cached | — | 0.017 s |

**The lesson:** measure before optimising, and make sure you are measuring the
right thing. A timing script was written specifically for this, because "it feels
slow" is not a diagnosis.

### 4. A modelling mistake that the screen exposed

The risk register was displaying findings that read "**1 suppliers** · Meridian
Technik AG". A finding about two suppliers sharing an owner, listing one
supplier, is obviously wrong.

Two separate mistakes underneath:

- **The data was wrong.** Plzen and Wroclaw had been modelled as two factories
  belonging to one supplier. But that is not the interesting case — nobody is
  fooled when a supplier lists two of its own addresses. The real finding is two
  *separate companies* with separate invoices in separate countries. Wroclaw is
  now its own supplier under the same parent.
- **The query was too loose.** It was catching any part made at two factories of
  a single supplier, which is just single-vendor sourcing, not hidden
  concentration.

A severity ordering was also added, so findings that share an owner *and* a
region rank above those with only one problem. That moved the genuinely
interesting cases from row 45 to row 1.

**The lesson:** the interface is a test. Rendering the words "1 suppliers" made a
modelling error visible that reading the query had not. That is an argument for
building the screens early rather than last.

### Bonus: the diagram that collapsed into a corner

Every box in the rupture diagram piled up in the top-left corner. The cause was
that the fade-in animation set a CSS positioning property, which silently
overrode the positioning already applied to each box. Removing it from the
animation fixed it.

Worth mentioning if asked about debugging visual bugs — it was found by looking
at a generated screenshot, which is why screenshot generation is automated.

---

## 15. Why it looks the way it does

Visual design is explicitly graded in the assignment, so the choices were
deliberate.

### The diagram

The centrepiece is the **rupture diagram**: the failed factory at the bottom, and
damage spreading upward through horizontal layers to finished products at the top.

**Why layers instead of the usual scattered network picture:** because the data
genuinely *is* layered. Every part sits an exact number of recipe levels above
the factory that failed, and nothing ever points downward. So vertical position
can carry real meaning.

The common alternative — a "force-directed" graph, where the software simulates
springs and lets the boxes settle wherever physics puts them — throws that
information away, produces a slightly different picture every time, and runs a
continuous simulation in the viewer's browser.

**How the layout is worked out**, in three passes:

1. Sort every box into its layer.
2. Within each layer, order the boxes by the average position of the boxes they
   sit on top of. This is a standard technique for reducing crossing lines.
3. Place them, widest layer setting the width.

The connecting lines are drawn as **angular breaks rather than smooth curves**,
because a smooth curve suggests flow, and this diagram is about a crack
travelling through material.

When a scenario loads, the cracks draw upward layer by layer, so the rupture
visibly propagates. This is switched off for anyone whose system requests reduced
motion.

### Light and dark

There are two themes, and **light is the default**. A button in the top right
switches to dark, and the choice is remembered next time.

Two details worth being able to explain:

- **The theme is applied before the page is drawn.** A tiny script in the page
  header reads the saved choice and applies it. If this were done the usual way —
  in the application code — the page would paint in light first and then flip to
  dark a moment later, which is the annoying flash you see on many sites.
- **Each accent colour is defined separately for each theme, rather than being
  faded.** A red that reads as a warning on near-black is often unreadable on
  white. So instead of taking one red and making it 25% transparent, each theme
  mixes its own version: the accent, a border tone, and a background tint.

### The colours

The palette is drawn from rock and minerals rather than the usual dashboard
neon — limestone and chalk in the light theme, wet basalt in the dark one.

Three accent colours, each with exactly one meaning, never used decoratively:

- **Magma orange-red** — supply that is gone.
- **Copper green** — supply that still exists.
- **Sulphur yellow** — an option that exists but is not approved.

Once you have seen the supply bar once, you do not need a legend.

### The typeface

**Verdana**, throughout.

It was designed specifically for reading on screens rather than for elegance in
print: large letters relative to their height, wide open shapes, generous
spacing, and unambiguous characters — you can tell a capital I from a lowercase l
from the digit 1. At the small sizes this interface relies on, that matters more
than personality.

It is also installed on every desktop computer already, so nothing has to be
downloaded. That means no delay before text appears and no flash of the wrong
font while a webfont loads.

### The writing

The words were treated as part of the design. Buttons say what will happen
("Take this plant offline", not "Submit"). Empty screens say what to do next.
Errors say what went wrong and how to fix it. Every estimate is labelled as an
estimate.

---

## 16. What it does not do

Know your own weaknesses better than anyone else does. Volunteering these makes
you look confident; being caught out by them does not.

**No automated tests.** The honest reason is a 48-hour deadline. If asked what
you would write first: the dataset builder is a self-contained function with no
database involved, so its validation and loop-detection are easy to test and are
where the most damaging bugs would hide. Then the data-type conversion, then the
error mapping, then an end-to-end test that loads a throwaway database and checks
each query's shape. The code was structured with that in mind — the deliberate
separation between "build the data" and "write the data" exists partly for
testability.

**The front page's heaviest query does not scale.** It walks the entire recipe
for every part at once, because it is the one question with no specific starting
point. Known, measured, and it has its own address so it does not hold up the
rest of the page. The proper fix at real scale is to calculate it overnight and
store the answer as a direct connection — which is the standard graph answer:
turn an expensive walk into a stored link.

**Revenue-at-risk is an estimate.** No warehouse stock, no partial builds. Stated
on screen. Good for ranking, arguable in absolute terms.

**The dataset is small.** Deliberately, for the free tier. The queries scale; the
data volume was chosen.

**Browser-side data loading costs first-paint speed.** A deliberate trade for
visible loading and error states in an internal tool.

---

## 17. Numbers worth remembering

| Thing | Number |
| --- | --- |
| Nodes | 757 |
| Relationships | 2,635 |
| Products | 11 |
| Parts | 559 |
| Factories | 58 |
| Suppliers | 50 |
| Regions | 38 |
| Raw materials | 24 |
| Historical disruptions | 17 |
| Node types | 7 |
| Relationship types | 10 |
| Recipe depth | 4 part-to-part levels (5 steps below a product) |
| Total queries | 31 |
| Network round-trip to the database | ~950 ms |
| Region simulation, first load | ~4.5 s |
| Anything, cached | ~17 ms |
| Traversal fix | 3,230 ms → 1,077 ms |

**Three facts that carry the whole story:**

1. One magnet plant in Baotou reaches **all eleven products**.
2. The 50 MP image sensor's two "independent" suppliers share **both an owner and
   a city**.
3. Four separate regions could each **independently stop the entire catalogue**.
