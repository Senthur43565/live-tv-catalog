#!/usr/bin/env node
/**
 * Zero-dependency Node 20+ script that merges:
 *   1. famelack/famelack-data (MIT-licensed curated TV JSON + category index + official YouTube embeds)
 *   2. iptv-org/api (channels.json + feeds.json + streams.json)
 *
 * Outputs a compact merged catalog (v3):
 *   - Direct HTTPS & HTTP streams (HTTPS sorted first as primary, HTTP as fallback / HTTP-only channels)
 *   - Official YouTube-only live embeds from famelack-data (played inside isolated WebView)
 *   - Official channel logos (`img`) from iptv-org/api/logos.json (HTTPS raster PNG/WEBP/JPG preferred)
 *   - Deduplicated per country (`cc::url`) so diaspora streams don't erase home-country listings (e.g. StarVijay.in)
 *   - Backfilled categories from famelack category feeds + iptv-org categories
 *   - No NSFW entries
 *
 * Usage: node scripts/build_live_tv_catalog.mjs [outputDir]
 */
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = process.argv[2] || "out";
const FAMELACK_BASE = "https://raw.githubusercontent.com/famelack/famelack-data/main/tv";
const IPTV_ORG_BASE = "https://iptv-org.github.io/api";
const YT_HINTS = ["youtube.com", "youtu.be", "youtube-nocookie.com"];

const FAMELACK_CATEGORIES = [
  "animation", "business", "classic", "comedy", "cooking", "culture",
  "documentary", "education", "entertainment", "family", "general", "kids",
  "lifestyle", "movies", "music", "news", "outdoor", "public", "relax",
  "science", "series", "sports", "travel", "weather",
];

function isYouTubeUrl(raw) {
  if (typeof raw !== "string") return false;
  const lower = raw.trim().toLowerCase();
  return YT_HINTS.some((h) => lower.includes(h));
}

function isDirectStream(raw) {
  if (typeof raw !== "string") return false;
  const u = raw.trim();
  const lower = u.toLowerCase();
  if (!lower.startsWith("https://") && !lower.startsWith("http://")) return false;
  return !isYouTubeUrl(u);
}

function extractFirstYouTubeUrl(candidates) {
  for (const raw of candidates) {
    if (typeof raw !== "string") continue;
    const u = raw.trim();
    const lower = u.toLowerCase();
    if ((lower.startsWith("https://") || lower.startsWith("http://")) && isYouTubeUrl(u)) {
      return u;
    }
  }
  return null;
}

function normalizeKey(countryCode, name) {
  const cc = (countryCode || "").trim().toUpperCase();
  const cleanName = (name || "")
    .toLowerCase()
    .replace(/\b(hd|sd|fhd|uhd|4k|tv|channel|live)\b/g, " ")
    .replace(/[^a-z0-9\u0B80-\u0BFF\u0C00-\u0C7F\u0900-\u097F]+/g, "")
    .trim();
  if (!cleanName) return "";
  return `${cc}::${cleanName}`;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "InsiderFlexLiveTvCatalogBuilder/2.0",
      "Accept": "application/json",
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json();
}

function dedupeAndSortStreams(streams) {
  const seen = new Set();
  const out = [];
  for (const s of streams) {
    if (!s || !isDirectStream(s.url)) continue;
    const url = s.url.trim();
    if (seen.has(url)) continue;
    seen.add(url);
    const entry = { u: url };
    if (s.userAgent && s.userAgent.trim()) entry.ua = s.userAgent.trim();
    if (s.referrer && s.referrer.trim()) entry.r = s.referrer.trim();
    out.push(entry);
  }
  // Always prefer HTTPS over HTTP when a channel has both
  out.sort((a, b) => {
    const aHttps = a.u.toLowerCase().startsWith("https://") ? 0 : 1;
    const bHttps = b.u.toLowerCase().startsWith("https://") ? 0 : 1;
    return aHttps - bHttps;
  });
  return out;
}

async function loadFamelackCategoryMap() {
  const map = new Map();
  const results = await Promise.allSettled(
    FAMELACK_CATEGORIES.map(async (cat) => {
      const items = await fetchJson(`${FAMELACK_BASE}/categories/${cat}.json`);
      return { cat, items };
    })
  );
  for (const res of results) {
    if (res.status !== "fulfilled" || !Array.isArray(res.value.items)) continue;
    const { cat, items } = res.value;
    for (const item of items) {
      const id = (item?.nanoid || "").trim();
      if (id && !map.has(id)) {
        map.set(id, cat);
      }
    }
  }
  return map;
}

