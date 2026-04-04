import { compareMonth, monthIsInWindow, monthLabel, monthRange, shiftMonth, toMonthKey } from "./months.js";
import { formatCurrency, formatMultiple, formatPercent, roundTo, sum } from "./utils.js";
import { buildLedgerMonthlySnapshot, recomputeMonthlySnapshots } from "./ledger.js";

function getExpectedSources(sources, month) {
  return sources.filter((source) => source.active && monthIsInWindow(month, source.activeFrom, source.activeTo));
}

export function buildMonthBundleView(state, month) {
  const record = state.months[month] || {
    imports: {},
    skippedSourceIds: [],
    locked: false,
    notes: ""
  };
  const expectedSources = getExpectedSources(state.config.sources, month);
  const snapshotImports = state.monthlySnapshots?.[month]?.imports || [];

  const sources = expectedSources.map((source) => {
    const imported = record.imports[source.id];
    const skipped = record.skippedSourceIds.includes(source.id);
    const linkedConnection = (state.connections || []).find((connection) =>
      (connection.linkedManualSourceIds || []).includes(source.id)
    );
    const syncedImport = linkedConnection
      ? snapshotImports.find(
          (recordedImport) =>
            recordedImport.sourceKind === "truelayer" && recordedImport.connectionId === linkedConnection.id
        )
      : null;
    let status = "missing";

    if (imported) {
      status = "complete";
    } else if (skipped) {
      status = "skipped";
    } else if (syncedImport) {
      status = "synced";
    }

    return {
      ...source,
      status,
      importRecord: imported || syncedImport || null,
      linkedConnection
    };
  });

  const missingRequired = sources.filter((source) => source.required && source.status === "missing");
  const missingOptional = sources.filter((source) => !source.required && source.status === "missing");
  const complete = sources.every((source) =>
    source.status === "complete" || source.status === "synced" || source.status === "skipped"
  );

  return {
    month,
    label: monthLabel(month),
    locked: record.locked,
    notes: record.notes,
    sources,
    complete,
    missingRequired,
    missingOptional
  };
}

export function getTargetMonth(state, currentMonth = toMonthKey()) {
  const trackedMonths = Object.keys(state.months).sort(compareMonth);
  const horizonBase = trackedMonths.length ? trackedMonths[trackedMonths.length - 1] : currentMonth;
  const horizon = compareMonth(horizonBase, currentMonth) >= 0 ? shiftMonth(horizonBase, 1) : currentMonth;

  for (const month of monthRange(state.meta.trackingStartMonth, horizon)) {
    if (!buildMonthBundleView(state, month).complete) {
      return month;
    }
  }

  return horizon;
}

