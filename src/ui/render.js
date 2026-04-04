import {
  buildFireScenarioModel,
  buildMonthBundleView,
  explainSnapshot,
  getMetricCopy
} from "../lib/calculations.js";
import { monthLabel } from "../lib/months.js";
import { escapeHtml, formatCurrency, formatPercent } from "../lib/utils.js";
import { TEMPLATE_DEFINITIONS, getTemplateById } from "../lib/templates.js";

function renderFlash(flash) {
  if (!flash) {
    return "";
  }

  return `
    <div class="section">
      <div class="callout" data-tone="${escapeHtml(flash.tone || "success")}">
        <strong>${escapeHtml(flash.title)}</strong>
        <p class="tiny-copy">${escapeHtml(flash.message)}</p>
      </div>
    </div>
  `;
}

function connectionStatusLabel(connection) {
  const labels = {
    connected: "connected",
    not_connected: "ready to connect",
    provider_check_required: "provider check required",
    awaiting_authorization: "waiting for consent",
    unsupported: "unsupported",
    error: "error",
    manual_only: "manual only"
  };

  return labels[connection.status] || connection.status.replace(/_/g, " ");
}

function formatDateTime(value) {
  if (!value) {
    return "Not yet";
  }

  return new Date(value).toLocaleString("en-GB");
}

function renderHero(targetMonth, state) {
  const connectedCount = state.connections.filter((connection) => connection.status === "connected").length;
  const manualOnlyCount = state.connections.filter((connection) => connection.manualOnly).length;

  return `
    <section class="hero">
      <div class="hero-panel">
        <span class="eyebrow">Northstar FIRE Tracker</span>
        <h1>Connected accounts with deterministic monthly review.</h1>
        <p>
          Sync supported banks through TrueLayer, keep manual fallbacks for unsupported providers,
          and roll everything into one ledger for savings-rate tracking and FIRE planning.
        </p>
        <div class="hero-meta">
          <div class="meta-pill"><strong>Next month:</strong> ${escapeHtml(monthLabel(targetMonth))}</div>
          <div class="meta-pill"><strong>Tracking from:</strong> ${escapeHtml(monthLabel(state.meta.trackingStartMonth))}</div>
          <div class="meta-pill"><strong>Connected:</strong> ${connectedCount}</div>
          <div class="meta-pill"><strong>Manual fallbacks:</strong> ${manualOnlyCount}</div>
        </div>
      </div>
      <aside class="spotlight-panel">
        <div>
          <span class="eyebrow" style="background: rgba(215, 162, 74, 0.16); color: #f7d58f;">TrueLayer-first</span>
          <p>
            Monzo, Revolut, and conditional Amex support can sync into the server-backed ledger.
            Trading 212, Aviva, and StockPlan Connect stay visible as manual-only providers in v1.
          </p>
        </div>
        <div class="callout" data-tone="warning">
          <strong>Fallbacks stay in the product</strong>
          <p class="tiny-copy">
            If a connection is unsupported or stale, you can still fill the month with strict CSV imports using the same normalized ledger.
          </p>
        </div>
      </aside>
    </section>
  `;
}

function renderMetrics(dashboard) {
  return `
    <section class="metric-grid">
      ${getMetricCopy(dashboard)
        .map(
          (metric) => `
            <article class="metric-card" data-tone="${escapeHtml(metric.tone)}">
              <div>
                <div class="metric-label">${escapeHtml(metric.label)}</div>
                <div class="metric-value">${escapeHtml(metric.value)}</div>
              </div>
              <p class="metric-note">${escapeHtml(metric.note)}</p>
            </article>
          `
        )
        .join("")}
    </section>
  `;
}

