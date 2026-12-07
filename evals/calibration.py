"""Judge calibration statistics: confusion matrix, TPR/TNR, Cohen's kappa, Rogan-Gladen, bootstrap CIs."""

from __future__ import annotations

import random
from typing import Sequence


def confusion_counts(y_true: Sequence[bool | int], y_pred: Sequence[bool | int]) -> dict[str, int]:
    """Compute TP, FP, TN, FN from binary ground-truth and judge predictions."""
    if len(y_true) != len(y_pred):
        raise ValueError("y_true and y_pred must have the same length.")
    tp = fp = tn = fn = 0
    for t, p in zip(y_true, y_pred):
        tb, pb = bool(t), bool(p)
        if tb and pb:
            tp += 1
        elif not tb and pb:
            fp += 1
        elif not tb and not pb:
            tn += 1
        else:
            fn += 1
    return {"tp": tp, "fp": fp, "tn": tn, "fn": fn}


def calibration_metrics(y_true: Sequence[bool | int], y_pred: Sequence[bool | int]) -> dict[str, float]:
    """Compute TPR, TNR, precision, recall, accuracy, and Cohen's kappa."""
    c = confusion_counts(y_true, y_pred)
    tp, fp, tn, fn = c["tp"], c["fp"], c["tn"], c["fn"]
    n = tp + fp + tn + fn
    if n == 0:
        return {"tpr": 0.0, "tnr": 0.0, "precision": 0.0, "recall": 0.0, "accuracy": 0.0, "kappa": 0.0}

    tpr = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    tnr = tn / (tn + fp) if (tn + fp) > 0 else 0.0
    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    accuracy = (tp + tn) / n

    p_yes_true = (tp + fn) / n
    p_yes_pred = (tp + fp) / n
    p_e = p_yes_true * p_yes_pred + (1.0 - p_yes_true) * (1.0 - p_yes_pred)
    kappa = (accuracy - p_e) / (1.0 - p_e) if (1.0 - p_e) > 1e-12 else 0.0

    return {
        "tpr": round(tpr, 4),
        "tnr": round(tnr, 4),
        "precision": round(precision, 4),
        "recall": round(tpr, 4),
        "accuracy": round(accuracy, 4),
        "kappa": round(kappa, 4),
    }


def rogan_gladen_correction(p_obs: float, tpr: float, tnr: float) -> float:
    """Apply Rogan-Gladen prevalence correction: (p_obs + tnr - 1) / (tpr + tnr - 1), clamped to [0, 1]."""
    denom = tpr + tnr - 1.0
    if abs(denom) < 1e-9:
        return max(0.0, min(1.0, p_obs))
    corrected = (p_obs + tnr - 1.0) / denom
    return round(max(0.0, min(1.0, corrected)), 4)


def bootstrap_ci(
    values: Sequence[float | int | bool],
    *,
    n_resamples: int = 1000,
    alpha: float = 0.05,
    seed: int = 42,
) -> tuple[float, float, float]:
    """Return (mean, lower_ci, upper_ci) via percentile bootstrap."""
    nums = [float(v) for v in values]
    if not nums:
        return (0.0, 0.0, 0.0)
    rng = random.Random(seed)
    n = len(nums)
    means: list[float] = []
    for _ in range(n_resamples):
        sample = [nums[rng.randrange(n)] for _ in range(n)]
        means.append(sum(sample) / n)
    means.sort()
    lo_idx = max(0, int((alpha / 2.0) * n_resamples))
    hi_idx = min(n_resamples - 1, int((1.0 - alpha / 2.0) * n_resamples))
    return (round(sum(nums) / n, 4), round(means[lo_idx], 4), round(means[hi_idx], 4))
