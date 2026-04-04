import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createInitialState } from "../src/state/defaults.js";
import { applyImportToDraft, parseImportFile } from "../src/lib/importer.js";
import {
  buildMonthBundleView,
  computeFireProjection,
  createMonthlySnapshot,
  getTargetMonth
} from "../src/lib/calculations.js";
import { createAppStore } from "../backend/store.js";
import { createTrueLayerClient } from "../backend/truelayer.js";
import { startConnection, syncConnection } from "../backend/sync.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sampleDir = path.resolve(__dirname, "../sample-data");

function readSample(fileName) {
  return fs.readFileSync(path.join(sampleDir, fileName), "utf8");
}

function createState(startMonth = "2026-01") {
  const state = createInitialState();
  state.meta.trackingStartMonth = startMonth;
  state.config.sources.forEach((source) => {
    source.activeFrom = startMonth;
  });
  return state;
}

function importIntoState(state, fileName, targetMonth = "2026-01") {
  const imported = parseImportFile({
    state,
    fileName,
    text: readSample(fileName),
    targetMonth
  });

  const draft = structuredClone(state);
  applyImportToDraft(draft, imported);
  return draft;
}

test("known provider templates import correctly", () => {
  let state = createState();
  state = importIntoState(state, "2026-01-monzo-current.csv");
  state = importIntoState(state, "2026-01-amex-card.csv");
  state = importIntoState(state, "2026-01-revolut-current.csv");

  assert.equal(state.months["2026-01"].imports["monzo-main"].templateId, "monzo_current");
  assert.equal(state.months["2026-01"].imports["amex-main"].templateId, "amex_card");
  assert.equal(state.months["2026-01"].imports["revolut-main"].templateId, "revolut_current");
});

test("unknown templates are rejected cleanly", () => {
  const state = createState();

  assert.throws(
    () =>
      parseImportFile({
        state,
        fileName: "unknown.csv",
        text: "Month,Not,Valid\n2026-01,1,2",
        targetMonth: "2026-01"
      }),
    /does not match a known import template/
  );
});

test("files for the wrong month are rejected", () => {
  const state = createState();

  assert.throws(
    () =>
      parseImportFile({
        state,
        fileName: "2026-01-compensation.csv",
        text: readSample("2026-01-compensation.csv"),
        targetMonth: "2026-02"
      }),
    /next month to fill is 2026-02/
  );
});

test("next target month chooses the earliest incomplete month", () => {
  let state = createState();

  state = importIntoState(state, "2026-01-monzo-current.csv");
  state = importIntoState(state, "2026-02-compensation.csv".replace("2026-02", "2026-01"), "2026-01");

  const febState = structuredClone(state);
  febState.months["2026-02"] = {
    month: "2026-02",
    locked: false,
    notes: "",
    skippedSourceIds: ["broker-main", "pension-main"],
    imports: {
      "monzo-main": {
        ...state.months["2026-01"].imports["monzo-main"],
        month: "2026-02",
        fileName: "fake-monzo-feb.csv"
      },
      "amex-main": {
        ...importIntoState(createState(), "2026-01-amex-card.csv").months["2026-01"].imports["amex-main"],
        month: "2026-02",
        fileName: "fake-amex-feb.csv"
      },
      "revolut-main": {
        ...importIntoState(createState(), "2026-01-revolut-current.csv").months["2026-01"].imports["revolut-main"],
        month: "2026-02",
        fileName: "fake-revolut-feb.csv"
      },
      "comp-main": {
        ...state.months["2026-01"].imports["comp-main"],
        month: "2026-02",
        fileName: "fake-comp-feb.csv"
      }
    }
  };

  assert.equal(getTargetMonth(febState, "2026-02"), "2026-01");
});

test("month completeness requires every active source to be imported or skipped", () => {
  let state = createState();
  state = importIntoState(state, "2026-01-monzo-current.csv");
  state = importIntoState(state, "2026-01-amex-card.csv");
  state = importIntoState(state, "2026-01-revolut-current.csv");
  state = importIntoState(state, "2026-01-compensation.csv");

  let bundle = buildMonthBundleView(state, "2026-01");
  assert.equal(bundle.complete, false);

  state.months["2026-01"].skippedSourceIds.push("broker-main", "pension-main");
  bundle = buildMonthBundleView(state, "2026-01");
  assert.equal(bundle.complete, true);
});

