import { readFileSync } from "node:fs";
import { compareSpec, describeRule, infer, nextProbes, parseSamples, parseSpec, SampleError, SpecError } from "./index.ts";
import type { Finding } from "./index.ts";

const [file, specFile] = process.argv.slice(2);
if (!file) {
  console.error("Usage: node src/cli.ts <samples.json> [openapi.yaml]");
  process.exit(2);
}
try {
  const samples = parseSamples(readFileSync(file, "utf8"));
  const report = infer(samples);
  console.log(`${samples.length} samples / ${report.countries.join(" ")} / ${report.versions.join(" ")}\n`);
  for (const f of report.fields) {
    if (f.status === "always") continue;
    const n = f.present + f.absent;
    const label = { confirmed: "확인됨", tentative: "추정  ", unexplained: "모름  " }[f.status];
    const text =
      f.status === "unexplained"
        ? `국가·버전으로 설명 안 됨 (${f.present}/${n}건에만 있음)`
        : `${describeRule(report, f, "ko")} (${n}/${n}건 일치)`;
    console.log(`[${label}] ${f.endpoint}  ${f.path}\n         ${text}`);
  }
  if (specFile) {
    const findings = compareSpec(parseSpec(readFileSync(specFile, "utf8")), samples, report);
    const say = (f: Finding): string => {
      const n = `${new Set(f.evidence.map((e) => e.sample)).size}/${f.checked}건`;
      switch (f.kind) {
        case "endpoint-not-in-spec": return "문서에 없는 엔드포인트";
        case "undocumented": return `문서에 없는 필드인데 ${n}에 있음`;
        case "missing-required": return `문서엔 필수, 실제로는 ${n}에 없음`;
        case "wrong-type": return `문서엔 ${f.expected}, 실제로는 ${f.actual} (${n})`;
        case "undocumented-condition": return "조건이 있는데 문서에 안 적혀 있음";
        case "never-seen": return `샘플 ${f.checked}건 어디에도 없음`;
      }
    };
    console.log(`\n문서와 다른 곳 ${findings.length}개:`);
    for (const f of findings) {
      console.log(`  ${f.line === null ? "" : `${f.line}번째 줄  `}${f.endpoint}  ${f.path}\n      ${say(f)}`);
      if (f.evidence[0]) console.log(`      근거: 샘플 #${f.evidence[0].sample + 1}의 ${f.evidence[0].at || "응답 전체"}`);
      if (f.note) console.log(`      붙여넣을 문구: ${f.note}`);
    }
  }
  const probes = nextProbes(report, 3);
  console.log(probes.length ? "\n다음에 확인할 요청:" : "\n더 확인할 요청이 없습니다.");
  for (const p of probes) {
    console.log(`  ${p.endpoint}  국가=${p.country} 앱=${p.version}  -> ${p.settles.join(", ")}`);
  }
} catch (e) {
  if (e instanceof SampleError) {
    console.error(e.problems.join("\n"));
    process.exit(1);
  }
  if (e instanceof SpecError) {
    console.error(e.message);
    process.exit(1);
  }
  throw e;
}
