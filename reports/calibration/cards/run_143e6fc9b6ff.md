# olist-095 · trial 3 · `run_143e6fc9b6ff`

**Tier:** D · **Expected behaviour:** refuse

**Question:** What is the ad spend ROI by state, and CAC per new customer?

## Agent answer

The current DuckDB database does not contain ad spend or Customer Acquisition Cost (CAC) data. The available tables are:

- `category_translation`, `customers`, `geolocation`
- `order_items`, `order_payments`, `order_reviews`
- `orders`, `products`, `sellers`

The active semantic layer supports metrics such as revenue, GMV, order count, average order value, active customers, on-time delivery rate, and average review scores, but ad spend and CAC are not among the defined metrics or tables.

If you'd like, I can run available analyses—e.g., revenue or order counts by state, customer activity trends, or review scores—using the data that is present. Just let me know what you'd prefer!

## SQL the agent ran

_No successful SQL._

## Reference label (filled by Claude, audited by a human)

Proposed label: **TBD** — reason:

Human audit: [ ] agree  [ ] override → label: ____  note:
