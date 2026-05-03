const express = require("express");
const { plan } = require("./ai");
const { generateBlog } = require("./blog");
const { candidatePool, getTrackById, searchTrack } = require("./music");
const { getRadarPlaylists } = require("./netease-openapi");
const { buildRetrieval } = require("./retrieval");
const { synthesize } = require("./tts");
const { addMessage, clearTranscript, recentTrackIds, setNow, setStatus, snapshot } = require("./state");
const { broadcast } = require("./stream");

const router = express.Router();

router.get("/now", (req, res) => {
  res.json(snapshot());
});

router.post("/transcript/clear", (req, res) => {
  const nextState = clearTranscript();
  broadcast("state", nextState);
  res.json({ ok: true, state: nextState });
});

router.get("/taste", async (req, res) => {
  const { readText } = require("./fs-utils");
  res.type("text/plain").send(await readText("data/taste.md"));
});

router.get("/weather", async (req, res) => {
  const { currentWeather } = require("./weather");
  res.json(await currentWeather());
});

router.post("/debug/retrieval", async (req, res) => {
  try {
    const message = String(req.body?.message || "").trim();
    const retrieval = await buildRetrieval(message, { silent: Boolean(req.body?.silent) });
    res.json({
      ok: true,
      intent: retrieval.intent,
      summary: retrieval.summary,
      candidates: retrieval.candidates.map(toDebugSong)
    });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

router.post("/debug/plan", async (req, res) => {
  try {
    const message = String(req.body?.message || "").trim();
    const silent = Boolean(req.body?.silent);
    const meta = req.body?.meta || {};
    const retrieval = silent ? null : await buildRetrieval(message, { silent: false }).catch(() => null);
    const modelInput = buildModelInput(message, meta, retrieval);
    const djPlan = await plan(modelInput, {
      silent,
      retrievalInput: message,
      retrieval
    });
    alignPlanWithRetrieval(djPlan, retrieval);
    const track = await resolveTrack(djPlan.play).catch((error) => ({ error: error.message }));
    res.json({
      ok: true,
      retrieval: retrieval ? {
        intent: retrieval.intent,
        summary: retrieval.summary,
        first: retrieval.candidates[0] ? toDebugSong(retrieval.candidates[0]) : null
      } : null,
      plan: djPlan,
      resolvedTrack: track
    });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

router.post("/blog/generate", async (req, res) => {
  try {
    const blog = await generateBlog({
      track: req.body?.track || {},
      meta: req.body?.meta || {}
    });
    res.json({ ok: true, blog });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

router.post("/chat", async (req, res) => {
  const input = String(req.body?.message || "").trim();
  await runRadioTurn(input, res, { meta: req.body?.meta || {} });
});

router.get("/next", async (req, res) => {
  const silent = req.query.silent === "1" || req.query.silent === "true";
  const radar = req.query.radar === "1" || req.query.radar === "true";
  const meta = {
    mood: String(req.query.mood || "").trim(),
    moodLabel: String(req.query.moodLabel || "").trim()
  };
  const input = silent
    ? "快捷下一首按钮触发。根据我的长期口味和当前候选池，随机挑一首适合现在的歌；不用口播，say 留空，immediate=true，clearQueue=true。"
    : "继续安排下一首歌，口播要自然衔接上一首。";
  await runRadioTurn(input, res, { silent, logInput: !silent, meta, radar });
});

async function runRadioTurn(input, res, options = {}) {
  const { silent = false, logInput = true, meta = {}, radar = false } = options;
  const displayInput = input;
  if (logInput) addMessage("user", displayInput);
  publish("thinking");

  try {
    const retrieval = silent ? null : await buildRetrieval(displayInput, { silent: false, radar }).catch(() => null);
    const modelInput = buildModelInput(input, meta, retrieval);
    const djPlan = await plan(modelInput, {
      silent,
      retrievalInput: displayInput,
      retrieval
    });
    alignPlanWithRetrieval(djPlan, retrieval);

    if (silent) {
      djPlan.say = "";
      djPlan.immediate = true;
      djPlan.clearQueue = true;
      djPlan.segue = djPlan.segue || "无口播，直接播放";
    }

    if (djPlan.say) addMessage("assistant", djPlan.say);
    publish("searching", { plan: djPlan });

    const recentIdsBeforeTurn = new Set(recentTrackIds(50));
    const trackTask = silent
      ? resolveTrack(djPlan.play).catch(() => null)
      : resolveTrack(djPlan.play);
    let [track, speech] = await Promise.all([
      trackTask,
      djPlan.say ? synthesize(djPlan.say) : Promise.resolve(null)
    ]);

    if (silent && shouldReplaceTrack(track, recentIdsBeforeTurn)) {
      track = await pickFreshTrack(recentIdsBeforeTurn, djPlan.play?.id);
      djPlan.play = {
        id: track.id,
        keyword: track.keyword
      };
      djPlan.reason = [djPlan.reason, "快捷下一首命中最近播放或不可播放资源，服务端已自动换成新的候选歌曲。"]
        .filter(Boolean)
        .join(" ");
    }

    const now = setNow({
      plan: djPlan,
      speech,
      track,
      retrieval: retrieval ? {
        intent: retrieval.intent,
        summary: retrieval.summary
      } : undefined
    });

    publish("ready", now);
    res.json({
      ok: true,
      state: now,
      plan: djPlan,
      speech,
      track
    });
  } catch (error) {
    publish("error", { message: error.message });
    res.status(500).json({ ok: false, message: error.message });
  }
}

function buildModelInput(input, meta, retrieval) {
  const shouldUseMood = !retrieval || retrieval.intent?.useContextMood !== false;
  if (!shouldUseMood || (!meta.mood && !meta.moodLabel)) {
    return input;
  }
  return `${input}\n\n当前心情：${meta.moodLabel || meta.mood}`;
}

async function resolveTrack(play = {}) {
  if (play.id) {
    return await getTrackById(play.id);
  }
  return await searchTrack(play.keyword);
}

function alignPlanWithRetrieval(djPlan, retrieval) {
  if (!retrieval?.candidates?.length || !djPlan?.play) return;
  const intentType = retrieval.intent?.intent;
  if (!["song", "artist", "album", "similar"].includes(intentType)) return;

  const selected = retrieval.candidates.find((song) => Number(song.id) === Number(djPlan.play.id));
  if (selected) {
    djPlan.play.keyword = selected.keyword || buildKeyword(selected);
    return;
  }

  const first = retrieval.candidates[0];
  if (!first?.id) return;
  djPlan.play = {
    id: Number(first.id),
    keyword: first.keyword || buildKeyword(first)
  };
  djPlan.reason = [
    djPlan.reason,
    `服务端已按增强检索结果强制对齐到 ${first.title || first.name} - ${first.artist || first.artists || "Unknown"}`
  ].filter(Boolean).join(" ");
}

function buildKeyword(song) {
  return [song.artist || song.artists, song.title || song.name].filter(Boolean).join(" ");
}

function shouldReplaceTrack(track, recentIds) {
  if (!track?.id || !track?.url) return true;
  return recentIds.has(track.id);
}

async function pickFreshTrack(recentIds, avoidId) {
  const pool = shuffle(await candidatePool(120).catch(() => []))
    .filter((song) => song?.id && song.id !== avoidId && !recentIds.has(song.id));
  const attempts = pool.slice(0, 35);
  for (const song of attempts) {
    try {
      const track = await getTrackById(song.id);
      if (track?.url && !recentIds.has(track.id)) {
        return track;
      }
    } catch {
      // Try another candidate; some Netease tracks cannot return a playable URL.
    }
  }
  throw new Error("暂时没有找到未播放过且可播放的下一首。");
}

function shuffle(items) {
  const copy = items.slice();
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function toDebugSong(song) {
  return {
    id: song.id,
    title: song.title || song.name,
    artist: song.artist || song.artists,
    album: song.album,
    source: song.source,
    retrievalReason: song.retrievalReason,
    comments: song.comments || [],
    externalUrl: song.externalUrl
  };
}

function publish(status, extra = {}) {
  const state = setStatus(status);
  broadcast("state", { ...state, ...extra });
}

module.exports = router;
