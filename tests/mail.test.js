import test from "node:test";
import assert from "node:assert/strict";
import { orderText, mailtoUrl, orderSubject, longDate } from "../src/mail.js";
import { isoToDay } from "../kit/src/core/index.js";

const today = isoToDay("2026-11-15");
const order = { supplier: "Granos y Más", email: "pedidos@granos.example.com", lines: [{ product: "Arroz 1 kg", qty: 24, boxes: 2, pack: 12 }, { product: "Sal 1 kg", qty: 1, boxes: 1, pack: 1 }] };
test("long date in Spanish", () => assert.equal(longDate(today), "15 de noviembre de 2026"));
test("the order text lists each product with pieces and boxes", () => {
  assert.equal(orderText(order, { today, brand: "Abarrotes Demo" }), "Hola, buen día.\n\nTe comparto el pedido para el 15 de noviembre de 2026:\n\n• Arroz 1 kg: 24 piezas (2 cajas de 12)\n• Sal 1 kg: 1 pieza\n\n¿Me confirmas existencia y fecha de entrega? Gracias.\nAbarrotes Demo");
});
test("mailto link carries recipient, subject and body, correctly encoded", () => {
  const u = mailtoUrl(order, { today, brand: "" });
  assert.ok(u.startsWith("mailto:pedidos@granos.example.com?subject="));
  const q = new URLSearchParams(u.split("?")[1]);
  assert.equal(q.get("subject"), orderSubject(order, today)); assert.equal(q.get("body"), orderText(order, { today }));
});
import { sniff } from "../src/columns.js";
test("file recognition needs more than one lone Nombre column", () => {
  assert.equal(sniff(["Nombre", "Edad"]), null);
  assert.equal(sniff(["Proveedor", "Correo"]), "suppliers");
  assert.equal(sniff(["Fecha", "Producto", "Cantidad"]), "sales");
});
