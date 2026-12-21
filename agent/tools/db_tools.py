"""Read-only DuckDB tools and chart specification tool for agent-v1."""

from __future__ import annotations

import csv
import io
import json
import re
import time
import uuid
from typing import Any

import duckdb
from deepagents.backends.state import StateBackend
from langchain.tools import tool

from agent.config import AgentConfig
from agent.guardrails import validate_read_only_sql

_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def _serialize_val(v: Any) -> Any:
    if hasattr(v, "isoformat"):
        return v.isoformat()
    if isinstance(v, (int, float, str, bool)) or v is None:
        return v
    return str(v)


def make_db_tools(config: AgentConfig) -> dict[str, Any]:
    """Create read-only DuckDB tools bound to the given AgentConfig."""

    def _connect_ro() -> duckdb.DuckDBPyConnection:
        return duckdb.connect(str(config.db_path), read_only=True)

    @tool
    def describe_schema(table_names: list[str] | str | None = None) -> str:
        """Return table schemas, column types, and row counts for tables in the DuckDB database.
        Omit `table_names` (or pass []) to list all tables with row counts and column names."""
        if isinstance(table_names, str):
            cleaned = table_names.strip()
            if cleaned.lower() in {"", "none", "null", "all"}:
                parsed_names: list[str] | None = None
            else:
                parsed_names = [t.strip() for t in cleaned.split(",") if t.strip()]
        else:
            parsed_names = table_names
        con = _connect_ro()
        try:
            all_tables = [r[0] for r in con.execute("SHOW TABLES").fetchall()]
            targets = all_tables if not parsed_names else [t for t in parsed_names if t in all_tables]
            if not targets:
                return json.dumps({"error": f"No matching tables. Available: {all_tables}"})

            result: dict[str, Any] = {}
            for tbl in targets:
                cnt = con.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
                cols = con.execute(f"DESCRIBE {tbl}").fetchall()
                result[tbl] = {
                    "row_count": cnt,
                    "columns": [{"name": c[0], "type": c[1]} for c in cols],
                }
            return json.dumps(result, indent=2)
        finally:
            con.close()

    @tool
    def profile_column(table: str, column: str, limit: int = 10) -> str:
        """Return distinct sample values, null count, and min/max for a column in a DuckDB table."""
        if not _IDENT_RE.match(table) or not _IDENT_RE.match(column):
            return json.dumps({"error": "Invalid table or column identifier."})
        limit = max(1, min(int(limit), 25))
        con = _connect_ro()
        try:
            all_tables = {r[0] for r in con.execute("SHOW TABLES").fetchall()}
            if table not in all_tables:
                return json.dumps({"error": f"Unknown table '{table}'."})

            stats = con.execute(
                f"SELECT COUNT(*), COUNT({column}), COUNT(DISTINCT {column}), "
                f"MIN({column}), MAX({column}) FROM {table}"
            ).fetchone()
            top_vals = con.execute(
                f"SELECT {column} AS val, COUNT(*) AS cnt FROM {table} "
                f"GROUP BY {column} ORDER BY cnt DESC LIMIT ?",
                [limit],
            ).fetchall()
            return json.dumps(
                {
                    "table": table,
                    "column": column,
                    "total_rows": stats[0],
                    "non_null_rows": stats[1],
                    "null_rows": stats[0] - stats[1],
                    "distinct_count": stats[2],
                    "min": _serialize_val(stats[3]),
                    "max": _serialize_val(stats[4]),
                    "top_values": [
                        {"value": _serialize_val(r[0]), "count": r[1]} for r in top_vals
                    ],
                },
                indent=2,
            )
        except Exception as exc:
            return json.dumps({"error": str(exc)})
        finally:
            con.close()

    @tool
    def explain_sql(sql: str) -> str:
        """Run EXPLAIN on a read-only SELECT query to inspect the query plan before execution."""
        ok, msg = validate_read_only_sql(sql)
        if not ok:
            return json.dumps({"valid": False, "error": msg})
        con = _connect_ro()
        try:
            plan_rows = con.execute(f"EXPLAIN {sql}").fetchall()
            plan_text = "\n".join(str(r[1] if len(r) > 1 else r[0]) for r in plan_rows)
            return json.dumps({"valid": True, "plan": plan_text})
        except Exception as exc:
            return json.dumps({"valid": False, "error": str(exc)})
        finally:
            con.close()

    @tool
    def run_sql(sql: str, table_name: str = "query_result") -> str:
        """Execute a read-only SELECT query against the connected DuckDB database.
        Provide a short snake_case `table_name` (e.g. 'monthly_revenue', 'top_sellers')
        so the table can be referenced and categorized as a Thought or Result table.
        Enforces read-only AST validation, caps returned rows, and writes a CSV copy
        into the thread virtual filesystem (/results/<table_name>_<id>.csv)."""
        import re
        slug = re.sub(r"[^a-z0-9_]+", "_", (table_name or "query_result").strip().lower()).strip("_")
        if not slug:
            slug = "query_result"
        ok, msg = validate_read_only_sql(sql)
        if not ok:
            return json.dumps({"ok": False, "table_name": slug, "sql": sql, "error": msg})

        con = _connect_ro()
        t0 = time.perf_counter()
        try:
            cur = con.execute(sql)
            columns = [desc[0] for desc in cur.description] if cur.description else []
            fetched = cur.fetchmany(config.max_sql_rows + 1)
            truncated = len(fetched) > config.max_sql_rows
            rows = fetched[: config.max_sql_rows]
            serialized_rows = [[_serialize_val(v) for v in row] for row in rows]
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)

            csv_buf = io.StringIO()
            writer = csv.writer(csv_buf)
            if columns:
                writer.writerow(columns)
            for srow in serialized_rows:
                writer.writerow(srow)
            csv_text = csv_buf.getvalue()

            csv_path: str | None = None
            candidate_path = f"/results/{slug}_{uuid.uuid4().hex[:8]}.csv"
            try:
                write_res = StateBackend().write(candidate_path, csv_text)
                if not getattr(write_res, "error", None):
                    csv_path = candidate_path
            except RuntimeError:
                # Direct unit-test invocations run outside a LangGraph graph context.
                csv_path = None

            payload: dict[str, Any] = {
                "ok": True,
                "table_name": slug,
                "sql": sql,
                "columns": columns,
                "rows": serialized_rows,
                "row_count": len(serialized_rows),
                "truncated": truncated,
                "elapsed_ms": elapsed_ms,
            }
            if csv_path:
                payload["csv_path"] = csv_path
            return json.dumps(payload)
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
            err_payload: dict[str, Any] = {
                "ok": False,
                "table_name": slug,
                "sql": sql,
                "error": str(exc),
                "elapsed_ms": elapsed_ms,
            }
            err_text = str(exc)
            if "Catalog Error" in err_text and "does not exist" in err_text:
                # Models often treat an earlier run_sql `table_name` label as a real table
                # and re-query it (3-6 wasted calls per run in traces). Say so explicitly.
                err_payload["hint"] = (
                    "That name is not a database table. The `table_name` argument of run_sql is "
                    "only a CSV label; earlier results were already returned to you in full. "
                    "Do not query labels — query the base tables from your attached schemas, "
                    "or finish your answer with the rows you already have."
                )
            return json.dumps(err_payload)
        finally:
            con.close()

    return {
        "describe_schema": describe_schema,
        "profile_column": profile_column,
        "explain_sql": explain_sql,
        "run_sql": run_sql,
    }
