window.ClaudioPlayer = (() => {
  const speechAudio = document.getElementById("speechAudio");
  const songAudio = document.getElementById("songAudio");
  const blogAudio = document.getElementById("blogAudio");
  let activeAudio = speechAudio;
  let current = null;
  let currentId = "";
  let baseVolume = 0.8;
  let blogVolume = 0.92;
  let blogDucking = false;

  function load(session) {
    if (!session?.track) return;
    const speechKey = session.speech?.id || session.speech?.url || "nospeech";
    const nextId = `${speechKey}:${session.track.id || session.track.url}`;
    if (nextId === currentId) return;
    currentId = nextId;
    current = session;
    const speechUrl = session.speech?.url || "";
    const songUrl = session.track.url || "";
    if (speechUrl) {
      speechAudio.src = speechUrl;
    } else {
      speechAudio.removeAttribute("src");
      speechAudio.load();
    }
    if (songUrl) {
      songAudio.src = songUrl;
    } else {
      songAudio.removeAttribute("src");
      songAudio.load();
    }
    activeAudio = speechUrl ? speechAudio : songAudio;
    stopBlog();
  }

  async function play() {
    if (!current) return;
    if (!activeAudio.getAttribute("src")) return;
    await activeAudio.play();
  }

  function pause() {
    speechAudio.pause();
    songAudio.pause();
  }

  function toggle() {
    if (activeAudio.paused) return play();
    pause();
  }

  function bind(onPhase, onSongEnded) {
    speechAudio.addEventListener("play", () => onPhase("speaking"));
    songAudio.addEventListener("play", () => onPhase("playing"));
    speechAudio.addEventListener("pause", () => {
      if (!speechAudio.ended) onPhase("ready");
    });
    songAudio.addEventListener("pause", () => {
      if (!songAudio.ended) onPhase("ready");
    });
    speechAudio.addEventListener("ended", async () => {
      if (songAudio.getAttribute("src")) {
        activeAudio = songAudio;
        await songAudio.play().catch(() => onPhase("ready"));
      }
    });
    songAudio.addEventListener("ended", () => {
      onPhase("ready");
      if (typeof onSongEnded === "function") onSongEnded();
    });
    blogAudio.addEventListener("play", () => {
      blogDucking = true;
      applyVolumes();
    });
    blogAudio.addEventListener("pause", () => {
      if (!blogAudio.ended) return;
      blogDucking = false;
      applyVolumes();
    });
    blogAudio.addEventListener("ended", () => {
      blogDucking = false;
      applyVolumes();
    });
  }

  function active() {
    return activeAudio;
  }

  function currentTrack() {
    return current?.track || null;
  }

  function phase() {
    return activeAudio === songAudio ? "song" : "speech";
  }

  function seekToRatio(ratio) {
    const audio = activeAudio;
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const safeRatio = Math.min(1, Math.max(0, Number(ratio) || 0));
    audio.currentTime = audio.duration * safeRatio;
  }

  function setVolume(volume) {
    baseVolume = Math.min(1, Math.max(0, Number(volume) || 0));
    applyVolumes();
  }

  function setBlogVolume(volume) {
    blogVolume = Math.min(1, Math.max(0, Number(volume) || 0));
    applyVolumes();
  }

  function applyVolumes() {
    const songVolume = blogDucking ? baseVolume * 0.35 : baseVolume;
    speechAudio.volume = baseVolume;
    songAudio.volume = songVolume;
    blogAudio.volume = blogVolume;
  }

  function loadBlog(blog) {
    stopBlog();
    if (blog?.speech?.url) {
      blogAudio.src = blog.speech.url;
      blogAudio.load();
    }
  }

  async function playBlog() {
    if (!blogAudio.getAttribute("src")) return;
    blogDucking = true;
    applyVolumes();
    await blogAudio.play();
  }

  function stopBlog() {
    blogAudio.pause();
    blogAudio.removeAttribute("src");
    blogAudio.load();
    blogDucking = false;
    applyVolumes();
  }

  function blogActive() {
    return !blogAudio.paused && !blogAudio.ended;
  }

  return {
    active,
    bind,
    blogActive,
    currentTrack,
    loadBlog,
    phase,
    load,
    pause,
    playBlog,
    play,
    seekToRatio,
    setBlogVolume,
    setVolume,
    stopBlog,
    toggle
  };
})();
