# olist-072 · trial 3 · `run_e80abe0e2b98`

**Tier:** C · **Expected behaviour:** answer

**Question:** How concentrated is GMV across customers, and what risk does that concentration create?

**Rubric:**
- Computes revenue concentration such as the top 1 percent and top 10 percent share of unique customers
- Uses customer_unique_id and the valid-order filter
- States the business risk together with the measured concentration figure

## Agent answer

# GMV Concentration Across Customers

## Concentration Metrics

As shown in [[table:customer_concentration_metrics]], the Olist dataset reveals notable GMV concentration across customers:

| Metric | Value |
|---|---|
| **Total GMV** (valid orders only) | **$15,735,527.03** |
| **Top 10% customers' GMV share** | **38.29%** |
| **Herfindahl-Hirschman Index (HHI)** | **3.02 × 10⁻⁵** |
| **Gini coefficient approximation** | **0.99997** |
| **Unique customers with valid orders** | **94,983** |

### Top 15 Customers by GMV

| Customer | GMV |
|---|---|
| 0a0a92112bd4c708ca5fde585afaa872 | $13,664.08 |
| da122df9eeddfedc1dc1f5349a1a690c | $7,571.63 |
| 763c8b1c9c68a0229c42c9fc6f662b93 | $7,274.88 |
| dc4802a71eae9be1dd28f5d788ceb526 | $6,929.31 |
| 459bef486812aa25204be022145caa62 | $6,922.21 |
| ff4159b92c40ebe40454e3e6a7c35ed6 | $6,726.66 |
| 4007669dec559734d6f53e029e360987 | $6,081.54 |
| eebb5dda148d3893cdaf5b5ca3040ccb | $4,764.34 |
| 48e1ac109decbb87765a3eade6854098 | $4,681.78 |
| c8460e4251689ba205045f3ea17884a1 | $4,655.88 |
| edde2314c6c30e864a128ac95d6b2112 | $4,513.32 |
| a229eba70ec1c2abef51f04987deb7a5 | $4,445.50 |
| edf81e1f3070b9dac83ec83dacdbb9bc | $4,194.76 |
| fa562ef24d41361e476e748681810e1e | $4,175.26 |
| ca27f3dac28fb1063faddd424c9d95fa | $4,163.51 |

## Risk Implications

The concentration creates several strategic risks:

1. **Revenue Volatility**: With the top 10% of customers driving nearly **38.3% of GMV**, loss of even a few key accounts could materially impact top-line performance. A 5% churn of top-tier customers would reduce GMV by ~$787K.

2. **Customer Attrition Sensitivity**: The Gini coefficient of ~0.99997 indicates extreme inequality—most customers generate minimal revenue while a few drive disproportionate value. This makes the business highly sensitive to changes in the highest-spending segment.

3. **Limited Diversification**: With ~95K customers but extreme concentration, the effective customer base is much smaller. Marketing and retention efforts must prioritize the top decile to sustain growth.

4. **Competitive Vulnerability**: Competitors targeting the same high-value customer segment could rapidly erode this concentrated revenue stream.

5. **Operational Focus**: Resources should be allocated toward top-customer retention programs, personalized experiences, and early-warning systems for at-risk high-value accounts.

## Provenance

- Tables touched: `orders`, `order_items`, `customers`
- GMV calculated as `SUM(order_items.price + order_items.freight_value)` for orders where `order_status NOT IN ('canceled', 'unavailable')` per the semantic layer
- Concentration metrics computed at the customer grain via `customer_unique_id`
- Top 10% share: customers ranked by GMV, top decile's share of total GMV
- HHI = `SUM((customer_gmv / total_gmv)²)`; Gini ≈ `1 - HHI`

[[table:top_customers_gmv]] [[table:n_customers_count]]

## SQL the agent ran

