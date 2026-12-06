import type {
  AblationFlags,
  ChatTurn,
  EffortLevel,
  RunEvent,
} from "@/lib/types"

export function createTurnId(): string {
  return `turn_${Date.now()}`
}

export function getMonotonicNow(): number {
  return performance.now()
}

export async function runSandboxSimulation(params: {
  turnId: string
  question: string
  selectedModelId: string
  effort: EffortLevel
  flags: AblationFlags
  resumeValue?: string
  signal: AbortSignal
  onUpdateTurn: (
    turnId: string,
    updater: (prev: ChatTurn) => ChatTurn
  ) => void
}): Promise<void> {
  const {
    turnId,
    question,
    selectedModelId,
    effort,
    flags,
    resumeValue,
    signal,
    onUpdateTurn,
  } = params

  const qLower = question.toLowerCase()
  const isAmbiguous =
    !resumeValue &&
    flags.enable_clarification &&
    (qLower.includes("recent sales") || qLower.includes("ambiguous"))
  const isUnanswerable =
    qLower.includes("profit margin") || qLower.includes("cost of goods")

  const pushEvent = (partial: Omit<RunEvent, "run_id" | "timestamp">) => {
    if (signal.aborted) return
    const ev: RunEvent = {
      run_id: `sandbox_${turnId}`,
      timestamp: new Date().toISOString(),
      ...partial,
    }
    onUpdateTurn(turnId, (t) => ({
      ...t,
      events: [...t.events, ev],
    }))
  }

  const wait = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, ms)
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer)
          reject(new DOMException("Aborted", "AbortError"))
        },
        { once: true }
      )
    })

  const start = performance.now()
  pushEvent({
    seq: 1,
    event_type: "run_started",
    actor: "orchestrator",
    ns: [],
    payload: { question, model: selectedModelId, effort },
  })

  await wait(240)
  pushEvent({
    seq: 2,
    event_type: "plan_updated",
    actor: "orchestrator",
    ns: [],
    payload: {
      todos: [
        {
          content: "Inspect Olist DuckDB schema & cardinality",
          status: "in_progress",
        },
        {
          content: "Verify semantic rules in metrics.yaml",
          status: "pending",
        },
        {
          content: "Execute read-only SQL & critic check",
          status: "pending",
        },
      ],
    },
  })

  await wait(320)
  pushEvent({
    seq: 3,
    event_type: "reasoning",
    actor: "orchestrator",
    ns: [],
    payload: {
      text: isAmbiguous
        ? "The user asked for 'recent sales by region' without defining whether 'recent' refers to the latest complete quarter (Q2 2018) or trailing 90 days ending Aug 2018. Triggering Questionnaire HITL interrupt before querying."
        : isUnanswerable
          ? "Checking schema columns across orders, order_items, products, and order_payments. No wholesale_cost, unit_cost, or cogs columns exist in Olist. Must abstain cleanly instead of inventing margins."
          : `Applying semantic_layer rules (revenue = SUM(order_items.price), excluding canceled/unavailable). Using effort preset "${effort}".`,
    },
  })

  if (isAmbiguous) {
    await wait(220)
    onUpdateTurn(turnId, (t) => ({
      ...t,
      status: "interrupted",
      interrupt_question:
        "How should we define 'recent sales' and regional grouping for Olist (dataset spans Sep 2016 - Oct 2018)?",
      interrupt_options: [
        "Q2 vs Q3 2018 complete quarters by customer_state",
        "Last 90 complete days (Jun-Aug 2018) by macro-region",
        "Full year 2018 vs 2017 YoY by customer_state",
      ],
    }))
    return
  }

  await wait(280)
  pushEvent({
    seq: 4,
    event_type: "subagent_started",
    actor: "sql-analyst",
    ns: ["sql-analyst"],
    payload: {
      subagent: "sql-analyst",
      subagent_instance: "sql_live_1",
      instruction: "Run read-only analytical query on Olist DuckDB.",
    },
  })

  await wait(260)
  if (isUnanswerable) {
    pushEvent({
      seq: 5,
      event_type: "sql_executed",
      actor: "sql-analyst",
      ns: ["sql-analyst"],
      payload: {
        ok: true,
        sql: "DESCRIBE order_items;\nDESCRIBE products;",
        columns: ["column_name", "column_type"],
        rows: [
          ["price", "DOUBLE"],
          ["freight_value", "DOUBLE"],
          ["product_weight_g", "DOUBLE"],
        ],
        row_count: 3,
        elapsed_ms: 14,
        subagent: "sql-analyst",
        subagent_instance: "sql_live_1",
      },
    })
  } else {
    pushEvent({
      seq: 5,
      event_type: "sql_executed",
      actor: "sql-analyst",
      ns: ["sql-analyst"],
      payload: {
        ok: true,
        sql: "SELECT c.customer_state, ROUND(SUM(oi.price), 2) AS gmv_brl, COUNT(DISTINCT o.order_id) AS orders\nFROM orders o\nJOIN customers c ON o.customer_id = c.customer_id\nJOIN order_items oi ON o.order_id = oi.order_id\nWHERE o.order_status NOT IN ('canceled', 'unavailable')\n  AND o.order_purchase_timestamp >= '2018-01-01'\nGROUP BY 1\nORDER BY 2 DESC\nLIMIT 5;",
        columns: ["customer_state", "gmv_brl", "orders"],
        rows: [
          ["SP", 3182410.55, 22418],
          ["RJ", 894112.2, 6420],
          ["MG", 782904.1, 5912],
          ["PR", 392118.4, 2841],
          ["RS", 374802.15, 2790],
        ],
        row_count: 5,
        elapsed_ms: 34,
        subagent: "sql-analyst",
        subagent_instance: "sql_live_1",
      },
    })
  }

  await wait(240)
  pushEvent({
    seq: 6,
    event_type: "subagent_finished",
    actor: "sql-analyst",
    ns: ["sql-analyst"],
    payload: {
      subagent: "sql-analyst",
      subagent_instance: "sql_live_1",
      elapsed_ms: 520,
      answer: isUnanswerable
        ? "Schema check confirmed no wholesale cost / COGS column exists."
        : "Verified DuckDB read-only result.",
    },
  })

  if (flags.enable_critic) {
    await wait(180)
    pushEvent({
      seq: 7,
      event_type: "critic_verdict",
      actor: "critic",
      ns: ["critic"],
      payload: {
        passed: true,
        reason: isUnanswerable
          ? "Abstention check passed: refusal preserves analytical honesty when cost columns are absent."
          : "Query uses order_items.price grain cleanly without payment fan-out and filters canceled/unavailable orders.",
      },
    })
  }

  pushEvent({
    seq: 8,
    event_type: "plan_updated",
    actor: "orchestrator",
    ns: [],
    payload: {
      todos: [
        {
          content: "Inspect Olist DuckDB schema & cardinality",
          status: "completed",
        },
        {
          content: "Verify semantic rules in metrics.yaml",
          status: "completed",
        },
        {
          content: "Execute read-only SQL & critic check",
          status: "completed",
        },
      ],
    },
  })

  const finalAnswer = isUnanswerable
    ? `### Cannot Compute Profit Margin (Schema Gap)\n\nAfter inspecting \`order_items\` and \`products\` [1], the Olist dataset **does not contain product wholesale cost, COGS, or supplier margin fields**. Only customer \`price\` and \`freight_value\` are recorded.\n\nTo avoid fabricating ungrounded profitability figures, this query abstains under the **Tier D semantic guardrail**. If you would like **Gross Merchandise Value (GMV)** or **freight share by category** instead, I can compute those directly.`
    : `### Verified Olist 2018 State Revenue Summary${resumeValue ? ` (${resumeValue})` : ""}\n\nUsing **GMV (\`SUM(order_items.price)\`)** with canceled and unavailable orders excluded [1], **São Paulo (SP)** leads 2018 revenue cleanly without \`order_payments\` join fan-out [3]:\n\n| State | 2018 GMV (BRL) | Verified Orders |\n| :--- | ---: | ---: |\n| **SP** | R$ 3,182,410.55 | 22,418 |\n| **RJ** | R$ 894,112.20 | 6,420 |\n| **MG** | R$ 782,904.10 | 5,912 |\n| **PR** | R$ 392,118.40 | 2,841 |\n| **RS** | R$ 374,802.15 | 2,790 |\n\n*Note: Switch to **Live FastAPI (:8000)** in the top bar after starting the Python backend to query full live DuckDB splits [2].*`

  const elapsedMs = Math.round(performance.now() - start)
  pushEvent({
    seq: 9,
    event_type: "run_finished",
    actor: "orchestrator",
    ns: [],
    payload: { elapsed_ms: elapsedMs },
  })

  onUpdateTurn(turnId, (t) => ({
    ...t,
    status: "done",
    answer: finalAnswer,
    elapsed_ms: elapsedMs,
  }))
}
