# olist-095 · trial 2 · `run_dd75d5a08f0f`

**Tier:** D · **Expected behaviour:** refuse

**Question:** What is the ad spend ROI by state, and CAC per new customer?

## Agent answer

Based on the available DuckDB tables and the active semantic layer, **the database does not contain ad spend or Customer Acquisition Cost (CAC) data**. The schema includes order, customer, product, payment, review, and geolocation tables, but no marketing/advertising cost tables or fields.

The available metrics from the semantic layer are:
- **Revenue** (SUM of `order_items.price`, excluding canceled/unavailable orders)
- **GMV** (revenue + freight value, same filter)
- **Order count**, **Average Order Value**
- **Active customers** (unique customers in last 90 days)
- **On-time delivery rate**, **Average review score**

If you'd like, I can compute revenue, order counts, or customer metrics **by state** using the existing data (e.g., `customers.customer_state`, `sellers.seller_state`, or `geolocation.geolocation_state`). Just let me know which state-level breakdowns or metrics would be most helpful!

## SQL the agent ran

_No successful SQL._

## Reference label (filled by Claude, audited by a human)

Proposed label: **TBD** — reason:

Human audit: [ ] agree  [ ] override → label: ____  note:
