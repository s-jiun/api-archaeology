// All text on the page. English is the default; Korean must have the same keys.

export type Lang = "en" | "ko";

const en = {
  title: "Blind Spot",
  blindspot: "BlindSpot release review",
  tagline: "Your API docs are mostly right. We find the part that isn't, and prove it.",
  privacy: "Files are analysed in this browser and never uploaded.",
  samplesLabel: "Response samples (JSON)",
  specLabel: "OpenAPI 3.x (YAML or JSON, optional)",
  chooseSamples: "Choose samples",
  chooseSpec: "Choose OpenAPI file",
  loadDemo: "Load example data",
  format: "Sample file format",
  fields: "Field rules",
  findings: "Where the docs are wrong",
  confirmed: "Confirmed",
  tentative: "Tentative",
  unexplained: "Unexplained",
  always: "Always there",
  demoName: "Example data (made-up shop API)",
  source: (name: string, samples: number, countries: number, versions: number) =>
    `${name}: ${samples} samples, ${countries} countries, ${versions} app versions.`,
  sourceSpec: (name: string) => `Docs: ${name}`,
  sourceNoSpec: "No docs to compare.",
  alwaysRule: (n: number) => `In all ${n} samples`,
  unexplainedRule: (yes: number, n: number) => `Country and version do not explain it (in ${yes} of ${n} samples)`,
  rule: (text: string, n: number) => `${text[0].toUpperCase()}${text.slice(1)} (fits ${n} of ${n} samples)`,
  noConditional: "No field depends on country or version.",
  alwaysCount: (n: number) => `Fields that are always there (${n})`,
  corner: "Country / app",
  yes: "Yes",
  no: "No",
  cell: (country: string, version: string, yes: number, n: number) => `${country} ${version}: in ${yes} of ${n} samples`,
  unknownHint: "? means no sample shows whether the field is there.",
  openHint: "Checking an outlined cell makes the rule clearer.",
  probes: "Next request to check",
  probe: (country: string, version: string) => `Country ${country}, app ${version}`,
  settles: (fields: string) => `Helps settle: ${fields}`,
  answer: "Response JSON",
  answerDemo: "Response JSON (example filled in)",
  addAnswer: "Add response",
  badAnswer: (why: string) => `Could not read the response: ${why}`,
  noProbes: "No more requests needed for this field.",
  otherProbes: "Fields that still need a request:",
  added: "Response added.",
  statusChanged: (field: string, from: string, to: string) => `${field}: ${from} → ${to}.`,
  chooseSpecHint: "Choose an OpenAPI file to compare it with the samples.",
  noFindings: "The docs match the samples.",
  endpointMissing: "This endpoint is not in the docs",
  undocumented: (n: number, of: number) => `Not in the docs, but in ${n} of ${of} samples`,
  missingRequired: (n: number, of: number) => `Docs say required, but missing from ${n} of ${of} samples`,
  wrongType: (expected: string, actual: string, n: number, of: number) =>
    `Docs say ${expected}, but it is ${actual} in ${n} of ${of} samples`,
  undocumentedCondition: "Returned only under a condition the docs do not mention",
  neverSeen: (of: number) => `In none of the ${of} samples`,
  line: (n: number) => `docs line ${n}`,
  evidence: (n: number, at: string) => `evidence: sample #${n}, ${at}`,
  wholeResponse: "whole response",
  showSample: (n: number) => `Show sample #${n}`,
  note: "Text to paste into the docs",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Press Ctrl+C or ⌘C",
  errorPrefix: "",
};

