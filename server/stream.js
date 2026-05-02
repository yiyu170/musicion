const { WebSocketServer } = require("ws");
const { snapshot } = require("./state");

let wss;

function attach(server) {
  wss = new WebSocketServer({ server, path: "/stream" });
  wss.on("connection", (socket) => {
    socket.send(JSON.stringify({ type: "state", data: snapshot() }));
  });
}

function broadcast(type, data) {
  if (!wss) return;
  const payload = JSON.stringify({ type, data });
  for (const client of wss.clients) {
    if (client.readyState === client.OPEN) {
      client.send(payload);
    }
  }
}

module.exports = {
  attach,
  broadcast
};
