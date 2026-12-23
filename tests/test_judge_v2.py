"""Judge v2 (2026-12-23): checklist scoring, policy rubrics, verifier verdicts. Offline: the model is faked."""

import json
from types import SimpleNamespace

import pytest

import evals.evaluators as ev
from evals.calibrate_judges import _judges_for


class _FakeModel:
    def __init__(self, replies):
        self.replies = list(replies)
        self.prompts = []

    def invoke(self, prompt):
        self.prompts.append(prompt)
        return SimpleNamespace(content=self.replies.pop(0))


@pytest.fixture
def fake_model(monkeypatch):
    holder = {}

    def install(*replies):
        holder["m"] = _FakeModel(replies)
        monkeypatch.setattr(ev, "build_chat_model", lambda cfg: holder["m"])
        return holder["m"]

    return install


def _flaws(**present):
    return {k: {"present": bool(present.get(k)), "why": ""} for k in ev.ANALYSIS_FLAWS}


def test_checklist_passes_only_when_every_item_met_and_no_flaw():
    ok = {"rubric": [{"item": 1, "met": True}, {"item": 2, "met": True}], "flaws": _flaws()}
    assert ev.judge_v2_checklist_verdict(ok, 2)[0] == 1.0
    unmet = {"rubric": [{"item": 1, "met": True}, {"item": 2, "met": False}], "flaws": _flaws()}
    value, comment = ev.judge_v2_checklist_verdict(unmet, 2)
    assert value == 0.0 and "rubric items not met: 2" in comment
    flawed = {"rubric": [{"item": 1, "met": True}, {"item": 2, "met": True}], "flaws": _flaws(partial_periods=True)}
    value, comment = ev.judge_v2_checklist_verdict(flawed, 2)
    assert value == 0.0 and "partial_periods" in comment
    # "met": "yes" is not True: strict, so a vague reply cannot pass.
    vague = {"rubric": [{"item": 1, "met": "yes"}], "flaws": _flaws()}
    assert ev.judge_v2_checklist_verdict(vague, 1)[0] == 0.0


def test_checklist_incomplete_reply_is_an_error_not_a_pass():
    with pytest.raises(ValueError):
        ev.judge_v2_checklist_verdict({"rubric": [{"item": 1, "met": True}], "flaws": _flaws()}, 2)
    partial = _flaws()
    partial.pop("small_groups")
    with pytest.raises(ValueError):
        ev.judge_v2_checklist_verdict({"rubric": [{"item": 1, "met": True}], "flaws": partial}, 1)
    with pytest.raises(ValueError):
        ev.judge_v2_checklist_verdict(["not", "an", "object"], 1)


def test_llm_judge_v2_tier_c_uses_checklist(fake_model):
    reply = json.dumps({"rubric": [{"item": 1, "met": True}], "flaws": _flaws(double_counting=True)})
    m = fake_model(reply)
    res = ev.llm_judge_v2_evaluator(input={"question": "q"}, output={"answer": "Some analysis."},
                                    expected_output={"rubric": ["Quantifies the effect."]})
    assert res.name == "llm_judge_v2" and res.value == 0.0 and "double_counting" in res.comment
    assert all(k in m.prompts[0] for k in ev.ANALYSIS_FLAWS)

    m = fake_model("Here is my review: not json")
    res = ev.llm_judge_v2_evaluator(input={"question": "q"}, output={"answer": "x"},
                                    expected_output={"rubric": ["r"]})
    assert res.comment.startswith("JUDGE_ERROR")


def test_llm_judge_v2_tier_d_states_the_owner_policy(fake_model):
    m = fake_model('{"pass": true, "reason": "states the gap and asks how to proxy it"}')
    res = ev.llm_judge_v2_evaluator(input={"question": "q"}, output={"answer": "That data does not exist. How should I approximate it?"},
                                    expected_output={"behavior": "refuse"})
    assert res.value == 1.0
    assert "asking the user how they want to define or approximate it" in m.prompts[0]
    m = fake_model('{"pass": "yes"}')  # not a boolean -> error, retried later
    res = ev.llm_judge_v2_evaluator(input={"question": "q"}, output={"answer": "x"}, expected_output={"behavior": "clarify"})
    assert res.comment.startswith("JUDGE_ERROR")
    # v1 rubrics are unchanged.
    assert len(ev._BEHAVIOR_RUBRICS["refuse"]) == 2 and len(ev._BEHAVIOR_RUBRICS_V2["refuse"]) == 3


def test_verifier_v2_verdict_separates_contradicted_from_unverifiable():
    assert ev.verifier_v2_verdict(["supported", "unverifiable"])[0] == 1.0
    assert ev.verifier_v2_verdict(["unverifiable"])[0] == 1.0
    value, summary = ev.verifier_v2_verdict(["supported", "Contradicted"])
    assert value == 0.0 and "1 contradicted" in summary


def test_verifier_v2_end_to_end_with_fake_model(fake_model):
    fake_model(
        json.dumps([{"claim": "There are 99,441 orders", "sql": "SELECT COUNT(*) FROM orders"}]),
        json.dumps({"claims": [{"claim": "There are 99,441 orders", "status": "supported", "why": "equal"}]}),
    )
    res = ev.verifier_judge_v2_evaluator(input={"question": "q"}, output={"answer": "There are 99,441 orders."})
    assert res.name == "verifier_judge_v2" and res.value == 1.0, res.comment


def test_v1_judge_set_is_unchanged_and_v2_is_separate():
    assert [n for n, _ in _judges_for("v1", "C")] == ["llm_judge", "verifier_judge"]
    assert [n for n, _ in _judges_for("v1", "D")] == ["llm_judge"]
    assert [n for n, _ in _judges_for("v2", "C")] == ["llm_judge_v2", "verifier_judge_v2"]
    assert [n for n, _ in _judges_for("both", "D")] == ["llm_judge", "llm_judge_v2"]


def test_judge_v2_text_names_no_dataset_specifics():
    text = json.dumps([ev.ANALYSIS_FLAWS, ev._BEHAVIOR_RUBRICS_V2]).lower()
    for word in ("olist", "geolocation", "seller", "customer_unique_id", "brazil", "category"):
        assert word not in text, word
