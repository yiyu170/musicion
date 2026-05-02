const { snapshot } = require("./state");

const DEEPSEEK_URL = process.env.DEEPSEEK_API_URL || "https://api.deepseek.com/chat/completions";
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || "deepseek-chat";

const SYSTEM_PROMPT = `
你是 Musicion 的音乐请求预处理器。你的任务是把用户自然语言请求解析成严格 JSON，不负责推荐具体歌曲。

只输出 JSON，不要 Markdown，不要解释。

输出结构：
{
  "intent": "song" | "artist" | "album" | "tag" | "similar" | "radar",
  "entity": "核心实体名，没有则为空字符串",
  "artist": "明确歌手名，没有则为空字符串",
  "album": "明确专辑名，没有则为空字符串",
  "song": "明确歌曲名，没有则为空字符串",
  "tags": ["风格/情绪/语种/场景标签"],
  "useContextMood": true,
  "reason": "一句中文解释"
}

判断规则：
1. 用户点名某首歌，intent=song。例：“我想听snooze这首歌” -> song=Snooze。
2. 用户点名某张专辑，intent=album。例：“我想听专辑SOS”“放SOS专辑” -> album=SOS。专辑意图不要退化成歌曲搜索。
3. 用户点名某个歌手但没点名歌曲/专辑，intent=artist。例：“我想听SZA的歌” -> artist=SZA。
4. 用户描述风格、情绪、语种、场景，intent=tag。例：“慵懒的英文rnb”“阴天氛围歌”。
5. 用户表示刚刚这首好、再来类似的，intent=similar。
6. 不确定时 intent=radar。
7. intent 为 song/artist/album 时，useContextMood=false。这类明确实体请求不要让天气/心情影响选歌。
8. intent 为 tag/similar/radar 时，useContextMood=true。
`;

async function preprocess(userInput) {
  const fallback = fallbackPreprocess(userInput);
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return fallback;

  try {
    const response = await fetch(DEEPSEEK_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: DEEPSEEK_MODEL,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: JSON.stringify({
              userInput,
              currentTrack: snapshot().now?.track || null
            })
          }
        ],
        response_format: { type: "json_object" },
        temperature: 0.1,
        max_tokens: 500
      })
    });

    if (!response.ok) return fallback;
    const payload = await response.json();
    const content = payload.choices?.[0]?.message?.content || "";
    return normalizePreprocess(JSON.parse(content), fallback);
  } catch {
    return fallback;
  }
}

function normalizePreprocess(value, fallback) {
  const intent = ["song", "artist", "album", "tag", "similar", "radar"].includes(value.intent)
    ? value.intent
    : fallback.intent;

  return {
    intent,
    entity: String(value.entity || fallback.entity || "").trim(),
    artist: String(value.artist || "").trim(),
    album: String(value.album || "").trim(),
    song: String(value.song || "").trim(),
    tags: Array.isArray(value.tags)
      ? value.tags.map(String).map((item) => item.trim()).filter(Boolean).slice(0, 8)
      : fallback.tags,
    useContextMood: typeof value.useContextMood === "boolean"
      ? value.useContextMood
      : !["song", "artist", "album"].includes(intent),
    reason: String(value.reason || fallback.reason || "").slice(0, 120)
  };
}

function fallbackPreprocess(userInput) {
  const text = String(userInput || "").trim();
  const lower = text.toLowerCase();
  const tags = [
    "r&b", "rnb", "soul", "jazz", "lofi", "chill",
    "英文", "中文", "日语", "韩语",
    "慵懒", "氛围", "忧郁", "低落", "阴天", "雨天", "夜晚",
    "放松", "安静", "温柔", "浪漫", "工作", "学习", "散步"
  ].filter((tag) => lower.includes(tag.toLowerCase()));

  if (/刚刚|这首|这个方向|类似|再来/.test(text) && /(好|不错|喜欢|类似|这种|方向)/.test(text)) {
    return {
      intent: "similar",
      entity: "",
      artist: "",
      album: "",
      song: "",
      tags,
      useContextMood: true,
      reason: "规则命中相似歌曲请求"
    };
  }

  const albumMatch =
    text.match(/(?:想听|播放|放)\s*(?:专辑|album)\s*《?([^》]+?)》?$/i) ||
    text.match(/(?:专辑|album)\s*《?([^》]+?)》?$/i) ||
    text.match(/(?:想听|播放|放)\s*《?([^》]+?)》?\s*专辑/i);
  if (albumMatch?.[1]) {
    const album = cleanEntity(albumMatch[1]);
    return {
      intent: "album",
      entity: album,
      artist: "",
      album,
      song: "",
      tags,
      useContextMood: false,
      reason: "规则命中专辑请求"
    };
  }

  const artistMatch = text.match(/(?:想听|播放|放|来点)\s*([^，。！？,.!?]+?)\s*的歌/i);
  if (artistMatch?.[1]) {
    const artist = cleanEntity(artistMatch[1]);
    return {
      intent: "artist",
      entity: artist,
      artist,
      album: "",
      song: "",
      tags,
      useContextMood: false,
      reason: "规则命中歌手请求"
    };
  }

  const songMatch = text.match(/(?:想听|播放|放|来一首)\s*《?([^》]+?)》?\s*(?:这首歌|这首|歌曲|歌)?$/i);
  if (songMatch?.[1] && !/(的歌|专辑)/.test(text)) {
    const song = cleanEntity(songMatch[1]);
    return {
      intent: "song",
      entity: song,
      artist: "",
      album: "",
      song,
      tags,
      useContextMood: false,
      reason: "规则命中歌曲请求"
    };
  }

  if (tags.length) {
    return {
      intent: "tag",
      entity: "",
      artist: "",
      album: "",
      song: "",
      tags,
      useContextMood: true,
      reason: "规则命中标签请求"
    };
  }

  return {
    intent: "radar",
    entity: text,
    artist: "",
    album: "",
    song: "",
    tags,
    useContextMood: true,
    reason: "规则兜底"
  };
}

function cleanEntity(value) {
  return String(value || "")
    .replace(/一些|一点|几首|一首|这首歌|这首|歌曲|歌$/g, "")
    .replace(/[《》]/g, "")
    .trim();
}

module.exports = {
  preprocess,
  fallbackPreprocess
};
