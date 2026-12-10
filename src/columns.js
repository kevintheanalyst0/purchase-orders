// Which columns the app understands in each of the four files, and how to tell the files apart by their headers.
import { matchColumns } from "../kit/src/core/index.js";

export const SALES_FIELDS = [
  { key: "date", label: "Fecha", required: true, aliases: ["fecha", "date", "dia", "fecha de venta", "fecha de la venta"] },
  { key: "product", label: "Producto", required: true, aliases: ["articulo", "descripcion", "nombre", "product", "product_name", "item", "sku"] },
  { key: "qty", label: "Cantidad vendida", required: true, aliases: ["cantidad", "piezas", "unidades", "quantity", "qty", "vendido", "cant"] },
  { key: "branch", label: "Sucursal", aliases: ["almacen", "tienda", "branch", "bodega", "plaza", "ubicacion"] },
];
export const STOCK_FIELDS = [
  { key: "product", label: "Producto", required: true, aliases: ["articulo", "descripcion", "nombre", "product", "product_name", "item", "sku"] },
  { key: "onHand", label: "Existencia", required: true, aliases: ["inventario", "stock", "cantidad", "on_hand", "existencias", "disponible", "en almacen"] },
  { key: "branch", label: "Sucursal", aliases: ["almacen", "tienda", "branch", "bodega", "plaza", "ubicacion"] },
  { key: "min", label: "Mínimo", aliases: ["minimo", "stock minimo", "punto de reorden", "reorder_point", "inventario minimo", "nivel minimo", "reorden"] },
  { key: "lastMove", label: "Último movimiento", aliases: ["ultimo movimiento", "ultima entrada o salida", "last_movement", "ultima salida", "ultima venta", "movimiento"] },
];
export const LINK_FIELDS = [
  { key: "product", label: "Producto", required: true, aliases: ["articulo", "descripcion", "nombre", "product", "product_name", "item", "sku"] },
  { key: "supplier", label: "Proveedor", required: true, aliases: ["supplier", "supplier_name", "se compra a", "comprar a", "vendedor"] },
  { key: "primary", label: "Principal", aliases: ["es principal", "is_primary", "preferido", "proveedor principal", "primario"] },
  { key: "lead", label: "Días de entrega", aliases: ["dias de entrega", "tiempo de entrega", "lead_days", "entrega", "dias", "plazo de entrega"] },
  { key: "pack", label: "Piezas por caja", aliases: ["piezas por caja", "caja", "pack_size", "empaque", "multiplo", "piezas por paquete"] },
  { key: "minQty", label: "Pedido mínimo (piezas)", aliases: ["pedido minimo piezas", "minimo de compra", "min_order_qty", "cantidad minima", "pedido minimo (piezas)"] },
  { key: "cost", label: "Costo", aliases: ["costo unitario", "unit_cost", "precio de compra", "precio de costo", "precio"] },
];
export const SUPPLIER_FIELDS = [
  { key: "supplier", label: "Proveedor", required: true, aliases: ["supplier", "supplier_name", "nombre", "razon social", "empresa"] },
  { key: "email", label: "Correo", aliases: ["correo", "email", "contact_email", "correo electronico", "e-mail", "mail"] },
  { key: "minAmount", label: "Pedido mínimo ($)", aliases: ["pedido minimo", "pedido minimo $", "min_order_amount", "monto minimo", "minimo de compra ($)", "compra minima"] },
  { key: "payDays", label: "Días de pago", aliases: ["dias de pago", "payment_days", "credito", "dias de credito", "plazo de pago"] },
];
export const KINDS = { sales: SALES_FIELDS, stock: STOCK_FIELDS, links: LINK_FIELDS, suppliers: SUPPLIER_FIELDS };
export const KIND_LABEL = { sales: "Ventas", stock: "Inventario", links: "Qué se compra a quién", suppliers: "Proveedores" };

export function autoMap(kind, headers) {
  const fields = KINDS[kind], { mapping } = matchColumns(headers, fields);
  return { mapping, missingRequired: fields.filter((f) => f.required && !mapping[f.key]).map((f) => f.label) };
}
/** Valid when every required field has a column and no header is used twice. */
export function mappingIsValid(kind, mapping) {
  const used = Object.values(mapping).filter(Boolean);
  return KINDS[kind].filter((f) => f.required).every((f) => mapping[f.key]) && new Set(used).size === used.length;
}
/** Which of the four files is this? Scores how much of each kind the headers cover; null when unclear or nothing fits. */
export function sniff(headers) {
  const score = {};
  for (const kind of Object.keys(KINDS)) {
    const { mapping, missingRequired } = autoMap(kind, headers);
    if (missingRequired.length) continue;
    const n = Object.values(mapping).filter(Boolean).length;
    if (n >= 2) score[kind] = n;   // one lone "Nombre" column is not enough to say what a file is
  }
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  if (ranked.length > 1 && ranked[0][1] === ranked[1][1]) return null;
  return ranked[0][0];
}
