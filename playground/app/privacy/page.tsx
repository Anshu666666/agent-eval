import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy • eval_lens",
  description: "Privacy policy for the eval_lens Text-to-SQL & Evaluation Harness.",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16 text-foreground">
      <Link href="/" className="font-mono text-xs text-amber-500 hover:underline">
        ← Back to eval_lens
      </Link>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight">Privacy Policy</h1>
      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
        eval_lens is an open-source educational and portfolio project built over the public Olist
        Brazilian E-Commerce dataset (CC BY-NC-SA 4.0). No personal user accounts or third-party
        advertising trackers are used. Local SQLite checkpoints and Langfuse traces are stored only
        for evaluation and debugging purposes.
      </p>
    </main>
  );
}
