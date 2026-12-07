const CACHE_MS = 10 * 60 * 1000;

const WMO = {
  0: ['晴', '☀️'],
  1: ['晴间多云', '🌤️'],
  2: ['多云', '⛅'],
  3: ['阴', '☁️'],
  45: ['雾', '🌫️'],
  48: ['雾凇', '🌫️'],
  51: ['毛毛雨', '🌦️'],
  53: ['小雨', '🌦️'],
  55: ['中雨', '🌧️'],
  56: ['冻雨', '🌧️'],
  57: ['冻雨', '🌧️'],
  61: ['小雨', '🌦️'],
  63: ['中雨', '🌧️'],
  65: ['大雨', '🌧️'],
  66: ['冻雨', '🌧️'],
  67: ['冻雨', '🌧️'],
  71: ['小雪', '🌨️'],
  73: ['中雪', '🌨️'],
  75: ['大雪', '❄️'],
  77: ['雪粒', '🌨️'],
  80: ['阵雨', '🌦️'],
  81: ['阵雨', '🌧️'],
  82: ['暴雨', '⛈️'],
  85: ['阵雪', '🌨️'],
  86: ['阵雪', '❄️'],
  95: ['雷阵雨', '⛈️'],
  96: ['雷暴冰雹', '⛈️'],
  99: ['雷暴冰雹', '⛈️'],
};

let cache = { at: 0, text: '' };

async function fetchJson(url, ms = 6000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function locate() {
  try {
    const j = await fetchJson('https://myip.ipip.net/json');
    const loc = j && j.data && j.data.location;
    const raw = loc && loc[2];
    if (raw) {
      const city = String(raw).replace(/市$/, '');
      try {
        const geo = await fetchJson(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=zh&format=json`
        );
        const g = geo && geo.results && geo.results[0];
        if (g) return { city: g.name || city, lat: g.latitude, lon: g.longitude };
      } catch (_) {}
      try {
        const w = await fetchJson('https://ipwho.is/');
        if (w && w.latitude) return { city, lat: w.latitude, lon: w.longitude };
      } catch (_) {}
      return { city, lat: null, lon: null };
    }
  } catch (_) {}
  return { city: '北京', lat: 39.9042, lon: 116.4074 };
}

async function getWeather() {
  if (cache.text && Date.now() - cache.at < CACHE_MS) return cache.text;
  try {
    const { city, lat, lon } = await locate();
    if (lat == null || lon == null) return '定位失败啦，晚点再问我天气吧～';
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1';
    const j = await fetchJson(url);
    const cur = j && j.current;
    const daily = j && j.daily;
    if (!cur || !daily) throw new Error('bad weather data');
    const meta = WMO[cur.weather_code] || ['天气', '🌡️'];
    const text =
      `📍${city} 现在 ${Math.round(cur.temperature_2m)}°C ${meta[1]}${meta[0]}，` +
      `今天 ${Math.round(daily.temperature_2m_min[0])}~${Math.round(daily.temperature_2m_max[0])}°C`;
    cache = { at: Date.now(), text };
    return text;
  } catch (_) {
    return '天气暂时查不到呀，等会儿再问我～';
  }
}

module.exports = { getWeather };
