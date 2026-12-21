# EvalLens — Blog Page · full source bundle

Route: `/blog`

The long-form architecture article: a single typography-first column with a sticky header, scroll progress bar, callout blocks, and inline code.

Everything this page needs is below: the route, the root layout, the theme CSS, and
the recursive source of every local component they import. No other local file has to
be opened to work on this page.

**Scope:** 11 files · 27.6 KB · 782 lines (~7k tokens).  
**Third-party packages:** pinned in `package.json` (reproduced below), imported normally, not inlined.  
**Import resolution:** all `@/…` and relative paths are expanded; 0 unresolved.

## Contents

1. Rules for editing
2. File tree
3. Import graph
4. Third-party packages in use
5. `package.json`
6. Full source
7. Page-specific notes

## 1. Rules for editing

1. Keep the App Router layout: `app/layout.tsx` wraps every route, `app/<route>/page.tsx` is the entry.
2. Keep `"use client"` where it already exists; those files use hooks, canvas, or `window`.
3. Do not add dependencies. The allowed set is exactly the `package.json` below.
4. Style with Tailwind utilities and the existing CSS variables in `globals.css`.
5. Keep accessibility: one `h1`, landmark elements, visible focus rings, `aria-*`, reduced-motion fallbacks.
6. Keep the copy factual (stack names, versions, benchmark figures); restyle freely, do not invent claims.

### Deliberately out of scope

`app/layout.tsx` renders `<WorkspaceGate />`, which mounts `components/workspace-client.tsx`
only on `/chat`, `/data`, `/evals`, `/traces`. It returns `null` on this route, so that
subtree is not part of this bundle. To typecheck the extracted files in isolation, add:

```tsx
// components/workspace-client.tsx — stub for the landing/blog bundle
export function WorkspaceClient() {
  return null;
}
```

## 2. File tree

```text
playground/
  app/blog/layout.tsx  (0.4 KB)
  app/blog/page.tsx  (5.4 KB)
  app/globals.css  (4.9 KB)
  app/layout.tsx  (1.9 KB)
  components/landing/GridPattern.tsx  (0.4 KB)
  components/landing/MarkerText.tsx  (0.7 KB)
  components/ui/button.tsx  (3.2 KB)
  components/ui/toast.tsx  (7.2 KB)
  components/ui/tooltip.tsx  (2.8 KB)
  components/theme-provider.tsx  (0.3 KB)
  components/workspace-gate.tsx  (0.4 KB)
```

## 3. Import graph

`local file` ← imported by

- `app/globals.css` ← `app/layout.tsx`
- `components/landing/GridPattern.tsx` ← `app/layout.tsx`
- `components/landing/MarkerText.tsx` ← `app/blog/page.tsx`
- `components/ui/button.tsx` ← `components/ui/toast.tsx`
- `components/ui/toast.tsx` ← `app/layout.tsx`
- `components/ui/tooltip.tsx` ← `app/layout.tsx`
- `components/theme-provider.tsx` ← `app/layout.tsx`
- `components/workspace-gate.tsx` ← `app/layout.tsx`

## 4. Third-party packages in use

| Package | Version | Imported by |
|---|---|---|
| `@animate-ui/react` | ^2.4.6 | `app/blog/page.tsx` |
| `@base-ui/react` | ^1.9.0 | `components/ui/button.tsx`, `components/ui/toast.tsx`, `components/ui/tooltip.tsx` |
| `class-variance-authority` | ^0.7.1 | `components/ui/button.tsx` |
| `cn` | ^0.5.2 | `components/ui/button.tsx`, `components/ui/toast.tsx`, `components/ui/tooltip.tsx` |
| `lucide-react` | ^1.87.0 | `app/blog/page.tsx`, `components/ui/toast.tsx` |
| `motion` | ^14.14.0 | `components/landing/MarkerText.tsx` |
| `next` | 16.5.0 | `app/blog/layout.tsx`, `app/blog/page.tsx`, `app/layout.tsx`, `components/workspace-gate.tsx` |
| `next-themes` | ^0.4.6 | `components/theme-provider.tsx` |
| `react` | 19.3.1 | `app/layout.tsx`, `components/ui/toast.tsx`, `components/theme-provider.tsx` |

## 5. package.json

