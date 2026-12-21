# Page source bundles

One self-contained file per marketing page. Each file holds the route, the root layout, the
theme CSS, and the full recursive source of every local component that page imports — so it can
be handed to another model (or pasted into a fresh session) without it having to read the repo.

| File | Route | Files inside | Size | Source lines |
|---|---|---|---|---|
| [`home-page.md`](./home-page.md) | `/` | 21 | 125 KB | 3,129 |
| [`blog-page.md`](./blog-page.md) | `/blog` | 11 | 33 KB | 782 |

Third-party packages are **not** inlined (they stay in `node_modules`); each bundle lists the
exact versions it uses and includes `playground/package.json`. Every `@/…` and relative import
is resolved into a section of the bundle, so no local component is left behind.

## What's excluded

`app/layout.tsx` renders `<WorkspaceGate />`, which mounts `components/workspace-client.tsx`
only for `/chat`, `/data`, `/evals`, `/traces`. It returns `null` on `/` and `/blog`, so that
subtree is in neither bundle. Both files show the two-line stub to add if you want to
typecheck the extracted sources in isolation.

## Regenerating

```bash
node docs/bundles/build.mjs
```

The script walks imports from each page entry, resolves specifiers, and rewrites both bundles.
Re-run it after changing any landing or blog component.

## Verification

Both bundles were extracted back to disk and typechecked with `tsc --noEmit` (0 errors). The
extracted files are byte-identical to their `playground/` sources; the only intentional
difference is the `workspace-client` stub.
