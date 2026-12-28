// Finds rules of the form "field F is returned only for these countries and app versions".
//
// Idea: a country x version grid. Instead of guessing one rule, keep EVERY rule
// that agrees with all samples (a "version space"). Where the surviving rules
// disagree about a grid cell, we do not know yet, and that cell is worth requesting.
// Before calling a rule "confirmed" two more checks must pass:
//   - boundary: each country in the rule was tested on both sides of the version limits
//     (otherwise a staggered rollout looks like one shared rule);
//   - chance: a field that comes and goes at random is unlikely to fit this well.

import { compareVersions, normalizeVersion } from "./samples.ts";
import type { Json, Sample } from "./samples.ts";

/** Versions are inclusive and refer to the grid's version list. */
export interface Clause {
  countries: string[];
  from: string;
  to: string;
}

export interface OpenCell {
  country: string;
  version: string;
  /** Share of surviving rules that expect the field here. Not a real-world probability. */
  share: number;
  why: "untested" | "boundary" | "repeat";
}

/** Highest accepted probability that a random field would fit some rule this well. */
const MAX_CHANCE = 0.01;

export type FieldStatus =
  | "always" // present in every sample where it could be seen
  | "confirmed" // one rule left, and it passed the boundary and chance checks
  | "tentative" // a rule fits, but untested cells could change it
  | "unexplained"; // country and version do not explain it

export interface FieldReport {
  endpoint: string;
  path: string;
  status: FieldStatus;
  present: number;
  absent: number;
  /** Empty for "always" and "unexplained". More than one = rollout differs by country. */
  clauses: Clause[];
  open: OpenCell[];
  /** For "unexplained": a cell showing why, when there is one. */
  conflict?: { country: string; version: string; present: number; absent: number };
}

export interface Report {
  countries: string[];
  versions: string[];
  fields: FieldReport[];
}

export interface Probe {
  endpoint: string;
  country: string;
  version: string;
  /** Fields this request helps to settle. */
  settles: string[];
  score: number;
}

export interface InferOptions {
  /** Released versions or countries missing from the samples. They widen the grid. */
  knownVersions?: string[];
  knownCountries?: string[];
}

interface Seen {
  fields: Map<string, string>; // path -> container path
  containers: Set<string>;
}

/** Field paths in one response. A field is only "absent" if its container was there. */
export function readFields(response: Json): Seen {
  const seen: Seen = { fields: new Map(), containers: new Set() };
  const walk = (value: Json, path: string): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item, `${path}[]`);
    } else if (value !== null && typeof value === "object") {
      seen.containers.add(path);
      for (const [key, child] of Object.entries(value)) {
        const p = path === "" ? key : `${path}.${key}`;
        seen.fields.set(p, path);
        walk(child, p);
      }
    }
  };
  walk(response, "");
  return seen;
}

type Grid = { yes: number; no: number }[][]; // [country][version]

interface Solution {
  clauses: Clause[];
  open: OpenCell[];
}

function toOpenCells(share: number[][], countries: string[], versions: string[]): OpenCell[] {
  const open: OpenCell[] = [];
  share.forEach((row, c) =>
    row.forEach((s, v) => {
      if (s > 0 && s < 1) open.push({ country: countries[c], version: versions[v], share: s, why: "untested" });
    }),
  );
  return open;
}

/** One set of countries sharing one version range. */
function solveShared(grid: Grid, countries: string[], versions: string[]): Solution | null {
  const nC = countries.length;
  const nV = versions.length;
  const hasYes = grid.map((row) => row.some((x) => x.yes > 0));
  const share = grid.map((row) => row.map(() => 0));
  let total = 0;
  let best: { cost: number; cells: number; set: number[]; lo: number; hi: number } | null = null;

  for (let lo = 0; lo < nV; lo++) {
    for (let hi = lo; hi < nV; hi++) {
      const must: number[] = [];
      const free: number[] = []; // may or may not belong to the rule
      let ok = true;
      for (let c = 0; c < nC && ok; c++) {
        const noInside = grid[c].some((x, v) => v >= lo && v <= hi && x.no > 0);
        if (hasYes[c]) {
          const yesOutside = grid[c].some((x, v) => (v < lo || v > hi) && x.yes > 0);
          if (noInside || yesOutside) ok = false;
          must.push(c);
        } else if (!noInside) {
          free.push(c);
        }
      }
      if (!ok) continue;

      const weight = 2 ** free.length; // number of rules with this version range
      total += weight;
      for (let v = lo; v <= hi; v++) {
        for (const c of must) share[c][v] += weight;
        for (const c of free) share[c][v] += weight / 2;
      }
      for (const set of free.length > 0 ? [must, [...must, ...free].sort((a, b) => a - b)] : [must]) {
        const cost =
          Math.min(set.length, nC - set.length) + (lo > 0 ? 1 : 0) + (hi < nV - 1 ? 1 : 0);
        const cells = set.length * (hi - lo + 1);
        // Simplest rule first, then the one that claims less.
        if (!best || cost < best.cost || (cost === best.cost && cells < best.cells)) {
          best = { cost, cells, set, lo, hi };
        }
      }
    }
  }
  if (!best) return null;
  return {
    clauses: [
      { countries: best.set.map((c) => countries[c]), from: versions[best.lo], to: versions[best.hi] },
    ],
    open: toOpenCells(share.map((r) => r.map((s) => s / total)), countries, versions),
  };
}

