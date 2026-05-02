const { readJson, ensureDir, fromRoot } = require("./fs-utils");
const fs = require("node:fs/promises");
const path = require("node:path");

const QUOTA_PATH = "data/dev-api-quota.json";
const DEFAULT_DAILY_LIMIT = 500;

function todayKey() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
}

async function readQuota() {
  const today = todayKey();
  const data = await readJson(QUOTA_PATH, {});
  if (data.date !== today) {
    return { date: today, used: 0, calls: {} };
  }
  return {
    date: today,
    used: Number(data.used || 0),
    calls: data.calls || {}
  };
}

async function writeQuota(data) {
  await ensureDir(path.dirname(fromRoot(QUOTA_PATH)));
  await fs.writeFile(fromRoot(QUOTA_PATH), JSON.stringify(data, null, 2), "utf8");
}

async function reserveQuota(endpoint, count = 1) {
  const dailyLimit = Number(process.env.NETEASE_DEV_DAILY_LIMIT || DEFAULT_DAILY_LIMIT);
  const quota = await readQuota();
  if (quota.used + count > dailyLimit) {
    const error = new Error(`Netease dev API quota exceeded: ${quota.used}/${dailyLimit}`);
    error.code = "NETEASE_DEV_QUOTA_EXCEEDED";
    throw error;
  }
  quota.used += count;
  quota.calls[endpoint] = (quota.calls[endpoint] || 0) + count;
  await writeQuota(quota);
  return quota;
}

module.exports = {
  readQuota,
  reserveQuota
};
