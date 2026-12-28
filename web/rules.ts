/// <reference types="vite/client" />
import {
  compareSpec, describeRule, infer, nextProbes, parseSamples, parseSpec, readFields, SampleError, SpecError,
} from "../src/index.ts";
import type { FieldReport, Finding, Probe, Report, Sample, Spec } from "../src/index.ts";
import demoSamples from "../samples/before.json?raw";
import demoSpec from "../samples/openapi.yaml?raw";
import demoAnswer from "../samples/one-more-request.json?raw";
import { TEXT, DASHBOARD_TEXT } from "./i18n.ts";
import type { Lang, PlainKey } from "./i18n.ts";

const $ = (id: string) => document.getElementById(id)!;
const esc = (x: unknown) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ORDER = ["tentative", "confirmed", "unexplained", "always"];

let lang: Lang = "en";
let t = TEXT[lang];
let samples: Sample[] = [];
let samplesName = "";
let spec: Spec | null = null;
let specName = "";
let demo = false;
let report: Report;
let findings: Finding[] | null = null;
let selected = "";
/** Field keys in list order. Kept while responses are added, so a badge changes in place. */
let order: string[] = [];
let error: Error | null = null;
/** Text typed into response boxes, so switching field or language does not lose it. */
const drafts = new Map<string, string>();
/** What the last added response changed. Cleared by the next action. */
let change: { fields: Map<string, FieldReport["status"]>; cells: Set<string> } | null = null;

const keyOf = (f: { endpoint: string; path: string }) => JSON.stringify([f.endpoint, f.path]);
const cellKey = (country: string, version: string) => `${country} ${version}`;
const probeKey = (p: Probe) => JSON.stringify([p.endpoint, p.country, p.version]);
const fieldOf = (key: string) => report.fields.find((f) => keyOf(f) === key);

function ruleText(f: FieldReport) {
  const n = f.present + f.absent;
  if (f.status === "always") return t.alwaysRule(n);
  if (f.status === "unexplained") return t.unexplainedRule(f.present, n);
  return t.rule(describeRule(report, f, lang), n);
}

const badge = (f: FieldReport) =>
  `<span class="tag ${f.status}${change?.fields.has(keyOf(f)) ? " changed" : ""}">${t[f.status]}</span>`;

function renderFields() {
  const fields = order.map((k) => fieldOf(k)!);
  const row = (f: FieldReport) =>
    `<li><button type="button" class="field" data-key="${esc(keyOf(f))}" aria-pressed="${keyOf(f) === selected}">
      ${badge(f)} <b>${esc(f.path)}</b><small>${esc(f.endpoint)}</small><span class="rule">${esc(ruleText(f))}</span></button></li>`;
  const main = fields.filter((f) => f.status !== "always");
  const always = fields.filter((f) => f.status === "always");
  const wasOpen = $("fields").querySelector("details")?.open;
  $("fields").innerHTML =
    (main.length ? `<ul>${main.map(row).join("")}</ul>` : `<p>${t.noConditional}</p>`) +
    (always.length
      ? `<details${wasOpen ? " open" : ""}><summary>${t.alwaysCount(always.length)}</summary><ul>${always.map(row).join("")}</ul></details>`
      : "");
}

/** Country x version counts for one field, using the engine's own definition of "absent". */
function countCells(f: FieldReport, list: Sample[]) {
  const rows = list.filter((s) => s.endpoint === f.endpoint).map((s) => ({ s, seen: readFields(s.response) }));
  const parent = rows.map((r) => r.seen.fields.get(f.path)).find((p) => p !== undefined);
  const cells = new Map<string, { yes: number; no: number }>();
  for (const { s, seen } of rows) {
    const k = cellKey(s.country, s.appVersion);
    const cell = cells.get(k) ?? { yes: 0, no: 0 };
    if (seen.fields.has(f.path)) cell.yes++;
    else if (parent !== undefined && seen.containers.has(parent)) cell.no++;
    cells.set(k, cell);
  }
  return cells;
}

