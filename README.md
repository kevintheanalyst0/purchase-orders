# purchase-orders

**Pedido a proveedores listo** (sample 4 of 8): reads recent sales, current stock and who each product is bought from, and
shows the suggested purchase order per supplier, ready to copy, open as an email draft, or download as Excel. Every quantity comes with
the sentence that explains it, and data problems are shown instead of hidden. It is a **sample** of what can be built, shown on the site
with invented data; each real project is built for its own case. It never sends anything to a supplier.

## The rules (one place: `src/plan.js`)

For every product in every branch, with the supplier it is normally bought from (the one marked *Principal*, else the first listed):

| Step | Rule |
|---|---|
| Sells per day | pieces sold in the last N weeks (default 4) ÷ days in that window; returns are ignored |
| Needs ordering | stock ≤ max(minimum, sells per day × delivery days). Stock below zero counts as zero |
| Target stock | max(minimum, sells per day × (delivery days + safety days)); safety days default 7 |
| Missing | target − stock |
| Quantity | missing summed over branches, rounded **up** to whole boxes, never below the supplier's minimum order for that product (also in boxes) |
| Supplier order | products grouped by supplier, priced with the cost column; flagged when the total is under the supplier's minimum amount, showing the shortfall |

Branches are decided one by one and then added up. Deciding on the grand total would let one full shelf hide an empty one elsewhere
(with the sample data, only 1 product would trigger instead of 28).

## Data warnings

Negative stock (counted as 0), no movement for more than 60 days (needs the last-movement column), product in stock with no supplier
(never ordered), product that sells but is not in the inventory (or not in one branch), product without a cost, supplier missing from the
suppliers list. The sample files contain one or two of each on purpose (`tools/make-sample.mjs` lists them).

## Files

Four files, dropped together (recognised by their column names, in any order) or one by one; columns can be matched by hand.
Required: **sales** (date, product, pieces), **stock** (product, on hand), **what is bought from whom** (product, supplier). Optional:
branch, minimum, last movement, principal flag, delivery days, pieces per box, minimum order, cost, and the **suppliers** file
(email, minimum amount in pesos). Names are matched across files ignoring case and accents.
The page works with the sample files in `data/`; the controls change the weeks of history, the safety days and the "data as of" date
(default: the last day with sales).

## Commands

```bash
npm test                # 23 tests: rules against an independent Python computation, rounding, grouping, each warning, 100 000 sales lines, no network, order text and email draft
npm run browser-test    # 13 real-browser checks (Edge from WSL): numbers against the same computation, files in any order, controls, phone width, odd files, privacy
npm run serve           # http://127.0.0.1:4199/index.html  (add ?sample to skip the first screen; &tab=producto or &tab=avisos)
npm run shots           # phone and desktop screenshots into demo/screenshots/
npm run make-sample     # rebuild the four sample files in data/ from ../common (invented data, with the planted data problems)
python3 tools/expected-plan.py   # rebuild tests/fixtures/expected-plan.json (independent computation of the plan)
```

Stack: plain ES modules, shared `web-kit` copied into `kit/`, no build step, CSP that only allows the page's own files.
