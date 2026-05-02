const { buildContext } = require("./context");

const fallbackTracks = [
  "Bread If",
  "落日飞车 My Jinji",
  "王菲 乘客",
  "陈奕迅 好久不见",
  "The Beatles Here Comes The Sun"
];

async function plan(userInput, options = {}) {
  const apiKey = process.env.GLM_API_KEY;
  if (!apiKey) {
    return fallbackPlan(userInput, "GLM API Key 未配置，使用本地兜底计划。");
  }

  const context = await buildContext(userInput, options);
  const response = await fetch("https://open.bigmodel.cn/api/paas/v4/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.GLM_MODEL || "glm-4.6v",
      messages: context.messages,
      response_format: { type: "json_object" },
      thinking: { type: "disabled" },
      temperature: 0.8,
      max_tokens: 1200
    })
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GLM 请求失败：${response.status} ${detail.slice(0, 300)}`);
  }

  const payload = await response.json();
  const message = payload.choices?.[0]?.message || {};
  const content = typeof message.content === "string"
    ? message.content
    : JSON.stringify(message.content || message.tool_calls?.[0]?.function?.arguments || "");
  if (!content || content === "\"\"") {
    throw new Error(`GLM 返回为空：${JSON.stringify(payload).slice(0, 500)}`);
  }
  return normalizePlan(parseJson(content), userInput);
}

function parseJson(content) {
  const trimmed = content.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error(`模型没有返回 JSON：${trimmed.slice(0, 200)}`);
  }
}

function normalizePlan(value, userInput) {
  const fallback = fallbackPlan(userInput);
  return {
    say: String(value.say || fallback.say).slice(0, 240),
    play: {
      id: value.play?.id ? Number(value.play.id) : undefined,
      keyword: String(value.play?.keyword || fallback.play.keyword).slice(0, 80)
    },
    immediate: Boolean(value.immediate),
    clearQueue: Boolean(value.clearQueue || value.immediate),
    playNext: Boolean(value.playNext),
    reason: String(value.reason || fallback.reason).slice(0, 160),
    segue: String(value.segue || fallback.segue).slice(0, 160)
  };
}

function fallbackPlan(userInput, reason = "使用本地默认节目计划。") {
  const seed = Math.abs(hashCode(userInput || new Date().getHours().toString()));
  const keyword = fallbackTracks[seed % fallbackTracks.length];
  return {
    say: "我先给你接一首耐听一点的歌，让电台慢慢进入状态。",
    play: { keyword },
    reason,
    segue: "先短短说一句，然后把空间交给这首歌。"
  };
}

function hashCode(text) {
  return Array.from(text).reduce((hash, char) => ((hash << 5) - hash + char.charCodeAt(0)) | 0, 0);
}

module.exports = {
  plan
};
