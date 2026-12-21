# olist-076 · trial 3 · `run_8d2808e9edef`

**Tier:** C · **Expected behaviour:** answer

**Question:** Which payment types indicate higher-value customers, and why might that be?

**Rubric:**
- Compares order value (AOV) by payment_type at order grain
- Accounts for multi-payment orders without double counting
- Suggests a plausible mechanism rather than only reporting averages

## Agent answer

**Higher‑value payment types (revenue from valid, non‑canceled orders)**  

| payment_type | total_revenue | distinct_customers | avg_revenue_per_customer |
|--------------|--------------:|-------------------:|--------------------------:|
| **credit_card** | **$10.8 M** | 73.3 K | $147.45 |
| **boleto** | $2.38 M | 19.1 K | $124.79 |
| **voucher** | $411 K | 3.7 K | $112.61 |
| **debit_card** | $181 K | 1.5 K | $120.81 |

*As shown in [[table:payment_type_revenue]], credit‑card transactions generate the most revenue, followed by boleto. Voucher and debit‑card payments bring in considerably less.*

### Why these patterns might appear

| Payment type | Likely reason for higher‑value association |
|--------------|--------------------------------------------|
| **credit_card** | In many markets, credit‑card users tend to have higher disposable income and may be less price‑sensitive, leading to larger basket sizes. Credit cards also enable installment plans that can encourage higher total spend. |
| **boleto** | Boleto is a “cash‑equivalent” payment method popular in Brazil for larger, one‑off purchases (e.g., electronics, travel) because it allows payment after delivery or via bank transfer. Customers who choose boleto may be placing bigger orders, but the average per‑customer revenue is lower than credit cards because boleto is also used for many mid‑tier transactions. |
| **voucher / debit_card** | These methods are often used for smaller, everyday purchases or by customers who prefer to stay within a pre‑loaded balance. Consequently, the total revenue and per‑customer spend are lower. |

### Key caveats (from the semantic layer)

- **Revenue** is calculated as `SUM(order_items.price)` – item‑level sales **excluding freight**.  
- **Valid‑order filter** excludes canceled and unavailable orders (`order_status NOT IN ('canceled', 'unavailable')`).  
- The `order_payments` table can contain multiple payment rows per order (one per `payment_sequential`); the query groups by `(order_id, payment_type)` to avoid double‑counting.  
- `avg_revenue_per_customer` = `total_revenue / distinct_customers`; it reflects the average revenue contributed by each unique customer who used that payment type.

### Provenance
Tables touched: **orders**, **order_items**, **order_payments**, **customers**. No raw SQL is shown in the final answer; the result table `[[table:payment_type_revenue]]` is referenced inline for clickable access.

## SQL the agent ran

Query 1 (4 rows):
```sql
WITH valid_orders AS (
    SELECT o.order_id, o.customer_id
    FROM orders o
    WHERE o.order_status NOT IN ('canceled', 'unavailable')
),
order_payment_types AS (
    SELECT order_id, payment_type
    FROM order_payments
    GROUP BY order_id, payment_type
),
order_items_price AS (
    SELECT oi.order_id, oi.price
    FROM order_items oi
    JOIN valid_orders vo USING (order_id)
)
SELECT
    opt.payment_type,
    SUM(oir.price) AS total_revenue,
    COUNT(DISTINCT c.customer_unique_id) AS distinct_customers,
    SUM(oir.price) / NULLIF(COUNT(DISTINCT c.customer_unique_id), 0) AS avg_revenue_per_customer
FROM order_payment_types opt
JOIN valid_orders vo USING (order_id)
JOIN order_items_price oir USING (order_id)
JOIN customers c ON vo.customer_id = c.customer_id
GROUP BY opt.payment_type
ORDER BY total_revenue DESC
```

## Result tables the user saw (first rows)

```text
[ANSWER TABLE] payment_type_revenue columns=['payment_type', 'total_revenue', 'distinct_customers', 'avg_revenue_per_customer'] (4 of 4 rows shown)
['credit_card', 10803504.810009304, 73267, 147.4538988904869]
['boleto', 2377567.7099996908, 19052, 124.79360224646707]
['voucher', 411475.32000000443, 3654, 112.60955665024751]
['debit_card', 181210.70999999784, 1500, 120.80713999999855]
```

## Reference label (filled by Claude, audited by a human)

Proposed label: **FAIL** — reason: Re-checked under revised rubric: de-duplicates (order, payment_type) and gives a mechanism, but compares revenue per customer, not order value per order (rubric 1). Borderline: ~97% of customers have one order. Owner agreed with the proposed label (2026-12-21).

Human audit: [x] agree
