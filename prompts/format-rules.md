# 输出格式

只输出一个 JSON 对象。字段必须包含 say、play、reason、segue。

play 可以包含 id 或 keyword：

{
  "say": "中文口播",
  "play": {
    "id": 123456,
    "keyword": "歌手 歌名"
  },
  "immediate": false,
  "clearQueue": false,
  "playNext": false,
  "reason": "内部选歌理由",
  "segue": "衔接方式"
}

优先使用 play.id。只有没有合适候选 ID 时才使用 play.keyword。
