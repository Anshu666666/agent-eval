"""Verified gold SQL queries for Tier A & B benchmark cases (olist-001..olist-065)."""

from __future__ import annotations

GOLD_SQL_AB: dict[str, str] = {
    "olist-001": (
        "SELECT order_status, COUNT(*) AS order_count "
        "FROM orders GROUP BY order_status ORDER BY order_count DESC"
    ),
    "olist-002": (
        "SELECT payment_type, ROUND(AVG(payment_value), 2) AS avg_payment, "
        "ROUND(MIN(payment_value), 2) AS min_payment, ROUND(MAX(payment_value), 2) AS max_payment "
        "FROM order_payments GROUP BY payment_type ORDER BY avg_payment DESC"
    ),
    "olist-003": (
        "SELECT payment_type, "
        "ROUND(AVG(CASE WHEN payment_installments > 6 THEN 1.0 ELSE 0.0 END), 4) AS share_over_6_installments "
        "FROM order_payments GROUP BY payment_type ORDER BY share_over_6_installments DESC"
    ),
    "olist-004": (
        "WITH scores AS (SELECT review_score, COUNT(*) AS review_count FROM order_reviews GROUP BY review_score), "
        "overall AS (SELECT ROUND(AVG(review_score), 4) AS overall_avg_score FROM order_reviews) "
        "SELECT s.review_score, s.review_count, o.overall_avg_score "
        "FROM scores s CROSS JOIN overall o ORDER BY s.review_score"
    ),
    "olist-005": (
        "SELECT product_category_name, COUNT(*) AS product_count "
        "FROM products WHERE product_category_name IS NOT NULL "
        "GROUP BY product_category_name ORDER BY product_count DESC LIMIT 10"
    ),
    "olist-006": (
        "SELECT seller_state, COUNT(*) AS seller_count "
        "FROM sellers GROUP BY seller_state ORDER BY seller_count DESC LIMIT 10"
    ),
    "olist-007": (
        "SELECT DATE_TRUNC('month', order_purchase_timestamp)::DATE AS purchase_month, "
        "COUNT(DISTINCT order_id) AS order_count "
        "FROM orders WHERE order_status NOT IN ('canceled', 'unavailable') "
        "AND order_purchase_timestamp >= '2017-01-01' AND order_purchase_timestamp < '2018-01-01' "
        "GROUP BY purchase_month ORDER BY purchase_month"
    ),
    "olist-008": (
        "SELECT ROUND(AVG(CASE WHEN review_comment_message IS NOT NULL AND TRIM(review_comment_message) <> '' THEN 1.0 ELSE 0.0 END), 4) AS share_with_comment, "
        "ROUND(AVG(CASE WHEN review_comment_message IS NOT NULL AND TRIM(review_comment_message) <> '' THEN review_score END), 4) AS avg_score_with_comment, "
        "ROUND(AVG(CASE WHEN review_comment_message IS NULL OR TRIM(review_comment_message) = '' THEN review_score END), 4) AS avg_score_without_comment "
        "FROM order_reviews"
    ),
    "olist-009": (
        "SELECT ROUND(MEDIAN(payment_value), 2) AS median_payment_value, "
        "MEDIAN(payment_installments) AS median_payment_installments FROM order_payments"
    ),
    "olist-010": (
        "SELECT customer_state, COUNT(*) AS customer_records, "
        "COUNT(DISTINCT customer_unique_id) AS unique_customers "
        "FROM customers GROUP BY customer_state ORDER BY customer_records DESC LIMIT 5"
    ),
    "olist-011": (
        "SELECT ROUND(SUM(oi.price), 2) AS total_revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable')"
    ),
    "olist-012": (
        "SELECT ROUND(SUM(oi.price + oi.freight_value), 2) AS total_gmv "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable')"
    ),
    "olist-013": (
        "SELECT ROUND(SUM(oi.price) / NULLIF(COUNT(DISTINCT o.order_id), 0), 2) AS aov "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable')"
    ),
    "olist-014": (
        "SELECT c.customer_state, ROUND(SUM(oi.price), 2) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id "
        "JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') "
        "GROUP BY c.customer_state ORDER BY revenue DESC LIMIT 10"
    ),
    "olist-015": (
        "SELECT s.seller_state, ROUND(SUM(oi.price), 2) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id "
        "JOIN sellers s ON oi.seller_id = s.seller_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') "
        "GROUP BY s.seller_state ORDER BY revenue DESC"
    ),
    "olist-016": (
        "WITH gmv_cte AS (SELECT SUM(oi.price + oi.freight_value) AS total_gmv "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable')), "
        "pay_cte AS (SELECT SUM(op.payment_value) AS total_payment_value "
        "FROM orders o JOIN order_payments op ON o.order_id = op.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable')) "
        "SELECT ROUND(g.total_gmv, 2) AS total_gmv, ROUND(p.total_payment_value, 2) AS total_payment_value, "
        "ROUND(p.total_payment_value - g.total_gmv, 2) AS gap FROM gmv_cte g CROSS JOIN pay_cte p"
    ),
    "olist-017": (
        "WITH rev_by_order AS (SELECT order_id, AVG(review_score) AS avg_score FROM order_reviews GROUP BY order_id), "
        "seller_orders AS (SELECT DISTINCT oi.seller_id, oi.order_id FROM order_items oi JOIN orders o ON oi.order_id = o.order_id WHERE o.order_status NOT IN ('canceled', 'unavailable')), "
        "seller_rev AS (SELECT oi.seller_id, ROUND(SUM(oi.price), 2) AS revenue FROM order_items oi JOIN orders o ON oi.order_id = o.order_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY oi.seller_id), "
        "seller_score AS (SELECT so.seller_id, ROUND(AVG(r.avg_score), 2) AS avg_review_score FROM seller_orders so LEFT JOIN rev_by_order r ON so.order_id = r.order_id GROUP BY so.seller_id) "
        "SELECT sr.seller_id, sr.revenue, ss.avg_review_score FROM seller_rev sr JOIN seller_score ss ON sr.seller_id = ss.seller_id ORDER BY sr.revenue DESC LIMIT 10"
    ),
    "olist-018": (
        "WITH order_rev AS (SELECT o.order_id, SUM(oi.price) AS order_revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY o.order_id), "
        "pay_share AS (SELECT order_id, payment_type, SUM(payment_value) / NULLIF(SUM(SUM(payment_value)) OVER (PARTITION BY order_id), 0) AS share FROM order_payments GROUP BY order_id, payment_type) "
        "SELECT ps.payment_type, ROUND(SUM(orv.order_revenue * ps.share), 2) AS revenue, COUNT(DISTINCT ps.order_id) AS valid_orders "
        "FROM pay_share ps JOIN order_rev orv ON ps.order_id = orv.order_id GROUP BY ps.payment_type ORDER BY revenue DESC"
    ),
    "olist-019": (
        "SELECT c.customer_state, ROUND(AVG(oi.freight_value), 2) AS avg_freight_per_item "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_state ORDER BY avg_freight_per_item DESC LIMIT 10"
    ),
    "olist-020": (
        "SELECT COALESCE(ct.product_category_name_english, p.product_category_name) AS category, ROUND(SUM(oi.price), 2) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id "
        "LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY category ORDER BY revenue DESC LIMIT 10"
    ),
    "olist-021": (
        "SELECT c.customer_city, COUNT(DISTINCT o.order_id) AS order_count, ROUND(SUM(oi.price), 2) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_city ORDER BY order_count DESC LIMIT 10"
    ),
    "olist-022": (
        "WITH multi_item_orders AS (SELECT o.order_id, c.customer_state, SUM(oi.price) AS order_revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY o.order_id, c.customer_state HAVING COUNT(*) > 1) "
        "SELECT customer_state, ROUND(AVG(order_revenue), 2) AS aov FROM multi_item_orders GROUP BY customer_state ORDER BY aov DESC"
    ),
    "olist-023": (
        "WITH q_rev AS (SELECT DATE_TRUNC('quarter', o.order_purchase_timestamp)::DATE AS quarter, ROUND(SUM(oi.price), 2) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') AND o.order_purchase_timestamp >= '2017-01-01' AND o.order_purchase_timestamp < '2019-01-01' GROUP BY quarter) "
        "SELECT quarter, revenue, ROUND((revenue - LAG(revenue) OVER (ORDER BY quarter)) / NULLIF(LAG(revenue) OVER (ORDER BY quarter), 0) * 100.0, 2) AS qoq_growth_pct "
        "FROM q_rev ORDER BY quarter"
    ),
    "olist-024": (
        "WITH m_orders AS (SELECT DATE_TRUNC('month', order_purchase_timestamp)::DATE AS month, COUNT(DISTINCT order_id) AS order_count "
        "FROM orders WHERE order_status NOT IN ('canceled', 'unavailable') AND order_purchase_timestamp >= '2017-01-01' AND order_purchase_timestamp < '2018-01-01' GROUP BY month) "
        "SELECT month, order_count, ROUND((order_count - LAG(order_count) OVER (ORDER BY month)) * 100.0 / NULLIF(LAG(order_count) OVER (ORDER BY month), 0), 2) AS mom_growth_pct "
        "FROM m_orders ORDER BY month"
    ),
    "olist-025": (
        "SELECT COUNT(DISTINCT c.customer_unique_id) AS active_customers "
        "FROM orders o JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') "
        "AND o.order_purchase_timestamp >= (SELECT MAX(order_purchase_timestamp) - INTERVAL '90 days' FROM orders)"
    ),
    "olist-026": (
        "SELECT c.customer_state, ROUND(AVG(EXTRACT(EPOCH FROM (o.order_delivered_customer_date - o.order_purchase_timestamp)) / 86400.0), 2) AS avg_delivery_days "
        "FROM orders o JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL "
        "GROUP BY c.customer_state ORDER BY avg_delivery_days DESC LIMIT 10"
    ),
    "olist-027": (
        "SELECT ROUND(AVG(CASE WHEN order_delivered_customer_date <= order_estimated_delivery_date THEN 1.0 ELSE 0.0 END), 4) AS on_time_delivery_rate "
        "FROM orders WHERE order_status = 'delivered' AND order_delivered_customer_date IS NOT NULL"
    ),
    "olist-028": (
        "SELECT c.customer_state, ROUND(AVG(CASE WHEN o.order_delivered_customer_date <= o.order_estimated_delivery_date THEN 1.0 ELSE 0.0 END), 4) AS on_time_delivery_rate "
        "FROM orders o JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL "
        "GROUP BY c.customer_state ORDER BY on_time_delivery_rate DESC"
    ),
    "olist-029": (
        "WITH m_rev AS (SELECT DATE_TRUNC('month', o.order_purchase_timestamp)::DATE AS month, ROUND(SUM(oi.price), 2) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') AND o.order_purchase_timestamp >= '2017-01-01' AND o.order_purchase_timestamp < '2018-01-01' GROUP BY month), "
        "with_prev AS (SELECT month, revenue, LAG(revenue) OVER (ORDER BY month) AS prev_month_revenue FROM m_rev) "
        "SELECT month, revenue, prev_month_revenue, ROUND(revenue - prev_month_revenue, 2) AS diff, "
        "ROUND((revenue - prev_month_revenue) * 100.0 / NULLIF(prev_month_revenue, 0), 2) AS pct_change "
        "FROM with_prev ORDER BY revenue DESC LIMIT 1"
    ),
    "olist-030": (
        "SELECT EXTRACT(YEAR FROM order_purchase_timestamp)::INT AS purchase_year, "
        "ROUND(AVG(EXTRACT(EPOCH FROM (order_approved_at - order_purchase_timestamp)) / 86400.0), 3) AS avg_days_purchase_to_approval, "
        "ROUND(AVG(EXTRACT(EPOCH FROM (order_delivered_carrier_date - order_approved_at)) / 86400.0), 3) AS avg_days_approval_to_carrier "
        "FROM orders WHERE order_status NOT IN ('canceled', 'unavailable') AND order_approved_at IS NOT NULL AND order_delivered_carrier_date IS NOT NULL "
        "GROUP BY purchase_year ORDER BY purchase_year"
    ),
    "olist-031": (
        "SELECT DATE_TRUNC('week', o.order_purchase_timestamp)::DATE AS week, COUNT(DISTINCT o.order_id) AS order_count, ROUND(SUM(oi.price), 2) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') "
        "AND o.order_purchase_timestamp >= (SELECT MAX(order_purchase_timestamp) - INTERVAL '90 days' FROM orders) "
        "GROUP BY week ORDER BY week"
    ),
    "olist-032": (
        "SELECT DATE_TRUNC('quarter', order_purchase_timestamp)::DATE AS purchase_quarter, "
        "ROUND(AVG(CASE WHEN order_delivered_customer_date > order_estimated_delivery_date THEN 1.0 ELSE 0.0 END), 4) AS late_share "
        "FROM orders WHERE order_status = 'delivered' AND order_delivered_customer_date IS NOT NULL "
        "GROUP BY purchase_quarter ORDER BY purchase_quarter"
    ),
    "olist-033": (
        "SELECT COALESCE(ct.product_category_name_english, p.product_category_name) AS category, ROUND(SUM(oi.price), 2) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id "
        "LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY category ORDER BY revenue DESC LIMIT 10"
    ),
    "olist-034": (
        "SELECT COUNT(DISTINCT c.customer_unique_id) AS unique_customers "
        "FROM orders o JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable')"
    ),
    "olist-035": (
        "WITH cust_orders AS (SELECT c.customer_unique_id, COUNT(DISTINCT o.order_id) AS orders_cnt "
        "FROM orders o JOIN customers c ON o.customer_id = c.customer_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_unique_id) "
        "SELECT ROUND(AVG(orders_cnt), 4) AS avg_orders_per_unique_customer, "
        "ROUND(AVG(CASE WHEN orders_cnt > 1 THEN 1.0 ELSE 0.0 END), 4) AS repeat_buyer_share FROM cust_orders"
    ),
    "olist-036": (
        "SELECT COALESCE(ct.product_category_name_english, p.product_category_name) AS category, "
        "COUNT(DISTINCT c.customer_unique_id) AS distinct_buyers "
        "FROM orders o JOIN customers c ON o.customer_id = c.customer_id "
        "JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id "
        "LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY category ORDER BY distinct_buyers DESC LIMIT 10"
    ),
    "olist-037": (
        "WITH state_rev AS (SELECT c.customer_state, SUM(oi.price) AS revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN customers c ON o.customer_id = c.customer_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_state), "
        "state_cust AS (SELECT c.customer_state, COUNT(DISTINCT c.customer_unique_id) AS unique_customers FROM orders o JOIN customers c ON o.customer_id = c.customer_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_state) "
        "SELECT r.customer_state, ROUND(r.revenue / NULLIF(u.unique_customers, 0), 2) AS revenue_per_unique_customer "
        "FROM state_rev r JOIN state_cust u ON r.customer_state = u.customer_state ORDER BY revenue_per_unique_customer DESC LIMIT 10"
    ),
    "olist-038": (
        "SELECT DISTINCT p.product_category_name FROM products p "
        "LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name "
        "WHERE p.product_category_name IS NOT NULL AND ct.product_category_name_english IS NULL "
        "ORDER BY p.product_category_name"
    ),
    "olist-039": (
        "WITH rev_by_order AS (SELECT order_id, AVG(review_score) AS avg_score, COUNT(*) AS rev_cnt FROM order_reviews GROUP BY order_id), "
        "order_cats AS (SELECT DISTINCT oi.order_id, COALESCE(ct.product_category_name_english, p.product_category_name) AS category "
        "FROM order_items oi JOIN products p ON oi.product_id = p.product_id LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name) "
        "SELECT oc.category, ROUND(AVG(r.avg_score), 4) AS avg_review_score, SUM(r.rev_cnt) AS total_reviews "
        "FROM order_cats oc JOIN rev_by_order r ON oc.order_id = r.order_id GROUP BY oc.category HAVING SUM(r.rev_cnt) >= 500 ORDER BY avg_review_score DESC"
    ),
    "olist-040": (
        "WITH cust_state_orders AS (SELECT c.customer_state, c.customer_unique_id, COUNT(DISTINCT o.order_id) AS orders_cnt "
        "FROM orders o JOIN customers c ON o.customer_id = c.customer_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_state, c.customer_unique_id) "
        "SELECT customer_state, ROUND(AVG(CASE WHEN orders_cnt >= 2 THEN 1.0 ELSE 0.0 END), 4) AS repeat_rate "
        "FROM cust_state_orders GROUP BY customer_state ORDER BY repeat_rate DESC"
    ),
    "olist-041": (
        "WITH cat_rev AS (SELECT COALESCE(ct.product_category_name_english, p.product_category_name) AS category, SUM(oi.price) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id "
        "LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY category) "
        "SELECT category, ROUND(revenue, 2) AS revenue, ROUND(revenue * 100.0 / SUM(revenue) OVER (), 2) AS revenue_share_pct "
        "FROM cat_rev ORDER BY revenue DESC LIMIT 5"
    ),
    "olist-042": (
        "SELECT c.customer_state, ROUND(SUM(oi.price) / NULLIF(COUNT(DISTINCT o.order_id), 0), 2) AS aov "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_state ORDER BY aov DESC"
    ),
    "olist-043": (
        "SELECT DATE_TRUNC('month', o.order_purchase_timestamp)::DATE AS month, ROUND(SUM(oi.price), 2) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') AND o.order_purchase_timestamp >= '2017-01-01' AND o.order_purchase_timestamp < '2019-01-01' "
        "GROUP BY month ORDER BY month"
    ),
    "olist-044": (
        "WITH seller_rev AS (SELECT oi.seller_id, ROUND(SUM(oi.price), 2) AS revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY oi.seller_id), "
        "seller_orders AS (SELECT DISTINCT oi.seller_id, o.order_id, CASE WHEN o.order_delivered_customer_date > o.order_estimated_delivery_date THEN 1.0 ELSE 0.0 END AS is_late "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id WHERE o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL), "
        "seller_late AS (SELECT seller_id, ROUND(AVG(is_late), 4) AS late_delivery_rate FROM seller_orders GROUP BY seller_id) "
        "SELECT sr.seller_id, sr.revenue, sl.late_delivery_rate FROM seller_rev sr LEFT JOIN seller_late sl ON sr.seller_id = sl.seller_id ORDER BY sr.revenue DESC LIMIT 10"
    ),
    "olist-045": (
        "SELECT op.payment_type, ROUND(SUM(op.payment_value) * 100.0 / SUM(SUM(op.payment_value)) OVER (), 2) AS gmv_share_pct, "
        "ROUND(AVG(op.payment_installments), 2) AS avg_installments "
        "FROM orders o JOIN order_payments op ON o.order_id = op.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY op.payment_type ORDER BY gmv_share_pct DESC"
    ),
    "olist-046": (
        "SELECT c.customer_state, COUNT(DISTINCT o.order_id) AS order_count, ROUND(SUM(oi.price), 2) AS revenue, "
        "ROUND(SUM(oi.price) / NULLIF(COUNT(DISTINCT o.order_id), 0), 2) AS aov "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_state ORDER BY order_count DESC LIMIT 5"
    ),
    "olist-047": (
        "WITH cat_yr AS (SELECT COALESCE(ct.product_category_name_english, p.product_category_name) AS category, "
        "SUM(CASE WHEN o.order_purchase_timestamp >= '2017-01-01' AND o.order_purchase_timestamp < '2018-01-01' THEN oi.price ELSE 0 END) AS rev_2017, "
        "SUM(CASE WHEN o.order_purchase_timestamp >= '2018-01-01' AND o.order_purchase_timestamp < '2019-01-01' THEN oi.price ELSE 0 END) AS rev_2018, "
        "SUM(oi.price) AS total_rev FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id "
        "LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY category) "
        "SELECT category, ROUND(rev_2017, 2) AS rev_2017, ROUND(rev_2018, 2) AS rev_2018, ROUND((rev_2018 - rev_2017) * 100.0 / NULLIF(rev_2017, 0), 2) AS yoy_growth_pct "
        "FROM cat_yr ORDER BY total_rev DESC LIMIT 3"
    ),
    "olist-048": (
        "SELECT COALESCE(ct.product_category_name_english, p.product_category_name) AS category, "
        "ROUND(AVG(oi.price), 2) AS revenue_per_item, COUNT(*) AS items_sold "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id "
        "LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY category ORDER BY revenue_per_item DESC LIMIT 10"
    ),
    "olist-049": (
        "SELECT c.customer_city, ROUND(SUM(oi.price), 2) AS revenue, COUNT(DISTINCT oi.seller_id) AS distinct_sellers "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_city ORDER BY revenue DESC LIMIT 5"
    ),
    "olist-050": (
        "WITH order_rev AS (SELECT o.order_id, SUM(oi.price) AS revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY o.order_id), "
        "order_score AS (SELECT order_id, AVG(review_score) AS avg_score FROM order_reviews GROUP BY order_id) "
        "SELECT CASE WHEN os.avg_score < 3 THEN 'low (1-2)' WHEN os.avg_score < 4 THEN 'mid (3)' ELSE 'high (4-5)' END AS score_bucket, "
        "COUNT(DISTINCT orv.order_id) AS order_count, ROUND(SUM(orv.revenue) * 100.0 / SUM(SUM(orv.revenue)) OVER (), 2) AS revenue_share_pct "
        "FROM order_rev orv JOIN order_score os ON orv.order_id = os.order_id GROUP BY score_bucket ORDER BY order_count DESC"
    ),
    "olist-051": (
        "WITH seller_orders AS (SELECT DISTINCT oi.seller_id, o.order_id, CASE WHEN o.order_delivered_customer_date <= o.order_estimated_delivery_date THEN 1.0 ELSE 0.0 END AS on_time "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id WHERE o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL), "
        "seller_perf AS (SELECT seller_id, COUNT(*) AS delivered_orders, ROUND(AVG(on_time), 4) AS on_time_rate FROM seller_orders GROUP BY seller_id HAVING COUNT(*) >= 50), "
        "seller_rev AS (SELECT oi.seller_id, ROUND(SUM(oi.price), 2) AS revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY oi.seller_id) "
        "SELECT sp.seller_id, sp.delivered_orders, sp.on_time_rate, sr.revenue FROM seller_perf sp JOIN seller_rev sr ON sp.seller_id = sr.seller_id ORDER BY sp.on_time_rate ASC LIMIT 5"
    ),
    "olist-052": (
        "WITH order_rev AS (SELECT o.order_id, SUM(oi.price) AS revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY o.order_id), "
        "order_pay_cnt AS (SELECT order_id, COUNT(*) AS pay_rows FROM order_payments GROUP BY order_id), "
        "order_pay_types AS (SELECT DISTINCT order_id, payment_type FROM order_payments) "
        "SELECT opt.payment_type, COUNT(DISTINCT opt.order_id) AS order_count, ROUND(AVG(orv.revenue), 2) AS aov, "
        "ROUND(AVG(CASE WHEN opc.pay_rows > 1 THEN 1.0 ELSE 0.0 END), 4) AS multi_payment_share "
        "FROM order_pay_types opt JOIN order_rev orv ON opt.order_id = orv.order_id JOIN order_pay_cnt opc ON opt.order_id = opc.order_id "
        "GROUP BY opt.payment_type ORDER BY order_count DESC"
    ),
    "olist-053": (
        "WITH cat_2017 AS (SELECT COALESCE(ct.product_category_name_english, p.product_category_name) AS category, SUM(oi.price) AS rev_2017, RANK() OVER (ORDER BY SUM(oi.price) DESC) AS rank_2017 "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') AND o.order_purchase_timestamp >= '2017-01-01' AND o.order_purchase_timestamp < '2018-01-01' GROUP BY category), "
        "cat_2018 AS (SELECT COALESCE(ct.product_category_name_english, p.product_category_name) AS category, SUM(oi.price) AS rev_2018, RANK() OVER (ORDER BY SUM(oi.price) DESC) AS rank_2018 "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') AND o.order_purchase_timestamp >= '2018-01-01' AND o.order_purchase_timestamp < '2019-01-01' GROUP BY category) "
        "SELECT c17.category, ROUND(c17.rev_2017, 2) AS rev_2017, c17.rank_2017, ROUND(c18.rev_2018, 2) AS rev_2018, c18.rank_2018 "
        "FROM cat_2017 c17 LEFT JOIN cat_2018 c18 ON c17.category = c18.category WHERE c17.rank_2017 <= 3 ORDER BY c17.rank_2017"
    ),
    "olist-054": (
        "WITH delays AS (SELECT EXTRACT(EPOCH FROM (order_delivered_customer_date - order_estimated_delivery_date)) / 86400.0 AS delay_days "
        "FROM orders WHERE order_status = 'delivered' AND order_delivered_customer_date IS NOT NULL) "
        "SELECT CASE WHEN delay_days <= 0 THEN 'on_time_or_early' WHEN delay_days <= 3 THEN '1_to_3_days_late' WHEN delay_days <= 7 THEN '4_to_7_days_late' ELSE 'over_7_days_late' END AS delay_bucket, "
        "COUNT(*) AS order_count, ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER (), 2) AS share_pct "
        "FROM delays GROUP BY delay_bucket ORDER BY order_count DESC"
    ),
    "olist-055": (
        "WITH state_stats AS (SELECT c.customer_state, COUNT(DISTINCT o.order_id) AS order_count, ROUND(SUM(oi.price) / NULLIF(COUNT(DISTINCT o.order_id), 0), 2) AS aov "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN customers c ON o.customer_id = c.customer_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_state), "
        "overall AS (SELECT AVG(order_count) AS avg_orders, AVG(aov) AS avg_aov FROM state_stats) "
        "SELECT s.customer_state, s.order_count, s.aov FROM state_stats s CROSS JOIN overall o WHERE s.aov > o.avg_aov AND s.order_count < o.avg_orders ORDER BY s.aov DESC"
    ),
    "olist-056": (
        "SELECT DATE_TRUNC('month', o.order_purchase_timestamp)::DATE AS month, ROUND(SUM(oi.price), 2) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') AND o.order_purchase_timestamp >= '2017-01-01' AND o.order_purchase_timestamp < '2018-09-01' "
        "GROUP BY month ORDER BY month"
    ),
    "olist-057": (
        "SELECT COALESCE(ct.product_category_name_english, p.product_category_name) AS category, COUNT(DISTINCT o.order_id) AS order_count "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id "
        "LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY category ORDER BY order_count DESC LIMIT 10"
    ),
    "olist-058": (
        "SELECT p.product_id, p.product_weight_g, ROUND(AVG(oi.freight_value), 2) AS avg_freight_value "
        "FROM products p JOIN order_items oi ON p.product_id = oi.product_id JOIN orders o ON oi.order_id = o.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') AND p.product_weight_g IS NOT NULL "
        "GROUP BY p.product_id, p.product_weight_g ORDER BY p.product_id LIMIT 200"
    ),
    "olist-059": (
        "WITH top_states AS (SELECT c.customer_state FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY c.customer_state ORDER BY SUM(oi.price) DESC LIMIT 10) "
        "SELECT c.customer_state, EXTRACT(YEAR FROM o.order_purchase_timestamp)::INT AS year, ROUND(SUM(oi.price), 2) AS revenue "
        "FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN customers c ON o.customer_id = c.customer_id JOIN top_states ts ON c.customer_state = ts.customer_state "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') AND EXTRACT(YEAR FROM o.order_purchase_timestamp) IN (2017, 2018) "
        "GROUP BY c.customer_state, year ORDER BY c.customer_state, year"
    ),
    "olist-060": (
        "SELECT review_score, COUNT(*) AS review_count FROM order_reviews GROUP BY review_score ORDER BY review_score"
    ),
    "olist-061": (
        "WITH top_states AS (SELECT c.customer_state FROM orders o JOIN customers c ON o.customer_id = c.customer_id "
        "WHERE o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL GROUP BY c.customer_state ORDER BY COUNT(*) DESC LIMIT 8) "
        "SELECT c.customer_state, ROUND(EXTRACT(EPOCH FROM (o.order_delivered_customer_date - o.order_estimated_delivery_date)) / 86400.0, 2) AS delay_days "
        "FROM orders o JOIN customers c ON o.customer_id = c.customer_id JOIN top_states ts ON c.customer_state = ts.customer_state "
        "WHERE o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL LIMIT 200"
    ),
    "olist-062": (
        "SELECT DATE_TRUNC('month', o.order_purchase_timestamp)::DATE AS month, op.payment_type, ROUND(SUM(op.payment_value), 2) AS payment_value "
        "FROM orders o JOIN order_payments op ON o.order_id = op.order_id "
        "WHERE o.order_status NOT IN ('canceled', 'unavailable') AND o.order_purchase_timestamp >= '2017-01-01' AND o.order_purchase_timestamp < '2018-01-01' "
        "GROUP BY month, op.payment_type ORDER BY month, op.payment_type"
    ),
    "olist-063": (
        "SELECT EXTRACT(DOW FROM order_purchase_timestamp)::INT AS weekday, EXTRACT(HOUR FROM order_purchase_timestamp)::INT AS hour, "
        "COUNT(DISTINCT order_id) AS order_count FROM orders WHERE order_status NOT IN ('canceled', 'unavailable') "
        "GROUP BY weekday, hour ORDER BY weekday, hour"
    ),
    "olist-064": (
        "WITH rev_by_order AS (SELECT order_id, AVG(review_score) AS avg_score FROM order_reviews GROUP BY order_id), "
        "seller_orders AS (SELECT DISTINCT oi.seller_id, o.order_id FROM orders o JOIN order_items oi ON o.order_id = oi.order_id WHERE o.order_status NOT IN ('canceled', 'unavailable')), "
        "seller_rev AS (SELECT oi.seller_id, ROUND(SUM(oi.price), 2) AS revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id WHERE o.order_status NOT IN ('canceled', 'unavailable') GROUP BY oi.seller_id) "
        "SELECT so.seller_id, sr.revenue, ROUND(AVG(r.avg_score), 2) AS avg_review_score, COUNT(DISTINCT so.order_id) AS order_count "
        "FROM seller_orders so JOIN seller_rev sr ON so.seller_id = sr.seller_id LEFT JOIN rev_by_order r ON so.order_id = r.order_id "
        "GROUP BY so.seller_id, sr.revenue HAVING COUNT(DISTINCT so.order_id) >= 30 ORDER BY sr.revenue DESC"
    ),
    "olist-065": (
        "SELECT DATE_TRUNC('month', order_purchase_timestamp)::DATE AS month, "
        "ROUND(AVG(CASE WHEN order_delivered_customer_date <= order_estimated_delivery_date THEN 1.0 ELSE 0.0 END), 4) AS on_time_delivery_rate "
        "FROM orders WHERE order_status = 'delivered' AND order_delivered_customer_date IS NOT NULL "
        "GROUP BY month ORDER BY month"
    ),
}
