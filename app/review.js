// The three pages: Pedidos (one card per supplier), Por producto (every number) and Avisos de datos.
import { h, clear, download, loadScript } from "../kit/src/ui/dom.js";
import { Button, KpiTile } from "../kit/src/ui/components.js";
import { fmt } from "../kit/src/core/format.js";
import { dayToISO, isoToDay } from "../kit/src/core/values.js";
import { toCsv, toXlsx } from "../kit/src/core/exporters.js";
import { buildPlan, explain, orderText, mailtoUrl, EXPORT_COLUMNS, exportRows } from "../src/index.js";

const plural = (n, one, many) => (n === 1 ? one : many);
const WARN = {
  "negative": { title: "Existencia en negativo", why: "Casi siempre es una venta capturada sin dar de alta la compra. Se tomó como 0." },
  "stale": { title: "Sin movimiento hace meses", why: "Si no entra ni sale nada en meses, el número de existencia puede estar viejo. Revísalo antes de pedir." },
  "no-supplier": { title: "Producto sin proveedor", why: "No sabemos a quién se le compra, así que no entra en ningún pedido. Agrégalo en el archivo de qué se compra a quién." },
  "sold-no-stock": { title: "Se vende pero no está en el inventario", why: "No hay forma de saber cuánto hay, así que no se pudo pedir. Agrégalo al inventario." },
  "no-cost": { title: "Producto sin costo", why: "Se pide igual, pero el total del pedido queda corto." },
  "unknown-supplier": { title: "Proveedor que no está en tu lista", why: "Sin correo ni pedido mínimo. El pedido se arma igual." },
};

