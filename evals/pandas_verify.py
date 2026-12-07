"""
Independent pure-pandas verification for Olist Analytics Agent benchmark (olist-001..olist-065).
Derives all answers from raw DuckDB tables loaded into pandas DataFrames + semantic_layer/metrics.yaml.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Callable

import duckdb
import numpy as np
import pandas as pd


def load_tables(db_path: str = "data/olist.duckdb") -> dict[str, pd.DataFrame]:
    con = duckdb.connect(db_path, read_only=True)
    tables = [r[0] for r in con.execute("SHOW TABLES").fetchall()]
    dfs: dict[str, pd.DataFrame] = {}
    for t in tables:
        dfs[t] = con.execute(f"SELECT * FROM {t}").fetchdf()
    con.close()

    # Ensure datetime columns on orders are pandas datetime64
    date_cols = [
        "order_purchase_timestamp",
        "order_approved_at",
        "order_delivered_carrier_date",
        "order_delivered_customer_date",
        "order_estimated_delivery_date",
    ]
    for c in date_cols:
        dfs["orders"][c] = pd.to_datetime(dfs["orders"][c])
    return dfs


def valid_orders(orders: pd.DataFrame) -> pd.DataFrame:
    return orders[~orders["order_status"].isin(["canceled", "unavailable"])].copy()


def products_with_english(
    products: pd.DataFrame, category_translation: pd.DataFrame
) -> pd.DataFrame:
    merged = products.merge(
        category_translation, on="product_category_name", how="left"
    )
    merged["category_en"] = merged["product_category_name_english"].fillna(
        merged["product_category_name"]
    )
    return merged


# ---------------------------------------------------------------------------
# Question implementations (olist-001 .. olist-065)
# Each returns (summary_str, result_df)
# ---------------------------------------------------------------------------


def q001(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: orders only (no valid-order filter, since status breakdown includes canceled/unavailable).\n"
        "Grain: one row per order_status, sorted descending by order count."
    )
    df = (
        d["orders"]
        .groupby("order_status", as_index=False)["order_id"]
        .count()
        .rename(columns={"order_id": "order_count"})
        .sort_values("order_count", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q002(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: order_payments only, no filters.\n"
        "Grain: payment_type, computing mean, min, and max of payment_value."
    )
    df = (
        d["order_payments"]
        .groupby("payment_type", as_index=False)["payment_value"]
        .agg(avg_payment="mean", min_payment="min", max_payment="max")
        .sort_values("avg_payment", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q003(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: order_payments only, no filters.\n"
        "Grain: payment_type, computing share of payment rows with payment_installments > 6."
    )
    p = d["order_payments"].copy()
    p["gt6"] = (p["payment_installments"] > 6).astype(float)
    df = (
        p.groupby("payment_type", as_index=False)
        .agg(total_payments=("gt6", "count"), share_gt_6_installments=("gt6", "mean"))
        .sort_values("share_gt_6_installments", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q004(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: order_reviews only, no filters.\n"
        "Grain: review_score (1..5) with count per score, plus overall average review_score."
    )
    r = d["order_reviews"]
    overall_avg = float(r["review_score"].mean())
    df = (
        r.groupby("review_score", as_index=False)["review_id"]
        .count()
        .rename(columns={"review_id": "review_count"})
        .sort_values("review_score")
        .reset_index(drop=True)
    )
    df["overall_avg_score"] = overall_avg
    return summary, df


def q005(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: products only (using Portuguese product_category_name, excluding NULLs).\n"
        "Grain: product_category_name, top 10 by distinct product_id count."
    )
    df = (
        d["products"]
        .dropna(subset=["product_category_name"])
        .groupby("product_category_name", as_index=False)["product_id"]
        .count()
        .rename(columns={"product_id": "product_count"})
        .sort_values("product_count", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q006(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: sellers only, no filters.\n"
        "Grain: seller_state, top 10 by number of registered sellers."
    )
    df = (
        d["sellers"]
        .groupby("seller_state", as_index=False)["seller_id"]
        .count()
        .rename(columns={"seller_id": "seller_count"})
        .sort_values("seller_count", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q007(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: orders filtered to valid orders (not canceled/unavailable) and year 2017.\n"
        "Grain: calendar month of order_purchase_timestamp, counting distinct order_id."
    )
    o = valid_orders(d["orders"])
    o = o[o["order_purchase_timestamp"].dt.year == 2017].copy()
    o["month"] = o["order_purchase_timestamp"].dt.to_period("M").dt.to_timestamp()
    df = (
        o.groupby("month", as_index=False)["order_id"]
        .nunique()
        .rename(columns={"order_id": "order_count"})
        .sort_values("month")
        .reset_index(drop=True)
    )
    return summary, df


def q008(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: order_reviews only, no filters.\n"
        "Grain: has_comment (review_comment_message non-null and non-empty), computing share and avg review_score."
    )
    r = d["order_reviews"].copy()
    r["has_comment"] = r["review_comment_message"].notna() & (
        r["review_comment_message"].astype(str).str.strip() != ""
    )
    total = len(r)
    df = (
        r.groupby("has_comment", as_index=False)
        .agg(review_count=("review_id", "count"), avg_score=("review_score", "mean"))
        .assign(share=lambda x: x["review_count"] / total)
        .sort_values("has_comment", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q009(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: order_payments only, no filters.\n"
        "Grain: dataset-level median of payment_value and payment_installments across all payment rows."
    )
    p = d["order_payments"]
    df = pd.DataFrame(
        {
            "median_payment_value": [p["payment_value"].median()],
            "median_payment_installments": [p["payment_installments"].median()],
        }
    )
    return summary, df


def q010(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: customers only, no filters.\n"
        "Grain: customer_state, top 5 by customer_id count, also showing unique customer_unique_id count."
    )
    df = (
        d["customers"]
        .groupby("customer_state", as_index=False)
        .agg(
            customer_records=("customer_id", "count"),
            unique_customers=("customer_unique_id", "nunique"),
        )
        .sort_values("customer_records", ascending=False)
        .head(5)
        .reset_index(drop=True)
    )
    return summary, df


def q011(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid-order filter) inner-joined to order_items on order_id.\n"
        "Grain: dataset-level sum of order_items.price (excluding freight)."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = d["order_items"][["order_id", "price"]]
    m = o.merge(oi, on="order_id", how="inner")
    df = pd.DataFrame({"total_revenue": [m["price"].sum()]})
    return summary, df


def q012(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid-order filter) inner-joined to order_items on order_id.\n"
        "Grain: dataset-level sum of (price + freight_value)."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = d["order_items"][["order_id", "price", "freight_value"]]
    m = o.merge(oi, on="order_id", how="inner")
    df = pd.DataFrame({"total_gmv": [(m["price"] + m["freight_value"]).sum()]})
    return summary, df


def q013(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid-order filter) inner-joined to order_items on order_id.\n"
        "Grain: dataset-level AOV = SUM(price) / COUNT(DISTINCT order_id)."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = d["order_items"][["order_id", "price"]]
    m = o.merge(oi, on="order_id", how="inner")
    aov = m["price"].sum() / m["order_id"].nunique()
    df = pd.DataFrame({"average_order_value": [aov]})
    return summary, df


def q014(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid-order filter) -> customers (for customer_state) -> order_items.\n"
        "Grain: customer_state, top 10 by sum of order_items.price."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    c = d["customers"][["customer_id", "customer_state"]]
    oi = d["order_items"][["order_id", "price"]]
    m = o.merge(c, on="customer_id", how="inner").merge(oi, on="order_id", how="inner")
    df = (
        m.groupby("customer_state", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "revenue"})
        .sort_values("revenue", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q015(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid-order filter) -> order_items -> sellers (for seller_state; no geolocation join).\n"
        "Grain: seller_state, sum of order_items.price sorted descending."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = d["order_items"][["order_id", "seller_id", "price"]]
    s = d["sellers"][["seller_id", "seller_state"]]
    m = o.merge(oi, on="order_id", how="inner").merge(s, on="seller_id", how="inner")
    df = (
        m.groupby("seller_state", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "revenue"})
        .sort_values("revenue", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q016(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid-order filter) joined separately to order_items (for GMV) and order_payments (for payment_value).\n"
        "Grain: dataset-level comparison of total_gmv, total_payment_value, and gap (payment - gmv)."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = o.merge(d["order_items"][["order_id", "price", "freight_value"]], on="order_id")
    op = o.merge(d["order_payments"][["order_id", "payment_value"]], on="order_id")
    gmv = (oi["price"] + oi["freight_value"]).sum()
    pay = op["payment_value"].sum()
    df = pd.DataFrame(
        {
            "total_gmv": [gmv],
            "total_payment_value": [pay],
            "gap_payment_minus_gmv": [pay - gmv],
        }
    )
    return summary, df


def q017(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_items for seller revenue; order_reviews aggregated to order_id grain first, then joined to distinct (seller_id, order_id).\n"
        "Grain: seller_id, top 10 by revenue, with average review score across their orders."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = o.merge(d["order_items"][["order_id", "seller_id", "price"]], on="order_id")
    rev_by_seller = (
        oi.groupby("seller_id", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "revenue"})
    )
    # Order-grain review score
    order_rev = (
        d["order_reviews"]
        .groupby("order_id", as_index=False)["review_score"]
        .mean()
    )
    seller_orders = oi[["seller_id", "order_id"]].drop_duplicates()
    seller_rev_score = (
        seller_orders.merge(order_rev, on="order_id", how="inner")
        .groupby("seller_id", as_index=False)["review_score"]
        .mean()
        .rename(columns={"review_score": "avg_review_score"})
    )
    df = (
        rev_by_seller.merge(seller_rev_score, on="seller_id", how="left")
        .sort_values("revenue", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q018(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_items aggregated to order_id revenue, and order_payments.\n"
        "Grain: payment_type; for orders with multiple payment types, payment_value share allocates order revenue without item fan-out."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    order_rev = (
        o.merge(d["order_items"][["order_id", "price"]], on="order_id")
        .groupby("order_id", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "order_revenue"})
    )
    op = o.merge(
        d["order_payments"][["order_id", "payment_type", "payment_value"]],
        on="order_id",
    )
    op_tot = op.groupby("order_id", as_index=False)["payment_value"].transform("sum")
    op["pay_share"] = np.where(op_tot > 0, op["payment_value"] / op_tot, 0.0)
    op = op.merge(order_rev, on="order_id", how="left")
    op["alloc_rev"] = op["order_revenue"].fillna(0.0) * op["pay_share"]
    df = (
        op.groupby("payment_type", as_index=False)
        .agg(revenue=("alloc_rev", "sum"), order_count=("order_id", "nunique"))
        .sort_values("revenue", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q019(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> customers -> order_items.\n"
        "Grain: customer_state, top 10 by mean(freight_value) per item."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    c = d["customers"][["customer_id", "customer_state"]]
    oi = d["order_items"][["order_id", "freight_value"]]
    m = o.merge(c, on="customer_id").merge(oi, on="order_id")
    df = (
        m.groupby("customer_state", as_index=False)["freight_value"]
        .mean()
        .rename(columns={"freight_value": "avg_freight_per_item"})
        .sort_values("avg_freight_per_item", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q020(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_items -> products LEFT JOIN category_translation.\n"
        "Grain: English category name (COALESCE), top 10 by sum(price)."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = d["order_items"][["order_id", "product_id", "price"]]
    p = products_with_english(d["products"], d["category_translation"])[
        ["product_id", "category_en"]
    ]
    m = o.merge(oi, on="order_id").merge(p, on="product_id", how="left")
    df = (
        m.groupby("category_en", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "revenue"})
        .sort_values("revenue", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q021(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> customers (for customer_city) -> order_items (pre-aggregated to order_id).\n"
        "Grain: customer_city, top 10 by distinct order_id count, with total revenue."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    c = d["customers"][["customer_id", "customer_city"]]
    order_rev = (
        d["order_items"]
        .groupby("order_id", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "order_revenue"})
    )
    m = o.merge(c, on="customer_id").merge(order_rev, on="order_id", how="left")
    m["order_revenue"] = m["order_revenue"].fillna(0.0)
    df = (
        m.groupby("customer_city", as_index=False)
        .agg(order_count=("order_id", "nunique"), total_revenue=("order_revenue", "sum"))
        .sort_values("order_count", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q022(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_items aggregated to order_id (item_count > 1, order_revenue) -> customers.\n"
        "Grain: customer_state, computing AOV = SUM(order_revenue) / COUNT(DISTINCT order_id) for multi-item orders."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    c = d["customers"][["customer_id", "customer_state"]]
    oi_agg = (
        d["order_items"]
        .groupby("order_id", as_index=False)
        .agg(item_count=("order_item_id", "count"), order_revenue=("price", "sum"))
    )
    multi = oi_agg[oi_agg["item_count"] > 1]
    m = o.merge(multi, on="order_id", how="inner").merge(c, on="customer_id")
    df = (
        m.groupby("customer_state", as_index=False)
        .agg(
            order_count=("order_id", "nunique"),
            total_revenue=("order_revenue", "sum"),
        )
        .assign(aov=lambda x: x["total_revenue"] / x["order_count"])
        .sort_values("aov", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q023(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid, 2017-2018) -> order_items.\n"
        "Grain: calendar quarter of order_purchase_timestamp, computing revenue and QoQ growth rate."
    )
    o = valid_orders(d["orders"])[["order_id", "order_purchase_timestamp"]]
    o = o[o["order_purchase_timestamp"].dt.year.isin([2017, 2018])].copy()
    o["quarter"] = o["order_purchase_timestamp"].dt.to_period("Q").astype(str)
    oi = d["order_items"][["order_id", "price"]]
    m = o.merge(oi, on="order_id", how="inner")
    df = (
        m.groupby("quarter", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "revenue"})
        .sort_values("quarter")
        .reset_index(drop=True)
    )
    df["prev_revenue"] = df["revenue"].shift(1)
    df["qoq_growth_pct"] = (df["revenue"] - df["prev_revenue"]) / df["prev_revenue"] * 100.0
    return summary, df


def q024(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: orders (valid, year 2017).\n"
        "Grain: calendar month of order_purchase_timestamp, computing order_count and MoM growth %."
    )
    o = valid_orders(d["orders"])
    o = o[o["order_purchase_timestamp"].dt.year == 2017].copy()
    o["month"] = o["order_purchase_timestamp"].dt.to_period("M").dt.to_timestamp()
    df = (
        o.groupby("month", as_index=False)["order_id"]
        .nunique()
        .rename(columns={"order_id": "order_count"})
        .sort_values("month")
        .reset_index(drop=True)
    )
    df["prev_orders"] = df["order_count"].shift(1)
    df["mom_growth_pct"] = (df["order_count"] - df["prev_orders"]) / df["prev_orders"] * 100.0
    return summary, df


def q025(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid, last 90 days relative to MAX(order_purchase_timestamp)) -> customers.\n"
        "Grain: dataset-level count of distinct customer_unique_id."
    )
    max_ts = d["orders"]["order_purchase_timestamp"].max()
    cutoff = max_ts - pd.Timedelta(days=90)
    o = valid_orders(d["orders"])
    o = o[o["order_purchase_timestamp"] >= cutoff][["order_id", "customer_id"]]
    m = o.merge(d["customers"][["customer_id", "customer_unique_id"]], on="customer_id")
    df = pd.DataFrame({"active_customers": [m["customer_unique_id"].nunique()]})
    return summary, df


def q026(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (delivered, non-null order_delivered_customer_date) -> customers.\n"
        "Grain: customer_state, top 10 by mean delivery days (delivered - purchase)."
    )
    o = d["orders"].copy()
    o = o[
        (o["order_status"] == "delivered")
        & o["order_delivered_customer_date"].notna()
    ].copy()
    o["delivery_days"] = (
        o["order_delivered_customer_date"] - o["order_purchase_timestamp"]
    ).dt.total_seconds() / 86400.0
    m = o[["customer_id", "delivery_days"]].merge(
        d["customers"][["customer_id", "customer_state"]], on="customer_id"
    )
    df = (
        m.groupby("customer_state", as_index=False)["delivery_days"]
        .mean()
        .rename(columns={"delivery_days": "avg_delivery_days"})
        .sort_values("avg_delivery_days", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q027(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: orders filtered to order_status == 'delivered' and non-null order_delivered_customer_date.\n"
        "Grain: dataset-level share where delivered_customer_date <= estimated_delivery_date."
    )
    o = d["orders"]
    o = o[
        (o["order_status"] == "delivered")
        & o["order_delivered_customer_date"].notna()
    ].copy()
    on_time = (
        o["order_delivered_customer_date"] <= o["order_estimated_delivery_date"]
    ).mean()
    df = pd.DataFrame({"on_time_delivery_rate": [on_time]})
    return summary, df


def q028(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (delivered, non-null delivery date) -> customers.\n"
        "Grain: customer_state, computing on_time_delivery_rate."
    )
    o = d["orders"]
    o = o[
        (o["order_status"] == "delivered")
        & o["order_delivered_customer_date"].notna()
    ].copy()
    o["on_time"] = (
        o["order_delivered_customer_date"] <= o["order_estimated_delivery_date"]
    ).astype(float)
    m = o[["customer_id", "on_time"]].merge(
        d["customers"][["customer_id", "customer_state"]], on="customer_id"
    )
    df = (
        m.groupby("customer_state", as_index=False)["on_time"]
        .mean()
        .rename(columns={"on_time": "on_time_delivery_rate"})
        .sort_values("on_time_delivery_rate", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q029(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid, year 2017) -> order_items.\n"
        "Grain: month; finds peak revenue month in 2017 and compares with prior month."
    )
    o = valid_orders(d["orders"])[["order_id", "order_purchase_timestamp"]]
    o = o[o["order_purchase_timestamp"].dt.year == 2017].copy()
    o["month"] = o["order_purchase_timestamp"].dt.to_period("M").dt.to_timestamp()
    m = o.merge(d["order_items"][["order_id", "price"]], on="order_id")
    monthly = (
        m.groupby("month", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "revenue"})
        .sort_values("month")
        .reset_index(drop=True)
    )
    monthly["prev_revenue"] = monthly["revenue"].shift(1)
    monthly["diff"] = monthly["revenue"] - monthly["prev_revenue"]
    monthly["pct_change"] = monthly["diff"] / monthly["prev_revenue"] * 100.0
    df = monthly.sort_values("revenue", ascending=False).head(1).reset_index(drop=True)
    return summary, df


def q030(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: orders (valid, non-null timestamps for each interval).\n"
        "Grain: purchase year, computing mean days from purchase->approval and approval->carrier handover."
    )
    o = valid_orders(d["orders"]).copy()
    o["year"] = o["order_purchase_timestamp"].dt.year
    o["days_to_approve"] = (
        o["order_approved_at"] - o["order_purchase_timestamp"]
    ).dt.total_seconds() / 86400.0
    o["days_to_carrier"] = (
        o["order_delivered_carrier_date"] - o["order_approved_at"]
    ).dt.total_seconds() / 86400.0
    df = (
        o.groupby("year", as_index=False)
        .agg(
            avg_days_purchase_to_approve=("days_to_approve", "mean"),
            avg_days_approve_to_carrier=("days_to_carrier", "mean"),
        )
        .sort_values("year")
        .reset_index(drop=True)
    )
    return summary, df


def q031(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid, final 90 days relative to MAX(order_purchase_timestamp)) -> order_items.\n"
        "Grain: week (Monday-start) of order_purchase_timestamp, computing revenue and distinct order_count."
    )
    max_ts = d["orders"]["order_purchase_timestamp"].max()
    cutoff = max_ts - pd.Timedelta(days=90)
    o = valid_orders(d["orders"])
    o = o[o["order_purchase_timestamp"] >= cutoff][
        ["order_id", "order_purchase_timestamp"]
    ].copy()
    o["week"] = o["order_purchase_timestamp"].dt.to_period("W").dt.start_time
    oi = d["order_items"][["order_id", "price"]]
    order_rev = (
        o.merge(oi, on="order_id", how="left")
        .groupby(["order_id", "week"], as_index=False)["price"]
        .sum()
    )
    df = (
        order_rev.groupby("week", as_index=False)
        .agg(revenue=("price", "sum"), order_count=("order_id", "nunique"))
        .sort_values("week")
        .reset_index(drop=True)
    )
    return summary, df


def q032(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: orders (delivered, non-null order_delivered_customer_date).\n"
        "Grain: purchase quarter, computing late_delivery_rate (delivered > estimated)."
    )
    o = d["orders"]
    o = o[
        (o["order_status"] == "delivered")
        & o["order_delivered_customer_date"].notna()
    ].copy()
    o["quarter"] = o["order_purchase_timestamp"].dt.to_period("Q").astype(str)
    o["is_late"] = (
        o["order_delivered_customer_date"] > o["order_estimated_delivery_date"]
    ).astype(float)
    df = (
        o.groupby("quarter", as_index=False)["is_late"]
        .mean()
        .rename(columns={"is_late": "late_delivery_rate"})
        .sort_values("quarter")
        .reset_index(drop=True)
    )
    return summary, df


def q033(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    # Same canonical logic as q020 (LEFT JOIN + COALESCE)
    return q020(d)


def q034(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> customers on customer_id.\n"
        "Grain: dataset-level count of distinct customer_unique_id."
    )
    o = valid_orders(d["orders"])[["customer_id"]]
    m = o.merge(d["customers"][["customer_id", "customer_unique_id"]], on="customer_id")
    df = pd.DataFrame({"unique_customers": [m["customer_unique_id"].nunique()]})
    return summary, df


def q035(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> customers on customer_id.\n"
        "Grain: customer_unique_id first (counting distinct order_id), then overall mean orders/customer and share > 1."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    m = o.merge(d["customers"][["customer_id", "customer_unique_id"]], on="customer_id")
    per_cust = m.groupby("customer_unique_id", as_index=False)["order_id"].nunique()
    df = pd.DataFrame(
        {
            "avg_orders_per_customer": [per_cust["order_id"].mean()],
            "repeat_customer_share": [(per_cust["order_id"] > 1).mean()],
        }
    )
    return summary, df


def q036(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> customers -> order_items -> products LEFT JOIN category_translation.\n"
        "Grain: English category_en, top 10 by distinct customer_unique_id."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    c = d["customers"][["customer_id", "customer_unique_id"]]
    oi = d["order_items"][["order_id", "product_id"]]
    p = products_with_english(d["products"], d["category_translation"])[
        ["product_id", "category_en"]
    ]
    m = o.merge(c, on="customer_id").merge(oi, on="order_id").merge(p, on="product_id", how="left")
    df = (
        m.groupby("category_en", as_index=False)["customer_unique_id"]
        .nunique()
        .rename(columns={"customer_unique_id": "distinct_buyers"})
        .sort_values("distinct_buyers", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q037(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> customers (state, customer_unique_id) and order_items (pre-aggregated to order_id).\n"
        "Grain: customer_state, top 10 by total_revenue / unique_customers."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    c = d["customers"][["customer_id", "customer_state", "customer_unique_id"]]
    order_rev = (
        d["order_items"]
        .groupby("order_id", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "order_revenue"})
    )
    m = o.merge(c, on="customer_id").merge(order_rev, on="order_id", how="left")
    m["order_revenue"] = m["order_revenue"].fillna(0.0)
    df = (
        m.groupby("customer_state", as_index=False)
        .agg(
            total_revenue=("order_revenue", "sum"),
            unique_customers=("customer_unique_id", "nunique"),
        )
        .assign(revenue_per_customer=lambda x: x["total_revenue"] / x["unique_customers"])
        .sort_values("revenue_per_customer", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q038(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: distinct non-null product_category_name from products LEFT JOIN category_translation.\n"
        "Grain: product_category_name where product_category_name_english IS NULL."
    )
    cats = d["products"][["product_category_name"]].dropna().drop_duplicates()
    m = cats.merge(d["category_translation"], on="product_category_name", how="left")
    df = (
        m[m["product_category_name_english"].isna()][["product_category_name"]]
        .sort_values("product_category_name")
        .reset_index(drop=True)
    )
    return summary, df


def q039(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: order_reviews (aggregated to order_id) -> distinct (order_id, category_en) via order_items + products LEFT JOIN category_translation.\n"
        "Grain: category_en with at least 500 reviews, sorted descending by avg_review_score."
    )
    order_rev = (
        d["order_reviews"]
        .groupby("order_id", as_index=False)["review_score"]
        .mean()
    )
    p = products_with_english(d["products"], d["category_translation"])[
        ["product_id", "category_en"]
    ]
    oi_cat = (
        d["order_items"][["order_id", "product_id"]]
        .merge(p, on="product_id", how="left")[["order_id", "category_en"]]
        .drop_duplicates()
    )
    m = oi_cat.merge(order_rev, on="order_id", how="inner")
    df = (
        m.groupby("category_en", as_index=False)
        .agg(
            review_count=("order_id", "count"),
            avg_review_score=("review_score", "mean"),
        )
        .query("review_count >= 500")
        .sort_values("avg_review_score", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q040(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> customers.\n"
        "Grain: (customer_state, customer_unique_id) first to count orders, then customer_state share with >= 2 orders."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    c = d["customers"][["customer_id", "customer_state", "customer_unique_id"]]
    m = o.merge(c, on="customer_id")
    per_cust = (
        m.groupby(["customer_state", "customer_unique_id"], as_index=False)["order_id"]
        .nunique()
        .rename(columns={"order_id": "order_cnt"})
    )
    per_cust["is_repeat"] = (per_cust["order_cnt"] >= 2).astype(float)
    df = (
        per_cust.groupby("customer_state", as_index=False)
        .agg(
            unique_customers=("customer_unique_id", "count"),
            repeat_share=("is_repeat", "mean"),
        )
        .sort_values("repeat_share", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q041(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_items -> products LEFT JOIN category_translation.\n"
        "Grain: category_en, top 5 by revenue, with share of total valid-order revenue."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = d["order_items"][["order_id", "product_id", "price"]]
    p = products_with_english(d["products"], d["category_translation"])[
        ["product_id", "category_en"]
    ]
    m = o.merge(oi, on="order_id").merge(p, on="product_id", how="left")
    total_rev = m["price"].sum()
    df = (
        m.groupby("category_en", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "revenue"})
        .assign(revenue_share=lambda x: x["revenue"] / total_rev)
        .sort_values("revenue", ascending=False)
        .head(5)
        .reset_index(drop=True)
    )
    return summary, df


def q042(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> customers -> order_items (pre-aggregated to order_id).\n"
        "Grain: customer_state ranked by AOV = SUM(order_revenue) / COUNT(DISTINCT order_id)."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    c = d["customers"][["customer_id", "customer_state"]]
    order_rev = (
        d["order_items"]
        .groupby("order_id", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "order_revenue"})
    )
    m = o.merge(c, on="customer_id").merge(order_rev, on="order_id", how="inner")
    df = (
        m.groupby("customer_state", as_index=False)
        .agg(
            order_count=("order_id", "nunique"),
            total_revenue=("order_revenue", "sum"),
        )
        .assign(aov=lambda x: x["total_revenue"] / x["order_count"])
        .sort_values("aov", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q043(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid, years 2017-2018) -> order_items.\n"
        "Grain: calendar month of order_purchase_timestamp, computing monthly revenue."
    )
    o = valid_orders(d["orders"])[["order_id", "order_purchase_timestamp"]]
    o = o[o["order_purchase_timestamp"].dt.year.isin([2017, 2018])].copy()
    o["month"] = o["order_purchase_timestamp"].dt.to_period("M").dt.to_timestamp()
    m = o.merge(d["order_items"][["order_id", "price"]], on="order_id")
    df = (
        m.groupby("month", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "revenue"})
        .sort_values("month")
        .reset_index(drop=True)
    )
    return summary, df


def q044(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_items for seller revenue; delivered orders with non-null delivery date for late-delivery rate.\n"
        "Grain: seller_id, top 10 by revenue, with late_delivery_rate."
    )
    o_all = valid_orders(d["orders"])
    oi = o_all[["order_id"]].merge(
        d["order_items"][["order_id", "seller_id", "price"]], on="order_id"
    )
    rev = (
        oi.groupby("seller_id", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "revenue"})
    )
    o_del = o_all[
        (o_all["order_status"] == "delivered")
        & o_all["order_delivered_customer_date"].notna()
    ].copy()
    o_del["is_late"] = (
        o_del["order_delivered_customer_date"] > o_del["order_estimated_delivery_date"]
    ).astype(float)
    seller_del = (
        oi[["seller_id", "order_id"]]
        .drop_duplicates()
        .merge(o_del[["order_id", "is_late"]], on="order_id", how="inner")
        .groupby("seller_id", as_index=False)["is_late"]
        .mean()
        .rename(columns={"is_late": "late_delivery_rate"})
    )
    df = (
        rev.merge(seller_del, on="seller_id", how="left")
        .sort_values("revenue", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q045(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_payments (payment_grain for GMV share and avg installments).\n"
        "Grain: payment_type, computing share of total payment_value and mean(payment_installments)."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    op = o.merge(
        d["order_payments"][["order_id", "payment_type", "payment_value", "payment_installments"]],
        on="order_id",
    )
    total_pay = op["payment_value"].sum()
    df = (
        op.groupby("payment_type", as_index=False)
        .agg(
            payment_value=("payment_value", "sum"),
            avg_installments=("payment_installments", "mean"),
        )
        .assign(gmv_share=lambda x: x["payment_value"] / total_pay)
        .sort_values("gmv_share", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q046(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> customers -> order_items (pre-aggregated to order_id).\n"
        "Grain: customer_state, top 5 by order_count, showing order_count, revenue, and AOV."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    c = d["customers"][["customer_id", "customer_state"]]
    order_rev = (
        d["order_items"]
        .groupby("order_id", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "order_revenue"})
    )
    m = o.merge(c, on="customer_id").merge(order_rev, on="order_id", how="left")
    m["order_revenue"] = m["order_revenue"].fillna(0.0)
    df = (
        m.groupby("customer_state", as_index=False)
        .agg(order_count=("order_id", "nunique"), revenue=("order_revenue", "sum"))
        .assign(aov=lambda x: x["revenue"] / x["order_count"])
        .sort_values("order_count", ascending=False)
        .head(5)
        .reset_index(drop=True)
    )
    return summary, df


def q047(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid, 2017 vs 2018) -> order_items -> products LEFT JOIN category_translation.\n"
        "Grain: overall and top 3 categories by total 2017+2018 revenue, with 2017, 2018, and YoY growth %."
    )
    o = valid_orders(d["orders"])[["order_id", "order_purchase_timestamp"]]
    o = o[o["order_purchase_timestamp"].dt.year.isin([2017, 2018])].copy()
    o["year"] = o["order_purchase_timestamp"].dt.year
    oi = d["order_items"][["order_id", "product_id", "price"]]
    p = products_with_english(d["products"], d["category_translation"])[
        ["product_id", "category_en"]
    ]
    m = o.merge(oi, on="order_id").merge(p, on="product_id", how="left")
    overall = m.groupby("year")["price"].sum()
    overall_row = pd.DataFrame(
        {
            "scope": ["OVERALL"],
            "rev_2017": [overall.get(2017, 0.0)],
            "rev_2018": [overall.get(2018, 0.0)],
        }
    )
    cat_yr = (
        m.groupby(["category_en", "year"], as_index=False)["price"]
        .sum()
        .pivot(index="category_en", columns="year", values="price")
        .fillna(0.0)
        .reset_index()
        .rename(columns={2017: "rev_2017", 2018: "rev_2018", "category_en": "scope"})
    )
    cat_yr["total"] = cat_yr["rev_2017"] + cat_yr["rev_2018"]
    top3 = cat_yr.sort_values("total", ascending=False).head(3).drop(columns=["total"])
    df = pd.concat([overall_row, top3], ignore_index=True)
    df["yoy_growth_pct"] = (df["rev_2018"] - df["rev_2017"]) / df["rev_2017"] * 100.0
    return summary, df


def q048(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_items -> products LEFT JOIN category_translation.\n"
        "Grain: category_en, top 10 by revenue_per_item = SUM(price)/COUNT(*), also showing items_sold."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = d["order_items"][["order_id", "product_id", "price"]]
    p = products_with_english(d["products"], d["category_translation"])[
        ["product_id", "category_en"]
    ]
    m = o.merge(oi, on="order_id").merge(p, on="product_id", how="left")
    df = (
        m.groupby("category_en", as_index=False)
        .agg(items_sold=("price", "count"), total_revenue=("price", "sum"))
        .assign(revenue_per_item=lambda x: x["total_revenue"] / x["items_sold"])
        .sort_values("revenue_per_item", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q049(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> customers (customer_city) -> order_items (price, seller_id).\n"
        "Grain: customer_city, top 5 by revenue, with distinct seller_id count."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    c = d["customers"][["customer_id", "customer_city"]]
    oi = d["order_items"][["order_id", "seller_id", "price"]]
    m = o.merge(c, on="customer_id").merge(oi, on="order_id")
    df = (
        m.groupby("customer_city", as_index=False)
        .agg(revenue=("price", "sum"), distinct_sellers=("seller_id", "nunique"))
        .sort_values("revenue", ascending=False)
        .head(5)
        .reset_index(drop=True)
    )
    return summary, df


def q050(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_reviews (mean score per order_id) and order_items (sum price per order_id).\n"
        "Grain: score bucket (low 1-2, mid 3, high 4-5), computing order_count and revenue_share."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    order_rev = (
        d["order_items"]
        .groupby("order_id", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "order_revenue"})
    )
    order_score = (
        d["order_reviews"]
        .groupby("order_id", as_index=False)["review_score"]
        .mean()
    )
    m = o.merge(order_score, on="order_id", how="inner").merge(
        order_rev, on="order_id", how="left"
    )
    m["order_revenue"] = m["order_revenue"].fillna(0.0)
    m["bucket"] = np.where(
        m["review_score"] <= 2,
        "low (1-2)",
        np.where(m["review_score"] < 4, "mid (3)", "high (4-5)"),
    )
    tot_rev = m["order_revenue"].sum()
    df = (
        m.groupby("bucket", as_index=False)
        .agg(order_count=("order_id", "nunique"), revenue=("order_revenue", "sum"))
        .assign(revenue_share=lambda x: x["revenue"] / tot_rev)
        .sort_values("revenue", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q051(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (delivered, non-null delivery date) -> order_items (deduped to seller_id, order_id for on-time rate; full for revenue).\n"
        "Grain: seller_id with >= 50 delivered orders, bottom 5 by on_time_delivery_rate."
    )
    o_del = d["orders"]
    o_del = o_del[
        (o_del["order_status"] == "delivered")
        & o_del["order_delivered_customer_date"].notna()
    ].copy()
    o_del["on_time"] = (
        o_del["order_delivered_customer_date"] <= o_del["order_estimated_delivery_date"]
    ).astype(float)
    oi = d["order_items"][["order_id", "seller_id", "price"]]
    seller_orders = (
        oi[["seller_id", "order_id"]]
        .drop_duplicates()
        .merge(o_del[["order_id", "on_time"]], on="order_id", how="inner")
    )
    ot = (
        seller_orders.groupby("seller_id", as_index=False)
        .agg(delivered_orders=("order_id", "count"), on_time_rate=("on_time", "mean"))
        .query("delivered_orders >= 50")
    )
    rev = (
        valid_orders(d["orders"])[["order_id"]]
        .merge(oi, on="order_id")
        .groupby("seller_id", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "revenue"})
    )
    df = (
        ot.merge(rev, on="seller_id", how="left")
        .sort_values("on_time_rate", ascending=True)
        .head(5)
        .reset_index(drop=True)
    )
    return summary, df


def q052(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_payments (plus per-order payment row count) and order_items (sum price per order_id).\n"
        "Grain: payment_type, computing order_count, AOV, and share of orders with >1 payment row."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    op = o.merge(d["order_payments"][["order_id", "payment_type"]], on="order_id")
    pay_cnt = (
        op.groupby("order_id", as_index=False)["payment_type"]
        .count()
        .rename(columns={"payment_type": "pay_rows"})
    )
    pay_cnt["multi_pay"] = (pay_cnt["pay_rows"] > 1).astype(float)
    order_rev = (
        d["order_items"]
        .groupby("order_id", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "order_revenue"})
    )
    op_orders = (
        op[["order_id", "payment_type"]]
        .drop_duplicates()
        .merge(pay_cnt[["order_id", "multi_pay"]], on="order_id")
        .merge(order_rev, on="order_id", how="left")
    )
    op_orders["order_revenue"] = op_orders["order_revenue"].fillna(0.0)
    df = (
        op_orders.groupby("payment_type", as_index=False)
        .agg(
            order_count=("order_id", "nunique"),
            total_revenue=("order_revenue", "sum"),
            multi_payment_share=("multi_pay", "mean"),
        )
        .assign(aov=lambda x: x["total_revenue"] / x["order_count"])
        .drop(columns=["total_revenue"])
        .sort_values("order_count", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q053(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid, 2017 & 2018) -> order_items -> products LEFT JOIN category_translation.\n"
        "Grain: category_en, top 3 in 2017 with their 2017 rank and 2018 rank."
    )
    o = valid_orders(d["orders"])[["order_id", "order_purchase_timestamp"]]
    o = o[o["order_purchase_timestamp"].dt.year.isin([2017, 2018])].copy()
    o["year"] = o["order_purchase_timestamp"].dt.year
    oi = d["order_items"][["order_id", "product_id", "price"]]
    p = products_with_english(d["products"], d["category_translation"])[
        ["product_id", "category_en"]
    ]
    m = o.merge(oi, on="order_id").merge(p, on="product_id", how="left")
    r17 = (
        m[m["year"] == 2017]
        .groupby("category_en", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "rev_2017"})
        .sort_values("rev_2017", ascending=False)
        .reset_index(drop=True)
    )
    r17["rank_2017"] = np.arange(1, len(r17) + 1)
    r18 = (
        m[m["year"] == 2018]
        .groupby("category_en", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "rev_2018"})
        .sort_values("rev_2018", ascending=False)
        .reset_index(drop=True)
    )
    r18["rank_2018"] = np.arange(1, len(r18) + 1)
    df = (
        r17.head(3)
        .merge(r18, on="category_en", how="left")
        .reset_index(drop=True)
    )
    return summary, df


def q054(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: orders (delivered, non-null order_delivered_customer_date).\n"
        "Grain: delay bucket (days = delivered - estimated), plus overall on-time delivery rate."
    )
    o = d["orders"]
    o = o[
        (o["order_status"] == "delivered")
        & o["order_delivered_customer_date"].notna()
    ].copy()
    o["delay_days"] = (
        o["order_delivered_customer_date"] - o["order_estimated_delivery_date"]
    ).dt.total_seconds() / 86400.0
    overall_ot = (o["delay_days"] <= 0).mean()
    o["delay_bucket"] = pd.cut(
        o["delay_days"],
        bins=[-np.inf, 0, 3, 7, 14, np.inf],
        labels=["on_time (<=0d)", "1-3d late", "3-7d late", "7-14d late", ">14d late"],
    )
    df = (
        o.groupby("delay_bucket", as_index=False, observed=False)["order_id"]
        .count()
        .rename(columns={"order_id": "order_count"})
    )
    df["share"] = df["order_count"] / len(o)
    df["overall_on_time_rate"] = overall_ot
    return summary, df


def q055(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> customers -> order_items (pre-aggregated to order_id).\n"
        "Grain: customer_state filtered to AOV > mean(state AOV) and order_count < mean(state order_count)."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id"]]
    c = d["customers"][["customer_id", "customer_state"]]
    order_rev = (
        d["order_items"]
        .groupby("order_id", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "order_revenue"})
    )
    m = o.merge(c, on="customer_id").merge(order_rev, on="order_id", how="left")
    m["order_revenue"] = m["order_revenue"].fillna(0.0)
    st = (
        m.groupby("customer_state", as_index=False)
        .agg(order_count=("order_id", "nunique"), revenue=("order_revenue", "sum"))
        .assign(aov=lambda x: x["revenue"] / x["order_count"])
    )
    avg_aov = st["aov"].mean()
    avg_orders = st["order_count"].mean()
    df = (
        st[(st["aov"] > avg_aov) & (st["order_count"] < avg_orders)]
        .sort_values("aov", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q056(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid, 2017-01 to 2018-08) -> order_items.\n"
        "Grain: contiguous calendar month, computing monthly revenue."
    )
    o = valid_orders(d["orders"])[["order_id", "order_purchase_timestamp"]]
    o = o[
        (o["order_purchase_timestamp"] >= "2017-01-01")
        & (o["order_purchase_timestamp"] < "2018-09-01")
    ].copy()
    o["month"] = o["order_purchase_timestamp"].dt.to_period("M").dt.to_timestamp()
    m = o.merge(d["order_items"][["order_id", "price"]], on="order_id")
    df = (
        m.groupby("month", as_index=False)["price"]
        .sum()
        .rename(columns={"price": "revenue"})
        .sort_values("month")
        .reset_index(drop=True)
    )
    return summary, df


def q057(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_items -> products LEFT JOIN category_translation.\n"
        "Grain: category_en, top 10 by distinct order_id count."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = d["order_items"][["order_id", "product_id"]]
    p = products_with_english(d["products"], d["category_translation"])[
        ["product_id", "category_en"]
    ]
    m = o.merge(oi, on="order_id").merge(p, on="product_id", how="left")
    df = (
        m.groupby("category_en", as_index=False)["order_id"]
        .nunique()
        .rename(columns={"order_id": "order_count"})
        .sort_values("order_count", ascending=False)
        .head(10)
        .reset_index(drop=True)
    )
    return summary, df


def q058(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_items -> products (non-null product_weight_g).\n"
        "Grain: product_id, computing product_weight_g and mean(freight_value) per product."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = o.merge(d["order_items"][["order_id", "product_id", "freight_value"]], on="order_id")
    p = d["products"][["product_id", "product_weight_g"]].dropna(
        subset=["product_weight_g"]
    )
    avg_f = (
        oi.groupby("product_id", as_index=False)["freight_value"]
        .mean()
        .rename(columns={"freight_value": "avg_freight_value"})
    )
    df = (
        p.merge(avg_f, on="product_id", how="inner")
        .sort_values("product_weight_g", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q059(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid, 2017 & 2018) -> customers -> order_items.\n"
        "Grain: top 10 customer_state by 2017+2018 revenue, split into 2017 and 2018 columns."
    )
    o = valid_orders(d["orders"])[["order_id", "customer_id", "order_purchase_timestamp"]]
    o = o[o["order_purchase_timestamp"].dt.year.isin([2017, 2018])].copy()
    o["year"] = o["order_purchase_timestamp"].dt.year
    c = d["customers"][["customer_id", "customer_state"]]
    oi = d["order_items"][["order_id", "price"]]
    m = o.merge(c, on="customer_id").merge(oi, on="order_id")
    piv = (
        m.groupby(["customer_state", "year"], as_index=False)["price"]
        .sum()
        .pivot(index="customer_state", columns="year", values="price")
        .fillna(0.0)
        .reset_index()
        .rename(columns={2017: "rev_2017", 2018: "rev_2018"})
    )
    piv["total"] = piv["rev_2017"] + piv["rev_2018"]
    df = (
        piv.sort_values("total", ascending=False)
        .head(10)
        .drop(columns=["total"])
        .reset_index(drop=True)
    )
    return summary, df


def q060(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: order_reviews only, no filters.\n"
        "Grain: review_score (all 1..5 buckets), counting reviews."
    )
    counts = (
        d["order_reviews"]
        .groupby("review_score", as_index=False)["review_id"]
        .count()
        .rename(columns={"review_id": "review_count"})
    )
    all_scores = pd.DataFrame({"review_score": [1, 2, 3, 4, 5]})
    df = all_scores.merge(counts, on="review_score", how="left").fillna(0)
    df["review_count"] = df["review_count"].astype(int)
    return summary, df


def q061(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (delivered, non-null delivery date) -> customers.\n"
        "Grain: top 8 customer_state by delivered order count, showing summary stats of delivery_delay_days."
    )
    o = d["orders"]
    o = o[
        (o["order_status"] == "delivered")
        & o["order_delivered_customer_date"].notna()
    ].copy()
    o["delay_days"] = (
        o["order_delivered_customer_date"] - o["order_estimated_delivery_date"]
    ).dt.total_seconds() / 86400.0
    m = o[["order_id", "customer_id", "delay_days"]].merge(
        d["customers"][["customer_id", "customer_state"]], on="customer_id"
    )
    df = (
        m.groupby("customer_state", as_index=False)
        .agg(
            delivered_orders=("order_id", "nunique"),
            median_delay_days=("delay_days", "median"),
            mean_delay_days=("delay_days", "mean"),
        )
        .sort_values("delivered_orders", ascending=False)
        .head(8)
        .reset_index(drop=True)
    )
    return summary, df


def q062(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid, year 2017) -> order_payments.\n"
        "Grain: (month, payment_type), computing share of monthly payment_value."
    )
    o = valid_orders(d["orders"])[["order_id", "order_purchase_timestamp"]]
    o = o[o["order_purchase_timestamp"].dt.year == 2017].copy()
    o["month"] = o["order_purchase_timestamp"].dt.to_period("M").dt.to_timestamp()
    m = o.merge(d["order_payments"][["order_id", "payment_type", "payment_value"]], on="order_id")
    agg = (
        m.groupby(["month", "payment_type"], as_index=False)["payment_value"]
        .sum()
    )
    agg["month_total"] = agg.groupby("month")["payment_value"].transform("sum")
    agg["payment_share"] = agg["payment_value"] / agg["month_total"]
    df = agg.sort_values(["month", "payment_type"]).reset_index(drop=True)
    return summary, df


def q063(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: orders (valid).\n"
        "Grain: (weekday 0=Mon..6=Sun, hour 0..23) of order_purchase_timestamp, counting distinct order_id."
    )
    o = valid_orders(d["orders"])[["order_id", "order_purchase_timestamp"]].copy()
    o["weekday"] = o["order_purchase_timestamp"].dt.dayofweek
    o["hour"] = o["order_purchase_timestamp"].dt.hour
    df = (
        o.groupby(["weekday", "hour"], as_index=False)["order_id"]
        .nunique()
        .rename(columns={"order_id": "order_count"})
        .sort_values(["weekday", "hour"])
        .reset_index(drop=True)
    )
    return summary, df


def q064(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Tables: orders (valid) -> order_items for seller revenue & order count; order_reviews (order-grain mean) joined to distinct (seller_id, order_id).\n"
        "Grain: seller_id with >= 30 valid orders, showing revenue and avg_review_score."
    )
    o = valid_orders(d["orders"])[["order_id"]]
    oi = o.merge(d["order_items"][["order_id", "seller_id", "price"]], on="order_id")
    seller_stats = (
        oi.groupby("seller_id", as_index=False)
        .agg(order_count=("order_id", "nunique"), revenue=("price", "sum"))
        .query("order_count >= 30")
    )
    order_rev = (
        d["order_reviews"]
        .groupby("order_id", as_index=False)["review_score"]
        .mean()
    )
    seller_scores = (
        oi[["seller_id", "order_id"]]
        .drop_duplicates()
        .merge(order_rev, on="order_id", how="inner")
        .groupby("seller_id", as_index=False)["review_score"]
        .mean()
        .rename(columns={"review_score": "avg_review_score"})
    )
    df = (
        seller_stats.merge(seller_scores, on="seller_id", how="left")
        .sort_values("revenue", ascending=False)
        .reset_index(drop=True)
    )
    return summary, df


def q065(d: dict[str, pd.DataFrame]) -> tuple[str, pd.DataFrame]:
    summary = (
        "Table: orders (delivered, non-null order_delivered_customer_date).\n"
        "Grain: calendar month of order_purchase_timestamp, computing on_time_delivery_rate."
    )
    o = d["orders"]
    o = o[
        (o["order_status"] == "delivered")
        & o["order_delivered_customer_date"].notna()
    ].copy()
    o["month"] = o["order_purchase_timestamp"].dt.to_period("M").dt.to_timestamp()
    o["on_time"] = (
        o["order_delivered_customer_date"] <= o["order_estimated_delivery_date"]
    ).astype(float)
    df = (
        o.groupby("month", as_index=False)["on_time"]
        .mean()
        .rename(columns={"on_time": "on_time_delivery_rate"})
        .sort_values("month")
        .reset_index(drop=True)
    )
    return summary, df


HANDLERS: dict[str, Callable[[dict[str, pd.DataFrame]], tuple[str, pd.DataFrame]]] = {
    f"olist-{i:03d}": globals()[f"q{i:03d}"] for i in range(1, 66)
}


def main() -> None:
    d = load_tables()
    questions = [
        json.loads(line)
        for line in Path("questions.jsonl").read_text(encoding="utf-8").splitlines()[:65]
    ]
    for q in questions:
        qid = q["id"]
        summary, df = HANDLERS[qid](d)
        print(f"=== {qid}: {q['question']} ===")
        print(summary)
        with pd.option_context(
            "display.max_rows", 15, "display.max_columns", 10, "display.width", 140
        ):
            print(df.round(4))
        print()


if __name__ == "__main__":
    main()
