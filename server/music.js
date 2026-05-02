let neteaseApi;
const { getCookie } = require("./netease-session");

async function loadApi() {
  if (!neteaseApi) {
    neteaseApi = require("NeteaseCloudMusicApi");
  }
  return neteaseApi;
}

async function searchTrack(keyword) {
  const api = await loadApi();
  const cookie = await getCookie();
  const result = await api.search({
    keywords: keyword,
    limit: 8,
    type: 1,
    cookie
  });
  const songs = result.body?.result?.songs || [];
  const song = songs[0];
  if (!song) {
    throw new Error(`网易云没有搜到：${keyword}`);
  }

  const artist = (song.artists || song.ar || []).map((item) => item.name).join(" / ");
  const album = song.album?.name || song.al?.name || "";
  const id = song.id;
  const url = await getSongUrl(id, cookie);
  const lyric = await getLyric(id, cookie).catch(() => "");

  return {
    id,
    title: song.name,
    artist,
    album,
    coverUrl: song.album?.picUrl || song.al?.picUrl || song.picUrl || "",
    duration: song.duration || song.dt || 0,
    keyword,
    url,
    lyric,
    externalUrl: `https://music.163.com/#/song?id=${id}`
  };
}

async function getTrackById(id) {
  const api = await loadApi();
  const cookie = await getCookie();
  const detail = await api.song_detail({
    ids: String(id),
    cookie
  });
  const song = detail.body?.songs?.[0];
  if (!song) {
    throw new Error(`网易云没有找到歌曲 ID：${id}`);
  }
  const track = normalizeSong(song);
  const url = await getSongUrl(track.id, cookie);
  const lyric = await getLyric(track.id, cookie).catch(() => "");
  return {
    ...track,
    url,
    lyric,
    externalUrl: `https://music.163.com/#/song?id=${track.id}`
  };
}

async function searchSongs(keyword, limit = 12) {
  const api = await loadApi();
  const cookie = await getCookie();
  const result = await api.search({
    keywords: keyword,
    limit,
    type: 1,
    cookie
  });
  return (result.body?.result?.songs || []).map(normalizeSong).filter((song) => song?.id);
}

async function searchMulti(keyword) {
  const api = await loadApi();
  const cookie = await getCookie();
  const result = await api.search_multimatch({
    keywords: keyword,
    cookie
  }).catch(() => null);
  return result?.body?.result || {};
}

async function searchPlaylists(keyword, limit = 8) {
  const api = await loadApi();
  const cookie = await getCookie();
  const result = await api.search({
    keywords: keyword,
    limit,
    type: 1000,
    cookie
  }).catch(() => null);
  return result?.body?.result?.playlists || [];
}

async function searchAlbums(keyword, limit = 8) {
  const api = await loadApi();
  const cookie = await getCookie();
  const result = await api.search({
    keywords: keyword,
    limit,
    type: 10,
    cookie
  }).catch(() => null);
  return result?.body?.result?.albums || [];
}

async function searchArtists(keyword, limit = 8) {
  const api = await loadApi();
  const cookie = await getCookie();
  const result = await api.search({
    keywords: keyword,
    limit,
    type: 100,
    cookie
  }).catch(() => null);
  return result?.body?.result?.artists || [];
}

async function albumSongs(albumId, limit = 30, source = "album") {
  const api = await loadApi();
  const cookie = await getCookie();
  const result = await api.album({
    id: albumId,
    cookie
  }).catch(() => null);
  return (result?.body?.songs || [])
    .slice(0, limit)
    .map((song) => ({ ...normalizeSong(song), source }))
    .filter((song) => song?.id);
}

async function playlistSongs(playlistId, limit = 30, source = "playlist") {
  const api = await loadApi();
  const cookie = await getCookie();
  const tracks = await api.playlist_track_all({
    id: playlistId,
    limit,
    cookie
  }).catch(() => null);
  return (tracks?.body?.songs || [])
    .map((song) => ({ ...normalizeSong(song), source }))
    .filter((song) => song?.id);
}

async function similarSongs(songId, limit = 20) {
  const api = await loadApi();
  const cookie = await getCookie();
  const result = await api.simi_song({
    id: songId,
    limit,
    cookie
  }).catch(() => null);
  return (result?.body?.songs || [])
    .map((song) => ({ ...normalizeSong(song), source: `similar:${songId}` }))
    .filter((song) => song?.id);
}

