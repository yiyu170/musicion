const fs = require("node:fs/promises");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");

function fromRoot(...parts) {
  return path.join(rootDir, ...parts);
}

async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function readText(relativePath, fallback = "") {
  try {
    return await fs.readFile(fromRoot(relativePath), "utf8");
  } catch {
    return fallback;
  }
}

async function readJson(relativePath, fallback) {
  try {
    return JSON.parse(await readText(relativePath, ""));
  } catch {
    return fallback;
  }
}

module.exports = {
  ensureDir,
  fromRoot,
  readJson,
  readText,
  rootDir
};
