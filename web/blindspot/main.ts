/// <reference types="vite/client" />
import "./blindspot.css";
import { compareRelease } from "../../src/blindspot.ts";
import type { ReleaseReport, CheckStatus } from "../../src/blindspot.ts";
import { parseReleaseSamples } from "../../src/samples.ts";
import type { Sample } from "../../src/samples.ts";
import baselineDemo from "../../samples/release-baseline.json" with { type: "json" };
import candidateDemo from "../../samples/release-candidate.json" with { type: "json" };

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const labels: Record<CheckStatus, string> = {passed:"Passed", changed:"Changed", untested:"Untested", insufficient:"Insufficient"};
let report: ReleaseReport | undefined;
let latestAnalysis = 0;
let baseline: Sample[] = [], candidate: Sample[] = [];
const text = (tag: string, content: string, className = "") => {
  const node = document.createElement(tag); node.textContent = content; node.className = className; return node;
};
function evidenceButton(which: "baseline" | "candidate", index: number) {
  const button = text("button", `${which} #${index+1}`, "link") as HTMLButtonElement;
  button.type = "button";
  button.onclick = () => {
    const sample = (which === "baseline" ? baseline : candidate)[index];
    if (!sample) return;
    const detail = element<HTMLDetailsElement>("evidence");
    detail.hidden = false; detail.open = true;
    element("evidence-title").textContent = `${which} sample #${index+1}`;
    element("evidence-body").textContent = JSON.stringify(sample, null, 2);
    detail.scrollIntoView({block:"nearest"});
  };
  return button;
}
function count(c: { present: number; absent: number; unknown: number }) {
  return c.present + c.absent === 0 ? "— (no evidence)" : `${c.present}/${c.present+c.absent}${c.unknown ? ` (+${c.unknown} unknown)` : ""}`;
}
function renderChecks() {
  const tbody = element("checks"); tbody.replaceChildren();
  if (!report) return;
  for (const c of report.checks.filter(c => c.status !== "passed" || element<HTMLInputElement>("passed").checked)) {
    const row = document.createElement("tr");
    row.append(text("td", `${c.endpoint}\n${c.country} · v${c.version}`), text("td", c.path, "mono"),
      text("td",c.expected), text("td",count(c.baseline)), text("td", count(c.candidate)));
    const status = document.createElement("td"); status.append(text("span",labels[c.status],`badge ${c.status}`)); row.append(status);
    const evidence = document.createElement("td"); evidence.append(evidenceButton("baseline",c.baselineSample));
    if (c.counterexample !== undefined) evidence.append(evidenceButton("candidate",c.counterexample));
    row.append(evidence); tbody.append(row);
  }
  if (!tbody.children.length) {
    const row = document.createElement("tr"); const cell = text("td","No checks match this filter.") as HTMLTableCellElement;
    cell.colSpan = 7; row.append(cell); tbody.append(row);
  }
}
function analyze(before: Sample[], after: Sample[], source: string) {
  const result = compareRelease(before, after);
  baseline = before; candidate = after; report = result;
  element("source").textContent = source;
  element("error").hidden = true; element("results").hidden = false; element("retests").hidden = false;
  element("evidence").hidden = true; element("evidence-body").replaceChildren();
  element("summary").textContent = `${result.baselineSamples} baseline samples · ${result.candidateSamples} candidate samples · ${result.baselineCohorts} observed baseline cohorts`;
  const metrics = element("metrics"); metrics.replaceChildren();
  for (const status of ["changed","untested","insufficient","passed"] as const) {
    const card = text("div","",`metric ${status}`);
    card.append(text("strong",String(result.checks.filter(c=>c.status===status).length)),text("span",labels[status]));
    metrics.append(card);
  }
  renderChecks();
  const unknown = element("unverified"); unknown.replaceChildren();
  for (const [heading, cohorts] of [["No stable baseline expectation",result.noExpectationCohorts],["Candidate-only cohorts (no baseline)",result.candidateOnlyCohorts]] as const) {
    if (!cohorts.length) continue;
    unknown.append(text("h3",heading));
    const list = document.createElement("ul");
    for (const c of cohorts) list.append(text("li",`${c.endpoint} · ${c.country} v${c.version}`));
    unknown.append(list);
  }
  const probes = element("probes"); probes.replaceChildren();
  if (!result.retests.length) probes.append(text("li","No additional tests identified for the established expectations."));
  for (const r of result.retests) {
    const li = document.createElement("li");
    li.append(text("strong",`${r.endpoint} · ${r.country} v${r.version}`),text("p",`${r.changed} changed · ${r.untested} untested · ${r.insufficient} insufficient: ${r.paths.join(", ")}`),...r.samples.map(s => evidenceButton("baseline",s.index)));
    probes.append(li);
  }
}
function demo() {
  latestAnalysis++;
  element<HTMLFormElement>("upload").reset();
  analyze(parseReleaseSamples(JSON.stringify(baselineDemo)),parseReleaseSamples(JSON.stringify(candidateDemo), true),"Synthetic parcel API demo · no real user data");
}
element("demo").onclick = demo;
element("passed").onchange = renderChecks;
element<HTMLFormElement>("upload").onsubmit = async (event) => {
  event.preventDefault();
  const before = element<HTMLInputElement>("baseline").files?.[0], after = element<HTMLInputElement>("candidate").files?.[0];
  if (!before || !after) return;
  const analysis = ++latestAnalysis;
  try {
    const [b,a] = await Promise.all([before.text(),after.text()]);
    if (analysis !== latestAnalysis) return;
    analyze(parseReleaseSamples(b),parseReleaseSamples(a,true),`Local files: ${before.name} / ${after.name}`);
  } catch (error) {
    if (analysis !== latestAnalysis) return;
    element("error").textContent = (error as Error).message; element("error").hidden = false;
    element("results").hidden = true; element("retests").hidden = true; element("evidence").hidden = true;
    report = undefined; baseline = []; candidate = []; element("source").textContent = "";
  }
};
demo();
