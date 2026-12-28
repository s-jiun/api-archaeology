// Compares response samples with an OpenAPI file (YAML or JSON).
// Every finding points to a line in the file and to the samples that prove it.

import { isMap, isScalar, LineCounter, parseDocument } from "yaml";
import type { Document } from "yaml";
import { docNote } from "./describe.ts";
import type { FieldReport, Report } from "./infer.ts";
import type { Json, Sample } from "./samples.ts";

export class SpecError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpecError";
  }
}

type Key = string | number;
type Obj = Record<string, unknown>;

export interface Spec {
  root: Obj;
  /** 1-based line where this key is written, or null. */
  lineOf: (path: Key[]) => number | null;
}

export type FindingKind =
  | "endpoint-not-in-spec"
  | "undocumented" // returned, but not in the spec
  | "missing-required" // spec says required, some responses lack it
  | "wrong-type"
  | "undocumented-condition" // spec says optional, but not when it appears
  | "never-seen"; // in the spec, but in none of the samples

export interface Evidence {
  /** Position in the samples array, starting at 0. */
  sample: number;
  /** Where to look inside that response, e.g. "items[0].bundleId". */
  at: string;
}

export interface Finding {
  kind: FindingKind;
  endpoint: string;
  path: string;
  /** Line in the OpenAPI file: the field itself, or its parent when the field is not there. */
  line: number | null;
  /** Samples that contradict the spec. Empty for "never-seen". */
  evidence: Evidence[];
  /** Samples where the field could be seen at all. */
  checked: number;
  expected?: string;
  actual?: string;
  /** The rule found for this field, if any. */
  rule?: FieldReport;
  /** Sentence to paste into the field's description, if a rule was found. */
  note?: string;
}

const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);

export function parseSpec(text: string): Spec {
  const lines = new LineCounter();
  let doc: Document;
  let root: unknown;
  try {
    doc = parseDocument(text, { lineCounter: lines });
    if (doc.errors.length > 0) throw doc.errors[0];
    root = doc.toJS();
  } catch (e) {
    throw new SpecError(`Could not read the OpenAPI file: ${(e as Error).message}`);
  }
  if (!isObj(root) || !isObj(root.paths)) throw new SpecError('This is not an OpenAPI file: "paths" is missing.');
  if (typeof root.openapi !== "string") {
    throw new SpecError('Only OpenAPI 3.x is supported: "openapi: 3.x" is missing.');
  }
  return {
    root,
    lineOf(path) {
      const parent = path.length > 1 ? doc.getIn(path.slice(0, -1), true) : doc.contents;
      if (!isMap(parent)) return null;
      const last = String(path[path.length - 1]);
      const pair = parent.items.find((p) => isScalar(p.key) && String(p.key.value) === last);
      const start = pair && isScalar(pair.key) ? pair.key.range?.[0] : undefined;
      return start === undefined ? null : lines.linePos(start).line;
    },
  };
}

/** A schema after following $ref and merging allOf / oneOf / anyOf. */
interface Shape {
  types: Set<string> | null; // null = any type
  props: Map<string, { schema: unknown; at: Key[] }>;
  required: Set<string>;
  items: { schema: unknown; at: Key[] } | null;
  /** Unknown keys are expected (a map, or an object with no listed properties). */
  open: boolean;
  description: string;
}

function follow(spec: Spec, schema: unknown, at: Key[]): { schema: Obj; at: Key[] } {
  for (let hops = 0; isObj(schema) && typeof schema.$ref === "string"; hops++) {
    const ref = schema.$ref;
    if (!ref.startsWith("#/")) throw new SpecError(`Only references inside the file are supported: ${ref}`);
    if (hops > 50) throw new SpecError(`Circular reference: ${ref}`);
    at = ref.slice(2).split("/").map((s) => decodeURIComponent(s).replace(/~1/g, "/").replace(/~0/g, "~"));
    schema = at.reduce<unknown>((o, k) => (isObj(o) ? o[k as string] : undefined), spec.root);
    if (schema === undefined) throw new SpecError(`Reference not found: ${ref}`);
  }
  return { schema: isObj(schema) ? schema : {}, at };
}

