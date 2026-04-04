import { parseDelimitedText } from "./csv.js";
import { detectTemplate, extractSourceLabel } from "./templates.js";
import { ingestManualImport, recomputeMonthlySnapshots } from "./ledger.js";
import { normalizeKey } from "./utils.js";
import { monthIsInWindow } from "./months.js";

function resolveSource(state, templateId, sourceLabel, targetMonth) {
  const expectedSources = state.config.sources.filter((source) => {
    if (!source.active || source.templateId !== templateId) {
      return false;
    }

    return monthIsInWindow(targetMonth, source.activeFrom, source.activeTo);
  });

  if (!expectedSources.length) {
    throw new Error(`No active source is configured for template ${templateId} in ${targetMonth}.`);
  }

  const normalizedLabel = normalizeKey(sourceLabel);
  const exactMatch = expectedSources.find((source) => normalizeKey(source.name) === normalizedLabel);

  if (exactMatch) {
    return exactMatch;
  }

  if (!normalizedLabel && expectedSources.length === 1) {
    return expectedSources[0];
  }

  throw new Error(
    `Could not match source label "${sourceLabel || "blank"}" to an active ${templateId} source for ${targetMonth}.`
  );
}

export function parseImportFile({ state, fileName, text, targetMonth }) {
  const parsed = parseDelimitedText(text);
  if (!parsed.headers.length) {
    throw new Error(`"${fileName}" is empty.`);
  }

  const template = detectTemplate(parsed.headers);
  if (!template) {
    throw new Error(`"${fileName}" does not match a known import template.`);
  }

  if (!parsed.rows.length) {
    throw new Error(`"${fileName}" does not contain any data rows.`);
  }

  const sourceLabel = extractSourceLabel(parsed.rows);
  const monthValues = [...new Set(parsed.rows.map((row) => row["Month"]).filter(Boolean))];
  const fileMonth = monthValues[0];

  if (!fileMonth) {
    throw new Error(`"${fileName}" is missing a Month column value.`);
  }

  if (fileMonth !== targetMonth) {
    throw new Error(`"${fileName}" is for ${fileMonth}, but the next month to fill is ${targetMonth}.`);
  }

  const source = resolveSource(state, template.id, sourceLabel, targetMonth);
  return template.parseRows(source, parsed.rows, fileName);
}

export function applyImportToDraft(draft, importedSource) {
  const source = draft.config.sources.find((candidate) => candidate.id === importedSource.sourceId);
  const monthRecord = draft.months[importedSource.month] || {
    month: importedSource.month,
    locked: false,
    notes: "",
    imports: {},
    skippedSourceIds: []
  };

  monthRecord.imports[importedSource.sourceId] = importedSource;
  monthRecord.skippedSourceIds = monthRecord.skippedSourceIds.filter((sourceId) => sourceId !== importedSource.sourceId);
  monthRecord.locked = false;
  draft.months[importedSource.month] = monthRecord;

  if (source) {
    ingestManualImport(draft, importedSource, source);
    recomputeMonthlySnapshots(draft);
  }
}
