# EvalLens — Stack Inventory & Logo Sheet

Every service, framework and library actually imported or configured in this repo, with one
**white-background logo** each (dark-ink mark), the layer it belongs to, and the official page.

Preview: `logo-sheet-preview.png` · Interactive: `logo-sheet.html` · Files: `logos/`

Source of truth for the scan: `agent/`, `api/`, `evals/`, `data/`, `semantic_layer/`,
`playground/package.json`, `.env.example`, `pyproject.toml`, `.github/workflows/ci.yml`.

---

## 0. Logo kit

Only the white-background build ships now. The white-glyph variants (for the navy band) were
removed, because white logos on a white browser tab render invisible — that was the “broken link”
report, not a 404. TanStack Table, Shiki and Recharts were dropped from the kit and the stack list.

```
docs/logos/
  brand/   # SVG, dark ink, transparent background
  png/     # 512 px (1024 px wordmarks), flattened on white
```

## 1. Layer map

| Layer | Components |
|---|---|
| **Data sources** | Olist Brazilian E-Commerce dataset (Kaggle, 9 CSVs) |
| **Ingestion** | Python loader (`data/load_olist.py`), pandas |
| **Storage** | DuckDB (`data/olist.duckdb`), SQLite (`checkpoints.db`, `memory_store.db`) |
| **Transformation & analysis** | FastAPI + Uvicorn + Pydantic, DeepAgents, LangChain, LangGraph, OpenRouter, NVIDIA Nemotron, semantic layer YAML, sqlglot, pandas, NumPy, Plotly |
| **Visualization** | Next.js, React, shadcn/ui, Tailwind CSS, Motion, Lucide |
| **Cross-cutting** | Langfuse (observability + experiments), pytest, GitHub Actions, uv |

`data/load_olist.py` writes DuckDB; `api/main.py` serves the agent to `playground/` (Next.js);
`evals/` runs the 100-case benchmark against the same DuckDB file.

---

## 2. Components and logos

