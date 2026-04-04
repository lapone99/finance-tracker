import { compareMonth, monthLabel, monthRange, shiftMonth, toMonthKey } from "./months.js";
import { normalizeKey, roundTo, slugify, sum, uid } from "./utils.js";

function parseDateMonth(value, fallbackMonth) {
  if (!value) {
    return fallbackMonth;
  }

  const normalized = String(value).slice(0, 7);
  return /^\d{4}-\d{2}$/.test(normalized) ? normalized : fallbackMonth;
}

function ensureArray(value) {
  return Array.isArray(value) ? value : [];
}

function buildEntryDedupeKey(entry) {
  if (entry.providerTransactionId) {
    return `${entry.sourceKind}:${entry.connectionId || entry.sourceId}:${entry.accountId || "none"}:${entry.providerTransactionId}`;
  }

  return [
    entry.sourceKind,
    entry.connectionId || entry.sourceId || "none",
    entry.accountId || "none",
    entry.month,
    entry.rowType,
    roundTo(entry.amount || 0, 2),
    entry.bookedAt || "",
    normalizeKey(entry.description || ""),
    normalizeKey(entry.metadata?.origin || "")
  ].join(":");
}

function buildBalanceSnapshotDedupeKey(snapshot) {
  return [
    snapshot.sourceKind,
    snapshot.connectionId || snapshot.sourceId || "none",
    snapshot.accountId,
    snapshot.month,
    snapshot.balanceType || "closing"
  ].join(":");
}

function investmentContributionOrigin(entry) {
  const explicitOrigin = normalizeKey(entry.metadata?.origin || "");
  if (explicitOrigin) {
    return explicitOrigin;
  }

  if (entry.sourceKind === "manual") {
    if (entry.templateId === "broker_investment") {
      return "investment_account";
    }

    if (entry.templateId === "monzo_current" || entry.templateId === "revolut_current") {
      return "bank_funding";
    }
  }

  return "";
}

function compensationOrigin(entry) {
  const explicitOrigin = normalizeKey(entry.metadata?.origin || "");
  if (explicitOrigin === "compensation_summary" || explicitOrigin === "bank_income") {
    return explicitOrigin;
  }

  if (entry.sourceKind === "manual") {
    if (entry.templateId === "compensation_summary") {
      return "compensation_summary";
    }

    if (entry.templateId === "monzo_current" || entry.templateId === "revolut_current") {
      return "bank_income";
    }
  }

  return explicitOrigin || "bank_income";
}

function findLatestSnapshotForAccount(snapshots, month, accountId) {
  return snapshots
    .filter((snapshot) => snapshot.month === month && snapshot.accountId === accountId)
    .sort((left, right) => String(left.asOf).localeCompare(String(right.asOf)))
    .at(-1);
}

function upsertBy(stateList, item, keyField) {
  const index = stateList.findIndex((existing) => existing[keyField] === item[keyField]);
  if (index >= 0) {
    stateList[index] = item;
  } else {
    stateList.push(item);
  }
}

function upsertAccount(state, account) {
  const index = state.accounts.findIndex((existing) => existing.id === account.id);
  if (index >= 0) {
    state.accounts[index] = {
      ...state.accounts[index],
      ...account
    };
  } else {
    state.accounts.push(account);
  }
}

function removeManualSourceRows(state, sourceId, month) {
  state.normalizedEntries = state.normalizedEntries.filter(
    (entry) => !(entry.sourceKind === "manual" && entry.sourceId === sourceId && entry.month === month)
  );
  state.balanceSnapshots = state.balanceSnapshots.filter(
    (snapshot) => !(snapshot.sourceKind === "manual" && snapshot.sourceId === sourceId && snapshot.month === month)
  );
}

function createBaseEntry({
  sourceKind,
  sourceId = "",
  connectionId = "",
  accountId = "",
  month,
  bookedAt = "",
  rowType,
  amount,
  currency = "GBP",
  description = "",
  merchantName = "",
  category = "",
  accessibility = "accessible",
  providerTransactionId = "",
  sourceName = "",
  templateName = "",
  templateId = "",
  fileName = "",
  syncRunId = "",
  providerId = "",
  metadata = {}
}) {
  const entry = {
    id: uid("entry"),
    sourceKind,
    sourceId,
    connectionId,
    accountId,
    month,
    bookedAt,
    rowType,
    amount: roundTo(amount),
    currency,
    description,
    merchantName,
    category,
    accessibility,
    providerTransactionId,
    sourceName,
    templateName,
    templateId,
    fileName,
    syncRunId,
    providerId,
    metadata
  };

  entry.dedupeKey = buildEntryDedupeKey(entry);
  return entry;
}

