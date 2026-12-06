import type {
  ChatTurn,
  FreeModel,
  RunEvent,
  SmokeSuiteResult,
  TableMeta,
  TablePreview,
  ThreadSummary,
  TraceSummary,
} from "@/lib/types";

export const FALLBACK_MODELS: FreeModel[] = [
  {
    id: "nvidia/nemotron-3.5-lightning:free",
    label: "Nemotron 3.5 Lightning (Free)",
    provider: "NVIDIA",
    context_length: 131072,
    max_completion_tokens: 4096,
  },
  {
    id: "nvidia/nemotron-3.5-super-vl:free",
    label: "Nemotron 3.5 Super VL (Free)",
    provider: "NVIDIA",
    context_length: 131072,
    max_completion_tokens: 4096,
  },
  {
    id: "baidu/ernie-5.5-flash-preview:free",
    label: "ERNIE 5.5 Flash Preview (Free)",
    provider: "Baidu",
    context_length: 128000,
    max_completion_tokens: 4096,
  },
];

export const SUGGESTED_PROMPTS = [
  {
    label: "State Revenue & Delivery SLA",
    prompt:
      "Create a 3-step plan, then analyze the top 5 customer states by revenue in 2018: (1) total revenue and order count, (2) average delivery days and late delivery rate, and (3) which top-revenue state has the worst delivery delay.",
    tag: "Multi-step • Plan + Tables",
  },
  {
    label: "Monthly GMV & Orders (Chart)",
    prompt:
      "Plot a dual-axis monthly trend chart for 2018 showing total GMV (BRL) and distinct delivered order count.",
    tag: "Tier B • Plotter + VFS",
  },
  {
    label: "Top Categories: GMV vs Reviews",
    prompt:
      "What are the top 8 product categories in English by total GMV, along with their distinct order count and average review score?",
    tag: "Tier B • Multi-join",
  },
  {
    label: "Q2 vs Q3 2018 Revenue Drop",
    prompt:
      "Which customer state had the largest absolute and percentage drop in revenue from Q2 to Q3 2018?",
    tag: "Tier A • Date logic",
  },
  {
    label: "Ambiguous: Recent sales",
    prompt: "How did recent sales perform by region?",
    tag: "Tier D • Clarification",
  },
  {
    label: "Unanswerable: Profit margin",
    prompt: "Which product category had the highest profit margin in 2018?",
    tag: "Tier D • Guardrail",
  },
];

export const SANDBOX_TABLES: TableMeta[] = [
  {
    name: "orders",
    row_count: 99441,
    columns: [
      { name: "order_id", type: "VARCHAR" },
      { name: "customer_id", type: "VARCHAR" },
      { name: "order_status", type: "VARCHAR" },
      { name: "order_purchase_timestamp", type: "TIMESTAMP" },
      { name: "order_approved_at", type: "TIMESTAMP" },
      { name: "order_delivered_carrier_date", type: "TIMESTAMP" },
      { name: "order_delivered_customer_date", type: "TIMESTAMP" },
      { name: "order_estimated_delivery_date", type: "TIMESTAMP" },
    ],
  },
  {
    name: "order_items",
    row_count: 112650,
    columns: [
      { name: "order_id", type: "VARCHAR" },
      { name: "order_item_id", type: "BIGINT" },
      { name: "product_id", type: "VARCHAR" },
      { name: "seller_id", type: "VARCHAR" },
      { name: "shipping_limit_date", type: "TIMESTAMP" },
      { name: "price", type: "DOUBLE" },
      { name: "freight_value", type: "DOUBLE" },
    ],
  },
  {
    name: "order_payments",
    row_count: 103886,
    columns: [
      { name: "order_id", type: "VARCHAR" },
      { name: "payment_sequential", type: "BIGINT" },
      { name: "payment_type", type: "VARCHAR" },
      { name: "payment_installments", type: "BIGINT" },
      { name: "payment_value", type: "DOUBLE" },
    ],
  },
  {
    name: "order_reviews",
    row_count: 99224,
    columns: [
      { name: "review_id", type: "VARCHAR" },
      { name: "order_id", type: "VARCHAR" },
      { name: "review_score", type: "BIGINT" },
      { name: "review_comment_title", type: "VARCHAR" },
      { name: "review_comment_message", type: "VARCHAR" },
      { name: "review_creation_date", type: "TIMESTAMP" },
    ],
  },
  {
    name: "customers",
    row_count: 99441,
    columns: [
      { name: "customer_id", type: "VARCHAR" },
      { name: "customer_unique_id", type: "VARCHAR" },
      { name: "customer_zip_code_prefix", type: "VARCHAR" },
      { name: "customer_city", type: "VARCHAR" },
      { name: "customer_state", type: "VARCHAR" },
    ],
  },
  {
    name: "sellers",
    row_count: 3095,
    columns: [
      { name: "seller_id", type: "VARCHAR" },
      { name: "seller_zip_code_prefix", type: "VARCHAR" },
      { name: "seller_city", type: "VARCHAR" },
      { name: "seller_state", type: "VARCHAR" },
    ],
  },
  {
    name: "products",
    row_count: 32951,
    columns: [
      { name: "product_id", type: "VARCHAR" },
      { name: "product_category_name", type: "VARCHAR" },
      { name: "product_name_lenght", type: "DOUBLE" },
      { name: "product_weight_g", type: "DOUBLE" },
    ],
  },
  {
    name: "category_translation",
    row_count: 71,
    columns: [
      { name: "product_category_name", type: "VARCHAR" },
      { name: "product_category_name_english", type: "VARCHAR" },
    ],
  },
  {
    name: "geolocation",
    row_count: 1000163,
    columns: [
      { name: "geolocation_zip_code_prefix", type: "VARCHAR" },
      { name: "geolocation_lat", type: "DOUBLE" },
      { name: "geolocation_lng", type: "DOUBLE" },
      { name: "geolocation_city", type: "VARCHAR" },
      { name: "geolocation_state", type: "VARCHAR" },
    ],
  },
];

