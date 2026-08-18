import type { PartSpec } from "./catalog";
import { createRng } from "../lib/rng";

/**
 * Passive and discrete components, generated rather than hand-written.
 *
 * This is not padding. A real smartphone bill of materials is roughly a
 * thousand line items, and the overwhelming majority of them are capacitors,
 * resistors, inductors and diodes. Modelling only the interesting parts would
 * produce a graph whose *shape* is wrong: boards would look like they have
 * eight children instead of a hundred and forty, and "how many parts does a
 * factory shutdown touch" would come out far too optimistic.
 *
 * Generation is seeded, so the catalogue is identical on every run.
 */

const rng = createRng("faultline-passives-v1");

const MLCC_VALUES = ["100N", "1U0", "2U2", "4U7", "10U", "22U", "47U", "1N0", "10N", "220N"];
const MLCC_SIZES = ["01005", "0201", "0402", "0603"];
const MLCC_VOLTAGES = ["4V0", "6V3", "10V", "16V", "25V"];

const RES_VALUES = ["10R", "47R", "100R", "1K0", "4K7", "10K", "22K", "47K", "100K", "1M0"];
const RES_SIZES = ["01005", "0201", "0402"];
const RES_TOL = ["1P", "0P5"];

const IND_VALUES = ["1N0", "2N2", "4N7", "10N", "22N", "1U0", "2U2", "4U7"];
const IND_SIZES = ["0201", "0402", "0603"];
const IND_CURRENTS = ["0A5", "1A2", "2A5"];

const DIODE_TYPES = ["ESD-ARRAY", "TVS", "SCHOTTKY", "LED-IR", "LED-RGB", "ZENER"];
const FERRITE_SIZES = ["0402", "0603", "0805"];
const FERRITE_IMPEDANCES = ["60R", "120R", "220R", "600R", "1K0"];
const FERRITE_CURRENTS = ["500M", "1000M", "2000M"];
const CRYSTAL_FREQS = ["32K768", "24M000", "26M000", "38M400", "40M000", "48M000", "76M800"];

/**
 * Two of the passive suppliers (Plzen and Wroclaw) are both owned by Meridian
 * Technik. Pinning a slice of the catalogue to exactly those two plants
 * reproduces, at scale, the thing buyers get wrong: a part that reads
 * "dual-sourced, two vendors, two countries" in the ERP and is one boardroom
 * decision away from being single-sourced.
 */
const MERIDIAN_PAIR = [
  { facilityId: "FAC-PPC-PLZ1", sharePct: 58, leadTimeDays: 28 },
  { facilityId: "FAC-PPC-WRO1", sharePct: 42, leadTimeDays: 31 },
];

