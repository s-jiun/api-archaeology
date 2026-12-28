import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compareSpec, infer, parseSamples, parseSpec, SpecError } from "../src/index.ts";
import type { Json } from "../src/index.ts";

const read = (name: string) => readFileSync(new URL(`../samples/${name}`, import.meta.url), "utf8");
const spec = (schema: object, components = {}) =>
  parseSpec(JSON.stringify({ openapi: "3.1.0", paths: { "/x/{a}": { get: { responses: { 200: { content: { "application/json": { schema } } } } } } }, components }, null, 1));
const run = (schema: object, responses: Json[], components = {}) => {
  const samples = responses.map((response) => ({ endpoint: "GET /x/{b}", country: "KR", appVersion: "3.0", response }));
  return compareSpec(spec(schema, components), samples, infer(samples)).map((f) => [f.kind, f.path]);
};

test("finds exactly the six planted mistakes, with correct lines and evidence", () => {
  const samples = parseSamples(read("after.json"));
  const text = read("openapi.yaml");
  const findings = compareSpec(parseSpec(text), samples, infer(samples));
  assert.deepEqual(findings.map((f) => [f.kind, f.path]), [
    ["missing-required", "couponId"], ["wrong-type", "total"], ["wrong-type", "nickname"],
    ["undocumented", "invoiceUrl"], ["undocumented-condition", "loyaltyTier"], ["never-seen", "trackingNumber"],
  ]);
  const lines = text.split("\n");
  for (const f of findings) {
    const line = lines[f.line! - 1];
    assert.ok(f.kind === "undocumented" ? line.includes("schema") : line.includes(`${f.path}:`), `${f.path}: ${line}`);
  }
  const byPath = (p: string) => findings.find((f) => f.path === p)!;
  for (const e of byPath("couponId").evidence) assert.ok(!("couponId" in (samples[e.sample].response as object)));
  for (const e of byPath("nickname").evidence) assert.equal((samples[e.sample].response as any).nickname, null);
  assert.ok(byPath("invoiceUrl").checked > byPath("invoiceUrl").evidence.length);
  assert.match(byPath("couponId").note!, /country is KR and app version is 3\.2 or later/);
});

test("a correct spec gives no findings", () => {
  assert.deepEqual(run({ type: "object", required: ["a"], properties: { a: { type: ["string", "null"] }, n: { type: "number" } } }, [{ a: null, n: 1 }, { a: "x", n: 1.5 }]), []);
});

test("follows $ref, allOf and arrays, and points inside the array", () => {
  const schema = { allOf: [{ $ref: "#/components/schemas/Base" }, { type: "object", properties: { list: { type: "array", items: { $ref: "#/components/schemas/Item" } } } }] };
  const components = { schemas: { Base: { type: "object", required: ["id"], properties: { id: { type: "string" } } }, Item: { type: "object", required: ["k"], properties: { k: { type: "string" } } } } };
  const samples = [{ endpoint: "GET /x/1", country: "KR", appVersion: "3.0", response: { id: "1", list: [{ k: "a" }, { z: 1 }] } }].map((s) => ({ ...s, endpoint: "GET /x/{id}" }));
  const f = compareSpec(spec(schema, components), samples, infer(samples));
  assert.deepEqual(f.map((x) => [x.kind, x.path, x.evidence[0].at]), [["missing-required", "list[].k", "list[1].k"], ["undocumented", "list[].z", "list[1].z"]]);
});

test("oneOf requires only what all alternatives require", () => {
  const schema = { oneOf: [{ type: "object", required: ["t", "a"], properties: { t: { type: "string" }, a: { type: "string" } } }, { type: "object", required: ["t", "b"], properties: { t: { type: "string" }, b: { type: "string" } } }] };
  assert.deepEqual(run(schema, [{ t: "1", a: "x" }, { t: "2", b: "x" }]), []);
});

test("maps and self-referencing schemas are fine", () => {
  assert.deepEqual(run({ type: "object", additionalProperties: { type: "integer" } }, [{ x: 1 }]), []);
  const Node = { type: "object", properties: { child: { $ref: "#/components/schemas/Node" } } };
  assert.deepEqual(run({ $ref: "#/components/schemas/Node" }, [{ child: { child: {} } }], { schemas: { Node } }), [["never-seen", "child.child.child"]]);
});

test("keys named like built-ins are ordinary fields", () => {
  assert.deepEqual(run({ type: "object", required: ["toString"], properties: { toString: { type: "string" } } }, [{}]), [["missing-required", "toString"]]);
});

test("unknown endpoints and unreadable files are reported, not crashed on", () => {
  const samples = [{ endpoint: "GET /nope", country: "KR", appVersion: "3.0", response: {} }];
  assert.equal(compareSpec(spec({}), samples, infer(samples))[0].kind, "endpoint-not-in-spec");
  for (const t of ["", "a: [", "hello", "swagger: '2.0'\npaths: {}"]) assert.throws(() => parseSpec(t), SpecError);
  assert.throws(() => run({ $ref: "#/components/schemas/Gone" }, [{}]), SpecError);
});
