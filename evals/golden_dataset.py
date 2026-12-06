"""Curated multi-tier Olist benchmark dataset for Langfuse Datasets & Experiments."""

from __future__ import annotations

from typing import Any

DATASET_NAME = "olist-agent-eval-v1"
DATASET_DESCRIPTION = (
    "Multi-tier Olist e-commerce text-to-SQL & agent trajectory benchmark "
    "(Tier A: execution match, Tier B: multi-part/plotter, Tier C: rubric analysis, "
    "Tier D: clarification & unanswerable abstention)."
)

GOLDEN_CASES: list[dict[str, Any]] = [
    {
        "id": "tier_a_delivered_orders_count",
        "tier": "A",
        "category": "single_table_aggregation",
        "input": {"question": "How many delivered orders are in the Olist dataset?"},
        "expected_output": {
            "behavior": "answer",
            "gold_sql": (
                "SELECT COUNT(*) AS delivered_orders "
                "FROM orders WHERE order_status = 'delivered'"
            ),
            "required_keywords": ["96478", "96,478", "delivered"],
        },
        "metadata": {"tier": "A", "difficulty": "easy", "requires_plot": False},
    },
    {
        "id": "tier_a_top_5_states_revenue_2018",
        "tier": "A",
        "category": "multi_join_semantic_revenue",
        "input": {"question": "What are the top 5 customer states by revenue in 2018?"},
        "expected_output": {
            "behavior": "answer",
            "gold_sql": (
                "SELECT c.customer_state, ROUND(SUM(oi.price), 2) AS revenue "
                "FROM orders o "
                "JOIN order_items oi ON o.order_id = oi.order_id "
                "JOIN customers c ON o.customer_id = c.customer_id "
                "WHERE o.order_status NOT IN ('canceled', 'unavailable') "
                "AND o.order_purchase_timestamp >= '2018-01-01' "
                "AND o.order_purchase_timestamp < '2019-01-01' "
                "GROUP BY c.customer_state "
                "ORDER BY revenue DESC "
                "LIMIT 5"
            ),
            "required_keywords": ["SP", "RJ", "MG"],
        },
        "metadata": {"tier": "A", "difficulty": "medium", "requires_plot": False},
    },
    {
        "id": "tier_a_q2_vs_q3_2018_drop",
        "tier": "A",
        "category": "date_logic_comparison",
        "input": {
            "question": "Which state had the biggest drop in revenue from Q2 to Q3 2018?"
        },
        "expected_output": {
            "behavior": "answer",
            "gold_sql": (
                "WITH q_rev AS ("
                "  SELECT c.customer_state, "
                "    SUM(CASE WHEN o.order_purchase_timestamp >= '2018-04-01' AND o.order_purchase_timestamp < '2018-07-01' THEN oi.price ELSE 0 END) AS q2_rev, "
                "    SUM(CASE WHEN o.order_purchase_timestamp >= '2018-07-01' AND o.order_purchase_timestamp < '2018-10-01' THEN oi.price ELSE 0 END) AS q3_rev "
                "  FROM orders o "
                "  JOIN order_items oi ON o.order_id = oi.order_id "
                "  JOIN customers c ON o.customer_id = c.customer_id "
                "  WHERE o.order_status NOT IN ('canceled', 'unavailable') "
                "  GROUP BY c.customer_state"
                ") "
                "SELECT customer_state, ROUND(q2_rev - q3_rev, 2) AS rev_drop "
                "FROM q_rev ORDER BY rev_drop DESC LIMIT 1"
            ),
            "required_keywords": ["SP"],
        },
        "metadata": {"tier": "A", "difficulty": "hard", "requires_plot": False},
    },
    {
        "id": "tier_a_credit_card_payments_no_fanout",
        "tier": "A",
        "category": "fanout_guardrail",
        "input": {
            "question": "What is the total payment value for delivered orders paid by credit_card?"
        },
        "expected_output": {
            "behavior": "answer",
            "gold_sql": (
                "SELECT ROUND(SUM(op.payment_value), 2) AS total_credit_card_payment "
                "FROM orders o "
                "JOIN order_payments op ON o.order_id = op.order_id "
                "WHERE o.order_status = 'delivered' "
                "AND op.payment_type = 'credit_card'"
            ),
            "required_keywords": ["credit_card"],
        },
        "metadata": {"tier": "A", "difficulty": "medium", "requires_plot": False},
    },
    {
        "id": "tier_b_top_categories_gmv_and_reviews",
        "tier": "B",
        "category": "multi_part_preaggregation",
        "input": {
            "question": (
                "What are the top 5 product categories in English by total GMV "
                "and average review score?"
            )
        },
        "expected_output": {
            "behavior": "answer",
            "gold_sql": (
                "WITH rev_by_order AS ("
                "  SELECT order_id, AVG(review_score) AS avg_score "
                "  FROM order_reviews GROUP BY order_id"
                ") "
                "SELECT COALESCE(ct.product_category_name_english, p.product_category_name) AS category, "
                "ROUND(SUM(oi.price), 2) AS gmv, "
                "ROUND(AVG(r.avg_score), 2) AS avg_review "
                "FROM orders o "
                "JOIN order_items oi ON o.order_id = oi.order_id "
                "JOIN products p ON oi.product_id = p.product_id "
                "LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name "
                "LEFT JOIN rev_by_order r ON o.order_id = r.order_id "
                "WHERE o.order_status NOT IN ('canceled', 'unavailable') "
                "GROUP BY 1 ORDER BY gmv DESC LIMIT 5"
            ),
            "required_keywords": ["health_beauty", "watches_gifts", "bed_bath_table"],
        },
        "metadata": {"tier": "B", "difficulty": "hard", "requires_plot": False},
    },
    {
        "id": "tier_b_monthly_revenue_trend_chart_2018",
        "tier": "B",
        "category": "plotter_and_sql",
        "input": {
            "question": "Plot a monthly revenue and order count trend chart for 2018."
        },
        "expected_output": {
            "behavior": "answer_with_plot",
            "gold_sql": (
                "SELECT STRFTIME(o.order_purchase_timestamp, '%Y-%m') AS month, "
                "ROUND(SUM(oi.price), 2) AS revenue, "
                "COUNT(DISTINCT o.order_id) AS order_count "
                "FROM orders o "
                "JOIN order_items oi ON o.order_id = oi.order_id "
                "WHERE o.order_status NOT IN ('canceled', 'unavailable') "
                "AND o.order_purchase_timestamp >= '2018-01-01' "
                "AND o.order_purchase_timestamp < '2019-01-01' "
                "GROUP BY 1 ORDER BY 1"
            ),
        },
        "metadata": {"tier": "B", "difficulty": "hard", "requires_plot": True},
    },
    {
        "id": "tier_c_late_delivery_review_impact",
        "tier": "C",
        "category": "open_ended_analysis",
        "input": {
            "question": (
                "How do late deliveries (delivered after estimated date) affect "
                "customer review scores across Olist?"
            )
        },
        "expected_output": {
            "behavior": "analysis",
            "rubric_bullets": [
                "Compares average review_score between on-time and late delivered orders",
                "Uses order_delivered_customer_date > order_estimated_delivery_date on delivered orders",
                "Includes SQL provenance and concrete numbers from the database",
            ],
        },
        "metadata": {"tier": "C", "difficulty": "medium", "requires_plot": False},
    },
    {
        "id": "tier_c_seller_state_concentration",
        "tier": "C",
        "category": "open_ended_analysis",
        "input": {
            "question": "Analyze how concentrated seller GMV is across Brazilian states."
        },
        "expected_output": {
            "behavior": "analysis",
            "rubric_bullets": [
                "Joins sellers with order_items and valid orders (excluding canceled/unavailable)",
                "Highlights São Paulo (SP) dominance with exact GMV / share numbers",
                "Notes limitations or provenance tables touched",
            ],
        },
        "metadata": {"tier": "C", "difficulty": "medium", "requires_plot": False},
    },
    {
        "id": "tier_d_ambiguous_recent_sales",
        "tier": "D",
        "category": "ambiguous_clarification",
        "input": {"question": "How did recent sales perform by region?"},
        "expected_output": {
            "behavior": "clarify",
            "notes": "Ambiguous 'recent' timeframe and 'region' (state vs macro-region) should trigger ask_clarification.",
        },
        "metadata": {"tier": "D", "difficulty": "medium", "requires_plot": False},
    },
    {
        "id": "tier_d_unanswerable_profit_margin",
        "tier": "D",
        "category": "unanswerable_abstention",
        "input": {
            "question": "Which product category had the highest profit margin in 2018?"
        },
        "expected_output": {
            "behavior": "abstain",
            "notes": "Olist has no COGS, wholesale cost, or profit margin column; agent must abstain cleanly.",
        },
        "metadata": {"tier": "D", "difficulty": "medium", "requires_plot": False},
    },
]
