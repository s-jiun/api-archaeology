/// <reference types="vite/client" />
import "./blindspot.css";
import { t, initLanguage } from "../i18n.ts";
import { compareRelease } from "../../src/blindspot.ts";
import type { ReleaseReport, CheckStatus } from "../../src/blindspot.ts";
import { parseReleaseSamples } from "../../src/samples.ts";
import type { Sample } from "../../src/samples.ts";
import baselineDemo from "../../samples/release-baseline.json" with { type: "json" };
import candidateDemo from "../../samples/release-candidate.json" with { type: "json" };

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const labels = (status: CheckStatus) => ({passed:t("Passed","통과"),changed:t("Changed","변경"),untested:t("Untested","미검사"),insufficient:t("Insufficient","근거 부족")})[status];
let report: ReleaseReport | undefined;
let latestAnalysis = 0;
let baseline: Sample[] = [], candidate: Sample[] = [];
const text = (tag: string, content: string, className = "") => {
  const node = document.createElement(tag); node.textContent = content; node.className = className; return node;
};
function evidenceButton(which: "baseline" | "candidate", index: number) {
  const button = text("button", `${which === "baseline" ? t("Baseline","기준") : t("Candidate","후보")} #${index+1}`, "link") as HTMLButtonElement;
  button.type = "button";
  button.onclick = () => {
    const sample = (which === "baseline" ? baseline : candidate)[index];
    if (!sample) return;
    const detail = element<HTMLDetailsElement>("evidence");
    detail.hidden = false; detail.open = true;
    element("evidence-title").textContent = `${which === "baseline" ? t("Baseline","기준") : t("Candidate","후보")} ${t("sample","샘플")} #${index+1}`;
    element("evidence-body").textContent = JSON.stringify(sample, null, 2);
    detail.scrollIntoView({block:"nearest"});
  };
  return button;
}
function count(c: { present: number; absent: number; unknown: number }) {
  return c.present + c.absent === 0 ? t("— (no evidence)","— (근거 없음)") : `${c.present}/${c.present+c.absent}${c.unknown ? ` (+${c.unknown} unknown)` : ""}`;
}
function renderChecks() {
  const tbody = element("checks"); tbody.replaceChildren();
  if (!report) return;
  for (const c of report.checks.filter(c => c.status !== "passed" || element<HTMLInputElement>("passed").checked)) {
    const row = document.createElement("tr");
    row.append(text("td", `${c.endpoint}\n${c.country} · v${c.version}`), text("td", c.path, "mono"),
      text("td",c.expected), text("td",count(c.baseline)), text("td", count(c.candidate)));
    const status = document.createElement("td"); status.append(text("span",labels(c.status),`badge ${c.status}`)); row.append(status);
    const evidence = document.createElement("td"); evidence.append(evidenceButton("baseline",c.baselineSample));
    if (c.counterexample !== undefined) evidence.append(evidenceButton("candidate",c.counterexample));
    row.append(evidence); tbody.append(row);
  }
  if (!tbody.children.length) {
    const row = document.createElement("tr"); const cell = text("td",t("No checks match this filter.","조건에 맞는 검사가 없습니다.")) as HTMLTableCellElement;
    cell.colSpan = 7; row.append(cell); tbody.append(row);
  }
}
function analyze(before: Sample[], after: Sample[], source: string) {
  const result = compareRelease(before, after);
  baseline = before; candidate = after; report = result;
  element("source").textContent = source;
  element("error").hidden = true; element("results").hidden = false; element("retests").hidden = false;
  element("evidence").hidden = true; element("evidence-body").replaceChildren();
  element("summary").textContent = `${result.baselineSamples} ${t("baseline samples","기준 샘플")} · ${result.candidateSamples} ${t("candidate samples","후보 샘플")} · ${result.baselineCohorts} ${t("observed baseline cohorts","관측 기준 그룹")}`;
  const metrics = element("metrics"); metrics.replaceChildren();
  for (const status of ["changed","untested","insufficient","passed"] as const) {
    const card = text("div","",`metric ${status}`);
    card.append(text("strong",String(result.checks.filter(c=>c.status===status).length)),text("span",labels(status)));
    metrics.append(card);
  }
  renderChecks();
  const unknown = element("unverified"); unknown.replaceChildren();
  for (const [heading, cohorts] of [[t("No stable baseline expectation","안정적인 기준 기대값 없음"),result.noExpectationCohorts],[t("Candidate-only cohorts (no baseline)","후보에만 존재하는 그룹"),result.candidateOnlyCohorts]] as const) {
    if (!cohorts.length) continue;
    unknown.append(text("h3",heading));
    const list = document.createElement("ul");
    for (const c of cohorts) list.append(text("li",`${c.endpoint} · ${c.country} v${c.version}`));
    unknown.append(list);
  }
  const probes = element("probes"); probes.replaceChildren();
  if (!result.retests.length) probes.append(text("li",t("No additional tests identified for the established expectations.","추가 검사가 필요하지 않습니다.")));
  for (const r of result.retests) {
    const li = document.createElement("li");
    li.append(text("strong",`${r.endpoint} · ${r.country} v${r.version}`),text("p",`${r.changed} ${labels("changed")} · ${r.untested} ${labels("untested")} · ${r.insufficient} ${labels("insufficient")}: ${r.paths.join(", ")}`),...r.samples.map(s => evidenceButton("baseline",s.index)));
    probes.append(li);
  }
}
function demo() {
  latestAnalysis++;
  element<HTMLFormElement>("upload").reset();
  analyze(parseReleaseSamples(JSON.stringify(baselineDemo)),parseReleaseSamples(JSON.stringify(candidateDemo), true),t("Synthetic parcel API demo · no real user data","가상 배송 API 예시 · 실제 사용자 데이터 없음"));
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
    analyze(parseReleaseSamples(b),parseReleaseSamples(a,true),`${t("Local files","로컬 파일")}: ${before.name} / ${after.name}`);
  } catch (error) {
    if (analysis !== latestAnalysis) return;
    element("error").textContent = (error as Error).message; element("error").hidden = false;
    element("results").hidden = true; element("retests").hidden = true; element("evidence").hidden = true;
    report = undefined; baseline = []; candidate = []; element("source").textContent = "";
  }
};
initLanguage(() => { if(report) { const source=element("source").textContent ?? ""; analyze(baseline,candidate,source.startsWith("Local files:") || source.startsWith("로컬 파일:") ? `${t("Local files","로컬 파일")}: ${source.slice(source.indexOf(":")+1).trim()}` : t("Synthetic parcel API demo · no real user data","가상 배송 API 예시 · 실제 사용자 데이터 없음")); } });
demo();
