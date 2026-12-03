"""Safe AST-validated Plotly chart generation tool returning interactive HTML."""

from __future__ import annotations

import ast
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
    def create_plotly_chart(python_code: str, title: str = "Interactive Chart") -> str:
        """Execute validated Python Plotly code to build an interactive HTML chart.
        Pre-loaded symbols: px (plotly.express), go (plotly.graph_objects),
        make_subplots, pd (pandas), json, math, statistics.
        The script MUST assign a plotly.graph_objects.Figure to `fig`."""
        ok, msg = validate_plotly_code(python_code)
        if not ok:
            return json.dumps({"ok": False, "error": msg})

        def _safe_import(
            name: str,
            globals_dict: Any = None,
            locals_dict: Any = None,
            fromlist: Any = (),
            level: int = 0,
        ) -> Any:
            if name not in _ALLOWED_IMPORTS:
                raise ImportError(f"Import '{name}' is not permitted in Plotly sandbox.")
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
            "pd": pd,
            "json": json,
            "math": math,
            "statistics": statistics,
        }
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
            paper_bgcolor="rgba(15, 18, 28, 0.0)",
            plot_bgcolor="rgba(22, 27, 38, 0.55)",
            font={"family": "Plus Jakarta Sans, system-ui, sans-serif", "color": "#e2e8f0"},
            margin={"l": 52, "r": 24, "t": 54, "b": 48},
        )

        plots_dir.mkdir(parents=True, exist_ok=True)
        plot_id = f"plot_{uuid.uuid4().hex[:10]}.html"
        html = fig.to_html(
            full_html=True,
            include_plotlyjs=plotly_js_url,
            config={"responsive": True, "displaylogo": False},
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
