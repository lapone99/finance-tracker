import { parseAmount, slugify, unique, normalizeKey } from "./utils.js";

function buildBaseImport(source, template, month, fileName) {
  return {
    sourceId: source.id,
    sourceName: source.name,
    templateId: template.id,
    templateName: template.label,
    fileName,
    month,
    importedAt: new Date().toISOString(),
    rawRows: [],
    summary: {
      expenseTotal: 0,
      incomeTotal: 0,
      transferTotal: 0,
      cashSavedToSavingsAccounts: 0,
      cashMovedToAccessibleInvestments: 0,
      bankTrackedInvestmentFunding: 0,
      investmentAccountContributions: 0,
      pensionEmployeeContribution: 0,
      pensionEmployerMatch: 0,
      cashSalary: 0,
      cashBonus: 0,
      vestedStockGross: 0,
      retainedStockValue: 0,
      investedBonus: 0,
      dividendReinvested: 0
    },
    expenseBreakdown: {},
    accounts: [],
    warnings: []
  };
}

function collectSingleMonth(rows) {
  const months = unique(rows.map((row) => row["Month"]).filter(Boolean));
  return {
    month: months[0] || "",
    warnings: months.length > 1 ? [`File contains multiple months: ${months.join(", ")}`] : []
  };
}

function collectSourceLabel(rows) {
  const labels = unique(rows.map((row) => row["Source Label"]).filter(Boolean));
  return labels[0] || "";
}

function addExpenseBreakdown(target, category, amount) {
  const key = category || "Uncategorised";
  target[key] = (target[key] || 0) + amount;
}

function bankAccountFromSource(source, closingBalance) {
  if (source.accountType === "none" || !Number.isFinite(closingBalance)) {
    return [];
  }

  return [
    {
      id: source.id,
      name: source.accountLabel || source.name,
      type: source.accountType,
      accessibility: source.accessibility || "accessible",
      endingBalance: closingBalance
    }
  ];
}

function parseBankLikeImport(source, template, rows, fileName, options) {
  const base = buildBaseImport(source, template, collectSingleMonth(rows).month, fileName);
  const { warnings } = collectSingleMonth(rows);
  base.warnings.push(...warnings);
  base.rawRows = rows.map((row) => ({ ...row }));

  let lastClosingBalance = null;

  rows.forEach((row) => {
    const category = row[options.categoryKey] || "Uncategorised";
    const amount = Math.abs(parseAmount(row[options.amountKey]));
    const entryType = normalizeKey(row[options.entryTypeKey] || "");
    const flow = normalizeKey(row[options.flowKey] || "");
    const closingValue = parseAmount(row[options.closingBalanceKey]);

    if (row[options.closingBalanceKey] !== "") {
      lastClosingBalance = closingValue;
    }

    const isOutgoing = flow === "out" || flow === "debit";
    const isIncoming = flow === "in" || flow === "credit";
    const isRefund = entryType === "refund";

    if ((isOutgoing && entryType === "expense") || isRefund) {
      const signedAmount = isRefund ? -amount : amount;
      base.summary.expenseTotal += signedAmount;
      addExpenseBreakdown(base.expenseBreakdown, category, signedAmount);
      return;
    }

    if (entryType === "income" || (isIncoming && entryType === "salary")) {
      base.summary.incomeTotal += amount;
      return;
    }

    if (entryType === "savings_funding") {
      base.summary.cashSavedToSavingsAccounts += amount;
      return;
    }

    if (entryType === "investment_funding") {
      base.summary.cashMovedToAccessibleInvestments += amount;
      base.summary.bankTrackedInvestmentFunding += amount;
      return;
    }

    if (entryType === "transfer" || entryType === "card_payment") {
      base.summary.transferTotal += amount;
    }
  });

  if (lastClosingBalance === null && source.accountType !== "none") {
    base.warnings.push("No closing balance found for this import.");
  }

  base.accounts = bankAccountFromSource(source, lastClosingBalance);
  return base;
}

