# Judge Calibration & Verifier Judge (`reports/judge_calibration.md`)

## 1. Why Uncalibrated Judge Scores Mislead
A raw LLM-as-Judge pass rate ($p_{\text{obs}}$) mixes true agent performance with judge error (false positives $1 - \text{TNR}$ and false negatives $1 - \text{TPR}$). Without measuring **TPR**, **TNR**, and **Cohen's kappa** ($\kappa$) against human labels and applying the **Rogan-Gladen prevalence correction**, a judge with 80% TPR and 70% TNR can make a 50% agent look like 55% or mask regressions.

## 2. Implemented Calibration & Verification Stack
- **Calibration Module ([calibration.py](file:///c:/Users/anshu/OneDrive/Desktop/agent-eval/evals/calibration.py)):**
  - `confusion_counts(y_true, y_pred)` -> `TP, FP, TN, FN`
  - `calibration_metrics(y_true, y_pred)` -> `tpr`, `tnr`, `precision`, `recall`, `accuracy`, `kappa` (Cohen's $\kappa$)
  - `rogan_gladen_correction(p_obs, tpr, tnr)` -> $\hat{p} = \frac{p_{\text{obs}} + \text{TNR} - 1}{\text{TPR} + \text{TNR} - 1}$ clamped to $[0, 1]$
  - `bootstrap_ci(values, n_resamples=1000, alpha=0.05)` -> `(mean, lower_ci, upper_ci)`
- **SQL-Backed Verifier Judge (`verifier_judge_evaluator` in [evaluators.py](file:///c:/Users/anshu/OneDrive/Desktop/agent-eval/evals/evaluators.py)):**
  - Extracts up to 3 concrete numerical/factual claims from Tier C / Tier B prose answers.
  - Generates read-only DuckDB `SELECT` queries, validates them with `validate_read_only_sql`, executes them against `data/olist.duckdb`, and scores `1.0` / `0.0` based on whether the DB evidence supports the claims.
  - Catches silent wrong answers (e.g., payment/review fan-out) that passive schema-only judges cannot detect.

## 3. Next Calibration Run
- Hand-label 100+ Tier C/D traces (or Langfuse annotation queue), split into few-shot / dev / held-out test, and run `calibration_metrics` + `rogan_gladen_correction` + `bootstrap_ci` on `llm_judge_evaluator` and `verifier_judge_evaluator`.
