import fs from "node:fs/promises";
import path from "node:path";

import { recomputeMonthlySnapshots } from "../src/lib/ledger.js";
import { createInitialState } from "../src/state/defaults.js";

export function sanitizeStateForClient(state) {
  return {
    ...state,
    connections: state.connections.map((connection) => ({
      ...connection,
      refreshTokenEncrypted: connection.refreshTokenEncrypted ? "__stored__" : "",
      accessTokenEncrypted: connection.accessTokenEncrypted ? "__stored__" : "",
      authState: "",
      authNonce: ""
    })),
    rawProviderPayloads: state.rawProviderPayloads.map((payload) => ({
      id: payload.id,
      connectionId: payload.connectionId,
      endpointKind: payload.endpointKind,
      pulledAt: payload.pulledAt,
      providerId: payload.providerId,
      recordCount: payload.recordCount,
      syncRunId: payload.syncRunId
    }))
  };
}

export async function createAppStore(filePath) {
  let state = null;

  async function ensureLoaded() {
    if (state) {
      return state;
    }

    try {
      const raw = await fs.readFile(filePath, "utf8");
      state = JSON.parse(raw);
    } catch {
      state = createInitialState();
      await persist();
    }

    recomputeMonthlySnapshots(state);
    return state;
  }

  async function persist() {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(state, null, 2));
  }

  return {
    async getState() {
      await ensureLoaded();
      return state;
    },
    async getClientState() {
      await ensureLoaded();
      return sanitizeStateForClient(state);
    },
    async replace(nextState) {
      state = nextState;
      recomputeMonthlySnapshots(state);
      await persist();
      return state;
    },
    async mutate(mutator) {
      await ensureLoaded();
      const draft = structuredClone(state);
      const result = await mutator(draft);
      recomputeMonthlySnapshots(draft);
      state = draft;
      await persist();
      return {
        state,
        result
      };
    },
    async reset() {
      state = createInitialState();
      recomputeMonthlySnapshots(state);
      await persist();
      return state;
    }
  };
}