/** Everything a cell shows, to find the cells an added response changed. */
function cellStates(f: FieldReport, r: Report, list: Sample[]) {
  const counts = countCells(f, list);
  const states = new Map<string, string>();
  for (const c of r.countries) {
    for (const v of r.versions) {
      const { yes, no } = counts.get(cellKey(c, v)) ?? { yes: 0, no: 0 };
      states.set(cellKey(c, v), `${yes} ${no} ${f.open.some((o) => o.country === c && o.version === v)}`);
    }
  }
  return states;
}

function gridHtml(f: FieldReport) {
  const counts = countCells(f, samples);
  const td = (c: string, v: string) => {
    const { yes, no } = counts.get(cellKey(c, v)) ?? { yes: 0, no: 0 };
    const kind = yes && no ? "mixed" : yes ? "yes" : no ? "no" : "none";
    const text = yes && no ? `${yes}/${yes + no}` : yes ? t.yes : no ? t.no : "?";
    const open = f.open.some((o) => o.country === c && o.version === v) ? " open" : "";
    const changed = change?.cells.has(cellKey(c, v)) ? " changed" : "";
    return `<td class="${kind}${open}${changed}" title="${esc(t.cell(c, v, yes, yes + no))}">${text}</td>`;
  };
  return `<div class="scroll"><table class="grid"><thead><tr><th scope="col">${t.corner}</th>${report.versions
    .map((v) => `<th scope="col">${esc(v)}</th>`).join("")}</tr></thead><tbody>${report.countries
    .map((c) => `<tr><th scope="row">${esc(c)}</th>${report.versions.map((v) => td(c, v)).join("")}</tr>`)
    .join("")}</tbody></table></div>`;
}

function probesHtml(f: FieldReport, probes: Probe[]) {
  const mine = probes.filter((p) => p.endpoint === f.endpoint && p.settles.includes(f.path)).slice(0, 5);
  if (mine.length === 0) {
    const waiting = order.map((k) => fieldOf(k)!).filter((x) => x.open.length > 0);
    return `<p>${t.noProbes}</p>` + (waiting.length
      ? `<p>${t.otherProbes}</p><p class="jump">${waiting
          .map((x) => `<button type="button" data-key="${esc(keyOf(x))}">${esc(x.path)}</button>`).join("")}</p>`
      : "");
  }
  const example = parseSamples(demoAnswer)[0];
  return mine.map((p, i) => {
    const isDemo = demo && p.endpoint === example.endpoint && p.country === example.country && p.version === example.appVersion;
    const text = drafts.get(probeKey(p)) ?? (isDemo ? JSON.stringify(example.response, null, 2) : "");
    return `<details class="probe" name="probe"${i === 0 ? " open" : ""}><summary><b>${esc(t.probe(p.country, p.version))}</b></summary>
      <form data-probe="${esc(probeKey(p))}"><p class="hint">${esc(p.endpoint)}. ${esc(t.settles(p.settles.join(", ")))}</p>
      <label for="answer-${i}">${isDemo ? t.answerDemo : t.answer}</label>
      <textarea id="answer-${i}" rows="4" spellcheck="false" required>${esc(text)}</textarea>
      <p class="bad" role="alert"></p><button>${t.addAnswer}</button></form></details>`;
  }).join("");
}

function changeText() {
  if (!change) return "";
  const moved = [...change.fields].map(([key, from]) => {
    const f = fieldOf(key)!;
    return t.statusChanged(f.path, t[from], t[f.status]);
  });
  return [t.added, ...moved].join(" ");
}

function renderDetail() {
  const f = fieldOf(selected);
  if (!f) return void ($("detail").innerHTML = "");
  $("detail").innerHTML = `<h3 id="detail-title">${esc(f.path)} ${badge(f)}</h3>
    <p>${esc(f.endpoint)}<br>${esc(ruleText(f))}</p>${gridHtml(f)}
    <p class="hint">${t.unknownHint}${f.open.length ? ` ${t.openHint}` : ""}</p>
    <h4>${t.probes}</h4><p id="change" role="status" tabindex="-1"></p>${probesHtml(f, nextProbes(report, Infinity))}`;
  $("change").textContent = changeText(); // set after insertion so screen readers announce it
}

