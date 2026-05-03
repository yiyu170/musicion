const api = window.ClaudioApi;
const player = window.ClaudioPlayer;

const els = {
  dateLabel: document.getElementById("dateLabel"),
  weatherIcon: document.getElementById("weatherIcon"),
  weatherText: document.getElementById("weatherText"),
  moodIcon: document.getElementById("moodIcon"),
  moodButton: document.getElementById("moodButton"),
  moodText: document.getElementById("moodText"),
  moodMenu: document.getElementById("moodMenu"),
  dotTitle: document.getElementById("dotTitle"),
  dotClock: document.getElementById("dotClock"),
  statusDot: document.getElementById("statusDot"),
  statusText: document.getElementById("statusText"),
  topBars: document.getElementById("topBars"),
  lyricList: document.getElementById("lyricList"),
  albumCover: document.getElementById("albumCover"),
  episodeTitle: document.getElementById("episodeTitle"),
  externalLink: document.getElementById("externalLink"),
  neteaseLogin: document.getElementById("neteaseLogin"),
  neteaseDialog: document.getElementById("neteaseDialog"),
  neteaseHint: document.getElementById("neteaseHint"),
  neteaseQr: document.getElementById("neteaseQr"),
  neteaseLogout: document.getElementById("neteaseLogout"),
  trackMeta: document.getElementById("trackMeta"),
  mainPlay: document.getElementById("mainPlay"),
  nextButton: document.getElementById("nextButton"),
  progressFill: document.getElementById("progressFill"),
  timeLabel: document.getElementById("timeLabel"),
  captionSpeaker: document.getElementById("captionSpeaker"),
  captionText: document.getElementById("captionText"),
  captionReason: document.getElementById("captionReason"),
  transcriptList: document.getElementById("transcriptList"),
  clearTranscript: document.getElementById("clearTranscript"),
  chatTrackCount: document.getElementById("chatTrackCount"),
  promptForm: document.getElementById("promptForm"),
  promptInput: document.getElementById("promptInput"),
  volumeSlider: document.getElementById("volumeSlider"),
  volumeValue: document.getElementById("volumeValue"),
  blogButton: document.getElementById("blogButton"),
  blogTitle: document.getElementById("blogTitle"),
  blogEnabled: document.getElementById("blogEnabled"),
  blogVolume: document.getElementById("blogVolume"),
  blogVolumeValue: document.getElementById("blogVolumeValue"),
  autoplayNext: document.getElementById("autoplayNext"),
  radarToggle: document.getElementById("radarToggle"),
  pauseButton: document.getElementById("pauseButton"),
  elapsed: document.getElementById("elapsed"),
  miniBars: document.getElementById("miniBars")
};

renderDotTitle("musicion");
createBars(els.topBars, 72);
createBars(els.miniBars, 58);
tickDate();
setInterval(tickDate, 60 * 1000);
setInterval(updateProgress, 250);
initVolume();
initBlogVolume();
initBlogToggle();
initAutoplay();
initRadar();
initMood();
refreshWeather();
setInterval(refreshWeather, 10 * 60 * 1000);
refreshNeteaseStatus();

player.bind(setPhase, handleSongEnded);

api.connect((message) => {
  if (message.type === "state") {
    renderState(message.data);
  }
});

api.now().then(renderState).catch(() => {});

els.promptForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = els.promptInput.value.trim() || "根据现在的时间安排一首歌";
  els.promptInput.value = "";
  setPhase("thinking");
  try {
    const payload = await api.chat(message, currentMeta());
    loadSession(payload);
    await player.play();
  } catch (error) {
    setPhase("error");
    renderTranscript({ history: [], now: { plan: { say: error.message, reason: "" } } });
  }
});

