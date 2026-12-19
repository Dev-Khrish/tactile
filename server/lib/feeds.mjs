const cryptoCache = new Map()
const coinItemCache = new Map()
const coinMetaCache = new Map([
  ['bitcoin', { symbol: 'BTC', name: 'Bitcoin' }],
  ['ethereum', { symbol: 'ETH', name: 'Ethereum' }],
  ['solana', { symbol: 'SOL', name: 'Solana' }],
  ['ripple', { symbol: 'XRP', name: 'XRP' }],
  ['dogecoin', { symbol: 'DOGE', name: 'Dogecoin' }],
  ['cardano', { symbol: 'ADA', name: 'Cardano' }],
  ['binancecoin', { symbol: 'BNB', name: 'BNB' }],
  ['avalanche-2', { symbol: 'AVAX', name: 'Avalanche' }],
  ['the-open-network', { symbol: 'TON', name: 'Toncoin' }],
  ['sui', { symbol: 'SUI', name: 'Sui' }],
  ['pepe', { symbol: 'PEPE', name: 'Pepe' }],
  ['chainlink', { symbol: 'LINK', name: 'Chainlink' }],
  ['polkadot', { symbol: 'DOT', name: 'Polkadot' }],
  ['shiba-inu', { symbol: 'SHIB', name: 'Shiba Inu' }],
  ['arbitrum', { symbol: 'ARB', name: 'Arbitrum' }],
  ['kaspa', { symbol: 'KAS', name: 'Kaspa' }],
])
let fxCache = { ts: 0, rates: { usd: 1, inr: 84.5, eur: 0.92, gbp: 0.79 } }
const weatherCache = new Map()
const holidayCache = new Map()
const metaCache = new Map()
let newsCache = { ts: 0, data: null }

const DEFAULT_CRYPTO_IDS = ['bitcoin', 'ethereum', 'solana', 'ripple', 'dogecoin']
const CURRENCY_SYMBOLS = { usd: '$', inr: '₹', eur: '€', gbp: '£' }
const COIN_COLORS = {
  BTC: '#f2a03a',
  ETH: '#8a9bff',
  SOL: '#3fd0a0',
  XRP: '#53a6ff',
  DOGE: '#e8c458',
  BNB: '#f3ba2f',
  ADA: '#3cc8c8',
  AVAX: '#e84142',
  TON: '#0098ea',
  SUI: '#4da2ff',
  LINK: '#2a5ada',
  DOT: '#e6007a',
  PEPE: '#3fd07a',
  SHIB: '#f58a3c',
  ARB: '#28a0f0',
}

function colorForSymbol(sym) {
  if (COIN_COLORS[sym]) return COIN_COLORS[sym]
  const palette = ['#46d4bb', '#4d8bff', '#f2b53a', '#e8825a', '#be82f5', '#3fd07a']
  let hash = 0
  for (let i = 0; i < sym.length; i++) hash = (hash * 31 + sym.charCodeAt(i)) >>> 0
  return palette[hash % palette.length]
}

