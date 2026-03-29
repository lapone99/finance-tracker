import { shiftMonth, toMonthKey } from "../lib/months.js";
import { uid } from "../lib/utils.js";
import { getTemplateById } from "../lib/templates.js";

export const STORAGE_KEY = "northstar-fire-tracker/v1";

function currentYearStartMonth() {
  const currentMonth = toMonthKey();
  return currentMonth.slice(0, 4) + "-01";
}

export function createDefaultSources(startMonth = currentYearStartMonth()) {
  return [
    {
      id: "monzo-main",
      name: "Monzo Current",
      templateId: "monzo_current",
      active: true,
      required: true,
      accountType: "cash",
      accessibility: "accessible",
      accountLabel: "Monzo Current",
      activeFrom: startMonth,
      activeTo: ""
    },
    {
      id: "amex-main",
      name: "Amex Card",
      templateId: "amex_card",
      active: true,
      required: true,
      accountType: "debt",
      accessibility: "accessible",
      accountLabel: "Amex Card",
      activeFrom: startMonth,
      activeTo: ""
    },
    {
      id: "revolut-main",
      name: "Revolut Current",
      templateId: "revolut_current",
      active: true,
      required: true,
      accountType: "cash",
      accessibility: "accessible",
      accountLabel: "Revolut Current",
      activeFrom: startMonth,
      activeTo: ""
    },
    {
      id: "broker-main",
      name: "Brokerage",
      templateId: "broker_investment",
      active: true,
      required: false,
      accountType: "investment",
      accessibility: "accessible",
      accountLabel: "Brokerage",
      activeFrom: startMonth,
      activeTo: ""
    },
    {
      id: "pension-main",
      name: "Pension",
      templateId: "pension_summary",
      active: true,
      required: false,
      accountType: "investment",
      accessibility: "pension",
      accountLabel: "Pension",
      activeFrom: startMonth,
      activeTo: ""
    },
    {
      id: "comp-main",
      name: "Compensation",
      templateId: "compensation_summary",
      active: true,
      required: true,
      accountType: "none",
      accessibility: "accessible",
      accountLabel: "",
      activeFrom: startMonth,
      activeTo: ""
    }
  ];
}

export function createInitialState() {
  const startMonth = currentYearStartMonth();
  return {
    meta: {
      trackingStartMonth: startMonth
    },
    config: {
      sources: createDefaultSources(startMonth),
      buckets: [
        { id: "bucket-emergency", name: "Emergency Fund" },
        { id: "bucket-retirement", name: "Retirement" },
        { id: "bucket-house", name: "House Deposit" },
        { id: "bucket-flex", name: "Flexible Cash" }
      ]
    },
    months: {},
    fireScenario: {
      monthlyExpensesOverride: null,
      accessibleContributionOverride: null,
      pensionContributionOverride: null,
      annualReturn: 0.05,
      withdrawalRate: 0.04,
      currentAge: 35,
      pensionAccessAge: 57
    }
  };
}

export function createSourceFromTemplate(templateId, startMonth) {
  const template = getTemplateById(templateId);
  const label = template?.label || "Custom Source";
  const indexLabel = label.replace(/\s+CSV$/, "").replace(/\s+Summary$/, "");

  return {
    id: uid("source"),
    name: `${indexLabel} ${Math.floor(Math.random() * 90) + 10}`,
    templateId,
    active: true,
    required: false,
    accountType:
      templateId === "amex_card"
        ? "debt"
        : templateId === "broker_investment" || templateId === "pension_summary"
          ? "investment"
          : templateId === "compensation_summary"
            ? "none"
            : "cash",
    accessibility: templateId === "pension_summary" ? "pension" : "accessible",
    accountLabel: indexLabel,
    activeFrom: startMonth,
    activeTo: ""
  };
}
