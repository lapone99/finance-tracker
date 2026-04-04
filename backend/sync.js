import { encryptValue, decryptValue } from "./crypto.js";
import { ingestTrueLayerSync, normalizeTrueLayerSync, recomputeMonthlySnapshots } from "../src/lib/ledger.js";
import { uid } from "../src/lib/utils.js";

function addRawPayload(draft, connectionId, syncRunId, providerId, endpointKind, payload) {
  draft.rawProviderPayloads.push({
    id: uid("raw"),
    connectionId,
    syncRunId,
    providerId,
    endpointKind,
    pulledAt: new Date().toISOString(),
    recordCount: Array.isArray(payload) ? payload.length : 1,
    payload
  });
}

function createSyncRun(draft, connectionId, mode) {
  const syncRun = {
    id: uid("sync"),
    connectionId,
    mode,
    status: "running",
    startedAt: new Date().toISOString(),
    completedAt: null,
    windowFrom: null,
    windowTo: null,
    error: "",
    providerId: "",
    recordCount: 0
  };

  draft.syncRuns.unshift(syncRun);
  return syncRun;
}

function completeSyncRun(syncRun, details = {}) {
  syncRun.status = details.status || "completed";
  syncRun.completedAt = new Date().toISOString();
  syncRun.error = details.error || "";
  syncRun.recordCount = details.recordCount ?? syncRun.recordCount;
}

function scopesCover(provider, requiredScopes) {
  const providerScopes = new Set((provider.scopes || []).map((scope) => String(scope).toLowerCase()));
  return requiredScopes.every((scope) => providerScopes.has(scope.toLowerCase()));
}

function findMatchingProvider(providers, connection) {
  return providers.find((provider) => {
    const haystack = `${provider.provider_id || ""} ${provider.display_name || ""}`.toLowerCase();
    const matchesName = connection.providerSearchTerms.some((term) => haystack.includes(term));
    return matchesName && scopesCover(provider, connection.requiredScopes);
  });
}

function getConnectionById(draft, connectionId) {
  return draft.connections.find((connection) => connection.id === connectionId);
}

async function refreshProviderAvailability(draft, truelayerClient, connection) {
  if (connection.providerKind !== "truelayer") {
    return connection;
  }

  const providers = await truelayerClient.listProviders();
  const providerList = Array.isArray(providers) ? providers : providers.results || [];
  const matchedProvider = findMatchingProvider(providerList, connection);

  if (!matchedProvider) {
    connection.status = "unsupported";
    connection.latestError = "No matching TrueLayer provider with the required scopes was found.";
    connection.providerVerifiedAt = new Date().toISOString();
    connection.availableScopes = [];
    connection.providerId = null;
    return connection;
  }

  connection.providerId = matchedProvider.provider_id;
  connection.availableScopes = matchedProvider.scopes || [];
  connection.providerVerifiedAt = new Date().toISOString();
  connection.latestError = "";
  if (connection.status === "unsupported" || connection.status === "provider_check_required") {
    connection.status = "not_connected";
  }
  return connection;
}

export async function verifyProviders(store, truelayerClient) {
  return store.mutate(async (draft) => {
    for (const connection of draft.connections) {
      if (connection.providerKind === "truelayer") {
        await refreshProviderAvailability(draft, truelayerClient, connection);
      }
    }
  });
}

export async function startConnection(store, truelayerClient, connectionId, baseUrl) {
  const { result } = await store.mutate(async (draft) => {
    const connection = getConnectionById(draft, connectionId);
    if (!connection) {
      throw new Error("Connection not found.");
    }

    if (connection.manualOnly) {
      throw new Error("This provider is manual-only in v1.");
    }

    await refreshProviderAvailability(draft, truelayerClient, connection);
    if (connection.status === "unsupported") {
      return {
        flash: {
          tone: "warning",
          title: "Provider unsupported",
          message: connection.latestError
        }
      };
    }

    if (truelayerClient.mockMode) {
      connection.status = "connected";
      connection.consentExpiryState = "active";
      connection.lastSuccessfulSyncAt = null;
      connection.latestError = "";
      return {
        connectionId,
        mockConnected: true
      };
    }

    const authState = uid("auth-state");
    const authNonce = uid("auth-nonce");
    connection.authState = authState;
    connection.authNonce = authNonce;
    connection.status = "awaiting_authorization";
    connection.latestError = "";

    return {
      redirectUrl: truelayerClient.buildAuthUrl({
        providerId: connection.providerId,
        state: authState,
        nonce: authNonce
      })
    };
  });

  if (result?.mockConnected) {
    await syncConnection(store, truelayerClient, result.connectionId, { mode: "backfill" });
    return {
      redirectUrl: `${baseUrl}/?connected=${encodeURIComponent(result.connectionId)}`
    };
  }

  return result;
}

