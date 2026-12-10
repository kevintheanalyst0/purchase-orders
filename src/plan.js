// The ordering rules. Everything here is plain numbers in, plain numbers out, so each rule can be tested on its own.
//
// For every product in every branch, with the supplier it is normally bought from (lead = days that supplier takes):
//   sells per day   = pieces sold in the last `weeks` weeks / days in that window
//   needs ordering  = stock <= max(minimum, sells per day * lead)        (it will run out before the order arrives, or already below the minimum)
//   target stock    = max(minimum, sells per day * (lead + safety days))
//   missing         = target - stock                                      (stock below zero counts as zero)
// Branches are added up per product, the total is rounded UP to whole boxes and is never below the supplier's minimum order
// for that product; then products are grouped by supplier, priced, and checked against the supplier's minimum amount.
import { norm } from "./prepare.js";

export const DEFAULTS = { weeks: 4, safetyDays: 7, staleDays: 60 };
const r1 = (n) => Math.round(n * 10) / 10;

/** Pieces to buy for a raw missing quantity: up to whole boxes, and at least the minimum order (itself rounded up to boxes). */
export function roundQty(missing, pack, minQty) {
  const pk = Math.max(1, pack), boxes = (n) => Math.ceil(n / pk - 1e-9) * pk;
  return Math.max(boxes(missing), minQty > 0 ? boxes(minQty) : 0);
}

/** The supplier a product is normally bought from: the one marked principal, else the first listed. */
export function primaryLink(links) {
  return links.find((l) => l.primary === true) || links[0];
}

/**
 * input: {sales, stock, links, suppliers} (prepared rows), options: {today (day number), weeks, safetyDays, staleDays}.
 * Returns {orders, products, warnings, window:{from,to,days}, today}.
 */
