# Blind Spot

**Your API docs are mostly right. We find the part that isn't, and prove it.**

Blind Spot is a local-first toolkit for discovering undocumented API behavior and reviewing field-presence changes before a release. It works from recorded API responses rather than making live requests or uploading data.

The web interface has two complementary workflows:

| Workflow | What it answers | Input |
| --- | --- | --- |
| **Rule Discovery** | Which response fields depend on country or app version? How do actual responses differ from OpenAPI? | Response samples (JSON), optionally an OpenAPI 3.x file |
| **BlindSpot Release Review** | Which endpoint/country/app-version combinations changed or lack sufficient release-test evidence? | Baseline and candidate response recordings (JSON or JSONL) |

Both screens support **English (default)** and **Korean**. Language choices are remembered in the same browser.

> **Scope:** Blind Spot analyzes observed fields, not whether a release is definitively safe. Use the evidence and suggested follow-ups to investigate suspected drift.

## Quick start

Requires **Node.js 22.18+** and npm.

```bash
npm ci
npm run dev
```

The Vite dev server prints a local URL. Open it to use:

- **Rule Discovery:** `/`
- **BlindSpot Release Review:** `/blindspot/`

Both workflows load synthetic demo data to explore the interface without preparing files. Choose your own local sample files to analyze real observations.

### Other commands

```bash
npm run typecheck       # TypeScript checks
npm test                # Engine and release-review tests
npm run build           # Build both pages into dist/
npm run preview         # Preview the production build locally
npm run demo            # Rule Discovery CLI: initial fixture
npm run demo:after      # Rule Discovery CLI: fixture plus extra response
npm run demo:release    # BlindSpot CLI: sample release comparison
npm run bench           # Synthetic rule-inference benchmark
```

## 1. Rule Discovery

Rule Discovery infers country- and app-version-specific field-presence rules from sample responses. It:

1. Groups observations by endpoint, country, and app version.
2. Displays each field's presence matrix and supporting evidence.
3. Classifies rules as **confirmed**, **tentative**, **unexplained**, or **always present**.
4. Suggests which response to collect next when existing evidence cannot settle a rule.
5. Optionally compares observations against an **OpenAPI 3.x** specification and reports discrepancies, sample evidence, and suggested documentation notes.

### Sample input

Upload a JSON array where each entry has the following shape:

```json
[
  {
    "endpoint": "GET /orders/{id}",
    "country": "KR",
    "appVersion": "3.2",
    "response": {
      "id": "order-001",
      "couponId": "coupon-123"
    }
  }
]
```

`endpoint`, `country`, and `appVersion` are nonempty strings, and `response` is JSON data. Version strings use numeric components (for example `3.2` or `3.2.0`).

The optional OpenAPI file can be YAML or JSON. The engine checks supported field names, required properties, and basic types against the observations.

### CLI examples

```bash
npm run demo
npm run demo:after
# Or analyze your own samples and optional OpenAPI file:
node src/cli.ts samples/before.json samples/openapi.yaml
```

The bundled initial and follow-up fixtures demonstrate a tentative field rule becoming confirmed after an additional observation.

## 2. BlindSpot Release Review

BlindSpot compares recorded **baseline** and **candidate** responses independently, including when the published schema has not changed. A cohort is the combination of endpoint, country, and app version.

For each field/cohort, BlindSpot establishes a baseline expectation only when **at least three observable, consistent baseline responses** support it. It then assigns a candidate status:

| Status | Meaning |
| --- | --- |
| **Changed** | At least one observable candidate response contradicts the baseline expectation. |
| **Untested** | No observable candidate response is available for that field/cohort. |
| **Insufficient** | Some matching candidate observations exist, but fewer than three. |
| **Passed** | At least three matching candidate observations and no observed contradiction. |

The report also separates cohorts with no stable baseline expectation and candidate-only cohorts. Suggested retests point to representative baseline samples; they are **not executable API requests**.

### Release sample formats

Use the same sample-object structure shown above. The release workflow accepts JSON arrays (`.json`) or newline-delimited JSON (`.jsonl` / `.ndjson`). Each line of a JSONL file contains one sample object. A candidate JSON array of `[]` explicitly represents no candidate observations.

```bash
npm run demo:release
npm run release -- samples/release-baseline.json samples/release-candidate.json --json
# For other files:
npm run release -- path/to/baseline.json path/to/candidate.json
```

The synthetic parcel API demo includes a disappearing optional field in one cohort, an unchanged cohort, and a cohort with no candidate observations. Observed field drift does **not** by itself establish a client-breaking change.

## Privacy and security

The **web analysis runs locally in your browser**. Uploaded samples are read by the page, not sent to a backend. The production Vite build includes a restrictive Content Security Policy that blocks connections initiated by page scripts.

- No live API calls, server-side processing, or AI inference service are part of the web workflows.
- Use sanitized recordings; do not commit credentials, personal information, or production payloads to a public repository.
- The CLI reads local files and produces reports in your terminal.

## How to interpret results

**Rule inference:** The engine keeps compatible explanations instead of choosing a single guess prematurely. A confirmed rule requires additional evidence across version boundaries and a statistical screening criterion (see the implementation for details). Inferences only cover observed or explicitly supplied countries and versions.

**Release review:** A missing parent object does not count as an absent child; `null` counts as present. Contradictions take priority over matching observations. The three-observation threshold is a heuristic, not proof of compatibility or safety.

### Known limitations

- Rule Discovery models **country and app version** conditions; other dependencies may remain unexplained.
- Incorrectly labeled or unrepresentative samples can mislead inference.
- OpenAPI support is limited to **OpenAPI 3.x** with in-file references and selected structural checks; formats, enums, and numeric ranges are not validated.
- BlindSpot compares field **presence**, not field values, type compatibility, or client behavior.
- Independently collected before/after samples can differ for reasons other than a release. Compare like-for-like requests when investigating a finding.
- Nested field paths use dot/array notation; literal dots or brackets in JSON keys may be ambiguous.

## Synthetic benchmark

A benchmark against the generated shop API in `src/shop.ts` (not a real production service) is available via:

```bash
npm run bench
```

The existing benchmark documented 200 runs and 10 hidden rules. With 210 synthetic samples, it recorded **10.00/10 correct rules**, **9.92/10 confirmed rules**, and **0.00 incorrectly confirmed per run**. These are historical synthetic results, not independent performance or production-accuracy guarantees. Re-run the benchmark to verify against the current code.

## Project structure

```text
src/
  infer.ts          Rule inference and field observations
  describe.ts       Readable field-rule descriptions
  openapi.ts        OpenAPI comparisons
  blindspot.ts      Baseline/candidate release comparison
  samples.ts        Sample validation and parsing
  cli.ts            Rule Discovery CLI
  release-cli.ts    Release-review CLI
web/
  index.html        Rule Discovery dashboard
  rules.ts          Rule Discovery UI
  blindspot/         Release-review UI
  i18n.ts           English/Korean text and preference handling
samples/            Synthetic demo input
test/               Automated tests and benchmark
```

## License

[MIT](LICENSE)
