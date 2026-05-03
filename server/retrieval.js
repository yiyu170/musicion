const {
  albumSongs,
  candidatePool,
  getTrackById,
  hotComments,
  playlistSongs,
  recentPlayedSongIds,
  searchAlbums,
  searchArtists,
  searchPlaylists,
  searchSongs,
  similarSongs
} = require("./music");
const { getRadarPlaylists } = require("./netease-openapi");
const { preprocess } = require("./preprocess");
const { recentTrackIds, snapshot } = require("./state");

const MAX_CANDIDATES = 70;
const COMMENT_CANDIDATES = 8;

async function buildRetrieval(userInput, options = {}) {
  const currentState = snapshot();
  const intent = options.silent && !options.radar
    ? { intent: "legacy_pool", entity: "", tags: [], useContextMood: true, reason: "快捷下一首保持旧候选池逻辑" }
    : await preprocess(userInput);

  const rawCandidates = options.silent && !options.radar
    ? await candidatePool(MAX_CANDIDATES).catch(() => [])
    : await routeCandidates(intent, userInput, currentState, options.radar);

  const deduped = dedupe(rawCandidates);
  const filtered = await filterRecentlyPlayed(deduped, intent);
  const candidates = await enrichCandidates(filtered.slice(0, MAX_CANDIDATES), intent);

  return {
    intent,
    candidates,
    summary: summarizeRetrieval(intent, candidates)
  };
}

async function routeCandidates(intent, userInput, state, radar = false) {
  if (radar) {
    return await radarCandidates();
  }

  if (intent.intent === "similar") {
    const currentId = state?.now?.track?.id;
    const songs = currentId ? await similarSongs(currentId, 40) : [];
    return songs.map((song) => ({
      ...song,
      retrievalReason: `和当前歌曲 ${state?.now?.track?.title || currentId} 相似`
    }));
  }

  if (intent.intent === "album") {
    return await albumCandidates(intent.album || intent.entity || userInput);
  }

  if (intent.intent === "artist") {
    return await artistCandidates(intent.artist || intent.entity || userInput);
  }

  if (intent.intent === "song") {
    return await songCandidates(intent.song || intent.entity || userInput, intent.artist);
  }

  if (intent.intent === "tag") {
    return await tagCandidates(intent);
  }

  return await radarCandidates(userInput);
}

async function songCandidates(songName, artist = "") {
  const keyword = [artist, songName].filter(Boolean).join(" ");
  const songs = await searchSongs(keyword || songName, 25).catch(() => []);
  return rankSongs(songs, { songName, artist }).map((song) => ({
    ...song,
    source: "entity:song",
    retrievalReason: `歌曲实体 "${songName}" 搜索命中`
  }));
}

async function albumCandidates(albumName) {
  const albums = await searchAlbums(albumName, 8).catch(() => []);
  const candidates = [];
  for (const album of albums.slice(0, 3)) {
    const songs = await albumSongs(album.id, 35, `entity-album:${album.name}`);
    candidates.push(...songs.map((song) => ({
      ...song,
      retrievalReason: `专辑搜索命中 "${album.name}"，只从专辑结果取歌`
    })));
    if (candidates.length >= MAX_CANDIDATES) break;
  }
  return candidates;
}

async function artistCandidates(artistName) {
  const artists = await searchArtists(artistName, 5).catch(() => []);
  const candidates = [];
  const exact = artists.find((artist) => sameText(artist.name, artistName)) || artists[0];
  const keyword = exact?.name || artistName;
  const songs = await searchSongs(keyword, 35).catch(() => []);
  candidates.push(...rankSongs(songs, { artist: keyword }).map((song) => ({
    ...song,
    source: "entity:artist",
    retrievalReason: `歌手实体 "${keyword}" 搜索命中`
  })));
  return candidates;
}

async function tagCandidates(intent) {
  const query = intent.tags.join(" ") || intent.entity;
  const playlists = await searchPlaylists(query, 6).catch(() => []);
  const candidates = [];
  for (const playlist of playlists.slice(0, 4)) {
    const songs = await playlistSongs(playlist.id, 18, `tag-playlist:${playlist.name}`);
    candidates.push(...songs.map((song) => ({
      ...song,
      retrievalReason: `标签/氛围 "${query}" 命中歌单 "${playlist.name}"`
    })));
    if (candidates.length >= MAX_CANDIDATES) break;
  }

  if (!candidates.length) {
    const fallback = await searchSongs(query, 25).catch(async () => {
      const attempts = [];
      for (const keyword of intent.tags || []) {
        const songs = await searchSongs(keyword, 8).catch(() => []);
        attempts.push(...songs);
      }
      return attempts;
    });
    candidates.push(...fallback.map((song) => ({
      ...song,
      source: "tag-keyword-fallback",
      retrievalReason: `标签歌单不足，使用 "${query}" 关键词搜索`
    })));
  }
  return candidates;
}