function createBalanceSnapshot({
  sourceKind,
  sourceId = "",
  connectionId = "",
  accountId,
  month,
  asOf,
  amount,
  currency = "GBP",
  balanceType = "closing",
  accountType = "cash",
  accessibility = "accessible",
  sourceName = "",
  fileName = "",
  syncRunId = "",
  providerId = "",
  metadata = {}
}) {
  const snapshot = {
    id: uid("balance"),
    sourceKind,
    sourceId,
    connectionId,
    accountId,
    month,
    asOf,
    amount: roundTo(amount),
    currency,
    balanceType,
    accountType,
    accessibility,
    sourceName,
    fileName,
    syncRunId,
    providerId,
    metadata
  };

  snapshot.dedupeKey = buildBalanceSnapshotDedupeKey(snapshot);
  return snapshot;
}

function detectCashInflowType(row) {
  const haystack = normalizeKey(
    [row["Merchant"], row["Counterparty"], row["Description"], row["Category"], row["Entry Type"]]
      .filter(Boolean)
      .join(" ")
  );

  if (haystack.includes("bonus")) {
    return "cash_bonus";
  }

  if (haystack.includes("salary") || haystack.includes("payroll") || haystack.includes("employer")) {
    return "cash_salary";
  }

  return "transfer";
}

function detectCardCreditType(row) {
  const haystack = normalizeKey([row["Description"], row["Category"], row["Kind"]].filter(Boolean).join(" "));
  if (haystack.includes("refund")) {
    return "refund";
  }

  if (haystack.includes("payment") || haystack.includes("direct debit")) {
    return "transfer";
  }

  return "refund";
}

function normalizeManualAccount(source, accountRecord, importedSource) {
  return {
    id: accountRecord.id,
    connectionId: source.id,
    providerAccountId: accountRecord.id,
    displayName: accountRecord.name,
    accountType: accountRecord.type,
    accessibility: accountRecord.accessibility,
    currency: "GBP",
    manualOnly: true,
    providerKind: "manual",
    sourceId: source.id,
    providerId: source.templateId,
    lastSeenAt: importedSource.importedAt
  };
}