async function recentPlayedSongIds(limit = 100) {
  const api = await loadApi();
  const cookie = await getCookie();
  if (!cookie) return [];
  const result = await api.record_recent_song({
    limit,
    cookie
  }).catch(() => null);
  const songs = result?.body?.data?.list || result?.body?.data || [];
  return songs
    .map((item) => item?.data?.id || item?.song?.id || item?.id)
    .filter(Boolean);
}

async function hotComments(songId, limit = 12) {
  const api = await loadApi();
  const cookie = await getCookie();
  const result = await api.comment_music({
    id: songId,
    limit,
    cookie
  }).catch(() => null);
  const hot = result?.body?.hotComments || result?.body?.comments || [];
  return hot
    .map((comment) => ({
      content: String(comment.content || "").trim(),
      likedCount: Number(comment.likedCount || 0)
    }))
    .filter((comment) => comment.content);
}

async function candidatePool(limit = 60) {
  const api = await loadApi();
  const cookie = await getCookie();
  const seen = new Set();
  const pool = [];

  const pushSongs = (songs, source, maxCount = limit - pool.length) => {
    let added = 0;
    for (const song of songs || []) {
      const normalized = normalizeSong(song);
      if (!normalized?.id || seen.has(normalized.id)) continue;
      seen.add(normalized.id);
      pool.push({ ...normalized, source });
      added += 1;
      if (added >= maxCount) break;
      if (pool.length >= limit) break;
    }
    return added;
  };

  const playlistTracks = async (playlist, maxCount) => {
    const tracks = await api.playlist_track_all({
      id: playlist.id,
      limit: Math.max(80, maxCount),
      cookie
    }).catch(() => null);
    return pushSongs(tracks?.body?.songs, `playlist:${playlist.name}`, maxCount);
  };

  if (cookie) {
    const daily = await api.recommend_songs({ cookie }).catch(() => null);
    pushSongs(daily?.body?.data?.dailySongs || daily?.body?.recommend, "daily", Math.min(20, limit));

    const profileResult = await api.login_status({ cookie, timestamp: Date.now() }).catch(() => null);
    const uid = profileResult?.body?.data?.profile?.userId || profileResult?.body?.data?.account?.id;
    if (uid && pool.length < limit) {
      const playlists = await api.user_playlist({ uid, limit: 30, cookie }).catch(() => null);
      const list = playlists?.body?.playlist || [];
      const ting = list.find((item) => item.name === "婷");
      const liked = list.find((item) => item.specialType === 5);
      const others = list.filter((item) => item.id !== ting?.id && item.id !== liked?.id);

      if (ting && pool.length < limit) {
        await playlistTracks(ting, Math.min(35, limit - pool.length));
      }

      const remainingPersonalSlots = Math.min(15, limit - pool.length);
      if (remainingPersonalSlots > 0) {
        let used = 0;
        if (liked) {
          used += await playlistTracks(liked, remainingPersonalSlots);
        }
        for (const playlist of others) {
          if (pool.length >= limit || used >= remainingPersonalSlots) break;
          used += await playlistTracks(playlist, remainingPersonalSlots - used);
        }
      }
    }
  }

  return pool.slice(0, limit);
}

async function getSongUrl(id, cookie) {
  const api = await loadApi();
  const fn = api.song_url_v1 || api.song_url;
  const result = await fn({
    id,
    ids: String(id),
    level: "standard",
    br: 128000,
    cookie
  });
  const item = result.body?.data?.[0] || result.body?.data?.[String(id)] || result.body?.[0];
  return item?.url || "";
}

async function getLyric(id, cookie) {
  const api = await loadApi();
  const result = await api.lyric({
    id,
    cookie
  });
  return result.body?.lrc?.lyric || "";
}

function normalizeSong(song) {
  const artist = (song.artists || song.ar || []).map((item) => item.name).join(" / ");
  const album = song.album?.name || song.al?.name || "";
  return {
    id: song.id,
    title: song.name,
    name: song.name,
    artist,
    artists: artist,
    album,
    coverUrl: song.album?.picUrl || song.al?.picUrl || song.picUrl || "",
    duration: song.duration || song.dt || 0,
    keyword: [artist, song.name].filter(Boolean).join(" "),
    externalUrl: `https://music.163.com/#/song?id=${song.id}`
  };
}

module.exports = {
  candidatePool,
  getTrackById,
  hotComments,
  playlistSongs,
  albumSongs,
  recentPlayedSongIds,
  searchAlbums,
  searchArtists,
  searchMulti,
  searchPlaylists,
  searchSongs,
  similarSongs,
  searchTrack
};