export function createMonthlySnapshot(state, month) {
  if (state.monthlySnapshots?.[month]) {
    return state.monthlySnapshots[month];
  }

  if (state.normalizedEntries?.length || state.balanceSnapshots?.length) {
    return buildLedgerMonthlySnapshot(state, month);
  }

  const bundle = buildMonthBundleView(state, month);
  const imports = bundle.sources
    .map((source) => source.importRecord)
    .filter(Boolean);

  if (!imports.length) {
    return null;
  }

  const totals = imports.reduce(
    (accumulator, importedSource) => {
      const { summary } = importedSource;
      accumulator.expenseTotal += summary.expenseTotal;
      accumulator.incomeTotal += summary.incomeTotal;
      accumulator.transferTotal += summary.transferTotal;
      accumulator.cashSavedToSavingsAccounts += summary.cashSavedToSavingsAccounts;
      accumulator.cashMovedToAccessibleInvestments += summary.cashMovedToAccessibleInvestments;
      accumulator.bankTrackedInvestmentFunding += summary.bankTrackedInvestmentFunding;
      accumulator.investmentAccountContributions += summary.investmentAccountContributions;
      accumulator.pensionEmployeeContribution += summary.pensionEmployeeContribution;
      accumulator.pensionEmployerMatch += summary.pensionEmployerMatch;
      accumulator.cashSalary += summary.cashSalary;
      accumulator.cashBonus += summary.cashBonus;
      accumulator.vestedStockGross += summary.vestedStockGross;
      accumulator.retainedStockValue += summary.retainedStockValue;
      accumulator.investedBonus += summary.investedBonus;
      accumulator.dividendReinvested += summary.dividendReinvested;

      Object.entries(importedSource.expenseBreakdown).forEach(([category, amount]) => {
        accumulator.expenseBreakdown[category] = (accumulator.expenseBreakdown[category] || 0) + amount;
      });

      accumulator.accounts.push(...importedSource.accounts);
      accumulator.warnings.push(...importedSource.warnings);
      return accumulator;
    },
    {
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
      dividendReinvested: 0,
      expenseBreakdown: {},
      accounts: [],
      warnings: []
    }
  );

  const investmentFunding = Math.max(
    totals.bankTrackedInvestmentFunding,
    totals.investmentAccountContributions,
    totals.investedBonus
  );
  const cashMovedToSavingsInvestments = totals.cashSavedToSavingsAccounts + investmentFunding;
  const grossCompensation = totals.cashSalary + totals.cashBonus + totals.vestedStockGross;
  const personalSaved =
    totals.pensionEmployeeContribution + cashMovedToSavingsInvestments + totals.retainedStockValue;
  const allInSaved = personalSaved + totals.pensionEmployerMatch;
  const allInCompensation = grossCompensation + totals.pensionEmployerMatch;

  const accessibleInvestedTotal = totals.accounts
    .filter((account) => account.type === "investment" && account.accessibility !== "pension")
    .reduce((total, account) => total + account.endingBalance, 0);
  const pensionInvestedTotal = totals.accounts
    .filter((account) => account.type === "investment" && account.accessibility === "pension")
    .reduce((total, account) => total + account.endingBalance, 0);

  return {
    month,
    label: monthLabel(month),
    complete: bundle.complete,
    locked: bundle.locked,
    notes: bundle.notes,
    imports,
    accounts: totals.accounts,
    warnings: [...new Set(totals.warnings)],
    expenseBreakdown: totals.expenseBreakdown,
    expenseTotal: roundTo(totals.expenseTotal),
    incomeTotal: roundTo(totals.incomeTotal),
    transferTotal: roundTo(totals.transferTotal),
    compensation: {
      grossCompensation: roundTo(grossCompensation),
      cashSalary: roundTo(totals.cashSalary),
      cashBonus: roundTo(totals.cashBonus),
      vestedStockGross: roundTo(totals.vestedStockGross),
      employerPensionMatch: roundTo(totals.pensionEmployerMatch)
    },
    savings: {
      cashSavedToSavingsAccounts: roundTo(totals.cashSavedToSavingsAccounts),
      cashMovedToAccessibleInvestments: roundTo(investmentFunding),
      employeePensionContribution: roundTo(totals.pensionEmployeeContribution),
      retainedStockValue: roundTo(totals.retainedStockValue),
      personalSaved: roundTo(personalSaved),
      allInSaved: roundTo(allInSaved),
      investedBonus: roundTo(totals.investedBonus)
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
      monthlyExpenses: roundTo(totals.expenseTotal),
      accessibleContribution: roundTo(cashMovedToSavingsInvestments),
      pensionContribution: roundTo(totals.pensionEmployeeContribution + totals.pensionEmployerMatch)
    }
  };
}

export function getCompletedSnapshots(state) {
  if (state.monthlySnapshots && Object.keys(state.monthlySnapshots).length) {
    return Object.values(state.monthlySnapshots).sort((left, right) => compareMonth(left.month, right.month));
  }

  return Object.keys(state.months)
    .sort(compareMonth)
    .map((month) => createMonthlySnapshot(state, month))
    .filter((snapshot) => snapshot && buildMonthBundleView(state, snapshot.month).complete);
}

export function getReviewMonths(state) {
  if (state.monthlySnapshots && Object.keys(state.monthlySnapshots).length) {
    const months = new Set([...Object.keys(state.monthlySnapshots), getTargetMonth(state)]);
    return [...months].sort(compareMonth).reverse();
  }

  const targetMonth = getTargetMonth(state);
  return monthRange(state.meta.trackingStartMonth, targetMonth).reverse();
}

export function computeRollingExpenseAverage(snapshots, count = 3) {
  const recent = snapshots.slice(-count);
  if (!recent.length) {
    return 0;
  }

  return sum(recent.map((snapshot) => snapshot.expenseTotal)) / recent.length;
}

