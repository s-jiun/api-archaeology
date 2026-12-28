import { readFields } from "./infer.ts";
import { compareVersions, normalizeVersion } from "./samples.ts";
import type { Sample } from "./samples.ts";

export interface Cohort {
  endpoint: string;
  country: string;
  version: string;
}
export type CheckStatus = "passed" | "changed" | "untested" | "insufficient";
export interface PresenceCheck extends Cohort {
  path: string;
  expected: "present" | "absent";
  status: CheckStatus;
  baseline: { present: number; absent: number; unknown: number };
  candidate: { present: number; absent: number; unknown: number };
  /** Zero-based index into the baseline file. Never contains a request body or credentials. */
  baselineSample: number;
  /** Zero-based index into the candidate file, when an observed violation exists. */
  counterexample?: number;
}
export interface Retest extends Cohort {
  baselineSample: number;
  paths: string[];
  /** Distinct baseline observations; together these witness each listed expectation. */
  samples: { index: number; paths: string[] }[];
  changed: number;
  untested: number;
  insufficient: number;
}
export interface ReleaseReport {
  baselineSamples: number;
  candidateSamples: number;
  baselineCohorts: number;
  candidateOnlyCohorts: Cohort[];
  /** Baseline cohorts for which no stable, sufficiently observed field was established. */
  noExpectationCohorts: Cohort[];
  checks: PresenceCheck[];
  retests: Retest[];
}
export interface ReleaseOptions {
  /** Minimum observable samples to establish a consistent baseline expectation and pass a check. */
  minSamples?: number;
}
type Row = { index: number; seen: ReturnType<typeof readFields> };
type Group = { cohort: Cohort; rows: Row[] };
const key = (c: Cohort) => JSON.stringify([c.endpoint, c.country, c.version]);
function group(samples: Sample[]): Map<string, Group> {
  const groups = new Map<string, Group>();
  samples.forEach((sample, index) => {
    const version = normalizeVersion(sample.appVersion);
    if (version === null) throw new Error(`Bad version: ${sample.appVersion}`);
    const cohort = { endpoint: sample.endpoint.trim(), country: sample.country.trim().toUpperCase(), version };
    const id = key(cohort);
    const g = groups.get(id) ?? { cohort, rows: [] };
    g.rows.push({ index, seen: readFields(sample.response) });
    groups.set(id, g);
  });
  return groups;
}
type FieldTally = { present: number; firstPresent: number; presentWithParent: number; parentPrefix: number };
function summarize(rows: Row[], parents: Map<string, string>) {
  const containers = new Map<string, number[]>();
  const fields = new Map<string, FieldTally>();
  for (const { index, seen } of rows) {
    for (const parent of seen.containers) {
      const indices = containers.get(parent);
      if (indices) indices.push(index);
      else containers.set(parent, [index]);
    }
    for (const path of seen.fields.keys()) {
      const parent = parents.get(path);
      if (parent === undefined) continue;
      let field = fields.get(path);
      if (!field) {
        field = { present: 0, firstPresent: index, presentWithParent: 0, parentPrefix: 0 };
        fields.set(path, field);
      }
      field.present++;
      if (seen.containers.has(parent)) {
        field.presentWithParent++;
        // The first gap in this prefix is the first observed absence.
        if (containers.get(parent)!.length === field.parentPrefix + 1) field.parentPrefix++;
      }
    }
  }
  return { containers, fields, size: rows.length };
}
function counts(group: ReturnType<typeof summarize> | undefined, path: string, parent: string) {
  const field = group?.fields.get(path);
  const indices = group?.containers.get(parent);
  const present = field?.present ?? 0;
  // A path can be present without its selected parent when literal keys collide
  // with dotted paths. Subtract only the observations counted in both groups.
  const absent = (indices?.length ?? 0) - (field?.presentWithParent ?? 0);
  return {
    tally: { present, absent, unknown: (group?.size ?? 0) - present - absent },
    firstPresent: field?.firstPresent,
    firstAbsent: absent > 0 ? indices?.[field?.parentPrefix ?? 0] : undefined,
  };
}
const order = (a: Cohort, b: Cohort) => a.endpoint.localeCompare(b.endpoint) || a.country.localeCompare(b.country) || compareVersions(a.version, b.version);