export function generatePassives(): PartSpec[] {
  const parts: PartSpec[] = [];
  const seen = new Set<string>();

  const push = (part: PartSpec) => {
    if (seen.has(part.pn)) return;
    seen.add(part.pn);
    parts.push(part);
  };

  // Capacitors - the largest family by far, as in a real BOM.
  for (const size of MLCC_SIZES) {
    for (const value of MLCC_VALUES) {
      for (const voltage of MLCC_VOLTAGES) {
      push({
        pn: `PN-MLCC-${size}-${value}-${voltage}`,
        name: `MLCC ${value.replace("U", "u").replace("N", "n").replace("R", ".")}F ${size} ${voltage.replace("V", ".").replace(".", "V")}`,
        category: "Passive - capacitor",
        capability: "passive-components",
        standardCostUsd: rng.float(0.002, 0.02, 4),
        // A third of the catalogue is deliberately on the Meridian pair.
        ...(rng.bool(0.34) ? { sources: MERIDIAN_PAIR } : { sourceCount: rng.int(2, 3) }),
      });
      }
    }
  }

  // Resistors.
  for (const size of RES_SIZES) {
    for (const value of RES_VALUES) {
      for (const tolerance of RES_TOL) {
      push({
        pn: `PN-RES-${size}-${value}-${tolerance}`,
        name: `Chip resistor ${value.replace("R", "Ω").replace("K", "kΩ").replace("M", "MΩ")} ${size} ${tolerance === "1P" ? "1%" : "0.5%"}`,
        category: "Passive - resistor",
        capability: "passive-components",
        standardCostUsd: rng.float(0.001, 0.008, 4),
        ...(rng.bool(0.28) ? { sources: MERIDIAN_PAIR } : { sourceCount: rng.int(2, 3) }),
      });
      }
    }
  }

  // Inductors, split by saturation-current rating.
  for (const size of IND_SIZES) {
    for (const value of IND_VALUES) {
      for (const current of IND_CURRENTS) {
        push({
          pn: `PN-IND-${size}-${value}-${current}`,
          name: `Chip inductor ${value.replace("N", "nH").replace("U", "uH")} ${size}, ${current.replace("A", ".").replace("..", ".")} A Isat`,
          category: "Passive - inductor",
          capability: "passive-components",
          standardCostUsd: rng.float(0.004, 0.03, 4),
          ...(rng.bool(0.22) ? { sources: MERIDIAN_PAIR } : { sourceCount: rng.int(2, 3) }),
        });
      }
    }
  }

  // Ferrite beads.
  for (const size of FERRITE_SIZES) {
    for (const impedance of FERRITE_IMPEDANCES) {
      for (const current of FERRITE_CURRENTS) {
        push({
          pn: `PN-FB-${size}-${impedance}-${current}`,
          name: `Ferrite bead ${impedance.replace("R", "Ω").replace("K", "kΩ")} @100 MHz, ${size}, ${current.replace("M", " m")}A`,
          category: "Passive - filter",
          capability: "passive-components",
          standardCostUsd: rng.float(0.003, 0.015, 4),
          sourceCount: rng.int(2, 3),
        });
      }
    }
  }

  // Discretes.
  for (const type of DIODE_TYPES) {
    for (let variant = 1; variant <= 8; variant += 1) {
      push({
        pn: `PN-DIO-${type}-${String(variant).padStart(2, "0")}`,
        name: `${type.replace(/-/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase())} discrete, variant ${variant}`,
        category: "Discrete semiconductor",
        capability: "passive-components",
        standardCostUsd: rng.float(0.01, 0.09, 4),
        sourceCount: rng.int(2, 3),
      });
    }
  }

  // Timing.
  for (const frequency of CRYSTAL_FREQS) {
    push({
      pn: `PN-XTAL-${frequency}`,
      name: `Crystal oscillator ${frequency.replace("K", ".").replace("M", ".")} ${frequency.includes("K") ? "kHz" : "MHz"}`.replace("..", "."),
      category: "Timing",
      capability: "passive-components",
      standardCostUsd: rng.float(0.08, 0.4, 3),
      sourceCount: 2,
    });
  }

  return parts;
}

/**
 * Which boards carry how many distinct passive line items. The counts are
 * chosen to match the real ratio: a flagship phone board carries an order of
 * magnitude more discrete components than a smart-watch board.
 */
const PASSIVE_LOAD: { parentPn: string; distinctParts: number }[] = [
  { parentPn: "PN-ASSY-LOGIC-FLAGSHIP", distinctParts: 186 },
  { parentPn: "PN-ASSY-LOGIC-NOTEBOOK", distinctParts: 154 },
  { parentPn: "PN-ASSY-LOGIC-MIDRANGE", distinctParts: 112 },
  { parentPn: "PN-ASSY-LOGIC-COMPACT", distinctParts: 61 },
  { parentPn: "PN-ASSY-DRIVETRAIN-EBIKE", distinctParts: 44 },
  { parentPn: "PN-RF-FEM", distinctParts: 28 },
  { parentPn: "PN-ASSY-BATTERY-PHONE", distinctParts: 16 },
  { parentPn: "PN-ASSY-BATTERY-LARGE", distinctParts: 21 },
  { parentPn: "PN-ASSY-BATTERY-EBIKE", distinctParts: 24 },
  { parentPn: "PN-PKG-PMIC", distinctParts: 8 },
  { parentPn: "PN-PCB-HDI-12", distinctParts: 12 },
  { parentPn: "PN-PCB-HDI-10", distinctParts: 10 },
  { parentPn: "PN-PCB-RIGID-6", distinctParts: 7 },
];

/** Edges from boards to the passives they carry, with per-unit quantities. */
export function generatePassiveAttachments(
  passives: PartSpec[],
): { parentPn: string; childPn: string; qty: number }[] {
  const attachRng = createRng("faultline-passive-attach-v1");
  const edges: { parentPn: string; childPn: string; qty: number }[] = [];

  for (const { parentPn, distinctParts } of PASSIVE_LOAD) {
    for (const passive of attachRng.sample(passives, distinctParts)) {
      edges.push({
        parentPn,
        childPn: passive.pn,
        // Decoupling caps go on in bulk; crystals go on one at a time.
        qty: passive.category === "Passive - capacitor" ? attachRng.int(1, 12) : attachRng.int(1, 4),
      });
    }
  }

  return edges;
}