export function buildPlan({ sales, stock, links, suppliers }, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const today = o.today ?? sales.reduce((m, s) => Math.max(m, s.day), -Infinity);
  const days = o.weeks * 7, from = today - days + 1;
  const warnings = [];
  const warn = (type, product, branch, detail) => warnings.push({ type, product, branch: branch || "", detail });

  // sales per product+branch inside the window
  const sold = new Map(), soldProduct = new Map(), displayName = new Map();
  for (const s of sales) {
    if (s.day < from || s.day > today) continue;
    const kp = norm(s.product), kb = norm(s.branch);
    displayName.set(kp, displayName.get(kp) || s.product);
    sold.set(kb + "|" + kp, (sold.get(kb + "|" + kp) || 0) + s.qty);
    soldProduct.set(kp, (soldProduct.get(kp) || 0) + s.qty);
  }
  const linksBy = new Map();
  for (const l of links) { const k = norm(l.product); (linksBy.get(k) || linksBy.set(k, []).get(k)).push(l); }
  const supplierBy = new Map(suppliers.map((s) => [norm(s.supplier), s]));
  const stockKeys = new Set(stock.map((r) => norm(r.branch) + "|" + norm(r.product)));
  const stockProducts = new Set(stock.map((r) => norm(r.product)));

  const byProduct = new Map();
  const noSupplierSeen = new Set();
  for (const r of stock) {
    const kp = norm(r.product), kb = norm(r.branch);
    if (r.onHand < 0) warn("negative", r.product, r.branch, `Existencia en ${r.onHand}: se tomó como 0.`);
    if (r.lastMove !== null && today - r.lastMove > o.staleDays) warn("stale", r.product, r.branch, `Sin movimiento hace ${today - r.lastMove} días: puede que el dato de existencia esté viejo.`);
    const ls = linksBy.get(kp);
    if (!ls) { if (!noSupplierSeen.has(kp)) { noSupplierSeen.add(kp); warn("no-supplier", r.product, "", "No se sabe a quién se le compra: no entra en ningún pedido."); } continue; }
    const link = primaryLink(ls);
    const onHand = Math.max(0, r.onHand), perDay = (sold.get(kb + "|" + kp) || 0) / days;
    const lead = link.lead, trigger = Math.max(r.min, perDay * lead), target = Math.max(r.min, perDay * (lead + o.safetyDays));
    if (!(onHand <= trigger) || !(target - onHand > 1e-9)) continue;
    let p = byProduct.get(kp);
    if (!p) byProduct.set(kp, p = { key: kp, product: displayName.get(kp) || r.product, link, branches: [], perDay: 0, stock: 0, demand: 0, missing: 0 });
    const missing = target - onHand;
    p.branches.push({ branch: r.branch, stock: onHand, perDay, missing });
    p.perDay += perDay; p.stock += onHand; p.demand += target; p.missing += missing;
  }
  // sold but there is no stock line for it
  for (const [k, qty] of sold) {
    if (stockKeys.has(k)) continue;
    const [kb, kp] = [k.slice(0, k.indexOf("|")), k.slice(k.indexOf("|") + 1)];
    const brNice = sales.find((s) => norm(s.branch) === kb)?.branch || "";
    if (stockProducts.has(kp)) warn("sold-no-stock", displayName.get(kp), brNice, `Se vendieron ${qty} en ${brNice || "la tienda"} pero ahí no hay línea de inventario: no se pudo pedir.`);
  }
  for (const [kp, qty] of soldProduct) if (!stockProducts.has(kp)) warn("sold-no-stock", displayName.get(kp), "", `Se vendieron ${qty} pero no aparece en el inventario: no se pudo pedir.`);

  // products -> lines
  const products = [];
  for (const p of byProduct.values()) {
    const { link } = p, qty = roundQty(p.missing, link.pack, link.minQty), boxes = qty / link.pack;
    if (link.cost === null) warn("no-cost", p.product, "", "Sin costo: el total del pedido queda corto.");
    const supName = link.supplier, sup = supplierBy.get(norm(supName));
    products.push({
      product: p.product, supplier: supName, branches: p.branches.sort((a, b) => b.missing - a.missing), perWeek: r1(p.perDay * 7), stock: p.stock, lead: link.lead, horizon: link.lead + o.safetyDays,
      demand: r1(p.demand), missing: Math.ceil(p.missing - 1e-9), qty, boxes, pack: link.pack, minQty: link.minQty, cost: link.cost, amount: link.cost === null ? 0 : Math.round(qty * link.cost * 100) / 100,
      reason: qty > roundQty(p.missing, link.pack, 0) ? "min" : qty > Math.ceil(p.missing - 1e-9) ? "pack" : "exact", hasSupplierData: !!sup,
    });
  }
  // orders per supplier
  const orders = new Map();
  for (const p of products) {
    let ord = orders.get(p.supplier);
    if (!ord) {
      const sup = supplierBy.get(norm(p.supplier));
      if (!sup) warn("unknown-supplier", "", "", `"${p.supplier}" aparece en tus productos pero no en tu lista de proveedores: sin correo ni pedido mínimo.`);
      orders.set(p.supplier, ord = { supplier: p.supplier, email: sup?.email || "", minAmount: sup?.minAmount || 0, lines: [], total: 0 });
    }
    ord.lines.push(p); ord.total = Math.round((ord.total + p.amount) * 100) / 100;
  }
  const list = [...orders.values()].map((x) => ({ ...x, lines: x.lines.sort((a, b) => a.product.localeCompare(b.product, "es")), shortfall: x.minAmount > x.total ? Math.round((x.minAmount - x.total) * 100) / 100 : 0 }))
    .sort((a, b) => b.total - a.total);
  products.sort((a, b) => a.supplier.localeCompare(b.supplier, "es") || a.product.localeCompare(b.product, "es"));
  return { orders: list, products, warnings, window: { from, to: today, days }, today };
}

const plural = (n, one, many) => (n === 1 ? one : many);
const n0 = (n) => String(Math.round(n));
/** The sentence that shows how a quantity was reached, in the shop owner's words. */
export function explain(p, safetyDays) {
  const parts = [`Vendes ${n0(p.perWeek)} por semana.`, `Para ${p.horizon} días (${p.lead} de entrega y ${safetyDays} de margen) necesitas tener ${n0(p.demand)}.`,
    `Tienes ${n0(p.stock)}, te faltan ${n0(p.missing)}, pides ${n0(p.qty)}`];
  const tail = p.pack > 1 ? ` (${n0(p.boxes)} ${plural(p.boxes, "caja", "cajas")} de ${p.pack}${p.reason === "min" ? ", el mínimo del proveedor" : ""})` : p.reason === "min" ? " (el mínimo del proveedor)" : "";
  return parts.join(" ") + tail + ".";
}