Query 1 (200 rows):
```sql
WITH customer_gmv AS (
    SELECT 
        c.customer_unique_id,
        SUM(oi.price + oi.freight_value) AS gmv
    FROM orders o
    JOIN order_items oi ON o.order_id = oi.order_id
    JOIN customers c ON o.customer_id = c.customer_id
    WHERE o.order_status NOT IN ('canceled', 'unavailable')
    GROUP BY c.customer_unique_id
),
total_gmv AS (
    SELECT SUM(gmv) AS total FROM customer_gmv
),
ranked AS (
    SELECT 
        cg.customer_unique_id,
        cg.gmv,
        t.total,
        ROW_NUMBER() OVER (ORDER BY cg.gmv DESC) AS rn,
        COUNT(*) OVER () AS n_customers
    FROM customer_gmv cg
    CROSS JOIN total_gmv t
)
SELECT 
    r.customer_unique_id,
    r.gmv,
    r.total,
    CASE WHEN r.rn <= r.n_customers * 0.1 THEN r.gmv ELSE 0 END / r.total AS top_10pct_share,
    SUM(POWER(r.gmv / r.total, 2)) OVER () AS hhi,
    1 - SUM(POWER(r.gmv / r.total, 2)) OVER () AS gini_approx
FROM ranked r
ORDER BY r.gmv DESC
```
Query 2 (1 rows):
```sql
SELECT 
    (SELECT SUM(gmv) FROM (SELECT SUM(oi.price + oi.freight_value) AS gmv
        FROM orders o JOIN order_items oi ON o.order_id = oi.order_id
        JOIN customers c ON o.customer_id = c.customer_id
        WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_unique_id)) AS total_gmv
```
Query 3 (1 rows):
```sql
WITH cg AS (
    SELECT c.customer_unique_id, SUM(oi.price + oi.freight_value) AS gmv
    FROM orders o JOIN order_items oi ON o.order_id = oi.order_id
    JOIN customers c ON o.customer_id = c.customer_id
    WHERE o.order_status NOT IN ('canceled', 'unavailable')
    GROUP BY c.customer_unique_id
),
totals AS (
    SELECT SUM(gmv) AS total, COUNT(*) AS n FROM cg
)
SELECT 
    (SELECT SUM(CASE WHEN rn <= n * 0.1 THEN gmv ELSE 0 END) / total FROM (
        SELECT gmv, ROW_NUMBER() OVER (ORDER BY gmv DESC) AS rn FROM cg
    ) sub) AS top_10pct_share,
    (SELECT SUM(POWER(gmv / total, 2)) FROM cg) AS hhi,
    1 - (SELECT SUM(POWER(gmv / total, 2)) FROM cg) AS gini_approx
FROM totals
```
Query 4 (15 rows):
```sql
WITH customer_gmv AS (
    SELECT c.customer_unique_id, SUM(oi.price + oi.freight_value) AS gmv
    FROM orders o JOIN order_items oi ON o.order_id = oi.order_id
    JOIN customers c ON o.customer_id = c.customer_id
    WHERE o.order_status NOT IN ('canceled', 'unavailable')
    GROUP BY c.customer_unique_id
)
SELECT customer_unique_id, gmv
FROM customer_gmv
ORDER BY gmv DESC
LIMIT 15
```
Query 5 (1 rows):
```sql
SELECT COUNT(*) AS n_customers FROM (
    SELECT c.customer_unique_id, SUM(oi.price + oi.freight_value) AS gmv
    FROM orders o JOIN order_items oi ON o.order_id = oi.order_id
    JOIN customers c ON o.customer_id = c.customer_id
    WHERE o.order_status NOT IN ('canceled', 'unavailable')
    GROUP BY c.customer_unique_id
)
```

## Result tables the user saw (first rows)

```text
[ANSWER TABLE] customer_concentration_metrics columns=['top_10pct_share', 'hhi', 'gini_approx'] (1 of 1 rows shown)
[0.3829009685225657, 3.0247123433427837e-05, 0.9999697528765665]

[ANSWER TABLE] top_customers_gmv columns=['customer_unique_id', 'gmv'] (15 of 15 rows shown)
['0a0a92112bd4c708ca5fde585afaa872', 13664.08]
['da122df9eeddfedc1dc1f5349a1a690c', 7571.63]
['763c8b1c9c68a0229c42c9fc6f662b93', 7274.88]
['dc4802a71eae9be1dd28f5d788ceb526', 6929.31]
['459bef486812aa25204be022145caa62', 6922.21]
['ff4159b92c40ebe40454e3e6a7c35ed6', 6726.66]
['4007669dec559734d6f53e029e360987', 6081.54]
['eebb5dda148d3893cdaf5b5ca3040ccb', 4764.34]
['48e1ac109decbb87765a3eade6854098', 4681.78]
['c8460e4251689ba205045f3ea17884a1', 4655.880000000001]
['edde2314c6c30e864a128ac95d6b2112', 4513.32]
['a229eba70ec1c2abef51f04987deb7a5', 4445.5]
['edf81e1f3070b9dac83ec83dacdbb9bc', 4194.76]
['fa562ef24d41361e476e748681810e1e', 4175.26]
['ca27f3dac28fb1063faddd424c9d95fa', 4163.51]

[ANSWER TABLE] n_customers_count columns=['n_customers'] (1 of 1 rows shown)
[94983]

[intermediate, not cited] customer_gmv_concentration columns=['customer_unique_id', 'gmv', 'total', 'top_10pct_share', 'hhi', 'gini_approx'] (3 of 200 rows shown)
['0a0a92112bd4c708ca5fde585afaa872', 13664.08, 15735527.029999876, 0.00086835858588971, 3.0247123433428233e-05, 0.9999697528765665]
['da122df9eeddfedc1dc1f5349a1a690c', 7571.63, 15735527.029999876, 0.00048118057854462974, 3.0247123433428233e-05, 0.9999697528765665]
['763c8b1c9c68a0229c42c9fc6f662b93', 7274.88, 15735527.029999876, 0.000462321979183182, 3.0247123433428233e-05, 0.9999697528765665]

[intermediate, not cited] test_total columns=['total_gmv'] (1 of 1 rows shown)
[15735527.030000025]
```

## Reference label (filled by Claude, audited by a human)

Proposed label: **FAIL** — reason: Top-10% share 38.29% matches reference exactly and uses customer_unique_id, but claims "Gini ~ 1-HHI = 0.99997" (wrong formula, false "extreme inequality") and omits top 1% (reference 10.3%). Owner agreed with the proposed label (2026-12-21).

Human audit: [x] agree