test("re-uploading a source replaces the previous file", () => {
  let state = createState();
  state = importIntoState(state, "2026-01-monzo-current.csv");

  const replacement = {
    ...state.months["2026-01"].imports["monzo-main"],
    fileName: "monzo-replacement.csv"
  };

  const draft = structuredClone(state);
  applyImportToDraft(draft, replacement);

  assert.equal(draft.months["2026-01"].imports["monzo-main"].fileName, "monzo-replacement.csv");
});

test("savings metrics handle stock comp, pension match, and investment contributions", () => {
  let state = createState();
  const files = [
    "2026-01-monzo-current.csv",
    "2026-01-amex-card.csv",
    "2026-01-revolut-current.csv",
    "2026-01-brokerage.csv",
    "2026-01-pension.csv",
    "2026-01-compensation.csv"
  ];

  files.forEach((fileName) => {
    state = importIntoState(state, fileName);
  });

  const snapshot = createMonthlySnapshot(state, "2026-01");
  assert.ok(snapshot);
  assert.equal(snapshot.expenseTotal, 2198.9);
  assert.equal(snapshot.savings.personalSaved, 2240);
  assert.equal(snapshot.savings.allInSaved, 2690);
  assert.equal(snapshot.compensation.grossCompensation, 7200);
  assert.equal(snapshot.investedTotals.accessible, 35200);
  assert.equal(snapshot.investedTotals.pension, 28400);
  assert.equal(Number(snapshot.savingsMetrics.personalSavingsRate.toFixed(4)), 0.3111);
  assert.equal(Number(snapshot.savingsMetrics.allInSavingsRate.toFixed(4)), 0.3516);
});

test("fire projection distinguishes accessible FI from pension-supported retirement FI", () => {
  const projection = computeFireProjection({
    accessibleInvested: 40000,
    pensionInvested: 25000,
    monthlyExpenses: 2200,
    accessibleContribution: 1200,
    pensionContribution: 700,
    annualReturn: 0.05,
    withdrawalRate: 0.04,
    currentAge: 35,
    pensionAccessAge: 57
  });

  assert.equal(projection.accessibleTarget, 660000);
  assert.equal(projection.accessibleFiMonth !== null, true);
  assert.equal(projection.retirementFiMonth !== null, true);
  assert.ok(projection.retirementFiMonth >= projection.accessibleFiMonth);
});

test("mock TrueLayer connection backfills data and marks the month as synced", async () => {
  const tempDir = fs.mkdtempSync(path.join(__dirname, "tmp-store-"));
  const filePath = path.join(tempDir, "state.json");
  const store = await createAppStore(filePath);
  const client = createTrueLayerClient({
    baseRedirectUri: "http://127.0.0.1:4173"
  });

  try {
    const result = await startConnection(store, client, "connection-monzo", "http://127.0.0.1:4173");
    assert.match(result.redirectUrl, /connected=connection-monzo/);

    const state = await store.getState();
    const connection = state.connections.find((item) => item.id === "connection-monzo");
    const currentMonth = new Date().toISOString().slice(0, 7);
    const bundle = buildMonthBundleView(state, currentMonth);
    const monzoSource = bundle.sources.find((source) => source.id === "monzo-main");

    assert.equal(connection.status, "connected");
    assert.equal(monzoSource.status, "synced");
    assert.ok(state.monthlySnapshots[currentMonth]);
    assert.ok(
      state.monthlySnapshots[currentMonth].imports.some(
        (record) => record.sourceKind === "truelayer" && record.connectionId === "connection-monzo"
      )
    );
    assert.ok(
      state.normalizedEntries.some(
        (entry) => entry.connectionId === "connection-monzo" && entry.rowType === "cash_salary"
      )
    );
    assert.ok(
      state.normalizedEntries.some(
        (entry) => entry.connectionId === "connection-monzo" && entry.rowType === "investment_contribution"
      )
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("manual-only providers reject connected sync actions", async () => {
  const tempDir = fs.mkdtempSync(path.join(__dirname, "tmp-store-"));
  const filePath = path.join(tempDir, "state.json");
  const store = await createAppStore(filePath);
  const client = createTrueLayerClient({
    baseRedirectUri: "http://127.0.0.1:4173"
  });

  try {
    await assert.rejects(
      () => syncConnection(store, client, "connection-trading212"),
      /Manual-only providers cannot be synced through TrueLayer/
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