els.mainPlay.addEventListener("click", () => player.toggle());
els.nextButton.addEventListener("click", playSilentNext);
els.pauseButton.addEventListener("click", () => player.toggle());
els.neteaseLogin.addEventListener("click", openNeteaseLogin);
els.neteaseLogout.addEventListener("click", async () => {
  await api.neteaseLogout();
  els.neteaseDialog.close();
  await refreshNeteaseStatus();
});
els.clearTranscript.addEventListener("click", async () => {
  els.clearTranscript.disabled = true;
  try {
    const state = await api.clearTranscript();
    renderTranscript(state);
  } finally {
    els.clearTranscript.disabled = false;
  }
});
els.blogButton.addEventListener("click", playPreparedBlog);
bindWaveScrubber();

let neteasePollTimer = null;
let lyricLines = [];
let blogToken = 0;
let preparedBlog = null;

function loadSession(payload) {
  player.load(payload);
  renderSession(payload);
  renderTranscript(payload.state || { now: payload, history: [] });
  prepareBlog(payload);
}

function renderState(state) {
  setPhase(state.status || "idle");
  renderChatCount(state);
  if (state.now) {
    player.load(state.now);
    renderSession(state.now);
  }
  renderTranscript(state);
}

function renderSession(session) {
  const track = session.track;
  els.episodeTitle.textContent = track?.title || "Pilot Episode";
  els.trackMeta.textContent = track ? `${track.artist || "Unknown"} — ${track.album || "Radio"}` : "";
  els.externalLink.href = track?.externalUrl || "#";
  els.albumCover.src = track?.coverUrl || "/image/%E5%A4%B4%E5%83%8F.jpg";
  renderLyrics(track?.lyric || "");
}

function renderTranscript(state) {
  const items = buildTranscriptItems(state);
  els.transcriptList.innerHTML = "";

  if (!items.length) {
    els.transcriptList.append(createTranscriptItem({
      at: "musicion-zzh · 0:00",
      say: "Ready. Tell me what you want to hear, or let me queue something for you.",
      reason: "Waiting for the first plan.",
      empty: true
    }));
    return;
  }

  for (const item of items) {
    els.transcriptList.append(createTranscriptItem(item));
  }
  els.transcriptList.scrollTop = els.transcriptList.scrollHeight;
}

function buildTranscriptItems(state) {
  const messages = Array.isArray(state?.messages) ? state.messages : [];
  if (messages.length) {
    return messages
      .filter((message) => message?.content)
      .map((message) => ({
        id: message.id,
        role: message.role,
        at: message.role === "user"
          ? `YOU · ${formatClock(message.at)}`
          : `MUSICION · ${formatClock(message.at)}`,
        say: message.role === "user" ? stripMoodSuffix(message.content) : message.content,
        reason: message.role === "assistant" ? assistantHintFor(message.content, state) : ""
      }))
      .slice(-16);
  }

  const byId = new Map();
  for (const entry of state?.history || []) {
    if (!entry?.plan?.say) continue;
    byId.set(entry.id || entry.startedAt || entry.plan.say, {
      role: "assistant",
      at: `MUSICION · ${formatClock(entry.startedAt)}`,
      say: entry.plan.say,
      reason: entry.plan.reason || entry.track?.title || ""
    });
  }

  if (state?.now?.plan?.say) {
    byId.set(state.now.id || "now", {
      role: "assistant",
      at: `MUSICION · ${formatClock(state.now.startedAt)}`,
      say: state.now.plan.say,
      reason: state.now.plan.reason || state.now.track?.title || ""
    });
  }

  return Array.from(byId.values()).slice(-12);
}

function createTranscriptItem(item) {
  const section = document.createElement("section");
  section.className = item.empty ? "transcript-item is-empty" : "transcript-item";
  if (item.role === "user") section.classList.add("is-user");

  const meta = document.createElement("p");
  meta.textContent = item.at;

  const quote = document.createElement("blockquote");
  quote.textContent = item.say;

  const small = document.createElement("small");
  small.textContent = item.reason;

  section.append(meta, quote, small);
  return section;
}

function stripMoodSuffix(content) {
  return String(content || "")
    .replace(/\n+\s*当前心情[:：]\s*[^\n]+$/u, "")
    .replace(/\s+当前心情[:：]\s*[^\n]+$/u, "")
    .trim();
}

