#!/usr/bin/env node
/**
 * Zero-dependency Node 20+ script that merges:
 *   1. famelack/famelack-data (MIT-licensed curated TV JSON)
 *   2. iptv-org/api (channels.json + feeds.json + streams.json)
 *
 * Outputs a compact merged catalog (HTTPS direct streams only, no YouTube URLs,
 * no NSFW entries, deduplicated with backup stream URLs and custom HTTP headers).
 *
 * Usage: node scripts/build_live_tv_catalog.mjs [outputDir]
 */
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = process.argv[2] || "out";
const FAMELACK_BASE = "https://raw.githubusercontent.com/famelack/famelack-data/main/tv";
const IPTV_ORG_BASE = "https://iptv-org.github.io/api";
const YT_HINTS = ["youtube.com", "youtu.be", "youtube-nocookie.com"];

function isDirectHttps(raw) {
  if (typeof raw !== "string") return false;
  const u = raw.trim();
  if (!u.toLowerCase().startsWith("https://")) return false;
  const lower = u.toLowerCase();
  return !YT_HINTS.some((h) => lower.includes(h));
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
      "User-Agent": "InsiderFlexLiveTvCatalogBuilder/1.0",
      "Accept": "application/json",
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json();
}

function dedupeStreams(streams) {
  const seen = new Set();
  const out = [];
  for (const s of streams) {
    if (!s || !isDirectHttps(s.url)) continue;
    const url = s.url.trim();
    if (seen.has(url)) continue;
    seen.add(url);
    const entry = { u: url };
    if (s.userAgent && s.userAgent.trim()) entry.ua = s.userAgent.trim();
    if (s.referrer && s.referrer.trim()) entry.r = s.referrer.trim();
    out.push(entry);
  }
  return out;
}

async function main() {
  console.log("Fetching famelack-data + iptv-org datasets...");
  const [
    famelackAll,
    famelackCountries,
    famelackLanguages,
    iptvChannels,
    iptvFeeds,
    iptvStreams,
  ] = await Promise.all([
    fetchJson(`${FAMELACK_BASE}/categories/all.json`),
    fetchJson(`${FAMELACK_BASE}/countries_metadata.json`),
    fetchJson(`${FAMELACK_BASE}/languages_metadata.json`),
    fetchJson(`${IPTV_ORG_BASE}/channels.json`),
    fetchJson(`${IPTV_ORG_BASE}/feeds.json`),
    fetchJson(`${IPTV_ORG_BASE}/streams.json`),
  ]);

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

  // Index iptv-org streams -> channel direct HTTPS streams
  const streamsByIptvId = new Map();
  for (const st of iptvStreams) {
    if (!st || !st.channel || !isDirectHttps(st.url)) continue;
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

  // Track merged channels by key and stream URL for deduplication
  const merged = [];
  const indexByKey = new Map();
  const indexByUrl = new Map();
  const seenIds = new Set();

  function upsertChannel(ch) {
    const cleanStreams = dedupeStreams(ch.streams);
    if (cleanStreams.length === 0) return;

    const cc = (ch.countryCode || "").trim().toUpperCase();
    const key = normalizeKey(cc, ch.name);
    let existingIdx = key && indexByKey.has(key) ? indexByKey.get(key) : -1;
    if (existingIdx === -1) {
      for (const s of cleanStreams) {
        if (indexByUrl.has(s.u)) {
          existingIdx = indexByUrl.get(s.u);
          break;
        }
      }
    }

    if (existingIdx >= 0) {
      const target = merged[existingIdx];
      const combinedUrls = new Set(target.s.map((x) => x.u));
      for (const s of cleanStreams) {
        if (!combinedUrls.has(s.u)) {
          target.s.push(s);
          combinedUrls.add(s.u);
          indexByUrl.set(s.u, existingIdx);
        }
      }
      const langSet = new Set(target.l);
      for (const l of ch.languages) {
        if (l && l !== "zxx") langSet.add(l);
      }
      target.l = [...langSet];
      if (!target.cat && ch.category) target.cat = ch.category;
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

    merged.push(entry);
    if (key) indexByKey.set(key, idx);
    for (const s of cleanStreams) indexByUrl.set(s.u, idx);
  }

  // 1. Insert curated famelack channels first (preferred stream order)
  for (const dto of famelackAll) {
    if (!dto || !dto.name) continue;
    const rawUrls = [
      ...(dto.sources?.streams || []),
      ...(dto.stream_urls || []),
    ];
    upsertChannel({
      id: (dto.nanoid || "").trim(),
      name: dto.name,
      countryCode: dto.country,
      languages: Array.isArray(dto.languages) ? dto.languages : [],
      streams: rawUrls.map((url) => ({ url })),
      isGeoBlocked: Boolean(dto.isGeoBlocked),
      category: "",
    });
  }
  const afterFamelack = merged.length;

  // 2. Merge additional iptv-org channels & backup streams (with feeds.json language codes!)
  for (const ch of iptvChannels) {
    if (!ch || ch.is_nsfw || !ch.id || !ch.name) continue;
    const chStreams = streamsByIptvId.get(ch.id);
    if (!chStreams || chStreams.length === 0) continue;
    const feedLangs = langsByIptvId.get(ch.id);
    upsertChannel({
      id: `iptv_${ch.id}`,
      name: ch.name,
      countryCode: ch.country,
      languages: feedLangs ? [...feedLangs] : [],
      streams: chStreams,
      isGeoBlocked: false,
      category: Array.isArray(ch.categories) && ch.categories.length > 0 ? ch.categories[0].toLowerCase() : "",
    });
  }

  merged.sort((a, b) => a.n.toLowerCase().localeCompare(b.n.toLowerCase()));

  // Recompute accurate country & language counts across the merged dataset
  const countryCounts = new Map();
  const langCounts = new Map();
  for (const ch of merged) {
    if (ch.c) countryCounts.set(ch.c, (countryCounts.get(ch.c) || 0) + 1);
    for (const l of ch.l) {
      langCounts.set(l, (langCounts.get(l) || 0) + 1);
    }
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
    v: 1,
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
    updatedAt: bundle.updatedAt,
    fromFamelack: afterFamelack,
    totalMerged: merged.length,
    addedFromIptvOrg: merged.length - afterFamelack,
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
