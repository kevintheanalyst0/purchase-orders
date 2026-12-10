// In-browser self-test: real file loading (all four at once, shuffled, odd headers), the numbers against an independent computation,
// the controls, the order text, the e-mail draft, the data warnings, a phone-width check, privacy. Run with `npm run browser-test`.
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = document.getElementById("result");
const publish = (extra = {}) => { const body = JSON.stringify({ results, ...extra }); out.textContent = body; fetch("/__result", { method: "POST", body }).catch(() => {}); };
async function test(name, fn) {
  publish({ partial: true, running: name });
  try { const detail = await fn(); results.push({ name, ok: true, detail: detail ?? "" }); }
  catch (e) { results.push({ name, ok: false, detail: String((e && e.message) || e) }); }
  publish({ partial: true });
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const waitFor = async (fn, what, ms = 12000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(50); } throw new Error(`timeout: ${what}`); };

const frame = document.getElementById("app");
const win = frame.contentWindow;
await waitFor(() => frame.contentDocument.readyState === "complete" && win.__app, "app loaded", 15000);
const doc = frame.contentDocument;
const violations = [], errors = [];
win.addEventListener("securitypolicyviolation", (e) => violations.push(`${e.violatedDirective} ${e.blockedURI}`));
win.addEventListener("error", (e) => errors.push(e.message));

const q = (sel, d = doc) => d.querySelector(sel);
const qa = (sel, d = doc) => [...d.querySelectorAll(sel)];
const kpi = (label) => qa(".kit-kpi").find((k) => k.textContent.startsWith(label))?.querySelector(".kit-kpi-value")?.textContent;
const click = (el) => el.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
const setValue = (el, v, ev = "change") => { el.value = v; el.dispatchEvent(new win.Event(ev, { bubbles: true })); };
const tab = (id) => click(q(`.kit-tab[data-page="${id}"]`));
const onReview = () => q(".po-controls");
const csvFile = (name, text) => new File([text], name, { type: "text/csv" });
const texts = {};
for (const f of ["ventas", "inventario", "productos-proveedor", "proveedores"]) texts[f] = await (await fetch(`../data/${f}-ejemplo.csv`)).text();
const files = () => [csvFile("a-ventas.csv", texts.ventas), csvFile("b-inventario.csv", texts.inventario), csvFile("c-compras.csv", texts["productos-proveedor"]), csvFile("d-prov.csv", texts.proveedores)];
const expected = await (await fetch("../tests/fixtures/expected-plan.json")).json();
const money = (n) => n.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const total = Object.values(expected.suppliers).reduce((s, x) => s + x.total, 0);
const shortCount = Object.values(expected.suppliers).filter((s) => s.shortfall > 0).length;
const reset = () => { win.__app.state.files = {}; win.__app.state.today = null; win.__app.state.queue = []; win.__app.showIntake(); };

await test("first screen: one drop area, four slots (one optional), the sample button, the privacy promise, Ver mi pedido disabled", async () => {
  assert(qa(".po-drop").length === 1, "one drop area");
  assert(qa(".po-slot").length === 4, "four slots");
  assert(/opcional/.test(q('.po-slot[data-kind="suppliers"]').textContent), "suppliers slot is optional");
  assert(qa(".po-drop .kit-btn").some((b) => b.textContent.includes("ejemplo")), "sample button");
  assert(/no se suben a ningún servidor/.test(doc.body.textContent), "privacy line");
  assert(q(".po-go .kit-btn").disabled, "Ver mi pedido disabled");
  return "ok";
});

