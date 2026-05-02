const { readJson, readText } = require("./fs-utils");
const { candidatePool } = require("./music");
const { buildRetrieval, formatCandidatesForPrompt } = require("./retrieval");
const { recentTrackIds, snapshot } = require("./state");
const { currentWeather } = require("./weather");

async function buildContext(userInput, options = {}) {
  const retrievalInput = options.retrievalInput || userInput;
  const retrievalTask = options.retrieval
    ? Promise.resolve(options.retrieval)
    : buildRetrieval(retrievalInput, options).catch((error) => ({
      intent: { intent: "legacy_pool", reason: error.message, useContextMood: true },
      candidates: [],
      summary: `enhanced retrieval failed: ${error.message}`
    }));

  const [persona, formatRules, taste, routines, moodRules, playlists, songPool, weather, retrieval] = await Promise.all([
    readText("prompts/dj-persona.md"),
    readText("prompts/format-rules.md"),
    readText("data/taste.md"),
    readText("data/routines.md"),
    readText("data/mood-rules.md"),
    readJson("data/playlists.json", {}),
    candidatePool(70).catch(() => []),
    currentWeather(),
    retrievalTask
  ]);

  const now = new Date();
  const currentState = snapshot();
  const recentIds = new Set(recentTrackIds(50));
  const availableSongs = shuffle(songPool.filter((song) => !recentIds.has(song.id))).slice(0, 70);
  const useMoodSignals = retrieval?.intent?.useContextMood !== false;

  const system = [
    persona,
    formatRules,
    "## 当前时间",
    now.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false }),
    "## 当前天气",
    useMoodSignals ? (weather.summary || JSON.stringify(weather, null, 2)) : "本次为明确实体点歌，天气不参与选歌判断。",
    useMoodSignals && weather.moodHint ? `天气选歌提示：${weather.moodHint}` : "",
    "## 用户资料",
    taste,
    "## 日常节奏",
    routines,
    "## 情绪规则",
    useMoodSignals ? moodRules : "本次为明确实体点歌，心情不参与选歌，仅可影响口播语气。",
    "## 可参考歌单",
    JSON.stringify(playlists, null, 2),
    "## 增强检索结果",
    retrieval.summary,
    formatCandidatesForPrompt(retrieval.candidates),
    "优先从增强检索结果里选择 play.id；只有增强检索为空或明显不匹配时，才从当前可选网易云候选歌曲里选择，最后才使用 play.keyword。",
    "如果用户明确点名歌手、专辑或歌曲，say 里提到的歌手、专辑、歌曲必须和 play.id 对应结果一致；不确定时不要编具体歌名。",
    "## 当前可选网易云候选歌曲",
    availableSongs.length
      ? availableSongs.map((song) => `${song.id} | ${song.title} - ${song.artist || "Unknown"} | ${song.album || ""} | ${song.source || ""}`).join("\n")
      : "未登录或暂时没有候选池。此时可以使用 play.keyword 让系统公开搜索。",
    "## 最近已播放歌曲 ID",
    recentTrackIds(50).join(", ") || "无",
    "请不要选择最近已播放歌曲 ID 中的歌曲。快捷下一首触发时尤其要避免重复，优先从候选池里换一个新 ID。",
    "## 当前电台状态",
    JSON.stringify(currentState, null, 2)
  ].filter(Boolean).join("\n\n");

  return {
    messages: [
      { role: "system", content: system },
      { role: "user", content: userInput || "根据当前时间和天气，安排一段自然的私人音乐电台。" }
    ]
  };
}

function shuffle(items) {
  const copy = items.slice();
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

module.exports = {
  buildContext
};