/** Each country has its own version range, as in a staggered rollout. */
function solvePerCountry(grid: Grid, countries: string[], versions: string[]): Solution | null {
  const nV = versions.length;
  const clauses: Clause[] = [];
  const share = grid.map((row) => row.map(() => 0));
  for (let c = 0; c < countries.length; c++) {
    const hasYes = grid[c].some((x) => x.yes > 0);
    let total = hasYes ? 0 : 1; // "never returned here" is also a possible rule
    let best: { cost: number; cells: number; lo: number; hi: number } | null = null;
    for (let lo = 0; lo < nV; lo++) {
      for (let hi = lo; hi < nV; hi++) {
        const fits = grid[c].every((x, v) => (v >= lo && v <= hi ? x.no === 0 : x.yes === 0));
        if (!fits) continue;
        total++;
        for (let v = lo; v <= hi; v++) share[c][v]++;
        const cost = (lo > 0 ? 1 : 0) + (hi < nV - 1 ? 1 : 0);
        const cells = hi - lo + 1;
        if (!best || cost < best.cost || (cost === best.cost && cells < best.cells)) {
          best = { cost, cells, lo, hi };
        }
      }
    }
    if (hasYes && !best) return null;
    for (let v = 0; v < nV; v++) share[c][v] /= total;
    if (hasYes && best) {
      const from = versions[best.lo];
      const to = versions[best.hi];
      const same = clauses.find((x) => x.from === from && x.to === to);
      if (same) same.countries.push(countries[c]);
      else clauses.push({ countries: [countries[c]], from, to });
    }
  }
  return { clauses, open: toOpenCells(share, countries, versions) };
}

/** Cells right at a version limit that nobody has requested yet. */
function boundaryGaps(grid: Grid, countries: string[], versions: string[], clause: Clause): OpenCell[] {
  const lo = versions.indexOf(clause.from);
  const hi = versions.indexOf(clause.to);
  const edges: number[] = [];
  if (lo > 0) edges.push(lo - 1, lo);
  if (hi < versions.length - 1) edges.push(hi, hi + 1);
  const open: OpenCell[] = [];
  for (const country of clause.countries) {
    const row = grid[countries.indexOf(country)];
    for (const v of new Set(edges)) {
      if (row[v].yes + row[v].no === 0) open.push({ country, version: versions[v], share: 0.5, why: "boundary" });
    }
  }
  return open;
}

/**
 * Upper bound on the chance that a field returned at random (at its observed rate)
 * would match at least one of `rules` candidate rules perfectly.
 */
function chanceOfFit(present: number, absent: number, rules: number): number {
  const p = present / (present + absent);
  return rules * p ** present * (1 - p) ** absent;
}

/** The least sampled cell on the rarer side: repeating it is the best test against chance. */
function cellToRepeat(grid: Grid, countries: string[], versions: string[], clauses: Clause[], wantPresent: boolean): OpenCell {
  let best = { c: 0, v: 0, n: Infinity };
  grid.forEach((row, c) =>
    row.forEach((x, v) => {
      const inside = clauses.some(
        (k) => k.countries.includes(countries[c]) && v >= versions.indexOf(k.from) && v <= versions.indexOf(k.to),
      );
      if (inside === wantPresent && x.yes + x.no < best.n) best = { c, v, n: x.yes + x.no };
    }),
  );
  return { country: countries[best.c], version: versions[best.v], share: 0.5, why: "repeat" };
}

