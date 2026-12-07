"use client";

import Link from "next/link";
import {
  ScrollProgress,
  ScrollProgressProvider,
} from "@animate-ui/react/primitives/scroll-progress";
import {
  TypingText,
  TypingTextCursor,
} from "@animate-ui/react/primitives/texts/typing";
import CloudSky from "@/components/landing/CloudSky";
import { TypingKeyboard } from "@/components/landing/TypingKeyboard";
import { TextReveal } from "@/components/landing/TextReveal";
import { ScrollReveal } from "@/components/landing/ScrollReveal";
import { HighlightGrid } from "@/components/ui/highlight-grid";
import { MarkerText } from "@/components/landing/MarkerText";
import { TapReveal } from "@/components/landing/TapReveal";
import { FaqAccordion } from "@/components/landing/FaqAccordion";
import Threads from "@/components/landing/Threads";
import { ArrowRight, BookOpen, Terminal } from "lucide-react";
import { AgentBentoGrid } from "@/components/ui/agent-bento-grid";

const STACK_ROWS = [
  [
    { label: "Next.js 16.5", category: "Playground UI", logo: "/logos/brand/nextdotjs.svg" },
    { label: "FastAPI", category: "SSE + REST API", logo: "/logos/brand/fastapi.svg" },
    { label: "DeepAgents", category: "Orchestrator", logo: "/logos/brand/deepagents.png" },
    { label: "DuckDB", category: "Olist 9 Tables", logo: "/logos/brand/duckdb.svg" },
  ],
  [
    { label: "LangGraph", category: "Agent State", logo: "/logos/brand/langgraph.svg" },
    { label: "Langfuse v5", category: "Traces & Evals", logo: "/logos/brand/langfuse-icon.svg" },
    { label: "Python", category: "Eval Harness", logo: "/logos/brand/python.svg" },
    { label: "Plotly", category: "Sandboxed Charts", logo: "/logos/brand/plotly.svg" },
  ],
  [
    { label: "Pytest", category: "15+ Unit Tests", logo: "/logos/brand/pytest.svg" },
    { label: "SQLite", category: "Checkpoints", logo: "/logos/brand/sqlite.svg" },
    { label: "Tailwind CSS", category: "Styling", logo: "/logos/brand/tailwindcss.svg" },
    { label: "shadcn/ui", category: "Components", logo: "/logos/brand/shadcnui.svg" },
  ],
];

const FAQS = [
  {
    question: "Why does EvalLens exist if most Text-to-SQL demos already run SQL?",
    answer:
      "Execution alone misses silent wrong answers: join fan-out (e.g. order_items × order_payments), wrong date grain, and missing canceled-order filters. EvalLens pairs an AST checker, a DuckDB Verifier Judge, and statistical calibration to catch them.",
  },
  {
    question: "What is Rogan-Gladen correction in calibration.py?",
    answer:
      "Even a calibrated LLM judge has non-zero false positive and false negative rates (TPR/TNR). Rogan-Gladen prevalence correction adjusts raw judge pass rates using measured TPR/TNR and computes percentile bootstrap 95% confidence intervals.",
  },
  {
    question: "How is pass@k different from pass^k?",
    answer:
      "pass@k measures whether at least 1 of k runs succeeds (capability), while pass^k measures whether all k runs succeed (reliability). EvalLens tracks both across multi-turn trajectories.",
  },
  {
    question: "How do I run the evaluation suite locally?",
    answer:
      "Run `pytest -v` for deterministic unit tests, or `python -m evals.run_langfuse_eval --preset fast --split dev` to execute the 50-case dev split against Langfuse.",
  },
];

