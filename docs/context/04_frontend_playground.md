# 04 — Frontend Playground (`playground/`)

Stack: **Next.js 16.5 (Turbopack) + React 19 + Tailwind CSS + shadcn/ui (Base UI) + AI Elements**.

## Routing & Shell
- `/` — Marketing/landing page (`eval_lens`).
- `/chat`, `/data`, `/traces`, `/evals` — Rendered persistently via `WorkspaceGate` (`components/workspace-gate.tsx`) -> `WorkspaceClient` (`components/workspace-client.tsx`).
- Other routes: `/blog`, `/privacy`, `/terms`.
- All backend calls share `API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"` from `playground/lib/backend.ts`.
- Note: Base UI `Button` does **not** support `asChild` — use `<a className={buttonVariants(...)}>` for links. `toast` uses `toast.add({ title, description, type })`.

## Shared SSE & Live Reattach (`playground/lib/backend.ts`, `workspace-client.tsx`)
- `readJsonSseStream<T>` handles `\r\n`, `: keep-alive` comments, and trailing buffer flush; shared by `streamChatRun`, `streamRunEvents`, `streamEvalRun`, and `streamEvalEvents`.
- `applyRunEventToTurn(turn, ev, startMs)` is the single reducer used by both `submitQuery` and `followLiveRun` (deduplicates by `(run_id, seq)`).
- **Chat URL & refresh survival:**
  - `submitQuery` writes `/chat?threadId=<tid>&runId=<rid>` on `run_started` (and sets `managedThreadKeyRef` so `replaceState` doesn't re-trigger the load effect).
  - URL effect accepts `?threadId`/`?thread` and `?runId`/`?run`.
  - Refreshing `/chat` mid-run calls `followLiveRun` -> `GET /api/runs/{run_id}/stream` (replays past events + tails live while backend `_chat_worker` keeps running).
  - Opening `/chat?threadId=<tid>` without `runId` calls `loadThreadById`, which auto-hands off to `followLiveRun` if `detail.is_live && detail.live_run_id`.
  - `handleNewChat` aborts only the client stream, clears `managedThreadKeyRef`, and replaces URL to `/chat`.

## Tabbed Evaluation Playground (`playground/components/evals-panel.tsx`)
- Single-page segregated shadcn `Tabs` (`Cases` | `Inspector`), fully responsive with zero horizontal overflow (`min-w-0`, wrapping rows instead of wide tables, internal scroll only inside `<pre>` blocks):
  - **`Cases` tab:** Compact search input + `<select>` dropdowns (`Tier`, `Split`, `Mode`) + subtle Refresh/Clear icons, and a responsive row/card list showing `latest_status`, compact score summary (`Exec`, `Sem`, `RO`), `History (N)`, and `Run`.
  - **`Inspector` tab:** Inner **Run history** sidebar (`lg:w-[270px]`, stacked above on mobile/tablet) + right-hand detail pane. Opening a case populates the sidebar **without** auto-opening the first run (shows `"Select a run to inspect its details"` until clicked, or until a new run starts). Includes `Open thread` (`/chat?threadId=...&runId=...`), `Run eval`, left-accented score cards, compact Judge activity (Tier C/D), stacked-to-side-by-side Gold vs. Agent SQL & results, and execution trace/answer.
- Syncs `?tab=cases|live&caseId=...&runId=...` in URL so refresh restores the exact tab/case/run; if `?runId=` is present and `detail.is_live`, automatically reattaches to `GET /api/evals/runs/{run_id}/stream`.