function say(f: Finding) {
  const n = new Set(f.evidence.map((e) => e.sample)).size;
  switch (f.kind) {
    case "endpoint-not-in-spec": return t.endpointMissing;
    case "undocumented": return t.undocumented(n, f.checked);
    case "missing-required": return t.missingRequired(n, f.checked);
    case "wrong-type": return t.wrongType(f.expected ?? "?", f.actual ?? "?", n, f.checked);
    case "undocumented-condition": return t.undocumentedCondition;
    case "never-seen": return t.neverSeen(f.checked);
  }
}

function renderFindings() {
  if (!findings) return void ($("findings").innerHTML = `<p>${t.chooseSpecHint}</p>`);
  if (findings.length === 0) return void ($("findings").innerHTML = `<p>${t.noFindings}</p>`);
  $("findings").innerHTML = `<ol>${findings.map((f, i) => {
    const e = f.evidence[0];
    const where = [f.endpoint];
    if (f.line !== null) where.push(t.line(f.line));
    if (e) where.push(t.evidence(e.sample + 1, e.at || t.wholeResponse));
    return `<li><h3>${esc(f.path || f.endpoint)}</h3><p>${esc(say(f))}</p><p class="hint">${esc(where.join(", "))}</p>${
      e ? `<details><summary>${t.showSample(e.sample + 1)}</summary><pre>${esc(JSON.stringify(samples[e.sample], null, 2))}</pre></details>` : ""}${
      f.note
        ? `<div class="note-head"><span id="note-label-${i}">${t.note}</span><button type="button" class="copy" data-note="${i}" aria-describedby="note-label-${i}" aria-live="polite">${t.copy}</button></div><pre class="note" id="note-${i}" lang="en">${esc(f.note)}</pre>`
        : ""}</li>`;
  }).join("")}</ol>`;
}

function render() {
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLElement>("[data-t]").forEach((el) => (el.textContent = t[el.dataset.t as PlainKey]));
  const languageSelect = $("lang") as HTMLSelectElement;
  languageSelect.value = lang;
  document.querySelectorAll<HTMLElement>("[data-ui]").forEach((el) => {
    const key = el.dataset.ui as keyof typeof DASHBOARD_TEXT.en;
    if (key in DASHBOARD_TEXT.en) el.textContent = DASHBOARD_TEXT[lang][key];
  });
  $("error").hidden = error === null;
  $("error").textContent = error ? t.errorPrefix + error.message : "";
  $("source").textContent =
    `${t.source(demo ? t.demoName : samplesName, samples.length, report.countries.length, report.versions.length)} ` +
    (spec ? t.sourceSpec(specName) : t.sourceNoSpec);
  renderFields();
  renderDetail();
  renderFindings();
}

/** Brings the field's title and badge into view, then the first changed cell. Does nothing when both are visible. */
function reveal() {
  $("detail").scrollTop = 0;
  $("detail-title").scrollIntoView({ block: "nearest" });
  $("detail").querySelector("td.changed")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** Computes everything first, so bad input leaves the current results in place. */
function load(nextSamples: Sample[], nextSpec: Spec | null, names: { demo?: boolean; samples?: string; spec?: string }) {
  const nextReport = infer(nextSamples);
  findings = nextSpec ? compareSpec(nextSpec, nextSamples, nextReport) : null;
  const newSamples = nextSamples !== samples;
  samples = nextSamples;
  spec = nextSpec;
  report = nextReport;
  demo = names.demo ?? demo;
  samplesName = names.samples ?? samplesName;
  specName = names.spec ?? specName;
  change = null;
  error = null;
  if (newSamples) {
    drafts.clear();
    order = [...report.fields].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)).map(keyOf);
    selected = order[0] ?? "";
  }
  render();
}

