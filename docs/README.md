# `docs/` Directory Map

Everything in `docs/` is grouped so AI coding tools (especially Claude Code) load only what they need and never burn context on brand assets or generated bundles.

| Path | Status | What's inside | Load in Claude Code? |
|---|---|---|---|
| `docs/context/` | **Active** | 6 compact topic docs (`01..06`), routed from root [`CLAUDE.md`](../CLAUDE.md) | **Yes — read only the 1 file for your task** |
| `docs/EVALUATION_PLAN.md` | **Active** | Evaluation plan (Steps 0–7), current results, and the next-steps list with exact commands | Yes, when resuming eval work |
| `docs/blog.md` | **Active** | Dataset-agnostic lessons about agent evaluation, appended as they are learned | When writing up or designing evals |
| `docs/archive/` | Reference / archive | `PROJECT_CONTEXT.md`, `ARCHITECTURE_AND_CHANGELOG.md`, `BENCHMARK_QUESTIONS.md`, `DATA_MODEL.md`, `DEEPAGENTS_IMPLEMENTATION_GUIDE.md` (~120 KB total) | Only when explicitly asked |
| `docs/bundles/` | Generated | Self-contained `/` (`home-page.md`, 125 KB) and `/blog` (`blog-page.md`, 33 KB) source bundles + `build.mjs` | Never unless editing landing/blog |
| `docs/brand/` | Brand assets | `evallens-banner-*.svg`, `evallens-logo-*.svg`, logo concepts & variants (referenced by `README.md`) | No |
| `docs/logos/` | Brand assets | White-background SVG & PNG tech stack logos (referenced by `logo-sheet.html` & `STACK_LOGOS.md`) | No |
| `docs/readme-assets/` | README assets | `flow.svg`, `flow-light.svg` (referenced by `README.md`) | No |
| `docs/architecture-high-level.svg` | README asset | High-level system architecture diagram (referenced by `README.md`) | No |
| `docs/STACK_LOGOS.md`, `docs/logo-sheet.html`, `docs/logo-sheet-preview.png` | Design inventory | Stack logo sheet (kept at `docs/` root so relative `logos/` paths stay valid) | No |

*Eval reports live in `reports/` (`failure_taxonomy.md`, `judge_calibration.md`).*