function shapeOf(spec: Spec, input: unknown, inputAt: Key[], depth = 0): Shape {
  if (depth > 50) throw new SpecError(`Schemas are nested in a circle near ${inputAt.join(".")}`);
  const outer = isObj(input) && typeof input.description === "string" ? input.description : "";
  const { schema, at } = follow(spec, input, inputAt);
  const shape: Shape = {
    types: null, props: new Map(), required: new Set(), items: null, open: false,
    description: outer || (typeof schema.description === "string" ? schema.description : ""),
  };
  if (typeof schema.type === "string") shape.types = new Set([schema.type]);
  else if (Array.isArray(schema.type)) shape.types = new Set(schema.type.map(String));
  if (schema.nullable === true) shape.types?.add("null");
  if (isObj(schema.properties)) {
    for (const [k, v] of Object.entries(schema.properties)) shape.props.set(k, { schema: v, at: [...at, "properties", k] });
  }
  if (Array.isArray(schema.required)) for (const k of schema.required) shape.required.add(String(k));
  if (schema.items !== undefined) shape.items = { schema: schema.items, at: [...at, "items"] };
  let extra = schema.additionalProperties === true || isObj(schema.additionalProperties);

  if (Array.isArray(schema.allOf)) {
    schema.allOf.forEach((s, i) => {
      const part = shapeOf(spec, s, [...at, "allOf", i], depth + 1);
      if (part.types) shape.types = shape.types ? new Set([...shape.types].filter((t) => part.types!.has(t))) : part.types;
      for (const [k, v] of part.props) if (!shape.props.has(k)) shape.props.set(k, v);
      for (const k of part.required) shape.required.add(k);
      shape.items ??= part.items;
      extra ||= part.open && part.props.size > 0;
    });
  }
  for (const word of ["oneOf", "anyOf"] as const) {
    const list = schema[word];
    if (!Array.isArray(list) || list.length === 0) continue;
    const parts = list.map((s, i) => shapeOf(spec, s, [...at, word, i], depth + 1));
    if (!shape.types && parts.every((p) => p.types)) shape.types = new Set(parts.flatMap((p) => [...p.types!]));
    for (const p of parts) for (const [k, v] of p.props) if (!shape.props.has(k)) shape.props.set(k, v);
    // Only what every object alternative requires is surely required.
    const objects = parts.filter((p) => p.props.size > 0);
    if (objects.length > 0) {
      for (const k of objects[0].required) if (objects.every((p) => p.required.has(k))) shape.required.add(k);
    }
    shape.items ??= parts.find((p) => p.items)?.items ?? null;
    extra ||= objects.some((p) => p.open);
  }
  shape.open = extra || shape.props.size === 0;
  return shape;
}

function typeName(v: Json): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

const typeAllowed = (types: Set<string>, t: string) => types.has(t) || (t === "integer" && types.has("number"));

/** "GET /orders/{id}" and "get /orders/{orderId}" are the same endpoint. */
const canonical = (method: string, path: string) =>
  `${method.toUpperCase()} ${path.replace(/\{[^}]*\}/g, "{}").replace(/(.)\/$/, "$1")}`;

function findResponse(spec: Spec, endpoint: string): { schema: unknown; at: Key[]; line: number | null } | null {
  const m = /^(\S+)\s+(\S+)$/.exec(endpoint);
  if (!m) return null;
  const wanted = canonical(m[1], m[2]);
  for (const [path, raw] of Object.entries(spec.root.paths as Obj)) {
    const item = follow(spec, raw, ["paths", path]);
    for (const [method, op] of Object.entries(item.schema)) {
      if (!isObj(op) || canonical(method, path) !== wanted) continue;
      const opAt = [...item.at, method];
      const responses = isObj(op.responses) ? op.responses : {};
      const code =
        Object.keys(responses).find((c) => c === "200") ??
        Object.keys(responses).find((c) => /^2/.test(c)) ??
        (responses.default ? "default" : undefined);
      if (code === undefined) return { schema: {}, at: opAt, line: spec.lineOf(opAt) };
      const response = follow(spec, responses[code], [...opAt, "responses", code]);
      const content = isObj(response.schema.content) ? response.schema.content : {};
      const media = Object.keys(content).find((k) => /json/i.test(k));
      if (!media) return { schema: {}, at: opAt, line: spec.lineOf(opAt) };
      const at = [...response.at, "content", media, "schema"];
      return { schema: (content[media] as Obj | null)?.schema ?? {}, at, line: spec.lineOf(at) };
    }
  }
  return null;
}

interface FieldState {
  line: number | null;
  documented: boolean;
  required: boolean;
  description: string;
  types: Set<string> | null;
  present: Evidence[];
  absent: Evidence[];
  wrong: (Evidence & { type: string })[];
}