export default function HomePage() {
  return (
    <ScrollProgressProvider global>
      <ScrollProgress className="fixed inset-x-0 top-0 z-50 h-1 bg-amber-500" />

      <div className="min-h-screen bg-background text-foreground">
        {/* Top Nav */}
        <header className="fixed inset-x-0 top-0 z-40">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
            <Link href="/" className="font-mono text-sm sm:text-base font-bold tracking-tight text-white">
              eval<span className="text-amber-400">_lens</span>
            </Link>
            <nav className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm font-medium text-white/85">
              <Link href="/" className="text-white transition">
                Home
              </Link>
              <Link href="/blog" className="hover:text-white transition">
                Blog
              </Link>
              <Link
                href="/chat"
                className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
              >
                Playground
              </Link>
              <a
                href="https://github.com/Anshu666666/agent-eval"
                target="_blank"
                rel="noreferrer"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/30 px-3 py-1 font-mono text-xs text-white backdrop-blur-sm transition hover:bg-black/50"
              >
                GitHub
              </a>
            </nav>
          </div>
        </header>

        {/* Hero Section (CloudSky + TypingText) */}
        <section className="relative z-10 flex min-h-[78vh] w-full items-center justify-center overflow-hidden border-b border-border">
          <div className="absolute inset-0 z-0">
            <CloudSky
              background="#1B3B6F"
              baseColor="#B4D2F0"
              accentColor="#FFFFFF"
              density={85}
              speed={55}
            />
          </div>

          <div className="relative z-10 mx-auto max-w-4xl px-5 py-20 text-left sm:px-6 sm:text-center text-white drop-shadow-sm">
            <p className="mb-3 inline-block rounded-full border border-amber-300/30 bg-black/25 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.2em] text-amber-300 backdrop-blur-xs sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:text-xs sm:tracking-[0.25em]">
              eval_lens · Text-to-SQL &amp; Evaluation Harness
            </p>

            <h1 className="flex min-h-[4.5rem] items-center justify-start text-4xl font-extrabold tracking-tight sm:mx-auto sm:justify-center sm:text-6xl">
              <TypingText
                text={["Measure.", "Calibrate.", "Verify."]}
                loop
                duration={90}
                holdDelay={1400}
              >
                <TypingTextCursor />
              </TypingText>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-white/85 sm:text-lg">
              Most agent demos stop at &ldquo;the SQL ran.&rdquo; EvalLens measures{" "}
              <span className="font-semibold text-white">silent wrong answers</span>,{" "}
              <span className="font-semibold text-white">sqlglot AST compliance</span>, and{" "}
              <span className="font-semibold text-white">statistical judge calibration</span>{" "}
              over ~100k Olist orders.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-start gap-3 sm:justify-center sm:gap-4">
              <Link
                href="/chat"
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
              >
                <Terminal className="h-4 w-4" />
                Open Playground
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/blog"
                className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-black/35 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-black/55"
              >
                <BookOpen className="h-4 w-4" />
                Read Architecture Blog
              </Link>
            </div>
          </div>
        </section>

        {/* Interactive Typing Keyboard (Asymmetric offset on mobile) */}
        <section className="mx-auto max-w-4xl px-5 py-16 sm:px-6 sm:py-20">
          <div className="mb-6 text-left sm:text-center">
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
              Natural Language to Verified SQL
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight">
              Ask complex analytical questions. Audit every join.
            </h2>
          </div>
          <div className="relative">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 font-mono text-[11px] text-amber-400 sm:hidden">
              <span>●</span> Live DuckDB + AST Audit
            </div>
            <TypingKeyboard
              autoTypeText="Compare monthly revenue vs. canceled-order rate by Brazilian state for 2018"
              typingSpeed={[35, 80]}
              className="-rotate-1 sm:rotate-0"
            />
          </div>
        </section>

        {/* Scroll TextReveal (Left-accented editorial quote on mobile) */}
        <section className="mx-auto max-w-3xl px-5 py-12 sm:px-6 sm:py-16">
          <div className="border-l-2 border-amber-500/60 pl-4 sm:border-l-0 sm:pl-0">
            <TextReveal
              body="A query that runs without errors can still double-count payments, ignore canceled orders, or join at the wrong grain. Rigorous evaluation catches what syntax checks miss."
            />
          </div>
        </section>

        {/* Core Capabilities Bento (ScrollReveal) */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <ScrollReveal>
            {(isActive) => (
              <div
                className={`transition-all duration-700 ${
                  isActive ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
                }`}
              >
                <div className="mb-10 text-center">
                  <p className="font-mono text-xs uppercase tracking-widest text-amber-500">
                    Evaluation &amp; Observability Stack
                  </p>
                  <h2 className="mt-2 text-3xl font-bold tracking-tight">
                    Four-layer verification pipeline
                  </h2>
                </div>

                <AgentBentoGrid className="my-4" />
              </div>
            )}
          </ScrollReveal>
        </section>

        {/* MarkerText Key Findings + TapReveal (Asymmetric split on mobile) */}
        <section className="mx-auto max-w-4xl px-5 py-14 sm:px-6 sm:py-16">
          <div className="rounded-2xl border border-border border-l-4 border-l-amber-500 bg-card p-6 sm:border-l sm:p-8">
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
              Day 1 Error Analysis · 50 Dev Cases
            </p>
            <p className="mt-4 text-lg leading-relaxed text-foreground sm:text-xl">
              True agent accuracy reached <MarkerText>36 / 43 (83.7%)</MarkerText> verifiable
              cases, uncovering <MarkerText>4 silent wrong-answer bugs</MarkerText> where SQL
              ran cleanly, and resolving <MarkerText>14 / 18</MarkerText> initial harness false
              negatives.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4 sm:justify-end">
              <TapReveal
                label="Repository & Dataset"
                value="github.com/Anshu666666/agent-eval · Olist DuckDB (CC BY-NC-SA 4.0)"
              />
            </div>
          </div>
        </section>

        {/* HighlightGrid: Main Libraries */}
        <section className="mx-auto max-w-5xl px-6 py-16">
          <div className="mb-8">
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
              Built With
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">
              Core Libraries &amp; Infrastructure
            </h2>
          </div>
          <HighlightGrid rows={STACK_ROWS} />
        </section>

        {/* FAQ */}
        <section className="mx-auto max-w-4xl px-6 py-16">
          <FaqAccordion items={FAQS} />
        </section>

        {/* Footer with Threads WebGL2 Background */}
        <footer className="relative mt-12 overflow-hidden border-t border-border bg-zinc-950 text-white">
          <div className="absolute inset-0 opacity-45">
            <Threads
              color={[0.83, 0.64, 0.35]}
              accentColor={[0.93, 0.95, 0.96]}
              amplitude={1.4}
              lineCount={70}
            />
          </div>
          <div className="relative z-10 mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-14 sm:flex-row">
            <div>
              <div className="font-mono text-lg font-bold">
                eval<span className="text-amber-400">_lens</span>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Built by <span className="font-mono text-zinc-200">@Anshu666666</span> · Text-to-SQL &amp; Visual Analytics Agent
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-5 text-sm text-zinc-300">
              <Link href="/blog" className="hover:text-white">Architecture</Link>
              <Link href="/chat" className="hover:text-white">Playground</Link>
              <Link href="/privacy" className="hover:text-white">Privacy</Link>
              <Link href="/terms" className="hover:text-white">Terms</Link>
            </div>
          </div>
        </footer>

        {/* Sticky Mobile CTA */}
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-border bg-background/90 px-4 py-2.5 backdrop-blur-md sm:hidden">
          <span className="font-mono text-xs text-muted-foreground">eval_lens · Olist</span>
          <Link
            href="/chat"
            className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950"
          >
            Open Playground
          </Link>
        </div>
      </div>
    </ScrollProgressProvider>
  );
}
