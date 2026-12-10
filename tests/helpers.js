import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseBuffer, toRecords } from "../kit/src/core/index.js";
import { autoMap } from "../src/columns.js";
import * as P from "../src/prepare.js";

const DATA = fileURLToPath(new URL("../data/", import.meta.url));
const load = (file, kind, fn) => { const recs = toRecords(parseBuffer(readFileSync(DATA + file), file).tables[0]); return fn(recs, autoMap(kind, Object.keys(recs[0])).mapping); };
export function sampleInput() {
  return {
    sales: load("ventas-ejemplo.csv", "sales", P.prepareSales).rows, stock: load("inventario-ejemplo.csv", "stock", P.prepareStock).rows,
    links: load("productos-proveedor-ejemplo.csv", "links", P.prepareLinks).rows, suppliers: load("proveedores-ejemplo.csv", "suppliers", P.prepareSuppliers).rows,
  };
}
/** A tiny hand-made world: one branch, one product, one supplier. Override any piece. */
export function tiny({ sales = [], stock = [], links = [], suppliers = [] } = {}) {
  return {
    sales: sales.map((s) => ({ branch: "", ...s })), stock: stock.map((s) => ({ branch: "", min: 0, lastMove: null, ...s })),
    links: links.map((l) => ({ primary: null, lead: 7, pack: 1, minQty: 0, cost: 10, ...l })), suppliers: suppliers.map((s) => ({ email: "", minAmount: 0, payDays: null, ...s })),
  };
}
