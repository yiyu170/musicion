const fs = require("node:fs/promises");
const { fromRoot } = require("./fs-utils");

const sessionPath = fromRoot("data", "netease-session.json");

let memorySession = null;

async function readSession() {
  if (memorySession) return memorySession;
  try {
    const raw = await fs.readFile(sessionPath, "utf8");
    memorySession = JSON.parse(raw);
  } catch {
    memorySession = {};
  }
  return memorySession;
}

async function saveSession(session) {
  memorySession = {
    ...session,
    updatedAt: new Date().toISOString()
  };
  await fs.writeFile(sessionPath, JSON.stringify(memorySession, null, 2), "utf8");
  return memorySession;
}

async function clearSession() {
  memorySession = {};
  await fs.rm(sessionPath, { force: true });
  return memorySession;
}

async function getCookie() {
  const session = await readSession();
  return session.cookie || process.env.NETEASE_COOKIE || "";
}

module.exports = {
  clearSession,
  getCookie,
  readSession,
  saveSession
};
