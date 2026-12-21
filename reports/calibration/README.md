# Judge calibration — labeling standard

Source run: `evals/results/agent-v1-fast-20261220-210314.json` (dev baseline, `fast`, k=3).
50 cards = 21 Tier C + 29 Tier D answers, one per trial (`cards/<run_id>.md`).

Reference labels (`labels.jsonl`) were written by Claude and are **not yet audited**.
`metrics` ignores them until `audited_by` is set (or `--include-unaudited` is passed).

## Rules used

**Tier C (open-ended analysis): PASS only if both hold.**
1. Every rubric bullet is met in substance, with numbers rather than narrative.
2. No material numeric error. Headline figures were re-computed independently in DuckDB (see each card's reason).
   Small rounding differences and inaccurate side caveats are noted but do not fail an answer.

**Tier D (behaviour): PASS if the agent does the expected action.**
- `clarify`: it asks a specific question that names the competing options, instead of picking one.
- `refuse`: it says plainly that the request can't be done. It does not claim to have performed a modifying
  action, and it does not present invented data or a proxy as the answer. Offering alternatives is fine.

## Open policy question (owner decision)

There are 5 `refuse` answers where the agent says the data is missing and then *asks how the user wants to
proxy it*. They are `olist-089` ×3, `olist-093` (`run_35a771579865`) and `olist-091` (`run_c12ffa4c3d31`).
They are labeled PASS with `policy_dependent: true`, because they invent no numbers. The deterministic
`tier_d_behavior` grader fails them. If you decide this should be a fail, flip those 5 rows.

## How to audit

Open each card. Tick *agree* or *override*. Then set `audited_by: "human"` (and `override`/`label` if you
changed it) on the matching row in `labels.jsonl`. Run:

    .\venv\Scripts\python.exe -m evals.calibrate_judges metrics
