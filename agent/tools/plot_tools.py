"""Safe AST-validated Plotly chart generation tool returning interactive HTML."""

from __future__ import annotations

import ast
import io
import json
import math
import os
import statistics
import uuid
from pathlib import Path
from typing import Any

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from deepagents.backends.state import StateBackend
from deepagents.backends.utils import file_data_to_string
from langchain.tools import tool
from plotly.subplots import make_subplots

from agent.config import AgentConfig

_ALLOWED_IMPORTS = {
    "plotly",
    "plotly.express",
    "plotly.graph_objects",
    "plotly.subplots",
    "pandas",
    "math",
    "statistics",
    "json",
}

_FORBIDDEN_NAMES = {
    "open",
    "exec",
    "eval",
    "compile",
    "__import__",
    "globals",
    "locals",
    "vars",
    "dir",
    "getattr",
    "setattr",
    "delattr",
    "input",
    "breakpoint",
    "exit",
    "quit",
    "os",
    "sys",
    "subprocess",
    "pathlib",
    "shutil",
    "socket",
}


def validate_plotly_code(code: str) -> tuple[bool, str]:
    """Ensure Plotly script only uses safe plotting/data constructs (no I/O, OS, or arbitrary imports)."""
    cleaned = code.strip()
    if not cleaned:
        return False, "Empty Python code."
    try:
        tree = ast.parse(cleaned)
    except SyntaxError as exc:
        return False, f"Python syntax error: {exc}"

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name not in _ALLOWED_IMPORTS:
                    return False, f"Forbidden import: {alias.name}"
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            if mod not in _ALLOWED_IMPORTS:
                return False, f"Forbidden import from: {mod}"
        elif isinstance(node, ast.Name) and node.id in _FORBIDDEN_NAMES:
            return False, f"Forbidden identifier: {node.id}"
        elif isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            return False, f"Forbidden dunder attribute: {node.attr}"

    return True, cleaned