function scoreLogo(logo) {
  if (!logo || typeof logo.url !== "string") return -1;
  const url = logo.url.trim();
  if (!url.toLowerCase().startsWith("https://")) return -1;
  if (logo.in_use === false) return -1;
  const fmt = (logo.format || "").toUpperCase();
  const ext = url.split("?")[0].toLowerCase();
  // Prefer raster formats that Android Coil decodes natively without an SVG dependency
  let score = 0;
  if (fmt === "PNG" || ext.endsWith(".png")) score += 40;
  else if (fmt === "WEBP" || ext.endsWith(".webp")) score += 35;
  else if (fmt === "JPEG" || fmt === "JPG" || ext.endsWith(".jpg") || ext.endsWith(".jpeg")) score += 30;
  else return -1;

  if (!logo.feed) score += 20;
  const tags = Array.isArray(logo.tags) ? logo.tags.map((t) => String(t).toLowerCase()) : [];
  if (tags.includes("white")) score -= 8; // white-only logos are hard to read on light surfaces
  if (tags.includes("horizontal")) score -= 2;

  const w = Number(logo.width) || 0;
  if (w >= 100 && w <= 600) score += 10;
  else if (w > 600 && w <= 1200) score += 6;
  else if (w > 0 && w < 64) score -= 5;
  return score;
}

function buildLogoIndex(iptvLogos, iptvChannels) {
  const bestById = new Map();
  for (const logo of iptvLogos) {
    if (!logo || !logo.channel) continue;
    const score = scoreLogo(logo);
    if (score < 0) continue;
    const prev = bestById.get(logo.channel);
    if (!prev || score > prev.score) {
      bestById.set(logo.channel, { url: logo.url.trim(), score });
    }
  }
  const logoByIptvId = new Map();
  for (const [id, entry] of bestById.entries()) {
    logoByIptvId.set(id, entry.url);
  }
  const logoByKey = new Map();
  for (const ch of iptvChannels) {
    if (!ch || ch.is_nsfw || !ch.id || !ch.name) continue;
    const logoUrl = logoByIptvId.get(ch.id);
    if (!logoUrl) continue;
    const key = normalizeKey(ch.country, ch.name);
    if (key && !logoByKey.has(key)) {
      logoByKey.set(key, logoUrl);
    }
  }
  return { logoByIptvId, logoByKey };
}