export function computeFireProjection({
  accessibleInvested,
  pensionInvested,
  monthlyExpenses,
  accessibleContribution,
  pensionContribution,
  annualReturn,
  withdrawalRate,
  currentAge,
  pensionAccessAge,
  horizonMonths = 720
}) {
  const safeMonthlyExpenses = Math.max(monthlyExpenses, 0);
  const accessibleTarget = safeMonthlyExpenses * 12 / Math.max(withdrawalRate, 0.0001);
  const monthlyReturn = annualReturn / 12;
  let accessibleBalance = Math.max(accessibleInvested, 0);
  let pensionBalance = Math.max(pensionInvested, 0);
  let accessibleFiMonth = accessibleBalance >= accessibleTarget ? 0 : null;
  let retirementFiMonth = null;

  for (let monthIndex = 1; monthIndex <= horizonMonths; monthIndex += 1) {
    accessibleBalance = accessibleBalance * (1 + monthlyReturn) + Math.max(accessibleContribution, 0);
    pensionBalance = pensionBalance * (1 + monthlyReturn) + Math.max(pensionContribution, 0);
    const ageAtMonth = currentAge + monthIndex / 12;

    if (accessibleFiMonth === null && accessibleBalance >= accessibleTarget) {
      accessibleFiMonth = monthIndex;
    }

    if (
      retirementFiMonth === null &&
      ageAtMonth >= pensionAccessAge &&
      accessibleBalance + pensionBalance >= accessibleTarget
    ) {
      retirementFiMonth = monthIndex;
    }

    if (accessibleFiMonth !== null && retirementFiMonth !== null) {
      break;
    }
  }

  return {
    accessibleTarget: roundTo(accessibleTarget),
    accessibleFiMonth,
    retirementFiMonth,
    accessibleBalanceAtHorizon: roundTo(accessibleBalance),
    pensionBalanceAtHorizon: roundTo(pensionBalance)
  };
}

function monthsToReadable(months) {
  if (months === null) {
    return "Not reached in horizon";
  }

  const years = Math.floor(months / 12);
  const remMonths = months % 12;

  if (years <= 0) {
    return `${remMonths} months`;
  }

  return remMonths ? `${years}y ${remMonths}m` : `${years}y`;
}

export function buildDashboardModel(state) {
  if (!state.monthlySnapshots && (state.normalizedEntries?.length || state.balanceSnapshots?.length)) {
    recomputeMonthlySnapshots(state);
  }

  const snapshots = getCompletedSnapshots(state);
  const latestSnapshot = snapshots[snapshots.length - 1] || null;
  const rollingExpenseAverage = computeRollingExpenseAverage(snapshots);
  const fireBaseline = latestSnapshot
    ? computeFireProjection({
        accessibleInvested: latestSnapshot.investedTotals.accessible,
        pensionInvested: latestSnapshot.investedTotals.pension,
        monthlyExpenses: rollingExpenseAverage || latestSnapshot.fireInputs.monthlyExpenses,
        accessibleContribution: latestSnapshot.fireInputs.accessibleContribution,
        pensionContribution: latestSnapshot.fireInputs.pensionContribution,
        annualReturn: state.fireScenario.annualReturn,
        withdrawalRate: state.fireScenario.withdrawalRate,
        currentAge: state.fireScenario.currentAge,
        pensionAccessAge: state.fireScenario.pensionAccessAge
      })
    : null;

  return {
    snapshots,
    latestSnapshot,
    rollingExpenseAverage,
    fireBaseline,
    metrics: {
      personalSavingsRate: latestSnapshot ? latestSnapshot.savingsMetrics.personalSavingsRate : 0,
      allInSavingsRate: latestSnapshot ? latestSnapshot.savingsMetrics.allInSavingsRate : 0,
      currentMonthlyExpenses: rollingExpenseAverage || latestSnapshot?.expenseTotal || 0,
      accessibleInvested: latestSnapshot ? latestSnapshot.investedTotals.accessible : 0,
      pensionInvested: latestSnapshot ? latestSnapshot.investedTotals.pension : 0,
      totalInvested: latestSnapshot ? latestSnapshot.investedTotals.total : 0,
      accessibleFi: fireBaseline ? monthsToReadable(fireBaseline.accessibleFiMonth) : "Awaiting data",
      retirementFi: fireBaseline ? monthsToReadable(fireBaseline.retirementFiMonth) : "Awaiting data"
    }
  };
}