function parseAmexImport(source, template, rows, fileName) {
  const base = buildBaseImport(source, template, collectSingleMonth(rows).month, fileName);
  const { warnings } = collectSingleMonth(rows);
  base.warnings.push(...warnings);
  base.rawRows = rows.map((row) => ({ ...row }));

  let lastClosingBalance = null;

  rows.forEach((row) => {
    const category = row["Category"] || "Uncategorised";
    const amount = Math.abs(parseAmount(row["Amount"]));
    const kind = normalizeKey(row["Kind"] || "");
    const closingValue = parseAmount(row["Closing Balance"]);

    if (row["Closing Balance"] !== "") {
      lastClosingBalance = closingValue;
    }

    if (kind === "expense") {
      base.summary.expenseTotal += amount;
      addExpenseBreakdown(base.expenseBreakdown, category, amount);
      return;
    }

    if (kind === "refund") {
      base.summary.expenseTotal -= amount;
      addExpenseBreakdown(base.expenseBreakdown, category, -amount);
      return;
    }

    if (kind === "payment") {
      base.summary.transferTotal += amount;
    }
  });

  if (lastClosingBalance === null) {
    base.warnings.push("No closing balance found for this import.");
  }

  base.accounts = bankAccountFromSource(source, lastClosingBalance);
  return base;
}

function parseBrokerImport(source, template, rows, fileName) {
  const base = buildBaseImport(source, template, collectSingleMonth(rows).month, fileName);
  const { warnings } = collectSingleMonth(rows);
  base.warnings.push(...warnings);
  base.rawRows = rows.map((row) => ({ ...row }));

  base.accounts = rows.map((row, index) => {
    const accessibility = normalizeKey(row["Accessibility"] || "") === "pension" ? "pension" : "accessible";
    const endingBalance = parseAmount(row["Ending Balance"]);
    const contribution = Math.abs(parseAmount(row["Cash Contribution"]));
    const dividendReinvested = Math.abs(parseAmount(row["Dividend Reinvested"]));

    base.summary.dividendReinvested += dividendReinvested;
    if (accessibility === "accessible") {
      base.summary.cashMovedToAccessibleInvestments += contribution;
      base.summary.investmentAccountContributions += contribution;
    }

    return {
      id: `${source.id}-${slugify(row["Account Name"] || `account-${index + 1}`)}`,
      name: row["Account Name"] || `Account ${index + 1}`,
      type: "investment",
      accessibility,
      endingBalance
    };
  });

  return base;
}

function parsePensionImport(source, template, rows, fileName) {
  const base = buildBaseImport(source, template, collectSingleMonth(rows).month, fileName);
  const { warnings } = collectSingleMonth(rows);
  base.warnings.push(...warnings);
  base.rawRows = rows.map((row) => ({ ...row }));

  base.accounts = rows.map((row, index) => {
    base.summary.pensionEmployeeContribution += Math.abs(parseAmount(row["Employee Contribution"]));
    base.summary.pensionEmployerMatch += Math.abs(parseAmount(row["Employer Match"]));

    return {
      id: `${source.id}-${slugify(row["Account Name"] || `pension-${index + 1}`)}`,
      name: row["Account Name"] || `Pension ${index + 1}`,
      type: "investment",
      accessibility: "pension",
      endingBalance: parseAmount(row["Ending Balance"])
    };
  });

  return base;
}

