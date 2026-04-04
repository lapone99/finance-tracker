import { toMonthKey } from "../lib/months.js";
import { uid } from "../lib/utils.js";
import { getTemplateById } from "../lib/templates.js";

export const STORAGE_KEY = "northstar-fire-tracker/v1";
export const DEFAULT_USER_ID = "owner";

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
      required: false,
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
      required: false,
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
      required: false,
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
      accountLabel: "Trading 212",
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
      accountLabel: "Aviva Pension",
      activeFrom: startMonth,
      activeTo: ""
    },
    {
      id: "comp-main",
      name: "Compensation",
      templateId: "compensation_summary",
      active: true,
      required: false,
      accountType: "none",
      accessibility: "accessible",
      accountLabel: "StockPlan Connect",
      activeFrom: startMonth,
      activeTo: ""
    }
  ];
}

export function createDefaultConnections(startMonth = currentYearStartMonth()) {
  return [
    {
      id: "connection-monzo",
      userId: DEFAULT_USER_ID,
      displayName: "Monzo",
      providerKind: "truelayer",
      providerId: null,
      providerSearchTerms: ["monzo"],
      status: "not_connected",
      consentExpiryState: "not_connected",
      requiredScopes: ["accounts", "balance", "transactions", "offline_access"],
      connectionCategory: "bank",
      manualOnly: false,
      linkedManualSourceIds: ["monzo-main"],
      accountType: "cash",
      accessibility: "accessible",
      activeFrom: startMonth,
      activeTo: "",
      lastSuccessfulSyncAt: null,
      backfillCompletedThrough: null,
      lastBackfillAt: null,
      latestError: "",
      latestSyncRunId: null,
      availableScopes: [],
      providerVerifiedAt: null,
      refreshTokenEncrypted: "",
      accessTokenEncrypted: "",
      accessTokenExpiresAt: null,
      refreshTokenIssuedAt: null,
      authState: "",
      authNonce: ""
    },
    {
      id: "connection-revolut",
      userId: DEFAULT_USER_ID,
      displayName: "Revolut",
      providerKind: "truelayer",
      providerId: null,
      providerSearchTerms: ["revolut"],
      status: "not_connected",
      consentExpiryState: "not_connected",
      requiredScopes: ["accounts", "balance", "transactions", "offline_access"],
      connectionCategory: "bank",
      manualOnly: false,
      linkedManualSourceIds: ["revolut-main"],
      accountType: "cash",
      accessibility: "accessible",
      activeFrom: startMonth,
      activeTo: "",
      lastSuccessfulSyncAt: null,
      backfillCompletedThrough: null,
      lastBackfillAt: null,
      latestError: "",
      latestSyncRunId: null,
      availableScopes: [],
      providerVerifiedAt: null,
      refreshTokenEncrypted: "",
      accessTokenEncrypted: "",
      accessTokenExpiresAt: null,
      refreshTokenIssuedAt: null,
      authState: "",
      authNonce: ""
    },
    {
      id: "connection-amex",
      userId: DEFAULT_USER_ID,
      displayName: "Amex",
      providerKind: "truelayer",
      providerId: null,
      providerSearchTerms: ["american express", "amex"],
      status: "provider_check_required",
      consentExpiryState: "not_connected",
      requiredScopes: ["cards", "transactions", "balance", "offline_access"],
      connectionCategory: "card",
      manualOnly: false,
      linkedManualSourceIds: ["amex-main"],
      accountType: "debt",
      accessibility: "accessible",
      activeFrom: startMonth,
      activeTo: "",
      lastSuccessfulSyncAt: null,
      backfillCompletedThrough: null,
      lastBackfillAt: null,
      latestError: "",
      latestSyncRunId: null,
      availableScopes: [],
      providerVerifiedAt: null,
      refreshTokenEncrypted: "",
      accessTokenEncrypted: "",
      accessTokenExpiresAt: null,
      refreshTokenIssuedAt: null,
      authState: "",
      authNonce: ""
    },
    {
      id: "connection-trading212",
      userId: DEFAULT_USER_ID,
      displayName: "Trading 212",
      providerKind: "manual",
      providerId: "manual-trading212",
      providerSearchTerms: [],
      status: "manual_only",
      consentExpiryState: "manual_only",
      requiredScopes: [],
      connectionCategory: "investment",
      manualOnly: true,
      linkedManualSourceIds: ["broker-main"],
      accountType: "investment",
      accessibility: "accessible",
      activeFrom: startMonth,
      activeTo: "",
      lastSuccessfulSyncAt: null,
      backfillCompletedThrough: null,
      lastBackfillAt: null,
      latestError: "",
      latestSyncRunId: null,
      availableScopes: [],
      providerVerifiedAt: null,
      refreshTokenEncrypted: "",
      accessTokenEncrypted: "",
      accessTokenExpiresAt: null,
      refreshTokenIssuedAt: null,
      authState: "",
      authNonce: ""
    },
    {
      id: "connection-aviva",
      userId: DEFAULT_USER_ID,
      displayName: "Aviva",
      providerKind: "manual",
      providerId: "manual-aviva",
      providerSearchTerms: [],
      status: "manual_only",
      consentExpiryState: "manual_only",
      requiredScopes: [],
      connectionCategory: "pension",
      manualOnly: true,
      linkedManualSourceIds: ["pension-main"],
      accountType: "investment",
      accessibility: "pension",
      activeFrom: startMonth,
      activeTo: "",
      lastSuccessfulSyncAt: null,
      backfillCompletedThrough: null,
      lastBackfillAt: null,
      latestError: "",
      latestSyncRunId: null,
      availableScopes: [],
      providerVerifiedAt: null,
      refreshTokenEncrypted: "",
      accessTokenEncrypted: "",
      accessTokenExpiresAt: null,
      refreshTokenIssuedAt: null,
      authState: "",
      authNonce: ""
    },
    {
      id: "connection-stockplan",
      userId: DEFAULT_USER_ID,
      displayName: "StockPlan Connect",
      providerKind: "manual",
      providerId: "manual-stockplan",
      providerSearchTerms: [],
      status: "manual_only",
      consentExpiryState: "manual_only",
      requiredScopes: [],
      connectionCategory: "equity_comp",
      manualOnly: true,
      linkedManualSourceIds: ["comp-main"],
      accountType: "none",
      accessibility: "accessible",
      activeFrom: startMonth,
      activeTo: "",
      lastSuccessfulSyncAt: null,
      backfillCompletedThrough: null,
      lastBackfillAt: null,
      latestError: "",
      latestSyncRunId: null,
      availableScopes: [],
      providerVerifiedAt: null,
      refreshTokenEncrypted: "",
      accessTokenEncrypted: "",
      accessTokenExpiresAt: null,
      refreshTokenIssuedAt: null,
      authState: "",
      authNonce: ""
    }
  ];
}

export function createInitialState() {
  const startMonth = currentYearStartMonth();
  return {
    user: {
      id: DEFAULT_USER_ID,
      email: "",
      name: "Northstar Owner"
    },
    meta: {
      trackingStartMonth: startMonth,
      createdAt: new Date().toISOString(),
      lastServerSyncAt: null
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
    connections: createDefaultConnections(startMonth),
    accounts: [],
    syncRuns: [],
    rawProviderPayloads: [],
    normalizedEntries: [],
    balanceSnapshots: [],
    monthlySnapshots: {},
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