export async function handleAuthCallback(store, truelayerClient, code, authState, baseUrl) {
  let connectionId = "";

  await store.mutate(async (draft) => {
    const connection = draft.connections.find((candidate) => candidate.authState === authState);
    if (!connection) {
      throw new Error("Could not find a pending connection for this callback.");
    }

    const tokenSet = await truelayerClient.exchangeCodeForToken(code);
    connection.refreshTokenEncrypted = encryptValue(tokenSet.refresh_token || "");
    connection.accessTokenEncrypted = encryptValue(tokenSet.access_token || "");
    connection.accessTokenExpiresAt = new Date(Date.now() + Number(tokenSet.expires_in || 3600) * 1000).toISOString();
    connection.refreshTokenIssuedAt = new Date().toISOString();
    connection.status = "connected";
    connection.consentExpiryState = "active";
    connection.latestError = "";
    connection.authState = "";
    connection.authNonce = "";
    connectionId = connection.id;
  });

  if (connectionId) {
    await syncConnection(store, truelayerClient, connectionId, { mode: "backfill" });
  }

  return `${baseUrl}/?connected=${encodeURIComponent(connectionId || "unknown")}`;
}

export async function syncConnection(store, truelayerClient, connectionId, { mode = "incremental" } = {}) {
  const { result } = await store.mutate(async (draft) => {
    const connection = getConnectionById(draft, connectionId);
    if (!connection) {
      throw new Error("Connection not found.");
    }

    if (connection.manualOnly) {
      throw new Error("Manual-only providers cannot be synced through TrueLayer.");
    }

    await refreshProviderAvailability(draft, truelayerClient, connection);
    if (connection.status === "unsupported") {
      throw new Error(connection.latestError);
    }

    const syncRun = createSyncRun(draft, connectionId, mode);
    syncRun.providerId = connection.providerId || "";

    const toDate = new Date().toISOString().slice(0, 10);
    const fromDate =
      mode === "backfill" || !connection.lastSuccessfulSyncAt
        ? `${draft.meta.trackingStartMonth}-01`
        : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    syncRun.windowFrom = fromDate;
    syncRun.windowTo = toDate;

    let accessToken = decryptValue(connection.accessTokenEncrypted);
    const refreshToken = decryptValue(connection.refreshTokenEncrypted);

    if (!truelayerClient.mockMode && (!accessToken || new Date(connection.accessTokenExpiresAt || 0) <= new Date())) {
      const refreshed = await truelayerClient.refreshAccessToken(refreshToken);
      accessToken = refreshed.access_token || "";
      connection.accessTokenEncrypted = encryptValue(accessToken);
      connection.refreshTokenEncrypted = encryptValue(refreshed.refresh_token || refreshToken);
      connection.accessTokenExpiresAt = new Date(
        Date.now() + Number(refreshed.expires_in || 3600) * 1000
      ).toISOString();
      connection.refreshTokenIssuedAt = new Date().toISOString();
    }

    try {
      const pulledAt = new Date().toISOString();
      const rawSync = await truelayerClient.fetchConnectionData({
        connection,
        accessToken,
        fromDate,
        toDate
      });

      addRawPayload(draft, connection.id, syncRun.id, connection.providerId || "", "accounts", rawSync.accounts);
      addRawPayload(draft, connection.id, syncRun.id, connection.providerId || "", "cards", rawSync.cards);
      addRawPayload(
        draft,
        connection.id,
        syncRun.id,
        connection.providerId || "",
        "transactions",
        rawSync.transactionsByAccountId
      );

      const normalized = normalizeTrueLayerSync({
        connection,
        providerId: connection.providerId || "",
        syncRunId: syncRun.id,
        syncedAt: pulledAt,
        accounts: rawSync.accounts,
        cards: rawSync.cards,
        balancesByAccountId: rawSync.balancesByAccountId,
        transactionsByAccountId: rawSync.transactionsByAccountId
      });

      ingestTrueLayerSync(draft, normalized);
      recomputeMonthlySnapshots(draft);

      connection.status = "connected";
      connection.consentExpiryState = "active";
      connection.lastSuccessfulSyncAt = pulledAt;
      connection.lastBackfillAt = mode === "backfill" ? pulledAt : connection.lastBackfillAt;
      connection.backfillCompletedThrough = mode === "backfill" ? fromDate : connection.backfillCompletedThrough;
      connection.latestError = "";
      connection.latestSyncRunId = syncRun.id;
      draft.meta.lastServerSyncAt = pulledAt;

      completeSyncRun(syncRun, {
        status: "completed",
        recordCount: normalized.entries.length + normalized.balanceSnapshots.length
      });
    } catch (error) {
      connection.status = connection.status === "connected" ? "error" : connection.status;
      connection.latestError = error.message;
      completeSyncRun(syncRun, {
        status: "failed",
        error: error.message
      });
      throw error;
    }

    return {
      connectionId,
      syncRunId: syncRun.id
    };
  });

  return result;
}

export async function scheduleDueSyncs(store, truelayerClient) {
  const state = await store.getState();
  const dueConnections = state.connections.filter((connection) => {
    if (connection.manualOnly || connection.status !== "connected") {
      return false;
    }

    if (!connection.lastSuccessfulSyncAt) {
      return true;
    }

    return Date.now() - new Date(connection.lastSuccessfulSyncAt).getTime() > 24 * 60 * 60 * 1000;
  });

  for (const connection of dueConnections) {
    try {
      await syncConnection(store, truelayerClient, connection.id, { mode: "incremental" });
    } catch {
      // keep scheduler resilient; per-connection errors are already recorded in state
    }
  }
}
