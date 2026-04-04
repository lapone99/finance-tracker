import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { applyImportToDraft, parseImportFile } from "./src/lib/importer.js";
import { buildDashboardModel, createMonthlySnapshot, getReviewMonths, getTargetMonth } from "./src/lib/calculations.js";
import { createSourceFromTemplate } from "./src/state/defaults.js";
import { createAppStore } from "./backend/store.js";
import { createTrueLayerClient } from "./backend/truelayer.js";
import { handleAuthCallback, scheduleDueSyncs, startConnection, syncConnection, verifyProviders } from "./backend/sync.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = __dirname;
const port = Number(process.env.PORT || 4173);
const baseUrl = process.env.APP_BASE_URL || `http://127.0.0.1:${port}`;
const dataFile = path.join(rootDir, "data", "server-state.json");
const store = await createAppStore(dataFile);
const truelayerClient = createTrueLayerClient({ baseRedirectUri: baseUrl });

const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".csv", "text/csv; charset=utf-8"],
  [".txt", "text/plain; charset=utf-8"],
  [".png", "image/png"]
]);

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(payload));
}

function sendRedirect(response, location) {
  response.writeHead(302, {
    Location: location
  });
  response.end();
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  if (!chunks.length) {
    return {};
  }

  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function withErrorHandling(handler) {
  return async (request, response, url) => {
    try {
      await handler(request, response, url);
    } catch (error) {
      sendJson(response, 400, {
        error: error.message || "Unexpected server error"
      });
    }
  };
}

function buildClientState(serverState) {
  const rawState = structuredClone(serverState);
  const reviewMonths = getReviewMonths(rawState);
  const snapshotByMonth = Object.fromEntries(
    reviewMonths.map((month) => [month, rawState.monthlySnapshots?.[month] || createMonthlySnapshot(rawState, month)])
  );

  return {
    ...rawState,
    reviewMonths,
    snapshotByMonth,
    targetMonth: getTargetMonth(rawState),
    dashboard: buildDashboardModel(rawState)
  };
}

async function serveStatic(response, pathname) {
  const resolved = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.join(rootDir, resolved);
  if (!filePath.startsWith(rootDir)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  const ext = path.extname(filePath);
  const contentType = contentTypes.get(ext) || "application/octet-stream";
  const contents = await fs.readFile(filePath);
  response.writeHead(200, {
    "Content-Type": contentType
  });
  response.end(contents);
}

const routes = {
  "GET /api/state": withErrorHandling(async (_request, response) => {
    await verifyProviders(store, truelayerClient);
    const state = await store.getClientState();
    sendJson(response, 200, buildClientState(state));
  }),
  "GET /api/providers": withErrorHandling(async (_request, response) => {
    const providers = await truelayerClient.listProviders();
    sendJson(response, 200, {
      results: Array.isArray(providers) ? providers : providers.results || [],
      mockMode: truelayerClient.mockMode
    });
  }),
  "POST /api/reset": withErrorHandling(async (_request, response) => {
    await store.reset();
    const state = await store.getClientState();
    sendJson(response, 200, buildClientState(state));
  }),
  "PATCH /api/meta": withErrorHandling(async (request, response) => {
    const body = await readBody(request);
    await store.mutate(async (draft) => {
      draft.meta.trackingStartMonth = body.trackingStartMonth;
    });
    const state = await store.getClientState();
    sendJson(response, 200, buildClientState(state));
  }),
  "PATCH /api/fire-scenario": withErrorHandling(async (request, response) => {
    const body = await readBody(request);
    await store.mutate(async (draft) => {
      Object.assign(draft.fireScenario, body);
    });
    const state = await store.getClientState();
    sendJson(response, 200, buildClientState(state));
  }),
  "POST /api/sources": withErrorHandling(async (request, response) => {
    const body = await readBody(request);
    await store.mutate(async (draft) => {
      const source = createSourceFromTemplate(body.templateId, draft.meta.trackingStartMonth);
      if (body.name) {
        source.name = body.name;
        source.accountLabel = body.name;
      }
      draft.config.sources.push(source);
    });
    const state = await store.getClientState();
    sendJson(response, 200, buildClientState(state));
  }),
  "POST /api/imports/manual": withErrorHandling(async (request, response) => {
    const body = await readBody(request);
    const targetMonth = body.targetMonth;
    const results = [];
    const errors = [];

    await store.mutate(async (draft) => {
      for (const file of body.files || []) {
        try {
          const parsedImport = parseImportFile({
            state: draft,
            fileName: file.name,
            text: file.text,
            targetMonth
          });
          applyImportToDraft(draft, parsedImport);
          results.push(parsedImport.sourceName);
        } catch (error) {
          errors.push(error.message);
        }
      }
    });

    const state = await store.getClientState();
    sendJson(response, 200, {
      ...buildClientState(state),
      importResult: {
        results,
        errors
      }
    });
  })
};

function routeForDynamic(request, pathname) {
  if (request.method === "PATCH" && pathname.startsWith("/api/sources/")) {
    return withErrorHandling(async (req, response) => {
      const body = await readBody(req);
      const sourceId = pathname.split("/").at(-1);
      await store.mutate(async (draft) => {
        const source = draft.config.sources.find((candidate) => candidate.id === sourceId);
        if (!source) {
          throw new Error("Source not found.");
        }
        Object.assign(source, body);
      });
      const state = await store.getClientState();
      sendJson(response, 200, buildClientState(state));
    });
  }

  if (request.method === "POST" && pathname.startsWith("/api/months/") && pathname.endsWith("/toggle-skip")) {
    return withErrorHandling(async (req, response) => {
      const body = await readBody(req);
      const month = pathname.split("/")[3];
      await store.mutate(async (draft) => {
        const monthRecord = draft.months[month] || {
          month,
          locked: false,
          notes: "",
          imports: {},
          skippedSourceIds: []
        };

        if (monthRecord.skippedSourceIds.includes(body.sourceId)) {
          monthRecord.skippedSourceIds = monthRecord.skippedSourceIds.filter((sourceId) => sourceId !== body.sourceId);
        } else {
          delete monthRecord.imports[body.sourceId];
          monthRecord.skippedSourceIds.push(body.sourceId);
        }

        draft.months[month] = monthRecord;
      });
      const state = await store.getClientState();
      sendJson(response, 200, buildClientState(state));
    });
  }

  if (request.method === "POST" && pathname.startsWith("/api/months/") && pathname.endsWith("/toggle-lock")) {
    return withErrorHandling(async (_req, response) => {
      const month = pathname.split("/")[3];
      await store.mutate(async (draft) => {
        const monthRecord = draft.months[month] || {
          month,
          locked: false,
          notes: "",
          imports: {},
          skippedSourceIds: []
        };
        monthRecord.locked = !monthRecord.locked;
        draft.months[month] = monthRecord;
      });
      const state = await store.getClientState();
      sendJson(response, 200, buildClientState(state));
    });
  }

  if (request.method === "POST" && pathname.startsWith("/api/connections/") && pathname.endsWith("/connect")) {
    return withErrorHandling(async (_req, response) => {
      const connectionId = pathname.split("/")[3];
      const result = await startConnection(store, truelayerClient, connectionId, baseUrl);
      const state = await store.getClientState();
      sendJson(response, 200, {
        ...buildClientState(state),
        connectionResult: result
      });
    });
  }

  if (request.method === "POST" && pathname.startsWith("/api/connections/") && pathname.endsWith("/sync")) {
    return withErrorHandling(async (_req, response) => {
      const connectionId = pathname.split("/")[3];
      await syncConnection(store, truelayerClient, connectionId, { mode: "incremental" });
      const state = await store.getClientState();
      sendJson(response, 200, buildClientState(state));
    });
  }

  return null;
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url || "/", baseUrl);
  const routeKey = `${request.method} ${url.pathname}`;
  const route = routes[routeKey] || routeForDynamic(request, url.pathname);

  if (route) {
    await route(request, response, url);
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/truelayer/callback") {
    try {
      const code = url.searchParams.get("code");
      const authState = url.searchParams.get("state");
      if (!code || !authState) {
        throw new Error("Missing code or state from TrueLayer callback.");
      }
      const redirectTarget = await handleAuthCallback(store, truelayerClient, code, authState, baseUrl);
      sendRedirect(response, redirectTarget);
    } catch (error) {
      sendRedirect(response, `${baseUrl}/?error=${encodeURIComponent(error.message || "Connection failed")}`);
    }
    return;
  }

  if (request.method === "GET") {
    try {
      await serveStatic(response, url.pathname);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
    return;
  }

  response.writeHead(404);
  response.end("Not found");
});

setInterval(() => {
  scheduleDueSyncs(store, truelayerClient).catch(() => {});
}, 60 * 1000);

server.listen(port, () => {
  console.log(`Northstar server listening on ${baseUrl}`);
});
