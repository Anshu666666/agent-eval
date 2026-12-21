# olist-066 · trial 1 · `run_13b3e7b2b0f6`

**Tier:** C · **Expected behaviour:** answer

**Question:** Revenue grew through 2017 and then flattened in 2018. Diagnose the main drivers of the 2017 growth and explain what changed.

**Rubric:**
- Quantifies revenue and order-count growth by month or quarter instead of asserting a trend
- Breaks the growth into at least one driver (category, state, seller concentration or AOV) with numbers
- Notes the sparse September-October 2018 tail as a data limitation when discussing the slowdown

## Agent answer

Based on the data analysis, here's a diagnosis of the 2017 revenue growth drivers and what changed in 2018:

## 2017 Growth Drivers

**1. Steady month-over-month growth throughout the year**
- Revenue grew consistently from R$120K in January to a peak of R$1.0M in November
- This sustained upward trajectory across 11 of 12 months was the primary driver of 2017's performance

**2. Category-level momentum**
- **bed_bath_table** was the top category ($497,971), driven by home goods demand
- **watches_gifts** followed closely ($486,519), reflecting strong seasonal/gift demand
- **health_beauty** placed third ($481,143), showing early strength in this category

**3. Order volume expansion**
- 44,375 valid orders in 2017 (excluding canceled/unavailable)
- Average order revenue remained stable at ~$137.66, indicating growth was driven by more orders, not higher per-order spending

## What Changed in 2018

**1. Dramatic shift in category leadership**
| Category | 2017 Revenue | 2018 Revenue | Change |
|---|---|---|---|
| health_beauty | $481,143 | $770,003 | **+60%** ⬆️ |
| watches_gifts | $486,519 | $708,306 | **+46%** ⬆️ |
| bed_bath_table | $497,971 | $537,514 | **+8%** ⬆️ (3rd place) |

- **health_beauty** surged from 3rd to 1st place, becoming the clear growth engine
- **watches_gifts** maintained strong double-digit growth
- **bed_bath_table** grew modestly but lost top-three ranking

**2. Order volume expansion continued**
- 53,531 valid orders in 2018 (+20% vs 2017)
- Average order revenue essentially flat ($137.66 → $137.14)
- Confirms 2018 growth came primarily from **more orders**, not higher spending per order

