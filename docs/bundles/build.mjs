/**
 * Builds the per-page source bundles in docs/bundles/.
 *
 *   node docs/bundles/build.mjs
 *
 * Walks the local import graph from each page entry, resolves `@/…` and relative
 * specifiers, and writes one self-contained markdown file per page with the full
 * source of every reachable module.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const ROOT = path.join(REPO, "playground");
const OUTDIR = HERE;

const EXTS = ["", ".tsx", ".ts", ".jsx", ".js", ".css", ".json"];

const exists = (p) => {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
};

function resolveLocal(spec, fromFile) {
  let base;
  if (spec.startsWith("@/")) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(path.join(ROOT, fromFile)), spec);
  else return null;

  for (const ext of EXTS) {
    const cand = base + ext;
    if (exists(cand)) return path.relative(ROOT, cand).replace(/\\/g, "/");
  }
  for (const ext of [".tsx", ".ts", ".jsx", ".js"]) {
    const cand = path.join(base, "index" + ext);
    if (exists(cand)) return path.relative(ROOT, cand).replace(/\\/g, "/");
  }
  return null;
}

function importsOf(code) {
  const out = new Set();
  const re = /(?:from\s+|import\s*\(\s*|require\(\s*)["']([^"']+)["']|import\s+["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(code))) out.add(m[1] || m[2]);
  return [...out];
}

// The workspace gate mounts the chat app only on /chat,/data,/evals,/traces.
// None of that subtree is reachable from / or /blog.
const CUT = {
  "components/workspace-gate.tsx": ["@/components/workspace-client"],
};

const size = (rel) => fs.statSync(path.join(ROOT, rel)).size;
const kb = (n) => (n / 1024).toFixed(1) + " KB";
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

function depVersion(name) {
  const base = name.split("/").slice(0, name.startsWith("@") ? 2 : 1).join("/");
  return pkg.dependencies?.[base] || pkg.devDependencies?.[base] || "";
}

function collect(entries) {
  const files = new Map();
  const missing = [];
  const omitted = [];

  function visit(rel, via) {
    if (files.has(rel)) {
      if (via) files.get(rel).importedBy.add(via);
      return;
    }
    const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
    files.set(rel, { code, importedBy: new Set(via ? [via] : []) });
    if (!/\.(tsx|ts|jsx|js)$/.test(rel)) return;
    for (const spec of importsOf(code)) {
      if (spec.startsWith(".") || spec.startsWith("@/")) {
        if ((CUT[rel] || []).includes(spec)) {
          omitted.push(spec);
          continue;
        }
        const r = resolveLocal(spec, rel);
        if (!r) missing.push(`${rel} -> ${spec}`);
        else visit(r, rel);
      }
    }
  }

  for (const e of entries) visit(e, null);

  // Route files first, then components by area, then helpers/data.
  const bucket = (rel) => {
    if (rel.startsWith("app/")) return 0;
    if (rel.startsWith("components/landing/")) return 1;
    if (rel.startsWith("components/ui/")) return 2;
    if (rel.startsWith("components/")) return 3;
    if (rel.startsWith("lib/") || rel.startsWith("hooks/")) return 4;
    return 5;
  };
  const ordered = [...files.keys()].sort(
    (a, b) => bucket(a) - bucket(b) || a.localeCompare(b)
  );

  const externals = new Map();
  for (const rel of ordered) {
    if (!/\.(tsx|ts|jsx|js)$/.test(rel)) continue;
    for (const spec of importsOf(files.get(rel).code)) {
      if (spec.startsWith(".") || spec.startsWith("@/") || spec.startsWith("node:")) continue;
      const base = spec.startsWith("@")
        ? spec.split("/").slice(0, 2).join("/")
        : spec.split("/")[0];
      if (!externals.has(base)) externals.set(base, new Set());
      externals.get(base).add(rel);
    }
  }

  return {
    files,
    ordered,
    missing: [...new Set(missing)],
    omitted: [...new Set(omitted)],
    externals,
  };
}

const SHARED = ["app/layout.tsx", "app/globals.css"];

const PAGES = [
  {
    slug: "home-page",
    title: "Home / Landing Page",
    routes: "`/`",
    entries: ["app/page.tsx", ...SHARED],
    blurb:
      "The marketing landing page: hero with typing headline and cloud/thread backgrounds, " +
      "the stack marquee, the agent bento grid, FAQ accordion, and closing CTA.",
    extra: [
      "All motion is client-side (`\"use client\"`); every animated component reads `prefers-reduced-motion`.",
      "`agent-bento-grid.tsx` (~38 KB) is the biggest surface — the feature bento plus the stack list.",
      "Visuals use canvas (`CloudSky`), WebGL-style shader threads (`Threads`), and CSS grids; keep a static fallback if you swap them.",
      "Stack logos are files under `playground/public/logos/brand/` (SVG + one PNG), referenced as `/logos/brand/<name>.svg`. They are assets, not inlined here.",
    ],
  },
  {
    slug: "blog-page",
    title: "Blog Page",
    routes: "`/blog`",
    entries: ["app/blog/page.tsx", "app/blog/layout.tsx", ...SHARED],
    blurb:
      "The long-form architecture article: a single typography-first column with a sticky " +
      "header, scroll progress bar, callout blocks, and inline code.",
    extra: [
      "No prose plugin — spacing and type scale are hand-rolled Tailwind utilities, so `h2`/`p` styling is explicit.",
      "The article body is literal JSX in `app/blog/page.tsx`; copy changes happen there, not in a data file.",
      "Accent is `amber-500` over `bg-background`, so it follows the dark/light tokens in `globals.css`.",
      "The architecture figure is `playground/public/architecture-high-level.svg`, referenced as `/architecture-high-level.svg`; it is an asset, not inlined here.",
    ],
  },
];

fs.mkdirSync(OUTDIR, { recursive: true });

const report = [];

for (const page of PAGES) {
  const { files, ordered, missing, omitted, externals } = collect(page.entries);

  const totalBytes = ordered.reduce((s, r) => s + size(r), 0);
  const totalLines = ordered.reduce((s, r) => s + files.get(r).code.split("\n").length, 0);
  const chars = ordered.reduce((s, r) => s + files.get(r).code.length, 0);

  const L = [];
  const A = (s = "") => L.push(s);

  A(`# EvalLens — ${page.title} · full source bundle`);
  A("");
  A(`Route: ${page.routes}`);
  A("");
  A(page.blurb);
  A("");
  A("Everything this page needs is below: the route, the root layout, the theme CSS, and");
  A("the recursive source of every local component they import. No other local file has to");
  A("be opened to work on this page.");
  A("");
  A(`**Scope:** ${ordered.length} files · ${kb(totalBytes)} · ${totalLines.toLocaleString()} lines (~${Math.round(chars / 4 / 1000)}k tokens).  `);
  A("**Third-party packages:** pinned in `package.json` (reproduced below), imported normally, not inlined.  ");
  A(`**Import resolution:** all \`@/…\` and relative paths are expanded; ${missing.length} unresolved.`);
  A("");

  A("## Contents");
  A("");
  A("1. Rules for editing");
  A("2. File tree");
  A("3. Import graph");
  A("4. Third-party packages in use");
  A("5. `package.json`");
  A("6. Full source");
  A("7. Page-specific notes");
  A("");

  A("## 1. Rules for editing");
  A("");
  A("1. Keep the App Router layout: `app/layout.tsx` wraps every route, `app/<route>/page.tsx` is the entry.");
  A("2. Keep `\"use client\"` where it already exists; those files use hooks, canvas, or `window`.");
  A("3. Do not add dependencies. The allowed set is exactly the `package.json` below.");
  A("4. Style with Tailwind utilities and the existing CSS variables in `globals.css`.");
  A("5. Keep accessibility: one `h1`, landmark elements, visible focus rings, `aria-*`, reduced-motion fallbacks.");
  A("6. Keep the copy factual (stack names, versions, benchmark figures); restyle freely, do not invent claims.");
  A("");

  A("### Deliberately out of scope");
  A("");
  A("`app/layout.tsx` renders `<WorkspaceGate />`, which mounts `components/workspace-client.tsx`");
  A("only on `/chat`, `/data`, `/evals`, `/traces`. It returns `null` on this route, so that");
  A("subtree is not part of this bundle. To typecheck the extracted files in isolation, add:");
  A("");
  A("```tsx");
  A("// components/workspace-client.tsx — stub for the landing/blog bundle");
  A("export function WorkspaceClient() {");
  A("  return null;");
  A("}");
  A("```");
  A("");

  A("## 2. File tree");
  A("");
  A("```text");
  A("playground/");
  for (const rel of ordered) A(`  ${rel}  (${kb(size(rel))})`);
  A("```");
  A("");

  A("## 3. Import graph");
  A("");
  A("`local file` ← imported by");
  A("");
  for (const rel of ordered) {
    const deps = [...files.get(rel).importedBy];
    if (deps.length) A(`- \`${rel}\` ← ${deps.map((d) => `\`${d}\``).join(", ")}`);
  }
  A("");

  A("## 4. Third-party packages in use");
  A("");
  A("| Package | Version | Imported by |");
  A("|---|---|---|");
  for (const [name, users] of [...externals].sort()) {
    A(`| \`${name}\` | ${depVersion(name) || "—"} | ${[...users].map((u) => "`" + u + "`").join(", ")} |`);
  }
  A("");

  A("## 5. package.json");
  A("");
  A("```json");
  A(fs.readFileSync(path.join(ROOT, "package.json"), "utf8").trim());
  A("```");
  A("");

  A("## 6. Full source");
  A("");

  ordered.forEach((rel, i) => {
    A(`### 6.${i + 1} \`${rel}\``);
    A("");
    A("```" + rel.split(".").pop());
    A(files.get(rel).code.replace(/\s+$/, ""));
    A("```");
    A("");
  });

  A("## 7. Page-specific notes");
  A("");
  for (const note of page.extra) A(`- ${note}`);
  A("");

  const out = path.join(OUTDIR, `${page.slug}.md`);
  fs.writeFileSync(out, L.join("\n"), "utf8");
  report.push({
    file: path.relative(REPO, out).replace(/\\/g, "/"),
    files: ordered.length,
    kb: (fs.statSync(out).size / 1024).toFixed(1),
    sourceLines: totalLines,
    missing,
    omitted,
    list: ordered,
  });
}

console.log(JSON.stringify(report, null, 2));
