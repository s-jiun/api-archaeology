// A made-up shop API with 10 hidden rules. All names and data are invented.

import { compareVersions } from "./samples.ts";
import type { Json, Sample } from "./samples.ts";

export const COUNTRIES = ["DE", "FR", "JP", "KR", "US"];
export const VERSIONS = ["2.4", "2.5", "3.0", "3.1", "3.2", "3.3", "3.4"];
export const ORDERS = "GET /orders/{id}";
export const ME = "GET /users/me";

const atLeast = (v: string, min: string) => compareVersions(v, min) >= 0;

export interface HiddenRule {
  endpoint: string;
  path: string;
  applies: (country: string, version: string) => boolean;
}

export const HIDDEN_RULES: HiddenRule[] = [
  { endpoint: ORDERS, path: "couponId", applies: (c, v) => c === "KR" && atLeast(v, "3.2") },
  { endpoint: ORDERS, path: "taxBreakdown", applies: (c) => c === "US" },
  { endpoint: ORDERS, path: "deliverySlot", applies: (_c, v) => atLeast(v, "3.0") },
  { endpoint: ORDERS, path: "legacyStatus", applies: (_c, v) => !atLeast(v, "3.0") },
  { endpoint: ORDERS, path: "customsNumber", applies: (c, v) => c === "KR" && atLeast(v, "2.5") && !atLeast(v, "3.3") },
  { endpoint: ORDERS, path: "items[].bundleId", applies: (c, v) => (c === "KR" || c === "US") && atLeast(v, "3.3") },
  // Staggered rollout: KR first, JP later.
  { endpoint: ORDERS, path: "invoiceUrl", applies: (c, v) => (c === "KR" && atLeast(v, "3.0")) || (c === "JP" && atLeast(v, "3.2")) },
  { endpoint: ME, path: "pointBalance", applies: (c) => c === "KR" || c === "JP" },
  { endpoint: ME, path: "vatId", applies: (c) => c === "DE" || c === "FR" },
  { endpoint: ME, path: "loyaltyTier", applies: (c, v) => c === "JP" && atLeast(v, "3.1") },
];

/** Fields that come and go for reasons unrelated to country or version. */
export const RANDOM_FIELDS = [
  { endpoint: ORDERS, path: "giftMessage" },
  { endpoint: ORDERS, path: "refundReason" },
  { endpoint: ME, path: "referredBy" },
];

/** Small seeded random generator (mulberry32) so every run is repeatable. */
export function makeRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const applies = (endpoint: string, path: string, c: string, v: string) =>
  HIDDEN_RULES.find((r) => r.endpoint === endpoint && r.path === path)!.applies(c, v);

/** Pretends to call the API once. */
export function callShop(endpoint: string, country: string, version: string, random: () => number): Sample {
  const has = (path: string) => applies(endpoint, path, country, version);
  const n = (max: number) => Math.floor(random() * max);
  const r: { [key: string]: Json } = {};
  if (endpoint === ORDERS) {
    r.id = `ord_${n(1e6)}`;
    r.status = ["PAID", "SHIPPED", "DELIVERED"][n(3)];
    r.total = 1000 + n(90000);
    const items: Json[] = [];
    for (let i = n(4); i > 0; i--) { // sometimes empty
      const item: { [key: string]: Json } = { sku: `sku_${n(1000)}`, quantity: 1 + n(3) };
      if (has("items[].bundleId")) item.bundleId = `bnd_${n(100)}`;
      items.push(item);
    }
    r.items = items;
    if (has("couponId")) r.couponId = n(2) ? `cpn_${n(1000)}` : null;
    if (has("taxBreakdown")) r.taxBreakdown = { state: n(500), city: n(200) };
    if (has("deliverySlot")) r.deliverySlot = ["AM", "PM"][n(2)];
    if (has("legacyStatus")) r.legacyStatus = n(9);
    if (has("customsNumber")) r.customsNumber = `P${n(1e6)}`;
    if (has("invoiceUrl")) r.invoiceUrl = `https://shop.example/invoices/${n(1e6)}`;
    if (random() < 0.4) r.giftMessage = "Happy birthday!";
    if (random() < 0.2) r.refundReason = "SIZE";
  } else {
    r.id = `usr_${n(1e6)}`;
    r.nickname = n(3) ? `user${n(1000)}` : null;
    if (has("pointBalance")) r.pointBalance = n(5000);
    if (has("vatId")) r.vatId = `${country}${n(1e6)}`;
    if (has("loyaltyTier")) r.loyaltyTier = ["SILVER", "GOLD"][n(2)];
    if (random() < 0.3) r.referredBy = `usr_${n(1e6)}`;
  }
  return { endpoint, country, appVersion: version, response: r };
}

/** Every country and version, `perCell` times each. */
export function fullGrid(random: () => number, perCell = 3): Sample[] {
  const out: Sample[] = [];
  for (const e of [ORDERS, ME])
    for (const c of COUNTRIES)
      for (const v of VERSIONS)
        for (let i = 0; i < perCell; i++) out.push(callShop(e, c, v, random));
  return out;
}