```json
{
  "name": "playground",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "eslint"
  },
  "dependencies": {
    "@animate-ui/react": "^2.4.6",
    "@base-ui/react": "^1.9.0",
    "@phosphor-icons/react": "^2.1.10",
    "@shadcn/react": "^0.3.1",
    "@tanstack/react-table": "^9.3.1",
    "class-variance-authority": "^0.7.1",
    "clsx": "^2.1.1",
    "cmdk": "^1.1.1",
    "cn": "^0.5.2",
    "framer-motion": "^15.0.1",
    "lucide-react": "^1.87.0",
    "motion": "^14.14.0",
    "next": "16.5.0",
    "next-themes": "^0.4.6",
    "react": "19.3.1",
    "react-dom": "19.3.1",
    "react-markdown": "^10.1.0",
    "react-use": "^17.6.1",
    "recharts": "^3.8.0",
    "remark-gfm": "^4.0.1",
    "shadcn": "^4.24.0",
    "shiki": "^4.6.0",
    "tw-animate-css": "^1.4.0"
  },
  "devDependencies": {
    "@tailwindcss/turbopack": "4.3.3",
    "@types/node": "^20",
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "eslint": "^10",
    "eslint-config-next": "16.5.0",
    "tailwindcss": "4.3.3",
    "typescript": "^5"
  }
}
```

## 6. Full source

### 6.1 `app/blog/layout.tsx`

```tsx
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Architecture Blog • eval_lens",
  description:
    "How EvalLens catches silent wrong answers in Text-to-SQL using sqlglot AST checks, DuckDB Verifier Judges, and Rogan-Gladen calibration.",
};

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return children;
}
```

### 6.2 `app/blog/page.tsx`

```tsx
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
```

### 6.3 `app/globals.css`

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn/tailwind.css";

@custom-variant dark (&:is(.dark *));

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --font-sans: var(--font-sans);
  --font-mono: var(--font-geist-mono);
  --font-heading: var(--font-sans);
  --color-sidebar-ring: var(--sidebar-ring);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar: var(--sidebar);
  --color-chart-5: var(--chart-5);
  --color-chart-4: var(--chart-4);
  --color-chart-3: var(--chart-3);
  --color-chart-2: var(--chart-2);
  --color-chart-1: var(--chart-1);
  --color-ring: var(--ring);
  --color-input: var(--input);
  --color-border: var(--border);
  --color-destructive: var(--destructive);
  --color-accent-foreground: var(--accent-foreground);
  --color-accent: var(--accent);
  --color-muted-foreground: var(--muted-foreground);
  --color-muted: var(--muted);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-secondary: var(--secondary);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary: var(--primary);
  --color-popover-foreground: var(--popover-foreground);
  --color-popover: var(--popover);
  --color-card-foreground: var(--card-foreground);
  --color-card: var(--card);
  --radius-sm: calc(var(--radius) * 0.6);
  --radius-md: calc(var(--radius) * 0.8);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) * 1.4);
  --radius-2xl: calc(var(--radius) * 1.8);
  --radius-3xl: calc(var(--radius) * 2.2);
  --radius-4xl: calc(var(--radius) * 2.6);
}

:root {
  --background: oklch(1 0 0);
  --foreground: oklch(0.145 0 0);
  --card: oklch(1 0 0);
  --card-foreground: oklch(0.145 0 0);
  --popover: oklch(1 0 0);
  --popover-foreground: oklch(0.145 0 0);
  --primary: oklch(0.205 0 0);
  --primary-foreground: oklch(0.985 0 0);
  --secondary: oklch(0.97 0 0);
  --secondary-foreground: oklch(0.205 0 0);
  --muted: oklch(0.97 0 0);
  --muted-foreground: oklch(0.556 0 0);
  --accent: oklch(0.97 0 0);
  --accent-foreground: oklch(0.205 0 0);
  --destructive: oklch(0.577 0.245 27.325);
  --border: oklch(0.922 0 0);
  --input: oklch(0.922 0 0);
  --ring: oklch(0.708 0 0);
  --chart-1: oklch(0.87 0 0);
  --chart-2: oklch(0.556 0 0);
  --chart-3: oklch(0.439 0 0);
  --chart-4: oklch(0.371 0 0);
  --chart-5: oklch(0.269 0 0);
  --radius: 0.625rem;
  --sidebar: oklch(0.985 0 0);
  --sidebar-foreground: oklch(0.145 0 0);
  --sidebar-primary: oklch(0.205 0 0);
  --sidebar-primary-foreground: oklch(0.985 0 0);
  --sidebar-accent: oklch(0.97 0 0);
  --sidebar-accent-foreground: oklch(0.205 0 0);
  --sidebar-border: oklch(0.922 0 0);
  --sidebar-ring: oklch(0.708 0 0);
}