export function buildFireScenarioModel(state, dashboard) {
  const baselineSnapshot = dashboard.latestSnapshot;
  if (!baselineSnapshot) {
    return null;
  }

  const monthlyExpenses =
    state.fireScenario.monthlyExpensesOverride ?? dashboard.rollingExpenseAverage ?? baselineSnapshot.expenseTotal;
  const accessibleContribution =
    state.fireScenario.accessibleContributionOverride ?? baselineSnapshot.fireInputs.accessibleContribution;
  const pensionContribution =
    state.fireScenario.pensionContributionOverride ?? baselineSnapshot.fireInputs.pensionContribution;

  const projection = computeFireProjection({
    accessibleInvested: baselineSnapshot.investedTotals.accessible,
    pensionInvested: baselineSnapshot.investedTotals.pension,
    monthlyExpenses,
    accessibleContribution,
    pensionContribution,
    annualReturn: state.fireScenario.annualReturn,
    withdrawalRate: state.fireScenario.withdrawalRate,
    currentAge: state.fireScenario.currentAge,
    pensionAccessAge: state.fireScenario.pensionAccessAge
  });

  const safeWithdrawalMultiple = 1 / Math.max(state.fireScenario.withdrawalRate, 0.0001);

  return {
    projection,
    monthlyExpenses,
    accessibleContribution,
    pensionContribution,
    annualReturn: state.fireScenario.annualReturn,
    withdrawalRate: state.fireScenario.withdrawalRate,
    currentAge: state.fireScenario.currentAge,
    pensionAccessAge: state.fireScenario.pensionAccessAge,
    safeWithdrawalMultiple,
    formatted: {
      target: formatCurrency(projection.accessibleTarget),
      accessibleFi: projection.accessibleFiMonth === null ? "Not reached in horizon" : monthsToReadable(projection.accessibleFiMonth),
      retirementFi: projection.retirementFiMonth === null ? "Not reached in horizon" : monthsToReadable(projection.retirementFiMonth),
      annualReturn: formatPercent(state.fireScenario.annualReturn),
      withdrawalRate: formatPercent(state.fireScenario.withdrawalRate),
      multiple: formatMultiple(safeWithdrawalMultiple)
    }
  };
}

export function getMetricCopy(dashboard) {
  return [
    {
      id: "personal",
      tone: "teal",
      label: "Personal Savings Rate",
      value: formatPercent(dashboard.metrics.personalSavingsRate),
      note: "Employee pension + cash saved + retained stock, divided by gross compensation."
    },
    {
      id: "all-in",
      tone: "gold",
      label: "All-In Savings Rate",
      value: formatPercent(dashboard.metrics.allInSavingsRate),
      note: "Includes employer pension match in both the numerator and denominator."
    },
    {
      id: "expenses",
      tone: "coral",
      label: "Current Monthly Expenses",
      value: formatCurrency(dashboard.metrics.currentMonthlyExpenses),
      note: "Defaults to a rolling average of the last three complete months."
    },
    {
      id: "invested",
      tone: "teal",
      label: "Invested Total",
      value: formatCurrency(dashboard.metrics.totalInvested),
      note: `${formatCurrency(dashboard.metrics.accessibleInvested)} accessible, ${formatCurrency(dashboard.metrics.pensionInvested)} pension.`
    },
    {
      id: "accessible-fi",
      tone: "gold",
      label: "Accessible FI",
      value: dashboard.metrics.accessibleFi,
      note: "Time until accessible assets alone can cover annual spend at the chosen withdrawal rate."
    },
    {
      id: "retirement-fi",
      tone: "coral",
      label: "Pension-Supported FI",
      value: dashboard.metrics.retirementFi,
      note: "Time until accessible + pension assets cover spend once pension access age is reached."
    }
  ];
}

export function explainSnapshot(snapshot) {
  if (!snapshot) {
    return null;
  }

  const syncedSources = snapshot.imports.filter((record) => record.sourceKind === "truelayer").length;
  const manualSources = snapshot.imports.length - syncedSources;
  let summary = `${snapshot.label} combines ${snapshot.imports.length} source${snapshot.imports.length === 1 ? "" : "s"}.`;

  if (syncedSources || manualSources) {
    const fragments = [];
    if (syncedSources) {
      fragments.push(`${syncedSources} synced`);
    }
    if (manualSources) {
      fragments.push(`${manualSources} manual`);
    }
    summary = `${snapshot.label} combines ${fragments.join(" and ")} source${snapshot.imports.length === 1 ? "" : "s"}.`;
  }

  return {
    headline: snapshot.complete ? "Month complete" : "Month still open",
    summary,
    totals: [
      ["Expenses", formatCurrency(snapshot.expenseTotal)],
      ["Gross compensation", formatCurrency(snapshot.compensation.grossCompensation)],
      ["Personal saved", formatCurrency(snapshot.savings.personalSaved)],
      ["All-in saved", formatCurrency(snapshot.savings.allInSaved)]
    ]
  };
}
