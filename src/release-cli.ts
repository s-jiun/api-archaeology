import { readFileSync } from "node:fs";
import { compareRelease, parseReleaseSamples, SampleError } from "./index.ts";
const args = process.argv.slice(2);
const json = args.includes("--json");
const [before, after] = args.filter((s) => s !== "--json");
if (!before || !after) {
  console.error("Usage: npm run release -- <baseline.json> <candidate.json> [--json]");
  process.exit(2);
}
try {
  const report = compareRelease(parseReleaseSamples(readFileSync(before, "utf8")), parseReleaseSamples(readFileSync(after, "utf8"), true));
  if (json) console.log(JSON.stringify(report, null, 2));
  else {
    const statuses = ["passed", "changed", "untested", "insufficient"] as const;
    console.log(`${report.baselineSamples} baseline / ${report.candidateSamples} candidate samples; ${report.baselineCohorts} baseline cohorts`);
    console.log(statuses.map(s => `${s}: ${report.checks.filter(c => c.status === s).length}`).join(" | "));
    for (const c of report.checks.filter(c => c.status !== "passed")) {
      console.log(`[${c.status}] ${c.endpoint} ${c.country} ${c.version} ${c.path} (expected ${c.expected}; baseline ${c.baseline.present}/${c.baseline.present + c.baseline.absent}, candidate ${c.candidate.present}/${c.candidate.present + c.candidate.absent} present)`);
      console.log(`  baseline #${c.baselineSample + 1}${c.counterexample === undefined ? "" : `; counterexample #${c.counterexample + 1}`}`);
    }
    for (const c of report.noExpectationCohorts) console.log(`[no stable baseline] ${c.endpoint} ${c.country} ${c.version}`);
    for (const c of report.candidateOnlyCohorts) console.log(`[new cohort / no baseline] ${c.endpoint} ${c.country} ${c.version}`);
    console.log("\nRecommended retests (review representative baseline sample; no requests are sent):");
    for (const r of report.retests) console.log(`  ${r.endpoint} ${r.country} ${r.version} — ${r.samples.map(s => `baseline #${s.index + 1}: ${s.paths.join(", ")}`).join("; ")}`);
    console.log("Observed field presence only; a pass does not establish client compatibility or release safety.");
  }
} catch (e) {
  console.error(e instanceof SampleError ? e.problems.join("\n") : (e as Error).message);
  process.exit(1);
}
