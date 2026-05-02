const ENTITY_HINTS = [
  "歌手",
  "专辑",
  "这首",
  "那首",
  "的歌",
  "唱的",
  "版本",
  "album",
  "artist"
];

const POSITIVE_SIMILAR_PATTERNS = [
  /刚刚.*(好|不错|喜欢|可以|对味|舒服|适合)/,
  /(这首|这个方向|这个感觉).*(好|不错|喜欢|可以|对味|舒服)/,
  /(再来|继续|还有).*(类似|这种|这个方向|这种感觉|同样)/
];

const TAG_WORDS = [
  "r&b",
  "rnb",
  "soul",
  "jazz",
  "lofi",
  "chill",
  "citypop",
  "city pop",
  "hiphop",
  "hip-hop",
  "英文",
  "中文",
  "日语",
  "韩语",
  "粤语",
  "慵懒",
  "氛围",
  "忧郁",
  "低落",
  "阴天",
  "雨天",
  "夜晚",
  "深夜",
  "放松",
  "安静",
  "温柔",
  "浪漫",
  "孤独",
  "治愈",
  "快乐",
  "兴奋",
  "工作",
  "学习",
  "散步",
  "开车"
];

function classifyIntent(userInput, state = {}) {
  const text = String(userInput || "").trim();
  const lower = text.toLowerCase();
  const tags = TAG_WORDS.filter((tag) => lower.includes(tag.toLowerCase()));

  if (POSITIVE_SIMILAR_PATTERNS.some((pattern) => pattern.test(text)) && state?.now?.track?.id) {
    return {
      type: "similar_song",
      keywords: [],
      tags,
      reason: "用户对当前歌曲方向给出正反馈"
    };
  }

  if (tags.length) {
    return {
      type: "tag_playlist",
      keywords: tags,
      tags,
      reason: "用户输入包含风格、语种、场景或情绪标签"
    };
  }

  const directListen = text.match(/(?:想听|来点|放|播放|听)(.+?)(?:的歌|专辑|歌曲|$)/);
  if (directListen?.[1]?.trim()) {
    const keyword = directListen[1].replace(/一些|一点|几首|首|张/g, "").trim();
    return {
      type: "entity_search",
      keywords: [keyword],
      tags,
      reason: "用户直接点名想听某个歌手、歌曲或专辑"
    };
  }

  const compact = text.replace(/[，。！？,.!?]/g, " ").trim();
  const looksLikeEntity = ENTITY_HINTS.some((hint) => lower.includes(hint.toLowerCase()))
    || /《[^》]+》/.test(text)
    || /[a-zA-Z][\w\s.'-]{1,}/.test(text);

  if (looksLikeEntity && compact.length <= 80) {
    return {
      type: "entity_search",
      keywords: [text.replace(/[《》]/g, "").trim()],
      tags,
      reason: "用户输入疑似包含歌曲、歌手或专辑实体"
    };
  }

  return {
    type: "radar",
    keywords: [text].filter(Boolean),
    tags,
    reason: "未命中明确实体或标签，使用雷达/兜底推荐"
  };
}

module.exports = {
  classifyIntent
};
