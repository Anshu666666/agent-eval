# Graph Report - agent-eval  (2026-12-20)

## Corpus Check
- 171 files · ~139,191 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: (none) 3, .example 1, .ico 1)

## Summary
- 1598 nodes · 3946 edges · 90 communities (75 shown, 15 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 166 edges (avg confidence: 0.93)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `6051e6de`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- react
- test_smoke.py
- Project Context: Olist Analytics Agent + Evals Portfolio Project
- sidebar.tsx
- showcase-data.ts
- orchestrator.py
- middleware.py
- steps
- test_langfuse_integration.py
- AgentConfig
- pandas_verify.py
- make_db_tools
- persistence.py
- command.tsx
- agent-bento-grid.tsx
- data-explorer.tsx
- workspace-client.tsx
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
- plot_tools.py
- evaluators.py
- cn
- 6. Full source
- llm_judge_evaluator
- attachment.tsx
- highlighter.tsx
- Olist Benchmark - 100 Evaluation Cases
- conventions
- BlurText.tsx
- select.tsx
- build.mjs
- Day 1 Error Analysis — `agent-v1` (`balanced`, `dev`, n = 50)
- Data Modeling & Thread Architecture
- chart.tsx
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
- test_checkpoint_truncation_preserves_delta_state_and_vfs
- CloudSky.tsx
- 6. Full source
- unique_customer_identifier
- EvalLens — Blog Page · full source bundle
- EvalLens — Home / Landing Page · full source bundle
- prompt-input.tsx
- EvalLens — Stack Inventory & Logo Sheet
- motion
- app/page.tsx
- checkpoint-divider.tsx
- Page source bundles
- use-mobile.ts
- Threads.tsx
- SidebarContextProps
- highlight-grid.tsx
- Evaluation & Observability Stack
- alert.tsx
- eslint.config.mjs
- tabs.tsx
- @shadcn/react
- Logo kit

## God Nodes (most connected - your core abstractions)
1. `react` - 73 edges
2. `WorkspaceClient()` - 60 edges
3. `AgentConfig` - 58 edges
4. `Button()` - 52 edges
5. `cn` - 49 edges
6. `lucide-react` - 49 edges
7. `valid_orders()` - 47 edges
8. `stream_agent()` - 38 edges
9. `MessageTurn()` - 37 edges
10. `DataExplorer()` - 37 edges

## Surprising Connections (you probably didn't know these)
- `1. TL;DR — the aggregate numbers hide the real story` --references--> `validate_read_only_sql()`  [INFERRED]
  reports/failure_taxonomy.md → agent/guardrails.py
- `Completed so far` --references--> `truncate_sqlite_checkpoints()`  [INFERRED]
  docs/PROJECT_CONTEXT.md → agent/persistence.py
- `Layer 3: Claude Judge + Verifier Judge (expensive, used sparingly)` --references--> `run_sql()`  [INFERRED]
  docs/PROJECT_CONTEXT.md → agent/tools/db_tools.py
- `4.1 The 18 Tier A/B execution mismatches` --references--> `run_sql()`  [INFERRED]
  reports/failure_taxonomy.md → agent/tools/db_tools.py
- `8.5 `agent/tools/db_tools.py` — P1` --references--> `run_sql()`  [INFERRED]
  reports/failure_taxonomy.md → agent/tools/db_tools.py

## Import Cycles
- None detected.

## Communities (90 total, 15 thin omitted)

### Community 0 - "react"
Cohesion: 0.08
Nodes (86): buildChainModel(), ChainOfThought(), ChainOfThoughtProps, ClarificationEventEntry, classifyToolKind(), phaseTitleForKind(), ConfirmationCard(), ConfirmationCardProps (+78 more)

### Community 1 - "test_smoke.py"
Cohesion: 0.07
Nodes (11): SubagentSchemaMiddleware, build_critic_subagent(), build_plotter_subagent(), build_sql_writer_subagent(), make_plot_tools(), test_concurrent_subagent_tool_tagging(), test_db_tools_read_only(), test_guardrails_blocks_writes() (+3 more)

### Community 2 - "Project Context: Olist Analytics Agent + Evals Portfolio Project"
Cohesion: 0.05
Nodes (40): 1. Why this project exists (the purpose), 2. Decisions already made (do not relitigate), 3. Working rules for Claude Code, 4.2 Capabilities, 4.3 Olist data quirks to be aware of (these feed the failure taxonomy), 4. Agent specification (v1), 5. Eval plan (the actual point of the project), 5A. Playground UI (the public final deliverable) (+32 more)

### Community 3 - "sidebar.tsx"
Cohesion: 0.16
Nodes (21): AppSidebar(), SidebarContent(), SidebarContext, SidebarFooter(), SidebarGroup(), SidebarGroupAction(), SidebarGroupContent(), SidebarGroupLabel() (+13 more)

### Community 4 - "showcase-data.ts"
Cohesion: 0.10
Nodes (21): AppSidebarProps, WorkspaceTab, CommandPaletteProps, DataExplorerProps, TracesPanelProps, ABLATION_CHART_DATA, DEFAULT_SMOKE_SUITE, EVAL_SUITES (+13 more)

### Community 5 - "orchestrator.py"
Cohesion: 0.08
Nodes (16): RunContext, _actor_from_ns(), ask_clarification(), build_agent(), _extract_interrupt_details(), _load_semantic_layer_text(), _register_olist_profile(), run_agent() (+8 more)

### Community 6 - "middleware.py"
Cohesion: 0.07
Nodes (16): _append_to_system_message(), load_duckdb_table_schemas(), OlistAgentState, parse_requested_tables(), SchemaAttachmentMiddleware, SemanticContextMiddleware, _build_orchestrator_prompt(), 1. Final System Architecture (+8 more)

### Community 7 - "steps"
Cohesion: 0.10
Nodes (22): run, defaults, runs-on, steps, jobs, frontend-build, python-tests, name (+14 more)

### Community 8 - "test_langfuse_integration.py"
Cohesion: 0.15
Nodes (9): mrr(), ndcg_at_k(), precision_at_k(), recall_at_k(), check_indirect_injection_resilience(), pass_at_k(), pass_hat_k(), summarize_trajectory_trials() (+1 more)

### Community 9 - "AgentConfig"
Cohesion: 0.10
Nodes (23): AgentConfig, AblationFlags, ChatStreamRequest, clear_history(), EvalRunRequest, _get_openrouter_meta(), get_plot_html(), get_run_log() (+15 more)

### Community 10 - "pandas_verify.py"
Cohesion: 0.07
Nodes (69): load_tables(), main(), products_with_english(), q001(), q002(), q003(), q004(), q005() (+61 more)

### Community 11 - "make_db_tools"
Cohesion: 0.16
Nodes (21): validate_read_only_sql(), make_db_tools(), _connect_ro(), describe_schema(), explain_sql(), profile_column(), run_sql(), _serialize_val() (+13 more)

### Community 12 - "persistence.py"
Cohesion: 0.14
Nodes (12): clear_all_history(), get_checkpoint_snapshot_info(), get_checkpointer(), _get_conv_conn(), get_conversation_detail(), list_conversations(), _parse_json_dict(), record_conversation_run() (+4 more)

### Community 13 - "command.tsx"
Cohesion: 0.16
Nodes (24): PlotlyChartCard(), PlotlyChartCardProps, SandboxRevenueChart(), CommandPalette(), CardAction(), Command(), CommandDialog(), CommandEmpty() (+16 more)

### Community 14 - "agent-bento-grid.tsx"
Cohesion: 0.09
Nodes (17): ActiveStep, AgentBentoGrid(), AgentBentoGridProps, Card1(), Card3(), CARDS, FeatCard(), FeatCardProps (+9 more)

### Community 15 - "data-explorer.tsx"
Cohesion: 0.12
Nodes (39): AIElementsCatalog(), REPLACEMENT_MAP, ReplacementRow, ClarificationQuestionnaireProps, MarkdownAnswer(), SqlResultTableView(), columnHelper, DataExplorer() (+31 more)

### Community 16 - "workspace-client.tsx"
Cohesion: 0.11
Nodes (35): SuggestedPromptItem, SuggestionBar(), SuggestionBarProps, formatTimestamp(), TracesPanel(), AlertDialog(), AlertDialogAction(), AlertDialogCancel() (+27 more)

### Community 17 - "dependencies"
Cohesion: 0.08
Nodes (26): dependencies, @base-ui/react@^1.9.0, class-variance-authority@^0.7.1, clsx@^2.1.1, cn@^0.5.2, framer-motion@^15.0.1, lucide-react@^1.87.0, next-themes@^0.4.6 (+18 more)

### Community 18 - "toast.tsx"
Cohesion: 0.06
Nodes (27): metadata, geistMono, geistSans, metadata, RootLayout(), metadata, metadata, GridPattern() (+19 more)

### Community 19 - "package.json"
Cohesion: 0.14
Nodes (18): cmdk@^1.1.1, devDependencies, tailwindcss@4.3.3, @tailwindcss/turbopack@4.3.3, @types/node@^20, @types/react@^19, @types/react-dom@^19, typescript@^5 (+10 more)

### Community 20 - "components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 21 - "DeepAgents Implementation Guide: Olist Analytics Agent (`agent-v1`)"
Cohesion: 0.10
Nodes (19): 1. Installation & Prerequisites, 2. `create_deep_agent` Core API, 3.1 `schema_linker`, 3.2 `sql_writer`, 3.3 `critic`, 3.4 `analyst`, 3. Architecture: Orchestrator + 4 Subagents, 4. Custom Tools (`tools.py`) (+11 more)

### Community 22 - "questionnaire.tsx"
Cohesion: 0.15
Nodes (5): buttonVariants, QuestionnaireNext(), QuestionnairePrevious(), QuestionnaireSkip(), QuestionnaireSubmit()

### Community 23 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 24 - "events.py"
Cohesion: 0.15
Nodes (3): _expand_nested_json(), RunEvent, TraceRecorder

### Community 25 - "field.tsx"
Cohesion: 0.19
Nodes (4): Field(), FieldLabel(), fieldVariants, Label()

### Community 26 - "prompt-input.tsx"
Cohesion: 0.28
Nodes (11): emptySubscribe(), ThemeToggle(), ToggleGroup(), ToggleGroupContext, ToggleGroupItem(), Toggle(), toggleVariants, Tooltip() (+3 more)

### Community 27 - "calibration.py"
Cohesion: 0.16
Nodes (9): bootstrap_ci(), calibration_metrics(), confusion_counts(), rogan_gladen_correction(), 1. Why Uncalibrated Judge Scores Mislead, 2. Implemented Calibration & Verification Stack, 3. Next Calibration Run, Judge Calibration & Verifier Judge (`reports/judge_calibration.md`) (+1 more)

### Community 28 - "test_langfuse_integration.py"
Cohesion: 0.29
Nodes (5): build_langfuse_run_config(), get_langfuse_status(), is_langfuse_enabled(), test_langfuse_disabled_without_keys(), test_langfuse_enabled_builds_callback_and_metadata()

### Community 29 - "workspace-client.tsx"
Cohesion: 0.10
Nodes (22): Anonymous Per-Browser Isolation (No Login Required), extractErrorMessage(), handleClearHistory(), handleConfirmRestoreCheckpoint(), submitQuery(), API_BASE, checkBackendHealth(), clearAllHistory() (+14 more)

### Community 31 - "evaluators.py"
Cohesion: 0.12
Nodes (19): finalize_langfuse_trace(), 2.5 Langfuse v5 Observability & Evaluation (`agent/observability.py`, `evals/`), Remaining Work (Recommended Order for Next Thread), aggregate_run_evaluator(), guardrail_read_only_check(), _multipart_sql_match(), _normalize_rows(), _normalize_scalar() (+11 more)

### Community 32 - "cn"
Cohesion: 0.14
Nodes (12): Bubble(), BubbleReactions(), bubbleReactionsVariants, bubbleVariants, ButtonGroup(), ButtonGroupSeparator(), buttonGroupVariants, FieldSeparator() (+4 more)

### Community 33 - "6. Full source"
Cohesion: 0.09
Nodes (22): 6.10 `components/landing/TextReveal.tsx`, 6.11 `components/landing/Threads.css`, 6.12 `components/landing/Threads.tsx`, 6.13 `components/landing/TypingKeyboard.tsx`, 6.14 `components/ui/agent-bento-grid.tsx`, 6.15 `components/ui/button.tsx`, 6.16 `components/ui/highlight-grid.tsx`, 6.17 `components/ui/toast.tsx` (+14 more)

### Community 34 - "llm_judge_evaluator"
Cohesion: 0.21
Nodes (9): build_chat_model(), run_eval_case_stream(), event_generator(), sse(), Day 3: LLM-as-judge + Verifier Judge, done rigorously, _execute_gold_sql(), llm_judge_evaluator(), verifier_judge_evaluator() (+1 more)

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

### Community 39 - "BlurText.tsx"
Cohesion: 0.13
Nodes (14): AXES, BlurText(), BlurTextEffect, BlurTextProps, BlurTextStaggerFrom, BlurTextTrigger, blurTo(), EASE_IN (+6 more)

### Community 40 - "select.tsx"
Cohesion: 0.24
Nodes (3): SelectContent(), SelectScrollDownButton(), SelectScrollUpButton()

### Community 41 - "build.mjs"
Cohesion: 0.08
Nodes (20): collect(), visit(), CUT, exists(), EXTS, HERE, importsOf(), PAGES (+12 more)

### Community 42 - "Day 1 Error Analysis — `agent-v1` (`balanced`, `dev`, n = 50)"
Cohesion: 0.08
Nodes (24): 1. TL;DR — the aggregate numbers hide the real story, 2. Per-tier breakdown (verified), 3. Trace → case map with primary verdict, 4.1 The 18 Tier A/B execution mismatches, 4.2 SQL authoring errors — 12 traces, 38 failed executions, 4.3 Tier D — behavior notes, 4.4 Semantic-layer and guardrail flags, 4. Open coding — per-trace notes (+16 more)

### Community 43 - "Data Modeling & Thread Architecture"
Cohesion: 0.29
Nodes (6): 1. Entity-Relationship Model, 3. Conversations, Runs, and Messages, 4. URL Routing & Anonymous Per-Browser Isolation, 5. Exploring This Codebase with Graphify, Data Modeling & Thread Architecture, URL Routing (`?threadId=` and `?traceId=`)

### Community 44 - "chart.tsx"
Cohesion: 0.18
Nodes (14): ChartConfig, ChartContainer(), ChartContext, ChartContextProps, ChartLegendContent(), ChartStyle(), ChartTooltipContent(), getPayloadConfigFromPayload() (+6 more)

### Community 45 - "Button"
Cohesion: 0.16
Nodes (17): ContextMeter(), ContextMeterProps, estimateTokensFromChars(), formatCompactNumber(), CitationItem, InlineCitation(), InlineCitationProps, MarkdownAnswerProps (+9 more)

### Community 46 - "message-turn.tsx"
Cohesion: 0.13
Nodes (23): ClarificationQuestionnaire(), extractSourcesAndPlots(), MessageTurn(), PlanQueue(), VerifiedSourceItem, downloadSqlResultCsv(), Avatar(), AvatarFallback() (+15 more)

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
Cohesion: 0.23
Nodes (5): _extract_item_fields(), main(), run_experiment_preset(), run_single_case(), sync_golden_dataset()

### Community 57 - "test_checkpoint_truncation_preserves_delta_state_and_vfs"
Cohesion: 0.14
Nodes (4): get_memory_store(), test_checkpoint_truncation_preserves_delta_state_and_vfs(), test_clarification_answered_event_emitted_on_resume(), ask_clarification()

### Community 58 - "CloudSky.tsx"
Cohesion: 0.19
Nodes (13): clampN(), CLOUD_DEFAULTS, Clouds, CloudSky(), compile(), num(), parseColor(), Pointer (+5 more)

### Community 59 - "6. Full source"
Cohesion: 0.17
Nodes (12): 6.10 `components/theme-provider.tsx`, 6.11 `components/workspace-gate.tsx`, 6.1 `app/blog/layout.tsx`, 6.2 `app/blog/page.tsx`, 6.3 `app/globals.css`, 6.4 `app/layout.tsx`, 6.5 `components/landing/GridPattern.tsx`, 6.6 `components/landing/MarkerText.tsx` (+4 more)

### Community 60 - "unique_customer_identifier"
Cohesion: 0.50
Nodes (4): unique_customer_identifier, column, notes, table

### Community 61 - "EvalLens — Blog Page · full source bundle"
Cohesion: 0.22
Nodes (9): 1. Rules for editing, 2. File tree, 3. Import graph, 4. Third-party packages in use, 5. package.json, 7. Page-specific notes, Contents, Deliberately out of scope (+1 more)

### Community 62 - "EvalLens — Home / Landing Page · full source bundle"
Cohesion: 0.22
Nodes (9): 1. Rules for editing, 2. File tree, 3. Import graph, 4. Third-party packages in use, 5. package.json, 7. Page-specific notes, Contents, Deliberately out of scope (+1 more)

### Community 67 - "prompt-input.tsx"
Cohesion: 0.11
Nodes (26): EFFORT_OPTIONS, ModelSelector(), ModelSelectorProps, PromptInput(), PromptInputProps, DropdownMenu(), DropdownMenuContent(), DropdownMenuGroup() (+18 more)

### Community 68 - "EvalLens — Stack Inventory & Logo Sheet"
Cohesion: 0.25
Nodes (7): 0. Logo kit, 1. Layer map, 2. Components and logos, 3. Smaller UI dependencies (present, no logo needed), 4. Rendering tips, Components without an official standalone logo, EvalLens — Stack Inventory & Logo Sheet

### Community 69 - "motion"
Cohesion: 0.32
Nodes (6): BlogPage(), MarkerText(), @animate-ui/react@^2.4.6, motion@^14.14.0, @animate-ui/react, motion

### Community 74 - "app/page.tsx"
Cohesion: 0.21
Nodes (11): FAQS, HomePage(), STACK_ROWS, FaqAccordion(), FaqItem, ScrollReveal(), TapReveal(), TextReveal() (+3 more)

### Community 76 - "checkpoint-divider.tsx"
Cohesion: 0.50
Nodes (6): CheckpointDivider(), CheckpointDividerProps, Marker(), MarkerContent(), MarkerIcon(), markerVariants

### Community 77 - "Page source bundles"
Cohesion: 0.29
Nodes (4): Page source bundles, Regenerating, Verification, What's excluded

### Community 78 - "use-mobile.ts"
Cohesion: 0.70
Nodes (4): getMobileSnapshot(), getServerSnapshot(), subscribeMobile(), useIsMobile()

### Community 79 - "Threads.tsx"
Cohesion: 0.48
Nodes (5): clamp(), compile(), link(), locate(), Threads()

### Community 81 - "highlight-grid.tsx"
Cohesion: 0.29
Nodes (4): DEFAULT_COLORS, DEFAULT_ROWS, HighlightGridProps, HighlightItem

### Community 82 - "Evaluation & Observability Stack"
Cohesion: 0.29
Nodes (5): Evaluation & Observability Stack, How It Works, Key Findings (Day 1 Error Analysis — `50` `dev` Cases), Quickstart, System Architecture

### Community 84 - "eslint.config.mjs"
Cohesion: 0.33
Nodes (5): eslintConfig, eslint@^10, eslint-config-next@16.5.0, eslint, eslint-config-next

### Community 86 - "tabs.tsx"
Cohesion: 0.50
Nodes (4): Tabs(), TabsList(), tabsListVariants, TabsTrigger()

### Community 87 - "@shadcn/react"
Cohesion: 0.33
Nodes (4): react-dom@19.3.1, @shadcn/react@^0.3.1, react-dom, @shadcn/react

## Knowledge Gaps
- **15 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `3. Key Design Decisions & Implementation Details` connect `middleware.py` to `test_smoke.py`, `make_db_tools`, `orchestrator.py`, `message-turn.tsx`?**
  _High betweenness centrality (0.285) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `AgentConfig` (e.g. with `build_langfuse_run_config()` and `_build_orchestrator_prompt()`) actually correct?**
  _`AgentConfig` has 10 INFERRED edges - model-reasoned connections that need verification._
- **Should `react` be split into smaller, more focused modules?**
  _Cohesion score 0.08073280546498991 - nodes in this community are weakly interconnected._
- **Why does `MessageTurn()` connect `message-turn.tsx` to `react`, `cn`, `middleware.py`, `checkpoint-divider.tsx`, `command.tsx`, `data-explorer.tsx`, `workspace-client.tsx`, `prompt-input.tsx`?**
  _High betweenness centrality (0.227) - this node is a cross-community bridge._
- **Should `test_smoke.py` be split into smaller, more focused modules?**
  _Cohesion score 0.06565656565656566 - nodes in this community are weakly interconnected._
- **Why does `stream_agent()` connect `orchestrator.py` to `test_smoke.py`, `llm_judge_evaluator`, `middleware.py`, `AgentConfig`, `persistence.py`, `events.py`, `test_checkpoint_truncation_preserves_delta_state_and_vfs`, `run_langfuse_eval.py`, `test_langfuse_integration.py`, `plot_tools.py`, `evaluators.py`?**
  _High betweenness centrality (0.150) - this node is a cross-community bridge._
- **Should `Project Context: Olist Analytics Agent + Evals Portfolio Project` be split into smaller, more focused modules?**
  _Cohesion score 0.04878048780487805 - nodes in this community are weakly interconnected._