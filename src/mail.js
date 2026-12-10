// The text of an order as it would be sent to a supplier, for copying, for the e-mail draft and for the spreadsheet.
import { dayToYMD } from "../kit/src/core/index.js";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function longDate(day) { const { y, m, d } = dayToYMD(day); return `${d} de ${MONTHS[m - 1]} de ${y}`; }
const piezas = (n) => `${n} ${n === 1 ? "pieza" : "piezas"}`;

export function lineText(l) {
  const boxes = l.pack > 1 ? ` (${l.boxes} ${l.boxes === 1 ? "caja" : "cajas"} de ${l.pack})` : "";
  return `• ${l.product}: ${piezas(l.qty)}${boxes}`;
}
export function orderSubject(order, today, brand = "") { return `Pedido${brand ? " de " + brand : ""} · ${longDate(today)}`; }
/** Plain text, one product per line, nothing the supplier would have to guess. */
export function orderText(order, { today, brand = "" } = {}) {
  return ["Hola, buen día.", "", `Te comparto el pedido para el ${longDate(today)}:`, "", ...order.lines.map(lineText), "", "¿Me confirmas existencia y fecha de entrega? Gracias.", brand].filter((x, i, a) => !(x === "" && i === a.length - 1)).join("\n").trimEnd();
}
/** A mailto: link that opens the person's own mail program with the draft ready; nothing is sent from here. */
export function mailtoUrl(order, opts) {
  return `mailto:${encodeURIComponent(order.email || "").replace(/%40/g, "@")}?subject=${encodeURIComponent(orderSubject(order, opts.today, opts.brand))}&body=${encodeURIComponent(orderText(order, opts))}`;
}
export const EXPORT_COLUMNS = [
  { key: "supplier", label: "Proveedor" }, { key: "product", label: "Producto" }, { key: "qty", label: "Piezas a pedir" }, { key: "boxes", label: "Cajas" }, { key: "pack", label: "Piezas por caja" },
  { key: "cost", label: "Costo" }, { key: "amount", label: "Importe" }, { key: "why", label: "Cómo se calculó" },
];
export function exportRows(plan, explain, safetyDays) {
  return plan.products.map((p) => ({ supplier: p.supplier, product: p.product, qty: p.qty, boxes: p.boxes, pack: p.pack, cost: p.cost === null ? "" : p.cost, amount: p.amount, why: explain(p, safetyDays) }));
}
