// Turns a rule into text. Plain code, so the wording can never disagree with the rule.

import type { FieldReport, Report } from "./infer.ts";

export function describeRule(report: Report, field: FieldReport, lang: "en" | "ko" = "en"): string {
  const { countries, versions } = report;
  const ko = lang === "ko";
  const parts = field.clauses.map((c) => {
    const lo = versions.indexOf(c.from);
    const hi = versions.indexOf(c.to);
    const words: string[] = [];
    if (c.countries.length < countries.length) {
      words.push(ko ? `국가 ${c.countries.join(", ")}` : `country is ${c.countries.join(" or ")}`);
    }
    if (lo > 0) words.push(ko ? `앱 ${c.from} 이상` : `app version is ${c.from} or later`);
    if (hi < versions.length - 1) {
      words.push(ko ? `앱 ${versions[hi + 1]} 미만` : `app version is before ${versions[hi + 1]}`);
    }
    return words.length > 0 ? words.join(ko ? " + " : " and ") : ko ? "항상" : "always";
  });
  return parts.join(ko ? " / 또는 " : "; or ");
}

/** Sentence to paste into the OpenAPI property's description. */
export function docNote(report: Report, field: FieldReport): string {
  if (field.clauses.length === 0) return "";
  const caveat = field.status === "confirmed" ? "" : " Not fully confirmed.";
  return (
    `Returned only when ${describeRule(report, field)}. ` +
    `Matches ${field.present + field.absent} of ${field.present + field.absent} observed samples.${caveat}`
  );
}