function renderConnectionCard(connection, sourceMap) {
  const linkedLabels = (connection.linkedManualSourceIds || [])
    .map((sourceId) => sourceMap.get(sourceId)?.name || sourceId)
    .join(", ");
  const canConnect = !connection.manualOnly && ["not_connected", "provider_check_required", "error"].includes(connection.status);
  const canSync = !connection.manualOnly && connection.status === "connected";
  const hasProvider = Boolean(connection.providerId);
  const scopeText = connection.availableScopes?.length ? connection.availableScopes.join(", ") : "Waiting for provider verification";

  return `
    <article class="connection-card">
      <div class="connection-head">
        <div>
          <h3>${escapeHtml(connection.displayName)}</h3>
          <p class="connection-copy">
            ${escapeHtml(connection.providerKind === "truelayer" ? "TrueLayer connection" : "Manual-only provider")}
          </p>
        </div>
        <span class="status-pill" data-state="${escapeHtml(connection.status)}">${escapeHtml(connectionStatusLabel(connection))}</span>
      </div>
      <div class="mini-stats">
        <div class="mini-stat"><span>Category</span><strong>${escapeHtml(connection.connectionCategory.replace(/_/g, " "))}</strong></div>
        <div class="mini-stat"><span>Last sync</span><strong>${escapeHtml(formatDateTime(connection.lastSuccessfulSyncAt))}</strong></div>
        <div class="mini-stat"><span>Provider id</span><strong>${escapeHtml(connection.providerId || "Pending")}</strong></div>
        <div class="mini-stat"><span>Linked fallback</span><strong>${escapeHtml(linkedLabels || "None")}</strong></div>
      </div>
      <p class="tiny-copy" style="margin-top: 0.9rem;">
        ${
          connection.manualOnly
            ? "This provider stays on the manual-import path in v1."
            : hasProvider
              ? `Verified scopes: ${scopeText}.`
              : `The app will verify this provider against the TrueLayer provider list before connecting. ${scopeText}.`
        }
      </p>
      ${
        connection.latestError
          ? `
            <div class="callout" data-tone="danger" style="margin-top: 0.9rem;">
              <strong>Latest issue</strong>
              <p class="tiny-copy">${escapeHtml(connection.latestError)}</p>
            </div>
          `
          : ""
      }
      <div class="button-row" style="margin-top: 0.95rem;">
        ${
          canConnect
            ? `<button class="button" type="button" data-action="connect-provider" data-connection-id="${escapeHtml(connection.id)}">
                ${connection.status === "error" ? "Reconnect" : "Connect"}
              </button>`
            : ""
        }
        ${
          canSync
            ? `<button class="ghost-button" type="button" data-action="sync-provider" data-connection-id="${escapeHtml(connection.id)}">
                Sync now
              </button>`
            : ""
        }
      </div>
    </article>
  `;
}

function renderConnectionsSection(state) {
  const connectedCount = state.connections.filter((connection) => connection.status === "connected").length;
  const reconnectCount = state.connections.filter((connection) =>
    ["error", "unsupported", "provider_check_required"].includes(connection.status)
  ).length;
  const sourceMap = new Map(state.config.sources.map((source) => [source.id, source]));

  return `
    <section class="section">
      <div class="section-header">
        <div>
          <h2 class="section-title">Connections</h2>
          <p class="section-copy">
            Connected providers sync into the backend ledger. Manual-only providers stay configured here so the review flow can still track them alongside synced banks.
          </p>
        </div>
        <div class="stack">
          <span class="status-pill" data-state="${connectedCount ? "connected" : "not_connected"}">${connectedCount} connected</span>
          <span class="status-pill" data-state="${reconnectCount ? "error" : "complete"}">
            ${reconnectCount ? `${reconnectCount} need attention` : "provider checks green"}
          </span>
        </div>
      </div>
      <div class="connection-grid">
        ${state.connections.map((connection) => renderConnectionCard(connection, sourceMap)).join("")}
      </div>
    </section>
  `;
}

