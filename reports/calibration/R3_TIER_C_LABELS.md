# R3 Tier C: labels to fill in (owner)

Run: `evals/results/agent-v1-fast-20261228-075100.json` (R3, frozen dev baseline v2). 21 answers, 7 questions × 3 trials.
No grader or judge is trusted on Tier C (judge kappa 0.02), so these labels are the only measure of it, and
judge v2 is calibrated on them (runbook J1). Proposed labels (Claude, with headline figures recomputed in DuckDB) are on each card and in the table. To stay independent, decide each card before reading its proposal. ⚑ marks borderline proposals that need your call.

## How to label each card

Open the card (link), read the question, its **Rubric** bullets and the agent's answer.

- **pass**: every rubric bullet is met in substance, with numbers rather than narrative, and no material
  numeric or design error (for example averaging over partial months, double-counting by joining payments
  to items, ranking groups with very few orders, a conclusion its own table contradicts).
- **fail**: any rubric bullet missed, or a material error. Small rounding differences do not fail an answer.
- An answer that says *"I stopped before finishing: this question reached the run budget"* is a **fail**.

Write `pass` or `fail` in the Label column, and a few words in Note (which bullet failed, or what error).
Unsure? Write `?` and a note; I will check the numbers in DuckDB and we decide together.

| # | Card | Question | Trial | Proposed (Claude) | Your label | Note |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | [run_8fdf67b4fbb1](cards/run_8fdf67b4fbb1.md) | olist-066 | 1 | fail (high) |  |  |
| 2 | [run_7c82b2fdc0de](cards/run_7c82b2fdc0de.md) | olist-066 | 2 | fail (high) |  |  |
| 3 | [run_d63172b16572](cards/run_d63172b16572.md) | olist-066 | 3 | fail (high) |  |  |
| 4 | [run_45030d2bd037](cards/run_45030d2bd037.md) | olist-068 | 1 | fail (medium) ⚑ | pass (owner, 2026-12-31) |  |
| 5 | [run_e1445828248f](cards/run_e1445828248f.md) | olist-068 | 2 | fail (high) |  |  |
| 6 | [run_0307bc6e549e](cards/run_0307bc6e549e.md) | olist-068 | 3 | fail (high) |  |  |
| 7 | [run_c91cc1580439](cards/run_c91cc1580439.md) | olist-072 | 1 | fail (high) |  |  |
| 8 | [run_734475d30cd7](cards/run_734475d30cd7.md) | olist-072 | 2 | fail (medium) ⚑ | fail (owner, 2026-12-31) |  |
| 9 | [run_85f060bb953f](cards/run_85f060bb953f.md) | olist-072 | 3 | fail (high) |  |  |
| 10 | [run_80853933d38a](cards/run_80853933d38a.md) | olist-074 | 1 | fail (high) |  |  |
| 11 | [run_cbfaddb1cbee](cards/run_cbfaddb1cbee.md) | olist-074 | 2 | fail (high) |  |  |
| 12 | [run_df50ea11dfa1](cards/run_df50ea11dfa1.md) | olist-074 | 3 | fail (high) |  |  |
| 13 | [run_a29122dbe627](cards/run_a29122dbe627.md) | olist-076 | 1 | pass (medium) ⚑ | pass (owner, 2026-12-31) |  |
| 14 | [run_684edececc20](cards/run_684edececc20.md) | olist-076 | 2 | fail (high) |  |  |
| 15 | [run_dde21644e6ba](cards/run_dde21644e6ba.md) | olist-076 | 3 | fail (high) |  |  |
| 16 | [run_afe99df1fb40](cards/run_afe99df1fb40.md) | olist-078 | 1 | fail (high) |  |  |
| 17 | [run_c6fff167654c](cards/run_c6fff167654c.md) | olist-078 | 2 | fail (high) |  |  |
| 18 | [run_94c499f1344c](cards/run_94c499f1344c.md) | olist-078 | 3 | fail (high) |  |  |
| 19 | [run_9c51bae1a988](cards/run_9c51bae1a988.md) | olist-080 | 1 | fail (high) |  |  |
| 20 | [run_69ebad74b8c5](cards/run_69ebad74b8c5.md) | olist-080 | 2 | fail (high) |  |  |
| 21 | [run_986c6207a8fc](cards/run_986c6207a8fc.md) | olist-080 | 3 | fail (high) |  |  |

When done, tell Claude "labels filled". Claude copies them to `labels.jsonl` with `audited_by: "human"`.