await test("sample data: orders, products, totals and every supplier card match the independent computation", async () => {
  qa(".po-drop .kit-btn").find((b) => b.textContent.includes("ejemplo")).click();
  await waitFor(() => onReview(), "review shown");
  assert(kpi("Pedidos por mandar") === String(Object.keys(expected.suppliers).length), `orders ${kpi("Pedidos por mandar")}`);
  assert(kpi("Productos a pedir") === String(Object.keys(expected.products).length), `products ${kpi("Productos a pedir")}`);
  assert(kpi("Total de los pedidos") === money(total), `total ${kpi("Total de los pedidos")} vs ${money(total)}`);
  assert(qa(".po-order").length === Object.keys(expected.suppliers).length, "one card per supplier");
  for (const card of qa(".po-order")) {
    const e = expected.suppliers[card.dataset.supplier]; assert(e, card.dataset.supplier);
    assert(qa(".po-line", card).length === e.lines, `${card.dataset.supplier} lines`);
    assert(card.querySelector(".po-order-total").textContent === e.total.toLocaleString("es-MX", { style: "currency", currency: "MXN" }), `${card.dataset.supplier} total ${card.querySelector(".po-order-total").textContent}`);
    assert(!!card.querySelector(".po-short") === (e.shortfall > 0), `${card.dataset.supplier} shortfall banner`);
  }
  assert(qa(".po-short").length === shortCount, "one card under its minimum");
  return `${Object.keys(expected.suppliers).length} suppliers, ${Object.keys(expected.products).length} products, ${money(total)}`;
});

await test("the product table shows every number and matches the expected quantities", async () => {
  tab("producto");
  await waitFor(() => q(".po-table"), "table");
  const rows = qa(".po-table tbody tr");
  assert(rows.length === Object.keys(expected.products).length, `${rows.length} rows`);
  for (const r of rows) { const name = r.querySelector("td.name").textContent, e = expected.products[name]; assert(e, name); assert(r.querySelector("td.strong").textContent === String(e.qty), `${name} pide ${r.querySelector("td.strong").textContent} vs ${e.qty}`); }
  tab("pedidos");
  return `${rows.length} rows`;
});

await test("'Cómo se calculó' opens the sentence and the branch breakdown; the copy text and the mail draft carry the same lines", async () => {
  await waitFor(() => q(".po-order"), "orders");
  const card = q(".po-order"), supplier = card.dataset.supplier;
  click(card.querySelector(".po-line .po-link"));
  await waitFor(() => q(".po-why"), "explanation");
  const why = q(".po-why p").textContent;
  assert(/^Vendes \d+ por semana\. Para \d+ días \(\d+ de entrega y 7 de margen\) necesitas tener \d+\. Tienes \d+, te faltan \d+, pides \d+/.test(why), why);
  assert(q(".po-why li"), "branch breakdown");
  const link = q(`.po-order[data-supplier="${supplier}"] a.kit-btn`);
  const href = link.getAttribute("href"); assert(href.startsWith("mailto:pedidos@"), href);
  const body = new URLSearchParams(href.split("?")[1]).get("body");
  const names = qa(`.po-order[data-supplier="${supplier}"] .po-line-name`).map((n) => n.textContent);
  for (const n of names) assert(body.includes(n), `mail body has ${n}`);
  assert(/\bpiezas\b/.test(body), "pieces in body");
  return why;
});

await test("weeks of history, safety days and the date change the plan", async () => {
  const before = kpi("Total de los pedidos");
  setValue(q('select[aria-label="Días de margen"]'), "14");
  await waitFor(() => kpi("Total de los pedidos") !== before, "total changes with safety days");
  const bigger = kpi("Total de los pedidos");
  assert(Number(bigger.replace(/[^0-9]/g, "")) > Number(before.replace(/[^0-9]/g, "")), "more margin means a bigger order");
  setValue(q('select[aria-label="Días de margen"]'), "7");
  await waitFor(() => kpi("Total de los pedidos") === before, "back to the original");
  setValue(q('select[aria-label="Ventas de las últimas"]'), "8");
  await waitFor(() => win.__app.state.review.plan.window.days === 56, "window of 8 weeks");
  setValue(q('select[aria-label="Ventas de las últimas"]'), "4");
  setValue(q(".po-date"), "2026-11-01");
  await waitFor(() => win.__app.state.review.plan.window.to !== win.__app.state.review.plan.window.from && kpi("Total de los pedidos") !== before, "date moves the window");
  setValue(q(".po-date"), "2026-11-15");
  await waitFor(() => kpi("Total de los pedidos") === before, "back to the sample day");
  return `margin 14 days: ${bigger} vs ${before}`;
});

