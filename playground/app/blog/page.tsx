"use client";

import Link from "next/link";
import {
  ScrollProgress,
  ScrollProgressProvider,
} from "@animate-ui/react/primitives/scroll-progress";
import { MarkerText } from "@/components/landing/MarkerText";
import { ArrowLeft, Terminal } from "lucide-react";

export default function BlogPage() {
  return (
    <ScrollProgressProvider global>
      <ScrollProgress className="fixed inset-x-0 top-0 z-50 h-1 bg-amber-500" />

      <div className="min-h-screen bg-background text-foreground">
        <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-6">
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-mono text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              eval_lens
            </Link>
            <Link
              href="/chat"
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              <Terminal className="h-3.5 w-3.5" />
              Open Playground
            </Link>
          </div>
        </header>

        <article className="mx-auto max-w-4xl px-6 py-16">
          <p className="font-mono text-xs uppercase tracking-widest text-amber-500">
            Architecture &amp; Engineering Notes
          </p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">
            How EvalLens Catches Silent Wrong Answers in Text-to-SQL
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
            Most Text-to-SQL demos stop at &ldquo;the query executed without throwing an
            exception.&rdquo; EvalLens is built around a stricter premise: a syntactically valid
            query can still silently double-count revenue, join at the wrong grain, or ignore
            canceled orders.
          </p>

          <figure className="my-12 overflow-hidden rounded-2xl border border-border bg-white p-3 shadow-sm">
            <img
              src="/architecture-high-level.svg"
              alt="EvalLens High-Level System Architecture"
              className="w-full h-auto"
            />
            <figcaption className="mt-3 text-center font-mono text-xs text-zinc-500">
              Fig 1. EvalLens end-to-end runtime: FastAPI SSE, DeepAgents subagents, and the
              5-stage Evaluation &amp; Calibration Harness.
            </figcaption>
          </figure>

          <section className="space-y-4 py-6">
            <h2 className="text-2xl font-bold tracking-tight">
              1. The 4 Silent Wrong-Answer Bugs
            </h2>
            <p className="leading-relaxed text-muted-foreground">
              During Day 1 error analysis on the 50-case <code className="font-mono text-foreground">dev</code> split,
              we achieved <MarkerText>36 / 43 (83.7%)</MarkerText> verifiable accuracy and
              isolated <MarkerText>4 silent wrong-answer bugs</MarkerText> (<code className="font-mono">olist-017</code>,{" "}
              <code className="font-mono">olist-039</code>, <code className="font-mono">olist-051</code>,{" "}
              <code className="font-mono">olist-064</code>) where DuckDB returned clean tables
              that were semantically wrong—such as joining <code className="font-mono">order_items</code> directly
              to <code className="font-mono">order_payments</code> without pre-aggregating multi-payment orders.
            </p>
          </section>

          <section className="space-y-4 py-6">
            <h2 className="text-2xl font-bold tracking-tight">
              2. Resolving Eval Harness False Negatives
            </h2>
            <p className="leading-relaxed text-muted-foreground">
              <MarkerText>14 / 18</MarkerText> initial Tier A/B execution failures were not
              agent bugs—they were harness strictness bugs: extra informative columns,{" "}
              <code className="font-mono">TIMESTAMP</code> vs <code className="font-mono">DATE</code>{" "}
              formatting, percentage vs fraction scaling, and Tier B multi-part queries. All four
              were resolved in <code className="font-mono">evals/evaluators.py</code>.
            </p>
          </section>

          <section className="space-y-4 py-6">
            <h2 className="text-2xl font-bold tracking-tight">
              3. Judge Calibration &amp; Trajectory Reliability
            </h2>
            <p className="leading-relaxed text-muted-foreground">
              For open-ended Tier C responses, <code className="font-mono">verifier_judge_evaluator</code>{" "}
              extracts numerical claims from prose and runs read-only DuckDB{" "}
              <code className="font-mono">SELECT</code> queries to verify them.{" "}
              <code className="font-mono">calibration.py</code> then computes TPR/TNR, Cohen&apos;s{" "}
              &kappa;, Rogan-Gladen prevalence correction, and percentile bootstrap 95% CIs,
              while <code className="font-mono">trajectory_evals.py</code> tracks{" "}
              <code className="font-mono">pass@k</code> vs. <code className="font-mono">pass^k</code>.
            </p>
          </section>
        </article>
      </div>
    </ScrollProgressProvider>
  );
}
