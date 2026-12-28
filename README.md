# API Archaeology

Your API docs are mostly right. This finds the part that isn't, and proves it.

Give it response samples and it finds fields that are returned only for certain
countries and app versions. When the samples cannot settle a rule, it names the
next request to send. It also compares the samples with your OpenAPI file and
points to the line that is wrong and the responses that show it.

Status: the engine, rule-discovery web app, and BlindSpot release-review demo are available.

## Run

Needs Node 22.18 or later.

    npm install

    npm run demo         # couponId is "tentative"; asks for KR + 3.1
    npm run demo:after   # same data plus that one request: "confirmed"
    npm test
    npm run bench
    npm run dev          # rule-discovery web app (BlindSpot at /blindspot/)
    npm run build        # both web apps into dist/

The engine (`src/index.ts`) uses no Node APIs, so it can run in the browser and
samples do not have to leave the user's machine. Its one dependency is `yaml`.

## Input

    [{ "endpoint": "GET /orders/{id}", "country": "KR", "appVersion": "3.2", "response": { } }]

## Use

    const report = infer(parseSamples(text));   // rules, evidence, status
    nextProbes(report);                         // requests worth sending next
    describeRule(report, field, "ko");          // readable rule ("en" or "ko")
    docNote(report, field);                     // text to paste into OpenAPI
    compareSpec(parseSpec(yaml), samples, report);  // findings with line and evidence

## How it works

1. Each field gets a country x version grid of "seen" and "not seen".
2. It keeps every rule that fits all samples, not just one guess.
3. Where the remaining rules disagree, the answer is unknown. That cell is the next request.
4. "Confirmed" also needs both sides of each version limit tested, and less than
   a 1% chance that a randomly returned field would fit this well.

## Accuracy

Measured on the made-up shop API in `src/shop.ts`, not on a real service.
Reproduce with `npm run bench`.

Full data (210 samples), 200 runs, 10 hidden rules
  correct 10.00/10, confirmed 9.92/10, wrongly confirmed 0.00 per run

Start with 30 random samples, then add requests (200 runs)
| Added | Suggested: correct | confirmed | wrongly confirmed | Random: correct | confirmed | wrongly confirmed |
|---|---|---|---|---|---|---|
| 0 | 5.26 | 0.23 | 0.00 | 5.26 | 0.23 | 0.00 |
| 10 | 7.27 | 1.89 | 0.07 | 5.84 | 0.92 | 0.01 |
| 20 | 8.58 | 5.83 | 0.01 | 6.38 | 1.41 | 0.00 |
| 30 | 9.63 | 8.63 | 0.00 | 6.79 | 1.95 | 0.01 |
| 40 | 9.97 | 9.88 | 0.00 | 7.28 | 2.42 | 0.01 |

"Correct" means the rule matches the hidden one for every country and version.

## Limits

- Conditions are country and app version only. Anything else shows as "unexplained".
- One counterexample rejects a rule, so mislabelled samples hide real rules.
- "Confirmed" covers only the countries and versions in the data. Pass
  `knownVersions` and `knownCountries` to include ones nobody sampled.
- An array field counts as present if any item has it.
- OpenAPI 3.x only, with references inside the same file. It checks field names,
  required fields and basic types, not formats, enums or ranges.
- Objects keyed by IDs or dates are read as separate fields.

## BlindSpot: release review

The existing rule-discovery and spec-comparison engine remains available.
BlindSpot is a separate workflow for comparing a baseline recording with
candidate test observations, even when the published schema did not change.

    npm ci
    npm run dev         # open /blindspot/ for the release-review demo
    npm run demo:release
    npm run release -- samples/release-baseline.json samples/release-candidate.json --json
    npm run typecheck
    npm test
    npm run build       # static assets in dist/

Upload two JSON arrays (the original Sample format) or JSONL files. The browser
reads them locally; it does not upload logs, send API requests, or use an AI
service. Use sanitized samples and only share synthetic fixtures publicly.
The candidate may be an empty JSON array if no observations are available.

For each endpoint / country / app-version cohort, the engine establishes a
field-presence expectation only when at least three observable baseline
responses agree. The candidate is classified independently:

- **Changed**: at least one observable response contradicts the baseline.
- **Untested**: no observable candidate response for that field/cohort.
- **Insufficient**: matching candidate observations exist but fewer than three.
- **Passed**: at least three matching observable responses and no observed
  contradiction.

A missing parent is not evidence that its child is absent; null is present.
Mixed or sparse baseline behavior is not turned into an expectation. Cohorts
with no stable expectation and candidate-only cohorts are listed separately.
The report recommends cohorts to retest and links to baseline observations
supporting individual field expectations; these are reference samples, not
executable requests. The sample has only a templated endpoint and metadata, so
the developer must provide actual request parameters and authentication.

The demo contains three synthetic cohorts: KR/v1 loses the optional
`pickupWindow` field (20/20 baseline, 0/20 candidate); KR/v2 preserves it
(100/100 in both); JP/v1 has no candidate samples. There is no claim that a
field change actually breaks a consumer. Independent before/after samples
can differ in other business inputs; confirm with comparable requests.
Presence checks do not validate field values, types, schema or runtime safety.
The three-observation threshold is a heuristic, not statistical proof.
Field paths use the existing engine's dot/array notation; literal dots or
brackets in JSON keys may be ambiguous.
