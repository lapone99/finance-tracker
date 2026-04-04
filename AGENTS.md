# Agent Contract

Read this file before planning or changing code.

## Delivery Loop

1. Create or update a task spec in `specs/` before you edit code.
2. Prefer the canonical commands over ad-hoc commands:
   - `make setup`
   - `make verify`
   - `make dev`
   - `make smoke`
   - `make accept`
3. Keep iterating until `make accept` passes.
4. Record the exact commands you ran and any artifacts you produced in the active spec.
5. Create a commit only after `make accept` passes and the spec reflects the final state.

## Repo Notes

- `make verify` runs the existing Node test suite.
- `make smoke` uses a deterministic HTTP smoke path and stores the fetched homepage HTML under `artifacts/http-smoke/`.
- The current repo worktree contains in-progress UI refactor changes, so the smoke path avoids touching the browser layer until the render surface stabilizes again.
