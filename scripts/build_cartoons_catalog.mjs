import fs from 'node:fs/promises';
import path from 'node:path';

const outDir = process.argv[2] || 'live-tv-out';

/**
 * Verified public-domain classic cartoon MP4s hosted on Internet Archive (all HTTPS, direct MP4).
 * Zero copyrighted/scraped streams.
 */
const CLASSIC_CARTOONS = [
  {
    i: 'vb_tj_jolly_fish_1932',
    t: 'Tom & Jerry: Jolly Fish',
    s: 'Van Beuren Tom & Jerry',
    y: 1932,
    d: 310,
    l: 'eng',
    u: 'https://archive.org/download/Jolly_Fish_1932/Tom_and_Jerry_Jolly_Fish_1932_512kb.mp4',
    th: 'https://archive.org/services/img/Jolly_Fish_1932'
  },
  {
    i: 'vb_tj_barnyard_bunk_1932',
    t: 'Tom & Jerry: Barnyard Bunk',
    s: 'Van Beuren Tom & Jerry',
    y: 1932,
    d: 340,
    l: 'eng',
    u: 'https://archive.org/download/Barnyard_Bunk_1932/Tom_and_Jerry_Barnyard_Bunk_1932_512kb.mp4',
    th: 'https://archive.org/services/img/Barnyard_Bunk_1932'
  },
  {
    i: 'popeye_for_president_1956',
    t: 'Popeye for President',
    s: 'Popeye',
    y: 1956,
    d: 370,
    l: 'eng',
    u: 'https://archive.org/download/Popeye_forPresident/Popeye_forPresident_512kb.mp4',
    th: 'https://archive.org/services/img/Popeye_forPresident'
  },
  {
    i: 'popeye_shuteye_1952',
    t: 'Shuteye Popeye',
    s: 'Popeye',
    y: 1952,
    d: 382,
    l: 'eng',
    u: 'https://archive.org/download/popeye_shuteye_popeye/popeye_shuteye_popeye_512kb.mp4',
    th: 'https://archive.org/services/img/popeye_shuteye_popeye'
  },
  {
    i: 'superman_1941',
    t: 'Superman (The Mad Scientist)',
    s: 'Superman',
    y: 1941,
    d: 621,
    l: 'eng',
    u: 'https://archive.org/download/superman_1941/superman_1941_512kb.mp4',
    th: 'https://archive.org/services/img/superman_1941'
  },
  {
    i: 'superman_mechanical_monsters_1941',
    t: 'Superman: The Mechanical Monsters',
    s: 'Superman',
    y: 1941,
    d: 615,
    l: 'eng',
    u: 'https://archive.org/download/superman_the_mechanical_monsters/superman_the_mechanical_monsters_512kb.mp4',
    th: 'https://archive.org/services/img/superman_the_mechanical_monsters'
  },
  {
    i: 'woody_pantry_panic_1941',
    t: 'Woody Woodpecker: Pantry Panic',
    s: 'Woody Woodpecker',
    y: 1941,
    d: 412,
    l: 'eng',
    u: 'https://archive.org/download/woody_woodpecker_pantry_panic/woody_woodpecker_pantry_panic_512kb.mp4',
    th: 'https://archive.org/services/img/woody_woodpecker_pantry_panic'
  },
  {
    i: 'betty_boop_more_pep_1936',
    t: 'Betty Boop: More Pep',
    s: 'Betty Boop',
    y: 1936,
    d: 335,
    l: 'eng',
    u: 'https://archive.org/download/BettyBoopCartoons/Betty_Boop_More_Pep_1936_512kb.mp4',
    th: 'https://archive.org/services/img/BettyBoopCartoons'
  },
  {
    i: 'betty_boop_snow_white_1933',
    t: 'Betty Boop: Snow White',
    s: 'Betty Boop',
    y: 1933,
    d: 424,
    l: 'eng',
    u: 'https://archive.org/download/bb_snow_white/bb_snow_white_512kb.mp4',
    th: 'https://archive.org/services/img/bb_snow_white'
  },
  {
    i: 'felix_golden_egg_1936',
    t: 'Felix the Cat: The Golden Egg',
    s: 'Felix the Cat',
    y: 1936,
    d: 429,
    l: 'eng',
    u: 'https://archive.org/download/felix_the_cat_the_goos_that_laid_the_golden_egg/felix_the_cat_the_goos_that_laid_the_golden_egg_512kb.mp4',
    th: 'https://archive.org/services/img/felix_the_cat_the_goos_that_laid_the_golden_egg'
  },
  {
    i: 'felix_bold_king_cole_1936',
    t: 'Felix the Cat in Bold King Cole',
    s: 'Felix the Cat',
    y: 1936,
    d: 440,
    l: 'eng',
    u: 'https://archive.org/download/Felix_BoldKingCole/Felix_BoldKingCole_512kb.mp4',
    th: 'https://archive.org/services/img/Felix_BoldKingCole'
  },
  {
    i: 'casper_good_boos_1948',
    t: "Casper: There's Good Boos To-Night",
    s: 'Casper',
    y: 1948,
    d: 528,
    l: 'eng',
    u: 'https://archive.org/download/CasperTheFriendlyGhostTheater/2.TheresGoodBoosTonight1948.mp4',
    th: 'https://archive.org/services/img/CasperTheFriendlyGhostTheater'
  },
  {
    i: 'mighty_mouse_wolf_wolf',
    t: 'Mighty Mouse: Wolf! Wolf!',
    s: 'Mighty Mouse',
    y: 1944,
    d: 372,
    l: 'eng',
    u: 'https://archive.org/download/mighty_mouse_wolf_wolf/mighty_mouse_wolf_wolf_512kb.mp4',
    th: 'https://archive.org/services/img/mighty_mouse_wolf_wolf'
  },
  {
    i: 'looney_nutzy_spy_1943',
    t: 'Looney Tunes: Confusions of a Nutzy Spy',
    s: 'Looney Tunes',
    y: 1943,
    d: 453,
    l: 'eng',
    u: 'https://archive.org/download/ConfusionsOfANutzySpy1943/Confusions%20of%20a%20Nutzy%20Spy%20(1943)-b0uVtS7nrCA.mp4',
    th: 'https://archive.org/services/img/ConfusionsOfANutzySpy1943'
  }
];

