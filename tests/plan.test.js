import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPlan, roundQty, explain } from "../src/plan.js";
import { sampleInput, tiny } from "./helpers.js";
import { isoToDay } from "../kit/src/core/index.js";

const expected = JSON.parse(readFileSync(new URL("./fixtures/expected-plan.json", import.meta.url)));
/** `n` pieces a day sold for 28 days ending day 1000. */
const daily = (product, n, branch = "") => Array.from({ length: 28 }, (_, i) => ({ day: 973 + i, product, branch, qty: n }));
const A = (extra = {}) => ({ product: "A", supplier: "S", ...extra });

test("the sample plan matches an independent computation (every product, every supplier)", () => {
  const plan = buildPlan(sampleInput());
  assert.equal(plan.window.to, isoToDay(expected.today));
  assert.equal(plan.products.length, Object.keys(expected.products).length);
  for (const p of plan.products) { const e = expected.products[p.product]; assert.ok(e, p.product); assert.equal(p.qty, e.qty, p.product); assert.equal(p.supplier, e.supplier); assert.equal(p.amount, e.amount, p.product); }
  assert.equal(plan.orders.length, Object.keys(expected.suppliers).length);
  for (const o of plan.orders) { const e = expected.suppliers[o.supplier]; assert.equal(o.total, e.total, o.supplier); assert.equal(o.lines.length, e.lines); assert.equal(o.shortfall, e.shortfall, o.supplier); }
});
test("the sample has one order below its supplier's minimum", () => {
  const short = buildPlan(sampleInput()).orders.filter((o) => o.shortfall > 0);
  assert.equal(short.length, 1); assert.match(short[0].supplier, /^Química/);
});

test("rounding: up to whole boxes, never below the minimum order (which is also in boxes)", () => {
  assert.equal(roundQty(17, 12, 0), 24);
  assert.equal(roundQty(24, 12, 0), 24);       // exact boxes stay exact
  assert.equal(roundQty(0.0001, 12, 0), 12);
  assert.equal(roundQty(5, 12, 48), 48);       // the minimum wins
  assert.equal(roundQty(5, 12, 30), 36);       // the minimum itself goes up to boxes
  assert.equal(roundQty(5, 1, 0), 5);
});