async function main() {
  console.log("Fetching famelack-data + iptv-org datasets...");
  const [
    famelackAll,
    famelackCountries,
    famelackLanguages,
    famelackCatMap,
    iptvChannels,
    iptvFeeds,
    iptvStreams,
    iptvLogos,
  ] = await Promise.all([
    fetchJson(`${FAMELACK_BASE}/categories/all.json`),
    fetchJson(`${FAMELACK_BASE}/countries_metadata.json`),
    fetchJson(`${FAMELACK_BASE}/languages_metadata.json`),
    loadFamelackCategoryMap(),
    fetchJson(`${IPTV_ORG_BASE}/channels.json`),
    fetchJson(`${IPTV_ORG_BASE}/feeds.json`),
    fetchJson(`${IPTV_ORG_BASE}/streams.json`),
    fetchJson(`${IPTV_ORG_BASE}/logos.json`).catch((err) => {
      console.warn("Could not fetch iptv-org logos.json:", err.message);
      return [];
    }),
  ]);

  const { logoByIptvId, logoByKey } = buildLogoIndex(Array.isArray(iptvLogos) ? iptvLogos : [], iptvChannels);

  // Index iptv-org feeds -> channel languages
  const langsByIptvId = new Map();
  for (const feed of iptvFeeds) {
    if (!feed || !feed.channel || !Array.isArray(feed.languages)) continue;
    let set = langsByIptvId.get(feed.channel);
    if (!set) {
      set = new Set();
      langsByIptvId.set(feed.channel, set);
    }
    for (const l of feed.languages) {
      if (typeof l === "string" && l.trim() && l.trim().toLowerCase() !== "zxx") {
        set.add(l.trim().toLowerCase());
      }
    }
  }

  // Index iptv-org streams -> channel direct HTTPS & HTTP streams
  const streamsByIptvId = new Map();
  for (const st of iptvStreams) {
    if (!st || !st.channel || !isDirectStream(st.url)) continue;
    let list = streamsByIptvId.get(st.channel);
    if (!list) {
      list = [];
      streamsByIptvId.set(st.channel, list);
    }
    list.push({
      url: st.url.trim(),
      userAgent: st.user_agent || null,
      referrer: st.referrer || null,
    });
  }

  // Track merged channels by key and country-scoped stream URL for deduplication
  const merged = [];
  const indexByKey = new Map();
  const indexByCountryUrl = new Map();
  const seenIds = new Set();

  function upsertChannel(ch) {
    const cleanStreams = dedupeAndSortStreams(ch.streams);
    const ytUrl = ch.youtubeUrl && isYouTubeUrl(ch.youtubeUrl) ? ch.youtubeUrl.trim() : null;
    if (cleanStreams.length === 0 && !ytUrl) return;

    const cc = (ch.countryCode || "").trim().toUpperCase();
    const key = normalizeKey(cc, ch.name);
    let existingIdx = key && indexByKey.has(key) ? indexByKey.get(key) : -1;
    if (existingIdx === -1) {
      for (const s of cleanStreams) {
        const scopedKey = `${cc}::${s.u}`;
        if (indexByCountryUrl.has(scopedKey)) {
          existingIdx = indexByCountryUrl.get(scopedKey);
          break;
        }
      }
    }

    if (existingIdx >= 0) {
      const target = merged[existingIdx];
      const combinedUrls = new Set(target.s.map((x) => x.u));
      let added = false;
      for (const s of cleanStreams) {
        if (!combinedUrls.has(s.u)) {
          target.s.push(s);
          combinedUrls.add(s.u);
          indexByCountryUrl.set(`${cc}::${s.u}`, existingIdx);
          added = true;
        }
      }
      if (added) {
        target.s.sort((a, b) => {
          const aHttps = a.u.toLowerCase().startsWith("https://") ? 0 : 1;
          const bHttps = b.u.toLowerCase().startsWith("https://") ? 0 : 1;
          return aHttps - bHttps;
        });
      }
      const langSet = new Set(target.l);
      for (const l of ch.languages) {
        if (l && l !== "zxx") langSet.add(l);
      }
      target.l = [...langSet];
      if (!target.cat && ch.category) target.cat = ch.category;
      if (!target.yt && ytUrl) target.yt = ytUrl;
      if (!target.img && ch.logoUrl) target.img = ch.logoUrl;
      return;
    }

    let id = ch.id;
    if (!id || seenIds.has(id)) {
      id = `${cc || "GL"}_${merged.length}`;
    }
    seenIds.add(id);

    const idx = merged.length;
    const entry = {
      i: id,
      n: ch.name.trim(),
      c: cc,
      l: [...new Set((ch.languages || []).map((x) => x.toLowerCase()).filter((x) => x && x !== "zxx"))],
      s: cleanStreams,
    };
    if (ch.isGeoBlocked) entry.g = true;
    if (ch.category) entry.cat = ch.category;
    if (ytUrl) entry.yt = ytUrl;
    if (ch.logoUrl) entry.img = ch.logoUrl;

    merged.push(entry);
    if (key) indexByKey.set(key, idx);
    for (const s of cleanStreams) indexByCountryUrl.set(`${cc}::${s.u}`, idx);
  }

  // 1. Insert curated famelack channels first (preferred stream order + official YouTube embeds)
  for (const dto of famelackAll) {
    if (!dto || !dto.name) continue;
    const rawStreams = [
      ...(dto.sources?.streams || []),
      ...(dto.stream_urls || []),
    ];
    const rawYt = [
      ...(dto.sources?.youtube || []),
      ...(dto.youtube_urls || []),
      ...rawStreams.filter(isYouTubeUrl),
    ];
    const id = (dto.nanoid || "").trim();
    const famKey = normalizeKey(dto.country, dto.name);
    upsertChannel({
      id,
      name: dto.name,
      countryCode: dto.country,
      languages: Array.isArray(dto.languages) ? dto.languages : [],
      streams: rawStreams.map((url) => ({ url })),
      youtubeUrl: extractFirstYouTubeUrl(rawYt),
      isGeoBlocked: Boolean(dto.isGeoBlocked),
      category: famelackCatMap.get(id) || "",
      logoUrl: famKey ? logoByKey.get(famKey) || null : null,
    });
  }
  const afterFamelack = merged.length;

  // 2. Merge additional iptv-org channels & backup streams (with feeds.json language codes & logos!)
  for (const ch of iptvChannels) {
    if (!ch || ch.is_nsfw || !ch.id || !ch.name) continue;
    const chStreams = streamsByIptvId.get(ch.id);
    if (!chStreams || chStreams.length === 0) continue;
    const feedLangs = langsByIptvId.get(ch.id);
    const chKey = normalizeKey(ch.country, ch.name);
    upsertChannel({
      id: `iptv_${ch.id}`,
      name: ch.name,
      countryCode: ch.country,
      languages: feedLangs ? [...feedLangs] : [],
      streams: chStreams,
      youtubeUrl: null,
      isGeoBlocked: false,
      category: Array.isArray(ch.categories) && ch.categories.length > 0 ? ch.categories[0].toLowerCase() : "",
      logoUrl: logoByIptvId.get(ch.id) || (chKey ? logoByKey.get(chKey) || null : null),
    });
  }

  merged.sort((a, b) => a.n.toLowerCase().localeCompare(b.n.toLowerCase()));

  // Recompute accurate country & language counts across the merged dataset
  const countryCounts = new Map();
  const langCounts = new Map();
  let httpOnlyCount = 0;
  let ytOnlyCount = 0;
  let emptyCatCount = 0;
  let withLogoCount = 0;
  for (const ch of merged) {
    if (ch.c) countryCounts.set(ch.c, (countryCounts.get(ch.c) || 0) + 1);
    for (const l of ch.l) {
      langCounts.set(l, (langCounts.get(l) || 0) + 1);
    }
    if (ch.s.length === 0 && ch.yt) ytOnlyCount++;
    else if (ch.s.length > 0 && ch.s.every((x) => x.u.toLowerCase().startsWith("http://"))) httpOnlyCount++;
    if (!ch.cat) emptyCatCount++;
    if (ch.img) withLogoCount++;
  }

  const countries = {};
  for (const [code, count] of countryCounts.entries()) {
    const meta = famelackCountries[code] || famelackCountries[code.toUpperCase()] || {};
    countries[code] = {
      name: meta.country || code,
      capital: meta.capital || "",
      count,
    };
  }

  const languages = {};
  for (const [code, count] of langCounts.entries()) {
    const meta = famelackLanguages[code] || {};
    languages[code] = {
      name: meta.name || code.toUpperCase(),
      nativeName: meta.nativeName || null,
      count,
    };
  }

  const bundle = {
    v: 3,
    updatedAt: new Date().toISOString(),
    total: merged.length,
    countries,
    languages,
    channels: merged,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outFile = path.join(OUT_DIR, "catalog_merged.json");
  fs.writeFileSync(outFile, JSON.stringify(bundle));

  const sizeBytes = fs.statSync(outFile).size;
  const tamCount = langCounts.get("tam") || 0;
  const telCount = langCounts.get("tel") || 0;
  const hinCount = langCounts.get("hin") || 0;
  const malCount = langCounts.get("mal") || 0;
  const kanCount = langCounts.get("kan") || 0;

  const summary = {
    version: 3,
    updatedAt: bundle.updatedAt,
    fromFamelack: afterFamelack,
    totalMerged: merged.length,
    addedFromIptvOrg: merged.length - afterFamelack,
    channelsWithLogo: withLogoCount,
    httpOnlyChannels: httpOnlyCount,
    youtubeOnlyChannels: ytOnlyCount,
    uncategorizedChannels: emptyCatCount,
    countriesCount: countryCounts.size,
    languagesCount: langCounts.size,
    bytes: sizeBytes,
    sampleLangs: { tam: tamCount, tel: telCount, hin: hinCount, mal: malCount, kan: kanCount },
  };
  fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2));
  console.log("Done:", JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error("Failed to build merged Live TV catalog:", err);
  process.exit(1);
});
