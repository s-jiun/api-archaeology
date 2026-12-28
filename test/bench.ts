// How often is the engine right? 1) full data, 2) little data plus follow-up requests.
import { infer, nextProbes, predicts } from "../src/index.ts";
import type { Report, Sample } from "../src/index.ts";
import { callShop, COUNTRIES, fullGrid, HIDDEN_RULES, makeRandom, ME, ORDERS, VERSIONS } from "../src/shop.ts";

const RUNS = 200;
const grid = { knownCountries: COUNTRIES, knownVersions: VERSIONS };

function score(report: Report) {
  let correct = 0, confirmed = 0, wrong = 0;
  for (const f of report.fields) {
    const rule = HIDDEN_RULES.find((r) => r.endpoint === f.endpoint && r.path === f.path);
    const right = !!rule && f.clauses.length > 0 &&
      COUNTRIES.every((c) => VERSIONS.every((v) => predicts(report, f, c, v) === rule.applies(c, v)));
    if (right) correct++;
    if (f.status === "confirmed") right ? confirmed++ : wrong++;
  }
  return { correct, confirmed, wrong };
}

let correct = 0, confirmed = 0, wrong = 0;
for (let i = 0; i < RUNS; i++) {
  const r = score(infer(fullGrid(makeRandom(1000 + i)), grid));
  correct += r.correct; confirmed += r.confirmed; wrong += r.wrong;
}
const avg = (n: number) => (n / RUNS).toFixed(2);
console.log(`Full data (210 samples), ${RUNS} runs, 10 hidden rules`);
console.log(`  correct ${avg(correct)}/10, confirmed ${avg(confirmed)}/10, wrongly confirmed ${avg(wrong)} per run\n`);

const START = 30, STEPS = [0, 10, 20, 30, 40];
console.log(`Start with ${START} random samples, then add requests (${RUNS} runs)`);
console.log("| Added | Suggested: correct | confirmed | wrongly confirmed | Random: correct | confirmed | wrongly confirmed |");
console.log("|---|---|---|---|---|---|---|");
const table = STEPS.map(() => [0, 0, 0, 0, 0, 0]);
for (let i = 0; i < RUNS; i++) {
  [true, false].forEach((guided, g) => {
    const random = makeRandom(5000 + i);
    const pick = <T>(a: T[]) => a[Math.floor(random() * a.length)];
    const any = () => callShop(pick([ORDERS, ME]), pick(COUNTRIES), pick(VERSIONS), random);
    const samples: Sample[] = Array.from({ length: START }, any);
    for (let n = 0; n <= STEPS[STEPS.length - 1]; n++) {
      const report = infer(samples, grid);
      const at = STEPS.indexOf(n);
      if (at >= 0) {
        const r = score(report);
        [r.correct, r.confirmed, r.wrong].forEach((x, k) => (table[at][g * 3 + k] += x));
      }
      const probe = guided ? nextProbes(report, 1)[0] : undefined;
      samples.push(probe ? callShop(probe.endpoint, probe.country, probe.version, random) : any());
    }
  });
}
table.forEach((row, i) => console.log(`| ${STEPS[i]} | ${row.map(avg).join(" | ")} |`));