/**
 * Curated official multi-language cartoon studio YouTube channels (canonical UC... IDs).
 * Embedded strictly via official youtube-nocookie.com/embed/... with "Open on YouTube" fallback.
 */
const OFFICIAL_STUDIOS = [
  // English (8)
  { i: 'wb_kids', n: 'WB Kids', l: 'eng', ln: 'English', c: 'UC9trsD1jCTXXtN3xIOIU8gg', d: 'Tom & Jerry, Looney Tunes & Scooby-Doo classics' },
  { i: 'cn_global', n: 'Cartoon Network', l: 'eng', ln: 'English', c: 'UCMsgXPD3wzzt8RxHJmXH7hQ', d: 'Official Cartoon Network clips & episodes' },
  { i: 'masha_eng', n: 'Masha and The Bear', l: 'eng', ln: 'English', c: 'UCu59yAFE8fM0sVNTipR4edw', d: 'Official Masha and The Bear English' },
  { i: 'peppa_eng', n: 'Peppa Pig Official', l: 'eng', ln: 'English', c: 'UCAOtE1V7Ots4DjM8JLlrYgg', d: 'Official Peppa Pig episodes & compilations' },
  { i: 'bluey_eng', n: 'Bluey Official', l: 'eng', ln: 'English', c: 'UCVzLLZkDuFGAE2BGdBuBNBg', d: 'Official Bluey clips & episodes' },
  { i: 'mr_bean_cartoon', n: 'Mr Bean Cartoon', l: 'eng', ln: 'English', c: 'UCavzQBdVtazjgEErk5cNZQA', d: 'Official Mr Bean Animated Series' },
  { i: 'oggy_official', n: 'Oggy & Cockroaches', l: 'eng', ln: 'English', c: 'UCNEKMkg_DG8eAyR1BNWsSvw', d: 'Official Oggy slapstick episodes' },
  { i: 'green_gold_kids', n: 'Green Gold Kids', l: 'eng', ln: 'English', c: 'UCs-i-OgJaRat1M0lCqviF2w', d: 'Chhota Bheem & Mighty Raju in English' },

  // Tamil (6)
  { i: 'chutti_tv_tam', n: 'Chutti TV Tamil', l: 'tam', ln: 'Tamil', c: 'UChfuEEVi06PYFQC3cwsl0jA', d: 'Official Tamil kids shows & cartoons' },
  { i: 'green_gold_tam', n: 'Green Gold Tamil', l: 'tam', ln: 'Tamil', c: 'UCC9Ao4zJsk4NzCwUeyg-UQQ', d: 'Chhota Bheem & Super Bheem in Tamil' },
  { i: 'powerkids_tam', n: 'PowerKids Tamil', l: 'tam', ln: 'Tamil', c: 'UCmclDo1qmvr3cYMWc2G_Bhw', d: 'Vir The Robot Boy & action cartoons in Tamil' },
  { i: 'infobells_tam', n: 'Infobells Tamil', l: 'tam', ln: 'Tamil', c: 'UCHcn4Ux-sO9nzNu7rDsoQLg', d: 'Tamil stories, rhymes & kids animation' },
  { i: 'chuchu_tam', n: 'ChuChu TV Tamil', l: 'tam', ln: 'Tamil', c: 'UClPHwLcsE9zQcIqNRc7VLHw', d: 'Tamil kids songs & animated stories' },
  { i: 'fairy_tales_tam', n: 'Tamil Fairy Tales', l: 'tam', ln: 'Tamil', c: 'UCSvha2APDCRgZEtdimqYO4A', d: 'Classic animated fairy tales in Tamil' },

  // Hindi (8)
  { i: 'cn_india', n: 'Cartoon Network India', l: 'hin', ln: 'Hindi', c: 'UClUsCEaF7EkbNFLBOwjCK8w', d: 'Official CN India Hindi cartoons' },
  { i: 'pogo_hin', n: 'Pogo', l: 'hin', ln: 'Hindi', c: 'UCZn3GJRxcgrPuHlxSbK00dA', d: 'Official Pogo India Hindi episodes' },
  { i: 'sony_yay_hin', n: 'Sony YAY!', l: 'hin', ln: 'Hindi', c: 'UC760cHmgkk00FRT1dw2DMdA', d: 'Official Sony YAY! Hindi cartoons' },
  { i: 'green_gold_hin', n: 'Green Gold TV', l: 'hin', ln: 'Hindi', c: 'UCiBigY9XM-HaOxUc269ympg', d: 'Chhota Bheem & Mighty Raju in Hindi' },
  { i: 'super_bheem_hin', n: 'Super Bheem', l: 'hin', ln: 'Hindi', c: 'UCrWfUORcuZKjSoD8-sfw_MQ', d: 'Official Super Bheem 3D adventures' },
  { i: 'masha_hin', n: 'Masha & the Bear Hindi', l: 'hin', ln: 'Hindi', c: 'UCpgG0rtKd-CTzStI9w2ibkg', d: 'Official Masha & the Bear in Hindi' },
  { i: 'infobells_hin', n: 'Infobells Hindi', l: 'hin', ln: 'Hindi', c: 'UC1ciY6kR3yj3kaKZ6R7ewAg', d: 'Hindi animated stories & rhymes' },
  { i: 'fairy_tales_hin', n: 'Hindi Fairy Tales', l: 'hin', ln: 'Hindi', c: 'UCsyoNsqE37tZIkuvqVPTa7g', d: 'Animated fairy tales in Hindi' },

  // Telugu (4)
  { i: 'green_gold_tel', n: 'Green Gold Telugu', l: 'tel', ln: 'Telugu', c: 'UCqauO2GxOXd2HUSNa19klOg', d: 'Chhota Bheem & friends in Telugu' },
  { i: 'powerkids_tel', n: 'PowerKids Telugu', l: 'tel', ln: 'Telugu', c: 'UCQyjQuwpSm7L_ONxkuy1XWQ', d: 'Action cartoons in Telugu' },
  { i: 'infobells_tel', n: 'Infobells Telugu', l: 'tel', ln: 'Telugu', c: 'UCHvoq_rGmOKJKGId1nD1V4Q', d: 'Telugu animated stories & rhymes' },
  { i: 'fairy_tales_tel', n: 'Telugu Fairy Tales', l: 'tel', ln: 'Telugu', c: 'UCC8VRe08yUmRbNwRRP8zwMg', d: 'Animated fairy tales in Telugu' },

  // Kannada (2)
  { i: 'infobells_kan', n: 'Infobells Kannada', l: 'kan', ln: 'Kannada', c: 'UCzKWILdrVl8ZEcDzaH4kl_A', d: 'Kannada animated stories & rhymes' },
  { i: 'fairy_tales_kan', n: 'Kannada Fairy Tales', l: 'kan', ln: 'Kannada', c: 'UCF_9O87OCqLhjhqJOanOwDA', d: 'Animated fairy tales in Kannada' },

  // Malayalam (4)
  { i: 'manjadi_mal', n: 'Manjadi Kids', l: 'mal', ln: 'Malayalam', c: 'UCnhAMeE9Z0BhIYozlc8Ts5g', d: 'Official Malayalam kids stories' },
  { i: 'infobells_mal', n: 'Infobells Malayalam', l: 'mal', ln: 'Malayalam', c: 'UCTg9DAHnodNmVqF_P_Ru1sQ', d: 'Malayalam animated stories & rhymes' },
  { i: 'magicbox_mal', n: 'MagicBox Malayalam', l: 'mal', ln: 'Malayalam', c: 'UCFcB-Ki-TLHihbHkm_R0XHA', d: 'Classic stories & cartoons in Malayalam' },
  { i: 'fairy_tales_mal', n: 'Malayalam Fairy Tales', l: 'mal', ln: 'Malayalam', c: 'UCpgNcVasyNnfN9IXipiY8RA', d: 'Animated fairy tales in Malayalam' },

  // Spanish (1)
  { i: 'masha_spa', n: 'Masha y el Oso', l: 'spa', ln: 'Spanish', c: 'UCfCTHw7gtLeBcwreq89D3mQ', d: 'Official Masha and The Bear in Spanish' }
];