test("quantity rule: sells 2 a day, 7 days to arrive, 7 safety days, has 9 -> needs 28 - 9 = 19 -> 24 in boxes of 12", () => {
  const plan = buildPlan(tiny({ sales: daily("A", 2), stock: [{ product: "A", onHand: 9 }], links: [A({ pack: 12 })], suppliers: [{ supplier: "S" }] }), { today: 1000 });
  const [p] = plan.products; assert.equal(p.missing, 19); assert.equal(p.qty, 24); assert.equal(p.boxes, 2); assert.equal(p.perWeek, 14);
  assert.equal(explain(p, 7), "Vendes 14 por semana. Para 14 días (7 de entrega y 7 de margen) necesitas tener 28. Tienes 9, te faltan 19, pides 24 (2 cajas de 12).");
});
test("no order while stock covers the lead time and is above the minimum", () => {
  const plan = buildPlan(tiny({ sales: daily("A", 2), stock: [{ product: "A", onHand: 15, min: 5 }], links: [A()], suppliers: [{ supplier: "S" }] }), { today: 1000 });
  assert.equal(plan.products.length, 0);                       // 15 > 2 * 7
  const low = buildPlan(tiny({ sales: daily("A", 2), stock: [{ product: "A", onHand: 14, min: 5 }], links: [A()], suppliers: [{ supplier: "S" }] }), { today: 1000 });
  assert.equal(low.products[0].qty, 14);                       // 14 <= 14: orders up to 28
});
test("below the minimum triggers even with no sales, and orders up to the minimum", () => {
  const plan = buildPlan(tiny({ sales: [], stock: [{ product: "A", onHand: 3, min: 10 }], links: [A()], suppliers: [{ supplier: "S" }] }), { today: 1000 });
  assert.equal(plan.products[0].qty, 7);
  assert.equal(buildPlan(tiny({ stock: [{ product: "A", onHand: 0, min: 0 }], links: [A()], suppliers: [{ supplier: "S" }] }), { today: 1000 }).products.length, 0);
});
test("branches are decided one by one, then added up: one empty shelf is not hidden by full shelves elsewhere", () => {
  const sales = [...daily("A", 1, "Norte"), ...daily("A", 1, "Sur")];
  const stock = [{ product: "A", branch: "Norte", onHand: 2 }, { product: "A", branch: "Sur", onHand: 500 }];
  const plan = buildPlan(tiny({ sales, stock, links: [A()], suppliers: [{ supplier: "S" }] }), { today: 1000 });
  const [p] = plan.products; assert.equal(p.branches.length, 1); assert.equal(p.branches[0].branch, "Norte"); assert.equal(p.qty, 12);   // target 14, has 2
  const both = buildPlan(tiny({ sales, stock: [{ product: "A", branch: "Norte", onHand: 2 }, { product: "A", branch: "Sur", onHand: 3 }], links: [A()], suppliers: [{ supplier: "S" }] }), { today: 1000 });
  assert.equal(both.products[0].qty, 12 + 11); assert.equal(both.products[0].branches.length, 2);
});
test("weeks of history and safety days change the numbers; sales outside the window are ignored", () => {
  const sales = [...daily("A", 2), { day: 900, product: "A", branch: "", qty: 5000 }];
  const input = tiny({ sales, stock: [{ product: "A", onHand: 0 }], links: [A()], suppliers: [{ supplier: "S" }] });
  assert.equal(buildPlan(input, { today: 1000 }).products[0].qty, 28);
  assert.equal(buildPlan(input, { today: 1000, safetyDays: 14 }).products[0].qty, 42);
  assert.equal(buildPlan(input, { today: 1000, weeks: 2 }).products[0].qty, 28);       // 2 a day over the last 14 days is the same rate
});
test("a product with two suppliers goes to the one marked principal; without a mark, the first listed", () => {
  const stock = [{ product: "A", onHand: 0, min: 5 }], suppliers = [{ supplier: "S1" }, { supplier: "S2" }];
  assert.equal(buildPlan(tiny({ stock, suppliers, links: [A({ supplier: "S1", primary: false }), A({ supplier: "S2", primary: true })] }), { today: 1000 }).products[0].supplier, "S2");
  assert.equal(buildPlan(tiny({ stock, suppliers, links: [A({ supplier: "S1" }), A({ supplier: "S2" })] }), { today: 1000 }).products[0].supplier, "S1");
});
test("grouping and totals per supplier, with the supplier's minimum amount checked", () => {
  const stock = [{ product: "A", onHand: 0, min: 10 }, { product: "B", onHand: 0, min: 10 }, { product: "C", onHand: 0, min: 10 }];
  const links = [A({ cost: 5 }), { product: "B", supplier: "S", cost: 8 }, { product: "C", supplier: "T", cost: 2 }].map((l) => ({ primary: null, lead: 7, pack: 1, minQty: 0, ...l }));
  const plan = buildPlan({ ...tiny({ stock, suppliers: [{ supplier: "S", minAmount: 200 }, { supplier: "T", minAmount: 10 }] }), links }, { today: 1000 });
  const S = plan.orders.find((o) => o.supplier === "S"), T = plan.orders.find((o) => o.supplier === "T");
  assert.equal(S.lines.length, 2); assert.equal(S.total, 130); assert.equal(S.shortfall, 70);
  assert.equal(T.total, 20); assert.equal(T.shortfall, 0);
  assert.equal(plan.orders[0].supplier, "S");   // biggest total first
});
test("matching ignores case, accents and spaces between files", () => {
  const plan = buildPlan(tiny({ stock: [{ product: "  Frijol 1 KG ", onHand: 0, min: 5 }], links: [{ product: "frijol 1 kg", supplier: "Aurora" }], suppliers: [{ supplier: "AURORA", minAmount: 1 }], sales: [{ day: 1000, product: "FRIJOL 1 kg", qty: 1 }] }), { today: 1000 });
  assert.equal(plan.products.length, 1); assert.equal(plan.warnings.length, 0);
});