await test("data warnings page lists the five planted problems with their explanation", async () => {
  tab("avisos");
  await waitFor(() => qa(".po-warn").length === 4, "four groups");
  const types = qa(".po-warn").map((w) => w.dataset.type).sort();
  assert(JSON.stringify(types) === JSON.stringify(["negative", "no-supplier", "sold-no-stock", "stale"]), types.join());
  assert(kpi("Avisos de datos") === "5", "five in the tile");
  assert(/Lentejas 500 g/.test(q('.po-warn[data-type="negative"]').textContent), "negative product named");
  assert(/Candado 40 mm/.test(q('.po-warn[data-type="no-supplier"]').textContent), "no-supplier product named");
  tab("pedidos");
  return types.join(", ");
});

await test("all four files dropped together, in any order, are recognised by their columns", async () => {
  reset();
  await win.__app.loadFiles(files().reverse());
  await waitFor(() => q(".po-slots"), "back on the first screen");
  assert(qa(".po-slot.done").length === 4, `${qa(".po-slot.done").length} slots filled`);
  assert(!q(".po-go .kit-btn").disabled, "Ver mi pedido enabled");
  click(q(".po-go .kit-btn"));
  await waitFor(() => onReview(), "review");
  assert(kpi("Total de los pedidos") === money(total), "same total as the sample");
  return "4 files, shuffled, same result as the sample";
});

await test("without the suppliers file the order still works (no e-mail, no minimum); one required file missing blocks Ver mi pedido", async () => {
  reset();
  await win.__app.loadFiles(files().slice(0, 3));
  await waitFor(() => q(".po-slots"), "first screen");
  assert(qa(".po-slot.done").length === 3 && !q(".po-go .kit-btn").disabled, "three files are enough");
  click(q(".po-go .kit-btn")); await waitFor(() => onReview(), "review");
  assert(/sin correo registrado/.test(q(".po-order").textContent), "says there is no e-mail");
  assert(qa(".po-short").length === 0, "no minimum amounts without the suppliers file");
  tab("avisos"); await waitFor(() => qa(".po-warn").some((w) => w.dataset.type === "unknown-supplier"), "unknown supplier warning");
  reset();
  await win.__app.loadFiles(files().slice(0, 2));
  await waitFor(() => q(".po-slots"), "first screen");
  assert(q(".po-go .kit-btn").disabled, "two files are not enough");
  return "ok";
});

await test("odd column names work; unknown columns open the column screen and the user can finish", async () => {
  reset();
  await win.__app.loadFiles([
    csvFile("v.csv", "Día,Artículo,Piezas,Tienda\n10/11/2026,Sal,5,Norte\n11/11/2026,Sal,6,Norte\n"),
    csvFile("i.csv", "Almacén,Descripción,Stock\nNorte,Sal,2\n"),
    csvFile("c.csv", "Articulo,Comprar a,Entrega\nSal,Salinera,3\n"),
  ]);
  await waitFor(() => q(".po-slots"), "first screen");
  assert(qa(".po-slot.done").length === 3, `odd names recognised: ${qa(".po-slot.done").length}`);
  reset();
  await win.__app.loadFiles([csvFile("raro.csv", "colA,colB,colC\n10/11/2026,Sal,5\n")], "sales");
  await waitFor(() => q("#map-date"), "column screen");
  const go = () => qa(".kit-btn").find((b) => b.textContent === "Continuar");
  assert(go().disabled, "Continuar starts disabled");
  setValue(q("#map-date"), "colA"); setValue(q("#map-product"), "colB"); setValue(q("#map-qty"), "colC");
  assert(!go().disabled, "Continuar enabled");
  go().click();
  await waitFor(() => q(".po-slot.done"), "back with the file loaded");
  assert(q('.po-slot.done[data-kind="sales"]'), "sales slot filled after mapping");
  return "ok";
});