async function radarCandidates() {
  const playlists = await getRadarPlaylists();
  if (!playlists.length) {
    return [];
  }

  // 随机选择一个雷达歌单
  const playlist = playlists[Math.floor(Math.random() * playlists.length)];
  const songs = await playlistSongs(playlist.id, MAX_CANDIDATES, `radar:${playlist.name}`).catch(() => []);

  return songs.map((song) => ({
    ...song,
    retrievalReason: `雷达歌单: ${playlist.name}`
  }));
}

async function filterRecentlyPlayed(candidates, intent) {
  const localRecent = new Set(recentTrackIds(80));
  const neteaseRecent = new Set(await recentPlayedSongIds(100).catch(() => []));
  const filtered = candidates.filter((song) => {
    if (!song?.id) return false;
    return !localRecent.has(song.id) && !neteaseRecent.has(song.id);
  });
  // 明确点歌/专辑时，如果最近播放过滤掉了全部结果，宁可返回原候选，让用户点名优先。
  if (!filtered.length && ["song", "album", "artist"].includes(intent.intent)) {
    return candidates;
  }
  return filtered;
}

async function enrichCandidates(candidates, intent) {
  const enriched = [];
  for (const song of candidates) {
    let track = song;
    if (enriched.length < COMMENT_CANDIDATES) {
      track = await getTrackById(song.id).catch(() => song);
    }
    const comments = enriched.length < COMMENT_CANDIDATES
      ? await hotComments(song.id, 10).catch(() => [])
      : [];
    enriched.push({
      ...song,
      ...track,
      comments: selectUsefulComments(comments),
      retrievalIntent: intent.intent
    });
  }
  return enriched;
}

function selectUsefulComments(comments) {
  const blocklist = /打卡|第一|前排|求赞|路过|哈哈|网易|会员|版权|热评|点赞/;
  return comments
    .filter((comment) => comment.content.length >= 8 && comment.content.length <= 90)
    .filter((comment) => !blocklist.test(comment.content))
    .sort((a, b) => b.likedCount - a.likedCount)
    .slice(0, 3);
}

function rankSongs(songs, target = {}) {
  return songs.slice().sort((a, b) => scoreSong(b, target) - scoreSong(a, target));
}

function scoreSong(song, target) {
  let score = 0;
  if (target.songName && sameText(song.title || song.name, target.songName)) score += 100;
  if (target.artist && includesText(song.artist || song.artists, target.artist)) score += 50;
  if (target.songName && includesText(song.title || song.name, target.songName)) score += 30;
  return score;
}

function dedupe(songs) {
  const seen = new Set();
  const result = [];
  for (const song of songs || []) {
    if (!song?.id || seen.has(song.id)) continue;
    seen.add(song.id);
    result.push(song);
  }
  return result;
}

function sameText(a, b) {
  return normalizeText(a) === normalizeText(b);
}

function includesText(a, b) {
  return normalizeText(a).includes(normalizeText(b));
}

function normalizeText(value) {
  return String(value || "").toLowerCase().replace(/\s+/g, "").trim();
}

function summarizeRetrieval(intent, candidates) {
  return [
    `intent=${intent.intent}`,
    intent.reason,
    intent.entity ? `entity=${intent.entity}` : "",
    intent.song ? `song=${intent.song}` : "",
    intent.artist ? `artist=${intent.artist}` : "",
    intent.album ? `album=${intent.album}` : "",
    `candidates=${candidates.length}`,
    intent.tags?.length ? `tags=${intent.tags.join(", ")}` : ""
  ].filter(Boolean).join(" | ");
}

function formatCandidatesForPrompt(candidates) {
  if (!candidates.length) return "没有增强候选歌。可以回退到关键词搜索。";
  return candidates.map((song) => {
    const comments = (song.comments || [])
      .map((comment) => comment.content)
      .join(" / ");
    return [
      `${song.id} | ${song.title || song.name} - ${song.artist || song.artists || "Unknown"} | ${song.album || ""} | ${song.source || ""}`,
      song.retrievalReason ? `命中原因: ${song.retrievalReason}` : "",
      comments ? `评论氛围: ${comments}` : ""
    ].filter(Boolean).join("\n");
  }).join("\n---\n");
}

module.exports = {
  buildRetrieval,
  formatCandidatesForPrompt
};
