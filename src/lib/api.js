async function request(path, { method = "GET", body } = {}) {
  const response = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Request failed");
  }

  return payload;
}

export function fetchAppState() {
  return request("/api/state");
}

export function resetAppState() {
  return request("/api/reset", { method: "POST" });
}

export function updateMeta(meta) {
  return request("/api/meta", {
    method: "PATCH",
    body: meta
  });
}

export function updateFireScenario(patch) {
  return request("/api/fire-scenario", {
    method: "PATCH",
    body: patch
  });
}

export function updateSource(sourceId, patch) {
  return request(`/api/sources/${sourceId}`, {
    method: "PATCH",
    body: patch
  });
}

export function addSource(payload) {
  return request("/api/sources", {
    method: "POST",
    body: payload
  });
}

export function toggleMonthSkip(month, sourceId) {
  return request(`/api/months/${month}/toggle-skip`, {
    method: "POST",
    body: { sourceId }
  });
}

export function toggleMonthLock(month) {
  return request(`/api/months/${month}/toggle-lock`, {
    method: "POST"
  });
}

export function importManualFiles(targetMonth, files) {
  return request("/api/imports/manual", {
    method: "POST",
    body: {
      targetMonth,
      files
    }
  });
}

export function connectProvider(connectionId) {
  return request(`/api/connections/${connectionId}/connect`, {
    method: "POST"
  });
}

export function syncProvider(connectionId) {
  return request(`/api/connections/${connectionId}/sync`, {
    method: "POST"
  });
}