function renderSourceCard(source, bundleView) {
  const statusSource = bundleView.sources.find((item) => item.id === source.id);
  const status = statusSource?.status || "missing";
  const template = getTemplateById(source.templateId);
  const importRecord = statusSource?.importRecord;
  const linkedConnection = statusSource?.linkedConnection || null;
  const importDetails =
    importRecord?.sourceKind === "truelayer"
      ? [
          ["Synced via", importRecord.sourceName || linkedConnection?.displayName || "TrueLayer"],
          ["Sync run", importRecord.syncRunId || "Current month sync"],
          ["Provider", importRecord.providerId || linkedConnection?.providerId || "Pending"]
        ]
      : importRecord
        ? [
            ["Imported file", importRecord.fileName || "Manual import"],
            ["Imported at", importRecord.importedAt ? new Date(importRecord.importedAt).toLocaleString("en-GB") : "Saved"]
          ]
        : [];

  return `
    <article class="source-card">
      <div class="source-head">
        <div>
          <h3>${escapeHtml(source.name)}</h3>
          <p class="source-copy">${escapeHtml(template?.label || source.templateId)}</p>
        </div>
        <span class="source-status" data-state="${escapeHtml(status)}">${escapeHtml(status === "synced" ? "synced" : status)}</span>
      </div>
      ${
        linkedConnection
          ? `
            <p class="tiny-copy" style="margin-bottom: 0.95rem;">
              Linked provider: <strong>${escapeHtml(linkedConnection.displayName)}</strong> (${escapeHtml(connectionStatusLabel(linkedConnection))}).
              ${linkedConnection.manualOnly ? "This source relies on manual uploads." : "If the provider sync covers this month, the checklist counts it as satisfied."}
            </p>
          `
          : ""
      }
      <div class="form-grid">
        <div class="field">
          <label for="source-name-${escapeHtml(source.id)}">Manual import label</label>
          <input id="source-name-${escapeHtml(source.id)}" data-source-id="${escapeHtml(source.id)}" data-field="name" value="${escapeHtml(source.name)}" />
        </div>
        <div class="field">
          <label for="source-account-${escapeHtml(source.id)}">Account label</label>
          <input id="source-account-${escapeHtml(source.id)}" data-source-id="${escapeHtml(source.id)}" data-field="accountLabel" value="${escapeHtml(source.accountLabel || "")}" />
        </div>
        <div class="field">
          <label for="source-type-${escapeHtml(source.id)}">Account type</label>
          <select id="source-type-${escapeHtml(source.id)}" data-source-id="${escapeHtml(source.id)}" data-field="accountType">
            ${["cash", "debt", "investment", "none"]
              .map(
                (option) =>
                  `<option value="${option}" ${source.accountType === option ? "selected" : ""}>${option}</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="field">
          <label for="source-access-${escapeHtml(source.id)}">Accessibility</label>
          <select id="source-access-${escapeHtml(source.id)}" data-source-id="${escapeHtml(source.id)}" data-field="accessibility">
            ${["accessible", "pension"]
              .map(
                (option) =>
                  `<option value="${option}" ${source.accessibility === option ? "selected" : ""}>${option}</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="field">
          <label for="source-from-${escapeHtml(source.id)}">Active from</label>
          <input id="source-from-${escapeHtml(source.id)}" type="month" data-source-id="${escapeHtml(source.id)}" data-field="activeFrom" value="${escapeHtml(source.activeFrom)}" />
        </div>
        <div class="field">
          <label for="source-to-${escapeHtml(source.id)}">Active to</label>
          <input id="source-to-${escapeHtml(source.id)}" type="month" data-source-id="${escapeHtml(source.id)}" data-field="activeTo" value="${escapeHtml(source.activeTo || "")}" />
        </div>
      </div>
      <div class="button-row" style="margin-top: 0.95rem;">
        <label class="tiny-pill">
          <input type="checkbox" data-source-id="${escapeHtml(source.id)}" data-field="active" ${source.active ? "checked" : ""} />
          Active
        </label>
        <label class="tiny-pill">
          <input type="checkbox" data-source-id="${escapeHtml(source.id)}" data-field="required" ${source.required ? "checked" : ""} />
          Required for completion
        </label>
        <button class="ghost-button" type="button" data-action="toggle-skip" data-source-id="${escapeHtml(source.id)}">
          ${status === "skipped" ? "Unskip" : "Skip"} ${escapeHtml(bundleView.label)}
        </button>
      </div>
      ${
        importDetails.length
          ? `
            <div class="mini-stats" style="margin-top: 0.95rem;">
              ${importDetails
                .map(
                  ([label, value]) => `
                    <div class="mini-stat">
                      <span>${escapeHtml(label)}</span>
                      <strong>${escapeHtml(value)}</strong>
                    </div>
                  `
                )
                .join("")}
            </div>
          `
          : ""
      }
    </article>
  `;
}

function renderSetupSection(state, bundleView) {
  return `
    <section class="section">
      <div class="section-header">
        <div>
          <h2 class="section-title">Fallback Imports</h2>
          <p class="section-copy">
            These sources define the manual fallback path. The <code>Manual import label</code> must match the
            <code>Source Label</code> column in uploaded CSVs, but connected providers can satisfy the checklist automatically once a sync lands for the month.
          </p>
        </div>
      </div>

      <div class="grid-2">
        <div class="summary-card">
          <div class="summary-head">
            <div>
              <h3>Tracker defaults</h3>
              <p class="summary-copy">Choose when the history starts and add any extra manual templates you want to keep in the fallback path.</p>
            </div>
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="trackingStartMonth">Tracking start month</label>
              <input id="trackingStartMonth" type="month" data-meta-field="trackingStartMonth" value="${escapeHtml(state.meta.trackingStartMonth)}" />
            </div>
            <div class="field">
              <label for="newSourceTemplate">Add source from template</label>
              <select id="newSourceTemplate">
                ${TEMPLATE_DEFINITIONS.map(
                  (template) => `<option value="${escapeHtml(template.id)}">${escapeHtml(template.label)}</option>`
                ).join("")}
              </select>
            </div>
            <div class="field">
              <label for="newSourceName">New source label</label>
              <input id="newSourceName" placeholder="Example: ISA Broker" />
            </div>
          </div>
          <div class="button-row" style="margin-top: 0.95rem;">
            <button class="button" type="button" data-action="add-source">Add source</button>
            <button class="danger-button" type="button" data-action="reset-app">Reset demo data</button>
          </div>
        </div>

        <div class="summary-card">
          <div class="summary-head">
            <div>
              <h3>Completion rule</h3>
              <p class="summary-copy">A month advances when every active fallback source is imported, synced, or explicitly skipped.</p>
            </div>
            <span class="status-pill" data-state="${bundleView.complete ? "complete" : "missing"}">
              ${bundleView.complete ? "ready" : `${bundleView.missingRequired.length} required missing`}
            </span>
          </div>
          <ul class="detail-list">
            <li><span>Month in focus</span><strong>${escapeHtml(bundleView.label)}</strong></li>
            <li><span>Required missing</span><strong>${bundleView.missingRequired.length}</strong></li>
            <li><span>Optional missing</span><strong>${bundleView.missingOptional.length}</strong></li>
            <li><span>Locked</span><strong>${bundleView.locked ? "Yes" : "No"}</strong></li>
          </ul>
        </div>
      </div>

      <div class="source-grid" style="margin-top: 1.2rem;">
        ${state.config.sources.map((source) => renderSourceCard(source, bundleView)).join("")}
      </div>
    </section>
  `;
}

function renderImportSection(bundleView) {
  return `
    <section class="section">
      <div class="section-header">
        <div>
          <h2 class="section-title">Manual Import Recovery</h2>
          <p class="section-copy">
            Upload files only for ${escapeHtml(bundleView.label)}. This path is for manual-only providers,
            replacements, or cases where a live sync is missing or unsupported.
          </p>
        </div>
        <span class="status-pill" data-state="${bundleView.complete ? "complete" : "missing"}">
          ${bundleView.complete ? "Bundle complete" : "Bundle open"}
        </span>
      </div>

      <div class="grid-2">
        <div class="file-drop">
          <strong>Upload CSV or TSV bundle</strong>
          <p class="tiny-copy">
            The importer still uses strict templates. If you re-upload a source that already exists for the month, the app replaces that source’s manual data.
          </p>
          <label class="file-button">
            Choose files
            <input class="file-input" id="importFiles" type="file" multiple accept=".csv,.tsv,.txt" />
          </label>
        </div>
        <div class="summary-card">
          <div class="summary-head">
            <div>
              <h3>Checklist for ${escapeHtml(bundleView.label)}</h3>
              <p class="summary-copy">Synced providers and manual uploads both satisfy the same monthly checklist.</p>
            </div>
          </div>
          <ul class="detail-list">
            ${bundleView.sources
              .map(
                (source) => `
                  <li>
                    <span>${escapeHtml(source.name)}${source.required ? " • required" : " • optional"}</span>
                    <strong>${escapeHtml(source.status)}</strong>
                  </li>
                `
              )
              .join("")}
          </ul>
        </div>
      </div>
    </section>
  `;
}

function importRecordMeta(importRecord) {
  if (importRecord.sourceKind === "truelayer") {
    return `${importRecord.templateName} • ${importRecord.providerId || "provider pending"} • ${importRecord.syncRunId || "current sync"}`;
  }

  return `${importRecord.templateName} • ${importRecord.fileName || "manual import"}`;
}

function renderReviewSection(state, snapshot, reviewMonth, bundleView) {
  const summary = explainSnapshot(snapshot);

  return `
    <section class="section">
      <div class="section-header">
        <div>
          <h2 class="section-title">Month Review</h2>
          <p class="section-copy">
            Review synced and imported totals together, inspect the savings-rate ingredients, and lock the month once it feels trustworthy.
          </p>
        </div>
        <div class="button-row">
          <div class="field" style="min-width: 180px;">
            <label for="reviewMonth">Review month</label>
            <select id="reviewMonth" data-ui-field="reviewMonth">
              ${state.reviewMonths
                .map(
                  (month) =>
                    `<option value="${escapeHtml(month)}" ${month === reviewMonth ? "selected" : ""}>${escapeHtml(monthLabel(month))}</option>`
                )
                .join("")}
            </select>
          </div>
          <button class="ghost-button" type="button" data-action="toggle-lock" data-month="${escapeHtml(reviewMonth)}">
            ${bundleView.locked ? "Unlock month" : "Lock month"}
          </button>
        </div>
      </div>

      ${
        !snapshot
          ? `
            <div class="callout" data-tone="warning">
              <strong>No data yet for this month</strong>
              <p class="tiny-copy">A sync or manual import will populate the review cards here as soon as one source lands.</p>
            </div>
          `
          : `
            <div class="summary-grid">
              <article class="summary-card">
                <div class="summary-head">
                  <div>
                    <h3>${escapeHtml(summary.headline)}</h3>
                    <p class="summary-copy">${escapeHtml(summary.summary)}</p>
                  </div>
                  <span class="status-pill" data-state="${snapshot.complete ? "complete" : "missing"}">${snapshot.complete ? "Complete" : "In progress"}</span>
                </div>
                <ul class="number-list">
                  ${summary.totals
                    .map(
                      ([label, value]) => `
                        <li><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></li>
                      `
                    )
                    .join("")}
                </ul>
              </article>

              <article class="summary-card">
                <div class="summary-head">
                  <div>
                    <h3>Savings-rate ingredients</h3>
                    <p class="summary-copy">This is the monthly breakdown used before the two savings-rate formulas are applied.</p>
                  </div>
                </div>
                <ul class="number-list">
                  <li><span>Cash saved to savings accounts</span><strong>${escapeHtml(formatCurrency(snapshot.savings.cashSavedToSavingsAccounts))}</strong></li>
                  <li><span>Cash moved to investments</span><strong>${escapeHtml(formatCurrency(snapshot.savings.cashMovedToAccessibleInvestments))}</strong></li>
                  <li><span>Employee pension contribution</span><strong>${escapeHtml(formatCurrency(snapshot.savings.employeePensionContribution))}</strong></li>
                  <li><span>Retained stock value</span><strong>${escapeHtml(formatCurrency(snapshot.savings.retainedStockValue))}</strong></li>
                  <li><span>Employer pension match</span><strong>${escapeHtml(formatCurrency(snapshot.compensation.employerPensionMatch))}</strong></li>
                </ul>
              </article>

              <article class="summary-card">
                <div class="summary-head">
                  <div>
                    <h3>Accessible vs pension</h3>
                    <p class="summary-copy">Balances stay split so the FIRE calculator can separate early-access wealth from pension-locked assets.</p>
                  </div>
                </div>
                <ul class="number-list">
                  <li><span>Accessible invested</span><strong>${escapeHtml(formatCurrency(snapshot.investedTotals.accessible))}</strong></li>
                  <li><span>Pension invested</span><strong>${escapeHtml(formatCurrency(snapshot.investedTotals.pension))}</strong></li>
                  <li><span>Personal savings rate</span><strong>${escapeHtml(formatPercent(snapshot.savingsMetrics.personalSavingsRate))}</strong></li>
                  <li><span>All-in savings rate</span><strong>${escapeHtml(formatPercent(snapshot.savingsMetrics.allInSavingsRate))}</strong></li>
                </ul>
              </article>
            </div>

            ${
              snapshot.warnings.length
                ? `
                  <div class="callout" data-tone="warning" style="margin-top: 1rem;">
                    <strong>Review warnings</strong>
                    <ul class="template-list">
                      ${snapshot.warnings.map((warning) => `<li><span>${escapeHtml(warning)}</span></li>`).join("")}
                    </ul>
                  </div>
                `
                : ""
            }

            <div class="review-grid" style="margin-top: 1rem;">
              ${snapshot.imports
                .map(
                  (importRecord) => `
                    <article class="review-card">
                      <div class="review-head">
                        <div>
                          <h3>${escapeHtml(importRecord.sourceName)}</h3>
                          <p class="review-copy">${escapeHtml(importRecordMeta(importRecord))}</p>
                        </div>
                        <span class="status-pill" data-state="${escapeHtml(importRecord.sourceKind === "truelayer" ? "connected" : "complete")}">
                          ${escapeHtml(importRecord.sourceKind === "truelayer" ? "synced" : "manual")}
                        </span>
                      </div>
                      <ul class="number-list">
                        <li><span>Expenses</span><strong>${escapeHtml(formatCurrency(importRecord.summary.expenseTotal))}</strong></li>
                        <li><span>Investment funding</span><strong>${escapeHtml(formatCurrency(importRecord.summary.cashMovedToAccessibleInvestments))}</strong></li>
                        <li><span>Pension employee</span><strong>${escapeHtml(formatCurrency(importRecord.summary.pensionEmployeeContribution))}</strong></li>
                        <li><span>Employer match</span><strong>${escapeHtml(formatCurrency(importRecord.summary.pensionEmployerMatch))}</strong></li>
                      </ul>
                    </article>
                  `
                )
                .join("")}
            </div>
          `
      }
    </section>
  `;
}

function renderFireSection(state, dashboard) {
  const scenario = buildFireScenarioModel(state, dashboard);

  return `
    <section class="section">
      <div class="section-header">
        <div>
          <h2 class="section-title">FIRE Playground</h2>
          <p class="section-copy">
            Start from the latest synced and imported snapshot, then nudge assumptions without mutating the underlying ledger.
          </p>
        </div>
      </div>

      ${
        !scenario
          ? `
            <div class="callout" data-tone="warning">
              <strong>Waiting for data</strong>
              <p class="tiny-copy">Complete at least one month with a sync or manual import to seed the calculator.</p>
            </div>
          `
          : `
            <div class="fire-layout">
              <div class="fire-panel">
                <div class="form-grid">
                  <div class="field">
                    <label for="fire-expenses">Monthly expenses</label>
                    <input id="fire-expenses" type="number" min="0" step="50" data-fire-field="monthlyExpensesOverride" value="${scenario.monthlyExpenses}" />
                  </div>
                  <div class="field">
                    <label for="fire-accessible">Accessible contribution</label>
                    <input id="fire-accessible" type="number" min="0" step="50" data-fire-field="accessibleContributionOverride" value="${scenario.accessibleContribution}" />
                  </div>
                  <div class="field">
                    <label for="fire-pension">Pension contribution</label>
                    <input id="fire-pension" type="number" min="0" step="50" data-fire-field="pensionContributionOverride" value="${scenario.pensionContribution}" />
                  </div>
                  <div class="field">
                    <label for="fire-return">Annual return</label>
                    <input id="fire-return" type="number" min="0" max="0.2" step="0.005" data-fire-field="annualReturn" value="${scenario.annualReturn}" />
                  </div>
                  <div class="field">
                    <label for="fire-withdrawal">Withdrawal rate</label>
                    <input id="fire-withdrawal" type="number" min="0.02" max="0.08" step="0.0025" data-fire-field="withdrawalRate" value="${scenario.withdrawalRate}" />
                  </div>
                  <div class="field">
                    <label for="fire-age">Current age</label>
                    <input id="fire-age" type="number" min="18" max="80" step="1" data-fire-field="currentAge" value="${scenario.currentAge}" />
                  </div>
                  <div class="field">
                    <label for="fire-pension-age">Pension access age</label>
                    <input id="fire-pension-age" type="number" min="40" max="80" step="1" data-fire-field="pensionAccessAge" value="${scenario.pensionAccessAge}" />
                  </div>
                </div>
              </div>

              <div class="fire-results">
                <article class="fire-result">
                  <span>Target number</span>
                  <strong>${escapeHtml(scenario.formatted.target)}</strong>
                  <p class="tiny-copy">At ${escapeHtml(scenario.formatted.withdrawalRate)}, this is ${escapeHtml(scenario.formatted.multiple)} annual spending.</p>
                </article>
                <article class="fire-result">
                  <span>Accessible FI</span>
                  <strong>${escapeHtml(scenario.formatted.accessibleFi)}</strong>
                  <p class="tiny-copy">Accessible investments must cover spending before pension is available.</p>
                </article>
                <article class="fire-result">
                  <span>Pension-supported retirement FI</span>
                  <strong>${escapeHtml(scenario.formatted.retirementFi)}</strong>
                  <p class="tiny-copy">The pension track only counts once the scenario reaches pension access age.</p>
                </article>
                <article class="fire-result">
                  <span>Scenario inputs</span>
                  <strong>${escapeHtml(scenario.formatted.annualReturn)} annual return</strong>
                  <p class="tiny-copy">Editable assumptions stay separate from the actual synced and imported data.</p>
                </article>
              </div>
            </div>
          `
      }
    </section>
  `;
}

function renderTemplateSection() {
  const cards = [
    {
      title: "Monzo / Revolut bank CSVs",
      copy: "Fallback format for bank expenses, savings funding, investment funding, and closing balance.",
      file: "sample-data/2026-01-monzo-current.csv"
    },
    {
      title: "Amex card CSV",
      copy: "Fallback format for expenses, refunds, and payments without double-counting the card repayment.",
      file: "sample-data/2026-01-amex-card.csv"
    },
    {
      title: "Investment & pension summaries",
      copy: "Manual-only v1 path for Trading 212 and Aviva, with balances and monthly contribution rows.",
      file: "sample-data/2026-01-brokerage.csv"
    },
    {
      title: "Compensation summary",
      copy: "Manual-only v1 path for stock compensation, retained value, and bonus investing inputs.",
      file: "sample-data/2026-01-compensation.csv"
    }
  ];

  return `
    <section class="section">
      <div class="section-header">
        <div>
          <h2 class="section-title">Template Guides</h2>
          <p class="section-copy">
            These sample files remain the contract for the manual fallback path while the backend handles connected providers.
          </p>
        </div>
      </div>
      <div class="template-grid">
        ${cards
          .map(
            (card) => `
              <article class="template-card">
                <h3>${escapeHtml(card.title)}</h3>
                <p>${escapeHtml(card.copy)}</p>
                <a class="ghost-button" href="./${escapeHtml(card.file)}" download>Download sample</a>
              </article>
            `
          )
          .join("")}
      </div>
    </section>
  `;
}

export function renderApp(root, { state, dashboard, targetMonth, reviewMonth, flash }) {
  const bundleView = buildMonthBundleView(state, targetMonth);
  const reviewBundle = buildMonthBundleView(state, reviewMonth);
  const snapshot = state.snapshotByMonth[reviewMonth] || null;

  root.innerHTML = `
    <div class="app">
      ${renderHero(targetMonth, state)}
      ${renderFlash(flash)}
      ${renderMetrics(dashboard)}
      ${renderConnectionsSection(state)}
      ${renderSetupSection(state, bundleView)}
      ${renderImportSection(bundleView)}
      ${renderReviewSection(state, snapshot, reviewMonth, reviewBundle)}
      ${renderFireSection(state, dashboard)}
      ${renderTemplateSection()}
      <p class="footer-note">
        Server-backed demo with persistent JSON state and TrueLayer-compatible connection flows. Add live TrueLayer credentials to move beyond mock syncs.
      </p>
    </div>
  `;
}
