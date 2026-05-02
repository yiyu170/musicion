const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const WebSocket = require("ws");
const { ensureDir, fromRoot } = require("./fs-utils");

const TTS_HOST = "tts-api.xfyun.cn";
const TTS_PATH = "/v2/tts";

async function synthesize(text) {
  const normalized = String(text || "").trim();
  if (!normalized) {
    throw new Error("TTS 文本为空");
  }

  const cacheDir = fromRoot("cache", "tts");
  await ensureDir(cacheDir);
  const id = crypto.createHash("sha256").update([
    normalized,
    process.env.XFYUN_VOICE || "x4_yezi",
    "mp3"
  ].join("|")).digest("hex").slice(0, 24);
  const filePath = fromRoot("cache", "tts", `${id}.mp3`);

  try {
    await fs.access(filePath);
    return { id, filePath, url: `/audio/tts/${id}.mp3`, cached: true };
  } catch {
    // Cache miss.
  }

  const chunks = await requestTts(normalized);
  await fs.writeFile(filePath, Buffer.concat(chunks));
  return { id, filePath, url: `/audio/tts/${id}.mp3`, cached: false };
}

async function requestTts(text) {
  const appId = requiredEnv("XFYUN_APP_ID");
  const apiKey = requiredEnv("XFYUN_API_KEY");
  const apiSecret = requiredEnv("XFYUN_API_SECRET");
  const url = createAuthorizedUrl(apiKey, apiSecret);

  return await new Promise((resolve, reject) => {
    const chunks = [];
    const socket = new WebSocket(url);
    const timeoutMs = Math.max(30000, Number(process.env.XFYUN_TTS_TIMEOUT_MS || 90000));
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error("讯飞 TTS 超时"));
    }, timeoutMs);

    socket.on("open", () => {
      socket.send(JSON.stringify(buildRequest(appId, text)));
    });

    socket.on("message", (rawData) => {
      let payload;
      try {
        payload = JSON.parse(rawData.toString());
      } catch {
        reject(new Error("讯飞 TTS 返回了非 JSON 消息"));
        socket.close();
        return;
      }

      if (payload.code !== 0) {
        reject(new Error(`讯飞 TTS 失败：${payload.code} ${payload.message || ""}`));
        socket.close();
        return;
      }

      if (payload.data?.audio) {
        chunks.push(Buffer.from(payload.data.audio, "base64"));
      }

      if (payload.data?.status === 2) {
        clearTimeout(timer);
        socket.close();
        resolve(chunks);
      }
    });

    socket.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });

    socket.on("close", () => {
      clearTimeout(timer);
    });
  });
}

function buildRequest(appId, text) {
  return {
    common: { app_id: appId },
    business: {
      aue: "lame",
      auf: "audio/L16;rate=16000",
      vcn: process.env.XFYUN_VOICE || "x4_yezi",
      speed: 50,
      volume: 55,
      pitch: 50,
      tte: "UTF8",
      sfl: 1
    },
    data: {
      status: 2,
      text: Buffer.from(text, "utf8").toString("base64")
    }
  };
}

function createAuthorizedUrl(apiKey, apiSecret) {
  const date = new Date().toUTCString();
  const signatureOrigin = `host: ${TTS_HOST}\ndate: ${date}\nGET ${TTS_PATH} HTTP/1.1`;
  const signature = crypto.createHmac("sha256", apiSecret).update(signatureOrigin).digest("base64");
  const authorizationOrigin =
    `api_key="${apiKey}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`;
  const authorization = Buffer.from(authorizationOrigin).toString("base64");
  const params = new URLSearchParams({ authorization, date, host: TTS_HOST });
  return `wss://${TTS_HOST}${TTS_PATH}?${params.toString()}`;
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} 未配置`);
  return value;
}

module.exports = {
  synthesize
};
