// Builds the four files a business would really keep, from the single source of sample data in ../common (invented data):
//   data/ventas-ejemplo.csv              the sales lines
//   data/inventario-ejemplo.csv          stock per branch, with its minimum and the date of its last movement
//   data/productos-proveedor-ejemplo.csv what is bought from whom: days to deliver, pieces per box, minimum order, cost
//   data/proveedores-ejemplo.csv         the suppliers: e-mail, minimum order in pesos, days to pay
// One supplier's minimum is raised so the sample shows an order that falls short of it.
// A few deliberate flaws are added, because real files have them and the app must show them instead of hiding them:
//   one stock line with a negative quantity, two lines with no movement for months, one product nobody supplies,
//   one product that sells but has no stock line at all. The sample's "today" is 2026-11-15, the last day of its sales.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseBuffer, toRecords, toCsv, dayToISO, isoToDay } from "../kit/src/core/index.js";

const SRC = fileURLToPath(new URL("../../common/data/sample/", import.meta.url));
const OUT = fileURLToPath(new URL("../data/", import.meta.url));
const load = (f) => toRecords(parseBuffer(readFileSync(SRC + f), f).tables[0]);
const by = (rows, key) => new Map(rows.map((r) => [r[key], r]));
const P = by(load("products.csv"), "product_id"), B = by(load("branches.csv"), "branch_id"), S = by(load("suppliers.csv"), "supplier_id");
const ddmmyyyy = (iso) => { const d = dayToISO(isoToDay(iso)); return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`; };
const ascii = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "");
const cols = (rows) => Object.keys(rows[0]).map((k) => ({ key: k, label: k }));
const pname = (id) => P.get(id).product_name;

const sales = load("sales.csv").map((r) => ({ Folio: r.order_id, Fecha: ddmmyyyy(r.date), Sucursal: B.get(r.branch_id).branch_name, Producto: pname(r.product_id), Cantidad: Number(r.quantity), Importe: Number(r.total) }));

// the flaws, on fixed products so the sample is always the same
const NO_SUPPLIER = "P057", NOT_IN_STOCK = "P060", NEGATIVE = ["B02", "P011"], STALE = [["B01", "P040"], ["B03", "P033"]];
let stock = load("inventory.csv").filter((r) => r.product_id !== NOT_IN_STOCK).map((r) => {
  const isNeg = r.branch_id === NEGATIVE[0] && r.product_id === NEGATIVE[1];
  const stale = STALE.some(([b, p]) => b === r.branch_id && p === r.product_id);
  return { Sucursal: B.get(r.branch_id).branch_name, Producto: pname(r.product_id), Existencia: isNeg ? -6 : Number(r.on_hand), Mínimo: Number(r.reorder_point), "Último movimiento": ddmmyyyy(stale ? "2026-08-14" : r.last_movement) };
});
const links = load("product_suppliers.csv").filter((r) => r.product_id !== NO_SUPPLIER).map((r) => ({
  Producto: pname(r.product_id), Proveedor: S.get(r.supplier_id).supplier_name, Principal: r.is_primary === "1" ? "Sí" : "No", "Días de entrega": Number(r.lead_days), "Piezas por caja": Number(r.pack_size), "Pedido mínimo (piezas)": Number(r.min_order_qty), Costo: Number(r.unit_cost),
}));
const suppliers = load("suppliers.csv").map((s) => ({ Proveedor: s.supplier_name, Correo: `pedidos@${ascii(s.supplier_name).slice(0, 18)}.example.com`, "Pedido mínimo ($)": s.supplier_name.startsWith("Química") ? 2500 : Number(s.min_order_amount), "Días de pago": Number(s.payment_days) }));

mkdirSync(OUT, { recursive: true });
for (const [f, rows] of [["ventas-ejemplo.csv", sales], ["inventario-ejemplo.csv", stock], ["productos-proveedor-ejemplo.csv", links], ["proveedores-ejemplo.csv", suppliers]]) writeFileSync(OUT + f, toCsv(cols(rows), rows));
console.log(`ventas ${sales.length}, inventario ${stock.length}, productos-proveedor ${links.length}, proveedores ${suppliers.length}`);
console.log(`flaws: no supplier = ${pname(NO_SUPPLIER)}; sold but not in stock = ${pname(NOT_IN_STOCK)}; negative = ${pname(NEGATIVE[1])} (${B.get(NEGATIVE[0]).branch_name}); no movement = ${STALE.map(([b, p]) => pname(p) + " (" + B.get(b).branch_name + ")").join(", ")}`);