export async function searchCrypto(query) {
  const q = String(query || '').trim()
  if (!q) return []
  try {
    const res = await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`, {
      headers: { 'User-Agent': 'TACTILE/1.0' },
      signal: AbortSignal.timeout(4500),
    })
    if (!res.ok) return []
    const json = await res.json()
    return (json?.coins || []).slice(0, 10).map((c) => {
      const item = {
        id: c.id,
        symbol: String(c.symbol || '').toUpperCase(),
        name: c.name,
        thumb: c.thumb || null,
      }
      coinMetaCache.set(c.id, { symbol: item.symbol, name: item.name, image: item.thumb })
      return item
    })
  } catch {
    return []
  }
}

async function getFxRate(currency) {
  if (currency === 'usd') return 1
  const now = Date.now()
  if (now - fxCache.ts > 3600000) {
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(3500) })
      if (res.ok) {
        const json = await res.json()
        if (json?.rates) {
          fxCache = {
            ts: now,
            rates: {
              usd: 1,
              inr: Number(json.rates.INR || 84.5),
              eur: Number(json.rates.EUR || 0.92),
              gbp: Number(json.rates.GBP || 0.79),
            },
          }
        }
      }
    } catch {}
  }
  return fxCache.rates[currency] || 1
}

async function fetchFallbackCoin(id, currency) {
  const meta = coinMetaCache.get(id) || { symbol: id.toUpperCase(), name: id }
  const sym = meta.symbol
  const fx = await getFxRate(currency)

  try {
    const r = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}USDT`, {
      signal: AbortSignal.timeout(3000),
    })
    if (r.ok) {
      const t = await r.json()
      return {
        id,
        symbol: sym,
        name: meta.name,
        image: meta.image || null,
        color: colorForSymbol(sym),
        price: Number(t.lastPrice) * fx,
        change24h: Number(t.priceChangePercent || 0),
        currencySymbol: CURRENCY_SYMBOLS[currency] || '$',
      }
    }
  } catch {}

  try {
    const r = await fetch(`https://api.kucoin.com/api/v1/market/stats?symbol=${encodeURIComponent(sym)}-USDT`, {
      signal: AbortSignal.timeout(3000),
    })
    if (r.ok) {
      const json = await r.json()
      const d = json?.data
      if (d?.last) {
        return {
          id,
          symbol: sym,
          name: meta.name,
          image: meta.image || null,
          color: colorForSymbol(sym),
          price: Number(d.last) * fx,
          change24h: Number(d.changeRate || 0) * 100,
          currencySymbol: CURRENCY_SYMBOLS[currency] || '$',
        }
      }
    }
  } catch {}

  return null
}

