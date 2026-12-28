import assert from "node:assert/strict";
import { test } from "node:test";
import { compareVersions, describeRule, docNote, infer, nextProbes, parseSamples, predicts, SampleError } from "../src/index.ts";
import type { Json, Sample } from "../src/index.ts";
import { callShop, COUNTRIES, fullGrid, HIDDEN_RULES, makeRandom, ORDERS, RANDOM_FIELDS, VERSIONS } from "../src/shop.ts";

const s = (country: string, appVersion: string, response: Json): Sample => ({ endpoint: "GET /x", country, appVersion, response });
const times = (n: number, rows: Sample[]) => Array.from({ length: n }, () => rows).flat();
const find = (samples: Sample[], path: string, options = {}) => {
  const report = infer(samples, options);
  return { report, field: report.fields.find((f) => f.path === path)! };
};

test("finds all 10 hidden rules and never explains random fields", () => {
  const report = infer(fullGrid(makeRandom(1)));
  for (const rule of HIDDEN_RULES) {
    const f = report.fields.find((x) => x.endpoint === rule.endpoint && x.path === rule.path)!;
    assert.equal(f.status, "confirmed", rule.path);
    for (const c of COUNTRIES)
      for (const v of VERSIONS) assert.equal(predicts(report, f, c, v), rule.applies(c, v), `${rule.path} ${c} ${v}`);
  }
  for (const r of RANDOM_FIELDS) {
    assert.equal(report.fields.find((x) => x.endpoint === r.endpoint && x.path === r.path)!.status, "unexplained");
  }
});

test("asks for exactly the missing request, which then confirms the rule", () => {
  const random = makeRandom(7);
  const before = fullGrid(random).filter((x) => !(x.endpoint === ORDERS && x.country === "KR" && x.appVersion === "3.1"));
  const a = find(before, "couponId");
  assert.equal(a.field.status, "tentative");
  assert.deepEqual(nextProbes(a.report).map((p) => [p.endpoint, p.country, p.version, p.settles]), [[ORDERS, "KR", "3.1", ["couponId"]]]);
  const b = find([...before, callShop(ORDERS, "KR", "3.1", random)], "couponId");
  assert.equal(b.field.status, "confirmed");
  assert.equal(describeRule(b.report, b.field), "country is KR and app version is 3.2 or later");
  assert.match(docNote(b.report, b.field), /^Returned only when country is KR/);
});

test("the missing request can also move the boundary", () => {
  const base = times(5, [s("KR", "3.0", {}), s("KR", "3.2", { a: 1 }), s("US", "3.0", {}), s("US", "3.1", {}), s("US", "3.2", {})]);
  assert.equal(find(base, "a").field.status, "tentative");
  const { report, field } = find([...base, s("KR", "3.1", { a: 1 })], "a");
  assert.equal(field.status, "confirmed");
  assert.equal(field.clauses[0].from, "3.1");
  assert.ok(predicts(report, field, "KR", "3.1"));
});

test("does not mix up country and version when both could explain it", () => {
  const { report, field } = find([s("KR", "3.2", { a: 1 }), s("US", "3.0", {})], "a");
  assert.equal(field.status, "tentative");
  assert.equal(nextProbes(report).length, 2);
});

test("null counts as present; a missing parent says nothing about the child", () => {
  const { report } = find([s("KR", "3.2", { a: null }), s("KR", "3.2", { a: { b: 1 } }), s("KR", "3.2", { a: { b: 2 } })], "a");
  assert.ok(report.fields.every((f) => f.status === "always"));
  assert.equal(report.fields.find((f) => f.path === "a.b")!.present, 2);
});

test("empty arrays say nothing about item fields", () => {
  const { field } = find([s("KR", "3.0", { items: [] }), s("KR", "3.2", { items: [{ a: 1 }] })], "items[].a");
  assert.equal(field.status, "always");
});

test("a known but unsampled version reopens the question", () => {
  const base = times(6, [s("KR", "3.0", {}), s("KR", "3.2", { a: 1 })]);
  assert.equal(find(base, "a").field.status, "confirmed");
  assert.equal(find(base, "a", { knownVersions: ["3.1"] }).field.status, "tentative");
});

test("versions compare as numbers", () => {
  assert.ok(compareVersions("3.10", "3.9") > 0);
  assert.equal(parseSamples('[{"endpoint":"e","country":"kr","appVersion":"3.2.0","response":{}}]')[0].appVersion, "3.2");
});

test("bad input gives readable problems", () => {
  for (const text of ["{", "{}", "[]", "[1]", '[{"endpoint":"e","country":"KR","appVersion":"latest","response":{}}]', '[{"endpoint":"e","country":"KR","appVersion":"3.2"}]'])
    assert.throws(() => parseSamples(text), SampleError);
});

test("one lucky match is not enough to confirm; it asks to repeat", () => {
  const { report, field } = find([s("KR", "3.0", {}), s("KR", "3.2", { a: 1 })], "a");
  assert.equal(field.status, "tentative");
  assert.equal(field.open[0].why, "repeat");
  assert.equal(nextProbes(report).length, 1);
});

test("checks each country's boundary before calling a rollout shared", () => {
  const rows = times(6, [s("JP", "3.0", {}), s("JP", "3.1", {}), s("JP", "3.2", { a: 1 }), s("KR", "3.0", {}), s("KR", "3.2", { a: 1 })]);
  const { field } = find(rows, "a");
  assert.equal(field.status, "tentative");
  assert.deepEqual(field.open.map((o) => [o.country, o.version, o.why]), [["KR", "3.1", "boundary"]]);
  const later = find([...rows, s("KR", "3.1", { a: 1 })], "a").field;
  assert.equal(later.clauses.length, 2);
});
