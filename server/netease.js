const express = require("express");
const { clearSession, getCookie, readSession, saveSession } = require("./netease-session");

const router = express.Router();
let pendingLogin = null;

async function api() {
  return require("NeteaseCloudMusicApi");
}

router.get("/login/qr", async (req, res) => {
  try {
    const netease = await api();
    const keyResult = await netease.login_qr_key({
      timestamp: Date.now()
    });
    const key = keyResult.body?.data?.unikey || keyResult.body?.data?.data?.unikey;
    if (!key) throw new Error("网易云没有返回二维码 key");

    const qrResult = await netease.login_qr_create({
      key,
      qrimg: true,
      timestamp: Date.now()
    });
    const qrimg = qrResult.body?.data?.qrimg;
    pendingLogin = { key, createdAt: Date.now() };
    res.json({ ok: true, key, qrimg });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

router.get("/login/check", async (req, res) => {
  try {
    const key = String(req.query.key || pendingLogin?.key || "");
    if (!key) throw new Error("缺少二维码 key");

    const netease = await api();
    const result = await netease.login_qr_check({
      key,
      timestamp: Date.now()
    });

    const code = result.body?.code;
    const cookie = result.body?.cookie || result.cookie?.join?.(";") || "";
    if (code === 803 && cookie) {
      await saveSession({ cookie });
      pendingLogin = null;
    }

    res.json({
      ok: true,
      code,
      message: loginMessage(code),
      loggedIn: code === 803,
      profile: await safeProfile()
    });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

router.get("/login/status", async (req, res) => {
  try {
    const session = await readSession();
    const profile = await safeProfile();
    res.json({
      ok: true,
      loggedIn: Boolean(session.cookie && profile),
      hasCookie: Boolean(session.cookie || process.env.NETEASE_COOKIE),
      profile
    });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

router.post("/logout", async (req, res) => {
  await clearSession();
  res.json({ ok: true });
});

router.get("/playlists", async (req, res) => {
  try {
    const netease = await api();
    const cookie = await getCookie();
    const profile = await safeProfile();
    const uid = profile?.userId || profile?.profile?.userId;
    if (!uid) throw new Error("还没有登录网易云");
    const result = await netease.user_playlist({
      uid,
      limit: Number(req.query.limit || 30),
      cookie
    });
    res.json({ ok: true, playlists: result.body?.playlist || [] });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

router.get("/liked", async (req, res) => {
  try {
    const netease = await api();
    const cookie = await getCookie();
    const profile = await safeProfile();
    const uid = profile?.userId || profile?.profile?.userId;
    if (!uid) throw new Error("还没有登录网易云");
    const result = await netease.likelist({ uid, cookie });
    res.json({ ok: true, ids: result.body?.ids || [] });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

router.get("/daily", async (req, res) => {
  try {
    const netease = await api();
    const cookie = await getCookie();
    const result = await netease.recommend_songs({ cookie });
    res.json({ ok: true, songs: result.body?.data?.dailySongs || result.body?.recommend || [] });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

async function safeProfile() {
  const cookie = await getCookie();
  if (!cookie) return null;
  try {
    const netease = await api();
    const result = await netease.login_status({ cookie, timestamp: Date.now() });
    return result.body?.data?.profile || result.body?.data?.account || null;
  } catch {
    return null;
  }
}

function loginMessage(code) {
  return {
    800: "二维码已过期",
    801: "等待扫码",
    802: "已扫码，请在手机上确认",
    803: "登录成功"
  }[code] || "等待网易云返回状态";
}

module.exports = router;