const types = (plan) => plan.warnings.map((w) => w.type).sort();
test("warning: negative stock is flagged and counted as zero", () => {
  const plan = buildPlan(tiny({ stock: [{ product: "A", onHand: -6, min: 10 }], links: [A()], suppliers: [{ supplier: "S" }] }), { today: 1000 });
  assert.deepEqual(types(plan), ["negative"]); assert.equal(plan.products[0].qty, 10);
});
test("warning: no movement for more than 60 days (needs the date column)", () => {
  const stock = [{ product: "A", onHand: 50, lastMove: 1000 - 61 }, { product: "B", onHand: 50, lastMove: 1000 - 60 }, { product: "C", onHand: 50, lastMove: null }];
  const links = ["A", "B", "C"].map((product) => ({ product, supplier: "S" }));
  const plan = buildPlan(tiny({ stock, links, suppliers: [{ supplier: "S" }] }), { today: 1000 });
  assert.deepEqual(plan.warnings.map((w) => [w.type, w.product]), [["stale", "A"]]);
});
test("warning: product in stock with no supplier is flagged once and never ordered", () => {
  const plan = buildPlan(tiny({ stock: [{ product: "A", branch: "X", onHand: 0, min: 9 }, { product: "A", branch: "Y", onHand: 0, min: 9 }] }), { today: 1000 });
  assert.deepEqual(types(plan), ["no-supplier"]); assert.equal(plan.orders.length, 0);
});
test("warning: sold but missing from the inventory (whole product, or only one branch)", () => {
  const sales = [{ day: 1000, product: "Z", qty: 3 }, { day: 1000, product: "A", branch: "Sur", qty: 4 }];
  const plan = buildPlan(tiny({ sales, stock: [{ product: "A", branch: "Norte", onHand: 99 }], links: [A()], suppliers: [{ supplier: "S" }] }), { today: 1000 });
  assert.deepEqual(plan.warnings.map((w) => [w.type, w.product, w.branch]), [["sold-no-stock", "A", "Sur"], ["sold-no-stock", "Z", ""]]);
});
test("warning: no cost, and a supplier that is not in the suppliers list", () => {
  const plan = buildPlan(tiny({ stock: [{ product: "A", onHand: 0, min: 4 }], links: [A({ cost: null, supplier: "Fantasma" })] }), { today: 1000 });
  assert.deepEqual(types(plan), ["no-cost", "unknown-supplier"]); assert.equal(plan.orders[0].total, 0);
});
test("the sample shows exactly its planted data problems", () => {
  const t = types(buildPlan(sampleInput()));
  assert.deepEqual(t, ["negative", "no-supplier", "sold-no-stock", "stale", "stale"]);
});
test("never touches the network while building a plan", () => {
  const saved = globalThis.fetch, calls = []; globalThis.fetch = (...a) => { calls.push(a); throw new Error("network"); };
  try { buildPlan(sampleInput()); } finally { globalThis.fetch = saved; }
  assert.equal(calls.length, 0);
});
test("100 000 sales lines are handled in well under a second", () => {
  const input = sampleInput(), base = input.sales, big = [];
  while (big.length < 100000) big.push(...base);
  input.sales = big.slice(0, 100000);
  const t0 = Date.now(); const plan = buildPlan(input); assert.ok(Date.now() - t0 < 1000, `took ${Date.now() - t0} ms`); assert.ok(plan.products.length > 0);
});