export function normalizeManualImport(importedSource, source) {
  const month = importedSource.month;
  const importedAt = importedSource.importedAt || new Date().toISOString();
  const entries = [];
  const balanceSnapshots = [];
  const accounts = importedSource.accounts.map((accountRecord) => normalizeManualAccount(source, accountRecord, importedSource));

  importedSource.accounts.forEach((accountRecord) => {
    balanceSnapshots.push(
      createBalanceSnapshot({
        sourceKind: "manual",
        sourceId: source.id,
        connectionId: source.id,
        accountId: accountRecord.id,
        month,
        asOf: importedAt,
        amount: accountRecord.endingBalance,
        accountType: accountRecord.type,
        accessibility: accountRecord.accessibility,
        sourceName: source.name,
        fileName: importedSource.fileName,
        providerId: importedSource.templateId
      })
    );
  });

  const rawRows = ensureArray(importedSource.rawRows);

  if (importedSource.templateId === "monzo_current" || importedSource.templateId === "revolut_current") {
    rawRows.forEach((row) => {
      const rowMonth = parseDateMonth(row["Month"], month);
      const amount = Math.abs(Number.parseFloat(String(row["Amount"]).replace(/,/g, ""))) || 0;
      const entryType = normalizeKey(row["Entry Type"] || "");
      const flow = normalizeKey(row["Flow"] || row["Direction"] || "");
      const bookedAt = row["Date"] || row["Completed Date"] || importedAt;

      if (entryType === "expense" && flow === "out") {
        entries.push(
          createBaseEntry({
            sourceKind: "manual",
            sourceId: source.id,
            connectionId: source.id,
            accountId: source.id,
            month: rowMonth,
            bookedAt,
            rowType: "expense",
            amount,
            description: row["Merchant"] || row["Counterparty"] || "",
            merchantName: row["Merchant"] || row["Counterparty"] || "",
            category: row["Category"] || "Uncategorised",
            sourceName: source.name,
            templateName: importedSource.templateName,
            templateId: importedSource.templateId,
            fileName: importedSource.fileName
          })
        );
        return;
      }

      if (entryType === "refund") {
        entries.push(
          createBaseEntry({
            sourceKind: "manual",
            sourceId: source.id,
            connectionId: source.id,
            accountId: source.id,
            month: rowMonth,
            bookedAt,
            rowType: "refund",
            amount,
            description: row["Merchant"] || row["Counterparty"] || "",
            merchantName: row["Merchant"] || row["Counterparty"] || "",
            category: row["Category"] || "Uncategorised",
            sourceName: source.name,
            templateName: importedSource.templateName,
            templateId: importedSource.templateId,
            fileName: importedSource.fileName
          })
        );
        return;
      }

      if (entryType === "savings_funding") {
        entries.push(
          createBaseEntry({
            sourceKind: "manual",
            sourceId: source.id,
            connectionId: source.id,
            accountId: source.id,
            month: rowMonth,
            bookedAt,
            rowType: "savings_contribution",
            amount,
            description: row["Merchant"] || row["Counterparty"] || "",
            merchantName: row["Merchant"] || row["Counterparty"] || "",
            category: row["Category"] || "Savings",
            sourceName: source.name,
            templateName: importedSource.templateName,
            templateId: importedSource.templateId,
            fileName: importedSource.fileName
          })
        );
        return;
      }

      if (entryType === "investment_funding") {
        entries.push(
          createBaseEntry({
            sourceKind: "manual",
            sourceId: source.id,
            connectionId: source.id,
            accountId: source.id,
            month: rowMonth,
            bookedAt,
            rowType: "investment_contribution",
            amount,
            accessibility: "accessible",
            description: row["Merchant"] || row["Counterparty"] || "",
            merchantName: row["Merchant"] || row["Counterparty"] || "",
            category: row["Category"] || "Investing",
            sourceName: source.name,
            templateName: importedSource.templateName,
            templateId: importedSource.templateId,
            fileName: importedSource.fileName,
            metadata: {
              origin: "bank_funding"
            }
          })
        );
        return;
      }

      if (entryType === "income" && flow === "in") {
        entries.push(
          createBaseEntry({
            sourceKind: "manual",
            sourceId: source.id,
            connectionId: source.id,
            accountId: source.id,
            month: rowMonth,
            bookedAt,
            rowType: detectCashInflowType(row),
            amount,
            description: row["Merchant"] || row["Counterparty"] || "",
            merchantName: row["Merchant"] || row["Counterparty"] || "",
            category: row["Category"] || "Income",
            sourceName: source.name,
            templateName: importedSource.templateName,
            templateId: importedSource.templateId,
            fileName: importedSource.fileName,
            metadata: {
              origin: "bank_income"
            }
          })
        );
        return;
      }

      if (entryType === "transfer" || entryType === "card_payment") {
        entries.push(
          createBaseEntry({
            sourceKind: "manual",
            sourceId: source.id,
            connectionId: source.id,
            accountId: source.id,
            month: rowMonth,
            bookedAt,
            rowType: "transfer",
            amount,
            description: row["Merchant"] || row["Counterparty"] || "",
            merchantName: row["Merchant"] || row["Counterparty"] || "",
            category: row["Category"] || "Transfer",
            sourceName: source.name,
            templateName: importedSource.templateName,
            templateId: importedSource.templateId,
            fileName: importedSource.fileName
          })
        );
      }
    });
  }

  if (importedSource.templateId === "amex_card") {
    rawRows.forEach((row) => {
      const rowMonth = parseDateMonth(row["Month"], month);
      const amount = Math.abs(Number.parseFloat(String(row["Amount"]).replace(/,/g, ""))) || 0;
      const kind = normalizeKey(row["Kind"] || "");
      const bookedAt = row["Posted Date"] || importedAt;

      if (kind === "expense") {
        entries.push(
          createBaseEntry({
            sourceKind: "manual",
            sourceId: source.id,
            connectionId: source.id,
            accountId: source.id,
            month: rowMonth,
            bookedAt,
            rowType: "expense",
            amount,
            description: row["Description"] || "",
            merchantName: row["Description"] || "",
            category: row["Category"] || "Card Spend",
            sourceName: source.name,
            templateName: importedSource.templateName,
            templateId: importedSource.templateId,
            fileName: importedSource.fileName
          })
        );
        return;
      }

      entries.push(
        createBaseEntry({
          sourceKind: "manual",
          sourceId: source.id,
          connectionId: source.id,
          accountId: source.id,
          month: rowMonth,
          bookedAt,
          rowType: detectCardCreditType(row),
          amount,
          description: row["Description"] || "",
          merchantName: row["Description"] || "",
          category: row["Category"] || "Card",
          sourceName: source.name,
          templateName: importedSource.templateName,
          templateId: importedSource.templateId,
          fileName: importedSource.fileName
        })
      );
    });
  }

  if (importedSource.templateId === "broker_investment") {
    rawRows.forEach((row, index) => {
      const rowMonth = parseDateMonth(row["Month"], month);
      const accountId = `${source.id}-${slugify(row["Account Name"] || `account-${index + 1}`)}`;
      const accessibility = normalizeKey(row["Accessibility"] || "") === "pension" ? "pension" : "accessible";
      const contribution = Math.abs(Number.parseFloat(String(row["Cash Contribution"]).replace(/,/g, ""))) || 0;

      if (contribution > 0) {
        entries.push(
          createBaseEntry({
            sourceKind: "manual",
            sourceId: source.id,
            connectionId: source.id,
            accountId,
            month: rowMonth,
            bookedAt: importedAt,
            rowType: "investment_contribution",
            amount: contribution,
            accessibility,
            description: row["Account Name"] || "Broker Contribution",
            category: "Investment Contribution",
            sourceName: source.name,
            templateName: importedSource.templateName,
            templateId: importedSource.templateId,
            fileName: importedSource.fileName,
            metadata: {
              origin: "investment_account"
            }
          })
        );
      }
    });
  }

  if (importedSource.templateId === "pension_summary") {
    rawRows.forEach((row, index) => {
      const rowMonth = parseDateMonth(row["Month"], month);
      const accountId = `${source.id}-${slugify(row["Account Name"] || `pension-${index + 1}`)}`;
      const employeeContribution = Math.abs(Number.parseFloat(String(row["Employee Contribution"]).replace(/,/g, ""))) || 0;
      const employerMatch = Math.abs(Number.parseFloat(String(row["Employer Match"]).replace(/,/g, ""))) || 0;

      if (employeeContribution > 0) {
        entries.push(
          createBaseEntry({
            sourceKind: "manual",
            sourceId: source.id,
            connectionId: source.id,
            accountId,
            month: rowMonth,
            bookedAt: importedAt,
            rowType: "employee_pension",
            amount: employeeContribution,
            accessibility: "pension",
            description: row["Account Name"] || "Pension",
            category: "Pension",
            sourceName: source.name,
            templateName: importedSource.templateName,
            templateId: importedSource.templateId,
            fileName: importedSource.fileName
          })
        );
      }

      if (employerMatch > 0) {
        entries.push(
          createBaseEntry({
            sourceKind: "manual",
            sourceId: source.id,
            connectionId: source.id,
            accountId,
            month: rowMonth,
            bookedAt: importedAt,
            rowType: "employer_pension_match",
            amount: employerMatch,
            accessibility: "pension",
            description: row["Account Name"] || "Pension",
            category: "Pension Match",
            sourceName: source.name,
            templateName: importedSource.templateName,
            templateId: importedSource.templateId,
            fileName: importedSource.fileName
          })
        );
      }
    });
  }

  if (importedSource.templateId === "compensation_summary") {
    rawRows.forEach((row) => {
      const rowMonth = parseDateMonth(row["Month"], month);
      const addCompEntry = (rowType, field, metadata = {}) => {
        const amount = Math.abs(Number.parseFloat(String(row[field]).replace(/,/g, ""))) || 0;
        if (!amount) {
          return;
        }

        entries.push(
          createBaseEntry({
            sourceKind: "manual",
            sourceId: source.id,
            connectionId: source.id,
            accountId: source.id,
            month: rowMonth,
            bookedAt: importedAt,
            rowType,
            amount,
            description: source.name,
            category: rowType,
            sourceName: source.name,
            templateName: importedSource.templateName,
            templateId: importedSource.templateId,
            fileName: importedSource.fileName,
            metadata: {
              origin: "compensation_summary",
              ...metadata
            }
          })
        );
      };

      addCompEntry("cash_salary", "Cash Salary");
      addCompEntry("cash_bonus", "Cash Bonus");
      addCompEntry("vested_stock_gross", "Vested Stock Gross");
      addCompEntry("retained_stock_value", "Retained Stock Value");
      addCompEntry("investment_contribution", "Invested Bonus", { origin: "bonus" });
    });
  }

  return {
    accounts,
    entries,
    balanceSnapshots
  };
}

