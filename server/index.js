require("dotenv").config();

const http = require("node:http");
const path = require("node:path");
const express = require("express");
const router = require("./router");
const neteaseRouter = require("./netease");
const stream = require("./stream");
const { fromRoot } = require("./fs-utils");

const app = express();
const port = Number(process.env.PORT || 8080);

app.use((req, res, next) => {
  if (req.path === "/" || req.path.endsWith(".html") || req.path.endsWith(".js") || req.path.endsWith(".css")) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
  }
  next();
});

app.use(express.json({ limit: "1mb" }));
app.use("/api", router);
app.use("/api/netease", neteaseRouter);
app.use("/audio/tts", express.static(fromRoot("cache", "tts"), {
  fallthrough: false,
  setHeaders(res) {
    res.setHeader("Content-Type", "audio/mpeg");
  }
}));
app.use("/image", express.static(fromRoot("image")));
app.use(express.static(fromRoot("public")));

app.get(/.*/, (req, res) => {
  res.sendFile(path.join(fromRoot("public"), "index.html"));
});

const server = http.createServer(app);
stream.attach(server);

server.listen(port, () => {
  console.log(`musicion-zzh is listening on http://localhost:${port}`);
});