/** True when the description already names the countries and versions of the rule. */
function mentionsRule(description: string, report: Report, rule: FieldReport): boolean {
  const text = description.toLowerCase();
  const has = (word: string) => {
    const w = word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9.])${w}(?![a-z0-9]|\\.\\d)`).test(text);
  };
  return rule.clauses.every((c) => {
    const lo = report.versions.indexOf(c.from);
    const hi = report.versions.indexOf(c.to);
    return (
      (c.countries.length === report.countries.length || c.countries.every(has)) &&
      (lo <= 0 || has(c.from)) &&
      (hi === report.versions.length - 1 || has(c.to) || has(report.versions[hi + 1]))
    );
  });
}

const ORDER: FindingKind[] = [
  "endpoint-not-in-spec", "missing-required", "wrong-type", "undocumented", "undocumented-condition", "never-seen",
];

/** `report` must come from infer() on the same samples. */
export function compareSpec(spec: Spec, samples: Sample[], report: Report): Finding[] {
  const findings: Finding[] = [];
  const byEndpoint = new Map<string, number[]>();
  samples.forEach((s, i) => byEndpoint.set(s.endpoint, [...(byEndpoint.get(s.endpoint) ?? []), i]));

  for (const [endpoint, indexes] of byEndpoint) {
    const target = findResponse(spec, endpoint);
    if (!target) {
      findings.push({
        kind: "endpoint-not-in-spec", endpoint, path: "", line: null,
        evidence: indexes.map((sample) => ({ sample, at: "" })), checked: indexes.length,
      });
      continue;
    }
    const fields = new Map<string, FieldState>();
    const shapes = new Map<string, Shape>();
    const shapeAt = (schema: unknown, at: Key[]): Shape => {
      const key = JSON.stringify(at);
      let s = shapes.get(key);
      if (!s) shapes.set(key, (s = shapeOf(spec, schema, at)));
      return s;
    };

    const walk = (value: Json, schema: unknown, at: Key[], path: string, pointer: string, line: number | null, sample: number): void => {
      const shape = shapeAt(schema, at);
      if (Array.isArray(value)) {
        if (shape.items) {
          const items = shape.items;
          value.forEach((v, i) => walk(v, items.schema, items.at, `${path}[]`, `${pointer}[${i}]`, line, sample));
        }
        return;
      }
      if (value === null || typeof value !== "object") return;
      const join = (base: string, key: string) => (base === "" ? key : `${base}.${key}`);
      for (const key of new Set([...shape.props.keys(), ...Object.keys(value)])) {
        const prop = shape.props.get(key);
        if (!prop && shape.open) continue;
        const p = join(path, key);
        const child = prop ? shapeAt(prop.schema, prop.at) : null;
        let state = fields.get(p);
        if (!state) {
          state = {
            line: prop ? (spec.lineOf(prop.at) ?? line) : line,
            documented: !!prop, required: shape.required.has(key),
            description: child?.description ?? "", types: child?.types ?? null,
            present: [], absent: [], wrong: [],
          };
          fields.set(p, state);
        }
        const where = { sample, at: join(pointer, key) };
        if (!Object.hasOwn(value, key)) {
          state.absent.push(where);
          continue;
        }
        const v = value[key];
        state.present.push(where);
        if (child?.types && !typeAllowed(child.types, typeName(v))) state.wrong.push({ ...where, type: typeName(v) });
        else if (prop) walk(v, prop.schema, prop.at, p, where.at, state.line, sample);
      }
    };
    for (const i of indexes) walk(samples[i].response, target.schema, target.at, "", "", target.line, i);

    for (const [path, f] of fields) {
      const found = report.fields.find((r) => r.endpoint === endpoint && r.path === path);
      const rule = found && found.clauses.length > 0 ? found : undefined;
      const add = (kind: FindingKind, evidence: Evidence[], more: Partial<Finding> = {}) =>
        findings.push({
          kind, endpoint, path, line: f.line, evidence,
          checked: found
            ? found.present + found.absent
            : new Set([...f.present, ...f.absent].map((e) => e.sample)).size,
          ...(rule ? { rule, note: docNote(report, rule) } : {}),
          ...more,
        });
      if (!f.documented) {
        add("undocumented", f.present);
        continue;
      }
      if (f.required && f.absent.length > 0) add("missing-required", f.absent);
      if (f.wrong.length > 0) {
        add("wrong-type", f.wrong.map(({ sample, at }) => ({ sample, at })), {
          expected: [...(f.types ?? [])].join(" or "),
          actual: [...new Set(f.wrong.map((w) => w.type))].join(" or "),
        });
      }
      if (f.present.length === 0 && !f.required) add("never-seen", []);
      if (!f.required && rule && !mentionsRule(f.description, report, rule)) add("undocumented-condition", f.present);
    }
  }
  return findings.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.line ?? 0) - (b.line ?? 0));
}