.dark {
  --background: oklch(0.145 0 0);
  --foreground: oklch(0.985 0 0);
  --card: oklch(0.205 0 0);
  --card-foreground: oklch(0.985 0 0);
  --popover: oklch(0.205 0 0);
  --popover-foreground: oklch(0.985 0 0);
  --primary: oklch(0.922 0 0);
  --primary-foreground: oklch(0.205 0 0);
  --secondary: oklch(0.269 0 0);
  --secondary-foreground: oklch(0.985 0 0);
  --muted: oklch(0.269 0 0);
  --muted-foreground: oklch(0.708 0 0);
  --accent: oklch(0.269 0 0);
  --accent-foreground: oklch(0.985 0 0);
  --destructive: oklch(0.704 0.191 22.216);
  --border: oklch(1 0 0 / 10%);
  --input: oklch(1 0 0 / 15%);
  --ring: oklch(0.556 0 0);
  --chart-1: oklch(0.87 0 0);
  --chart-2: oklch(0.556 0 0);
  --chart-3: oklch(0.439 0 0);
  --chart-4: oklch(0.371 0 0);
  --chart-5: oklch(0.269 0 0);
  --sidebar: oklch(0.205 0 0);
  --sidebar-foreground: oklch(0.985 0 0);
  --sidebar-primary: oklch(0.488 0.243 264.376);
  --sidebar-primary-foreground: oklch(0.985 0 0);
  --sidebar-accent: oklch(0.269 0 0);
  --sidebar-accent-foreground: oklch(0.985 0 0);
  --sidebar-border: oklch(1 0 0 / 10%);
  --sidebar-ring: oklch(0.556 0 0);
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  body {
    @apply bg-background text-foreground;
  }
  html {
    @apply font-sans;
  }
}

/* Allow document scrolling on landing & blog; internal panes handle their own overflow */
html,
body {
  min-height: 100%;
  overflow-x: hidden;
  overflow-y: auto;
}

/* Sleek custom scrollbars */
* {
  scrollbar-width: thin;
  scrollbar-color: rgba(155, 155, 155, 0.35) transparent;
}

*::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

*::-webkit-scrollbar-track {
  background: transparent;
}

*::-webkit-scrollbar-thumb {
  background-color: rgba(155, 155, 155, 0.35);
  border-radius: 9999px;
}

*::-webkit-scrollbar-thumb:hover {
  background-color: rgba(155, 155, 155, 0.55);
}

