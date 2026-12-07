import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center text-foreground">
      <p className="font-mono text-xs uppercase tracking-widest text-amber-500">
        404 · Route Not Found
      </p>
      <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">
        Page not found
      </h1>
      <p className="mt-3 max-w-md text-sm text-muted-foreground">
        The requested route does not exist in eval_lens. Return to the landing page or open the
        interactive playground.
      </p>
      <div className="mt-6 flex gap-3">
        <Link
          href="/"
          className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400"
        >
          Back Home
        </Link>
        <Link
          href="/chat"
          className="rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-card"
        >
          Open Playground
        </Link>
      </div>
    </div>
  );
}