function parseCompensationImport(source, template, rows, fileName) {
  const base = buildBaseImport(source, template, collectSingleMonth(rows).month, fileName);
  const { warnings } = collectSingleMonth(rows);
  base.warnings.push(...warnings);
  base.rawRows = rows.map((row) => ({ ...row }));

  rows.forEach((row) => {
    base.summary.cashSalary += Math.abs(parseAmount(row["Cash Salary"]));
    base.summary.cashBonus += Math.abs(parseAmount(row["Cash Bonus"]));
    base.summary.vestedStockGross += Math.abs(parseAmount(row["Vested Stock Gross"]));
    base.summary.retainedStockValue += Math.abs(parseAmount(row["Retained Stock Value"]));
    base.summary.investedBonus += Math.abs(parseAmount(row["Invested Bonus"]));
  });

  if (base.summary.retainedStockValue > base.summary.vestedStockGross) {
    base.warnings.push("Retained stock value is higher than vested stock gross.");
  }

  if (base.summary.investedBonus > base.summary.cashBonus) {
    base.warnings.push("Invested bonus is higher than cash bonus.");
  }

  return base;
}

export const TEMPLATE_DEFINITIONS = [
  {
    id: "monzo_current",
    label: "Monzo CSV",
    kind: "bank",
    headers: [
      "Month",
      "Source Label",
      "Date",
      "Merchant",
      "Category",
      "Amount",
      "Flow",
      "Entry Type",
      "Closing Balance"
    ],
    parseRows(source, rows, fileName) {
      return parseBankLikeImport(source, this, rows, fileName, {
        categoryKey: "Category",
        amountKey: "Amount",
        entryTypeKey: "Entry Type",
        flowKey: "Flow",
        closingBalanceKey: "Closing Balance"
      });
    }
  },
  {
    id: "amex_card",
    label: "Amex CSV",
    kind: "card",
    headers: [
      "Month",
      "Source Label",
      "Posted Date",
      "Description",
      "Category",
      "Amount",
      "Kind",
      "Closing Balance"
    ],
    parseRows(source, rows, fileName) {
      return parseAmexImport(source, this, rows, fileName);
    }
  },
  {
    id: "revolut_current",
    label: "Revolut CSV",
    kind: "bank",
    headers: [
      "Month",
      "Source Label",
      "Completed Date",
      "Counterparty",
      "Category",
      "Amount",
      "Direction",
      "Entry Type",
      "Closing Balance"
    ],
    parseRows(source, rows, fileName) {
      return parseBankLikeImport(source, this, rows, fileName, {
        categoryKey: "Category",
        amountKey: "Amount",
        entryTypeKey: "Entry Type",
        flowKey: "Direction",
        closingBalanceKey: "Closing Balance"
      });
    }
  },
  {
    id: "broker_investment",
    label: "Investment Summary CSV",
    kind: "investment",
    headers: [
      "Month",
      "Source Label",
      "Account Name",
      "Accessibility",
      "Ending Balance",
      "Cash Contribution",
      "Dividend Reinvested"
    ],
    parseRows(source, rows, fileName) {
      return parseBrokerImport(source, this, rows, fileName);
    }
  },
  {
    id: "pension_summary",
    label: "Pension Summary CSV",
    kind: "pension",
    headers: [
      "Month",
      "Source Label",
      "Account Name",
      "Ending Balance",
      "Employee Contribution",
      "Employer Match"
    ],
    parseRows(source, rows, fileName) {
      return parsePensionImport(source, this, rows, fileName);
    }
  },
  {
    id: "compensation_summary",
    label: "Compensation Summary CSV",
    kind: "compensation",
    headers: [
      "Month",
      "Source Label",
      "Cash Salary",
      "Cash Bonus",
      "Vested Stock Gross",
      "Retained Stock Value",
      "Invested Bonus"
    ],
    parseRows(source, rows, fileName) {
      return parseCompensationImport(source, this, rows, fileName);
    }
  }
];

export function getTemplateById(templateId) {
  return TEMPLATE_DEFINITIONS.find((template) => template.id === templateId);
}

export function detectTemplate(headers) {
  return TEMPLATE_DEFINITIONS.find((template) => {
    if (template.headers.length !== headers.length) {
      return false;
    }

    return template.headers.every((header, index) => header === headers[index]);
  });
}

export function extractSourceLabel(rows) {
  return collectSourceLabel(rows);
}