/** data: {sales, stock, links, suppliers, today, brand, source}. handlers: onChangeFiles, vendorBase. */
export function renderReview(root, { sales, stock, links, suppliers, today, brand = "", source = "", tab = null, mailDay = null, handlers = {} }) {
  const ui = { weeks: 4, safety: 7, tab: ["pedidos", "producto", "avisos"].includes(tab) ? tab : "pedidos", open: new Set(), copied: null };
  let current = today, plan = null;

  const dateInput = h("input", { type: "date", class: "kit-input po-date", value: dayToISO(current), "aria-label": "Fecha de los datos", onchange: (e) => { const d = e.target.value && isoToDay(e.target.value); if (d) { current = d; update(); } } });
  const sel = (label, key, values, unit) => h("label", { class: "po-ctl" }, h("span", {}, label),
    h("select", { class: "po-select", "aria-label": label, onchange: (e) => { ui[key] = Number(e.target.value); update(); } }, values.map((v) => h("option", { value: v, selected: ui[key] === v }, unit(v)))));
  const header = h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" },
    brand && h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, `Pedido a proveedores${source ? " · " + source : ""}`), h("span", { class: "kit-spacer" }),
    handlers.onChangeFiles && Button({ label: "Cambiar archivos", small: true, onClick: handlers.onChangeFiles })));
  const controls = h("div", { class: "po-controls kit-card" },
    sel("Ventas de las últimas", "weeks", [2, 4, 6, 8], (v) => `${v} semanas`), sel("Días de margen", "safety", [0, 3, 7, 10, 14], (v) => `${v} días`),
    h("label", { class: "po-ctl" }, h("span", {}, "Datos al día"), dateInput));
  const kpis = h("div", { class: "kit-grid" });
  const tiles = ["Pedidos por mandar", "Productos a pedir", "Total de los pedidos", "Avisos de datos"].map((label) => KpiTile({ label, className: "span-3" }));
  tiles.forEach((t) => kpis.append(t.el));
  const tabs = h("div", { class: "kit-tabs po-tabs", role: "tablist" });
  const body = h("div", { class: "po-body" });
  const actions = h("div", { class: "po-actions" });

  const tabDefs = () => [["pedidos", "Pedidos"], ["producto", "Por producto"], ["avisos", `Avisos de datos${plan.warnings.length ? ` (${plan.warnings.length})` : ""}`]];
  function drawTabs() {
    clear(tabs);
    for (const [id, label] of tabDefs()) tabs.append(h("button", { type: "button", role: "tab", class: `kit-tab ${ui.tab === id ? "active" : ""}`, "aria-selected": String(ui.tab === id), "data-page": id, onclick: () => { ui.tab = id; draw(); } }, label));
  }
  const opts = () => ({ today: mailDay ?? current, brand });

  async function copy(order, btn) {
    const text = orderText(order, opts());
    try { await navigator.clipboard.writeText(text); } catch { const t = h("textarea", { style: "position:fixed;opacity:0" }, text); document.body.append(t); t.select(); try { document.execCommand("copy"); } catch {} t.remove(); }
    ui.copied = order.supplier; btn.textContent = "¡Copiado!"; setTimeout(() => { btn.textContent = "Copiar pedido"; }, 1600);
  }
  function lineRow(order, l) {
    const id = order.supplier + "|" + l.product, open = ui.open.has(id);
    return h("li", { class: "po-line" },
      h("div", { class: "po-line-main" }, h("span", { class: "po-line-name" }, l.product), h("span", { class: "po-line-qty" }, `${fmt.int(l.qty)} pzas`, l.pack > 1 ? h("small", {}, ` ${fmt.int(l.boxes)} ${plural(l.boxes, "caja", "cajas")}`) : null), h("span", { class: "po-line-amt" }, l.cost === null ? "sin costo" : fmt.money(l.amount, true))),
      h("button", { type: "button", class: "po-link", "aria-expanded": String(open), onclick: () => { open ? ui.open.delete(id) : ui.open.add(id); draw(); } }, open ? "Ocultar cómo se calculó" : "Cómo se calculó"),
      open ? h("div", { class: "po-why" }, h("p", {}, explain(l, ui.safety)),
        h("ul", {}, l.branches.map((b) => h("li", {}, h("b", {}, b.branch || "Tienda"), ` tiene ${fmt.int(b.stock)}, vende ${fmt.number(b.perDay * 7)} por semana, le faltan ${Math.ceil(b.missing - 1e-9)}.`)))) : null);
  }
  function orderCard(o) {
    const copyBtn = Button({ label: "Copiar pedido", small: true, onClick: (e) => copy(o, e.currentTarget) });
    const mailBtn = h("a", { class: "kit-btn small", href: mailtoUrl(o, opts()), title: o.email ? `Abre tu correo con el pedido listo para ${o.email}` : "Abre tu correo con el pedido listo; falta el correo del proveedor" }, "Abrir en correo");
    return h("section", { class: `kit-card po-order ${o.shortfall ? "short" : ""}`, "data-supplier": o.supplier },
      h("div", { class: "po-order-head" }, h("div", {}, h("h3", {}, o.supplier), h("div", { class: "po-order-sub" }, o.email || "sin correo registrado", " · ", `${o.lines.length} ${plural(o.lines.length, "producto", "productos")}`)), h("div", { class: "po-order-total" }, fmt.money(o.total, true))),
      o.shortfall ? h("div", { class: "kit-banner warn po-short" }, `Este proveedor pide mínimo ${fmt.money(o.minAmount)} por pedido: faltan ${fmt.money(o.shortfall, true)}. Puedes juntarlo con el pedido de la próxima semana o agregar algo más.`) : null,
      h("ul", { class: "po-lines" }, o.lines.map((l) => lineRow(o, l))),
      h("div", { class: "po-order-actions" }, copyBtn, mailBtn));
  }
  function drawPedidos() {
    if (!plan.orders.length) return h("div", { class: "kit-empty" }, h("h2", {}, "Hoy no hay nada que pedir"), h("p", {}, "Con estas ventas y este inventario, nada se va a acabar antes de que llegue un pedido."));
    return h("div", { class: "po-orders" }, plan.orders.map(orderCard));
  }
  function drawProducto() {
    const rows = plan.products.map((p) => h("tr", {}, h("td", { class: "name" }, p.product), h("td", { class: "po-hide-sm" }, p.supplier), h("td", { class: "num po-hide-sm" }, fmt.int(p.perWeek)), h("td", { class: "num" }, fmt.int(p.stock)), h("td", { class: "num po-hide-sm" }, `${p.lead} d`), h("td", { class: "num po-hide-sm" }, fmt.int(Math.ceil(p.missing))), h("td", { class: "num strong" }, fmt.int(p.qty)), h("td", { class: "num" }, p.cost === null ? "—" : fmt.money(p.amount, true))));
    return h("div", { class: "kit-card" }, h("div", { class: "kit-table-wrap" }, h("table", { class: "po-table" },
      h("thead", {}, h("tr", {}, h("th", {}, "Producto"), h("th", { class: "po-hide-sm" }, "Proveedor"), h("th", { class: "num po-hide-sm" }, "Vende / sem."), h("th", { class: "num" }, "Hay"), h("th", { class: "num po-hide-sm" }, "Entrega"), h("th", { class: "num po-hide-sm" }, "Faltan"), h("th", { class: "num" }, "Pedir"), h("th", { class: "num" }, "Importe"))),
      h("tbody", {}, rows.length ? rows : h("tr", {}, h("td", { colspan: "8", class: "po-none" }, "Nada que pedir.")))),
    ), h("p", { class: "kit-hint" }, `Ventas de las últimas ${ui.weeks} semanas. "Faltan" suma las sucursales que se van a quedar cortas; "Pedir" ya está redondeado a cajas y al mínimo del proveedor.`));
  }
  function drawAvisos() {
    if (!plan.warnings.length) return h("div", { class: "kit-empty" }, h("h2", {}, "Tus datos se ven bien"), h("p", {}, "No encontramos nada raro en las ventas, el inventario o la lista de proveedores."));
    const groups = new Map(); for (const w of plan.warnings) (groups.get(w.type) || groups.set(w.type, []).get(w.type)).push(w);
    return h("div", { class: "po-warns" }, [...groups].map(([type, list]) => h("section", { class: "kit-card po-warn", "data-type": type },
      h("h3", {}, WARN[type].title, h("span", { class: "po-count" }, String(list.length))), h("p", { class: "kit-hint" }, WARN[type].why),
      h("ul", {}, list.slice(0, 12).map((w) => h("li", {}, w.product ? h("b", {}, w.product) : null, w.branch ? ` · ${w.branch}` : "", w.product ? " — " : "", w.detail))), list.length > 12 ? h("p", { class: "kit-hint" }, `…y ${list.length - 12} más`) : null)));
  }
  function draw() {
    drawTabs(); clear(body);
    body.append(ui.tab === "pedidos" ? drawPedidos() : ui.tab === "producto" ? drawProducto() : drawAvisos());
  }
  async function toExcel() {
    await loadScript(`${handlers.vendorBase || ""}sheetjs/xlsx.full.min.js`);
    download(`pedidos-${dayToISO(current)}.xlsx`, toXlsx({ XLSX: window.XLSX, sheetName: "Pedidos", columns: EXPORT_COLUMNS, rows: exportRows(plan, explain, ui.safety) }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }
  clear(actions);
  actions.append(Button({ label: "Descargar Excel", small: true, onClick: toExcel }), Button({ label: "Descargar CSV", small: true, onClick: () => download(`pedidos-${dayToISO(current)}.csv`, toCsv(EXPORT_COLUMNS, exportRows(plan, explain, ui.safety)), "text/csv;charset=utf-8") }));

  function update() {
    plan = buildPlan({ sales, stock, links, suppliers }, { today: current, weeks: ui.weeks, safetyDays: ui.safety });
    const total = plan.orders.reduce((s, o) => s + o.total, 0), short = plan.orders.filter((o) => o.shortfall).length;
    tiles[0].update(String(plan.orders.length), short ? `${short} ${plural(short, "no llega", "no llegan")} al mínimo del proveedor` : "", "", short ? "warn" : "");
    tiles[1].update(String(plan.products.length), "");
    tiles[2].update(fmt.money(total), "con los costos de tu lista");
    tiles[3].update(String(plan.warnings.length), plan.warnings.length ? "revísalos antes de mandar" : "todo en orden", plan.warnings.length ? "warn" : "good", "");
    draw();
  }
  root.classList.add("kit"); document.body.classList.add("kit");
  clear(root);
  root.append(header, h("main", { class: "kit-main po-main" }, controls, kpis, tabs, body, actions,
    h("p", { class: "kit-foot" }, "Tus archivos se procesan en tu navegador y no se suben a ningún servidor. Esta página sugiere; el pedido lo mandas tú.")));
  update();
  return { update, get plan() { return plan; }, ui, setToday: (d) => { current = d; dateInput.value = dayToISO(d); update(); } };
}
