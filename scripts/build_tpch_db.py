"""Build data/tpch.duckdb (TPC-H scale factor 0.1) for the second EvalLens benchmark.

Usage: .\\venv\\Scripts\\python.exe scripts\\build_tpch_db.py
"""

from pathlib import Path

import duckdb

DB = Path(__file__).resolve().parent.parent / "data" / "tpch.duckdb"

if __name__ == "__main__":
    if DB.exists():
        raise SystemExit(f"{DB} already exists; delete it first to rebuild.")
    con = duckdb.connect(str(DB))
    try:
        con.execute("INSTALL tpch; LOAD tpch;")
        con.execute("CALL dbgen(sf=0.1)")
    finally:
        con.close()
    print(f"Built {DB}")