export function infer(samples: Sample[], options: InferOptions = {}): Report {
  const extra = (options.knownVersions ?? []).map((v) => {
    const n = normalizeVersion(v);
    if (n === null) throw new Error(`Bad version: ${v}`);
    return n;
  });
  const versionOf = samples.map((s) => normalizeVersion(s.appVersion));
  const bad = versionOf.indexOf(null);
  if (bad >= 0) throw new Error(`Bad version: ${samples[bad].appVersion}`);
  const versions = [...new Set([...(versionOf as string[]), ...extra])].sort(compareVersions);
  const countries = [
    ...new Set([...samples.map((s) => s.country), ...(options.knownCountries ?? [])]),
  ].sort();
  const cIndex = new Map(countries.map((c, i) => [c, i]));
  const vIndex = new Map(versions.map((v, i) => [v, i]));

  const byEndpoint = new Map<string, { c: number; v: number; seen: Seen }[]>();
  samples.forEach((s, i) => {
    const list = byEndpoint.get(s.endpoint) ?? [];
    list.push({
      c: cIndex.get(s.country)!,
      v: vIndex.get(versionOf[i] as string)!,
      seen: readFields(s.response),
    });
    byEndpoint.set(s.endpoint, list);
  });

  const fields: FieldReport[] = [];
  for (const [endpoint, rows] of byEndpoint) {
    const parents = new Map<string, string>();
    for (const r of rows) for (const [p, parent] of r.seen.fields) parents.set(p, parent);

    for (const [path, parent] of parents) {
      const grid: Grid = countries.map(() => versions.map(() => ({ yes: 0, no: 0 })));
      let present = 0;
      let absent = 0;
      for (const r of rows) {
        if (r.seen.fields.has(path)) {
          grid[r.c][r.v].yes++;
          present++;
        } else if (r.seen.containers.has(parent)) {
          grid[r.c][r.v].no++;
          absent++;
        } // else: container missing, so this sample says nothing about the field
      }
      const base = { endpoint, path, present, absent };
      if (absent === 0) {
        fields.push({ ...base, status: "always", clauses: [], open: [] });
        continue;
      }
      let conflict: FieldReport["conflict"];
      grid.forEach((row, c) =>
        row.forEach((x, v) => {
          if (x.yes > 0 && x.no > 0 && !conflict) {
            conflict = { country: countries[c], version: versions[v], present: x.yes, absent: x.no };
          }
        }),
      );
      const shared = conflict ? null : solveShared(grid, countries, versions);
      const solution = conflict ? null : (shared ?? solvePerCountry(grid, countries, versions));
      if (!solution) {
        fields.push({ ...base, status: "unexplained", clauses: [], open: [], conflict });
        continue;
      }
      if (shared && solution.open.length === 0) {
        solution.open = boundaryGaps(grid, countries, versions, solution.clauses[0]);
      }
      if (solution.open.length === 0) {
        const ranges = (versions.length * (versions.length + 1)) / 2;
        const rules = shared ? (2 ** countries.length - 1) * ranges : (ranges + 1) ** countries.length;
        if (chanceOfFit(present, absent, rules) > MAX_CHANCE) {
          solution.open = [cellToRepeat(grid, countries, versions, solution.clauses, present <= absent)];
        }
      }
      fields.push({
        ...base,
        status: solution.open.length === 0 ? "confirmed" : "tentative",
        ...solution,
      });
    }
  }
  return { countries, versions, fields };
}

/** Requests worth sending next, best first. Send one, add it, then run infer() again. */
export function nextProbes(report: Report, limit = 5): Probe[] {
  const probes = new Map<string, Probe>();
  for (const f of report.fields) {
    for (const cell of f.open) {
      const key = JSON.stringify([f.endpoint, cell.country, cell.version]);
      const probe = probes.get(key) ?? {
        endpoint: f.endpoint, country: cell.country, version: cell.version, settles: [], score: 0,
      };
      const p = cell.share;
      probe.settles.push(f.path);
      probe.score += -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p)); // splits the rules evenly
      probes.set(key, probe);
    }
  }
  return [...probes.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Does the reported rule expect the field for this country and version? */
export function predicts(report: Report, field: FieldReport, country: string, version: string): boolean {
  const v = report.versions.indexOf(version);
  return field.clauses.some(
    (c) =>
      c.countries.includes(country) &&
      v >= report.versions.indexOf(c.from) &&
      v <= report.versions.indexOf(c.to),
  );
}