await test("a file with no valid rows, an unrecognised file and an unsupported file give clear messages", async () => {
  reset();
  await win.__app.loadFiles([csvFile("vacio.csv", "Fecha,Producto,Cantidad\nno es fecha,Sal,3\n10/11/2026,,4\n")], "sales");
  await waitFor(() => /No encontramos filas válidas/.test(doc.body.textContent), "no valid rows");
  await win.__app.loadFiles([csvFile("otra.csv", "Nombre,Edad\nAna,3\n")]);
  await waitFor(() => /no se reconoció/.test(doc.body.textContent), "unrecognised");
  await win.__app.loadFiles([new File([new Uint8Array([1, 2, 3])], "foto.png")]);
  await waitFor(() => /no es compatible|no pudimos leerlo/.test(doc.body.textContent), "unsupported");
  assert(q(".kit-banner.error"), "error banner");
  return q(".kit-banner.error").textContent;
});

await test("phone width: nothing scrolls sideways on any page", async () => {
  reset(); qa(".po-drop .kit-btn").find((b) => b.textContent.includes("ejemplo")).click();
  await waitFor(() => onReview(), "review");
  frame.style.width = "390px";
  await sleep(300);
  for (const t of ["pedidos", "producto", "avisos"]) { tab(t); await sleep(200); assert(doc.documentElement.scrollWidth <= 390, `${t}: page is ${doc.documentElement.scrollWidth}px wide`); }
  tab("pedidos"); await sleep(200);
  assert(doc.documentElement.scrollWidth <= 390, "orders page fits");
  frame.style.width = "";
  return "390 px: orders, products and warnings fit";
});

await test("processing a file makes no network request, and nothing leaves the browser", async () => {
  reset();
  const before = win.performance.getEntriesByType("resource").length;
  const calls = []; const realFetch = win.fetch; win.fetch = (...a) => { calls.push(String(a[0])); return realFetch.apply(win, a); };
  const xhr = []; const open = win.XMLHttpRequest.prototype.open; win.XMLHttpRequest.prototype.open = function (...a) { xhr.push(String(a[1])); return open.apply(this, a); };
  await win.__app.loadFiles(files()); await waitFor(() => qa(".po-slot.done").length === 4, "files loaded");
  click(q(".po-go .kit-btn")); await waitFor(() => onReview(), "review");
  tab("producto"); tab("avisos"); tab("pedidos");
  win.fetch = realFetch; win.XMLHttpRequest.prototype.open = open;
  assert(calls.length === 0 && xhr.length === 0, `requests made while processing: ${[...calls, ...xhr].join(", ")}`);
  const newOnes = win.performance.getEntriesByType("resource").slice(before).map((e) => new URL(e.name).origin).filter((o) => o !== win.location.origin);
  assert(newOnes.length === 0, `third-party requests: ${newOnes.join(", ")}`);
  let fetchBlocked = false, imgBlocked = false;
  try { await win.fetch("https://example.com/leak?data=1"); } catch { fetchBlocked = true; }
  await new Promise((resolve) => { const i = new win.Image(); i.onerror = () => { imgBlocked = true; resolve(); }; i.onload = resolve; i.src = "https://example.com/beacon.png"; setTimeout(resolve, 2000); });
  assert(fetchBlocked && imgBlocked, "probes to a third-party site were not blocked");
  assert(violations.length >= 2, `CSP reports: ${violations.length}`);
  return `0 fetch, 0 XHR while processing; blocked: ${violations.slice(0, 2).join(" | ")}`;
});

await test("no script errors happened during the whole run", async () => {
  assert(errors.length === 0, errors.join(" | "));
  return "clean";
});

publish({ partial: false });
document.title = "DONE";
