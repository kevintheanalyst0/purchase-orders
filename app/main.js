// Pedido a proveedores listo: drop the sales, stock, supplier-mapping and supplier files, see what to order from whom and why. All in the browser.
import { clear, Loading, parseFile } from "../kit/src/ui/index.js";
import { parseBuffer, toRecords, IntakeError, isoToDay } from "../kit/src/core/index.js";
import { KINDS, KIND_LABEL, autoMap, mappingIsValid, sniff, prepareSales, prepareStock, prepareLinks, prepareSuppliers } from "../src/index.js";
import { renderIntake, renderMapping } from "./view.js";
import { renderReview } from "./review.js";

const BRAND = "Cuadra"; // commercial brand (site and demos only), one line to change
const VENDOR = "kit/vendor/";
const SAMPLE_TODAY = "2026-11-15"; // the sample is a snapshot; real files use today's date
const app = document.getElementById("app");
const PREP = { sales: prepareSales, stock: prepareStock, links: prepareLinks, suppliers: prepareSuppliers };
const SLOTS = [
  { kind: "sales", required: true, hint: "Una fila por venta: fecha, producto, cantidad (y sucursal)" },
  { kind: "stock", required: true, hint: "Una fila por producto y sucursal: existencia (y mínimo, último movimiento)" },
  { kind: "links", required: true, hint: "A quién se compra cada producto, días de entrega, piezas por caja, costo" },
  { kind: "suppliers", required: false, hint: "Correo y pedido mínimo en pesos de cada proveedor" },
];
const state = { files: {}, queue: [], pending: null, today: null, source: "", flash: null, review: null };
const plural = (n, one, many) => (n === 1 ? one : many);
const num = (n) => n.toLocaleString("es-MX");
const have = () => Object.keys(state.files).length > 0;
const canGo = () => SLOTS.filter((s) => s.required).every((s) => state.files[s.kind]);
/** The day the data reaches: the last day with sales, never in the future. The person can change it. */
const dataDay = (rows) => Math.min(todayMx(), rows.reduce((m, r) => Math.max(m, r.day), -Infinity));
const todayMx = () => { const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date()); return isoToDay(p); };

function showIntake(message) {
  state.review = null; state.pending = null;
  renderIntake(app, { brand: BRAND, message: message || state.flash, slots: SLOTS.map((s) => ({ ...s, loaded: state.files[s.kind]?.name || null })), canGo: canGo(),
    onFiles: loadMany, onPick: (kind) => { inputs[kind].click(); }, onSample: loadSample, onGo: showReview });
  state.flash = null;
}

/** Bestguess of which file is which; a file the app cannot place goes to the slot that was asked for, or asks for a column check. */
async function loadMany(files, forced) {
  clear(app); app.append(Loading(files.length > 1 ? "Leyendo tus archivos…" : "Leyendo tu archivo…"));
  const notes = [], queue = [];
  for (const file of files) {
    try {
      const parsed = await parseFile(file, { vendorBase: VENDOR });
      let best = null;
      for (const t of parsed.tables) { const kind = sniff(t.headers); if (kind && (!forced || kind === forced)) { best = { kind, table: t }; break; } }
      if (!best && forced) best = { kind: forced, table: [...parsed.tables].sort((a, b) => autoMap(forced, a.headers).missingRequired.length - autoMap(forced, b.headers).missingRequired.length)[0] };
      if (!best) { const t = parsed.tables[0]; best = { kind: null, table: t }; }
      queue.push({ ...best, name: file.name });
    } catch (err) {
      notes.push(`${file.name}: ${err instanceof IntakeError ? err.message : "no pudimos leerlo."}`);
    }
  }
  state.queue = queue; state.notes = notes;
  next();
}

