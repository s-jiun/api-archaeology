import { writeFileSync } from "node:fs";
import { callShop, fullGrid, makeRandom, ORDERS } from "./shop.ts";

const random = makeRandom(7);
// Nobody happened to record KR + 3.1 orders, so couponId's first version is unclear.
const before = fullGrid(random).filter(
  (s) => !(s.endpoint === ORDERS && s.country === "KR" && s.appVersion === "3.1"),
);
const extra = callShop(ORDERS, "KR", "3.1", random);
const save = (name: string, data: unknown) =>
  writeFileSync(new URL(`../samples/${name}.json`, import.meta.url), JSON.stringify(data, null, 1) + "\n");
save("before", before);
save("one-more-request", [extra]);
save("after", [...before, extra]);
console.log(`before: ${before.length} samples, after: ${before.length + 1}`);