function classifyTrueLayerTransfer(description, transactionCategory, connectionCategory) {
  const haystack = normalizeKey([description, transactionCategory].filter(Boolean).join(" "));

  if (connectionCategory === "card" && (haystack.includes("payment") || haystack.includes("direct debit"))) {
    return "transfer";
  }

  if (
    haystack.includes("transfer") ||
    haystack.includes("payment to") ||
    haystack.includes("payment from") ||
    haystack.includes("card payment") ||
    haystack.includes("faster payment") ||
    haystack.includes("bank transfer")
  ) {
    return "transfer";
  }

  return "";
}

function classifyTrueLayerNegative(description, transactionCategory, connectionCategory) {
  const haystack = normalizeKey([description, transactionCategory].filter(Boolean).join(" "));

  if (connectionCategory === "card" && (haystack.includes("payment") || haystack.includes("direct debit"))) {
    return {
      rowType: "transfer",
      metadata: {}
    };
  }

  if (
    haystack.includes("trading 212") ||
    haystack.includes("broker") ||
    haystack.includes("isa") ||
    haystack.includes("invest") ||
    haystack.includes("stocks")
  ) {
    return {
      rowType: "investment_contribution",
      metadata: {
        origin: "bank_funding"
      }
    };
  }

  if (
    haystack.includes("marcus") ||
    haystack.includes("savings pot") ||
    haystack.includes("savings") ||
    haystack.includes("emergency fund")
  ) {
    return {
      rowType: "savings_contribution",
      metadata: {
        origin: "bank_funding"
      }
    };
  }

  const transferType = classifyTrueLayerTransfer(description, transactionCategory, connectionCategory);
  if (transferType) {
    return {
      rowType: transferType,
      metadata: {}
    };
  }

  return {
    rowType: "expense",
    metadata: {}
  };
}