export async function getCryptoState(idsParam = '', vs = 'usd', force = false) {
  const currency = ['usd', 'inr', 'eur', 'gbp'].includes(vs.toLowerCase()) ? vs.toLowerCase() : 'usd'
  const idsList = idsParam
    ? idsParam.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 12)
    : DEFAULT_CRYPTO_IDS

  const cacheKey = `${currency}:${idsList.join(',')}`
  const now = Date.now()
  const cached = cryptoCache.get(cacheKey)
  if (!force && cached && now - cached.ts < 15000) return cached.data

  const missingIds = force
    ? idsList
    : idsList.filter((id) => {
        const entry = coinItemCache.get(`${currency}:${id}`)
        return !entry || now - entry.ts >= 45000
      })

  if (missingIds.length > 0) {
    try {
      const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=${currency}&ids=${encodeURIComponent(missingIds.join(','))}&order=market_cap_desc&per_page=20&page=1&sparkline=false&price_change_percentage=24h`
      const res = await fetch(url, { headers: { 'User-Agent': 'TACTILE/1.0' }, signal: AbortSignal.timeout(4500) })
      if (res.ok) {
        const list = await res.json()
        if (Array.isArray(list)) {
          for (const item of list) {
            const sym = String(item.symbol || '').toUpperCase()
            const coin = {
              id: item.id,
              symbol: sym,
              name: item.name || sym,
              image: item.image || null,
              color: colorForSymbol(sym),
              price: Number(item.current_price),
              change24h: Number(item.price_change_percentage_24h ?? 0),
              currencySymbol: CURRENCY_SYMBOLS[currency] || '$',
            }
            coinMetaCache.set(item.id, { symbol: sym, name: coin.name, image: coin.image })
            coinItemCache.set(`${currency}:${item.id}`, { ts: now, coin })
          }
        }
      }
    } catch {}

    const stillMissing = missingIds.filter((id) => {
      const entry = coinItemCache.get(`${currency}:${id}`)
      return !entry || now - entry.ts >= 45000
    })
    if (stillMissing.length > 0) {
      await Promise.all(
        stillMissing.map(async (id) => {
          const coin = await fetchFallbackCoin(id, currency)
          if (coin) coinItemCache.set(`${currency}:${id}`, { ts: now, coin })
        }),
      )
    }
  }

  const coins = idsList.map((id) => coinItemCache.get(`${currency}:${id}`)?.coin).filter(Boolean)
  if (coins.length > 0) {
    const payload = { live: true, currency, updatedAt: now, coins }
    cryptoCache.set(cacheKey, { ts: now, data: payload })
    return payload
  }
  return cached?.data || { live: false, currency, updatedAt: now, coins: [] }
}

function weatherConditionLabel(code) {
  return code === 0
    ? 'Clear skies'
    : code <= 3
      ? 'Partly cloudy'
      : code <= 48
        ? 'Foggy'
        : code <= 67
          ? 'Rainy'
          : code <= 77
            ? 'Snow'
            : 'Stormy'
}

let autoPlaceCache = null

async function resolvePlaceQuery(place) {
  const raw = String(place || '').trim()
  if (raw && raw.toLowerCase() !== 'auto') return raw
  const now = Date.now()
  if (autoPlaceCache && now - autoPlaceCache.ts < 1800000) return autoPlaceCache.city

  try {
    const res = await fetch('https://ipwho.is/?fields=success,city', {
      signal: AbortSignal.timeout(2500),
    })
    if (res.ok) {
      const json = await res.json()
      if (json?.success && json?.city) {
        autoPlaceCache = { ts: now, city: String(json.city).trim() }
        return autoPlaceCache.city
      }
    }
  } catch {}

  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
    const parts = tz.split('/')
    const guess = parts[parts.length - 1]?.replace(/_/g, ' ').trim()
    if (guess && guess.toLowerCase() !== 'utc') {
      autoPlaceCache = { ts: now, city: guess }
      return guess
    }
  } catch {}

  return 'London'
}

export async function getWeatherState(place = 'auto') {
  const q = await resolvePlaceQuery(place)
  const key = q.toLowerCase()
  const now = Date.now()
  const cached = weatherCache.get(key)
  if (cached && now - cached.ts < 300000) return cached.data

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`,
      { signal: AbortSignal.timeout(4000) },
    )
    if (!geoRes.ok) throw new Error('geo failed')
    const geo = await geoRes.json()
    const hit = geo?.results?.[0]
    if (!hit) return cached?.data || { ok: false, place: q }

    const wRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=7&timezone=auto`,
      { signal: AbortSignal.timeout(4500) },
    )
    if (!wRes.ok) throw new Error('weather failed')
    const w = await wRes.json()
    const code = Number(w?.current?.weather_code ?? 0)
    const temp = Math.round(Number(w?.current?.temperature_2m ?? 20))
    const feelsLike = Math.round(Number(w?.current?.apparent_temperature ?? temp))
    const humidity = Math.round(Number(w?.current?.relative_humidity_2m ?? 0))
    const windKmh = Math.round(Number(w?.current?.wind_speed_10m ?? 0))
    const condition = weatherConditionLabel(code)

    // Next 12 hours starting from current local hour
    const currentTimeStr = String(w?.current?.time || '')
    const hTimes = Array.isArray(w?.hourly?.time) ? w.hourly.time : []
    const hTemps = Array.isArray(w?.hourly?.temperature_2m) ? w.hourly.temperature_2m : []
    const hPops = Array.isArray(w?.hourly?.precipitation_probability) ? w.hourly.precipitation_probability : []
    const hCodes = Array.isArray(w?.hourly?.weather_code) ? w.hourly.weather_code : []
    let startIdx = hTimes.findIndex((t) => t >= currentTimeStr)
    if (startIdx < 0) startIdx = 0
    const hourly = []
    for (let i = startIdx; i < Math.min(hTimes.length, startIdx + 12); i++) {
      const iso = String(hTimes[i] || '')
      const hr = iso.slice(11, 16) || iso
      const hc = Number(hCodes[i] ?? 0)
      hourly.push({
        time: hr,
        temp: Math.round(Number(hTemps[i] ?? temp)),
        pop: Math.round(Number(hPops[i] ?? 0)),
        code: hc,
        condition: weatherConditionLabel(hc),
      })
    }

    // 7-day forecast
    const dTimes = Array.isArray(w?.daily?.time) ? w.daily.time : []
    const dHighs = Array.isArray(w?.daily?.temperature_2m_max) ? w.daily.temperature_2m_max : []
    const dLows = Array.isArray(w?.daily?.temperature_2m_min) ? w.daily.temperature_2m_min : []
    const dPops = Array.isArray(w?.daily?.precipitation_probability_max) ? w.daily.precipitation_probability_max : []
    const dCodes = Array.isArray(w?.daily?.weather_code) ? w.daily.weather_code : []
    const daily = dTimes.map((dt, idx) => {
      const dc = Number(dCodes[idx] ?? 0)
      const parsed = new Date(`${dt}T12:00:00`)
      const dayLabel =
        idx === 0
          ? 'Today'
          : Number.isNaN(parsed.getTime())
            ? dt
            : parsed.toLocaleDateString('en-US', { weekday: 'short' })
      return {
        date: dt,
        day: dayLabel,
        high: Math.round(Number(dHighs[idx] ?? temp)),
        low: Math.round(Number(dLows[idx] ?? temp)),
        pop: Math.round(Number(dPops[idx] ?? 0)),
        code: dc,
        condition: weatherConditionLabel(dc),
      }
    })

    const payload = {
      ok: true,
      place: hit.name,
      country: hit.country || '',
      timezone: w.timezone || hit.timezone || 'auto',
      temp,
      feelsLike,
      humidity,
      windKmh,
      code,
      condition,
      hourly,
      daily,
    }
    weatherCache.set(key, { ts: now, data: payload })
    return payload
  } catch {
    return cached?.data || { ok: false, place: q }
  }
}

const airQualityCache = new Map()

function aqiLabel(aqi) {
  if (aqi <= 50) return { label: 'Good', color: '#3fd07a' }
  if (aqi <= 100) return { label: 'Moderate', color: '#f2b53a' }
  if (aqi <= 150) return { label: 'Sensitive', color: '#f58a3c' }
  if (aqi <= 200) return { label: 'Unhealthy', color: '#f0504f' }
  if (aqi <= 300) return { label: 'Very Unhealthy', color: '#be82f5' }
  return { label: 'Hazardous', color: '#e0509a' }
}

export async function getAirQualityState(place = 'auto', force = false) {
  const q = await resolvePlaceQuery(place)
  const key = q.toLowerCase()
  const now = Date.now()
  const cached = airQualityCache.get(key)
  if (!force && cached && now - cached.ts < 300000) return cached.data

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`,
      { signal: AbortSignal.timeout(4000) },
    )
    if (!geoRes.ok) throw new Error('geo failed')
    const geo = await geoRes.json()
    const hit = geo?.results?.[0]
    if (!hit) return cached?.data || { ok: false, place: q }

    const aqRes = await fetch(
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${hit.latitude}&longitude=${hit.longitude}&current=us_aqi,european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone&timezone=auto`,
      { signal: AbortSignal.timeout(4500) },
    )
    if (!aqRes.ok) throw new Error('air quality failed')
    const aq = await aqRes.json()
    const cur = aq?.current || {}
    const usAqi = Math.round(Number(cur.us_aqi ?? 0))
    const meta = aqiLabel(usAqi)

    const payload = {
      ok: true,
      place: hit.name,
      country: hit.country || '',
      usAqi,
      euAqi: Math.round(Number(cur.european_aqi ?? 0)),
      status: meta.label,
      color: meta.color,
      pm25: Number(Number(cur.pm2_5 ?? 0).toFixed(1)),
      pm10: Number(Number(cur.pm10 ?? 0).toFixed(1)),
      o3: Math.round(Number(cur.ozone ?? 0)),
      no2: Math.round(Number(cur.nitrogen_dioxide ?? 0)),
      updatedAt: now,
    }
    airQualityCache.set(key, { ts: now, data: payload })
    return payload
  } catch {
    return cached?.data || { ok: false, place: q }
  }
}

const GCAL_SLUGS = {
  IN: 'indian',
  US: 'usa',
  GB: 'uk',
  CA: 'canadian',
  AU: 'australian',
  DE: 'german',
  FR: 'french',
  JP: 'japanese',
  BR: 'brazilian',
  ES: 'spain',
  IT: 'italian',
  NL: 'dutch',
  SG: 'singapore',
  AE: 'uae',
  NZ: 'new_zealand',
  KR: 'south_korea',
  CN: 'china',
  RU: 'russian',
  MX: 'mexican',
  ID: 'indonesian',
  MY: 'malaysia',
  PH: 'philippines',
  PK: 'pakistan',
  BD: 'bangladesh',
}

function parseIcsEvents(ics, year) {
  const out = []
  const prefix = String(year)
  const blocks = ics.split('BEGIN:VEVENT')
  for (let i = 1; i < blocks.length; i++) {
    const b = blocks[i]
    const dt = b.match(/DTSTART(?:;[^:]*)?:(\d{4})(\d{2})(\d{2})/)?.[0]
    const dm = b.match(/DTSTART(?:;[^:]*)?:(\d{4})(\d{2})(\d{2})/)
    const sum = b.match(/SUMMARY(?:;[^:]*)?:([^\r\n]+)/)?.[1]?.replace(/\\,/g, ',').replace(/\\;/g, ';').trim()
    if (!dt || !dm || !sum || dm[1] !== prefix) continue
    out.push({ date: `${dm[1]}-${dm[2]}-${dm[3]}`, name: sum })
  }
  return out
}

export async function getHolidaysState(place = 'auto', year = new Date().getFullYear()) {
  const q = await resolvePlaceQuery(place)
  const yr = Math.max(2000, Math.min(2100, Number(year) || new Date().getFullYear()))
  const key = `${q.toLowerCase()}:${yr}`
  const now = Date.now()
  const cached = holidayCache.get(key)
  if (cached && now - cached.ts < 86_400_000) return cached.data

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`,
      { signal: AbortSignal.timeout(4000) },
    )
    if (!geoRes.ok) throw new Error('geo failed')
    const geo = await geoRes.json()
    const hit = geo?.results?.[0]
    const cc = hit?.country_code ? String(hit.country_code).toUpperCase() : ''
    if (!cc) return cached?.data || { ok: false, place: q, holidays: [] }

    const merged = new Map()

    // 1. Google Calendar public holidays & observances ICS (supports IN, US, GB, etc.)
    const slug = GCAL_SLUGS[cc] || (hit.country ? String(hit.country).toLowerCase().replace(/[^a-z]+/g, '_') : '')
    if (slug) {
      try {
        const gRes = await fetch(
          `https://calendar.google.com/calendar/ical/en.${encodeURIComponent(slug)}%23holiday%40group.v.calendar.google.com/public/basic.ics`,
          { signal: AbortSignal.timeout(5000) },
        )
        if (gRes.ok) {
          const ics = await gRes.text()
          for (const ev of parseIcsEvents(ics, yr)) {
            let title = ev.name
            if (cc === 'IN' && /^Pongal$/i.test(title)) {
              title = 'Makar Sankranti / Uttarayan / Pongal'
            }
            const existing = merged.get(ev.date)
            if (!existing) merged.set(ev.date, title)
            else if (!existing.includes(title)) merged.set(ev.date, `${existing} · ${title}`)
          }
        }
      } catch {}
    }

    // 2. Nager.Date fallback/supplement
    if (merged.size === 0) {
      try {
        const hRes = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${yr}/${encodeURIComponent(cc)}`, {
          signal: AbortSignal.timeout(5000),
        })
        const list = hRes.ok && hRes.status === 200 ? await hRes.json() : []
        if (Array.isArray(list)) {
          for (const h of list) {
            const d = String(h.date || '')
            const n = String(h.name || h.localName || '')
            if (d && n && !merged.has(d)) merged.set(d, n)
          }
        }
      } catch {}
    }

    const holidays = Array.from(merged.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, name]) => ({ date, name }))

    const payload = {
      ok: true,
      place: hit.name || q,
      country: hit.country || '',
      countryCode: cc,
      year: yr,
      holidays,
    }
    holidayCache.set(key, { ts: now, data: payload })
    return payload
  } catch {
    return cached?.data || { ok: false, place: q, holidays: [] }
  }
}

const twitchCache = new Map()

export async function getTwitchChannelInfo(channel = '') {
  const ch = String(channel || '').trim().toLowerCase().replace(/^#/, '')
  if (!ch || !/^[a-z0-9_]{2,30}$/.test(ch)) return { ok: false, live: false, viewers: 0 }
  const now = Date.now()
  const cached = twitchCache.get(ch)
  if (cached && now - cached.ts < 30_000) return cached.data

  try {
    const [vRes, tRes, gRes, uRes, fRes] = await Promise.all([
      fetch(`https://decapi.me/twitch/viewercount/${encodeURIComponent(ch)}`, { signal: AbortSignal.timeout(4000) }),
      fetch(`https://decapi.me/twitch/title/${encodeURIComponent(ch)}`, { signal: AbortSignal.timeout(4000) }),
      fetch(`https://decapi.me/twitch/game/${encodeURIComponent(ch)}`, { signal: AbortSignal.timeout(4000) }),
      fetch(`https://decapi.me/twitch/uptime/${encodeURIComponent(ch)}`, { signal: AbortSignal.timeout(4000) }),
      fetch(`https://decapi.me/twitch/followcount/${encodeURIComponent(ch)}`, { signal: AbortSignal.timeout(4000) }),
    ])
    const vText = vRes.ok ? (await vRes.text()).trim() : ''
    const title = tRes.ok ? (await tRes.text()).trim() : ''
    const game = gRes.ok ? (await gRes.text()).trim() : ''
    const uptime = uRes.ok ? (await uRes.text()).trim() : ''
    const followText = fRes.ok ? (await fRes.text()).trim() : ''
    const num = Number(vText.replace(/,/g, ''))
    const followersNum = Number(followText.replace(/,/g, ''))
    const live = vRes.ok && vText.length > 0 && Number.isFinite(num) && !/offline/i.test(vText)
    const payload = {
      ok: true,
      channel: ch,
      live,
      viewers: live ? num : 0,
      followers: Number.isFinite(followersNum) ? followersNum : 0,
      uptime: live && !/offline|error/i.test(uptime) ? uptime : '',
      title: /offline|error/i.test(title) ? '' : title,
      game: /offline|error/i.test(game) ? '' : game,
    }
    twitchCache.set(ch, { ts: now, data: payload })
    return payload
  } catch {
    return cached?.data || { ok: false, channel: ch, live: false, viewers: 0 }
  }
}

