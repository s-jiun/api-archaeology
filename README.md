# API Archaeology

Your API docs are mostly right. This finds the part that isn't, and proves it.

Give it response samples and it finds fields that are returned only for certain
countries and app versions. When the samples cannot settle a rule, it names the
next request to send. It also compares the samples with your OpenAPI file and
points to the line that is wrong and the responses that show it.

Status: the engine and a static web app (`web/`) work.

## Run

Needs Node 22.18 or later.

    npm install

    npm run demo         # couponId is "tentative"; asks for KR + 3.1
    npm run demo:after   # same data plus that one request: "confirmed"
    npm test
    npm run bench
    npm run dev          # web app
    npm run build        # web app into dist/

The engine (`src/index.ts`) uses no Node APIs, so the web app runs it in the
browser and samples do not leave the user's machine. Its one dependency is `yaml`.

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
