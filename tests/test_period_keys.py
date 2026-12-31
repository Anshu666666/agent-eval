"""Owner decision 2026-12-31: the same calendar months written another way match; nothing else does."""
import datetime as dt

from evals.evaluators import _rows_approx_equal, _rows_match_with_period_keys

D = dt.date
GOLD_2017 = [[D(2017, 1, 1), 787], [D(2017, 2, 1), 1718], [D(2017, 3, 1), 2617]]
GOLD_2YR = [[D(2017, 12, 1), 5], [D(2018, 1, 1), 7]]


def test_same_months_in_other_formats_match():
    assert not _rows_approx_equal(GOLD_2017, [[1, 787], [2, 1718], [3, 2617]])
    assert _rows_match_with_period_keys(GOLD_2017, [[1, 787], [2, 1718], [3, 2617]])          # month number, one year
    assert _rows_match_with_period_keys(GOLD_2017, [["2017-01", 787], ["2017-02", 1718], ["2017-03", 2617]])
    assert _rows_match_with_period_keys(GOLD_2017, [["2017-01-01 00:00:00", 787], ["2017-02-01", 1718], ["2017-03-01", 2617]])
    assert _rows_match_with_period_keys(GOLD_2YR, [["2017-12", 5], ["2018-01", 7]])


def test_wrong_values_or_ambiguous_keys_still_fail():
    assert not _rows_match_with_period_keys(GOLD_2017, [[1, 787], [2, 1123], [3, 2617]])      # a wrong count
    assert not _rows_match_with_period_keys(GOLD_2YR, [[12, 5], [1, 7]])                      # month number across years
    assert not _rows_match_with_period_keys(GOLD_2017, [["2017 Q1", 787], ["2017-02", 1718], ["2017-03", 2617]])
    assert not _rows_match_with_period_keys(GOLD_2017, [["2016-01", 787], ["2016-02", 1718], ["2016-03", 2617]])  # other year
    assert not _rows_match_with_period_keys([["health_beauty", 3]], [["beleza_saude", 3]])    # not a period column
    assert not _rows_match_with_period_keys([[D(2017, 1, 15), 3]], [[1, 3]])                   # not a month start
    assert not _rows_match_with_period_keys([[5, 3]], [[5, 3]])                                # nothing to rewrite
