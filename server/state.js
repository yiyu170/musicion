const crypto = require("node:crypto");

const state = {
  station: "musicion-zzh",
  status: "idle",
  now: null,
  queue: [],
  history: [],
  messages: []
};

function snapshot() {
  return {
    ...state,
    history: state.history.slice(-20),
    messages: state.messages.slice(-20)
  };
}

function setStatus(status) {
  state.status = status;
  return snapshot();
}

function setNow(now) {
  state.status = "ready";
  state.now = {
    id: crypto.randomUUID(),
    startedAt: new Date().toISOString(),
    ...now
  };
  state.history.push(state.now);
  return snapshot();
}

function addMessage(role, content) {
  state.messages.push({
    id: crypto.randomUUID(),
    role,
    content,
    at: new Date().toISOString()
  });
  return snapshot();
}

function clearTranscript() {
  state.messages = [];
  state.history = [];
  return snapshot();
}

function recentTrackIds(limit = 50) {
  const ids = [];
  const push = (id) => {
    if (!id || ids.includes(id)) return;
    ids.push(id);
  };
  push(state.now?.track?.id);
  for (const item of state.history.slice().reverse()) {
    push(item.track?.id);
    if (ids.length >= limit) break;
  }
  return ids;
}

module.exports = {
  addMessage,
  clearTranscript,
  recentTrackIds,
  setNow,
  setStatus,
  snapshot,
  state
};