function classifyTrueLayerPositive(description, transactionCategory, connectionCategory) {
  const transferType = classifyTrueLayerTransfer(description, transactionCategory, connectionCategory);
  if (transferType) {
    return transferType;
  }

  const haystack = normalizeKey([description, transactionCategory].filter(Boolean).join(" "));

  if (haystack.includes("bonus")) {
    return "cash_bonus";
  }

  if (haystack.includes("salary") || haystack.includes("payroll")) {
    return "cash_salary";
  }

  if (connectionCategory === "card") {
    return "refund";
  }

  return "transfer";
}

function buildTrueLayerAccountRecord(connection, accountLike, accountType, displayName) {
  const providerAccountId = accountLike.account_id || accountLike.card_id || accountLike.id;
  return {
    id: `${connection.id}:${providerAccountId}`,
    connectionId: connection.id,
    providerAccountId,
    displayName,
    accountType,
    accessibility: connection.accessibility,
    currency: accountLike.currency || "GBP",
    manualOnly: false,
    providerKind: "truelayer",
    sourceId: "",
    providerId: connection.providerId || "",
    lastSeenAt: new Date().toISOString()
  };
}

export function normalizeTrueLayerSync({
  connection,
  providerId,
  syncRunId,
  syncedAt,
  accounts = [],
  cards = [],
  balancesByAccountId = {},
  transactionsByAccountId = {}
}) {
  const entries = [];
  const balanceSnapshots = [];
  const accountRecords = [];

  const ingestAccountLike = (accountLike, accountType, connectionCategory) => {
    const providerAccountId = accountLike.account_id || accountLike.card_id || accountLike.id;
    const accountId = `${connection.id}:${providerAccountId}`;
    const month = parseDateMonth(syncedAt, toMonthKey());
    const displayName = accountLike.display_name || accountLike.name || connection.displayName;
    accountRecords.push(buildTrueLayerAccountRecord(connection, accountLike, accountType, displayName));

    const balance = balancesByAccountId[providerAccountId];
    if (balance && Number.isFinite(balance.current)) {
      balanceSnapshots.push(
        createBalanceSnapshot({
          sourceKind: "truelayer",
          connectionId: connection.id,
          accountId,
          month,
          asOf: syncedAt,
          amount: balance.current,
          currency: balance.currency || accountLike.currency || "GBP",
          balanceType: "closing",
          accountType,
          accessibility: connection.accessibility,
          sourceName: connection.displayName,
          syncRunId,
          providerId
        })
      );
    }

    ensureArray(transactionsByAccountId[providerAccountId]).forEach((transaction) => {
      const transactionId = transaction.transaction_id || transaction.id || "";
      const amount = Math.abs(Number(transaction.amount || 0));
      const description = transaction.description || transaction.normalised_provider_transaction_id || displayName;
      const transactionCategory = transaction.transaction_category || transaction.transaction_type || "";
      const bookedAt = transaction.timestamp || transaction.update_timestamp || syncedAt;
      const entryMonth = parseDateMonth(bookedAt, month);
      let rowType = "expense";
      let rowMetadata = {
        pending: Boolean(transaction.pending),
        transactionCategory,
        transactionClass: transaction.transaction_classification || "",
        providerReference: transaction.normalised_provider_transaction_id || ""
      };

      if (Number(transaction.amount || 0) >= 0) {
        rowType = classifyTrueLayerPositive(description, transactionCategory, connectionCategory);
      } else {
        const negativeClassification = classifyTrueLayerNegative(description, transactionCategory, connectionCategory);
        rowType = negativeClassification.rowType;
        rowMetadata = {
          ...rowMetadata,
          ...negativeClassification.metadata
        };
      }

      entries.push(
        createBaseEntry({
          sourceKind: "truelayer",
          connectionId: connection.id,
          accountId,
          month: entryMonth,
          bookedAt,
          rowType,
          amount,
          currency: transaction.currency || accountLike.currency || "GBP",
          description,
          merchantName: transaction.merchant_name || transaction.merchant_name || "",
          category: transactionCategory || "provider_transaction",
          accessibility: connection.accessibility,
          providerTransactionId: transactionId,
          sourceName: connection.displayName,
          syncRunId,
          providerId,
          metadata: rowMetadata
        })
      );
    });
  };

  accounts.forEach((account) => {
    ingestAccountLike(account, "cash", "bank");
  });

  cards.forEach((card) => {
    ingestAccountLike(card, "debt", "card");
  });

  return {
    accounts: accountRecords,
    entries,
    balanceSnapshots
  };
}