function addResponse(added: Sample[]) {
  const nextSamples = [...samples, ...added];
  const nextReport = infer(nextSamples);
  const nextFindings = spec ? compareSpec(spec, nextSamples, nextReport) : null;
  const before = new Map(report.fields.map((f) => [keyOf(f), f]));
  const fields = new Map<string, FieldReport["status"]>();
  for (const f of nextReport.fields) {
    const old = before.get(keyOf(f));
    if (old && old.status !== f.status) fields.set(keyOf(f), old.status);
    if (!old) order.push(keyOf(f));
  }
  const oldField = before.get(selected)!;
  const newField = nextReport.fields.find((f) => keyOf(f) === selected)!;
  const oldCells = cellStates(oldField, report, samples);
  const cells = new Set<string>();
  for (const [k, state] of cellStates(newField, nextReport, nextSamples)) if (oldCells.get(k) !== state) cells.add(k);

  samples = nextSamples;
  report = nextReport;
  findings = nextFindings;
  change = { fields, cells };
  render();
  $("change").focus({ preventScroll: true }); // the button that had focus is gone
  reveal();
}

function select(key: string) {
  selected = key;
  change = null;
  renderFields();
  renderDetail();
  reveal();
}

function loadDemo() {
  load(parseSamples(demoSamples), parseSpec(demoSpec), { demo: true, spec: "openapi.yaml" });
}

$("fields").addEventListener("click", (e) => {
  const key = (e.target as Element).closest<HTMLElement>(".field")?.dataset.key;
  if (!key) return;
  select(key);
  [...document.querySelectorAll<HTMLElement>(".field")].find((b) => b.dataset.key === key)?.focus({ preventScroll: true });
});

$("detail").addEventListener("click", (e) => {
  const key = (e.target as Element).closest<HTMLElement>(".jump button")?.dataset.key;
  if (key) select(key);
});
$("detail").addEventListener("input", (e) => {
  const box = e.target as HTMLTextAreaElement;
  drafts.set(box.form!.dataset.probe!, box.value);
});
$("detail").addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const [endpoint, country, appVersion] = JSON.parse(form.dataset.probe!);
  try {
    const response = JSON.parse(form.querySelector("textarea")!.value);
    const added = parseSamples(JSON.stringify([{ endpoint, country, appVersion, response }]));
    addResponse(added);
    drafts.delete(form.dataset.probe!);
  } catch (err) {
    form.querySelector(".bad")!.textContent = t.badAnswer((err as Error).message);
  }
});

$("findings").addEventListener("click", async (e) => {
  const button = (e.target as Element).closest<HTMLElement>(".copy");
  if (!button) return;
  const note = $(`note-${button.dataset.note}`);
  try {
    await navigator.clipboard.writeText(note.textContent!);
    button.textContent = t.copied;
  } catch {
    getSelection()!.selectAllChildren(note); // clipboard blocked: leave it selected for the keyboard
    button.textContent = t.copyFailed;
  }
  setTimeout(() => (button.textContent = t.copy), 2000);
});

$("lang").addEventListener("change", () => {
  lang = ($("lang") as HTMLSelectElement).value === "ko" ? "ko" : "en";
  t = TEXT[lang];
  change = null;
  try {
    localStorage.setItem("lang", lang);
    localStorage.setItem("api-archaeology-language",lang);
  } catch { /* storage is off: the choice lasts until reload */ }
  render();
});
$("demo").addEventListener("click", loadDemo);

function onFile(id: string, use: (text: string, name: string) => void) {
  $(id).addEventListener("change", async (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      use(await file.text(), file.name);
    } catch (err) {
      if (!(err instanceof SampleError || err instanceof SpecError)) console.error(err);
      error = err as Error;
      change = null;
      render();
    }
    input.value = "";
  });
}
// The demo document does not describe the user's API, so it goes when their samples arrive.
onFile("samples-file", (text, name) => load(parseSamples(text), demo ? null : spec, { demo: false, samples: name }));
onFile("spec-file", (text, name) => load(samples, parseSpec(text), { spec: name }));

try {
  if (localStorage.getItem("lang") === "ko" || localStorage.getItem("api-archaeology-language") === "ko") {
    lang = "ko";
    t = TEXT.ko;
  }
} catch { /* storage is off: stay with English */ }
loadDemo();