const ko: typeof en = {
  title: "Blind Spot",
  blindspot: "BlindSpot 릴리스 검토",
  tagline: "API 문서는 대부분 맞습니다. 틀린 부분을 찾아 증명해 드립니다.",
  privacy: "파일은 이 브라우저 안에서만 분석하며 업로드하지 않습니다.",
  samplesLabel: "응답 샘플 (JSON)",
  specLabel: "OpenAPI 3.x (YAML 또는 JSON, 선택)",
  chooseSamples: "샘플 선택",
  chooseSpec: "OpenAPI 파일 선택",
  loadDemo: "예시 데이터 불러오기",
  format: "샘플 파일 형식",
  fields: "필드 규칙",
  findings: "문서와 다른 곳",
  confirmed: "확인됨",
  tentative: "추정",
  unexplained: "설명 안 됨",
  always: "항상 있음",
  demoName: "예시 데이터(가상의 쇼핑몰 API)",
  source: (name, samples, countries, versions) =>
    `${name}: 샘플 ${samples}건, 국가 ${countries}개, 앱 버전 ${versions}개.`,
  sourceSpec: (name) => `문서: ${name}`,
  sourceNoSpec: "비교할 문서 없음.",
  alwaysRule: (n) => `샘플 ${n}건에 모두 있음`,
  unexplainedRule: (yes, n) => `국가·버전으로 설명 안 됨 (${n}건 중 ${yes}건에만 있음)`,
  rule: (text, n) => `${text} (${n}/${n}건 일치)`,
  noConditional: "국가나 버전에 따라 달라지는 필드가 없습니다.",
  alwaysCount: (n) => `항상 있는 필드 (${n}개)`,
  corner: "국가 / 앱",
  yes: "있음",
  no: "없음",
  cell: (country, version, yes, n) => `${country} ${version}: ${n}건 중 ${yes}건에 있음`,
  unknownHint: "?는 이 필드를 확인할 샘플이 없는 칸입니다.",
  openHint: "테두리로 표시한 칸을 확인하면 규칙이 더 분명해집니다.",
  probes: "다음에 확인할 요청",
  probe: (country, version) => `국가 ${country}, 앱 ${version}`,
  settles: (fields) => `확인할 필드: ${fields}`,
  answer: "응답 JSON",
  answerDemo: "응답 JSON (예시 응답을 채워 두었습니다)",
  addAnswer: "응답 추가",
  badAnswer: (why) => `응답을 읽을 수 없습니다: ${why}`,
  noProbes: "이 필드는 더 확인할 요청이 없습니다.",
  otherProbes: "아직 확인이 필요한 필드:",
  added: "응답을 추가했습니다.",
  statusChanged: (field, from, to) => `${field}: ${from} → ${to}.`,
  chooseSpecHint: "OpenAPI 파일을 선택하면 응답 샘플과 비교합니다.",
  noFindings: "문서와 다른 곳이 없습니다.",
  endpointMissing: "문서에 없는 엔드포인트",
  undocumented: (n, of) => `문서에 없는 필드인데 ${of}건 중 ${n}건에 있음`,
  missingRequired: (n, of) => `문서엔 필수, 실제로는 ${of}건 중 ${n}건에 없음`,
  wrongType: (expected, actual, n, of) => `문서엔 ${expected}, 실제로는 ${actual} (${of}건 중 ${n}건)`,
  undocumentedCondition: "조건이 있는데 문서에 안 적혀 있음",
  neverSeen: (of) => `샘플 ${of}건 어디에도 없음`,
  line: (n) => `문서 ${n}번째 줄`,
  evidence: (n, at) => `근거: 샘플 #${n}의 ${at}`,
  wholeResponse: "응답 전체",
  showSample: (n) => `샘플 #${n} 보기`,
  note: "문서에 붙여넣을 문구",
  copy: "복사",
  copied: "복사됨",
  copyFailed: "Ctrl+C 또는 ⌘C를 누르세요",
  errorPrefix: "파일을 읽을 수 없습니다.\n",
};

export const TEXT = { en, ko };
/** Keys whose value is plain text, for elements marked with data-t. */
export type PlainKey = { [K in keyof typeof en]: (typeof en)[K] extends string ? K : never }[keyof typeof en];

