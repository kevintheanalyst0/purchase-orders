"""Independent computation of the expected purchase plan, straight from the sample CSV files (no shared code with src/).
Writes tests/fixtures/expected-plan.json. Run: python3 tools/expected-plan.py"""
import csv, json, math, os, datetime as dt, unicodedata
D = os.path.join(os.path.dirname(__file__), "..", "data")
def rd(f): return list(csv.DictReader(open(os.path.join(D, f), encoding="utf-8-sig")))
def day(s): d, m, y = s.split("/"); return dt.date(int(y), int(m), int(d)).toordinal()
sales, stock, links, sups = rd("ventas-ejemplo.csv"), rd("inventario-ejemplo.csv"), rd("productos-proveedor-ejemplo.csv"), rd("proveedores-ejemplo.csv")
WEEKS, SAFETY = 4, 7
today = max(day(s["Fecha"]) for s in sales); days = WEEKS * 7; frm = today - days + 1
sold = {}
for s in sales:
    d = day(s["Fecha"])
    if frm <= d <= today: sold[(s["Sucursal"], s["Producto"])] = sold.get((s["Sucursal"], s["Producto"]), 0) + float(s["Cantidad"])
prim = {}
for l in links:
    if l["Producto"] not in prim or (l["Principal"] == "Sí" and prim[l["Producto"]]["Principal"] != "Sí"): prim[l["Producto"]] = l
agg = {}
for r in stock:
    l = prim.get(r["Producto"])
    if not l: continue
    on = max(0.0, float(r["Existencia"])); mn = float(r["Mínimo"]); lead = float(l["Días de entrega"])
    rate = sold.get((r["Sucursal"], r["Producto"]), 0) / days
    trigger = max(mn, rate * lead); target = max(mn, rate * (lead + SAFETY))
    if on <= trigger and target - on > 1e-9:
        a = agg.setdefault(r["Producto"], 0.0); agg[r["Producto"]] = a + (target - on)
out = {"today": dt.date.fromordinal(today).isoformat(), "products": {}, "suppliers": {}}
for p, miss in agg.items():
    l = prim[p]; pack = int(l["Piezas por caja"]); mq = float(l["Pedido mínimo (piezas)"])
    box = lambda n: math.ceil(n / pack - 1e-9) * pack
    qty = max(box(miss), box(mq) if mq > 0 else 0)
    amt = round(qty * float(l["Costo"]), 2)
    out["products"][p] = {"supplier": l["Proveedor"], "qty": qty, "amount": amt}
    s = out["suppliers"].setdefault(l["Proveedor"], {"total": 0.0, "lines": 0}); s["total"] = round(s["total"] + amt, 2); s["lines"] += 1
mins = {s["Proveedor"]: float(s["Pedido mínimo ($)"]) for s in sups}
for n, s in out["suppliers"].items(): s["shortfall"] = round(max(0, mins[n] - s["total"]), 2)
json.dump(out, open(os.path.join(os.path.dirname(__file__), "..", "tests", "fixtures", "expected-plan.json"), "w"), ensure_ascii=False, indent=1)
print(len(out["products"]), "products,", len(out["suppliers"]), "suppliers")
