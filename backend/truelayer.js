function buildDate(value) {
  return new Date(value).toISOString();
}

function mockProviders() {
  return [
    {
      provider_id: "ob-monzo",
      display_name: "Monzo",
      scopes: ["accounts", "balance", "transactions", "offline_access"]
    },
    {
      provider_id: "ob-revolut",
      display_name: "Revolut",
      scopes: ["accounts", "balance", "transactions", "offline_access"]
    },
    {
      provider_id: "ob-amex",
      display_name: "American Express",
      scopes: ["cards", "balance", "transactions", "offline_access"]
    }
  ];
}

function createMockTransactions(connection) {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const previousMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 15))
    .toISOString()
    .slice(0, 7);

  if (connection.displayName === "Monzo") {
    return {
      accounts: [
        {
          account_id: "acc-monzo-1",
          account_type: "TRANSACTION",
          display_name: "Monzo Current",
          currency: "GBP"
        }
      ],
      cards: [],
      balancesByAccountId: {
        "acc-monzo-1": {
          currency: "GBP",
          current: 6240.15,
          available: 6240.15
        }
      },
      transactionsByAccountId: {
        "acc-monzo-1": [
          {
            transaction_id: "monzo-salary-current",
            amount: 5100,
            currency: "GBP",
            description: "Employer Salary",
            transaction_category: "CREDIT",
            timestamp: `${currentMonth}-25T09:00:00Z`
          },
          {
            transaction_id: "monzo-invest-current",
            amount: -850,
            currency: "GBP",
            description: "Trading 212 transfer",
            transaction_category: "TRANSFER",
            timestamp: `${currentMonth}-26T10:00:00Z`
          },
          {
            transaction_id: "monzo-rent-current",
            amount: -1450,
            currency: "GBP",
            description: "Landlord rent",
            transaction_category: "TRANSFER",
            timestamp: `${currentMonth}-02T10:00:00Z`
          },
          {
            transaction_id: "monzo-groceries-current",
            amount: -312.45,
            currency: "GBP",
            description: "Waitrose",
            transaction_category: "CARD_PAYMENT",
            timestamp: `${currentMonth}-06T13:00:00Z`
          },
          {
            transaction_id: "monzo-salary-prev",
            amount: 5000,
            currency: "GBP",
            description: "Employer Salary",
            transaction_category: "CREDIT",
            timestamp: `${previousMonth}-25T09:00:00Z`
          },
          {
            transaction_id: "monzo-rent-prev",
            amount: -1450,
            currency: "GBP",
            description: "Landlord rent",
            transaction_category: "TRANSFER",
            timestamp: `${previousMonth}-02T10:00:00Z`
          }
        ]
      },
      rawPayloads: []
    };
  }

  if (connection.displayName === "Revolut") {
    return {
      accounts: [
        {
          account_id: "acc-revolut-1",
          account_type: "TRANSACTION",
          display_name: "Revolut Current",
          currency: "GBP"
        }
      ],
      cards: [],
      balancesByAccountId: {
        "acc-revolut-1": {
          currency: "GBP",
          current: 1180.4,
          available: 1180.4
        }
      },
      transactionsByAccountId: {
        "acc-revolut-1": [
          {
            transaction_id: "revolut-transport-current",
            amount: -62.2,
            currency: "GBP",
            description: "TfL Travel",
            transaction_category: "CARD_PAYMENT",
            timestamp: `${currentMonth}-05T08:30:00Z`
          },
          {
            transaction_id: "revolut-food-current",
            amount: -45.8,
            currency: "GBP",
            description: "Coffee & lunch",
            transaction_category: "CARD_PAYMENT",
            timestamp: `${currentMonth}-09T12:10:00Z`
          }
        ]
      },
      rawPayloads: []
    };
  }

  return {
    accounts: [],
    cards: [
      {
        card_id: "card-amex-1",
        display_name: "Amex Preferred Rewards",
        currency: "GBP"
      }
    ],
    balancesByAccountId: {
      "card-amex-1": {
        currency: "GBP",
        current: 1450.9,
        available: 0
      }
    },
    transactionsByAccountId: {
      "card-amex-1": [
        {
          transaction_id: "amex-flight",
          amount: -420,
          currency: "GBP",
          description: "BA flight",
          transaction_category: "CARD_PAYMENT",
          timestamp: `${currentMonth}-04T09:30:00Z`
        },
        {
          transaction_id: "amex-refund",
          amount: 75,
          currency: "GBP",
          description: "Hotel refund",
          transaction_category: "REFUND",
          timestamp: `${currentMonth}-12T11:00:00Z`
        },
        {
          transaction_id: "amex-payment",
          amount: 1200,
          currency: "GBP",
          description: "Direct debit payment",
          transaction_category: "TRANSFER",
          timestamp: `${currentMonth}-22T06:00:00Z`
        }
      ]
    },
    rawPayloads: []
  };
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  const payload = text ? JSON.parse(text) : {};
  if (!response.ok) {
    const error = new Error(payload.error_description || payload.error || `TrueLayer request failed (${response.status})`);
    error.payload = payload;
    throw error;
  }
  return payload;
}

