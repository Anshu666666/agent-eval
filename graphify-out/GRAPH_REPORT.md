# Graph Report - agent-eval  (2026-12-07)

## Corpus Check
- 140 files · ~89,420 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: (none) 3, .example 1, .ico 1)

## Summary
- 1306 nodes · 3439 edges · 68 communities (56 shown, 12 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 145 edges (avg confidence: 0.93)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5189ce75`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- react
- test_smoke.py
- Project Context: Olist Analytics Agent + Evals Portfolio Project
- sidebar.tsx
- types.ts
- orchestrator.py
- middleware.py
- steps
- test_langfuse_integration.py
- AgentConfig
- make_db_tools
- persistence.py
- command.tsx
- 5. Axial coding — 8 failure categories
- data-explorer.tsx
- traces-panel.tsx
- dependencies
- toast.tsx
- package.json
- components.json
- DeepAgents Implementation Guide: Olist Analytics Agent (`agent-v1`)
- questionnaire.tsx
- compilerOptions
- events.py
- field.tsx
- prompt-input.tsx
- calibration.py
- test_langfuse_integration.py
- workspace-client.tsx
- evaluators.py
- cn
- verifier_judge_evaluator
- attachment.tsx
- highlighter.tsx
- Olist Benchmark - 100 Evaluation Cases
- conventions
- select.tsx
- gen_questions.mjs
- Day 1 Error Analysis — `agent-v1` (`balanced`, `dev`, n = 50)
- Data Modeling & Thread Architecture
- Button
- message-turn.tsx
- active_customers
- revenue
- scripts
- metrics
- average_order_value
- average_review_score
- gmv
- on_time_delivery_rate
- order_count
- run_langfuse_eval.py
- next
- unique_customer_identifier
- prompt-input.tsx
- use-mobile.ts
- SidebarContextProps

## God Nodes (most connected - your core abstractions)
1. `react` - 61 edges
2. `WorkspaceClient()` - 60 edges
3. `AgentConfig` - 57 edges
4. `Button()` - 52 edges
5. `cn` - 49 edges
6. `lucide-react` - 45 edges
7. `DataExplorer()` - 37 edges
8. `MessageTurn()` - 37 edges
9. `stream_agent()` - 36 edges
10. `@base-ui/react` - 31 edges

## Surprising Connections (you probably didn't know these)
- `Day 3: LLM-as-judge + Verifier Judge, done rigorously` --references--> `run_sql()`  [INFERRED]
  docs/PROJECT_CONTEXT.md → agent/tools/db_tools.py
- `Layer 3: Claude Judge + Verifier Judge (expensive, used sparingly)` --references--> `run_sql()`  [INFERRED]
  docs/PROJECT_CONTEXT.md → agent/tools/db_tools.py
- `Completed so far` --references--> `truncate_sqlite_checkpoints()`  [INFERRED]
  docs/PROJECT_CONTEXT.md → agent/persistence.py
- `2. Per-tier breakdown (verified)` --references--> `semantic_layer_compliance()`  [INFERRED]
  reports/failure_taxonomy.md → evals/evaluators.py
- `F2 — Join fan-out / wrong grain (4 traces) — **the real accuracy problem**` --references--> `semantic_layer_compliance()`  [INFERRED]
  reports/failure_taxonomy.md → evals/evaluators.py

## Import Cycles
- None detected.

## Communities (68 total, 12 thin omitted)

### Community 0 - "react"
Cohesion: 0.09
Nodes (78): buildChainModel(), ChainOfThought(), ClarificationEventEntry, classifyToolKind(), phaseTitleForKind(), ClarificationQuestionnaireProps, ConfirmationCard(), ConfirmationCardProps (+70 more)

### Community 1 - "test_smoke.py"
Cohesion: 0.06
Nodes (13): RunContext, build_critic_subagent(), build_plotter_subagent(), build_sql_writer_subagent(), make_plot_tools(), test_clarification_answered_event_emitted_on_resume(), ask_clarification(), test_concurrent_subagent_tool_tagging() (+5 more)

### Community 2 - "Project Context: Olist Analytics Agent + Evals Portfolio Project"
Cohesion: 0.05
Nodes (41): 1. Why this project exists (the purpose), 2. Decisions already made (do not relitigate), 3. Working rules for Claude Code, 4.2 Capabilities, 4.3 Olist data quirks to be aware of (these feed the failure taxonomy), 4. Agent specification (v1), 5. Eval plan (the actual point of the project), 5A. Playground UI (the public final deliverable) (+33 more)

### Community 3 - "sidebar.tsx"
Cohesion: 0.16
Nodes (21): 2.6 Frontend Playground (`playground/`), AppSidebar(), SidebarContent(), SidebarContext, SidebarFooter(), SidebarGroup(), SidebarGroupAction(), SidebarGroupContent() (+13 more)

### Community 4 - "types.ts"
Cohesion: 0.06
Nodes (43): ChainOfThoughtProps, ContextMeterProps, FileTreeTerminalProps, CitationItem, MarkdownAnswerProps, MessageTurnProps, ModelSelectorProps, PromptInputProps (+35 more)

### Community 5 - "orchestrator.py"
Cohesion: 0.08
Nodes (14): build_chat_model(), _actor_from_ns(), ask_clarification(), build_agent(), _extract_interrupt_details(), _load_semantic_layer_text(), _register_olist_profile(), run_agent() (+6 more)

### Community 6 - "middleware.py"
Cohesion: 0.06
Nodes (16): _append_to_system_message(), load_duckdb_table_schemas(), OlistAgentState, parse_requested_tables(), SchemaAttachmentMiddleware, SemanticContextMiddleware, SubagentSchemaMiddleware, _build_orchestrator_prompt() (+8 more)

### Community 7 - "steps"
Cohesion: 0.10
Nodes (22): run, defaults, runs-on, steps, jobs, frontend-build, python-tests, name (+14 more)

### Community 8 - "test_langfuse_integration.py"
Cohesion: 0.16
Nodes (9): mrr(), ndcg_at_k(), precision_at_k(), recall_at_k(), check_indirect_injection_resilience(), pass_at_k(), pass_hat_k(), summarize_trajectory_trials() (+1 more)

### Community 9 - "AgentConfig"
Cohesion: 0.09
Nodes (26): AgentConfig, get_langfuse_status(), clear_all_history(), AblationFlags, chat_stream(), ChatStreamRequest, clear_history(), _get_bundle() (+18 more)

### Community 11 - "make_db_tools"
Cohesion: 0.16
Nodes (21): validate_read_only_sql(), make_db_tools(), _connect_ro(), describe_schema(), explain_sql(), profile_column(), run_sql(), _serialize_val() (+13 more)

### Community 12 - "persistence.py"
Cohesion: 0.10
Nodes (13): get_checkpoint_snapshot_info(), get_checkpointer(), _get_conv_conn(), get_conversation_detail(), get_memory_store(), list_conversations(), _parse_json_dict(), record_conversation_run() (+5 more)

### Community 13 - "command.tsx"
Cohesion: 0.17
Nodes (23): PlotlyChartCard(), PlotlyChartCardProps, SandboxRevenueChart(), CommandPalette(), Command(), CommandDialog(), CommandEmpty(), CommandGroup() (+15 more)

### Community 14 - "5. Axial coding — 8 failure categories"
Cohesion: 0.29
Nodes (7): 5. Axial coding — 8 failure categories, F2 — Join fan-out / wrong grain (4 traces) — **the real accuracy problem**, F3 — Semantic-filter over-application (1 trace), F4 — Missed clarification (3 of 4 clarify cases), F5 — SQL authoring / schema hallucination (12 traces, 38 events), F7 — Unfaithful prose / fabricated values (3 traces), F8 — Trajectory bloat (7 traces)

### Community 15 - "data-explorer.tsx"
Cohesion: 0.06
Nodes (68): AIElementsCatalog(), REPLACEMENT_MAP, ReplacementRow, MarkdownAnswer(), EFFORT_OPTIONS, ModelSelector(), SqlResultTableView(), columnHelper (+60 more)

### Community 16 - "traces-panel.tsx"
Cohesion: 0.19
Nodes (18): formatTimestamp(), TracesPanel(), AlertDialog(), AlertDialogAction(), AlertDialogCancel(), AlertDialogContent(), AlertDialogDescription(), AlertDialogFooter() (+10 more)

### Community 17 - "dependencies"
Cohesion: 0.09
Nodes (22): dependencies, @base-ui/react@^1.9.0, class-variance-authority@^0.7.1, cmdk@^1.1.1, cn@^0.5.2, lucide-react@^1.87.0, motion@^14.14.0, react@19.3.1 (+14 more)

### Community 18 - "toast.tsx"
Cohesion: 0.13
Nodes (21): geistMono, geistSans, metadata, RootLayout(), ThemeProvider(), toast, Toast(), ToastAction() (+13 more)

### Community 19 - "package.json"
Cohesion: 0.12
Nodes (21): eslintConfig, devDependencies, eslint@^10, eslint-config-next@16.5.0, tailwindcss@4.3.3, @tailwindcss/turbopack@4.3.3, @types/node@^20, @types/react@^19 (+13 more)

### Community 20 - "components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 21 - "DeepAgents Implementation Guide: Olist Analytics Agent (`agent-v1`)"
Cohesion: 0.10
Nodes (19): 1. Installation & Prerequisites, 2. `create_deep_agent` Core API, 3.1 `schema_linker`, 3.2 `sql_writer`, 3.3 `critic`, 3.4 `analyst`, 3. Architecture: Orchestrator + 4 Subagents, 4. Custom Tools (`tools.py`) (+11 more)

### Community 22 - "questionnaire.tsx"
Cohesion: 0.13
Nodes (7): buttonVariants, QuestionnaireNext(), QuestionnairePrevious(), QuestionnaireSkip(), QuestionnaireSubmit(), @shadcn/react@^0.3.1, @shadcn/react

### Community 23 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 24 - "events.py"
Cohesion: 0.15
Nodes (3): _expand_nested_json(), RunEvent, TraceRecorder

### Community 25 - "field.tsx"
Cohesion: 0.15
Nodes (8): ButtonGroupSeparator(), Field(), FieldLabel(), FieldSeparator(), fieldVariants, ItemSeparator(), Label(), Separator()

### Community 26 - "prompt-input.tsx"
Cohesion: 0.38
Nodes (9): emptySubscribe(), ThemeToggle(), SidebarMenuButton(), sidebarMenuButtonVariants, ToggleGroup(), ToggleGroupItem(), Tooltip(), TooltipContent() (+1 more)

### Community 27 - "calibration.py"
Cohesion: 0.21
Nodes (6): bootstrap_ci(), calibration_metrics(), confusion_counts(), rogan_gladen_correction(), 3. Next Calibration Run, test_calibration_metrics_and_rogan_gladen()

### Community 28 - "test_langfuse_integration.py"
Cohesion: 0.17
Nodes (4): build_langfuse_run_config(), finalize_langfuse_trace(), is_langfuse_enabled(), test_langfuse_enabled_builds_callback_and_metadata()

### Community 29 - "workspace-client.tsx"
Cohesion: 0.11
Nodes (28): Anonymous Per-Browser Isolation (No Login Required), MessageScroller(), MessageScrollerButton(), MessageScrollerContent(), MessageScrollerItem(), MessageScrollerProvider(), MessageScrollerViewport(), buildTurnFromEvents() (+20 more)

### Community 31 - "evaluators.py"
Cohesion: 0.14
Nodes (18): 2.5 Langfuse v5 Observability & Evaluation (`agent/observability.py`, `evals/`), Remaining Work (Recommended Order for Next Thread), aggregate_run_evaluator(), guardrail_read_only_check(), llm_judge_evaluator(), _multipart_sql_match(), _normalize_rows(), _normalize_scalar() (+10 more)

### Community 32 - "cn"
Cohesion: 0.17
Nodes (10): ButtonGroup(), buttonGroupVariants, ScrollArea(), ScrollBar(), ToggleGroupContext, Toggle(), toggleVariants, @base-ui/react (+2 more)

### Community 34 - "verifier_judge_evaluator"
Cohesion: 0.15
Nodes (7): load_olist(), _execute_gold_sql(), verifier_judge_evaluator(), 1. Why Uncalibrated Judge Scores Mislead, 2. Implemented Calibration & Verification Stack, Judge Calibration & Verifier Judge (`reports/judge_calibration.md`), test_all_golden_gold_sql_execute_on_olist_duckdb()

### Community 35 - "attachment.tsx"
Cohesion: 0.20
Nodes (5): Attachment(), AttachmentAction(), AttachmentMedia(), attachmentMediaVariants, attachmentVariants

### Community 36 - "highlighter.tsx"
Cohesion: 0.23
Nodes (8): aliases, getHighlighter(), getLanguage(), highlightCode(), languages, loadHighlighter(), shiki@^4.6.0, shiki

### Community 37 - "Olist Benchmark - 100 Evaluation Cases"
Cohesion: 0.18
Nodes (10): Design grid, Dimension coverage, How to use, Olist Benchmark - 100 Evaluation Cases, Split balance, Tier A - Deterministic (40), Tier B - Multi-part and visualizations (25), Tier C - Open-ended analysis (15) (+2 more)

### Community 38 - "conventions"
Cohesion: 0.18
Nodes (11): notes, conventions, category_language, default_date_column, join_fanout_warnings, valid_order_filter, column, notes (+3 more)

### Community 40 - "select.tsx"
Cohesion: 0.24
Nodes (3): SelectContent(), SelectScrollDownButton(), SelectScrollUpButton()

### Community 41 - "gen_questions.mjs"
Cohesion: 0.25
Nodes (4): errors, lines, rows, tierSplit

### Community 42 - "Day 1 Error Analysis — `agent-v1` (`balanced`, `dev`, n = 50)"
Cohesion: 0.11
Nodes (17): 1. TL;DR — the aggregate numbers hide the real story, 2. Per-tier breakdown (verified), 3. Trace → case map with primary verdict, 4.1 The 18 Tier A/B execution mismatches, 4.2 SQL authoring errors — 12 traces, 38 failed executions, 4.3 Tier D — behavior notes, 4.4 Semantic-layer and guardrail flags, 4. Open coding — per-trace notes (+9 more)

### Community 43 - "Data Modeling & Thread Architecture"
Cohesion: 0.29
Nodes (6): 1. Entity-Relationship Model, 3. Conversations, Runs, and Messages, 4. URL Routing & Anonymous Per-Browser Isolation, 5. Exploring This Codebase with Graphify, Data Modeling & Thread Architecture, URL Routing (`?threadId=` and `?traceId=`)

### Community 45 - "Button"
Cohesion: 0.17
Nodes (16): ContextMeter(), estimateTokensFromChars(), formatCompactNumber(), InlineCitation(), InlineCitationProps, renderWithCitations(), SuggestedPromptItem, SuggestionBar() (+8 more)

### Community 46 - "message-turn.tsx"
Cohesion: 0.07
Nodes (35): CheckpointDivider(), CheckpointDividerProps, ClarificationQuestionnaire(), extractSourcesAndPlots(), MessageTurn(), PlanQueue(), PlanQueueProps, PlanTodoItem (+27 more)

### Community 47 - "active_customers"
Cohesion: 0.33
Nodes (6): base_tables, description, notes, required_filters, sql_expression, active_customers

### Community 48 - "revenue"
Cohesion: 0.33
Nodes (6): revenue, base_tables, description, notes, required_filters, sql_expression

### Community 49 - "scripts"
Cohesion: 0.40
Nodes (5): scripts, build, dev, lint, start

### Community 50 - "metrics"
Cohesion: 0.40
Nodes (4): database, metrics, unanswerable_topics, version

### Community 51 - "average_order_value"
Cohesion: 0.40
Nodes (5): base_tables, description, required_filters, sql_expression, average_order_value

### Community 52 - "average_review_score"
Cohesion: 0.40
Nodes (5): base_tables, description, notes, sql_expression, average_review_score

### Community 53 - "gmv"
Cohesion: 0.40
Nodes (5): base_tables, description, required_filters, sql_expression, gmv

### Community 54 - "on_time_delivery_rate"
Cohesion: 0.40
Nodes (5): on_time_delivery_rate, base_tables, description, required_filters, sql_expression

### Community 55 - "order_count"
Cohesion: 0.40
Nodes (5): order_count, base_tables, description, required_filters, sql_expression

### Community 56 - "run_langfuse_eval.py"
Cohesion: 0.14
Nodes (7): trajectory_efficiency(), _load_benchmark_cases(), _extract_item_fields(), main(), run_experiment_preset(), run_single_case(), sync_golden_dataset()

### Community 58 - "next"
Cohesion: 0.50
Nodes (3): nextConfig, next@16.5.0, next

### Community 60 - "unique_customer_identifier"
Cohesion: 0.50
Nodes (4): unique_customer_identifier, column, notes, table

### Community 67 - "prompt-input.tsx"
Cohesion: 0.19
Nodes (13): PromptInput(), InputGroup(), InputGroupAddon(), inputGroupAddonVariants, InputGroupButton(), inputGroupButtonVariants, InputGroupInput(), InputGroupTextarea() (+5 more)

### Community 78 - "use-mobile.ts"
Cohesion: 0.53
Nodes (5): SidebarProvider(), getMobileSnapshot(), getServerSnapshot(), subscribeMobile(), useIsMobile()

## Knowledge Gaps
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `3. Key Design Decisions & Implementation Details` connect `middleware.py` to `make_db_tools`, `orchestrator.py`, `message-turn.tsx`?**
  _High betweenness centrality (0.324) - this node is a cross-community bridge._
- **Are the 4 inferred relationships involving `AgentConfig` (e.g. with `build_langfuse_run_config()` and `make_db_tools()`) actually correct?**
  _`AgentConfig` has 4 INFERRED edges - model-reasoned connections that need verification._
- **Should `react` be split into smaller, more focused modules?**
  _Cohesion score 0.09353995519044063 - nodes in this community are weakly interconnected._
- **Why does `MessageTurn()` connect `message-turn.tsx` to `react`, `middleware.py`, `Button`, `command.tsx`, `data-explorer.tsx`, `prompt-input.tsx`, `workspace-client.tsx`?**
  _High betweenness centrality (0.272) - this node is a cross-community bridge._
- **Should `test_smoke.py` be split into smaller, more focused modules?**
  _Cohesion score 0.05893719806763285 - nodes in this community are weakly interconnected._
- **Why does `stream_agent()` connect `orchestrator.py` to `test_smoke.py`, `middleware.py`, `AgentConfig`, `persistence.py`, `events.py`, `run_langfuse_eval.py`, `test_langfuse_integration.py`, `json`?**
  _High betweenness centrality (0.152) - this node is a cross-community bridge._
- **Should `Project Context: Olist Analytics Agent + Evals Portfolio Project` be split into smaller, more focused modules?**
  _Cohesion score 0.047619047619047616 - nodes in this community are weakly interconnected._