| Component | Role in repo | Logo (SVG) | PNG | Official |
|---|---|---|---|---|
| **Kaggle** | Dataset hosting / provenance | `logos/brand/kaggle.svg` | `logos/png/kaggle.png` | https://www.kaggle.com/ |
| **Olist dataset** | 9-table source data, ~100k orders | — wordmark chip | — | https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce |
| **Python** | Runtime + ingestion script | `logos/brand/python.svg` | `logos/png/python.png` | https://www.python.org/ |
| **pandas** | CSV load, result verification | `logos/brand/pandas.svg` | `logos/png/pandas.png` | https://pandas.pydata.org/ |
| **DuckDB** | Read-only OLAP DB, all SQL executes here | `logos/brand/duckdb.svg` | `logos/png/duckdb.png` | https://duckdb.org/ |
| **SQLite** | LangGraph checkpoints, memory, conversations | `logos/brand/sqlite.svg` | `logos/png/sqlite.png` | https://sqlite.org/ |
| **FastAPI** | SSE/REST server (`api/main.py`) | `logos/brand/fastapi.svg` | `logos/png/fastapi.png` | https://fastapi.tiangolo.com/ |
| **Uvicorn** | ASGI server | `logos/brand/fastapi.svg` + label | `logos/png/fastapi.png` | https://github.com/Kludex/uvicorn |
| **Pydantic** | Request/response models, tool schemas | `logos/brand/pydantic.svg` | `logos/png/pydantic.png` | https://pydantic.dev/ |
| **LangChain** | Tools, middleware, message types, `ChatOpenAI` | `logos/brand/langchain.svg` | `logos/png/langchain.png` | https://www.langchain.com/ |
| **DeepAgents** | `create_deep_agent` orchestrator + 3 subagents | `logos/brand/deepagents.png` | `logos/png/deepagents.png` | https://github.com/langchain-ai/deepagents |
| **LangGraph** | Graph runtime, `interrupt()`, checkpointer/store | `logos/brand/langgraph.svg` | `logos/png/langgraph.png` | https://www.langchain.com/langgraph |
| **OpenRouter** | LLM gateway (`OPENROUTER_BASE_URL`) | `logos/brand/openrouter.svg` | `logos/png/openrouter.png` | https://openrouter.ai/ |
| **NVIDIA Nemotron** | Default model (`nvidia/nemotron-3.5-lightning:free`) | `logos/brand/nvidia.svg` | `logos/png/nvidia.png` | https://www.nvidia.com/ |
| **sqlglot** | AST guardrail: fan-out, `customer_unique_id`, `LEFT JOIN` | — terminal chip | — | https://sqlglot.com/ |
| **NumPy** | Statistical helpers in verifier/calibration | `logos/brand/numpy.svg` | `logos/png/numpy.png` | https://numpy.org/ |
| **Plotly** | Chart generation + sandboxed HTML assets | `logos/brand/plotly.svg` | `logos/png/plotly.png` | https://plotly.com/python/ |
| **Next.js** | Playground: `/chat`, `/data`, `/evals`, `/traces` | `logos/brand/nextdotjs.svg` | `logos/png/nextdotjs.png` | https://nextjs.org/ |
| **React** | UI runtime | `logos/brand/react.svg` | `logos/png/react.png` | https://react.dev/ |
| **shadcn/ui** | Component system (`components/`) | `logos/brand/shadcnui.svg` | `logos/png/shadcnui.png` | https://ui.shadcn.com/ |
| **Tailwind CSS** | Styling (v4, turbopack plugin) | `logos/brand/tailwindcss.svg` | `logos/png/tailwindcss.png` | https://tailwindcss.com/ |
| **Motion** | UI animation (`motion` package) | `logos/brand/framer.svg` | `logos/png/framer.png` | https://motion.dev/ |
| **Lucide** | Icon set (`lucide-react`) | `logos/brand/lucide.svg` | `logos/png/lucide.png` | https://lucide.dev/ |
| **Langfuse** | Traces, datasets, experiments, scores | `logos/brand/langfuse-wordmark.svg` | `logos/png/langfuse-wordmark.png` | https://langfuse.com/ |
| **pytest** | Deterministic test suite (`tests/`) | `logos/brand/pytest.svg` | `logos/png/pytest.png` | https://pytest.org/ |
| **GitHub Actions** | CI: pytest + `npm run build` | `logos/brand/githubactions.svg` | `logos/png/githubactions.png` | https://github.com/features/actions |
| **uv** | Python env / lockfile (`uv.lock`) | `logos/brand/uv.svg` | `logos/png/uv.png` | https://docs.astral.sh/uv/ |

### Components without an official standalone logo

| Component | Treatment |
|---|---|
| DeepAgents | Supplied PNG, background keyed out, ink version kept |
| Uvicorn | FastAPI glyph + “Uvicorn” label |
| sqlglot | Terminal/code chip (`lucide:terminal`) |
| Olist dataset | Kaggle glyph + “Olist (9 tables)” label |

---

## 3. Smaller UI dependencies (present, no logo needed)

`cmdk` (command palette), `next-themes` (dark mode), `react-markdown` + `remark-gfm` (answer
rendering), `class-variance-authority` + `cn` (variants), `@base-ui/react` + `@shadcn/react`
(primitives), `tw-animate-css` (Tailwind animation utilities). Python-side: `python-dotenv`,
`uvicorn`, stdlib `ast` / `csv` / `sqlite3`.

---

## 4. Rendering tips

- SVG files are vectors with a **transparent** background and dark ink — good on white cards.
- PNG files are **flattened on white**, so they work anywhere but carry a white plate.
- On a navy band, put the logo on a white rounded tile (or recolor the SVG paths to white).
- Suggested pipeline order: `Kaggle/Olist → Python loader (pandas) → DuckDB → FastAPI →
  DeepAgents (LangChain + LangGraph) → OpenRouter → Nemotron`, with `sqlglot` on the guardrail
  edge, `SQLite` under LangGraph, `Plotly` feeding `Next.js`, and `Langfuse` / `pytest` /
  `GitHub Actions` as cross-cutting rails.
