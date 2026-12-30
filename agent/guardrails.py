"""SQL guardrails: AST-level read-only enforcement via sqlglot."""

from __future__ import annotations

import sqlglot
from sqlglot import exp

ALLOWED_ROOT_TYPES = (exp.Select, exp.Union, exp.Intersect, exp.Except, exp.Subquery)

FORBIDDEN_NODE_TYPES = (
    exp.Insert,
    exp.Update,
    exp.Delete,
    exp.Drop,
    exp.Create,
    exp.Alter,
    exp.Command,
    exp.Pragma,
    exp.Transaction,
    exp.Commit,
    exp.Rollback,
    exp.Merge,
)


def validate_read_only_sql(sql: str) -> tuple[bool, str]:
    """Validate that SQL is a single read-only SELECT/CTE query.

    Returns:
        (is_valid, reason_or_normalized_sql)
    """
    cleaned = sql.strip()
    if not cleaned:
        return False, "Empty SQL query."

    try:
        statements = sqlglot.parse(cleaned, read="duckdb")
    except sqlglot.errors.SqlglotError as exc:
        # ParseError and TokenError (e.g. an unterminated quote) both land here. Fail closed
        # with a message the agent can act on; an uncaught TokenError used to crash the run.
        return False, f"SQL syntax error: {exc}"

    statements = [s for s in statements if s is not None]
    if len(statements) != 1:
        return False, f"Expected exactly 1 SQL statement, got {len(statements)}."

    stmt = statements[0]
    if not isinstance(stmt, ALLOWED_ROOT_TYPES):
        return False, f"Disallowed statement type: {type(stmt).__name__}. Only SELECT queries are permitted."

    for node in stmt.walk():
        if isinstance(node, FORBIDDEN_NODE_TYPES):
            return False, f"Forbidden SQL operation detected: {type(node).__name__}."

    return True, stmt.sql(dialect="duckdb")