function addLedgerRecords(state, { accounts = [], entries = [], balanceSnapshots = [] }) {
  accounts.forEach((account) => {
    upsertAccount(state, account);
  });

  entries.forEach((entry) => {
    upsertBy(state.normalizedEntries, entry, "dedupeKey");
  });

  balanceSnapshots.forEach((snapshot) => {
    upsertBy(state.balanceSnapshots, snapshot, "dedupeKey");
  });
}

export function ingestManualImport(state, importedSource, source) {
  removeManualSourceRows(state, source.id, importedSource.month);
  const records = normalizeManualImport(importedSource, source);
  addLedgerRecords(state, records);
}

export function ingestTrueLayerSync(state, normalizedSync) {
  addLedgerRecords(state, normalizedSync);
}

function groupImportSummary(entries, balanceSnapshots, month) {
  const groups = new Map();

  const upsertGroup = (key, seed) => {
    if (!groups.has(key)) {
      groups.set(key, {
        ...seed,
        summary: {
          expenseTotal: 0,
          cashMovedToAccessibleInvestments: 0,
          pensionEmployeeContribution: 0,
          pensionEmployerMatch: 0
        }
      });
    }

    return groups.get(key);
  };

  entries.forEach((entry) => {
    const key = entry.sourceKind === "manual"
      ? `manual:${entry.sourceId}:${entry.fileName}`
      : `sync:${entry.connectionId}:${entry.syncRunId || month}`;
    const group = upsertGroup(key, {
      sourceKind: entry.sourceKind,
      sourceId: entry.sourceId || "",
      connectionId: entry.connectionId || "",
      sourceName: entry.sourceName,
      templateName: entry.templateName || "TrueLayer Sync",
      fileName: entry.fileName || "",
      syncRunId: entry.syncRunId || "",
      providerId: entry.providerId || ""
    });

    if (entry.rowType === "expense") {
      group.summary.expenseTotal += entry.amount;
    } else if (entry.rowType === "refund") {
      group.summary.expenseTotal -= entry.amount;
    } else if (entry.rowType === "investment_contribution" && entry.accessibility !== "pension") {
      group.summary.cashMovedToAccessibleInvestments += entry.amount;
    } else if (entry.rowType === "employee_pension") {
      group.summary.pensionEmployeeContribution += entry.amount;
    } else if (entry.rowType === "employer_pension_match") {
      group.summary.pensionEmployerMatch += entry.amount;
    }
  });

  balanceSnapshots.forEach((snapshot) => {
    const key = snapshot.sourceKind === "manual"
      ? `manual:${snapshot.sourceId}:${snapshot.fileName}`
      : `sync:${snapshot.connectionId}:${snapshot.syncRunId || month}`;
    upsertGroup(key, {
      sourceKind: snapshot.sourceKind,
      sourceId: snapshot.sourceId || "",
      connectionId: snapshot.connectionId || "",
      sourceName: snapshot.sourceName,
      templateName: snapshot.sourceKind === "manual" ? "Manual Balance" : "TrueLayer Sync",
      fileName: snapshot.fileName || "",
      syncRunId: snapshot.syncRunId || "",
      providerId: snapshot.providerId || ""
    });
  });

  return [...groups.values()];
}

