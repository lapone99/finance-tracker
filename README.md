# Northstar FIRE Tracker

Single-user finance tracker prototype with a server-backed ledger, TrueLayer-first connected accounts, deterministic monthly review, dual savings metrics, and a FIRE playground.

## What is implemented

- Server-backed state persisted to `data/server-state.json`
- TrueLayer-style connection model for:
  - `Monzo`
  - `Revolut`
  - `Amex` when card scope is available
- Manual-only v1 providers kept in the same model:
  - `Trading 212`
  - `Aviva`
  - `StockPlan Connect`
- Daily-sync-ready backend structure:
  - connection start
  - callback handling
  - manual sync trigger
  - sync-run history
  - raw provider payload storage
- Shared normalized ledger for:
  - connected transactions and balances
  - manual CSV fallback imports
- Deterministic target month logic: the app always advances to the earliest incomplete month
- Dual savings metrics:
  - `Personal savings rate`
  - `All-in savings rate`
- Investment split:
  - `Accessible invested`
  - `Pension invested`
- FIRE calculator with separate accessible FI and pension-supported retirement FI

## Run it

```bash
npm start
```

Then open [http://127.0.0.1:4173](http://127.0.0.1:4173).

## Test it

```bash
npm test
```

## Standard agent commands

```bash
make setup
make verify
make dev
make smoke
make accept
```

`make smoke` currently performs a deterministic HTTP smoke check and stores the fetched homepage HTML in `artifacts/http-smoke/`.

## TrueLayer setup

The app runs in mock mode unless you provide live TrueLayer credentials.

Optional environment variables:

```bash
TRUE_LAYER_CLIENT_ID=...
TRUE_LAYER_CLIENT_SECRET=...
APP_BASE_URL=http://127.0.0.1:4173
APP_ENCRYPTION_KEY=32+characters-long-secret
```

Notes:

- If `TRUE_LAYER_CLIENT_ID` or `TRUE_LAYER_CLIENT_SECRET` is missing, the app uses built-in mock providers and mock sync payloads.
- The backend verifies providers before starting a connection and only enables Amex if the matched provider exposes the required card scopes.
- Manual CSV imports remain available as a permanent fallback path.

## Manual import rules

The importer is strict on purpose. Every uploaded file must:

- be CSV or TSV
- include the exact header row for one of the known templates
- represent exactly one `Month`
- use a `Source Label` that matches an active fallback source in the app
- match the current target month

Sample files live in [`sample-data`](./sample-data).

## Savings-rate model

The app calculates:

- `GrossCompensation = cash salary + cash bonus + vested stock gross`
- `PersonalSaved = employee pension contribution + cash saved/invested + retained stock value`
- `AllInSaved = PersonalSaved + employer pension match`
- `AllInCompensation = GrossCompensation + employer pension match`

`cash saved/invested` is derived from:

- explicit bank savings funding rows
- investment funding rows
- investment summary cash contributions
- invested bonus fallback when no richer investment funding number is available

## Current constraints

- The default backend store is a local JSON file, not Postgres yet
- Webhook handling and scheduled syncs are scaffolded, but production hosting is still up to you
- True `.xlsx` parsing is not implemented yet; fallback imports are CSV/TSV-first
- Trading 212, Aviva, and StockPlan Connect remain manual-only in v1
- The browser render layer is currently mid-refactor, so the smoke path stays on the server-backed HTTP contract for now

## Architecture map

- `backend`: Server-backed state storage, sync orchestration, and TrueLayer integration
- `src/lib`: Import parsing, calculations, timeline logic, and API helpers
- `src/state`: Default finance state and app-side store wiring
- `tests`: Node test coverage for the calculation and import logic