/** Process queued files one by one; a file that needs a column check shows that screen, then continues. */
function next() {
  while (state.queue.length) {
    const item = state.queue.shift();
    if (item.kind && mappingIsValid(item.kind, autoMap(item.kind, item.table.headers).mapping) && !new URLSearchParams(location.search).has("mapping")) { accept({ ...item, mapping: autoMap(item.kind, item.table.headers).mapping }); continue; }
    if (!item.kind) { state.notes.push(`${item.name}: no se reconoció de qué es (ventas, inventario, qué se compra o proveedores). Elígelo con el botón de cada recuadro.`); continue; }
    state.pending = { ...item, mapping: autoMap(item.kind, item.table.headers).mapping }; showMapping(); return;
  }
  const msgs = state.notes || []; state.notes = [];
  if (msgs.length) state.flash = { kind: "error", text: msgs.join(" ") };
  showIntake();
}

function accept({ kind, name, table, mapping }) {
  const { rows, dropped } = PREP[kind](toRecords(table), mapping);
  state.pending = null;
  if (rows.length === 0) { state.notes.push(`No encontramos filas válidas en el archivo de ${KIND_LABEL[kind].toLowerCase()}. Revisa las columnas.`); return; }
  state.files[kind] = { rows, dropped, name };
  if (dropped) state.notes.push(`${num(dropped)} ${plural(dropped, "fila se omitió", "filas se omitieron")} de ${KIND_LABEL[kind].toLowerCase()} por estar incompletas.`);
}

function showMapping() {
  const { kind, table, mapping } = state.pending;
  renderMapping(app, {
    brand: BRAND, title: KIND_LABEL[kind].toLowerCase(), headers: table.headers, mapping, fields: KINDS[kind], previewRows: table.rows.slice(0, 4),
    onConfirm: (m) => { accept({ ...state.pending, mapping: m }); next(); },
    onCancel: () => { state.pending = null; state.queue = []; next(); },
  });
}

async function loadSample() {
  clear(app); app.append(Loading("Cargando datos de ejemplo…"));
  try {
    const get = async (f) => parseBuffer(new Uint8Array(await (await fetch(`data/${f}`)).arrayBuffer()), f).tables[0];
    const files = { sales: "ventas-ejemplo.csv", stock: "inventario-ejemplo.csv", links: "productos-proveedor-ejemplo.csv", suppliers: "proveedores-ejemplo.csv" };
    state.files = {};
    for (const [kind, f] of Object.entries(files)) { const t = await get(f); state.files[kind] = { ...PREP[kind](toRecords(t), autoMap(kind, t.headers).mapping), name: f.replace("-ejemplo.csv", " de ejemplo").replace(/-/g, " ") }; }
    state.today = isoToDay(SAMPLE_TODAY); state.source = "datos de ejemplo"; state.flash = null;
    showReview();
  } catch { showIntake({ kind: "error", text: "No se pudieron cargar los datos de ejemplo." }); }
}

const inputs = {};
for (const { kind } of SLOTS) {
  const el = Object.assign(document.createElement("input"), { type: "file", accept: ".xlsx,.xls,.csv,.txt", hidden: true });
  el.addEventListener("change", () => { const f = el.files[0]; el.value = ""; if (f) loadMany([f], kind); }); document.body.append(el); inputs[kind] = el;
}

function showReview() {
  if (!canGo()) return;
  clear(app);
  const f = state.files;
  state.review = renderReview(app, { sales: f.sales.rows, stock: f.stock.rows, links: f.links.rows, suppliers: f.suppliers ? f.suppliers.rows : [], today: state.today ?? dataDay(f.sales.rows), mailDay: state.source === "datos de ejemplo" ? isoToDay(SAMPLE_TODAY) : todayMx(), brand: BRAND, source: state.source, tab: new URLSearchParams(location.search).get("tab"), handlers: { vendorBase: VENDOR, onChangeFiles: () => { state.files = {}; state.today = null; state.source = ""; showIntake(); } } });
}

window.__app = { state, loadFiles: (files, forced) => loadMany(files, forced), showReview, showIntake };
showIntake();
if (new URLSearchParams(location.search).has("sample")) loadSample();