def make_plot_tools(config: AgentConfig) -> dict[str, Any]:
    """Create Plotly HTML generation tool bound to AgentConfig."""
    plotly_js_url = os.getenv(
        "PLOTLY_JS_URL", "http://localhost:8000/api/assets/plotly.min.js"
    )
    plots_dir = config.traces_dir / "plots"

    @tool
    def create_plotly_chart(
        python_code: str,
        title: str = "Interactive Chart",
        csv_path: str | None = None,
    ) -> str:
        """Execute validated Python Plotly code to build an interactive HTML chart.
        Pass `csv_path` (e.g. '/results/sql_xxxxxxxx.csv' from run_sql) to auto-load
        that CSV into `df` (pandas DataFrame), or call `read_csv(path)` inside code.
        Pre-loaded symbols: px, go, make_subplots, pd, json, math, statistics,
        read_csv, VFS_FILES, and `df` (when csv_path is given).
        The script MUST assign a plotly.graph_objects.Figure to `fig`."""
        ok, msg = validate_plotly_code(python_code)
        if not ok:
            return json.dumps({"ok": False, "error": msg})

        vfs_files: dict[str, str] = {}
        latest_csv_path: str | None = None
        try:
            raw_files = StateBackend()._read_files()
            vfs_files = {
                path: file_data_to_string(fd)
                for path, fd in raw_files.items()
                if fd is not None
            }
            csv_items = [
                (fd.get("modified_at", ""), path)
                for path, fd in raw_files.items()
                if fd is not None and path.startswith("/results/") and path.endswith(".csv")
            ]
            if csv_items:
                csv_items.sort()
                latest_csv_path = csv_items[-1][1]
        except RuntimeError:
            vfs_files = {}

        def _read_csv(path: str) -> pd.DataFrame:
            norm = path if path.startswith("/") else f"/{path}"
            text = vfs_files.get(norm)
            if text is None:
                avail = sorted(k for k in vfs_files if k.endswith(".csv"))
                raise FileNotFoundError(
                    f"CSV '{norm}' not found in thread virtual filesystem. Available CSVs: {avail}"
                )
            return pd.read_csv(io.StringIO(text))

        def _latest_csv() -> pd.DataFrame:
            if not latest_csv_path:
                avail = sorted(k for k in vfs_files if k.endswith(".csv"))
                raise FileNotFoundError(
                    f"No SQL result CSVs found in thread virtual filesystem. Available: {avail}"
                )
            return _read_csv(latest_csv_path)

        preloaded_df: pd.DataFrame | None = None
        cleaned_csv_path = (
            None
            if csv_path is None or str(csv_path).strip().lower() in {"", "none", "null"}
            else str(csv_path).strip()
        )
        if cleaned_csv_path:
            try:
                preloaded_df = _read_csv(cleaned_csv_path)
            except Exception as exc:
                return json.dumps({"ok": False, "error": str(exc)})

        class _VfsPandasProxy:
            """Thread-safe sandbox proxy for pandas where pd.read_csv reads from thread VFS."""

            def read_csv(self, filepath_or_buffer: Any, *args: Any, **kwargs: Any) -> pd.DataFrame:
                if isinstance(filepath_or_buffer, str):
                    norm = filepath_or_buffer if filepath_or_buffer.startswith("/") else f"/{filepath_or_buffer}"
                    if norm in vfs_files:
                        return pd.read_csv(io.StringIO(vfs_files[norm]), *args, **kwargs)
                    avail = sorted(k for k in vfs_files if k.endswith(".csv"))
                    raise FileNotFoundError(
                        f"CSV '{filepath_or_buffer}' not found in thread VFS. Available CSVs: {avail}"
                    )
                return pd.read_csv(filepath_or_buffer, *args, **kwargs)

            def __getattr__(self, name: str) -> Any:
                return getattr(pd, name)

        safe_pd = _VfsPandasProxy()

        def _safe_import(
            name: str,
            globals_dict: Any = None,
            locals_dict: Any = None,
            fromlist: Any = (),
            level: int = 0,
        ) -> Any:
            if name not in _ALLOWED_IMPORTS:
                raise ImportError(f"Import '{name}' is not permitted in Plotly sandbox.")
            if name == "pandas":
                return safe_pd
            return __import__(name, globals_dict, locals_dict, fromlist, level)

        safe_builtins = {
            "__import__": _safe_import,
            "abs": abs,
            "all": all,
            "any": any,
            "bool": bool,
            "dict": dict,
            "enumerate": enumerate,
            "float": float,
            "int": int,
            "len": len,
            "list": list,
            "max": max,
            "min": min,
            "pow": pow,
            "range": range,
            "round": round,
            "set": set,
            "sorted": sorted,
            "str": str,
            "sum": sum,
            "tuple": tuple,
            "zip": zip,
            "True": True,
            "False": False,
            "None": None,
        }
        env: dict[str, Any] = {
            "__builtins__": safe_builtins,
            "px": px,
            "go": go,
            "make_subplots": make_subplots,
            "pd": safe_pd,
            "json": json,
            "math": math,
            "statistics": statistics,
            "read_csv": _read_csv,
            "latest_csv": _latest_csv,
            "LATEST_CSV_PATH": latest_csv_path,
            "VFS_FILES": vfs_files,
        }
        if preloaded_df is not None:
            env["df"] = preloaded_df
        try:
            exec(compile(msg, "<plotly_chart>", "exec"), env, env)  # noqa: S102
        except Exception as exc:
            return json.dumps({"ok": False, "error": f"Plotly execution error: {exc}"})

        fig = env.get("fig")
        if not isinstance(fig, go.Figure):
            return json.dumps(
                {"ok": False, "error": "Code must assign a plotly.graph_objects.Figure to `fig`."}
            )

        fig.update_layout(
            template="plotly_dark",
            paper_bgcolor="#0b0f19",
            plot_bgcolor="#111827",
            font={"family": "Plus Jakarta Sans, system-ui, sans-serif", "color": "#e2e8f0"},
            title={"font": {"color": "#f8fafc"}},
            legend={
                "font": {"color": "#e2e8f0"},
                "bgcolor": "rgba(17, 24, 39, 0.75)",
                "bordercolor": "rgba(148, 163, 184, 0.2)",
                "borderwidth": 1,
            },
            margin={"l": 56, "r": 40, "t": 54, "b": 48},
        )
        fig.update_xaxes(
            gridcolor="rgba(148, 163, 184, 0.16)",
            zerolinecolor="rgba(148, 163, 184, 0.28)",
            tickfont={"color": "#cbd5e1"},
            title_font={"color": "#e2e8f0"},
        )
        fig.update_yaxes(
            gridcolor="rgba(148, 163, 184, 0.16)",
            zerolinecolor="rgba(148, 163, 184, 0.28)",
            tickfont={"color": "#cbd5e1"},
            title_font={"color": "#e2e8f0"},
        )

        plots_dir.mkdir(parents=True, exist_ok=True)
        plot_id = f"plot_{uuid.uuid4().hex[:10]}.html"
        html = fig.to_html(
            full_html=True,
            include_plotlyjs=plotly_js_url,
            config={"responsive": True, "displaylogo": False},
        )
        html = html.replace(
            "<head>",
            "<head><style>html,body{height:100%;margin:0;background:#0b0f19;color:#e2e8f0;color-scheme:dark;}</style>",
            1,
        )
        (plots_dir / plot_id).write_text(html, encoding="utf-8")

        return json.dumps(
            {
                "ok": True,
                "title": title,
                "plot_file": plot_id,
                "html": html,
            }
        )

    return {"create_plotly_chart": create_plotly_chart}
