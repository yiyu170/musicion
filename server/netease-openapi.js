const CryptoJS = require("crypto-js");
const crypto = require("crypto");

const APP_ID = "b3010d0000000000b74b843a97c4bd75";
const APP_SECRET = "de9e9bc174aff2df3f6a10ba7afff2f8";
const PRIVATE_KEY = `-----BEGIN RSA PRIVATE KEY-----
MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC3gPZbFVfpa5C1
lmWXnAMPhe7m/uWmgJgNzwaxtGipHwhP4KPBX1Bqm4I2cl3PONhDDJBiJxI4e7u9
WtW6hnPl1sIXbOMadyn826PkKvJSMs5pRrPCsKmNGFwXLq2Q8xLFBkCgxkLsJZjLm
XLrnkVTQNf3Ioy69fi9uJUWSV2T1myOxpB+l86oo43etT3SkOW30gfcrlG0h91eYs
dTeYBI9lkB4zsvFqQw9bRwak9SG4usGz/bDxV+ihs3OyMMD62H4I6ZDtsiY1l+05
s09sq8mM5GzIrQqY5+SXpXmrXUvmBPxEhSbaYqQJBWWv2N+WrrAGpNgiVtdPYz3w
tTZ9WRAgMBAAECggEAC2cNEoiB/PQn0CYh9p4a0T/I95DxOOZsDGJH5TTzp/FQtT
3yjv/a4bT7Y2IPPY19CrWLfJM286GPVJXXYA7IwYhrE8TlW8NPLZzW/e+ZPSMBESj
z30OBAE56MnU+aG+3mTHpRCmYW6TTw3BWjsONRT4V7WUNNPTh2aV68Mvq76uxDQYhl
tXiPH8D7qpFebI2a4VpuKe8SAqtMpjGIhVo84rNwccBqbOceQI5h67isbiTFIFyB8
HYTYiwKihgIyy1/0A5fSjb8U7ZPH0EsOjhE8qIc8ZeKrouyyqFvflwGvxvphCZPL
Mf2SEpsVyo9M8Tu4ma0A4zAQ9neJZJq9luXQKBgQD72RWDUeVStJfIpTX08g8XF2p
aBtHmwUdWfC5Sbl1Nf0Rc9JA0wpQCt6cfYozhE7WLbZgOCp8pfM/N93mP3ldkFpG/
A8KtrWg+8q2GxmAwNnrBdkoFLmIHW7wU5JwKXGuwlaUWx4uiQVKkCI9fY159B6aaiv
hB/3DtLAi8YWhUQwKBgQC6h28MZsDKolmRcgT3B/Z+s8cBoLZ+iR7hSOIfbk5x4n
Uyr4FemO/1vAYb5sz/5tAlxLv9P3DG+joEUQJzwRoMoqQ8xf6jzASFGbNik1PSnl18
FYDJVOTMw/cYmV85AucA9OziS46Ps6RCLxiQOSU8eGuUcDqdN1dLr+gad4NbmwKBg
CxL32vMkMA+QWAqJtZhaOQP20XgYzTqE+kTSHZ5MPH7i4OqBF8zRiNAOCXeCJdiBxF
yAked+KasbER23au/WLGjApmNSMWRdX904a6N38c7HdY/Pv+wS8+tg+RM3WE5JjvV5
kaebGHqiWWOl+EYMjtdiCEwhj/ddPhSQWsY2ufPAoGBAK9K2aRo6CNGATB7W4kftZm
Kr6mq8/XkPN3wlXh+PEAwVn1kjApvZYqkwYT1GJAgxFnKEfTD6uNDgsRNsSVBQo6/
ReNLGqup7lF7PqaT18FmTGpw9s+99SstuogmkmNMg/TVN8zOvtHzO5lrEwVufrzeWh
NsiNj4ihQ54sEEsbCjAoGBAO/WR49T3FiSWUkR/pxa5/VU+AtbYTtPdq0mxyefvPXI
EIC2pSZL1G3z+iKO9NmNKvhlwqsG8nRc3T+rpyca9d8nDt2vTOaXL1GGD9bcOPVvN/
2VsxoD2aEbYS9/BWnF8WoWyOxjso8lZWnCVk8DIXw0scnxqnqFuv8pgqkY36lG
-----END RSA PRIVATE KEY-----`;

let cachedToken = null;
let tokenExpiry = 0;

function generateDevice() {
  return {
    deviceType: "openapi",
    os: "openapi",
    appVer: "0.1",
    channel: "iotapitest",
    model: "kys",
    deviceId: Math.floor(Math.random() * 1000000000).toString(),
    brand: "iotapitest",
    osVer: "8.1.0",
    clientIp: "192.168.0.1"
  };
}

function rsaSign(data, privateKey) {
  const sign = crypto.createSign("RSA-SHA256");
  sign.update(data);
  return sign.sign(privateKey, "base64");
}

async function getAccessToken() {
  // 如果缓存的 token 还有效，直接返回
  if (cachedToken && Date.now() < tokenExpiry) {
    return cachedToken;
  }

  const timestamp = Date.now().toString();
  const device = JSON.stringify(generateDevice());

  // 构建签名数据
  const signData = `POST\n/openapi/music/oauth2/token/get\nappId=${APP_ID}&device=${encodeURIComponent(device)}&nonce=&timestamp=${timestamp}`;

  // RSA 签名
  const sign = rsaSign(signData, PRIVATE_KEY);

  const params = new URLSearchParams({
    appId: APP_ID,
    device,
    nonce: "",
    timestamp,
    signType: "RSA_SHA256",
    sign
  });

  try {
    const response = await fetch("https://openapi.music.163.com/openapi/music/oauth2/token/get", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: params.toString()
    });

    const data = await response.json();

    if (data.code === 200 && data.data?.accessToken) {
      cachedToken = data.data.accessToken;
      // token 有效期一般是 7200 秒，提前 5 分钟过期
      tokenExpiry = Date.now() + (data.data.expiresIn - 300) * 1000;
      return cachedToken;
    }

    console.error("获取 accessToken 失败:", data);
    return null;
  } catch (error) {
    console.error("获取 accessToken 异常:", error.message);
    return null;
  }
}

// 获取雷达歌单列表
async function getRadarPlaylists() {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error("无法获取 accessToken，请检查开放平台配置");
  }

  const timestamp = Date.now().toString();
  const device = JSON.stringify(generateDevice());

  // 签名数据
  const signData = `GET\n/openapi/music/basic/playlist/radar/get\naccessToken=${accessToken}&appId=${APP_ID}&device=${encodeURIComponent(device)}&nonce=&timestamp=${timestamp}`;

  const sign = rsaSign(signData, PRIVATE_KEY);

  const query = new URLSearchParams({
    accessToken,
    appId: APP_ID,
    device,
    nonce: "",
    timestamp,
    signType: "RSA_SHA256",
    sign
  });

  try {
    const response = await fetch(`https://openapi.music.163.com/openapi/music/basic/playlist/radar/get?${query.toString()}`);

    const data = await response.json();

    if (data.code === 200) {
      return data.data || [];
    }

    console.error("获取雷达歌单失败:", data);
    return [];
  } catch (error) {
    console.error("获取雷达歌单异常:", error.message);
    return [];
  }
}

module.exports = {
  getAccessToken,
  getRadarPlaylists
};
