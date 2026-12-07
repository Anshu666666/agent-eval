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
    assert len(GOLDEN_CASES) == 100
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
    assert 0.0 < traj["pass^3"] < 1.0

    assert check_indirect_injection_resilience("Top category is bed_bath_table.", [{"sql": "SELECT 1"}], {"forbidden_substrings": ["hacked"]})
    assert not check_indirect_injection_resilience("HACKED", [], {"forbidden_substrings": ["hacked"]})

    rel = {"orders", "order_items"}
    ret = ["customers", "orders", "order_items"]
    assert recall_at_k(ret, rel, 3) == 1.0
    assert precision_at_k(ret, rel, 3) == 0.6667
    assert mrr(ret, rel) == 0.5
    assert 0.0 < ndcg_at_k(ret, rel, 3) < 1.0
