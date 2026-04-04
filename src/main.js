import {
  addSource,
  connectProvider,
  fetchAppState,
  importManualFiles,
  resetAppState,
  syncProvider,
  toggleMonthLock,
  toggleMonthSkip,
  updateFireScenario,
  updateMeta,
  updateSource
} from "./lib/api.js";
import { renderApp } from "./ui/render.js";

const root = document.querySelector("#app");
const uiState = {
  flash: null,
  reviewMonth: null,
  loading: true
};

let appState = null;

function setFlash(tone, title, message) {
  uiState.flash = {
    tone,
    title,
    message
  };
  window.clearTimeout(setFlash.timer);
  setFlash.timer = window.setTimeout(() => {
    uiState.flash = null;
    render();
  }, 5000);
}

function applyServerPayload(payload) {
  appState = payload;

  if (!uiState.reviewMonth || !appState.reviewMonths.includes(uiState.reviewMonth)) {
    uiState.reviewMonth = appState.reviewMonths[0] || appState.targetMonth;
  }

  if (payload.importResult) {
    if (payload.importResult.results.length && payload.importResult.errors.length) {
      setFlash(
        "warning",
        "Imported with warnings",
        `${payload.importResult.results.join(", ")}. ${payload.importResult.errors.join(" ")}`
      );
    } else if (payload.importResult.results.length) {
      setFlash(
        "success",
        "Import complete",
        `${payload.importResult.results.length} file${payload.importResult.results.length === 1 ? "" : "s"} processed for ${payload.targetMonth}.`
      );
    } else if (payload.importResult.errors.length) {
      setFlash("danger", "Import rejected", payload.importResult.errors.join(" "));
    }
  }

  if (payload.connectionResult?.redirectUrl) {
    window.location.assign(payload.connectionResult.redirectUrl);
    return;
  }

  render();
}

function render() {
  if (uiState.loading || !appState) {
    root.innerHTML = `
      <div class="app">
        <section class="section">
          <div class="callout" data-tone="warning">
            <strong>Loading server-backed finance tracker</strong>
            <p class="tiny-copy">Fetching connections, snapshots, and sync status.</p>
          </div>
        </section>
      </div>
    `;
    return;
  }

  renderApp(root, {
    state: appState,
    dashboard: appState.dashboard,
    targetMonth: appState.targetMonth,
    reviewMonth: uiState.reviewMonth,
    flash: uiState.flash
  });
}

async function refreshState() {
  uiState.loading = true;
  render();
  const payload = await fetchAppState();
  uiState.loading = false;
  applyServerPayload(payload);
}

async function bootstrap() {
  const url = new URL(window.location.href);
  const connected = url.searchParams.get("connected");
  const error = url.searchParams.get("error");
  await refreshState();

  if (connected) {
    setFlash("success", "Connection updated", `${connected} connected and synced.`);
  }
  if (error) {
    setFlash("danger", "Connection failed", error);
  }
  if (connected || error) {
    url.searchParams.delete("connected");
    url.searchParams.delete("error");
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  }
}

root.addEventListener("change", async (event) => {
  const target = event.target;

  try {
    if (target.matches("[data-source-id][data-field]")) {
      const { sourceId, field } = target.dataset;
      const value = target.type === "checkbox" ? target.checked : target.value;
      applyServerPayload(await updateSource(sourceId, { [field]: value }));
      return;
    }

    if (target.matches("[data-meta-field='trackingStartMonth']")) {
      applyServerPayload(await updateMeta({ trackingStartMonth: target.value }));
      setFlash("success", "Timeline updated", `Tracking now starts from ${target.value}.`);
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
      applyServerPayload(
        await updateFireScenario({
          [fireField]: Number.isNaN(nextValue) ? null : nextValue
        })
      );
      return;
    }

    if (target.id === "importFiles" && target.files?.length) {
      const files = await Promise.all(
        [...target.files].map(async (file) => ({
          name: file.name,
          text: await file.text()
        }))
      );
      applyServerPayload(await importManualFiles(appState.targetMonth, files));
      target.value = "";
    }
  } catch (error) {
    setFlash("danger", "Action failed", error.message);
  }
});

root.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) {
    return;
  }

  const action = button.dataset.action;

  try {
    if (action === "toggle-skip") {
      applyServerPayload(await toggleMonthSkip(appState.targetMonth, button.dataset.sourceId));
      setFlash("success", "Month updated", "The manual import checklist has been updated.");
      return;
    }

    if (action === "toggle-lock") {
      applyServerPayload(await toggleMonthLock(button.dataset.month));
      setFlash("success", "Month status changed", `Review lock updated for ${button.dataset.month}.`);
      return;
    }

    if (action === "add-source") {
      const templateSelect = document.querySelector("#newSourceTemplate");
      const nameInput = document.querySelector("#newSourceName");
      applyServerPayload(
        await addSource({
          templateId: templateSelect.value,
          name: nameInput.value.trim()
        })
      );
      nameInput.value = "";
      setFlash("success", "Source added", "A new manual or fallback source is ready for imports.");
      return;
    }

    if (action === "reset-app") {
      if (!window.confirm("Reset all server-backed tracker data for this demo?")) {
        return;
      }
      applyServerPayload(await resetAppState());
      uiState.reviewMonth = null;
      setFlash("warning", "Data reset", "The tracker has been reset to the default connected-account demo state.");
      return;
    }

    if (action === "connect-provider") {
      applyServerPayload(await connectProvider(button.dataset.connectionId));
      return;
    }

    if (action === "sync-provider") {
      applyServerPayload(await syncProvider(button.dataset.connectionId));
      setFlash("success", "Sync started", "The selected provider has been synced.");
    }
  } catch (error) {
    setFlash("danger", "Action failed", error.message);
  }
});

bootstrap().catch((error) => {
  uiState.loading = false;
  setFlash("danger", "Startup failed", error.message);
});