function decodeXmlEntities(str) {
  return str
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&apos;', "'");
}

function parseRssEpisodes(xml, maxItems = 6) {
  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
  let match;
  while ((match = entryRegex.exec(xml)) !== null && entries.length < maxItems) {
    const block = match[1];
    const vidMatch = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const pubMatch = block.match(/<published>([^<]+)<\/published>/);
    if (!vidMatch || !titleMatch) continue;
    const videoId = vidMatch[1].trim();
    const title = decodeXmlEntities(titleMatch[1].trim());
    if (!videoId || !title) continue;
    entries.push({
      id: videoId,
      t: title,
      p: pubMatch ? pubMatch[1].trim() : '',
      th: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    });
  }
  return entries;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function verifyClassicMp4(item) {
  try {
    const res = await fetchWithTimeout(item.u, { method: 'HEAD', redirect: 'follow' }, 10000);
    if (res.ok) return true;
    console.warn(`[classic] HEAD ${res.status} for ${item.i}`);
    return res.status !== 404 && res.status !== 410;
  } catch (err) {
    console.warn(`[classic] HEAD skipped for ${item.i}: ${err.message}`);
    return true;
  }
}

async function fetchStudioRss(studio) {
  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${studio.c}`;
  try {
    const res = await fetchWithTimeout(rssUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; InsiderFlexCatalogBot/1.0)' }
    }, 9000);
    if (!res.ok) {
      console.warn(`[studio] RSS ${res.status} for ${studio.n} (${studio.c})`);
      return [];
    }
    const xml = await res.text();
    return parseRssEpisodes(xml, 6);
  } catch (err) {
    console.warn(`[studio] RSS skipped for ${studio.n}: ${err.message}`);
    return [];
  }
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const updatedAt = new Date().toISOString();

  // 1. Classic Public-Domain Cartoons
  const checks = await mapWithConcurrency(CLASSIC_CARTOONS, 5, verifyClassicMp4);
  const verifiedClassics = CLASSIC_CARTOONS.filter((_, idx) => checks[idx]);
  const classicPayload = {
    v: 1,
    updatedAt,
    total: verifiedClassics.length,
    cartoons: verifiedClassics
  };
  await fs.writeFile(path.join(outDir, 'cartoons_classic.json'), JSON.stringify(classicPayload));
  console.log(`[classic] Wrote ${verifiedClassics.length}/${CLASSIC_CARTOONS.length} classic cartoons`);

  // 2. Official Multi-Language Studios + latest RSS episodes
  const studiosWithEpisodes = await mapWithConcurrency(OFFICIAL_STUDIOS, 6, async (studio) => {
    const uploadsPlaylistId = studio.c.startsWith('UC') ? `UU${studio.c.slice(2)}` : '';
    const eps = await fetchStudioRss(studio);
    return {
      i: studio.i,
      n: studio.n,
      l: studio.l,
      ln: studio.ln,
      c: studio.c,
      pl: uploadsPlaylistId,
      d: studio.d,
      eps
    };
  });

  const epTotal = studiosWithEpisodes.reduce((sum, s) => sum + s.eps.length, 0);
  const studioPayload = {
    v: 1,
    updatedAt,
    total: studiosWithEpisodes.length,
    studios: studiosWithEpisodes
  };
  await fs.writeFile(path.join(outDir, 'official_cartoon_sources.json'), JSON.stringify(studioPayload));
  console.log(`[studio] Wrote ${studiosWithEpisodes.length} studios (${epTotal} latest RSS episodes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
