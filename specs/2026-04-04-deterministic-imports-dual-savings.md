# Deterministic Imports And Dual Savings Metrics

## Goal

Capture the original Northstar FIRE Tracker product shape: deterministic monthly imports, manual month review, dual savings-rate metrics, and a FIRE playground grounded in real monthly data.

## Scope

- Manual import pipeline for known monthly templates
- Earliest-incomplete-month targeting
- Monthly review surface
- Savings-rate model covering salary, bonus, vested stock, retained stock, employee pension, and employer pension match
- Investment split between accessible assets and pension assets
- FIRE calculator seeded from imported month snapshots

## Non-Goals

- Live bank sync
- Automatic daily data pulls
- Generic template mapping for arbitrary CSV/XLSX layouts
- Multi-user support

## Acceptance Criteria

- [x] The app accepts strict CSV/TSV templates for Monzo, Amex, Revolut, brokerage, pension, and compensation summaries.
- [x] The next target month is always the earliest incomplete month.
- [x] Manual month completion requires every active source to be imported or explicitly skipped.
- [x] Personal and all-in savings rates are calculated from the richer compensation model.
- [x] The dashboard separates accessible invested assets from pension assets.
- [x] The FIRE calculator distinguishes accessible FI from pension-supported retirement FI.

## Implementation Plan

- [x] Define fixed provider templates and deterministic template detection
- [x] Persist monthly imports and checklists inside app state
- [x] Build monthly snapshot calculations from imported files
- [x] Render month review and FIRE scenario surfaces
- [x] Add tests for import targeting, strict template handling, savings math, and FIRE projections

## Verification Log

- Historical baseline preserved in the repo and still covered by the current test suite.
- `npm test`
  Result: pass, including strict import parsing, earliest-incomplete-month targeting, dual savings-rate calculations, and FIRE projection coverage.

## Final Outcome

- The original manual-first finance tracker specification is now committed as the baseline product contract that the later connected-accounts architecture builds on.