function assistantHintFor(content, state) {
  const now = state?.now;
  if (now?.plan?.say === content) {
    return now.track?.title ? `Now playing: ${now.track.title}` : (now.plan.reason || "");
  }
  const match = (state?.history || []).slice().reverse().find((entry) => entry?.plan?.say === content);
  return match?.track?.title ? `Played: ${match.track.title}` : (match?.plan?.reason || "");
}

function renderChatCount(state) {
  if (!els.chatTrackCount) return;
  const count = (state?.history || []).filter((item) => item?.track).length;
  els.chatTrackCount.textContent = `${count} ${count === 1 ? "TRACK" : "TRACKS"}`;
}

function setPhase(phase) {
  const map = {
    idle: "Idle",
    thinking: "Thinking...",
    searching: "Searching...",
    ready: "Ready",
    speaking: "Speaking...",
    playing: "Playing...",
    error: "Needs attention"
  };
  els.statusText.textContent = map[phase] || phase;
  document.body.dataset.phase = phase;
  els.mainPlay.textContent = player.active().paused ? ">" : "||";
}

function updateProgress() {
  const audio = player.active();
  const current = audio.currentTime || 0;
  const total = Number.isFinite(audio.duration) ? audio.duration : 0;
  const percent = total ? Math.min(100, (current / total) * 100) : 0;
  els.progressFill.style.width = `${percent}%`;
  els.elapsed.textContent = formatTime(current);
  els.timeLabel.textContent = `${formatTime(current)} / ${formatTime(total)}`;
  els.captionSpeaker.textContent = `musicion-zzh · ${formatTime(current)}`;
  els.mainPlay.textContent = audio.paused ? ">" : "||";
  updateLyric(current);
  if (preparedBlog && els.blogButton.textContent === "Blog playing..." && !player.blogActive()) {
    setBlogState("ready", preparedBlog);
  }
}

function initVolume() {
  const saved = Number(localStorage.getItem("musicion-volume") || "80");
  const value = Number.isFinite(saved) ? Math.min(100, Math.max(0, saved)) : 80;
  els.volumeSlider.value = String(value);
  applyVolume(value);
  els.volumeSlider.addEventListener("input", () => {
    applyVolume(Number(els.volumeSlider.value));
  });
}

function applyVolume(value) {
  player.setVolume(value / 100);
  els.volumeValue.textContent = `${value}%`;
  localStorage.setItem("musicion-volume", String(value));
}

function initBlogVolume() {
  const saved = Number(localStorage.getItem("musicion-blog-volume") || "92");
  const value = Number.isFinite(saved) ? Math.min(100, Math.max(0, saved)) : 92;
  els.blogVolume.value = String(value);
  applyBlogVolume(value);
  els.blogVolume.addEventListener("input", () => {
    applyBlogVolume(Number(els.blogVolume.value));
  });
}

function initBlogToggle() {
  const saved = localStorage.getItem("musicion-blog-enabled");
  els.blogEnabled.checked = saved !== "0";
  els.blogEnabled.addEventListener("change", () => {
    localStorage.setItem("musicion-blog-enabled", els.blogEnabled.checked ? "1" : "0");
    if (els.blogEnabled.checked) {
      prepareBlog({ track: player.currentTrack?.() });
      return;
    }
    blogToken += 1;
    preparedBlog = null;
    player.stopBlog();
    setBlogState("off");
  });
}

function applyBlogVolume(value) {
  player.setBlogVolume(value / 100);
  els.blogVolumeValue.textContent = `${value}%`;
  localStorage.setItem("musicion-blog-volume", String(value));
}

