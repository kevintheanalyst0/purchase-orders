// Screens before the plan: the first screen (four files, dropped together or one by one) and the column matching screen.
import { h, clear, Button, Banner } from "../kit/src/ui/index.js";
import { KIND_LABEL } from "../src/index.js";

const header = (brand) => h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" }, h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, "Pedido a proveedores")));
const CHECK = '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const icon = (html) => Object.assign(h("span", { class: "po-ico" }), { innerHTML: html });

/** slots: [{kind, hint, required, loaded (file name or null)}]. onFiles(File[]) classifies each file by its headers. */
export function renderIntake(root, { brand, message, slots, onFiles, onPick, onSample, onGo, canGo }) {
  clear(root);
  const input = h("input", { type: "file", multiple: true, accept: ".xlsx,.xls,.csv,.txt", class: "kit-sr", "aria-label": "Elegir archivos" });
  input.addEventListener("change", () => { const f = [...input.files]; input.value = ""; if (f.length) onFiles(f); });
  const zone = h("div", { class: "kit-drop po-drop", role: "button", tabindex: "0", "aria-label": "Soltar tus archivos aquí" },
    h("h2", {}, "Suelta aquí tus archivos"), h("p", {}, "Los cuatro juntos o de uno en uno: la página reconoce cuál es cuál por sus columnas."),
    h("div", { class: "actions" }, Button({ label: "Elegir archivos", kind: "primary", onClick: (e) => { e.stopPropagation(); input.click(); } }), Button({ label: "Probar con datos de ejemplo", onClick: (e) => { e.stopPropagation(); onSample(); } })),
    h("div", { class: "kit-privacy" }, h("span", {}, "Tus archivos se procesan en tu navegador y no se suben a ningún servidor.")));
  zone.addEventListener("click", () => input.click());
  zone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
  for (const ev of ["dragenter", "dragover"]) zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("over"); });
  for (const ev of ["dragleave", "drop"]) zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove("over"); });
  zone.addEventListener("drop", (e) => { const f = [...((e.dataTransfer && e.dataTransfer.files) || [])]; if (f.length) onFiles(f); });
  const slotEl = (s) => h("li", { class: `po-slot ${s.loaded ? "done" : ""}`, "data-kind": s.kind },
    h("span", { class: "po-slot-mark" }, s.loaded ? icon(CHECK) : null),
    h("div", { class: "po-slot-text" }, h("b", {}, KIND_LABEL[s.kind], s.required ? null : h("em", {}, " · opcional")), h("span", {}, s.loaded ? s.loaded : s.hint)),
    h("button", { type: "button", class: "po-link", onclick: () => onPick(s.kind) }, s.loaded ? "Cambiar" : "Elegir"));
  root.append(header(brand), h("main", { class: "kit-main po-narrow" },
    h("div", { class: "po-hero" }, h("h1", {}, "Control sobre tus pedidos a proveedores"),
      h("p", {}, "Con lo que vendiste y lo que tienes en inventario, la página arma qué pedir a cada proveedor, cuánto, y por qué. Tú lo revisas y lo mandas.")),
    message ? Banner({ kind: message.kind, text: message.text }) : null, zone, input,
    h("ul", { class: "po-slots" }, slots.map(slotEl)),
    h("div", { class: "po-go" }, Button({ label: "Ver mi pedido", kind: "primary", onClick: onGo, type: "button" }), canGo ? null : h("span", { class: "kit-hint" }, "Faltan archivos obligatorios: ventas, inventario y qué se compra a quién.")),
  ));
  const go = root.querySelector(".po-go .kit-btn"); go.disabled = !canGo;
}

export function renderMapping(root, { brand, title, headers, mapping, fields, previewRows, onConfirm, onCancel, message }) {
  clear(root);
  const selects = new Map(), required = new Set(fields.filter((f) => f.required).map((f) => f.key));
  const confirm = Button({ label: "Continuar", kind: "primary", onClick: () => onConfirm(Object.fromEntries([...selects].map(([k, el]) => [k, el.value || null]).filter(([, v]) => v))) });
  const hint = h("p", { class: "kit-hint", role: "status" });
  const validate = () => {
    const used = [...selects.values()].map((el) => el.value).filter(Boolean);
    const ok = [...required].every((k) => selects.get(k).value), unique = new Set(used).size === used.length;
    confirm.disabled = !(ok && unique);
    hint.textContent = !ok ? `Elige al menos: ${fields.filter((f) => f.required).map((f) => f.label.toLowerCase()).join(", ")}.` : !unique ? "Cada columna solo puede usarse una vez." : "";
  };
  const rows = fields.map((f) => {
    const select = h("select", { class: "po-select", id: `map-${f.key}`, onchange: validate },
      h("option", { value: "" }, required.has(f.key) ? "— elige una columna —" : "— no tengo esta columna —"),
      headers.map((hd) => h("option", { value: hd, selected: mapping[f.key] === hd }, hd)));
    selects.set(f.key, select);
    return h("div", { class: "po-map-row" }, h("label", { for: `map-${f.key}` }, f.label, required.has(f.key) ? h("span", { class: "req" }, "*") : null), select);
  });
  const preview = h("div", { class: "po-preview kit-card" }, h("div", { class: "kit-card-title", style: "margin-bottom:8px" }, "Así se ve tu archivo"),
    h("div", { class: "po-scroll" }, h("table", {}, h("thead", {}, h("tr", {}, headers.map((x) => h("th", {}, x)))), h("tbody", {}, previewRows.map((r) => h("tr", {}, r.map((v) => h("td", {}, v === null || v === undefined ? "" : String(v)))))))));
  root.append(header(brand), h("main", { class: "kit-main po-narrow" },
    h("div", { class: "po-hero" }, h("h1", {}, "Revisemos tus columnas"), h("p", {}, `No reconocimos todas las columnas del archivo de ${title} por su nombre. Dinos cuál es cuál.`)),
    message ? Banner({ kind: message.kind, text: message.text }) : null, h("div", { class: "po-map" }, rows), hint,
    h("div", { style: "display:flex;gap:10px;flex-wrap:wrap" }, confirm, Button({ label: "Elegir otro archivo", onClick: onCancel })), preview));
  validate();
}
