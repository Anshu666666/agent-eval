"""Offline re-grading must see the rows the live grader saw, not the stored prefix."""
from evals.analyze_results import restore_capped_rows


def _fake_execute(sql):
    assert sql == "SELECT x FROM t"
    return [[i] for i in range(300)]


def test_capped_rows_are_restored_up_to_row_count():
    q = {"sql": "SELECT x FROM t", "ok": True, "rows": [[0], [1]], "row_count": 200, "rows_capped": True}
    out = restore_capped_rows([q], execute=_fake_execute)
    assert len(out[0]["rows"]) == 200 and out[0]["rows"][199] == [199]
    assert q["rows"] == [[0], [1]]  # input not mutated


def test_uncapped_failed_or_complete_queries_are_left_alone():
    calls = []
    ex = lambda sql: calls.append(sql) or [[1]]
    qs = [
        {"sql": "SELECT 1", "ok": True, "rows": [[1]], "row_count": 1, "rows_capped": False},
        {"sql": "SELECT bad", "ok": False, "rows": [], "row_count": 0, "rows_capped": True},
        {"sql": "SELECT 2", "ok": True, "rows": [[2]] * 5, "row_count": 5, "rows_capped": True},
    ]
    assert restore_capped_rows(qs, execute=ex) == qs
    assert calls == []


def test_execution_error_keeps_the_prefix():
    def boom(sql):
        raise RuntimeError("db gone")
    q = {"sql": "SELECT x FROM t", "ok": True, "rows": [[0]], "row_count": 200, "rows_capped": True}
    assert restore_capped_rows([q], execute=boom)[0]["rows"] == [[0]]