async function prepareBlog(session) {
  const track = session?.track;
  if (!els.blogEnabled.checked) {
    blogToken += 1;
    preparedBlog = null;
    player.stopBlog();
    setBlogState("off");
    return;
  }
  if (!track?.id && !track?.url) {
    setBlogState("idle");
    return;
  }

  const token = ++blogToken;
  preparedBlog = null;
  player.stopBlog();
  setBlogState("generating");

  try {
    const blog = await api.generateBlog(track, currentMeta());
    if (token !== blogToken) return;
    preparedBlog = blog;
    player.loadBlog(blog);
    setBlogState("ready", blog);
  } catch (error) {
    if (token !== blogToken) return;
    setBlogState("error", { title: error.message });
  }
}

async function playPreparedBlog() {
  if (!preparedBlog) return;
  els.blogButton.disabled = true;
  els.blogButton.textContent = "Blog playing...";
  els.blogTitle.textContent = preparedBlog.title || "Audio blog";
  try {
    await player.playBlog();
  } catch (error) {
    setBlogState("error", { title: error.message });
  } finally {
    if (preparedBlog) {
      els.blogButton.disabled = false;
    }
  }
}

function setBlogState(state, blog = {}) {
  const labels = {
    idle: "Blog idle",
    generating: "Blog generating...",
    ready: "Play blog",
    off: "Blog off",
    error: "Blog unavailable"
  };
  els.blogButton.textContent = labels[state] || labels.idle;
  els.blogButton.disabled = state !== "ready";
  els.blogTitle.textContent = state === "ready"
    ? `${blog.topic || "Blog"} · ${blog.title || "Audio blog"}`
    : (blog.title || (state === "generating" ? "Music plays first. Blog will be ready soon." : state === "off" ? "Blog is turned off for this track." : "Waiting for a track before generating blog."));
  els.blogButton.dataset.state = state;
}

function initAutoplay() {
  const saved = localStorage.getItem("musicion-autoplay-next");
  els.autoplayNext.checked = saved === "1";
  els.autoplayNext.addEventListener("change", () => {
    localStorage.setItem("musicion-autoplay-next", els.autoplayNext.checked ? "1" : "0");
  });
}

function initRadar() {
  const saved = localStorage.getItem("musicion-radar");
  els.radarToggle.checked = saved === "1";
  els.radarToggle.addEventListener("change", () => {
    localStorage.setItem("musicion-radar", els.radarToggle.checked ? "1" : "0");
  });
}

function initMood() {
  const saved = localStorage.getItem("musicion-mood") || "neutral";
  setMood(saved);
  els.moodButton.addEventListener("click", () => {
    const open = els.moodMenu.hidden;
    els.moodMenu.hidden = !open;
    els.moodButton.setAttribute("aria-expanded", String(open));
  });
  els.moodMenu.addEventListener("click", (event) => {
    const item = event.target.closest("button[data-value]");
    if (!item) return;
    setMood(item.dataset.value);
    els.moodMenu.hidden = true;
    els.moodButton.setAttribute("aria-expanded", "false");
  });
  document.addEventListener("click", (event) => {
    if (els.moodMenu.hidden) return;
    if (event.target.closest(".mood-cell")) return;
    els.moodMenu.hidden = true;
    els.moodButton.setAttribute("aria-expanded", "false");
  });
}

function setMood(value) {
  const selected = moodOptions().find((item) => item.value === value) || moodOptions()[0];
  els.moodIcon.textContent = selected.icon;
  els.moodText.textContent = selected.label;
  els.moodButton.dataset.value = selected.value;
  localStorage.setItem("musicion-mood", selected.value);
  for (const item of els.moodMenu.querySelectorAll("button[data-value]")) {
    item.classList.toggle("is-active", item.dataset.value === selected.value);
  }
}

function moodOptions() {
  return Array.from(els.moodMenu.querySelectorAll("button[data-value]")).map((item) => ({
    value: item.dataset.value,
    icon: item.dataset.icon,
    label: item.textContent.trim()
  }));
}

function currentMeta() {
  return {
    mood: els.moodButton.dataset.value || "neutral",
    moodLabel: els.moodText.textContent || "平静"
  };
}

