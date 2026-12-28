import { t, language, initLanguage } from "./i18n.ts";
import {
  compareSpec, describeRule, infer, nextProbes, parseSamples, parseSpec, readFields, SampleError, SpecError,
} from "../src/index.ts";
import type { FieldReport, Finding, Report, Sample, Spec } from "../src/index.ts";
import demoSamples from "../samples/before.json?raw";
import demoSpec from "../samples/openapi.yaml?raw";
import demoAnswer from "../samples/one-more-request.json?raw";

const $ = (id: string) => document.getElementById(id)!;
const esc = (x: unknown) =>
  String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const STATUS = { confirmed: ["Confirmed","확인됨"], tentative: ["Tentative","추정"], unexplained: ["Unexplained","설명 안 됨"], always: ["Always present","항상 있음"] };
const ORDER = ["tentative", "confirmed", "unexplained", "always"];

let samples: Sample[] = [];
let samplesName = "";
let spec: Spec | null = null;
let specName = "";
let demo = false;
let report: Report;
let selected = "";

const keyOf = (f: FieldReport) => JSON.stringify([f.endpoint, f.path]);

function showError(e: unknown) {
  if (!(e instanceof SampleError || e instanceof SpecError)) console.error(e);
  $("error").textContent = e instanceof Error ? e.message : String(e);
  $("error").hidden = false;
}

function ruleText(f: FieldReport) {
  const n = f.present + f.absent;
  if (f.status === "always") return t(`Present in all ${n} samples`, `샘플 ${n}건에 모두 있음`);
  if (f.status === "unexplained") return t(`Not explained by country or version (${f.present}/${n} present)`, `국가·버전으로 설명 안 됨 (${f.present}/${n}건에만 있음)`);
  return `${describeRule(report, f, language)} (${n}/${n} ${t("matched","건 일치")})`;
}

function renderFields() {
  const fields = [...report.fields].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  if (!fields.some((f) => keyOf(f) === selected)) selected = fields[0] ? keyOf(fields[0]) : "";
  const row = (f: FieldReport) =>
    `<li><button type="button" class="field" data-key="${esc(keyOf(f))}" aria-pressed="${keyOf(f) === selected}">
      <span class="tag ${f.status}">${t(STATUS[f.status][0],STATUS[f.status][1])}</span> <b>${esc(f.path)}</b>
      <small>${esc(f.endpoint)}</small><span>${esc(ruleText(f))}</span></button></li>`;
  const main = fields.filter((f) => f.status !== "always");
  const always = fields.filter((f) => f.status === "always");
  $("fields").innerHTML =
    (main.length ? `<ul>${main.map(row).join("")}</ul>` : `<p>${t("No conditional fields.","조건부로 나오는 필드가 없습니다.")}</p>`) +
    (always.length ? `<details><summary>${t(`Always present (${always.length})`,`항상 있는 필드 ${always.length}개`)}</summary><ul>${always.map(row).join("")}</ul></details>` : "");
}

