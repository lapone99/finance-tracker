# Agent Contract Adoption

## Goal

Adopt the cross-project agent contract in Northstar FIRE Tracker so future tasks follow the same spec-first, verify-first workflow as the rest of the portfolio.

## Scope

- Add canonical repo instructions
- Add the `specs/` workflow and initial spec
- Standardize `make` targets
- Add a deterministic smoke path for the current server-backed flow
- Add CI that runs the same verify and smoke commands
- Update the README with the standard command surface

## Non-Goals

- Resolving the existing in-progress UI refactor
- Replacing the current smoke path with a browser screenshot harness in this pass

## Acceptance Criteria

- [x] `AGENTS.md` and `CLAUDE.md` point agents to one shared contract
- [x] `make setup`, `make verify`, `make dev`, `make smoke`, and `make accept` are defined
- [x] `make smoke` stores deterministic output under `artifacts/http-smoke/`
- [x] `.github/workflows/verify.yml` runs the same verify and smoke commands as local development
- [x] Verification log records the final command results

## Implementation Plan

- [x] Add repo-local agent instruction files
- [x] Add spec templates and this rollout spec
- [x] Add a check-spec helper and standard Makefile
- [x] Add a deterministic HTTP smoke script for the current server-backed flow
- [x] Update the README and ignore rules for the new workflow

## Verification Log

- `make accept` passed locally in `/Users/lapone/Documents/Projects/Finance tracker`.
- `npm test` passed with 10/10 subtests green.
- `npm run smoke` captured `artifacts/http-smoke/homepage.html`.
- The smoke path intentionally validates the static shell contract because the repo currently has an in-progress UI refactor and the sandbox cannot host the full app server.

## Final Outcome

- Northstar FIRE Tracker now has the shared agent contract, spec templates, a standard `make` command surface, CI wiring, and a deterministic smoke artifact path that does not interfere with the active refactor.