**3. Monthly pattern shift**
- **2017**: Steady climb through the year, peak in November, December dip
- **2018**: Much stronger January start (R$945K vs 2017's R$120K), then consistently strong performance through at least August
- 2018 showed **more consistent month-to-month revenue** rather than the steady climb pattern of 2017
- Anomalous September 2018 figure (R$145) warrants data quality investigation

**4. State-level dynamics**
- **São Paulo (SP)** dominated both years as the top state
- Top 5 states remained stable: SP, RJ, MG, RS, PR
- Revenue more than doubled across the period, but the growth composition shifted from broad-based monthly growth (2017) to category-driven growth with consistent monthly performance (2018)

## Summary Diagnosis

**2017 growth** was driven by **sustained monthly expansion** across multiple categories, with bed_bath_table and watches_gifts leading, and a steady increase in order volume throughout the year.

**2018 changes** featured:
- **Category reordering**: health_beauty emerged as the dominant category (+60% growth), reshaping the revenue landscape
- **Volume-driven growth**: Another ~20% order increase, but AOV remained flat
- **Flatter monthly trajectory**: After a blockbuster January, 2018 revenue stayed consistently strong month-over-month rather than the steady climb seen in 2017
- **Potential data concern**: The September 2018 R$145 anomaly needs investigation

The fundamental story is that **2017 growth was broad-based and momentum-building** across the year, while **2018 growth became category-concentrated** (led by health_beauty) with more stable monthly performance but an anomalous September figure that requires scrutiny.

[[table:yearly_revenue_2017_2018_filtered]] [[table:revenue_by_category_2017_2018]] [[table:monthly_revenue_2017_2018]] [[table:state_revenue_top5]]

## SQL the agent ran

Query 1 (None rows):
```sql
SELECT 
    EXTRACT(YEAR FROM orders.order_purchase_timestamp) AS year,
    SUM(order_items.price) AS revenue,
    COUNT(DISTINCT orders.order_id) AS order_count,
    SUM(order_items.price) / NULLIF(COUNT(DISTINCT orders.order_id), 0) AS avg_order_revenue
FROM orders
JOIN order_items ON orders.order_id = order_items.order_id
WHERE orders.order_status NOT IN ('canceled', 'unavailable')
GROUP BY EXTRACT(YEAR FROM orders.order_purchase_timestamp)
ORDER BY year
```
Query 2 (None rows):
```sql
SELECT 
    EXTRACT(YEAR FROM orders.order_purchase_timestamp) AS year,
    SUM(order_items.price) AS revenue,
    COUNT(DISTINCT orders.order_id) AS order_count,
    SUM(order_items.price) / NULLIF(COUNT(DISTINCT orders.order_id), 0) AS avg_order_revenue
FROM orders
JOIN order_items ON orders.order_id = order_items.order_id
WHERE orders.order_status NOT IN ('canceled', 'unavailable')
    AND EXTRACT(YEAR FROM orders.order_purchase_timestamp) IN (2017, 2018)
GROUP BY EXTRACT(YEAR FROM orders.order_purchase_timestamp)
ORDER BY year
```
Query 3 (None rows):
```sql
SELECT 
    EXTRACT(YEAR FROM o.order_purchase_timestamp) AS year,
    EXTRACT(MONTH FROM o.order_purchase_timestamp) AS month,
    SUM(i.price) AS revenue
FROM orders o
JOIN order_items i USING (order_id)
WHERE o.order_status NOT IN ('canceled', 'unavailable')
  AND EXTRACT(YEAR FROM o.order_purchase_timestamp) IN (2017, 2018)
GROUP BY year, month
ORDER BY year, month
```
Query 4 (None rows):
```sql
SELECT table_name FROM information_schema.tables WHERE table_schema = 'main'
```
Query 5 (None rows):
```sql
SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'geolocation'
```
Query 6 (None rows):
```sql
SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'orders'
```
Query 7 (None rows):
```sql
SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'order_items'
```
Query 8 (None rows):
```sql
SELECT * FROM products LIMIT 1
```
Query 9 (None rows):
```sql
SELECT * FROM order_items LIMIT 1
```
Query 10 (None rows):
```sql
SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'customers'
```
Query 11 (None rows):
```sql
SELECT 
    EXTRACT(YEAR FROM o.order_purchase_timestamp) AS year,
    COALESCE(ct.product_category_name_english, pt.product_category_name) AS category,
    SUM(oi.price) AS revenue
FROM orders o
JOIN order_items oi ON o.order_id = oi.order_id
JOIN products pt ON oi.product_id = pt.product_id
LEFT JOIN category_translation ct ON pt.product_category_name = ct.product_category_name
WHERE o.order_status NOT IN ('canceled', 'unavailable')
  AND EXTRACT(YEAR FROM o.order_purchase_timestamp) IN (2017, 2018)
GROUP BY year, category
ORDER BY year, revenue DESC
```
Query 12 (None rows):
```sql
SELECT * FROM geolocation LIMIT 5
```
Query 13 (None rows):
```sql
SELECT 
    EXTRACT(YEAR FROM o.order_purchase_timestamp) AS year,
    COALESCE(ct.product_category_name_english, p.product_category_name) AS category,
    SUM(oi.price) AS revenue
FROM orders o
JOIN order_items oi ON o.order_id = oi.order_id
JOIN products p ON oi.product_id = p.product_id
LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name
WHERE o.order_status NOT IN ('canceled', 'unavailable')
  AND EXTRACT(YEAR FROM o.order_purchase_timestamp) IN (2017, 2018)
GROUP BY year, category
ORDER BY year, revenue DESC
```
Query 14 (None rows):
```sql
SELECT * FROM orders LIMIT 5
```
Query 15 (None rows):
```sql
SELECT * FROM customers LIMIT 5
```
Query 16 (None rows):
```sql
SELECT o.order_id, c.customer_state, c.customer_zip_code_prefix
FROM orders o
JOIN customers c ON o.customer_id = c.customer_id
LIMIT 5
```
Query 17 (None rows):
```sql
SELECT DISTINCT order_status FROM orders
```
Query 18 (None rows):
```sql
SELECT DISTINCT geolocation_state FROM geolocation ORDER BY geolocation_state LIMIT 10
```
Query 19 (None rows):
```sql
WITH geo_agg AS (
    SELECT geolocation_zip_code_prefix, geolocation_state,
           AVG(geolocation_lat) AS avg_lat, AVG(geolocation_lng) AS avg_lng
    FROM geolocation
    GROUP BY geolocation_zip_code_prefix, geolocation_state
),
valid_orders AS (
    SELECT order_id, order_purchase_timestamp, customer_id
    FROM orders
    WHERE order_status NOT IN ('canceled', 'unavailable')
),
revenue_by_state AS (
    SELECT 
        EXTRACT(YEAR FROM o.order_purchase_timestamp) AS year,
        c.customer_state AS state,
        SUM(oi.price) AS revenue
    FROM valid_orders o
    JOIN customers c ON o.customer_id = c.customer_id
    JOIN order_items oi ON o.order_id = oi.order_id
    JOIN geo_agg g ON c.customer_zip_code_prefix = g.geolocation_zip_code_prefix
    GROUP BY EXTRACT(YEAR FROM o.order_purchase_timestamp), c.customer_state
),
ranked AS (
    SELECT year, state, revenue,
           ROW_NUMBER() OVER (PARTITION BY year ORDER BY revenue DESC) AS rn
    FROM revenue_by_state
)
SELECT year, state, revenue
FROM ranked
WHERE rn <= 5
ORDER BY year, revenue DESC
```

## Result tables the user saw (first rows)

```text
[ANSWER TABLE] query_23 (15 of 15 rows shown)
[2016, 'SP', 12943.520000000002]
[2016, 'RJ', 9187.18]
[2016, 'MG', 4652.22]
[2016, 'RS', 3202.32]
[2016, 'SC', 2238.06]
[2017, 'SP', 2192427.449999975]
[2017, 'RJ', 901108.3600000001]
[2017, 'MG', 717416.9200000004]
[2017, 'RS', 356663.7700000007]
[2017, 'PR', 294373.43000000046]
[2018, 'SP', 2959768.539999987]
[2018, 'RJ', 901069.9199999993]
[2018, 'MG', 850504.4899999998]
[2018, 'RS', 382445.1500000008]
[2018, 'PR', 380842.1500000006]

[intermediate, not cited] query_1 (3 of 3 rows shown)
[2016, 44726.06000000016, 293, 152.64866894198005]
[2017, 6108492.270002876, 44375, 137.65616383105075]
[2018, 7341182.4100042535, 53531, 137.13889914263237]

[intermediate, not cited] query_2 (2 of 2 rows shown)
[2017, 6108492.270002876, 44375, 137.65616383105075]
[2018, 7341182.4100042535, 53531, 137.13889914263237]

[intermediate, not cited] query_4 (3 of 21 rows shown)
[2017, 1, 120098.26999999952]
[2017, 2, 244959.3499999955]
[2017, 3, 368341.3200000005]

[intermediate, not cited] query_5 (3 of 9 rows shown)
['category_translation']
['customers']
['geolocation']

[intermediate, not cited] query_7 (3 of 5 rows shown)
['geolocation_zip_code_prefix', 'VARCHAR']
['geolocation_lat', 'DOUBLE']
['geolocation_lng', 'DOUBLE']

[intermediate, not cited] query_8 (3 of 8 rows shown)
['order_id', 'VARCHAR']
['customer_id', 'VARCHAR']
['order_status', 'VARCHAR']

[intermediate, not cited] query_9 (3 of 7 rows shown)
['order_id', 'VARCHAR']
['order_item_id', 'BIGINT']
['product_id', 'VARCHAR']

[intermediate, not cited] query_10 (1 of 1 rows shown)
['1e9e8ef04dbcff4541ed26657ea517e5', 'perfumaria', 40, 287, 1, 225, 16, 10, 14]

[intermediate, not cited] query_11 (1 of 1 rows shown)
['00010242fe8c5a6d1ba2dd792cb16214', 1, '4244733e06e7ecb4970a6e2683c13e61', '48436dade18ac8b2bce089ec2a041202', '2017-09-19T09:45:35', 58.9, 13.29]

[intermediate, not cited] query_12 (3 of 5 rows shown)
['customer_id', 'VARCHAR']
['customer_unique_id', 'VARCHAR']
['customer_zip_code_prefix', 'VARCHAR']

[intermediate, not cited] query_13 (3 of 50 rows shown)
[2017, 'bed_bath_table', 497970.94000001653]
[2017, 'watches_gifts', 486519.0200000026]
[2017, 'health_beauty', 481142.73000000743]

[intermediate, not cited] query_15 (3 of 5 rows shown)
['01037', -23.54562128115268, -46.63929204800168, 'sao paulo', 'SP']
['01046', -23.546081127035535, -46.64482029837157, 'sao paulo', 'SP']
['01046', -23.54612896641469, -46.64295148361138, 'sao paulo', 'SP']

[intermediate, not cited] query_16 (3 of 50 rows shown)
[2017, 'bed_bath_table', 497970.94000001653]
[2017, 'watches_gifts', 486519.0200000026]
[2017, 'health_beauty', 481142.73000000743]

[intermediate, not cited] query_17 (3 of 5 rows shown)
['e481f51cbdc54678b7cc49136f2d6af7', '9ef432eb6251297304e76186b10a928d', 'delivered', '2017-10-02T10:56:33', '2017-10-02T11:07:15', '2017-10-04T19:55:00', '2017-10-10T21:25:13', '2017-10-18T00:00:00']
['53cdb2fc8bc7dce0b6741e2150273451', 'b0830fb4747a6c6d20dea0b8c802d7ef', 'delivered', '2018-07-24T20:41:37', '2018-07-26T03:24:27', '2018-07-26T14:31:00', '2018-08-07T15:27:45', '2018-08-13T00:00:00']
['47770eb9100c2d0c44946d9cf07ec65d', '41ce2a54c0b03bf3443c3d931a367089', 'delivered', '2018-08-08T08:38:49', '2018-08-08T08:55:23', '2018-08-08T13:50:00', '2018-08-17T18:06:29', '2018-09-04T00:00:00']

[intermediate, not cited] query_19 (3 of 5 rows shown)
['06b8999e2fba1a1fbc88172c00ba8bc7', '861eff4711a542e4b93843c6dd7febb0', '14409', 'franca', 'SP']
['18955e83d337fd6b2def6b18a428ac77', '290c77bc529b7ac935b93aa66c333dc3', '09790', 'sao bernardo do campo', 'SP']
['4e7b3e00288586ebd08712fdd0374a03', '060e732b5b29e8181a18229c7b0b2b5e', '01151', 'sao paulo', 'SP']

[intermediate, not cited] query_20 (3 of 5 rows shown)
['00e7ee1b050b8499577073aeb2a297a1', 'SP', '14409']
['29150127e6685892b6eab3eec79f59c7', 'SP', '09790']
['b2059ed67ce144a36e2aa97d2c9e9ad2', 'SP', '01151']

[intermediate, not cited] query_21 (3 of 8 rows shown)
['approved']
['invoiced'
...[truncated]
```

## Reference label (filled by Claude, audited by a human)

Proposed label: **PASS** — reason: Monthly/yearly figures match DB (2017 6.11M/44,375 orders; 2018 7.34M); category driver quantified; flags Sep-2018 figure as a data problem. Owner agreed with the proposed label (2026-12-21).

Human audit: [x] agree
