// Reading and validating response samples. No dependencies, runs in the browser.

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface Sample {
  endpoint: string; // "GET /orders/{id}"
  country: string; // "KR"
  appVersion: string; // "3.2" or "3.2.0"
  response: Json;
}

export class SampleError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(problems.join("\n"));
    this.name = "SampleError";
    this.problems = problems;
  }
}

/** "3.2.0" -> "3.2", "3" -> "3.0". Returns null when it is not a dotted number. */
export function normalizeVersion(raw: string): string | null {
  if (!/^v?\d+(\.\d+)*$/.test(raw.trim())) return null;
  const parts = raw.trim().replace(/^v/, "").split(".").map(Number);
  while (parts.length > 2 && parts[parts.length - 1] === 0) parts.pop();
  if (parts.length === 1) parts.push(0);
  return parts.join(".");
}

export function compareVersions(a: string, b: string): number {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Parses the text of an uploaded file. Throws SampleError with every problem found (first 20). */
export function parseSamples(text: string): Sample[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new SampleError([`Not valid JSON: ${(e as Error).message}`]);
  }
  if (!Array.isArray(data)) throw new SampleError(["Expected a JSON array of samples."]);
  if (data.length === 0) throw new SampleError(["The file has no samples."]);

  const problems: string[] = [];
  const samples: Sample[] = [];
  data.forEach((row: unknown, i) => {
    const at = `Sample #${i + 1}`;
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      problems.push(`${at}: must be an object.`);
      return;
    }
    const r = row as Record<string, unknown>;
    const before = problems.length;
    for (const key of ["endpoint", "country", "appVersion"]) {
      if (typeof r[key] !== "string" || (r[key] as string).trim() === "") {
        problems.push(`${at}: "${key}" must be a non-empty string.`);
      }
    }
    if (!("response" in r)) problems.push(`${at}: "response" is missing.`);
    const version = typeof r.appVersion === "string" ? normalizeVersion(r.appVersion) : null;
    if (typeof r.appVersion === "string" && r.appVersion.trim() !== "" && version === null) {
      problems.push(`${at}: "appVersion" must look like 3.2 or 3.2.0, got "${r.appVersion}".`);
    }
    if (problems.length > before) return;
    samples.push({
      endpoint: (r.endpoint as string).trim(),
      country: (r.country as string).trim().toUpperCase(),
      appVersion: version as string,
      response: r.response as Json,
    });
  });
  if (problems.length > 0) throw new SampleError(problems.slice(0, 20));
  return samples;
}


/** Release files accept the existing JSON array or newline-delimited JSON objects.
 * Empty candidate arrays deliberately represent zero release observations.
 */
export function parseReleaseSamples(text: string, allowEmpty = false): Sample[] {
  const trimmed = text.trim();
  if (trimmed.startsWith("[")) {
    if (allowEmpty) {
      try { const value: unknown = JSON.parse(trimmed); if (Array.isArray(value) && value.length === 0) return []; }
      catch { /* preserve parseSamples' diagnostic */ }
    }
    return parseSamples(trimmed);
  }
  if (!trimmed) throw new SampleError(["Expected JSON array or JSONL samples. Use [] for zero candidate observations."]);
  const lines = trimmed.split(/\r?\n/).filter(line => line.trim());
  const rows: unknown[] = [];
  for (const [index, line] of lines.entries()) {
    try { rows.push(JSON.parse(line)); }
    catch { throw new SampleError([`JSONL record #${index + 1}: invalid JSON.`]); }
  }
  return parseSamples(JSON.stringify(rows));
}