export const DASHBOARD_TEXT = { en: {
  "breadcrumb": "Rule Discovery",
  "privacyHeading": "Private by design",
  "privacyDescription": "All analysis runs locally in your browser.",
  "heroTitle": "Understand your API.",
  "heroSubtitle": "Beyond the documentation.",
  "heroDescription": "Discover country and version-specific rules in response samples and compare them with OpenAPI documentation.",
  "uploadHeading": "Choose your analysis data",
  "uploadDescription": "Discover hidden API contract patterns from local files.",
  "samplesHeading": "Upload response samples",
  "samplesDescription": "Discover hidden rules from JSON responses",
  "specHeading": "Upload OpenAPI specification",
  "specDescription": "Compare actual responses with API documentation",
  "chooseSamples": "Choose response file",
  "chooseSpec": "Choose OpenAPI file",
  "rulesHeading": "Field rule analysis",
  "rulesDescription": "Select a field to inspect its presence by country and version.",
  "discoveredFields": "DISCOVERED FIELDS",
  "matrixHeading": "FIELD PRESENCE MATRIX",
  "nextHeading": "Suggested next probes",
  "nextDescription": "Select a field above to inspect and submit its suggested requests.",
  "nextHint": "Suggested probes appear inside the selected field detail panel.",
  "findingsHeading": "Documentation discrepancies",
  "findingsDescription": "Compare the OpenAPI specification with observed results."
}, ko: {
  "breadcrumb": "필드 규칙 분석",
  "privacyHeading": "개인정보 보호 설계",
  "privacyDescription": "모든 분석은 브라우저 안에서만 실행됩니다.",
  "heroTitle": "API를 이해하세요.",
  "heroSubtitle": "문서 그 이상으로.",
  "heroDescription": "응답 샘플에서 국가·버전별 규칙을 발견하고 OpenAPI 문서와 비교하세요.",
  "uploadHeading": "분석할 데이터를 선택하세요",
  "uploadDescription": "로컬 파일에서 API 계약의 숨겨진 패턴을 찾아냅니다.",
  "samplesHeading": "응답 샘플 업로드",
  "samplesDescription": "JSON 응답 데이터의 숨겨진 규칙 분석",
  "specHeading": "OpenAPI 명세 업로드",
  "specDescription": "실제 응답과 API 문서 비교",
  "chooseSamples": "응답 파일 선택",
  "chooseSpec": "OpenAPI 파일 선택",
  "rulesHeading": "필드 규칙 분석",
  "rulesDescription": "필드를 선택해 국가 및 버전별 존재 여부를 확인하세요.",
  "discoveredFields": "발견한 필드",
  "matrixHeading": "필드 존재 매트릭스",
  "nextHeading": "다음에 확인할 요청",
  "nextDescription": "위의 필드를 선택해 추천 요청을 확인하고 응답을 추가하세요.",
  "nextHint": "추천 요청은 선택한 필드의 상세 영역에 표시됩니다.",
  "findingsHeading": "문서와 실제 API의 차이",
  "findingsDescription": "OpenAPI 명세와 분석 결과를 대조합니다."
} } as const;

