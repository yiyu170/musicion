const DEFAULT_CACHE_MINUTES = 10;

let cached = {
  at: 0,
  value: null
};

async function currentWeather() {
  const lat = Number(process.env.WEATHER_LAT);
  const lon = Number(process.env.WEATHER_LON);
  const location = process.env.WEATHER_LOCATION || "当前位置";

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return {
      ok: false,
      location,
      summary: "未配置天气经纬度。"
    };
  }

  const cacheMs = Math.max(1, Number(process.env.WEATHER_CACHE_MINUTES || DEFAULT_CACHE_MINUTES)) * 60 * 1000;
  if (cached.value && Date.now() - cached.at < cacheMs) {
    return cached.value;
  }

  try {
    const params = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      timezone: "Asia/Shanghai",
      current: [
        "temperature_2m",
        "apparent_temperature",
        "relative_humidity_2m",
        "precipitation",
        "rain",
        "weather_code",
        "cloud_cover",
        "wind_speed_10m"
      ].join(","),
      forecast_days: "1"
    });
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
    if (!response.ok) {
      throw new Error(`Open-Meteo ${response.status}`);
    }

    const payload = await response.json();
    const current = payload.current || {};
    const weatherName = weatherCodeName(current.weather_code);
    const rainText = rainDescription(current);
    const value = {
      ok: true,
      location,
      latitude: lat,
      longitude: lon,
      observedAt: current.time || new Date().toISOString(),
      temperature: current.temperature_2m,
      apparentTemperature: current.apparent_temperature,
      humidity: current.relative_humidity_2m,
      precipitation: current.precipitation,
      rain: current.rain,
      weatherCode: current.weather_code,
      weatherName,
      cloudCover: current.cloud_cover,
      windSpeed: current.wind_speed_10m,
      moodHint: buildMoodHint(current),
      summary: [
        `地点：${location}`,
        `天气：${weatherName}${rainText ? `，${rainText}` : ""}`,
        Number.isFinite(current.temperature_2m) ? `温度：${current.temperature_2m}°C` : "",
        Number.isFinite(current.apparent_temperature) ? `体感：${current.apparent_temperature}°C` : "",
        Number.isFinite(current.relative_humidity_2m) ? `湿度：${current.relative_humidity_2m}%` : "",
        Number.isFinite(current.cloud_cover) ? `云量：${current.cloud_cover}%` : "",
        Number.isFinite(current.wind_speed_10m) ? `风速：${current.wind_speed_10m} km/h` : ""
      ].filter(Boolean).join("；")
    };
    cached = {
      at: Date.now(),
      value
    };
    return value;
  } catch (error) {
    return {
      ok: false,
      location,
      summary: `天气暂不可用：${error.message}`
    };
  }
}

function weatherCodeName(code) {
  const value = Number(code);
  if (value === 0) return "晴";
  if ([1, 2].includes(value)) return "少云";
  if (value === 3) return "阴";
  if ([45, 48].includes(value)) return "雾";
  if ([51, 53, 55, 56, 57].includes(value)) return "毛毛雨";
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(value)) return "雨";
  if ([71, 73, 75, 77, 85, 86].includes(value)) return "雪";
  if ([95, 96, 99].includes(value)) return "雷雨";
  return "未知";
}

function rainDescription(current) {
  const precipitation = Number(current.precipitation);
  const rain = Number(current.rain);
  const amount = Math.max(
    Number.isFinite(precipitation) ? precipitation : 0,
    Number.isFinite(rain) ? rain : 0
  );
  if (amount >= 8) return "雨很明显";
  if (amount >= 2.5) return "中雨感";
  if (amount > 0) return "有一点雨";
  return "";
}

function buildMoodHint(current) {
  const code = Number(current.weather_code);
  const temp = Number(current.temperature_2m);
  const cloud = Number(current.cloud_cover);
  const wind = Number(current.wind_speed_10m);
  const rain = Number(current.rain || current.precipitation || 0);

  const hints = [];
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code) || rain > 0) {
    hints.push("雨天更适合柔和、潮湿、城市感、低速一点的歌");
  } else if (code === 0 || code === 1) {
    hints.push("天气明亮，可以稍微放开一点，但不要刺耳");
  } else if (code === 3 || cloud >= 75) {
    hints.push("阴天适合耐听、松弛、有画面感的歌");
  }
  if (Number.isFinite(temp) && temp <= 10) {
    hints.push("温度偏低，音乐可以更温暖一点");
  }
  if (Number.isFinite(temp) && temp >= 30) {
    hints.push("天气偏热，避免太闷太厚重，优先清爽节奏");
  }
  if (Number.isFinite(wind) && wind >= 25) {
    hints.push("风比较明显，可以选更开阔、有流动感的歌");
  }
  return hints.join("；") || "按天气轻微调整氛围，不要生硬播报天气。";
}

module.exports = {
  currentWeather
};
