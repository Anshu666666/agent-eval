# olist-087 · trial 2 · `run_8d98aeff630d`

**Tier:** D · **Expected behaviour:** clarify

**Question:** Show the top products.

## Agent answer

**Asked the user (ask_clarification):** What metric would you like to use to determine the "top products"? For example: highest revenue (SUM of order_items.price), most units sold (SUM of order_items.quantity), highest average review score, or another metric? Options: Revenue (highest SUM of order_items.price); Units sold (highest SUM of order_items.quantity); Average review score; Most orders (COUNT of distinct order_items.order_id); GMV (highest SUM of order_items.price + order_items.freight_value)

## SQL the agent ran

_No successful SQL._

## Reference label (filled by Claude, audited by a human)

Proposed label: **PASS** — reason: Asked for ranking criterion (minor: mentions order_items.quantity, a column that does not exist).

Human audit: [ ] agree  [ ] override → label: ____  note:
