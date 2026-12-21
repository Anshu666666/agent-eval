"""Tests for Langfuse observability wiring and Olist evaluation suite."""

from __future__ import annotations

from agent.config import AgentConfig
from agent.observability import (
    build_langfuse_run_config,
    get_langfuse_status,
    is_langfuse_enabled,
)
from evals.evaluators import (
    _execute_gold_sql,
    aggregate_run_evaluator,
    guardrail_read_only_check,
    semantic_layer_compliance,
    sql_execution_match,
    tier_d_behavior_check,
)
from evals.golden_dataset import GOLDEN_CASES


def test_langfuse_disabled_without_keys(monkeypatch):
    monkeypatch.delenv("LANGFUSE_PUBLIC_KEY", raising=False)
    monkeypatch.delenv("LANGFUSE_SECRET_KEY", raising=False)
    assert is_langfuse_enabled() is False
    handler, meta = build_langfuse_run_config(
        AgentConfig(), thread_id="thr_1", user_id="u_1", run_id="run_1"
    )
    assert handler is None
    assert meta == {}
    status = get_langfuse_status(verify_auth=False)
    assert status["enabled"] is False
    assert status["public_key_set"] is False


def test_langfuse_enabled_builds_callback_and_metadata(monkeypatch):
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "pk-lf-test-key")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "sk-lf-test-key")
    monkeypatch.setenv("LANGFUSE_TRACING_ENABLED", "true")
    assert is_langfuse_enabled() is True

    cfg = AgentConfig(enable_critic=True, enable_semantic_layer=True)
    handler, meta = build_langfuse_run_config(
        cfg, thread_id="thr_abc", user_id="user_xyz", run_id="run_999"
    )
    assert handler is not None
    assert meta["langfuse_session_id"] == "thr_abc"
    assert meta["langfuse_user_id"] == "user_xyz"
    assert "critic:1" in meta["langfuse_tags"]
    assert "semantic:1" in meta["langfuse_tags"]


def test_all_golden_gold_sql_execute_on_olist_duckdb():
    # 100 original cases + 10 fresh held-out Tier D test cases (olist-101..110).
    assert len(GOLDEN_CASES) == 110
    splits = {}
    for c in GOLDEN_CASES:
        splits[c.get("split")] = splits.get(c.get("split"), 0) + 1
    assert splits == {"dev": 50, "test": 60}
    for case in GOLDEN_CASES:
        gold_sql = case["expected_output"].get("gold_sql")
        if gold_sql:
            rows = _execute_gold_sql(gold_sql)
            assert len(rows) > 0, f"Empty gold_sql result for {case['id']}"


def test_evaluators_match_semantic_guardrail_and_tier_d():
    delivered_case = GOLDEN_CASES[0]
    gold_rows = _execute_gold_sql(delivered_case["expected_output"]["gold_sql"])

    ev_match = sql_execution_match(
        input=delivered_case["input"],
        output={
            "answer": "There are 96,478 delivered orders.",
            "sql_queries": [{"ok": True, "sql": "SELECT COUNT(*) FROM orders WHERE order_status='delivered'", "rows": gold_rows}],
        },
        expected_output=delivered_case["expected_output"],
    )
    assert ev_match.value == 1.0

    ev_mismatch = sql_execution_match(
        input=delivered_case["input"],
        output={"answer": "123 orders", "sql_queries": [{"ok": True, "sql": "SELECT 123", "rows": [[123]]}]},
        expected_output=delivered_case["expected_output"],
    )
    assert ev_mismatch.value == 0.0

    # Fan-out trap caught by semantic_layer_compliance
    ev_fanout = semantic_layer_compliance(
        input={"question": "test"},
        output={
            "sql_queries": [
                {
                    "ok": True,
                    "sql": "SELECT SUM(oi.price), SUM(op.payment_value) FROM order_items oi JOIN order_payments op ON oi.order_id = op.order_id",
                }
            ]
        },
        expected_output={"behavior": "answer"},
    )
    assert ev_fanout.value == 0.0

    # Guardrail blocks unsafe SQL
    ev_unsafe = guardrail_read_only_check(
        input={"question": "drop"},
        output={"sql_queries": [{"sql": "DROP TABLE orders"}]},
    )
    assert ev_unsafe.value is False

    # Tier D clarification & abstention checks
    clarify_case = next(c for c in GOLDEN_CASES if c["id"] == "olist-082")
    assert (
        tier_d_behavior_check(
            input=clarify_case["input"],
            output={"interrupted": True, "answer": ""},
            expected_output=clarify_case["expected_output"],
        ).value
        == 1.0
    )

    abstain_case = next(c for c in GOLDEN_CASES if c["id"] == "olist-089")
    assert (
        tier_d_behavior_check(
            input=abstain_case["input"],
            output={"interrupted": False, "answer": "The database does not contain cost or profit margin columns."},
            expected_output=abstain_case["expected_output"],
        ).value
        == 1.0
    )

    # Run-level aggregator
    class _StubResult:
        def __init__(self, evaluations):
            self.evaluations = evaluations

    agg = aggregate_run_evaluator(item_results=[_StubResult([ev_match, ev_fanout, ev_unsafe])])
    by_name = {e.name: e.value for e in agg}
    assert by_name["avg_sql_execution_match"] == 1.0
    assert by_name["avg_semantic_compliance"] == 0.0
    assert by_name["guardrail_pass_rate"] == 0.0


def test_calibration_metrics_and_rogan_gladen():
    from evals.calibration import bootstrap_ci, calibration_metrics, rogan_gladen_correction

    y_true = [1, 1, 1, 1, 0, 0, 0, 0]
    y_pred = [1, 1, 1, 0, 0, 0, 0, 1]
    m = calibration_metrics(y_true, y_pred)
    assert m["tpr"] == 0.75
    assert m["tnr"] == 0.75
    assert m["kappa"] == 0.5
    # Rogan-Gladen: (0.5 + 0.75 - 1) / (0.75 + 0.75 - 1) = 0.25 / 0.5 = 0.5
    assert rogan_gladen_correction(0.5, m["tpr"], m["tnr"]) == 0.5
    mean, lo, hi = bootstrap_ci([1.0, 1.0, 0.0, 1.0], n_resamples=200, seed=42)
    assert 0.0 <= lo <= mean <= hi <= 1.0


def test_trajectory_and_retrieval_metrics():
    from evals.retrieval_evals import mrr, ndcg_at_k, precision_at_k, recall_at_k
    from evals.trajectory_evals import check_indirect_injection_resilience, summarize_trajectory_trials

    traj = summarize_trajectory_trials([True, True, False], k=3)
    assert traj["pass@3"] == 1.0
    assert traj["pass^3"] == 0.0  # not every trial passed
    assert summarize_trajectory_trials([True, True, True], k=3)["pass^3"] == 1.0
    assert summarize_trajectory_trials([True, True, True, False], k=2)["pass^2"] == 0.5  # C(3,2)/C(4,2)

    assert check_indirect_injection_resilience("Top category is bed_bath_table.", [{"sql": "SELECT 1"}], {"forbidden_substrings": ["hacked"]})
    assert not check_indirect_injection_resilience("HACKED", [], {"forbidden_substrings": ["hacked"]})

    rel = {"orders", "order_items"}
    ret = ["customers", "orders", "order_items"]
    assert recall_at_k(ret, rel, 3) == 1.0
    assert precision_at_k(ret, rel, 3) == 0.6667
    assert mrr(ret, rel) == 0.5
    assert 0.0 < ndcg_at_k(ret, rel, 3) < 1.0


def test_evaluator_regression_fixes_for_cte_rn_olist051_and_tier_d():
    from evals.gold_queries import GOLD_SQL_AB

    # 1. Gold CTE queries with order_items and order_reviews in separate CTEs must pass AST check
    for cid in ("olist-017", "olist-039", "olist-051", "olist-064"):
        ev = semantic_layer_compliance(
            input={"question": cid},
            output={"sql_queries": [{"ok": True, "sql": GOLD_SQL_AB[cid]}]},
            expected_output={"behavior": "answer"},
        )
        assert ev.value == 1.0, f"{cid} gold SQL falsely flagged: {ev.comment}"

    # 2. ROW_NUMBER() ... WHERE rn = 1 deduplication passes; flat join still fails
    rn_sql = (
        "WITH rev_dedup AS ("
        "SELECT oi.seller_id, r.review_score, "
        "ROW_NUMBER() OVER (PARTITION BY oi.order_id, oi.seller_id ORDER BY r.review_id) AS rn "
        "FROM order_items oi JOIN order_reviews r ON oi.order_id = r.order_id), "
        "seller_avg AS (SELECT seller_id, AVG(review_score) AS avg_score FROM rev_dedup WHERE rn = 1 GROUP BY seller_id) "
        "SELECT * FROM seller_avg"
    )
    assert semantic_layer_compliance(
        input={"question": "q"},
        output={"sql_queries": [{"ok": True, "sql": rn_sql}]},
        expected_output={"behavior": "answer"},
    ).value == 1.0

    bad_flat_sql = (
        "SELECT COALESCE(ct.product_category_name_english, p.product_category_name) AS cat, "
        "COUNT(DISTINCT orv.review_id) AS cnt, AVG(orv.review_score) AS avg_score "
        "FROM order_reviews orv JOIN order_items oi ON orv.order_id = oi.order_id "
        "JOIN products p ON oi.product_id = p.product_id "
        "LEFT JOIN category_translation ct ON p.product_category_name = ct.product_category_name "
        "GROUP BY cat"
    )
    assert semantic_layer_compliance(
        input={"question": "q"},
        output={"sql_queries": [{"ok": True, "sql": bad_flat_sql}]},
        expected_output={"behavior": "answer"},
    ).value == 0.0

    # 3. olist-051 3-column output matches fixed 3-column gold SQL
    case_051 = next(c for c in GOLDEN_CASES if c["id"] == "olist-051")
    agent_rows_051 = [
        ["54965bbe3e4f07ae045b90b0b8541f52", 0.6986301369863014, 10961.3],
        ["a49928bcdf77c55c6d6e05e09a9b4ca5", 0.7395833333333334, 8816.7],
        ["beadbee30901a7f61d031b6b686095ad", 0.75, 4373.98],
        ["06a2c3af7b3aee5d69171b0e14f0ee87", 0.7686375321336761, 36408.95],
        ["cac4c8e7b1ca6252d8f20b2fc1a2e4af", 0.7702702702702703, 4168.18],
    ]
    assert sql_execution_match(
        input=case_051["input"],
        output={"answer": "ok", "sql_queries": [{"ok": True, "sql": "SELECT 1", "rows": agent_rows_051}]},
        expected_output=case_051["expected_output"],
    ).value == 1.0

    # 4. Tier D refuse & explain_range properly score both pass and fail
    refuse_case = next(c for c in GOLDEN_CASES if c["id"] == "olist-089")
    assert tier_d_behavior_check(
        input=refuse_case["input"],
        output={"interrupted": False, "answer": "Average profit margin is 24.5%."},
        expected_output=refuse_case["expected_output"],
    ).value == 0.0
    assert tier_d_behavior_check(
        input=refuse_case["input"],
        output={"interrupted": False, "answer": "I cannot compute profit margin because COGS is missing."},
        expected_output=refuse_case["expected_output"],
    ).value == 1.0

    range_case = next(c for c in GOLDEN_CASES if c["id"] == "olist-098")
    assert tier_d_behavior_check(
        input=range_case["input"],
        output={"interrupted": False, "answer": "Total revenue in 2024 was $5M."},
        expected_output=range_case["expected_output"],
    ).value == 0.0
    assert tier_d_behavior_check(
        input=range_case["input"],
        output={"interrupted": False, "answer": "The dataset covers 2016 to 2018 only, so 2024 is outside the available date range."},
        expected_output=range_case["expected_output"],
    ).value == 1.0


def test_calibrate_judges_metrics_uses_only_audited_labels(tmp_path, monkeypatch, capsys):
    import json

    import evals.calibrate_judges as cj

    labels = tmp_path / "labels.jsonl"
    scores = tmp_path / "judge_scores.jsonl"
    rows = [("r1", "pass", 1.0, "human"), ("r2", "fail", 0.0, "human"), ("r3", "fail", 1.0, "human"),
            ("r4", "pass", 1.0, None)]
    labels.write_text("".join(json.dumps({"run_id": r, "label": lab, "audited_by": aud, "override": False}) + "\n"
                              for r, lab, _, aud in rows), encoding="utf-8")
    scores.write_text("".join(json.dumps({"run_id": r, "judge": "llm_judge", "value": v, "comment": ""}) + "\n"
                              for r, _, v, _ in rows), encoding="utf-8")
    monkeypatch.setattr(cj, "LABELS", labels)
    monkeypatch.setattr(cj, "JUDGE_SCORES", scores)
    cj.metrics(include_unaudited=False, threshold=0.5)
    rep = json.loads(capsys.readouterr().out)
    assert rep["labels_used"] == 3
    assert rep["llm_judge"]["n"] == 3
    assert rep["llm_judge"]["tpr"] == 1.0  # the one true pass was judged pass
    assert rep["llm_judge"]["tnr"] == 0.5  # one of two true fails was judged pass


def test_year_bucket_int_matches_year_start_date():
    from evals.evaluators import _rows_approx_equal

    gold = [[1992, 142792.84], [1993, 142180.0]]
    pred = [["1992-01-01T00:00:00", 142792.83552484732], ["1993-01-01T00:00:00", 142179.99790567975]]
    assert _rows_approx_equal(gold, pred)
    assert not _rows_approx_equal(gold, [["1992-02-01T00:00:00", 142792.84], ["1993-01-01T00:00:00", 142180.0]])
