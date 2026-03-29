import { applyImportToDraft, parseImportFile } from "./lib/importer.js";
import { buildDashboardModel, createMonthlySnapshot, getReviewMonths, getTargetMonth } from "./lib/calculations.js";
import { createStore } from "./state/store.js";
import { createInitialState, createSourceFromTemplate } from "./state/defaults.js";
import { renderApp } from "./ui/render.js";

const root = document.querySelector("#app");
const uiState = {
  flash: null,
  reviewMonth: null
};

function hydrateDerivedState(rawState) {
  const reviewMonths = getReviewMonths(rawState);
  const snapshotByMonth = Object.fromEntries(
    reviewMonths.map((month) => [month, createMonthlySnapshot(rawState, month)])
  );

  return {
    ...rawState,
    reviewMonths,
    snapshotByMonth
  };
}

function withFlash(tone, title, message) {
  uiState.flash = { tone, title, message };
  window.clearTimeout(withFlash.timer);
  withFlash.timer = window.setTimeout(() => {
    uiState.flash = null;
    render();
  }, 4800);
}

const store = createStore(() => {
  render();
});

function getRawState() {
  return store.getState();
}

function getState() {
  return hydrateDerivedState(getRawState());
}

function render() {
  const state = getState();
  const targetMonth = getTargetMonth(getRawState());
  if (!uiState.reviewMonth || !state.reviewMonths.includes(uiState.reviewMonth)) {
    uiState.reviewMonth = state.reviewMonths[0] || targetMonth;
  }

  const dashboard = buildDashboardModel(getRawState());
  renderApp(root, {
    state,
    dashboard,
    targetMonth,
    reviewMonth: uiState.reviewMonth,
    flash: uiState.flash
  });
}

function updateSourceField(sourceId, field, value) {
  store.update((draft) => {
    const source = draft.config.sources.find((item) => item.id === sourceId);
    if (!source) {
      return;
    }

    source[field] = value;
    if (field === "name" && !source.accountLabel) {
      source.accountLabel = value;
    }
  });
}

function toggleSkip(sourceId) {
  const targetMonth = getTargetMonth(getRawState());
  store.update((draft) => {
    const monthRecord = draft.months[targetMonth] || {
      month: targetMonth,
      locked: false,
      notes: "",
      imports: {},
      skippedSourceIds: []
    };

    if (monthRecord.skippedSourceIds.includes(sourceId)) {
      monthRecord.skippedSourceIds = monthRecord.skippedSourceIds.filter((id) => id !== sourceId);
    } else {
      delete monthRecord.imports[sourceId];
      monthRecord.skippedSourceIds.push(sourceId);
    }

    draft.months[targetMonth] = monthRecord;
  });

  withFlash("success", "Month updated", "The bundle checklist has been updated for the current target month.");
}

async function importFiles(fileList) {
  const targetMonth = getTargetMonth(getRawState());
  const results = [];
  const errors = [];

  for (const file of fileList) {
    const text = await file.text();
    try {
      const parsedImport = parseImportFile({
        state: getRawState(),
        fileName: file.name,
        text,
        targetMonth
      });

      const existingImport = getRawState().months[targetMonth]?.imports?.[parsedImport.sourceId];
      if (
        existingImport &&
        !window.confirm(`Replace ${parsedImport.sourceName} for ${targetMonth} with "${file.name}"?`)
      ) {
        errors.push(`Skipped replacing ${parsedImport.sourceName}.`);
        continue;
      }

      store.update((draft) => {
        applyImportToDraft(draft, parsedImport);
      });
      results.push(`${parsedImport.sourceName} imported`);
      uiState.reviewMonth = targetMonth;
    } catch (error) {
      errors.push(error.message);
    }
  }

  if (results.length && !errors.length) {
    withFlash("success", "Import complete", `${results.length} file${results.length === 1 ? "" : "s"} imported for ${targetMonth}.`);
  } else if (results.length && errors.length) {
    withFlash("warning", "Imported with warnings", `${results.join(", ")}. ${errors.join(" ")}`);
  } else if (errors.length) {
    withFlash("danger", "Import rejected", errors.join(" "));
  }

  render();
}

root.addEventListener("change", async (event) => {
  const target = event.target;

  if (target.matches("[data-source-id][data-field]")) {
    const { sourceId, field } = target.dataset;
    const value = target.type === "checkbox" ? target.checked : target.value;
    updateSourceField(sourceId, field, value);
    return;
  }

  if (target.matches("[data-meta-field='trackingStartMonth']")) {
    store.update((draft) => {
      draft.meta.trackingStartMonth = target.value;
      draft.config.sources.forEach((source) => {
        if (!source.activeFrom) {
          source.activeFrom = target.value;
        }
      });
    });
    withFlash("success", "Timeline updated", `Tracking now starts from ${target.value}.`);
    return;
  }

  if (target.matches("[data-ui-field='reviewMonth']")) {
    uiState.reviewMonth = target.value;
    render();
    return;
  }

  if (target.matches("[data-fire-field]")) {
    const { fireField } = target.dataset;
    const nextValue =
      target.value === "" || target.value === "null" ? null : Number.parseFloat(target.value);

    store.update((draft) => {
      draft.fireScenario[fireField] = Number.isNaN(nextValue) ? null : nextValue;
    });
    return;
  }

  if (target.id === "importFiles" && target.files?.length) {
    await importFiles([...target.files]);
    target.value = "";
  }
});

root.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) {
    return;
  }

  const action = button.dataset.action;

  if (action === "toggle-skip") {
    toggleSkip(button.dataset.sourceId);
    return;
  }

  if (action === "toggle-lock") {
    const { month } = button.dataset;
    store.update((draft) => {
      const monthRecord = draft.months[month];
      if (!monthRecord) {
        return;
      }

      monthRecord.locked = !monthRecord.locked;
    });
    withFlash("success", "Month status changed", `Review lock updated for ${month}.`);
    return;
  }

  if (action === "add-source") {
    const templateSelect = document.querySelector("#newSourceTemplate");
    const nameInput = document.querySelector("#newSourceName");
    const templateId = templateSelect.value;
    const customName = nameInput.value.trim();

    store.update((draft) => {
      const source = createSourceFromTemplate(templateId, draft.meta.trackingStartMonth);
      if (customName) {
        source.name = customName;
        source.accountLabel = customName;
      }
      draft.config.sources.push(source);
    });

    nameInput.value = "";
    withFlash("success", "Source added", "A new known-template source has been added to the expected bundle.");
    return;
  }

  if (action === "reset-app") {
    if (!window.confirm("Reset all local tracker data in this browser?")) {
      return;
    }

    store.setState(createInitialState());
    uiState.reviewMonth = null;
    withFlash("warning", "Local data reset", "The tracker has been reset to the default empty state.");
  }
});

render();
