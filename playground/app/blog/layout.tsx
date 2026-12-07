import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Architecture Blog • eval_lens",
  description:
    "How EvalLens catches silent wrong answers in Text-to-SQL using sqlglot AST checks, DuckDB Verifier Judges, and Rogan-Gladen calibration.",
};

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return children;
}
