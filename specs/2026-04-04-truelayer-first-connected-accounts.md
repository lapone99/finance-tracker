# TrueLayer-First Connected Accounts

## Goal

Evolve the manual-import prototype into a server-backed personal finance tracker with TrueLayer-first connected accounts, daily-sync-ready backend flows, manual-only fallback providers, and normalized monthly snapshots that preserve the existing savings-rate and FIRE logic.

## Scope

- Add a hosted-backend-style local server beside the existing frontend shell
- Add connected-account state for TrueLayer and manual-only providers
- Verify provider availability before connection
- Store sync runs, raw provider payload metadata, normalized entries, and monthly snapshots server-side
- Keep manual CSV imports as a permanent fallback path
- Update the UI to surface connection status, sync health, and mixed synced/manual month provenance

## Non-Goals

- Postgres migration in this pass
- Production webhook deployment
- Real `.xlsx` parsing
- Direct Trading 212, Aviva, or StockPlan Connect APIs in v1

## Acceptance Criteria

- [x] The app exposes server-backed state and no longer depends on browser-only storage for the primary demo path.
- [x] Monzo and Revolut are modeled as TrueLayer-capable providers, with Amex conditional on card-scope provider verification.
- [x] Trading 212, Aviva, and StockPlan Connect remain visible as manual-only providers.
- [x] Starting a connection verifies provider support before proceeding.
- [x] Sync results are normalized into the shared ledger and monthly snapshots.
- [x] Month checklists treat synced providers as satisfying the linked manual source when data exists for the month.
- [x] Savings-rate calculations avoid double counting between bank funding, investment summaries, and compensation summaries.
- [x] The review surface shows synced versus manual provenance for each month.

## Implementation Plan

- [x] Add backend state store, token encryption helpers, TrueLayer client wrapper, and sync orchestration
- [x] Move the app to API-backed state mutations and reads
- [x] Build a normalized ledger for both manual imports and synced providers
- [x] Extend dashboard and review calculations to read from ledger snapshots
- [x] Add a dedicated Connections UI with statuses and manual-only guidance
- [x] Add test coverage for mock sync backfill and manual-only provider rejection

## Verification Log

- `node --check server.js`
  Result: pass
- `node --check src/main.js`
  Result: pass
- `node --check src/ui/render.js`
  Result: pass
- `node --check src/lib/ledger.js`
  Result: pass
- `npm test`
  Result: pass, 10/10 tests
- `PORT=4174 node server.js`
  Result: local backend started successfully
- `curl -s http://127.0.0.1:4174/`
  Result: homepage HTML served
- `curl http://127.0.0.1:4174/api/state`
  Result: server-backed JSON state returned with connection definitions and dashboard payload

## Final Outcome

- The repo now contains a working server-backed finance tracker with mock/live TrueLayer-ready connection flows, manual fallback providers, normalized monthly snapshots, and committed rollout specs for both the original manual design and the connected-accounts evolution.