async function playSilentNext() {
  els.nextButton.disabled = true;
  setPhase("thinking");
  try {
    const payload = await api.nextSilent(currentMeta(), els.radarToggle.checked ? "1" : "0");
    loadSession(payload);
    await player.play();
  } catch (error) {
    setPhase("error");
    renderTranscript({ history: [], now: { plan: { say: error.message, reason: "" } } });
  } finally {
    els.nextButton.disabled = false;
  }
}

async function handleSongEnded() {
  if (!els.autoplayNext.checked) return;
  await playSilentNext();
}

async function refreshWeather() {
  const weather = await api.weather().catch(() => null);
  if (!weather?.ok) {
    els.weatherIcon.textContent = "○";
    els.weatherText.textContent = "Weather";
    return;
  }
  els.weatherIcon.textContent = weatherIcon(weather.weatherCode, weather.weatherName);
  const temp = Number.isFinite(weather.temperature) ? `${Math.round(weather.temperature)}°` : "";
  els.weatherText.textContent = [weather.weatherName, temp].filter(Boolean).join(" ");
}

function weatherIcon(code, name = "") {
  const value = Number(code);
  if (value === 0) return "☀";
  if ([1, 2].includes(value)) return "⛅";
  if (value === 3 || name.includes("云")) return "☁";
  if ([45, 48].includes(value)) return "〰";
  if ([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(value) || name.includes("雨")) return "☂";
  if ([71,73,75,77,85,86].includes(value) || name.includes("雪")) return "❄";
  if ([95,96,99].includes(value) || name.includes("雷")) return "⚡";
  return "○";
}

async function refreshNeteaseStatus() {
  const status = await api.neteaseStatus().catch(() => null);
  const profile = status?.profile;
  const nickname = profile?.nickname || profile?.userName;
  els.neteaseLogin.textContent = status?.loggedIn
    ? `NetEase · ${nickname || "Online"}`
    : "NetEase Login";
  els.neteaseLogin.classList.toggle("is-online", Boolean(status?.loggedIn));
}

async function openNeteaseLogin() {
  clearInterval(neteasePollTimer);
  els.neteaseHint.textContent = "Generating QR code...";
  els.neteaseQr.removeAttribute("src");
  els.neteaseDialog.showModal();

  try {
    const qr = await api.neteaseQr();
    els.neteaseQr.src = qr.qrimg;
    els.neteaseHint.textContent = "Scan with the NetEase Music app.";
    neteasePollTimer = setInterval(async () => {
      const result = await api.neteaseCheck(qr.key).catch((error) => ({
        message: error.message
      }));
      els.neteaseHint.textContent = result.message || "Waiting for scan";
      if (result.loggedIn) {
        clearInterval(neteasePollTimer);
        await refreshNeteaseStatus();
        setTimeout(() => els.neteaseDialog.close(), 700);
      }
      if (result.code === 800) {
        clearInterval(neteasePollTimer);
      }
    }, 1800);
  } catch (error) {
    els.neteaseHint.textContent = error.message;
  }
}

function bindWaveScrubber() {
  let isDragging = false;

  const seekFromEvent = (event) => {
    const rect = els.miniBars.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    player.seekToRatio(ratio);
    updateProgress();
  };

  els.miniBars.addEventListener("pointerdown", (event) => {
    isDragging = true;
    els.miniBars.setPointerCapture(event.pointerId);
    seekFromEvent(event);
  });

  els.miniBars.addEventListener("pointermove", (event) => {
    if (!isDragging) return;
    seekFromEvent(event);
  });

  const stopDragging = (event) => {
    isDragging = false;
    if (els.miniBars.hasPointerCapture(event.pointerId)) {
      els.miniBars.releasePointerCapture(event.pointerId);
    }
  };

  els.miniBars.addEventListener("pointerup", stopDragging);
  els.miniBars.addEventListener("pointercancel", stopDragging);
}
function renderDotTitle(text) {
  renderDotText(els.dotTitle, text, {
    m: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    u: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    s: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    i: ["111", "010", "010", "010", "010", "010", "111"],
    c: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
    o: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    n: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"]
  });
}

function renderDotClock(text) {
  const glyphs = {
    0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    1: ["010", "110", "010", "010", "010", "010", "111"],
    2: ["11110", "00001", "00001", "01110", "10000", "10000", "11111"],
    3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    4: ["10001", "10001", "10001", "11111", "00001", "00001", "00001"],
    5: ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
    6: ["01111", "10000", "10000", "11110", "10001", "10001", "01110"],
    7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    9: ["01110", "10001", "10001", "01111", "00001", "00001", "11110"],
    ":": ["0", "1", "1", "0", "1", "1", "0"]
  };
  renderDotText(els.dotClock, text, glyphs);
}

function renderDotText(container, text, glyphs) {
  container.textContent = "";
  for (const char of text.toLowerCase()) {
    const pattern = glyphs[char];
    if (!pattern) continue;
    const letter = document.createElement("span");
    letter.className = "dot-letter";
    letter.dataset.char = char;
    letter.style.setProperty("--cols", String(pattern[0].length));
    letter.setAttribute("aria-hidden", "true");
    for (const row of pattern) {
      for (const value of row) {
        const dot = document.createElement("i");
        dot.className = value === "1" ? "dot is-on" : "dot";
        letter.append(dot);
      }
    }
    container.append(letter);
  }
}

function renderLyrics(rawLyric) {
  lyricLines = parseLyric(rawLyric);
  els.lyricList.innerHTML = "";
  if (!lyricLines.length) {
    const empty = document.createElement("p");
    empty.textContent = "No lyrics";
    els.lyricList.append(empty);
    return;
  }

  for (const line of lyricLines) {
    const item = document.createElement("p");
    item.textContent = line.text;
    item.dataset.time = String(line.time);
    els.lyricList.append(item);
  }
}

function updateLyric(currentTime) {
  if (!lyricLines.length || player.phase() !== "song") return;
  let activeIndex = 0;
  for (let index = 0; index < lyricLines.length; index += 1) {
    if (lyricLines[index].time <= currentTime) {
      activeIndex = index;
    } else {
      break;
    }
  }

  const children = Array.from(els.lyricList.children);
  const active = children[activeIndex];
  children.forEach((child, index) => {
    child.classList.toggle("is-active", index === activeIndex);
  });
  if (active) {
    els.lyricList.scrollTo({
      top: Math.max(0, active.offsetTop - els.lyricList.clientHeight / 2 + active.clientHeight / 2),
      behavior: "smooth"
    });
  }
}

function parseLyric(rawLyric) {
  return String(rawLyric || "")
    .split(/\r?\n/)
    .flatMap((line) => {
      const text = line.replace(/\[[^\]]+\]/g, "").trim();
      if (!text) return [];
      const times = Array.from(line.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g));
      return times.map((match) => ({
        time: Number(match[1]) * 60 + Number(match[2]) + Number(`0.${match[3] || "0"}`),
        text
      }));
    })
    .sort((a, b) => a.time - b.time);
}

function tickDate() {
  const now = new Date();
  const readableWeekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const hours = now.getHours().toString().padStart(2, "0");
  const minutes = now.getMinutes().toString().padStart(2, "0");
  els.dateLabel.textContent = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}-${readableWeekdays[now.getDay()]}`;
  renderDotClock(`${hours}:${minutes}`);
}

function createBars(container, count) {
  for (let index = 0; index < count; index += 1) {
    const bar = document.createElement("i");
    bar.style.setProperty("--h", `${18 + Math.round(Math.random() * 72)}%`);
    bar.style.setProperty("--d", `${Math.random() * -1.4}s`);
    container.append(bar);
  }
}

function formatClock(value) {
  if (!value) return "0:00";
  return new Date(value).toLocaleTimeString("zh-CN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: false
  });
}

function formatTime(value) {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/service-worker.js").catch(() => {});
}