/* Smooth scrolling across internal panes to reduce jitter */
.overflow-y-auto {
  scroll-behavior: smooth;
}
```

### 6.4 `app/layout.tsx`

```tsx
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Suspense } from "react";
import { Toaster } from "@/components/ui/toast";
import { WorkspaceGate } from "@/components/workspace-gate";
import { GridPattern } from "@/components/landing/GridPattern";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "eval_lens • Text-to-SQL & Calibrated Evaluation Harness",
  description:
    "End-to-end Text-to-SQL & Visual Analytics Agent paired with sqlglot AST guardrails, DuckDB Verifier Judges, and Rogan-Gladen calibration.",
  icons: {
    icon: "/icon.svg",
  },
  openGraph: {
    title: "eval_lens • Text-to-SQL & Calibrated Evaluation Harness",
    description:
      "Measure silent wrong answers, AST compliance, and statistical judge calibration over 100k Olist orders.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider>
            <Toaster>
              <GridPattern />
              <Suspense fallback={null}>
                <WorkspaceGate />
              </Suspense>
              {children}
            </Toaster>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
```

### 6.5 `components/landing/GridPattern.tsx`

```tsx
"use client";

export function GridPattern({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-[1] bg-[linear-gradient(to_right,rgba(148,163,184,0.10)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.10)_1px,transparent_1px)] bg-[size:32px_32px] [mask-image:linear-gradient(180deg,black_40%,transparent)] ${className}`}
    />
  );
}
```

### 6.6 `components/landing/MarkerText.tsx`

```tsx
"use client";

import { motion } from "motion/react";

export function MarkerText({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={`relative inline-block px-1.5 py-0.5 ${className}`}>
      <motion.span
        aria-hidden="true"
        initial={{ scaleX: 0 }}
        whileInView={{ scaleX: 1 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-0 origin-left rounded bg-amber-400/25 dark:bg-amber-400/20"
      />
      <span className="relative z-10 font-semibold">{children}</span>
    </span>
  );
}
```

### 6.7 `components/ui/button.tsx`

```tsx
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
```

### 6.8 `components/ui/toast.tsx`

```tsx
"use client"

import * as React from "react"
import { Toast as ToastPrimitive } from "@base-ui/react/toast"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { XIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const toast = ToastPrimitive.createToastManager()

function ToastProvider({ ...props }: ToastPrimitive.Provider.Props) {
  return <ToastPrimitive.Provider {...props} />
}

function ToastPortal({ ...props }: ToastPrimitive.Portal.Props) {
  return <ToastPrimitive.Portal data-slot="toast-portal" {...props} />
}

function ToastViewport({ className, ...props }: ToastPrimitive.Viewport.Props) {
  return (
    <ToastPrimitive.Viewport
      data-slot="toast-viewport"
      className={cn(
        "pointer-events-none fixed inset-x-4 bottom-4 z-50 mx-auto w-auto max-w-sm outline-none sm:right-4 sm:left-auto sm:mx-0 sm:w-full",
        className
      )}
      {...props}
    />
  )
}

function Toast({ className, ...props }: ToastPrimitive.Root.Props) {
  return (
    <ToastPrimitive.Root
      data-slot="toast"
      className={cn(
        "group/toast pointer-events-auto absolute right-0 bottom-0 z-[calc(1000-var(--toast-index))] w-full origin-bottom rounded-2xl border bg-popover text-popover-foreground shadow-lg will-change-transform outline-none select-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "[--gap:0.75rem] [--height:var(--toast-frontmost-height,var(--toast-height))] [--offset-y:calc(var(--toast-offset-y)*-1+calc(var(--toast-index)*var(--gap)*-1)+var(--toast-swipe-movement-y))] [--peek:0.75rem] [--scale:calc(max(0,1-(var(--toast-index)*0.1)))] [--shrink:calc(1-var(--scale))]",
        "h-(--height) [transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*var(--peek))-(var(--shrink)*var(--height))))_scale(var(--scale))] [transition:transform_500ms_cubic-bezier(0.22,1,0.36,1),opacity_500ms,height_150ms]",
        "after:absolute after:top-full after:left-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
        "data-expanded:h-(--toast-height) data-expanded:[transform:translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))]",
        "data-limited:opacity-0 data-starting-style:[transform:translateY(150%)]",
        "[&[data-ending-style]:not([data-limited]):not([data-swipe-direction])]:[transform:translateY(150%)]",
        "data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-ending-style:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
        "data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
        "data-ending-style:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]",
        "data-expanded:data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-expanded:data-ending-style:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
        "data-expanded:data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
        "data-expanded:data-ending-style:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]",
        className
      )}
      {...props}
    />
  )
}

function ToastContent({ className, ...props }: ToastPrimitive.Content.Props) {
  return (
    <ToastPrimitive.Content
      data-slot="toast-content"
      className={cn(
        "flex h-full items-center gap-3 overflow-hidden p-4 transition-opacity duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] data-behind:opacity-0 data-expanded:opacity-100",
        className
      )}
      {...props}
    />
  )
}

function ToastTitle({ className, ...props }: ToastPrimitive.Title.Props) {
  return (
    <ToastPrimitive.Title
      data-slot="toast-title"
      className={cn("text-sm font-medium", className)}
      {...props}
    />
  )
}

function ToastDescription({
  className,
  ...props
}: ToastPrimitive.Description.Props) {
  return (
    <ToastPrimitive.Description
      data-slot="toast-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function ToastAction({
  className,
  render = <Button variant="outline" size="sm" />,
  ...props
}: ToastPrimitive.Action.Props) {
  return (
    <ToastPrimitive.Action
      data-slot="toast-action"
      render={render}
      className={cn("shrink-0", className)}
      {...props}
    />
  )
}

function ToastClose({
  className,
  children,
  render = <Button variant="ghost" size="icon-sm" />,
  ...props
}: ToastPrimitive.Close.Props) {
  return (
    <ToastPrimitive.Close
      data-slot="toast-close"
      aria-label="Close toast"
      render={render}
      className={cn(
        "relative shrink-0 text-muted-foreground after:absolute after:-inset-2 after:content-[''] hover:text-foreground",
        className
      )}
      {...props}
    >
      {children ?? (
        <XIcon aria-hidden="true" />
      )}
    </ToastPrimitive.Close>
  )
}

function ToastIcon({ type }: { type: string | undefined }) {
  let icon: React.ReactNode = null

  if (type === "success") {
    icon = (
      <CircleCheckIcon aria-hidden="true" />
    )
  }

  if (type === "info") {
    icon = (
      <InfoIcon aria-hidden="true" />
    )
  }

  if (type === "warning") {
    icon = (
      <TriangleAlertIcon aria-hidden="true" />
    )
  }

  if (type === "error") {
    icon = (
      <OctagonXIcon className="text-destructive" aria-hidden="true" />
    )
  }

  if (type === "loading") {
    icon = (
      <Loader2Icon className="animate-spin" aria-hidden="true" />
    )
  }

  if (!icon) {
    return null
  }

  return (
    <span
      data-slot="toast-icon"
      className="shrink-0 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4"
    >
      {icon}
    </span>
  )
}

function ToastList() {
  const { toasts } = ToastPrimitive.useToastManager()

  return toasts.map((toastItem) => (
    <Toast key={toastItem.id} toast={toastItem}>
      <ToastContent>
        <ToastIcon type={toastItem.type} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <ToastTitle />
          <ToastDescription />
        </div>
        <ToastAction />
        <ToastClose />
      </ToastContent>
    </Toast>
  ))
}

function Toaster({
  children,
  toastManager = toast,
  ...props
}: ToastPrimitive.Provider.Props) {
  return (
    <ToastProvider toastManager={toastManager} {...props}>
      {children}
      <ToastPortal>
        <ToastViewport>
          <ToastList />
        </ToastViewport>
      </ToastPortal>
    </ToastProvider>
  )
}

const createToastManager = ToastPrimitive.createToastManager
const useToastManager = ToastPrimitive.useToastManager

export {
  Toaster,
  Toast,
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastPortal,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  createToastManager,
  toast,
  useToastManager,
}
```

### 6.9 `components/ui/tooltip.tsx`

```tsx
"use client"

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"
import { cn } from "cn"

function TooltipProvider({
  delay = 0,
  ...props
}: TooltipPrimitive.Provider.Props) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delay={delay}
      {...props}
    />
  )
}

function Tooltip({ ...props }: TooltipPrimitive.Root.Props) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />
}

function TooltipTrigger({ ...props }: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

function TooltipContent({
  className,
  side = "top",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  children,
  ...props
}: TooltipPrimitive.Popup.Props &
  Pick<
    TooltipPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset"
  >) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        className="isolate z-50"
      >
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          className={cn(
            "z-50 inline-flex w-fit max-w-xs origin-(--transform-origin) items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs text-background has-data-[slot=kbd]:pr-1.5 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
            className
          )}
          {...props}
        >
          {children}
          <TooltipPrimitive.Arrow className="z-50 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground data-[side=bottom]:top-1 data-[side=inline-end]:top-1/2! data-[side=inline-end]:-left-1 data-[side=inline-end]:-translate-y-1/2 data-[side=inline-start]:top-1/2! data-[side=inline-start]:-right-1 data-[side=inline-start]:-translate-y-1/2 data-[side=left]:top-1/2! data-[side=left]:-right-1 data-[side=left]:-translate-y-1/2 data-[side=right]:top-1/2! data-[side=right]:-left-1 data-[side=right]:-translate-y-1/2 data-[side=top]:-bottom-2.5" />
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  )
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
```

### 6.10 `components/theme-provider.tsx`

```tsx
"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return <NextThemesProvider {...props}>{children}</NextThemesProvider>;
}
```

### 6.11 `components/workspace-gate.tsx`

```tsx
"use client";

import { usePathname } from "next/navigation";
import { WorkspaceClient } from "@/components/workspace-client";

const PLAYGROUND_ROUTES = ["/chat", "/data", "/evals", "/traces"];

export function WorkspaceGate() {
  const pathname = usePathname();
  const isPlayground = PLAYGROUND_ROUTES.some(
    (route) => pathname === route || pathname?.startsWith(`${route}/`)
  );

  if (!isPlayground) return null;
  return <WorkspaceClient />;
}
```

## 7. Page-specific notes

- No prose plugin — spacing and type scale are hand-rolled Tailwind utilities, so `h2`/`p` styling is explicit.
- The article body is literal JSX in `app/blog/page.tsx`; copy changes happen there, not in a data file.
- Accent is `amber-500` over `bg-background`, so it follows the dark/light tokens in `globals.css`.
- The architecture figure is `playground/public/architecture-high-level.svg`, referenced as `/architecture-high-level.svg`; it is an asset, not inlined here.
