window.ClaudioApi = {
  async chat(message, meta = {}) {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, meta })
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      throw new Error(payload.message || "请求失败");
    }
    return payload;
  },

  async now() {
    const response = await fetch("/api/now");
    return await response.json();
  },

  async clearTranscript() {
    const response = await fetch("/api/transcript/clear", {
      method: "POST"
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      throw new Error(payload.message || "清空失败");
    }
    return payload.state;
  },

  async weather() {
    const response = await fetch("/api/weather");
    return await response.json();
  },

  async nextSilent(meta = {}, radar = "0") {
    const query = new URLSearchParams({
      silent: "1",
      mood: meta.mood || "",
      moodLabel: meta.moodLabel || "",
      radar
    });
    const response = await fetch(`/api/next?${query}`);
    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      throw new Error(payload.message || "下一首失败");
    }
    return payload;
  },

  async generateBlog(track, meta = {}) {
    const response = await fetch("/api/blog/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ track, meta })
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      throw new Error(payload.message || "博客生成失败");
    }
    return payload.blog;
  },

  async neteaseStatus() {
    const response = await fetch("/api/netease/login/status");
    return await response.json();
  },

  async neteaseQr() {
    const response = await fetch("/api/netease/login/qr");
    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      throw new Error(payload.message || "生成二维码失败");
    }
    return payload;
  },

  async neteaseCheck(key) {
    const response = await fetch(`/api/netease/login/check?key=${encodeURIComponent(key)}`);
    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      throw new Error(payload.message || "检查登录失败");
    }
    return payload;
  },

  async neteaseLogout() {
    const response = await fetch("/api/netease/logout", { method: "POST" });
    return await response.json();
  },

  connect(onMessage) {
    const protocol = location.protocol === "https:" ? "wss" : "ws";
    const socket = new WebSocket(`${protocol}://${location.host}/stream`);
    socket.addEventListener("message", (event) => {
      onMessage(JSON.parse(event.data));
    });
    return socket;
  }
};
