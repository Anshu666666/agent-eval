# Data Modeling & Thread Architecture

This document describes the data model across `agent/persistence.py`, `api/main.py`, and `playground/`, and explains how ChatGPT-style thread URLs (`/c/<thread_id>`) map cleanly onto the existing SQLite checkpointing and memory architecture without breaking any existing features.

---

## 1. Entity-Relationship Model

```mermaid
erDiagram
    CONVERSATION ||--o{ RUN : "contains (run_ids_json)"
    RUN ||--|| CHECKPOINT_REF : "maps to (run_checkpoints_json)"
    RUN ||--o{ MESSAGE : "produces (human + ai)"
    CONVERSATION ||--o{ LANGGRAPH_CHECKPOINT : "thread_id"
    LANGGRAPH_CHECKPOINT ||--o{ LANGGRAPH_WRITE : "checkpoint_id"
    USER ||--o{ MEMORY_ITEM : "owns (/memories/)"

    CONVERSATION {
        string thread_id PK "e.g. thread_a1b2c3d4"
        string user_id
        string title
        string model
        json run_ids_json "Ordered list of run_id"
        json run_checkpoints_json "Map: run_id -> checkpoint_id, parent_checkpoint_id, write_keys"
        string status "running | completed | error"
        string created_at "ISO-8601 UTC"
        string updated_at "ISO-8601 UTC"
    }

    RUN {
        string run_id "e.g. run_0123456789ab"
        string question "Human message"
        string answer "AI message"
        string status
    }

    LANGGRAPH_CHECKPOINT {
        string thread_id PK
        string checkpoint_ns PK
        string checkpoint_id PK
        bytes checkpoint "Serialized LangGraph state"
    }

    LANGGRAPH_WRITE {
        string thread_id PK
        string checkpoint_ns PK
        string checkpoint_id PK
        string task_id PK
        int idx PK
    }

    MEMORY_ITEM {
        string namespace "user_id /memories/"
        string key
        json value
    }
```

---

## 2. Storage Layers (`agent/persistence.py`)

The backend uses **three** local SQLite databases (all configured with `PRAGMA journal_mode=WAL;`):

1. **`conversations.db` (`conversations` table)**
   - **Primary Key:** `thread_id` (e.g., `thread_a1b2c3d4`).
   - Stores conversation metadata, ordered `run_ids_json`, and `run_checkpoints_json` (which links each `run_id` to its LangGraph `checkpoint_id`, `parent_checkpoint_id`, and `write_keys`).
   - Powers `GET /api/threads` (`list_conversations`), `GET /api/threads/{thread_id}` (`get_conversation_detail`), and `POST /api/threads/{thread_id}/restore` (`truncate_conversation_to_run`).

2. **`checkpoints.db` (`SqliteSaver` from `langgraph-checkpoint-sqlite`)**
   - Keyed by `(thread_id, checkpoint_ns, checkpoint_id)`.
   - Stores full LangGraph agent state (including the `messages` list of `HumanMessage` / `AIMessage` / tool calls) at every step of a run.
   - Supports time-travel / checkpoint restoration via `truncate_sqlite_checkpoints()`.

3. **`memory.db` (`SqliteStore` from `langgraph-store-sqlite`)**
   - Keyed by `user_id` namespace (`/memories/`), **independent of `thread_id`**.
   - Persists long-term user memories across different conversations/threads.

---

## 3. Conversations, Runs, and Messages

- **One Conversation = One Thread (`thread_id`).**
- **One Turn = One Run (`run_id`):** Each user prompt (`HumanMessage`) + agent response (`AIMessage`, including intermediate tool/reasoning steps) is recorded as a `run_id` inside `thread_id`.
- **Traces (`traces/`):** Each `run_id` also has its own execution trace, linked back to `thread_id`.

---

## 4. ChatGPT-Style URL Routing (`/c/<thread_id>`)

### Current State
- `activeThreadId` in `playground/components/workspace-client.tsx` is local React state (`useState<string | undefined>()`).
- Clicking a past thread in the sidebar loads `fetchThreadDetail(thread.thread_id)` in-memory without changing the browser URL from `/`.
- Refreshing the page loses the active thread selection.

### Target Behavior & Compatibility
| Action | URL Behavior | Backend / SQLite Impact |
| :--- | :--- | :--- |
| Open app / New Chat | `/` | `activeThreadId = undefined` (no DB row until first message) |
| Send first message on `/` | `POST /api/chat/stream` returns `run_started` with `thread_id` → URL updates to `/c/<thread_id>` via `router.replace` | `conversations.db` + `checkpoints.db` create rows for `thread_id` |
| Send follow-up on `/c/<thread_id>` | Stays on `/c/<thread_id>`; sends `thread_id` in `POST /api/chat/stream` | Appends new `run_id` + checkpoint to the same `thread_id` |
| Click past thread in sidebar | Navigates to `/c/<thread_id>` and calls `fetchThreadDetail(thread_id)` | Read-only `GET /api/threads/{thread_id}` |
| Refresh `/c/<thread_id>` | Reads `threadId` from URL param and hydrates via `fetchThreadDetail(threadId)` | Read-only `GET /api/threads/{thread_id}` |

### Why This Does Not Break Existing Features
1. **SQLite Checkpointing (`checkpoints.db`):** Already keyed by `thread_id`. Passing `thread_id` from `/c/<thread_id>` is identical to passing `activeThreadId` from React state.
2. **Long-Term Memory (`memory.db`):** Scoped by `user_id` (`/memories/`), so it continues to work seamlessly across all `/c/<thread_id>` threads.
3. **Checkpoint Restore (`POST /api/threads/{thread_id}/restore`):** Already uses `thread_id` + `run_id`.
4. **Other Tabs (`/data`, `/traces`, `/evals`):** `WorkspaceClient` is mounted in `playground/app/layout.tsx`, so switching tabs preserves `activeThreadId` and `turns` in memory.
