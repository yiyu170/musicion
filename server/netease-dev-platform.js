const { cached } = require("./cache-store");
const { reserveQuota } = require("./dev-api-quota");

const DEFAULT_TTL = 12 * 60 * 60 * 1000;

function enabled() {
  return Boolean(process.env.NETEASE_DEV_API_BASE && process.env.NETEASE_DEV_API_TOKEN);
}

async function requestDev(endpoint, params = {}, options = {}) {
  if (!enabled()) {
    const error = new Error("Netease dev platform is not configured");
    error.code = "NETEASE_DEV_NOT_CONFIGURED";
    throw error;
  }

  const method = options.method || "POST";
  const url = new URL(endpoint, process.env.NETEASE_DEV_API_BASE);
  const cacheKey = { endpoint, params, method };
  const ttlMs = options.ttlMs ?? DEFAULT_TTL;

  return await cached("netease-dev", cacheKey, ttlMs, async () => {
    await reserveQuota(endpoint);
    const response = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.NETEASE_DEV_API_TOKEN}`
      },
      body: method === "GET" ? undefined : JSON.stringify(params)
    });
    const text = await response.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { raw: text };
    }
    if (!response.ok) {
      const error = new Error(`Netease dev API failed: ${response.status}`);
      error.status = response.status;
      error.payload = payload;
      throw error;
    }
    return payload;
  });
}

module.exports = {
  enabled,
  requestDev
};