function parseLrc(lrc) {
  if (!lrc || typeof lrc !== 'string') return []
  const out = []
  for (const rawLine of lrc.split(/\r?\n/)) {
    const match = rawLine.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/)
    if (!match) continue
    const time = Number(match[1]) * 60 + Number(match[2]) + Number((match[3] || '0').padEnd(3, '0').slice(0, 3)) / 1000
    const text = match[4].trim()
    if (text) out.push({ time, text })
  }
  return out
}

export async function fetchTrackMetadata(artist, title, album, duration) {
  const key = `${artist}::${title}`.toLowerCase()
  if (metaCache.has(key)) return metaCache.get(key)

  const result = { coverUrl: null, syncedLyrics: [], lyrics: [] }
  try {
    const params = new URLSearchParams({ artist_name: artist || '', track_name: title || '' })
    if (album) params.set('album_name', album)
    if (duration > 0) params.set('duration', String(Math.round(duration)))

    let lrcData = null
    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers: { 'User-Agent': 'TACTILE/1.0' },
      signal: AbortSignal.timeout(4000),
    })
    if (res.ok) lrcData = await res.json()
    else {
      const searchRes = await fetch(
        `https://lrclib.net/api/search?q=${encodeURIComponent(`${artist} ${title}`.trim())}`,
        { headers: { 'User-Agent': 'TACTILE/1.0' }, signal: AbortSignal.timeout(4000) },
      )
      if (searchRes.ok) {
        const list = await searchRes.json()
        if (Array.isArray(list) && list.length > 0) lrcData = list.find((item) => item.syncedLyrics) || list[0]
      }
    }

    if (lrcData) {
      if (lrcData.syncedLyrics) {
        result.syncedLyrics = parseLrc(lrcData.syncedLyrics)
        result.lyrics = result.syncedLyrics.map((l) => l.text)
      } else if (lrcData.plainLyrics) {
        result.lyrics = lrcData.plainLyrics.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
      }
    }
  } catch {}

  try {
    const q = encodeURIComponent(`${artist} ${title}`.trim())
    const itunesRes = await fetch(`https://itunes.apple.com/search?term=${q}&entity=song&limit=1`, {
      signal: AbortSignal.timeout(3500),
    })
    if (itunesRes.ok) {
      const json = await itunesRes.json()
      const art = json?.results?.[0]?.artworkUrl100
      if (art) result.coverUrl = art.replace(/100x100bb\.(jpg|png)/i, '600x600bb.$1')
    }
  } catch {}

  metaCache.set(key, result)
  return result
}