/** Country x version counts for one field, using the engine's own definition of "absent". */
function renderDetail() {
  const f = report.fields.find((x) => keyOf(x) === selected);
  if (!f) return void ($("detail").innerHTML = "");
  const rows = samples.filter((s) => s.endpoint === f.endpoint).map((s) => ({ s, seen: readFields(s.response) }));
  const parent = rows.map((r) => r.seen.fields.get(f.path)).find((p) => p !== undefined)!;
  const cells = new Map<string, { yes: number; no: number }>();
  for (const { s, seen } of rows) {
    const k = `${s.country} ${s.appVersion}`;
    const cell = cells.get(k) ?? { yes: 0, no: 0 };
    if (seen.fields.has(f.path)) cell.yes++;
    else if (seen.containers.has(parent)) cell.no++;
    cells.set(k, cell);
  }
  const td = (c: string, v: string) => {
    const { yes, no } = cells.get(`${c} ${v}`) ?? { yes: 0, no: 0 };
    const open = f.open.some((o) => o.country === c && o.version === v);
    const kind = yes && no ? "mixed" : yes ? "yes" : no ? "no" : "none";
    const text = yes && no ? `${yes}/${yes + no}` : yes ? t("Present","있음") : no ? t("Absent","없음") : "?";
    return `<td class="${kind}${open ? " open" : ""}" title="${esc(c)} ${esc(v)}: ${t(`${yes} of ${yes+no} present`,`${yes+no}건 중 ${yes}건에 있음`)}">${text}</td>`;
  };
  $("detail").innerHTML = `<h3>${esc(f.path)}</h3><p>${esc(f.endpoint)}<br>${esc(ruleText(f))}</p>
    <div class="scroll"><table class="grid"><thead><tr><th scope="col">${t("Country / App","국가 / 앱")}</th>${report.versions
      .map((v) => `<th scope="col">${esc(v)}</th>`).join("")}</tr></thead><tbody>${report.countries
      .map((c) => `<tr><th scope="row">${esc(c)}</th>${report.versions.map((v) => td(c, v)).join("")}</tr>`)
      .join("")}</tbody></table></div>
    <p class="hint">${t("? indicates no observable samples.","?는 이 필드를 확인할 샘플이 없는 칸입니다.")}${f.open.length ? t(" Check outlined cells to refine the rule."," 테두리로 표시한 칸을 확인하면 규칙이 더 분명해집니다.") : ""}</p>`;
}

function renderProbes() {
  const probes = nextProbes(report);
  const answer = parseSamples(demoAnswer)[0];
  $("probes").innerHTML = probes.length
    ? `<p>${t("Send these requests and paste responses to refine the rules.","이 요청을 보내고 응답을 붙여넣으면 규칙을 다시 계산합니다.")}</p>` +
      probes.map((p, i) => {
        const isDemo = demo && p.endpoint === answer.endpoint && p.country === answer.country && p.version === answer.appVersion;
        return `<form class="probe" data-i="${i}"><h3>${esc(p.endpoint)}</h3>
          <p>${t("Country","국가")} <b>${esc(p.country)}</b>, ${t("App","앱")} <b>${esc(p.version)}</b>. ${t("Fields to verify:","확인할 필드:")} ${p.settles.map(esc).join(", ")}</p>
          <label for="answer-${i}">${t("Response JSON","응답 JSON")}${isDemo ? t(" (sample response prefilled)"," (예시 응답을 채워 두었습니다)") : ""}</label>
          <textarea id="answer-${i}" rows="5" spellcheck="false" required>${isDemo ? esc(JSON.stringify(answer.response, null, 2)) : ""}</textarea>
          <p class="bad" role="alert"></p><button>${t("Add response","응답 추가")}</button></form>`;
      }).join("")
    : `<p>${t("No additional requests.","더 확인할 요청이 없습니다.")}</p>`;
  $("probes").querySelectorAll("form").forEach((form) =>
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const p = probes[Number(form.dataset.i)];
      try {
        const response = JSON.parse(form.querySelector("textarea")!.value);
        const added = parseSamples(JSON.stringify([{ endpoint: p.endpoint, country: p.country, appVersion: p.version, response }]));
        const next = [...samples, ...added];
        selected = JSON.stringify([p.endpoint, p.settles[0]]);
        update(next, spec);
      } catch (err) {
        form.querySelector(".bad")!.textContent = `${t("Cannot read response","응답을 읽을 수 없습니다")}: ${(err as Error).message}`;
      }
    }),
  );
}

function say(f: Finding) {
  const n = `${new Set(f.evidence.map((e) => e.sample)).size}/${f.checked}${t(" samples","건")}`;
  switch (f.kind) {
    case "endpoint-not-in-spec": return t("Undocumented endpoint","문서에 없는 엔드포인트");
    case "undocumented": return t(`Undocumented field present in ${n}`,`문서에 없는 필드인데 ${n}에 있음`);
    case "missing-required": return t(`Required field missing in ${n}`,`문서엔 필수, 실제로는 ${n}에 없음`);
    case "wrong-type": return t(`Expected ${f.expected}, observed ${f.actual} (${n})`,`문서엔 ${f.expected}, 실제로는 ${f.actual} (${n})`);
    case "undocumented-condition": return t("Undocumented condition","조건이 있는데 문서에 안 적혀 있음");
    case "never-seen": return t(`Not seen in any of ${f.checked} samples`,`샘플 ${f.checked}건 어디에도 없음`);
  }
}

