export function slugify(value = "") {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function normalizeKey(value = "") {
  return String(value).trim().toLowerCase().replace(/\s+/g, " ");
}

export function parseAmount(value) {
  if (value === null || value === undefined || value === "") {
    return 0;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  const cleaned = String(value)
    .trim()
    .replace(/£|\$|,/g, "")
    .replace(/\s+/g, "");

  if (!cleaned) {
    return 0;
  }

  const negative = cleaned.startsWith("(") && cleaned.endsWith(")");
  const numeric = negative ? cleaned.slice(1, -1) : cleaned;
  const parsed = Number.parseFloat(numeric);
  if (Number.isNaN(parsed)) {
    return 0;
  }

  return negative ? -parsed : parsed;
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function roundTo(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

export function unique(values) {
  return [...new Set(values)];
}

export function formatCurrency(value, currency = "GBP") {
  const formatter = new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    maximumFractionDigits: 0
  });

  return formatter.format(value || 0);
}

export function formatPercent(value) {
  if (!Number.isFinite(value)) {
    return "0.0%";
  }

  return `${(value * 100).toFixed(1)}%`;
}

export function formatMultiple(value) {
  if (!Number.isFinite(value)) {
    return "0.0x";
  }

  return `${value.toFixed(1)}x`;
}

export function formatNumber(value, decimals = 0) {
  return new Intl.NumberFormat("en-GB", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(value || 0);
}

export function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function uid(prefix = "id") {
  const random = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${random}`;
}