export const SANDBOX_PREVIEWS: Record<string, TablePreview> = {
  orders: {
    name: "orders",
    columns: SANDBOX_TABLES[0].columns,
    rows: [
      [
        "e481f51cbdc54678b7cc49136f2d6af7",
        "9ef432eb6251297304e76186b10a928d",
        "delivered",
        "2017-10-02T10:56:33",
        "2017-10-02T11:07:15",
        "2017-10-04T19:55:00",
        "2017-10-10T21:25:13",
        "2017-10-18T00:00:00",
      ],
      [
        "53cdb2fc8bc7dce0b6741e2150273451",
        "b0830fb4747a6c6d20dea0b8c802d7ef",
        "delivered",
        "2018-07-24T20:41:37",
        "2018-07-26T03:24:27",
        "2018-07-26T14:31:00",
        "2018-08-07T15:27:45",
        "2018-08-13T00:00:00",
      ],
      [
        "47770eb9100c2d0c44946d9cf07ec65d",
        "41ce2a54c0b03bf3443c3d931a367089",
        "delivered",
        "2018-08-08T08:38:49",
        "2018-08-08T08:55:23",
        "2018-08-08T13:50:00",
        "2018-08-17T18:06:29",
        "2018-09-04T00:00:00",
      ],
    ],
  },
};

export function getSandboxTablePreview(tableName: string): TablePreview {
  if (SANDBOX_PREVIEWS[tableName]) {
    return SANDBOX_PREVIEWS[tableName];
  }
  const meta =
    SANDBOX_TABLES.find((t) => t.name === tableName) || SANDBOX_TABLES[0];
  return {
    name: meta.name,
    columns: meta.columns,
    rows: [
      meta.columns.map((c, idx) =>
        c.type === "DOUBLE"
          ? Number(((idx + 1) * 42.75).toFixed(2))
          : c.type === "BIGINT"
          ? idx + 1
          : c.type === "TIMESTAMP"
          ? "2018-07-15T14:22:00"
          : `${meta.name}_sample_${idx + 1}`
      ),
      meta.columns.map((c, idx) =>
        c.type === "DOUBLE"
          ? Number(((idx + 2) * 89.1).toFixed(2))
          : c.type === "BIGINT"
          ? idx + 2
          : c.type === "TIMESTAMP"
          ? "2018-08-21T09:10:00"
          : `${meta.name}_sample_${idx + 2}`
      ),
    ],
  };
}

const DEMO_RUN_1 = "run_showcase_01";
const DEMO_RUN_2 = "run_showcase_02";

