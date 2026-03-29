# Northstar FIRE Tracker

Local-first finance tracker prototype for deterministic monthly imports, dual savings metrics, and a FIRE scenario playground.

## What is implemented

- Deterministic month bundle logic: the app always targets the earliest incomplete month.
- Strict template parsing for known CSV layouts:
  - `Monzo`
  - `Amex`
  - `Revolut`
  - `Investment summary`
  - `Pension summary`
  - `Compensation summary`
- Dual savings metrics:
  - `Personal savings rate`
  - `All-in savings rate`
- Investment split:
  - `Accessible invested`
  - `Pension invested`
- FIRE calculator with separate accessible FI and pension-supported retirement FI.
- Local browser persistence using `localStorage`.

## Run it

```bash
npm start
```

Then open [http://localhost:4173](http://localhost:4173).

## Test it

```bash
npm test
```

## Template rules

The importer is strict on purpose. Every uploaded file must:

- be CSV or TSV
- include the exact header row for one of the known templates
- represent exactly one `Month`
- use a `Source Label` that matches an active source configured in the app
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

- No backend yet
- No bank sync yet
- No XLSX parser yet; v1 is CSV/TSV-first
- Strict sample template support only, pending your real export formats