function renderFindings(findings: Finding[] | null) {
  if (!findings) return void ($("findings").innerHTML = `<p>${t("Select an OpenAPI file to compare responses.","OpenAPI 파일을 선택하면 응답 샘플과 비교합니다.")}</p>`);
  $("findings").innerHTML = findings.length
    ? `<ol>${findings.map((f) => {
        const e = f.evidence[0];
        return `<li><h3>${esc(f.path || f.endpoint)}</h3><p>${esc(say(f))}</p>
          <p class="hint">${esc(f.endpoint)}${f.line === null ? "" : t(`, document line ${f.line}`,`, 문서 ${f.line}번째 줄`)}${
            e ? t(`, evidence: sample #${e.sample+1} at ${esc(e.at || "whole response")}`,`, 근거: 샘플 #${e.sample+1}의 ${esc(e.at || "응답 전체")}`) : ""}</p>${
          e ? `<details><summary>${t(`View sample #${e.sample+1}`,`샘플 #${e.sample+1} 보기`)}</summary><pre>${esc(JSON.stringify(samples[e.sample], null, 2))}</pre></details>` : ""}${
          f.note ? `<p>${t("Suggested documentation","문서에 붙여넣을 문구")}</p><pre class="note">${esc(f.note)}</pre>` : ""}</li>`;
      }).join("")}</ol>`
    : `<p>${t("No documentation discrepancies.","문서와 다른 곳이 없습니다.")}</p>`;
}

/** Computes everything first, so bad input leaves the current results in place. */
function update(nextSamples: Sample[], nextSpec: Spec | null, names: { demo?: boolean; samples?: string; spec?: string } = {}) {
  const nextReport = infer(nextSamples);
  const findings = nextSpec ? compareSpec(nextSpec, nextSamples, nextReport) : null;
  samples = nextSamples;
  spec = nextSpec;
  report = nextReport;
  demo = names.demo ?? demo;
  samplesName = names.samples ?? samplesName;
  specName = names.spec ?? specName;
  $("error").hidden = true;
  $("source").textContent =
    `${demo ? t("Demo data (synthetic shopping API)","예시 데이터(가상의 쇼핑몰 API)") : samplesName}: ${t(`${samples.length} samples, ${report.countries.length} countries, ${report.versions.length} app versions`,`샘플 ${samples.length}건, 국가 ${report.countries.length}개, 앱 버전 ${report.versions.length}개`)}` +
    (spec ? t(`. Spec: ${specName}`,`. 문서: ${specName}`) : t(". No specification",". 비교할 문서 없음"));
  renderFields();
  renderDetail();
  renderProbes();
  renderFindings(findings);
}

function loadDemo() {
  selected = "";
  update(parseSamples(demoSamples), parseSpec(demoSpec), { demo: true, spec: "openapi.yaml" });
}

$("fields").addEventListener("click", (e) => {
  const button = (e.target as Element).closest<HTMLElement>(".field");
  if (!button) return;
  selected = button.dataset.key!;
  document.querySelectorAll<HTMLElement>(".field").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
  renderDetail();
});
$("demo").addEventListener("click", loadDemo);
$("samples-file").addEventListener("change", async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const next = parseSamples(await file.text());
    const keep = demo ? null : spec; // the demo document does not describe the user's API
    update(next, keep, { demo: false, samples: file.name });
  } catch (err) {
    showError(err);
  }
  input.value = "";
});
$("spec-file").addEventListener("change", async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    update(samples, parseSpec(await file.text()), { spec: file.name });
  } catch (err) {
    showError(err);
  }
  input.value = "";
});

initLanguage(() => { const drafts = Array.from($("probes").querySelectorAll("textarea"), el => el.value); update(samples,spec); $("probes").querySelectorAll("textarea").forEach((el,i)=>{if(drafts[i]!==undefined) el.value=drafts[i];}); });
loadDemo();
