export function parseMonthKey(monthKey) {
  const [year, month] = String(monthKey).split("-").map(Number);
  return {
    year,
    month
  };
}

export function toMonthKey(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function compareMonth(left, right) {
  if (left === right) {
    return 0;
  }

  return left < right ? -1 : 1;
}

export function shiftMonth(monthKey, amount) {
  const { year, month } = parseMonthKey(monthKey);
  const base = new Date(Date.UTC(year, month - 1 + amount, 1));
  return toMonthKey(base);
}

export function monthRange(startMonth, endMonth) {
  if (!startMonth || !endMonth || compareMonth(startMonth, endMonth) > 0) {
    return [];
  }

  const months = [];
  let cursor = startMonth;

  while (compareMonth(cursor, endMonth) <= 0) {
    months.push(cursor);
    cursor = shiftMonth(cursor, 1);
  }

  return months;
}

export function monthDistance(startMonth, endMonth) {
  const start = parseMonthKey(startMonth);
  const end = parseMonthKey(endMonth);
  return (end.year - start.year) * 12 + (end.month - start.month);
}

export function monthLabel(monthKey) {
  const { year, month } = parseMonthKey(monthKey);
  const date = new Date(Date.UTC(year, month - 1, 1));
  return new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(date);
}

export function monthIsInWindow(monthKey, startMonth, endMonth) {
  if (startMonth && compareMonth(monthKey, startMonth) < 0) {
    return false;
  }

  if (endMonth && compareMonth(monthKey, endMonth) > 0) {
    return false;
  }

  return true;
}