// Shared language state for Rule Discovery and BlindSpot.
export type Language = Lang;
export const LANGUAGE_STORAGE_KEY = "blind-spot-language";
const LEGACY_KEYS = ["api-archaeology-language", "lang"] as const;
export function getLanguage(): Language {
  try {
    const selected = localStorage.getItem(LANGUAGE_STORAGE_KEY) ?? LEGACY_KEYS.map(key => localStorage.getItem(key)).find(value => value !== null);
    return selected === "ko" ? "ko" : "en";
  } catch { return "en"; }
}
export let language: Language = getLanguage();
export function setLanguage(next: Language) {
  language = next;
  try { localStorage.setItem(LANGUAGE_STORAGE_KEY, next); } catch { /* session-only preference */ }
}
export const t = (en: string, ko: string) => language === "ko" ? ko : en;
const dictionary: Record<string, string> = {
  "All analysis runs locally in your browser.": "모든 분석은 브라우저 안에서만 실행됩니다.",
  "Discover country and version-specific rules in response samples and compare them with OpenAPI documentation.": "응답 샘플에서 국가·버전별 규칙을 발견하고, OpenAPI 문서와 다른 부분을 근거와 함께 확인하세요.",
  "Choose your analysis data": "분석할 데이터를 선택하세요",
  "Discover hidden API contract patterns from local files.": "로컬 파일을 읽어 API 계약의 숨겨진 패턴을 찾아냅니다.",
  "Upload response samples": "응답 샘플 업로드",
  "Discover hidden rules from JSON responses": "JSON 응답 데이터로 숨겨진 규칙 분석",
  ".JSON · processed locally": ".JSON · 로컬에서만 처리",
  "Upload OpenAPI specification": "OpenAPI 명세 업로드",
  "Compare actual responses with API documentation": "실제 데이터와 API 문서를 나란히 비교",
  "Files are never sent to a server.": "파일은 서버로 전송되지 않습니다.",
  "View sample format": "샘플 형식 보기",
  "Try sample data": "샘플 데이터로 체험하기",
  "Field rule analysis": "필드 규칙 분석",
  "Select a field to inspect its presence by country and version.": "필드를 선택해 국가 및 버전별 필드 존재 여부를 살펴보세요.",
  "Recommended requests": "다음에 확인할 요청",
  "Validate uncertain rules with additional response samples.": "추가 응답 샘플로 불확실한 규칙을 검증하세요.",
  "Documentation discrepancies": "문서와 실제 API의 차이",
  "Compare the OpenAPI specification with observed results.": "OpenAPI 명세와 분석 결과를 대조합니다.",
  "JavaScript is required.": "JavaScript가 필요합니다.",
  "Workspace": "워크스페이스",
  "Analysis": "분석",
  "Rule Discovery": "규칙 탐색",
  "BlindSpot": "릴리스 검토",
  "RESOURCES": "리소스",
  "WORKSPACE": "작업 공간",
  "LOCAL SESSION": "로컬 세션",
  "Private by design": "개인정보 보호 설계",
  "Understand your API.": "API를 이해하세요.",
  "Beyond the documentation.": "문서 그 이상으로.",
  "Catch what your": "릴리스 테스트가",
  "release tests missed.": "놓친 변경을 찾으세요.",
  "Compare baseline and candidate responses across environments. Surface API drift before it reaches your clients.": "기준 및 후보 응답을 비교해 API 변경을 발견하세요.",
  "Set up a comparison": "비교 설정",
  "Analyze field presence across two sets of API observations.": "두 API 관측 데이터의 필드 존재 여부를 분석합니다.",
  "Baseline response samples": "기준 응답 샘플",
  "The expected behavior — previous release": "이전 릴리스의 예상 동작",
  "Candidate response samples": "후보 응답 샘플",
  "The observed behavior — new release": "새 릴리스의 관측 동작",
  "Local analysis only. Files never leave the browser.": "로컬 분석만 수행합니다. 파일은 브라우저를 벗어나지 않습니다.",
  "Load synthetic demo": "예시 데이터 불러오기",
  "Analyze differences": "차이 분석",
  "Release health": "릴리스 상태",
  "Detailed checks": "상세 검사",
  "Show passed checks": "통과한 검사 표시",
  "Endpoint / cohort": "엔드포인트 / 그룹",
  "Field": "필드",
  "Expected": "예상",
  "Baseline": "기준",
  "Candidate": "후보",
  "Status": "상태",
  "Evidence": "근거",
  "Recommended retests": "권장 재검사",
  "Prioritized by observed changes and missing evidence.": "관측된 변경과 부족한 근거를 기준으로 우선순위를 정합니다.",
  "Evidence inspector": "근거 확인",
  "“Passed” means this field-presence check matched enough candidate observations, not a guarantee of client compatibility. A missing parent is unobservable; null is present.": "통과는 충분한 후보 관측에서 필드 존재 여부가 일치했다는 의미이며 호환성을 보장하지 않습니다. 상위 필드가 없으면 관측 불가이며 null은 존재로 간주합니다.",
  "Evidence-driven": "근거 기반",
  "Browser-native": "브라우저 기반",
  "No data upload": "데이터 업로드 없음",
  "API INTELLIGENCE": "API 분석",
  "RELEASE INTELLIGENCE": "릴리스 분석",
  "GET STARTED / 01": "시작하기 / 01",
  "DISCOVERY ENGINE / 02": "탐색 엔진 / 02",
  "NEXT ACTIONS / 03": "다음 작업 / 03",
  "SCHEMA VERIFICATION / 04": "명세 검증 / 04",
  "DISCOVERED FIELDS": "발견된 필드",
  "FIELD PRESENCE MATRIX": "필드 존재 매트릭스",
  "Observed": "관측됨",
  "LIVE ANALYSIS": "실시간 분석",
  "COMPARE RELEASES / 01": "릴리스 비교 / 01",
  "RISK OVERVIEW / 02": "위험 요약 / 02",
  "OBSERVED DATA": "관측 데이터",
  "FIELD CHANGE REPORT": "필드 변경 보고서",
  "ACTION ITEMS / 03": "작업 항목 / 03",
  "REQUIRED": "필수",
  "OPTIONAL": "선택"
};
export function initLanguage(onChange: () => void) {
  const select = document.getElementById("language") as HTMLSelectElement | null;
  if (!select) return;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes: {node: Text; original: string}[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.parentElement?.closest("script,style,select,pre")) continue;
    if (node.data.trim()) nodes.push({node,original:node.data});
  }
  const translate = (original: string) => {
    const trimmed = original.trim();
    const exact = dictionary[trimmed];
    if (exact) return original.replace(trimmed,exact);
    const prefixed = /^(?:[↗↻●◈⌘○]\\s*)+/.exec(trimmed)?.[0] ?? "";
    const suffix = /\\s*[↗↘]$/.exec(trimmed)?.[0] ?? "";
    const core = trimmed.slice(prefixed.length,trimmed.length-suffix.length).trim();
    return dictionary[core] ? original.replace(core,dictionary[core]) : original;
  };
  const apply = () => {
    document.documentElement.lang = language;
    select.value = language;
    for (const {node,original} of nodes) node.data = language === "ko" ? translate(original) : original;
  };
  apply();
  select.addEventListener("change", () => {
    setLanguage(select.value === "ko" ? "ko" : "en");
    apply();
    onChange();
  });
}
