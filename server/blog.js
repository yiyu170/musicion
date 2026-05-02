const { readText } = require("./fs-utils");
const { synthesize } = require("./tts");
const { currentWeather } = require("./weather");

async function generateBlog({ track = {}, meta = {} } = {}) {
  const apiKey = process.env.GLM_API_KEY;
  if (!apiKey) {
    throw new Error("GLM API Key is not configured");
  }

  const [writerPrompt, taste, routines, weather] = await Promise.all([
    readText("prompts/blog-writer.md"),
    readText("data/taste.md"),
    readText("data/routines.md"),
    currentWeather()
  ]);

  const now = new Date();
  const system = [
    writerPrompt,
    "## User taste memory",
    taste,
    "## User routine notes",
    routines,
    "## Current weather",
    weather.summary || JSON.stringify(weather, null, 2),
    "## Current time",
    now.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false })
  ].filter(Boolean).join("\n\n");

  const user = JSON.stringify({
    task: "Write one optional audio blog that can be played over the current song.",
    track: {
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album
    },
    mood: {
      value: meta.mood || "",
      label: meta.moodLabel || ""
    }
  }, null, 2);

  const response = await fetch("https://open.bigmodel.cn/api/paas/v4/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.GLM_MODEL || "glm-4.6v",
      messages: [
        { role: "system", content: system },
        { role: "user", content: user }
      ],
      response_format: { type: "json_object" },
      thinking: { type: "disabled" },
      temperature: 0.86,
      max_tokens: 1400
    })
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GLM blog request failed: ${response.status} ${detail.slice(0, 300)}`);
  }

  const payload = await response.json();
  const message = payload.choices?.[0]?.message || {};
  const content = typeof message.content === "string"
    ? message.content
    : JSON.stringify(message.content || message.tool_calls?.[0]?.function?.arguments || "");
  const blog = normalizeBlog(parseJson(content), track);
  const speech = await synthesize(blog.text);

  return {
    ...blog,
    speech
  };
}

function parseJson(content) {
  const trimmed = String(content || "").trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error(`Blog model did not return JSON: ${trimmed.slice(0, 160)}`);
  }
}

function normalizeBlog(value, track) {
  const title = String(value.title || "可听博客").trim().slice(0, 40);
  const topic = String(value.topic || "生活").trim().slice(0, 24);
  const reason = String(value.reason || `适合和《${track?.title || "这首歌"}》一起听。`).trim().slice(0, 120);
  const text = String(value.text || "").trim();
  if (text.length < 160) {
    throw new Error("Blog script is too short");
  }
  return {
    title,
    topic,
    text: text.slice(0, 900),
    reason
  };
}

module.exports = {
  generateBlog
};
