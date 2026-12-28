import test from "node:test";
import assert from "node:assert/strict";
import { compareRelease } from "../src/blindspot.ts";
import type { Sample, Json } from "../src/samples.ts";
import { parseReleaseSamples } from "../src/samples.ts";
const samples = (country: string, version: string, response: Json, n = 3, endpoint = "GET /parcels/{id}"): Sample[] =>
  Array.from({length:n}, () => ({endpoint, country, appVersion:version, response}));
const field = (r: ReturnType<typeof compareRelease>, country: string, version: string, path = "pickupWindow") => r.checks.find(c => c.country === country && c.version === version && c.path === path);
test("unchanged endpoint, hidden cohort loss, and missing cohort are distinct", () => {
  const old = [...samples("KR","1.0",{pickupWindow:null}), ...samples("JP","1.0",{pickupWindow:"AM"}), ...samples("KR","2.0",{pickupWindow:"PM"})];
  const next = [...samples("KR","1.0",{}),...samples("KR","2.0",{pickupWindow:"AM"})];
  const r = compareRelease(old,next);
  assert.equal(field(r,"KR","1.0")?.status,"changed");
  assert.equal(field(r,"KR","1.0")?.counterexample,0);
  assert.equal(field(r,"JP","1.0")?.status,"untested");
  assert.equal(field(r,"KR","2.0")?.status,"passed");
  assert.equal(r.retests[0].country,"KR");
  assert.equal(r.retests[0].baselineSample,0);
});
test("a missing nested container is not a negative observation; null is present", () => {
  const r = compareRelease(samples("KR","1.0",{data:{pickupWindow:null}}),samples("KR","1.0",{data:null}));
  assert.equal(field(r,"KR","1.0","data.pickupWindow")?.status,"untested");
  assert.equal(field(r,"KR","1.0","data.pickupWindow")?.candidate.unknown,3);
  assert.equal(field(r,"KR","1.0","data")?.status,"passed");
});
test("a single matching sample is insufficient; a single mismatch is evidence", () => {
  const old = samples("KR","1.0",{pickupWindow:null});
  assert.equal(field(compareRelease(old,samples("KR","1.0",{pickupWindow:null},1)),"KR","1.0")?.status,"insufficient");
  assert.equal(field(compareRelease(old,samples("KR","1.0",{},1)),"KR","1.0")?.status,"changed");
});
test("mixed and sparse baseline fields are not promoted to expectations", () => {
  const old = [...samples("KR","1.0",{pickupWindow:null},2),...samples("KR","1.0",{},1),...samples("JP","1.0",{pickupWindow:null},1)];
  const r = compareRelease(old,old);
  assert.equal(r.checks.length,0);
  assert.equal(r.noExpectationCohorts.length,2);
});
test("expected absence is checked; candidate-only cohorts are listed without passes", () => {
  const old = [...samples("KR","1",{}),...samples("JP","1.0",{pickupWindow:null})];
  const next = [...samples("kr","v1.0.0",{pickupWindow:null}),...samples("US","2.0",{pickupWindow:null})];
  const r = compareRelease(old,next);
  assert.equal(field(r,"KR","1.0")?.expected,"absent");
  assert.equal(field(r,"KR","1.0")?.status,"changed");
  assert.deepEqual(r.candidateOnlyCohorts.map(c=>c.country),["US"]);
});
test("endpoint isolation and minimum validation", () => {
  const a = samples("KR","1.0",{pickupWindow:null});
  const b = samples("KR","1.0",{},3,"GET /different");
  const r = compareRelease(a,b);
  assert.equal(r.checks.length,1);
  assert.equal(r.checks[0].status,"untested");
  assert.throws(()=>compareRelease(a,b,{minSamples:0}), /positive integer/);
});

test("different nested fields can require different representative samples", () => {
  const old = [...samples("KR","1.0",{a:{field:true}}),...samples("KR","1.0",{b:{field:true}})];
  const r = compareRelease(old, []);
  assert.equal(r.retests.length,1);
  assert.equal(r.retests[0].samples.length,2);
  assert.deepEqual(r.retests[0].samples.map(s=>s.index),[0,3]);
});

test("JSONL and empty candidate arrays; original validation preserved", () => {
  const old = samples("KR","1.0",{pickupWindow:null});
  assert.deepEqual(parseReleaseSamples(old.map(s=>JSON.stringify(s)).join("\n")),old);
  assert.deepEqual(parseReleaseSamples("[]",true),[]);
  assert.throws(()=>parseReleaseSamples("[]"));
  assert.throws(()=>parseReleaseSamples("broken"), /invalid JSON/);
  assert.equal(field(compareRelease(old,parseReleaseSamples("[]",true)),"KR","1.0")?.status,"untested");
});

test("evidence uses the first matching sample even with missing parents and dotted keys", () => {
  const old = samples("KR","1.0",{data:{pickupWindow:null}});
  const next = [
    ...samples("KR","1.0",{},1),
    ...samples("KR","1.0",{"data.pickupWindow":null},1),
    ...samples("KR","1.0",{data:{pickupWindow:null}},1),
    ...samples("KR","1.0",{data:{}},1),
    ...samples("KR","1.0",{data:{pickupWindow:null}},1),
    ...samples("KR","1.0",{data:{}},1),
  ];
  const check = field(compareRelease(old,next),"KR","1.0","data.pickupWindow");
  assert.deepEqual(check?.candidate,{present:3,absent:2,unknown:1});
  assert.equal(check?.baselineSample,0);
  assert.equal(check?.counterexample,3);
});