export const SANDBOX_EVENTS_1: RunEvent[] = [
  {
    run_id: DEMO_RUN_1,
    seq: 1,
    timestamp: "2026-12-03T18:10:00Z",
    event_type: "run_started",
    actor: "orchestrator",
    ns: [],
    payload: {
      question:
        "Which state had the biggest drop in revenue from Q2 to Q3 2018?",
      model: "nvidia/nemotron-3.5-lightning:free",
      thread_id: "thread_showcase",
      flags: {
        enable_critic: true,
        enable_semantic_layer: true,
        enable_clarification: true,
        enable_memory: true,
      },
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 2,
    timestamp: "2026-12-03T18:10:01Z",
    event_type: "reasoning",
    actor: "orchestrator",
    ns: [],
    payload: {
      duration_s: 1.8,
      text: "The user asks for revenue change from Q2 to Q3 2018 by state. Per metrics.yaml: revenue = SUM(order_items.price), valid_order_filter excludes ('canceled', 'unavailable'), default date is orders.order_purchase_timestamp, and state is customers.customer_state.",
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 3,
    timestamp: "2026-12-03T18:10:02Z",
    event_type: "plan_updated",
    actor: "orchestrator",
    ns: [],
    payload: {
      todos: [
        {
          content: "Inspect orders, order_items, and customers schema",
          status: "completed",
        },
        {
          content: "Query Q2 vs Q3 2018 revenue per state via sql_writer",
          status: "completed",
        },
        {
          content: "Audit join grain & date bounds via critic subagent",
          status: "completed",
        },
        {
          content: "Synthesize executive answer with provenance",
          status: "completed",
        },
      ],
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 4,
    timestamp: "2026-12-03T18:10:03Z",
    event_type: "tool_call_started",
    actor: "orchestrator",
    ns: [],
    payload: {
      tool: "describe_schema",
      args: { table_names: ["orders", "order_items", "customers"] },
      tool_call_id: "tc_schema_1",
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 5,
    timestamp: "2026-12-03T18:10:04Z",
    event_type: "tool_call_finished",
    actor: "orchestrator",
    ns: [],
    payload: {
      tool: "describe_schema",
      tool_call_id: "tc_schema_1",
      output_preview: JSON.stringify({
        orders: ["order_id", "customer_id", "order_status", "order_purchase_timestamp"],
        order_items: ["order_id", "order_item_id", "price", "freight_value"],
        customers: ["customer_id", "customer_unique_id", "customer_state"],
      }),
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 6,
    timestamp: "2026-12-03T18:10:05Z",
    event_type: "subagent_started",
    actor: "orchestrator",
    ns: [],
    payload: {
      subagent: "sql_writer",
      subagent_instance: "sql_writer #1",
      description:
        "Compute Q2 2018 vs Q3 2018 revenue by customer_state using SUM(order_items.price), excluding canceled and unavailable orders.",
      tool_call_id: "tc_sa_sql_1",
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 7,
    timestamp: "2026-12-03T18:10:06Z",
    event_type: "tool_call_started",
    actor: "sql_writer",
    ns: ["tools:sql_writer"],
    payload: {
      tool: "run_sql",
      args: { sql: "SELECT customer_state, SUM(price) FROM orders JOIN order_items USING (order_id) GROUP BY 1" },
      tool_call_id: "tc_sql_err",
      parent_tool_call_id: "tc_sa_sql_1",
      subagent: "sql_writer",
      subagent_instance: "sql_writer #1",
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 8,
    timestamp: "2026-12-03T18:10:07Z",
    event_type: "sql_executed",
    actor: "sql_writer",
    ns: ["tools:sql_writer"],
    payload: {
      ok: false,
      sql: "SELECT customer_state, SUM(price) FROM orders JOIN order_items USING (order_id) GROUP BY 1",
      elapsed_ms: 14.2,
      error:
        'Binder Error: Referenced column "customer_state" not found in FROM clause!\n    at bind_expression (duckdb/planner/binder.cpp:412:9)\n    at resolve_join (agent/tools/db_tools.py:118:21)\n    at execute_readonly (agent/guardrails.py:64:13)',
      tool_call_id: "tc_sql_err",
      parent_tool_call_id: "tc_sa_sql_1",
      subagent: "sql_writer",
      subagent_instance: "sql_writer #1",
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 9,
    timestamp: "2026-12-03T18:10:08Z",
    event_type: "tool_call_started",
    actor: "sql_writer",
    ns: ["tools:sql_writer"],
    payload: {
      tool: "run_sql",
      args: {
        sql: "WITH state_q AS (\n  SELECT c.customer_state,\n    SUM(CASE WHEN o.order_purchase_timestamp >= '2018-04-01' AND o.order_purchase_timestamp < '2018-07-01' THEN oi.price ELSE 0 END) AS q2_rev,\n    SUM(CASE WHEN o.order_purchase_timestamp >= '2018-07-01' AND o.order_purchase_timestamp < '2018-10-01' THEN oi.price ELSE 0 END) AS q3_rev\n  FROM orders o\n  JOIN customers c ON o.customer_id = c.customer_id\n  JOIN order_items oi ON o.order_id = oi.order_id\n  WHERE o.order_status NOT IN ('canceled', 'unavailable')\n  GROUP BY c.customer_state\n)\nSELECT customer_state, ROUND(q2_rev, 2) AS q2_revenue, ROUND(q3_rev, 2) AS q3_revenue, ROUND(q3_rev - q2_rev, 2) AS revenue_change\nFROM state_q\nORDER BY revenue_change ASC\nLIMIT 5",
      },
      tool_call_id: "tc_sql_ok",
      parent_tool_call_id: "tc_sa_sql_1",
      subagent: "sql_writer",
      subagent_instance: "sql_writer #1",
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 10,
    timestamp: "2026-12-03T18:10:09Z",
    event_type: "sql_executed",
    actor: "sql_writer",
    ns: ["tools:sql_writer"],
    payload: {
      ok: true,
      sql: "WITH state_q AS (\n  SELECT c.customer_state,\n    SUM(CASE WHEN o.order_purchase_timestamp >= '2018-04-01' AND o.order_purchase_timestamp < '2018-07-01' THEN oi.price ELSE 0 END) AS q2_rev,\n    SUM(CASE WHEN o.order_purchase_timestamp >= '2018-07-01' AND o.order_purchase_timestamp < '2018-10-01' THEN oi.price ELSE 0 END) AS q3_rev\n  FROM orders o\n  JOIN customers c ON o.customer_id = c.customer_id\n  JOIN order_items oi ON o.order_id = oi.order_id\n  WHERE o.order_status NOT IN ('canceled', 'unavailable')\n  GROUP BY c.customer_state\n)\nSELECT customer_state, ROUND(q2_rev, 2) AS q2_revenue, ROUND(q3_rev, 2) AS q3_revenue, ROUND(q3_rev - q2_rev, 2) AS revenue_change\nFROM state_q\nORDER BY revenue_change ASC\nLIMIT 5",
      columns: ["customer_state", "q2_revenue", "q3_revenue", "revenue_change"],
      rows: [
        ["SP", 1184210.45, 742190.12, -442020.33],
        ["RJ", 349120.8, 211450.25, -137670.55],
        ["MG", 312405.15, 198310.4, -114094.75],
        ["RS", 148200.0, 92105.6, -56094.4],
        ["PR", 131880.3, 86410.15, -45470.15],
      ],
      row_count: 5,
      elapsed_ms: 48.6,
      table_file: "run_showcase_01_1.json",
      csv_path: "/results/sql_showcase_01.csv",
      tool_call_id: "tc_sql_ok",
      parent_tool_call_id: "tc_sa_sql_1",
      subagent: "sql_writer",
      subagent_instance: "sql_writer #1",
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 11,
    timestamp: "2026-12-03T18:10:10Z",
    event_type: "subagent_finished",
    actor: "orchestrator",
    ns: [],
    payload: {
      subagent: "sql_writer",
      subagent_instance: "sql_writer #1",
      tool_call_id: "tc_sa_sql_1",
      output:
        "Verified Q2 vs Q3 2018 revenue across all states. São Paulo (SP) dropped the most (-442,020.33 BRL), primarily because Olist data ends in early September 2018.",
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 12,
    timestamp: "2026-12-03T18:10:11Z",
    event_type: "subagent_started",
    actor: "orchestrator",
    ns: [],
    payload: {
      subagent: "critic",
      subagent_instance: "critic #1",
      description:
        "Audit the SQL for payment fan-out, canceled order filtering, and customer_state grain.",
      tool_call_id: "tc_sa_critic_1",
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 13,
    timestamp: "2026-12-03T18:10:12Z",
    event_type: "subagent_finished",
    actor: "orchestrator",
    ns: [],
    payload: {
      subagent: "critic",
      subagent_instance: "critic #1",
      tool_call_id: "tc_sa_critic_1",
      output:
        "VERDICT: PASS — Query aggregates order_items.price (avoiding order_payments fan-out), joins customers 1:1 on customer_id, and excludes canceled/unavailable orders.",
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 14,
    timestamp: "2026-12-03T18:10:12Z",
    event_type: "critic_verdict",
    actor: "critic",
    ns: [],
    payload: {
      verdict: "PASS",
      details:
        "Avoids order_payments fan-out, enforces orders.order_status NOT IN ('canceled', 'unavailable'), and uses orders.order_purchase_timestamp.",
      parent_tool_call_id: "tc_sa_critic_1",
      subagent_instance: "critic #1",
    },
  },
  {
    run_id: DEMO_RUN_1,
    seq: 15,
    timestamp: "2026-12-03T18:10:13Z",
    event_type: "run_finished",
    actor: "orchestrator",
    ns: [],
    payload: {
      elapsed_ms: 4120,
      interrupted: false,
      sql_count: 2,
      token_usage: {
        input_tokens: 4820,
        output_tokens: 910,
        reasoning_tokens: 640,
        total_tokens: 6370,
        context_tokens: 6370,
      },
      answer:
        "São Paulo (`SP`) recorded the largest quarter-over-quarter revenue drop from Q2 to Q3 2018.\n\n### Summary Results\n\n| State | Q2 2018 Revenue | Q3 2018 Revenue | Change |\n|---|---|---|---|\n| SP | 1,184,210.45 | 742,190.12 | -442,020.33 |\n| RJ | 349,120.80 | 211,450.25 | -137,670.55 |\n| MG | 312,405.15 | 198,310.40 | -114,094.75 |\n\n### Provenance\n\n- **Tables joined:** `orders`, `order_items`, `customers`\n- **Semantic rules:** `metrics.yaml` (`revenue`, `valid_order_filter`, `default_date_column`)\n- **Caveat:** Q3 2018 has partial coverage in Olist (orders taper off after August 2018).",
    },
  },
];

export const SANDBOX_TURNS: ChatTurn[] = [
  {
    id: "showcase_turn_1",
    run_id: DEMO_RUN_1,
    thread_id: "thread_showcase",
    question: "Which state had the biggest drop in revenue from Q2 to Q3 2018?",
    model: "nvidia/nemotron-3.5-lightning:free",
    flags: {
      enable_critic: true,
      enable_semantic_layer: true,
      enable_clarification: true,
      enable_memory: true,
    },
    status: "done",
    events: SANDBOX_EVENTS_1,
    elapsed_ms: 4120,
    checkpoint_label: "Q2 vs Q3 2018 revenue verified",
    answer: String(SANDBOX_EVENTS_1.at(-1)?.payload?.answer || ""),
  },
  {
    id: "showcase_turn_2",
    run_id: DEMO_RUN_2,
    thread_id: "thread_showcase",
    question:
      "Check full-scan cross join cost on geolocation before running the city breakdown.",
    model: "nvidia/nemotron-3.5-lightning:free",
    flags: {
      enable_critic: true,
      enable_semantic_layer: true,
      enable_clarification: true,
      enable_memory: true,
    },
    status: "done",
    events: [
      {
        run_id: DEMO_RUN_2,
        seq: 1,
        timestamp: "2026-12-03T18:11:00Z",
        event_type: "run_started",
        actor: "orchestrator",
        ns: [],
        payload: {
          question:
            "Check full-scan cross join cost on geolocation before running the city breakdown.",
          model: "nvidia/nemotron-3.5-lightning:free",
          thread_id: "thread_showcase",
          flags: {
            enable_critic: true,
            enable_semantic_layer: true,
            enable_clarification: true,
            enable_memory: true,
          },
        },
      },
      {
        run_id: DEMO_RUN_2,
        seq: 2,
        timestamp: "2026-12-03T18:11:01Z",
        event_type: "reasoning",
        actor: "orchestrator",
        ns: [],
        payload: {
          duration_s: 1.2,
          text: "Joining customers to geolocation directly without aggregating geolocation (1,000,163 rows) by zip_code_prefix causes an M:N fan-out. Requesting user confirmation via Confirmation guardrail before executing.",
        },
      },
      {
        run_id: DEMO_RUN_2,
        seq: 3,
        timestamp: "2026-12-03T18:11:02Z",
        event_type: "run_finished",
        actor: "orchestrator",
        ns: [],
        payload: {
          elapsed_ms: 1240,
          interrupted: false,
          sql_count: 0,
          token_usage: {
            input_tokens: 1840,
            output_tokens: 210,
            total_tokens: 2050,
            context_tokens: 6810,
          },
          answer: "",
        },
      },
    ],
    elapsed_ms: 1240,
    answer: "",
    approval: {
      id: "apr_geo_1",
      toolName: "run_sql",
      command:
        "EXPLAIN SELECT c.customer_city, AVG(g.geolocation_lat) FROM customers c JOIN geolocation g ON c.customer_zip_code_prefix = g.geolocation_zip_code_prefix GROUP BY 1",
      description:
        "High-cardinality join detected against geolocation (1,000,163 rows). Approve pre-aggregated read-only query?",
      status: "approval-requested",
      approvedText:
        "Pre-aggregated `geolocation` by `geolocation_zip_code_prefix` before joining `customers`. Scan stayed within read-only row limits.",
      deniedText:
        "Skipped high-cardinality `geolocation` join. Keeping state-level granularity from `customers` only.",
    },
  },
];

export const SANDBOX_TRACES: TraceSummary[] = [
  {
    run_id: DEMO_RUN_1,
    question: "Which state had the biggest drop in revenue from Q2 to Q3 2018?",
    model: "nvidia/nemotron-3.5-lightning:free",
    timestamp: "2026-12-03T18:10:00Z",
    flags: {
      enable_critic: true,
      enable_semantic_layer: true,
      enable_clarification: true,
      enable_memory: true,
    },
  },
];

export const SANDBOX_THREADS: ThreadSummary[] = [
  {
    thread_id: "thread_showcase",
    title: "Q2 vs Q3 2018 Revenue Drop + Fan-Out Guardrail",
    model: "nvidia/nemotron-3.5-lightning:free",
    run_ids: [DEMO_RUN_1, DEMO_RUN_2],
    status: "done",
    updated_at: "2026-12-03T18:11:02Z",
  },
];

export const DEFAULT_SMOKE_SUITE: SmokeSuiteResult = {
  ok: true,
  passed: 6,
  failed: 0,
  total: 6,
  duration: "4.10s",
  cases: [
    { name: "test_guardrails_blocks_writes", status: "passed" },
    { name: "test_db_tools_read_only", status: "passed" },
    { name: "test_build_agent_compiles", status: "passed" },
    {
      name: "test_prompts_are_dataset_agnostic_when_semantic_layer_disabled",
      status: "passed",
    },
    { name: "test_plotly_ast_guardrails_and_rendering", status: "passed" },
    { name: "test_concurrent_subagent_tool_tagging", status: "passed" },
  ],
};

export const EVAL_SUITES = [
  {
    name: "tests/test_smoke.py",
    tests: DEFAULT_SMOKE_SUITE.cases,
  },
  {
    name: "evals/checks/sql_guardrails.py",
    tests: [
      { name: "rejects_drop_delete_update_ddl", status: "passed" as const },
      { name: "enforces_read_only_duckdb_mode", status: "passed" as const },
      { name: "caps_rows_at_max_sql_rows_200", status: "passed" as const },
    ],
  },
  {
    name: "evals/checks/semantic_layer.py",
    tests: [
      { name: "revenue_uses_order_items_price", status: "passed" as const },
      { name: "excludes_canceled_and_unavailable", status: "passed" as const },
      {
        name: "catches_payment_join_fanout",
        status: "failed" as const,
        error:
          "Expected pre-aggregated order_payments CTE before joining order_items\n  at check_join_fanout (evals/checks/semantic_layer.py:84:12)",
      },
    ],
  },
];

export const ABLATION_CHART_DATA = [
  { config: "Fast", execMatch: 54, semanticCompliance: 48, latencySec: 2.1 },
  { config: "Balanced", execMatch: 78, semanticCompliance: 92, latencySec: 3.4 },
  { config: "Thorough", execMatch: 89, semanticCompliance: 97, latencySec: 5.2 },
];
