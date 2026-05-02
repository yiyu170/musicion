const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { ensureDir, fromRoot, readJson } = require("./fs-utils");

function cachePath(namespace, key) {
  const hash = crypto
    .createHash("sha1")
    .update(JSON.stringify(key))
    .digest("hex");
  return {
    relative: path.join("cache", "json", namespace, `${hash}.json`),
    absolute: fromRoot("cache", "json", namespace, `${hash}.json`)
  };
}

async function getCached(namespace, key, ttlMs) {
  const target = cachePath(namespace, key);
  const data = await readJson(target.relative, null);
  if (!data?.createdAt) return null;
  if (Date.now() - Number(data.createdAt) > ttlMs) return null;
  return data.value;
}

async function setCached(namespace, key, value) {
  const target = cachePath(namespace, key);
  await ensureDir(path.dirname(target.absolute));
  await fs.writeFile(target.absolute, JSON.stringify({
    createdAt: Date.now(),
    value
  }, null, 2), "utf8");
  return value;
}

async function cached(namespace, key, ttlMs, loader) {
  const hit = await getCached(namespace, key, ttlMs);
  if (hit !== null) return hit;
  const value = await loader();
  await setCached(namespace, key, value);
  return value;
}

module.exports = {
  cached,
  getCached,
  setCached
};
