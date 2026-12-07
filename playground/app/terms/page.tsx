import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Use • eval_lens",
  description: "Terms of use for the eval_lens Text-to-SQL & Evaluation Harness.",
};

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16 text-foreground">
      <Link href="/" className="font-mono text-xs text-amber-500 hover:underline">
        ← Back to eval_lens
      </Link>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight">Terms of Use</h1>
      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
        eval_lens is provided as-is for non-commercial research, learning, and evaluation
        benchmarking. The underlying Olist Brazilian E-Commerce dataset is attributed under CC
        BY-NC-SA 4.0.
      </p>
    </main>
  );
}