/** Compare independent observations, not paired replays; this is evidence of drift, not proof of client breakage. */
export function compareRelease(baseline: Sample[], candidate: Sample[], options: ReleaseOptions = {}): ReleaseReport {
  const min = options.minSamples ?? 3;
  if (!Number.isSafeInteger(min) || min < 1) throw new Error("minSamples must be a positive integer");
  const old = group(baseline), next = group(candidate);
  // Establish fields per endpoint from baseline only; a candidate-only field is not a baseline contract.
  const endpointFields = new Map<string, Map<string, string>>();
  for (const g of old.values()) {
    const fields = endpointFields.get(g.cohort.endpoint) ?? new Map<string, string>();
    for (const row of g.rows) for (const [path, parent] of row.seen.fields) fields.set(path, parent);
    endpointFields.set(g.cohort.endpoint, fields);
  }
  const checks: PresenceCheck[] = [], noExpectationCohorts: Cohort[] = [];
  for (const [id, g] of old) {
    const parents = endpointFields.get(g.cohort.endpoint)!;
    const baselineTally = summarize(g.rows, parents);
    const target = next.get(id);
    const candidateTally = target && summarize(target.rows, parents);
    const start = checks.length;
    for (const [path, parent] of parents) {
      const base = counts(baselineTally, path, parent);
      const { present, absent } = base.tally;
      if (present + absent < min || (present > 0 && absent > 0)) continue;
      const expected = present > 0 ? "present" : "absent";
      const result = counts(candidateTally, path, parent);
      const matches = expected === "present" ? result.tally.present : result.tally.absent;
      const counterexample = expected === "present" ? result.firstAbsent : result.firstPresent;
      const status: CheckStatus = counterexample !== undefined ? "changed" : matches === 0 ? "untested" : matches < min ? "insufficient" : "passed";
      checks.push({ ...g.cohort, path, expected, status, baseline: base.tally, candidate: result.tally,
        baselineSample: (expected === "present" ? base.firstPresent : base.firstAbsent)!,
        ...(counterexample !== undefined ? { counterexample } : {}) });
    }
    if (checks.length === start) noExpectationCohorts.push(g.cohort);
  }
  checks.sort((a, b) => order(a, b) || a.path.localeCompare(b.path));
  // One representative observation per affected cohort. It is a starting point, not a runnable request.
  const retests = new Map<string, Retest>();
  for (const c of checks) {
    if (c.status === "passed") continue;
    const id = key(c);
    const item = retests.get(id) ?? { endpoint: c.endpoint, country: c.country, version: c.version,
      baselineSample: c.baselineSample, paths: [], samples: [], changed: 0, untested: 0, insufficient: 0 };
    if (c.status === "changed" && item.changed === 0) item.baselineSample = c.baselineSample;
    item.paths.push(c.path);
    const witness = item.samples.find(s => s.index === c.baselineSample);
    if (witness) witness.paths.push(c.path);
    else item.samples.push({ index: c.baselineSample, paths: [c.path] });
    item[c.status]++;
    retests.set(id, item);
  }
  return { baselineSamples: baseline.length, candidateSamples: candidate.length, baselineCohorts: old.size,
    candidateOnlyCohorts: [...next].filter(([id]) => !old.has(id)).map(([, g]) => g.cohort).sort(order),
    noExpectationCohorts: noExpectationCohorts.sort(order), checks,
    retests: [...retests.values()].sort((a, b) => b.changed - a.changed || b.untested - a.untested || b.insufficient - a.insufficient || order(a,b)) };
}