function knownMonths(state) {
  const discovered = new Set(Object.keys(state.months || {}));
  ensureArray(state.normalizedEntries).forEach((entry) => {
    if (entry.month) {
      discovered.add(entry.month);
    }
  });
  ensureArray(state.balanceSnapshots).forEach((snapshot) => {
    if (snapshot.month) {
      discovered.add(snapshot.month);
    }
  });

  const months = [...discovered].filter(Boolean).sort(compareMonth);
  if (!months.length) {
    return [state.meta?.trackingStartMonth || toMonthKey()];
  }

  return months;
}

function sumBy(entries, rowType, predicate = () => true) {
  return sum(entries.filter((entry) => entry.rowType === rowType && predicate(entry)).map((entry) => entry.amount));
}

export function buildLedgerMonthlySnapshot(state, month) {
  const monthRecord = state.months?.[month] || {
    locked: false,
    notes: "",
    imports: {}
  };
  const entries = ensureArray(state.normalizedEntries).filter((entry) => entry.month === month);
  const balanceSnapshots = ensureArray(state.balanceSnapshots).filter((snapshot) => snapshot.month === month);
  const accountsById = new Map(ensureArray(state.accounts).map((account) => [account.id, account]));
  const latestBalances = [];

  for (const account of accountsById.values()) {
    const latestSnapshot = findLatestSnapshotForAccount(balanceSnapshots, month, account.id);
    if (latestSnapshot) {
      latestBalances.push({
        ...latestSnapshot,
        account
      });
    }
  }

  if (!entries.length && !latestBalances.length && !Object.keys(monthRecord.imports || {}).length) {
    return null;
  }

  const expenseTotal = sumBy(entries, "expense") - sumBy(entries, "refund");
  const cashSavedToSavingsAccounts = sumBy(entries, "savings_contribution");
  const bankTrackedAccessibleInvestmentFunding = sumBy(
    entries,
    "investment_contribution",
    (entry) =>
      entry.accessibility !== "pension" &&
      ["", "bank_funding"].includes(investmentContributionOrigin(entry))
  );
  const investmentAccountContributions = sumBy(
    entries,
    "investment_contribution",
    (entry) => entry.accessibility !== "pension" && investmentContributionOrigin(entry) === "investment_account"
  );
  const pensionEmployeeContribution = sumBy(entries, "employee_pension");
  const pensionEmployerMatch = sumBy(entries, "employer_pension_match");
  const compensationSummaryCashSalary = sumBy(
    entries,
    "cash_salary",
    (entry) => compensationOrigin(entry) === "compensation_summary"
  );
  const bankCashSalary = sumBy(entries, "cash_salary", (entry) => compensationOrigin(entry) !== "compensation_summary");
  const cashSalary = compensationSummaryCashSalary || bankCashSalary;
  const compensationSummaryCashBonus = sumBy(
    entries,
    "cash_bonus",
    (entry) => compensationOrigin(entry) === "compensation_summary"
  );
  const bankCashBonus = sumBy(entries, "cash_bonus", (entry) => compensationOrigin(entry) !== "compensation_summary");
  const cashBonus = compensationSummaryCashBonus || bankCashBonus;
  const vestedStockGross = sumBy(entries, "vested_stock_gross");
  const retainedStockValue = sumBy(entries, "retained_stock_value");
  const investedBonus = sumBy(
    entries,
    "investment_contribution",
    (entry) => investmentContributionOrigin(entry) === "bonus"
  );
  const cashMovedToAccessibleInvestments = Math.max(
    bankTrackedAccessibleInvestmentFunding,
    investmentAccountContributions,
    investedBonus
  );
  const grossCompensation = cashSalary + cashBonus + vestedStockGross;
  const personalSaved =
    pensionEmployeeContribution + cashSavedToSavingsAccounts + cashMovedToAccessibleInvestments + retainedStockValue;
  const allInSaved = personalSaved + pensionEmployerMatch;
  const allInCompensation = grossCompensation + pensionEmployerMatch;

  const accessibleInvestedTotal = sum(
    latestBalances
      .filter(
        (snapshot) =>
          snapshot.account.accountType === "investment" && snapshot.account.accessibility !== "pension"
      )
      .map((snapshot) => snapshot.amount)
  );

  const pensionInvestedTotal = sum(
    latestBalances
      .filter(
        (snapshot) =>
          snapshot.account.accountType === "investment" && snapshot.account.accessibility === "pension"
      )
      .map((snapshot) => snapshot.amount)
  );

  const warnings = [
    ...new Set(
      Object.values(monthRecord.imports || {})
        .flatMap((importRecord) => ensureArray(importRecord.warnings))
        .filter(Boolean)
    )
  ];

  return {
    month,
    label: monthLabel(month),
    complete: true,
    locked: Boolean(monthRecord.locked),
    notes: monthRecord.notes || "",
    imports: groupImportSummary(entries, latestBalances, month),
    accounts: latestBalances.map((snapshot) => ({
      id: snapshot.account.id,
      name: snapshot.account.displayName,
      type: snapshot.account.accountType,
      accessibility: snapshot.account.accessibility,
      endingBalance: snapshot.amount
    })),
    warnings,
    expenseBreakdown: entries
      .filter((entry) => entry.rowType === "expense" || entry.rowType === "refund")
      .reduce((accumulator, entry) => {
        const sign = entry.rowType === "refund" ? -1 : 1;
        accumulator[entry.category || "Uncategorised"] =
          (accumulator[entry.category || "Uncategorised"] || 0) + sign * entry.amount;
        return accumulator;
      }, {}),
    expenseTotal: roundTo(expenseTotal),
    incomeTotal: roundTo(cashSalary + cashBonus),
    transferTotal: roundTo(sumBy(entries, "transfer")),
    compensation: {
      grossCompensation: roundTo(grossCompensation),
      cashSalary: roundTo(cashSalary),
      cashBonus: roundTo(cashBonus),
      vestedStockGross: roundTo(vestedStockGross),
      employerPensionMatch: roundTo(pensionEmployerMatch)
    },
    savings: {
      cashSavedToSavingsAccounts: roundTo(cashSavedToSavingsAccounts),
      cashMovedToAccessibleInvestments: roundTo(cashMovedToAccessibleInvestments),
      employeePensionContribution: roundTo(pensionEmployeeContribution),
      retainedStockValue: roundTo(retainedStockValue),
      personalSaved: roundTo(personalSaved),
      allInSaved: roundTo(allInSaved),
      investedBonus: roundTo(investedBonus)
    },
    savingsMetrics: {
      personalSavingsRate: grossCompensation > 0 ? personalSaved / grossCompensation : 0,
      allInSavingsRate: allInCompensation > 0 ? allInSaved / allInCompensation : 0
    },
    investedTotals: {
      accessible: roundTo(accessibleInvestedTotal),
      pension: roundTo(pensionInvestedTotal),
      total: roundTo(accessibleInvestedTotal + pensionInvestedTotal)
    },
    fireInputs: {
      monthlyExpenses: roundTo(expenseTotal),
      accessibleContribution: roundTo(cashSavedToSavingsAccounts + cashMovedToAccessibleInvestments),
      pensionContribution: roundTo(pensionEmployeeContribution + pensionEmployerMatch)
    }
  };
}

export function recomputeMonthlySnapshots(state) {
  const months = knownMonths(state);
  const latestMonth = months[months.length - 1];
  const endMonth = compareMonth(latestMonth, toMonthKey()) > 0 ? latestMonth : toMonthKey();
  const allMonths = monthRange(state.meta?.trackingStartMonth || toMonthKey(), shiftMonth(endMonth, 0));
  const snapshots = {};

  allMonths.forEach((month) => {
    const snapshot = buildLedgerMonthlySnapshot(state, month);
    if (snapshot) {
      snapshots[month] = snapshot;
    }
  });

  state.monthlySnapshots = snapshots;
  return snapshots;
}
