// From raw records (keyed by the client's own headers) to clean rows, plus counts of what was dropped.
import { parseDate, parseNumber } from "../kit/src/core/index.js";

const text = (v) => (v === null || v === undefined ? "" : String(v).trim());
/** Names are matched across files ignoring case, accents and extra spaces, because nobody types them the same way twice. */
export const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const yes = (v) => /^(si|sí|s|yes|y|1|true|x|principal)$/i.test(text(v));

/** Rows: {day, product, branch, qty}. Without a date, a product or a number of pieces the line is dropped and counted; returns are ignored. */
export function prepareSales(records, mapping) {
  const rows = []; let dropped = 0, returns = 0;
  for (const rec of records) {
    const day = parseDate(rec[mapping.date]), qty = parseNumber(rec[mapping.qty]), product = text(rec[mapping.product]);
    if (day === null || qty === null || !product) { dropped++; continue; }
    if (qty <= 0) { returns++; continue; }
    rows.push({ day, product, branch: mapping.branch ? text(rec[mapping.branch]) : "", qty });
  }
  return { rows, dropped, returns };
}
/** Rows: {product, branch, onHand, min, lastMove (day or null)}. A repeated product+branch line is added up and counted. */
export function prepareStock(records, mapping) {
  const rows = [], idx = new Map(); let dropped = 0, merged = 0;
  for (const rec of records) {
    const product = text(rec[mapping.product]), onHand = parseNumber(rec[mapping.onHand]);
    if (!product || onHand === null) { dropped++; continue; }
    const branch = mapping.branch ? text(rec[mapping.branch]) : "";
    const min = mapping.min ? parseNumber(rec[mapping.min]) : null, lastMove = mapping.lastMove ? parseDate(rec[mapping.lastMove]) : null;
    const k = norm(branch) + "|" + norm(product);
    if (idx.has(k)) { const r = rows[idx.get(k)]; r.onHand += onHand; merged++; continue; }
    idx.set(k, rows.length); rows.push({ product, branch, onHand, min: min === null ? 0 : min, lastMove });
  }
  return { rows, dropped, merged };
}
/** Rows: {product, supplier, primary (bool or null when the column is missing), lead, pack, minQty, cost (or null)}. */
export function prepareLinks(records, mapping) {
  const rows = []; let dropped = 0;
  for (const rec of records) {
    const product = text(rec[mapping.product]), supplier = text(rec[mapping.supplier]);
    if (!product || !supplier) { dropped++; continue; }
    const num = (k, d) => { const v = mapping[k] ? parseNumber(rec[mapping[k]]) : null; return v === null ? d : v; };
    rows.push({ product, supplier, primary: mapping.primary ? yes(rec[mapping.primary]) : null, lead: num("lead", 7), pack: Math.max(1, Math.round(num("pack", 1))), minQty: Math.max(0, num("minQty", 0)), cost: mapping.cost ? parseNumber(rec[mapping.cost]) : null });
  }
  return { rows, dropped };
}
/** Rows: {supplier, email, minAmount, payDays}. */
export function prepareSuppliers(records, mapping) {
  const rows = []; let dropped = 0;
  for (const rec of records) {
    const supplier = text(rec[mapping.supplier]);
    if (!supplier) { dropped++; continue; }
    const m = mapping.minAmount ? parseNumber(rec[mapping.minAmount]) : null, p = mapping.payDays ? parseNumber(rec[mapping.payDays]) : null;
    rows.push({ supplier, email: mapping.email ? text(rec[mapping.email]) : "", minAmount: m === null ? 0 : m, payDays: p === null ? null : p });
  }
  return { rows, dropped };
}