export function createTrueLayerClient({ baseRedirectUri }) {
  const clientId = process.env.TRUE_LAYER_CLIENT_ID || "";
  const clientSecret = process.env.TRUE_LAYER_CLIENT_SECRET || "";
  const mockMode = process.env.TRUE_LAYER_MOCK === "1" || !clientId || !clientSecret;

  function buildAuthUrl({ providerId, state, nonce }) {
    const scopes = ["accounts", "balance", "transactions", "offline_access"];
    const redirectUri = `${baseRedirectUri}/api/truelayer/callback`;
    const url = new URL("https://auth.truelayer.com/");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("scope", scopes.join(" "));
    url.searchParams.set("nonce", nonce);
    url.searchParams.set("state", state);
    if (providerId) {
      url.searchParams.set("provider_id", providerId);
    }
    return url.toString();
  }

  return {
    mockMode,
    async listProviders() {
      if (mockMode) {
        return mockProviders();
      }

      const url = new URL("https://auth.truelayer.com/api/providers");
      return fetchJson(url, {
        headers: {
          Accept: "application/json"
        }
      });
    },
    async exchangeCodeForToken(code) {
      if (mockMode) {
        return {
          access_token: "mock-access-token",
          refresh_token: "mock-refresh-token",
          expires_in: 3600
        };
      }

      const redirectUri = `${baseRedirectUri}/api/truelayer/callback`;
      const body = new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code
      });

      return fetchJson("https://auth.truelayer.com/connect/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body
      });
    },
    async refreshAccessToken(refreshToken) {
      if (mockMode) {
        return {
          access_token: "mock-access-token",
          refresh_token: refreshToken || "mock-refresh-token",
          expires_in: 3600
        };
      }

      const body = new URLSearchParams({
        grant_type: "refresh_token",
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken
      });

      return fetchJson("https://auth.truelayer.com/connect/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body
      });
    },
    buildAuthUrl,
    async fetchConnectionData({ connection, accessToken, fromDate, toDate }) {
      if (mockMode) {
        return createMockTransactions(connection);
      }

      const headers = {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json"
      };

      const accountsPayload = await fetchJson("https://api.truelayer.com/data/v1/accounts", { headers });
      const accounts = accountsPayload.results || [];
      const cards = connection.displayName === "Amex"
        ? (await fetchJson("https://api.truelayer.com/data/v1/cards", { headers })).results || []
        : [];

      const balancesByAccountId = {};
      const transactionsByAccountId = {};
      const rawPayloads = [];

      for (const account of accounts) {
        const providerAccountId = account.account_id;
        const balancePayload = await fetchJson(
          `https://api.truelayer.com/data/v1/accounts/${providerAccountId}/balance`,
          { headers }
        );
        const transactionsPayload = await fetchJson(
          `https://api.truelayer.com/data/v1/accounts/${providerAccountId}/transactions?from=${fromDate}&to=${toDate}`,
          { headers }
        );
        balancesByAccountId[providerAccountId] = balancePayload.results?.[0] || {};
        transactionsByAccountId[providerAccountId] = transactionsPayload.results || [];
        rawPayloads.push({
          endpointKind: "accounts",
          providerId: connection.providerId,
          payload: account
        });
      }

      for (const card of cards) {
        const providerCardId = card.card_id;
        const balancePayload = await fetchJson(
          `https://api.truelayer.com/data/v1/cards/${providerCardId}/balance`,
          { headers }
        );
        const transactionsPayload = await fetchJson(
          `https://api.truelayer.com/data/v1/cards/${providerCardId}/transactions?from=${fromDate}&to=${toDate}`,
          { headers }
        );
        balancesByAccountId[providerCardId] = balancePayload.results?.[0] || {};
        transactionsByAccountId[providerCardId] = transactionsPayload.results || [];
        rawPayloads.push({
          endpointKind: "cards",
          providerId: connection.providerId,
          payload: card
        });
      }

      return {
        accounts,
        cards,
        balancesByAccountId,
        transactionsByAccountId,
        rawPayloads
      };
    }
  };
}