const NEWS_FEEDS = [
  { name: 'BBC News', category: 'World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { name: 'The Guardian', category: 'World', url: 'https://www.theguardian.com/world/rss' },
  { name: 'NPR News', category: 'World', url: 'https://feeds.npr.org/1001/rss.xml' },
  { name: 'Al Jazeera', category: 'World', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
  { name: 'TechCrunch', category: 'Tech', url: 'https://techcrunch.com/feed/' },
  { name: 'The Verge', category: 'Tech', url: 'https://www.theverge.com/rss/index.xml' },
  { name: 'Ars Technica', category: 'Tech', url: 'https://feeds.arstechnica.com/arstechnica/index' },
  { name: 'Engadget', category: 'Tech', url: 'https://www.engadget.com/rss.xml' },
  { name: 'Hacker News', category: 'Tech', url: 'https://hnrss.org/frontpage' },
  { name: 'BBC Business', category: 'Business', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
  { name: 'CNBC', category: 'Business', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114' },
  { name: 'NASA', category: 'Science', url: 'https://www.nasa.gov/rss/dyn/breaking_news.rss' },
  { name: 'ScienceDaily', category: 'Science', url: 'https://www.sciencedaily.com/rss/top/science.xml' },
]

function decodeEntities(s = '') {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16)
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ''
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10)
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ''
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&hellip;/g, '…')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

let newsRefreshing = null

export async function getNewsState(force = false) {
  const age = Date.now() - newsCache.ts
  if (!force && newsCache.data && age < 120_000) {
    return newsCache.data
  }

  const parseFeed = async (feed) => {
    try {
      const r = await fetch(feed.url, { headers: { 'User-Agent': 'TACTILE-News/2.0' }, signal: AbortSignal.timeout(2500) })
      if (!r.ok) return []
      const xml = await r.text()
      const items = []
      const itemMatches = xml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi) || []
      const now = Date.now()
      for (const block of itemMatches.slice(0, 12)) {
        const titleM = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
        const linkM = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i) || block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)
        const descM = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i) || block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i)
        const dateM =
          block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) ||
          block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i) ||
          block.match(/<published[^>]*>([\s\S]*?)<\/published>/i) ||
          block.match(/<dc:date[^>]*>([\s\S]*?)<\/dc:date>/i)
        const title = decodeEntities(titleM?.[1] || '')
        const link = decodeEntities(linkM?.[1] || '')
        const summary = decodeEntities(descM?.[1] || '').slice(0, 240)
        const parsedTs = dateM?.[1] ? Date.parse(decodeEntities(dateM[1])) : NaN
        const ts = Number.isFinite(parsedTs) ? Math.min(now, parsedTs) : now - 3_600_000
        if (title && /^https?:\/\//i.test(link)) {
          items.push({ id: `${feed.name}:${link}`, title, url: link, summary, source: feed.name, category: feed.category, publishedAt: ts })
        }
      }
      return items
    } catch {
      return []
    }
  }

  const runFetch = async () => {
    const results = await Promise.all(NEWS_FEEDS.map(parseFeed))
    const seen = new Set()
    const stories = []
    for (const item of results.flat().sort((a, b) => b.publishedAt - a.publishedAt)) {
      const key = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48)
      if (!key || seen.has(key)) continue
      seen.add(key)
      stories.push(item)
      if (stories.length >= 100) break
    }
    const payload = { stories, updatedAt: Date.now() }
    if (stories.length > 0) newsCache = { ts: Date.now(), data: payload }
    return payload
  }

  if (!force && newsCache.data) {
    if (!newsRefreshing) {
      newsRefreshing = runFetch().finally(() => {
        newsRefreshing = null
      })
    }
    return newsCache.data
  }

  return runFetch()
}

export async function renderNewsEmbedHtml(targetUrl) {
  const r = await fetch(targetUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(8000),
  })
  const rawHtml = await r.text()
  const esc = (s = '') => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  const ogTitle = rawHtml.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]
    || rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ''
  const ogImage = rawHtml.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] || ''
  const ogDesc = rawHtml.match(/<meta[^>]+(?:property=["']og:description["']|name=["']description["'])[^>]+content=["']([^"']+)["']/i)?.[1] || ''

  const bodyHtml = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ')

  const scope = bodyHtml.match(/<article\b[\s\S]*?<\/article>/i)?.[0] || bodyHtml.match(/<main\b[\s\S]*?<\/main>/i)?.[0] || bodyHtml
  const blocks = scope.match(/<(h1|h2|h3|p|blockquote|li|img)\b[^>]*?(?:\/>|>[\s\S]*?<\/\1>)/gi) || []
  const renderedBlocks = []
  const seenText = new Set()
  const baseOrigin = (() => {
    try { return new URL(r.url || targetUrl).origin } catch { return '' }
  })()

  for (const b of blocks) {
    const tag = b.match(/^<([a-z0-9]+)/i)?.[1]?.toLowerCase() || 'p'
    if (tag === 'img') {
      const rawSrc = b.match(/\bdata-src=["']([^"']+)["']/i)?.[1] || b.match(/\bsrc=["']([^"']+)["']/i)?.[1] || ''
      if (!rawSrc || rawSrc.startsWith('data:') || /pixel|tracker|logo|icon|avatar|badge|1x1/i.test(rawSrc)) continue
      const absSrc = rawSrc.startsWith('http') ? rawSrc : rawSrc.startsWith('//') ? `https:${rawSrc}` : rawSrc.startsWith('/') ? `${baseOrigin}${rawSrc}` : ''
      if (absSrc && absSrc !== ogImage && !seenText.has(absSrc)) {
        seenText.add(absSrc)
        renderedBlocks.push(`<img class="inline-img" src="${esc(absSrc)}" alt="" loading="lazy" />`)
      }
      continue
    }
    const txt = decodeEntities(b)
    if (txt.length < (tag === 'p' ? 35 : 12)) continue
    if (/cookie|consent|subscribe|sign in|sign up|privacy policy|terms of service|advertisement|all rights reserved/i.test(txt)) continue
    if (seenText.has(txt)) continue
    seenText.add(txt)
    if (tag === 'h1' || tag === 'h2') renderedBlocks.push(`<h2>${esc(txt)}</h2>`)
    else if (tag === 'h3') renderedBlocks.push(`<h3>${esc(txt)}</h3>`)
    else if (tag === 'blockquote') renderedBlocks.push(`<blockquote>${esc(txt)}</blockquote>`)
    else if (tag === 'li') renderedBlocks.push(`<li>${esc(txt)}</li>`)
    else renderedBlocks.push(`<p>${esc(txt)}</p>`)
    if (renderedBlocks.length >= 55) break
  }

  const contentHtml = renderedBlocks.length > 0
    ? renderedBlocks.join('\n')
    : ogDesc
      ? `<p>${esc(decodeEntities(ogDesc))}</p>`
      : '<p style="opacity:0.6">Preview unavailable for this site.</p>'

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #14151a; color: #eceef2; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.65; }
    main { max-width: 720px; margin: 0 auto; padding: 22px 22px 48px; }
    img.hero, img.inline-img { width: 100%; max-height: 320px; object-fit: cover; border-radius: 14px; margin: 0 0 18px; display: block; background: #1e2028; }
    img.inline-img { max-height: 260px; margin: 16px 0; }
    h1 { font-size: 24px; line-height: 1.25; margin: 0 0 14px; color: #fff; font-weight: 800; }
    h2 { font-size: 19px; line-height: 1.3; margin: 22px 0 10px; color: #ff884d; font-weight: 700; }
    h3 { font-size: 17px; line-height: 1.35; margin: 18px 0 8px; color: #fff; font-weight: 700; }
    p { font-size: 16px; margin: 0 0 14px; color: rgba(255,255,255,0.86); }
    li { font-size: 15px; margin: 0 0 8px 18px; color: rgba(255,255,255,0.82); }
    blockquote { margin: 16px 0; padding: 10px 16px; border-left: 3px solid #ff884d; background: rgba(255,255,255,0.04); border-radius: 0 10px 10px 0; color: rgba(255,255,255,0.8); }
  </style>
</head>
<body>
  <main>
    ${ogImage ? `<img class="hero" src="${esc(ogImage)}" alt="" />` : ''}
    ${ogTitle ? `<h1>${esc(decodeEntities(ogTitle))}</h1>` : ''}
    ${contentHtml}
  </main>
</body>
</html>`
}
