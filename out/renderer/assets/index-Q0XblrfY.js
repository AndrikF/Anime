function showLoading(show) {
  const loadingOverlay = document.getElementById("loading-overlay");
  if (show) loadingOverlay.classList.add("active");
  else loadingOverlay.classList.remove("active");
}
function scrollToTop() {
  const mainWrapper = document.querySelector(".main-wrapper");
  if (mainWrapper) {
    mainWrapper.scrollTo({ top: 0, behavior: "smooth" });
  }
}
let favorites = JSON.parse(localStorage.getItem("anime-favorites") || "[]");
function toggleFavorite(anime, currentAnimeData2, providerValue, onUpdate) {
  const data = currentAnimeData2;
  if (!data) return;
  const index = favorites.findIndex((f) => f.url === data.url);
  if (index === -1) {
    favorites.unshift({
      title: data.title,
      url: data.url,
      image: data.image,
      type: data.type,
      source: data.source || providerValue,
      timestamp: Date.now()
    });
  } else {
    favorites.splice(index, 1);
  }
  localStorage.setItem("anime-favorites", JSON.stringify(favorites));
  if (onUpdate) onUpdate();
}
function isFavorite(url) {
  return favorites.some((f) => f.url === url);
}
let history = JSON.parse(localStorage.getItem("anime-history") || "[]");
let watchedEpisodes = JSON.parse(localStorage.getItem("watched-episodes") || "[]");
let episodeProgress = JSON.parse(localStorage.getItem("episode-progress") || "{}");
function formatPlaybackTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor(total % 3600 / 60);
  const secs = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}
function getEpisodeProgress(url) {
  if (!url) return null;
  const entry = episodeProgress[url];
  if (!entry || !Number.isFinite(entry.currentTime) || !Number.isFinite(entry.duration) || entry.duration <= 0) {
    return null;
  }
  return entry;
}
function saveEpisodeProgress(url, currentTime, duration) {
  if (!url || !Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 30) return null;
  if (currentTime < 5) return null;
  const percent = Math.min(100, Math.max(0, Math.round(currentTime / duration * 100)));
  const entry = {
    currentTime: Math.floor(currentTime),
    duration: Math.floor(duration),
    percent,
    updatedAt: Date.now()
  };
  episodeProgress[url] = entry;
  localStorage.setItem("episode-progress", JSON.stringify(episodeProgress));
  return entry;
}
function clearEpisodeProgress(url) {
  if (!url || !episodeProgress[url]) return;
  delete episodeProgress[url];
  localStorage.setItem("episode-progress", JSON.stringify(episodeProgress));
}
function addToHistory(anime, onUpdate) {
  if (!anime || !anime.url || !anime.title) return;
  history = history.filter((h) => h.url !== anime.url);
  history.unshift({
    title: anime.title,
    url: anime.url,
    image: anime.image,
    type: anime.type || "Anime",
    source: anime.source || "JSON",
    timestamp: Date.now()
  });
  if (history.length > 50) history.pop();
  localStorage.setItem("anime-history", JSON.stringify(history));
  if (onUpdate) onUpdate();
}
function deleteHistoryItem(url, onUpdate) {
  history = history.filter((h) => h.url !== url);
  localStorage.setItem("anime-history", JSON.stringify(history));
  try {
    const cleanUrl = url.replace(/\/$/, "");
    const slug = cleanUrl.split("/").pop();
    if (slug) {
      watchedEpisodes = watchedEpisodes.filter((epUrl) => !epUrl.includes(slug));
      localStorage.setItem("watched-episodes", JSON.stringify(watchedEpisodes));
      for (const key of Object.keys(episodeProgress)) {
        if (key.includes(slug)) delete episodeProgress[key];
      }
      localStorage.setItem("episode-progress", JSON.stringify(episodeProgress));
    }
  } catch (e) {
  }
  if (onUpdate) onUpdate();
}
function clearHistory(onUpdate) {
  history = [];
  watchedEpisodes = [];
  episodeProgress = {};
  localStorage.setItem("anime-history", JSON.stringify(history));
  localStorage.setItem("watched-episodes", JSON.stringify(watchedEpisodes));
  localStorage.setItem("episode-progress", JSON.stringify(episodeProgress));
  if (onUpdate) onUpdate();
}
function markEpisodeWatched(url, onUpdate) {
  clearEpisodeProgress(url);
  if (!watchedEpisodes.includes(url)) {
    watchedEpisodes.push(url);
    localStorage.setItem("watched-episodes", JSON.stringify(watchedEpisodes));
    if (onUpdate) onUpdate();
  }
}
function toggleEpisodeWatched(url, onUpdate) {
  const idx = watchedEpisodes.indexOf(url);
  if (idx === -1) {
    watchedEpisodes.push(url);
    clearEpisodeProgress(url);
  } else {
    watchedEpisodes.splice(idx, 1);
  }
  localStorage.setItem("watched-episodes", JSON.stringify(watchedEpisodes));
  if (onUpdate) onUpdate();
}
function markEpisodesWatchedBatch(urls, onUpdate) {
  let changed = false;
  for (const url of urls) {
    clearEpisodeProgress(url);
    if (!watchedEpisodes.includes(url)) {
      watchedEpisodes.push(url);
      changed = true;
    }
  }
  if (changed) {
    localStorage.setItem("watched-episodes", JSON.stringify(watchedEpisodes));
  }
  if (onUpdate) onUpdate();
}
function unmarkEpisodesWatchedBatch(urls, onUpdate) {
  const removeSet = new Set(urls);
  const before = watchedEpisodes.length;
  watchedEpisodes = watchedEpisodes.filter((u) => !removeSet.has(u));
  if (watchedEpisodes.length !== before) {
    localStorage.setItem("watched-episodes", JSON.stringify(watchedEpisodes));
  }
  if (onUpdate) onUpdate();
}
const ANILIST_URL = "https://graphql.anilist.co";
const JIKAN_BASE = "https://api.jikan.moe/v4";
const MAL_BASE = "https://api.myanimelist.net/v2";
const MAL_AUTH_BASE = "https://myanimelist.net/v1/oauth2";
async function fetchWithTimeout(url, options = {}, timeoutMs = 8e3) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
async function queryAniList(query, variables = {}) {
  const res = await fetchWithTimeout(
    ANILIST_URL,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({ query, variables })
    },
    1e4
  );
  if (!res.ok) throw new Error(`AniList error ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(json.errors[0].message || "AniList GraphQL error");
  }
  return json.data;
}
function mapAniListMediaToJikan(media) {
  const formatMap = {
    TV: "TV",
    TV_SHORT: "TV",
    MOVIE: "Movie",
    SPECIAL: "Special",
    OVA: "OVA",
    ONA: "ONA",
    MUSIC: "Music"
  };
  return {
    mal_id: media.idMal || media.id,
    title: media.title?.romaji || media.title?.english || media.title?.native || "Sin título",
    images: {
      jpg: {
        large_image_url: media.coverImage?.extraLarge || media.coverImage?.large || "",
        image_url: media.coverImage?.large || media.coverImage?.medium || "",
        small_image_url: media.coverImage?.medium || media.coverImage?.large || ""
      }
    },
    score: media.averageScore ? Number((media.averageScore / 10).toFixed(2)) : "N/A",
    episodes: media.episodes || "?",
    type: formatMap[media.format] || media.format || "TV",
    synopsis: media.description || ""
  };
}
const ANILIST_MEDIA_FIELDS = `
    id
    idMal
    title { romaji english native }
    coverImage { extraLarge large medium }
    averageScore
    episodes
    format
`;
async function searchAnimeJikan(query, page = 1) {
  try {
    const gql = `
            query ($search: String, $page: Int, $perPage: Int) {
                Page(page: $page, perPage: $perPage) {
                    media(search: $search, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
                        ${ANILIST_MEDIA_FIELDS}
                    }
                }
            }
        `;
    const data = await queryAniList(gql, { search: query, page, perPage: 20 });
    const list = (data?.Page?.media || []).map(mapAniListMediaToJikan);
    return { data: list };
  } catch (aniErr) {
    console.warn("AniList search failed, falling back to Jikan:", aniErr.message);
    const url = `${JIKAN_BASE}/anime?q=${encodeURIComponent(query)}&limit=20&page=${page}&sfw=true`;
    const res = await fetchWithTimeout(url, {}, 7e3);
    if (!res.ok) throw new Error(`Jikan error ${res.status}`);
    return res.json();
  }
}
async function getTopAnime(filter = "bypopularity", page = 1) {
  try {
    const sort = filter === "bypopularity" ? "POPULARITY_DESC" : "SCORE_DESC";
    const gql = `
            query ($page: Int, $perPage: Int, $sort: [MediaSort]) {
                Page(page: $page, perPage: $perPage) {
                    media(type: ANIME, isAdult: false, sort: $sort) {
                        ${ANILIST_MEDIA_FIELDS}
                    }
                }
            }
        `;
    const data = await queryAniList(gql, { page, perPage: 24, sort: [sort] });
    const list = (data?.Page?.media || []).map(mapAniListMediaToJikan);
    return { data: list };
  } catch (aniErr) {
    console.warn("AniList top failed, falling back to Jikan:", aniErr.message);
    const url = `${JIKAN_BASE}/top/anime?filter=${filter}&page=${page}&limit=24`;
    const res = await fetchWithTimeout(url, {}, 7e3);
    if (!res.ok) throw new Error(`Jikan error ${res.status}`);
    return res.json();
  }
}
async function getSeasonalAnime(page = 1) {
  try {
    const gql = `
            query ($page: Int, $perPage: Int) {
                Page(page: $page, perPage: $perPage) {
                    media(type: ANIME, status: RELEASING, isAdult: false, sort: [POPULARITY_DESC]) {
                        ${ANILIST_MEDIA_FIELDS}
                    }
                }
            }
        `;
    const data = await queryAniList(gql, { page, perPage: 24 });
    const list = (data?.Page?.media || []).map(mapAniListMediaToJikan);
    return { data: list };
  } catch (aniErr) {
    console.warn("AniList season failed, falling back to Jikan:", aniErr.message);
    const url = `${JIKAN_BASE}/seasons/now?page=${page}&limit=24`;
    const res = await fetchWithTimeout(url, {}, 7e3);
    if (!res.ok) throw new Error(`Jikan error ${res.status}`);
    return res.json();
  }
}
async function getWeeklyAiringSchedule() {
  const gql = `
        query ($page: Int) {
            Page(page: $page, perPage: 50) {
                media(type: ANIME, status: RELEASING, isAdult: false, sort: [POPULARITY_DESC]) {
                    id
                    idMal
                    title { romaji english }
                    coverImage { large medium }
                    averageScore
                    format
                    episodes
                    nextAiringEpisode {
                        airingAt
                        timeUntilAiring
                        episode
                    }
                }
            }
        }
    `;
  const [p1, p2] = await Promise.all([
    queryAniList(gql, { page: 1 }),
    queryAniList(gql, { page: 2 }).catch(() => ({ Page: { media: [] } }))
  ]);
  const combined = [...p1?.Page?.media || [], ...p2?.Page?.media || []];
  return combined.filter((m) => m.nextAiringEpisode && Number.isFinite(m.nextAiringEpisode.airingAt)).map((m) => ({
    id: m.id,
    mal_id: m.idMal || m.id,
    title: m.title?.romaji || m.title?.english || "Sin título",
    image: m.coverImage?.large || m.coverImage?.medium || "",
    score: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
    format: m.format || "TV",
    totalEpisodes: m.episodes || null,
    nextEpisode: m.nextAiringEpisode.episode,
    airingAt: m.nextAiringEpisode.airingAt,
    timeUntilAiring: m.nextAiringEpisode.timeUntilAiring
  }));
}
const RELATION_LABELS = {
  PREQUEL: "Precuela",
  SEQUEL: "Secuela",
  SIDE_STORY: "Historia paralela",
  PARENT: "Serie principal",
  SPIN_OFF: "Spin-off",
  ALTERNATIVE: "Versión alternativa",
  SUMMARY: "Resumen / Película"
};
async function discoverAnime({ genre = "", format = "", status = "", year = "", sort = "POPULARITY_DESC", page = 1 } = {}) {
  const vars = { page, perPage: 24, sort: [sort || "POPULARITY_DESC"] };
  const argDefs = ["$page: Int", "$perPage: Int", "$sort: [MediaSort]"];
  const mediaArgs = ["type: ANIME", "isAdult: false", "sort: $sort"];
  if (genre) {
    argDefs.push("$genre: String");
    mediaArgs.push("genre: $genre");
    vars.genre = genre;
  }
  if (format) {
    argDefs.push("$format: MediaFormat");
    mediaArgs.push("format: $format");
    vars.format = format;
  }
  if (status) {
    argDefs.push("$status: MediaStatus");
    mediaArgs.push("status: $status");
    vars.status = status;
  }
  if (year === "classic") {
    argDefs.push("$endDateLesser: FuzzyDateInt");
    mediaArgs.push("endDate_lesser: $endDateLesser");
    vars.endDateLesser = 20100101;
  } else if (year && Number.isFinite(Number(year))) {
    argDefs.push("$seasonYear: Int");
    mediaArgs.push("seasonYear: $seasonYear");
    vars.seasonYear = Number(year);
  }
  const gql = `
        query (${argDefs.join(", ")}) {
            Page(page: $page, perPage: $perPage) {
                media(${mediaArgs.join(", ")}) {
                    ${ANILIST_MEDIA_FIELDS}
                }
            }
        }
    `;
  const data = await queryAniList(gql, vars);
  const list = (data?.Page?.media || []).map(mapAniListMediaToJikan);
  return { data: list };
}
async function getAnimeRelationsAndRecommendations({ malId = null, title = "" } = {}) {
  const useMalId = Number.isFinite(Number(malId)) && Number(malId) > 0;
  const fields = `
        id
        idMal
        format
        episodes
        averageScore
        genres
        startDate { year month day }
        title { romaji english native }
        coverImage { large medium }
        studios(isMain: true) {
            nodes { id name isAnimationStudio }
        }
        streamingEpisodes { title }
        relations {
            edges {
                relationType
                node {
                    id
                    idMal
                    type
                    format
                    status
                    episodes
                    averageScore
                    startDate { year month day }
                    title { romaji english }
                    coverImage { large medium }
                    relations {
                        edges {
                            relationType
                            node {
                                id
                                idMal
                                type
                                format
                                episodes
                                averageScore
                                startDate { year month day }
                                title { romaji english }
                                coverImage { large medium }
                            }
                        }
                    }
                }
            }
        }
        recommendations(sort: [RATING_DESC], page: 1, perPage: 10) {
            nodes {
                rating
                mediaRecommendation {
                    id
                    idMal
                    type
                    format
                    episodes
                    averageScore
                    isAdult
                    title { romaji english }
                    coverImage { large medium }
                }
            }
        }
    `;
  const gql = useMalId ? `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${fields} } }` : `query ($search: String) { Media(search: $search, type: ANIME) { ${fields} } }`;
  const data = await queryAniList(gql, useMalId ? { idMal: Number(malId) } : { search: title });
  const media = data?.Media || null;
  const edges = media?.relations?.edges || [];
  const allowed = new Set(Object.keys(RELATION_LABELS));
  const relations = edges.filter((e) => e?.node?.type === "ANIME" && allowed.has(e.relationType)).map((e) => ({
    relationType: e.relationType,
    relationLabel: RELATION_LABELS[e.relationType] || e.relationType,
    mal_id: e.node.idMal || e.node.id,
    title: e.node.title?.romaji || e.node.title?.english || "Sin título",
    image: e.node.coverImage?.large || e.node.coverImage?.medium || "",
    format: e.node.format || "TV",
    episodes: e.node.episodes || "?",
    score: e.node.averageScore ? Number((e.node.averageScore / 10).toFixed(1)) : null
  })).slice(0, 12);
  const sagaAllowed = /* @__PURE__ */ new Set(["PREQUEL", "SEQUEL", "PARENT", "SIDE_STORY"]);
  const sagaMap = /* @__PURE__ */ new Map();
  const pushSagaNode = (node) => {
    if (!node || !node.id || node.type && node.type !== "ANIME") return;
    if (node.format === "MUSIC") return;
    if (sagaMap.has(node.id)) return;
    const y = Number(node.startDate?.year) || 0;
    const m = Number(node.startDate?.month) || 0;
    const d = Number(node.startDate?.day) || 0;
    sagaMap.set(node.id, {
      anilistId: node.id,
      mal_id: node.idMal || node.id,
      title: node.title?.romaji || node.title?.english || "Sin título",
      image: node.coverImage?.large || node.coverImage?.medium || "",
      format: node.format || "TV",
      episodes: node.episodes || "?",
      score: node.averageScore ? Number((node.averageScore / 10).toFixed(1)) : null,
      year: y || null,
      month: m || null,
      sortKey: (y || 9999) * 1e4 + (m || 12) * 100 + (d || 28),
      isCurrent: media ? node.id === media.id : false
    });
  };
  if (media) {
    pushSagaNode({ ...media, type: "ANIME" });
    for (const e1 of edges) {
      if (!e1?.node || e1.node.type !== "ANIME" || !sagaAllowed.has(e1.relationType)) continue;
      pushSagaNode(e1.node);
      if (e1.relationType === "PREQUEL" || e1.relationType === "SEQUEL" || e1.relationType === "PARENT") {
        const subEdges = e1.node.relations?.edges || [];
        for (const e2 of subEdges) {
          if (!e2?.node || e2.node.type !== "ANIME") continue;
          if (e2.relationType === "PREQUEL" || e2.relationType === "SEQUEL") {
            pushSagaNode(e2.node);
          }
        }
      }
    }
  }
  const formatOrder = { TV: 0, MOVIE: 1, ONA: 2, OVA: 3, SPECIAL: 4, TV_SHORT: 5 };
  const sagaTimeline = Array.from(sagaMap.values()).sort((a, b) => a.sortKey - b.sortKey || (formatOrder[a.format] ?? 9) - (formatOrder[b.format] ?? 9)).slice(0, 14);
  const rawStudios = media?.studios?.nodes || [];
  const studios = rawStudios.filter((s) => s && s.id && s.name).sort((a, b) => (b.isAnimationStudio ? 1 : 0) - (a.isAnimationStudio ? 1 : 0)).map((s) => ({ id: s.id, name: s.name })).slice(0, 3);
  const recNodes = media?.recommendations?.nodes || [];
  const recommendations = recNodes.map((n) => n?.mediaRecommendation).filter((m) => m && m.type === "ANIME" && !m.isAdult).map((m) => ({
    mal_id: m.idMal || m.id,
    title: m.title?.romaji || m.title?.english || "Sin título",
    image: m.coverImage?.large || m.coverImage?.medium || "",
    format: m.format || "TV",
    episodes: m.episodes || "?",
    score: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null
  })).slice(0, 10);
  const streamingTitles = {};
  (media?.streamingEpisodes || []).forEach((se) => {
    const raw = se?.title || "";
    const m = raw.match(/(?:Episode|Ep\.?)\s*(\d+)\s*[-–:]\s*(.+)$/i);
    if (m) {
      const epNum = parseInt(m[1], 10);
      if (Number.isFinite(epNum) && m[2].trim()) {
        streamingTitles[epNum] = m[2].trim();
      }
    }
  });
  return {
    malId: media?.idMal || (useMalId ? Number(malId) : null),
    anilistId: media?.id || null,
    titleRomaji: media?.title?.romaji || "",
    titleEnglish: media?.title?.english || "",
    genres: Array.isArray(media?.genres) ? media.genres : [],
    studios,
    sagaTimeline: sagaTimeline.length >= 2 ? sagaTimeline : [],
    streamingTitles,
    relations,
    recommendations
  };
}
async function getStudioAnime(studioId, page = 1) {
  const id = parseInt(studioId, 10);
  if (!Number.isFinite(id) || id <= 0) return { name: "", data: [], hasNextPage: false };
  const gql = `
        query ($id: Int, $page: Int, $perPage: Int) {
            Studio(id: $id) {
                id
                name
                media(sort: [SCORE_DESC, POPULARITY_DESC], isMain: true, page: $page, perPage: $perPage) {
                    pageInfo { hasNextPage }
                    nodes {
                        ${ANILIST_MEDIA_FIELDS}
                        type
                        isAdult
                    }
                }
            }
        }
    `;
  const data = await queryAniList(gql, { id, page, perPage: 24 });
  const studio = data?.Studio;
  const nodes = (studio?.media?.nodes || []).filter((m) => m && m.type === "ANIME" && !m.isAdult);
  return {
    id: studio?.id || id,
    name: studio?.name || "Estudio",
    hasNextPage: Boolean(studio?.media?.pageInfo?.hasNextPage),
    data: nodes.map(mapAniListMediaToJikan)
  };
}
const aniSkipCache = /* @__PURE__ */ new Map();
async function getAniSkipTimes(malId, episodeNumber) {
  const id = parseInt(malId, 10);
  const ep = parseInt(episodeNumber, 10);
  if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(ep) || ep <= 0) return [];
  const key = `${id}-${ep}`;
  if (aniSkipCache.has(key)) return aniSkipCache.get(key);
  try {
    const url = `https://api.aniskip.com/v2/skip-times/${id}/${ep}?types[]=op&types[]=ed&types[]=mixed-op&types[]=mixed-ed&episodeLength=0`;
    const res = await fetchWithTimeout(url, {}, 5e3);
    if (!res.ok) {
      aniSkipCache.set(key, []);
      return [];
    }
    const json = await res.json();
    const items = (json?.found && Array.isArray(json.results) ? json.results : []).map((r) => {
      const start = Number(r?.interval?.startTime);
      const end = Number(r?.interval?.endTime);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start + 5) return null;
      const isOp = r.skipType === "op" || r.skipType === "mixed-op";
      return {
        skipType: r.skipType,
        label: isOp ? "Saltar Opening" : "Saltar Ending",
        startTime: start,
        endTime: end
      };
    }).filter(Boolean).sort((a, b) => a.startTime - b.startTime);
    aniSkipCache.set(key, items);
    return items;
  } catch (_) {
    return [];
  }
}
const aniZipEpisodesCache = /* @__PURE__ */ new Map();
async function getEpisodeTitlesFromAniZip(malId) {
  const id = parseInt(malId, 10);
  if (!Number.isFinite(id) || id <= 0) return {};
  if (aniZipEpisodesCache.has(id)) return aniZipEpisodesCache.get(id);
  try {
    const res = await fetchWithTimeout(`https://api.ani.zip/mappings?mal_id=${id}`, {}, 6500);
    if (!res.ok) {
      aniZipEpisodesCache.set(id, {});
      return {};
    }
    const json = await res.json();
    const eps = json?.episodes || {};
    const map = {};
    for (const [k, ep] of Object.entries(eps)) {
      if (!/^\d+$/.test(k)) continue;
      const num = parseInt(k, 10);
      if (!Number.isFinite(num) || num <= 0) continue;
      const titleObj = ep?.title || {};
      const title = titleObj.es || titleObj.en || titleObj["x-jat"] || titleObj.ja || "";
      if (title) {
        map[num] = {
          title: String(title).trim(),
          airDate: ep?.airDate || ep?.airdate || "",
          rating: ep?.rating || ""
        };
      }
    }
    aniZipEpisodesCache.set(id, map);
    return map;
  } catch (_) {
    return {};
  }
}
async function getAnimeGenresByTitle(title) {
  if (!title || title.length < 2) return [];
  try {
    const gql = `query ($search: String) { Media(search: $search, type: ANIME) { genres } }`;
    const data = await queryAniList(gql, { search: title });
    return Array.isArray(data?.Media?.genres) ? data.Media.genres : [];
  } catch (_) {
    return [];
  }
}
async function searchAnimeByScene(imageBlobOrFile) {
  const formData = new FormData();
  formData.append("image", imageBlobOrFile);
  const res = await fetchWithTimeout(
    "https://api.trace.moe/search?anilistInfo&cutBorders",
    {
      method: "POST",
      body: formData
    },
    2e4
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Trace.moe error ${res.status}${text ? `: ${text.slice(0, 120)}` : ""}`);
  }
  const json = await res.json();
  if (json.error) {
    throw new Error(json.error);
  }
  const seen = /* @__PURE__ */ new Set();
  return (json.result || []).filter((r) => r && r.anilist && !r.anilist.isAdult).filter((r) => {
    const key = `${r.anilist.id}-${r.episode}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 6).map((r) => ({
    anilistId: r.anilist.id,
    mal_id: r.anilist.idMal || r.anilist.id,
    title: r.anilist.title?.romaji || r.anilist.title?.english || r.anilist.title?.native || r.filename || "Desconocido",
    titleNative: r.anilist.title?.native || "",
    episode: r.episode ?? "?",
    from: Number(r.from) || 0,
    similarity: Math.round((Number(r.similarity) || 0) * 1e3) / 10,
    previewImage: r.image || ""
  }));
}
function generateCodeVerifier() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const array = new Uint8Array(64);
  crypto.getRandomValues(array);
  return Array.from(array, (byte) => chars[byte % chars.length]).join("");
}
async function exchangeCodeForToken(clientId, code, codeVerifier) {
  const body = new URLSearchParams({
    client_id: clientId,
    code,
    code_verifier: codeVerifier,
    grant_type: "authorization_code",
    redirect_uri: "http://localhost"
  });
  const res = await fetch(`${MAL_AUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Token exchange failed: ${err}`);
  }
  return res.json();
}
async function refreshAccessToken(clientId, refreshToken) {
  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: "refresh_token",
    refresh_token: refreshToken
  });
  const res = await fetch(`${MAL_AUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  if (!res.ok) throw new Error("Token refresh failed");
  return res.json();
}
async function getUserProfile(token) {
  const res = await fetch(`${MAL_BASE}/users/@me?fields=picture,anime_statistics`, {
    headers: { "Authorization": `Bearer ${token}` }
  });
  if (!res.ok) throw new Error("Failed to get MAL profile");
  return res.json();
}
async function getUserAnimeList(token, status = "", limit = 100) {
  const params = new URLSearchParams({
    limit,
    fields: "list_status,num_episodes,main_picture,mean",
    sort: "list_updated_at"
  });
  if (status) params.set("status", status);
  const res = await fetch(`${MAL_BASE}/users/@me/animelist?${params}`, {
    headers: { "Authorization": `Bearer ${token}` }
  });
  if (!res.ok) throw new Error("Failed to get anime list");
  return res.json();
}
async function getAnimeMyListStatus(malId, token) {
  const res = await fetch(`${MAL_BASE}/anime/${malId}?fields=my_list_status,num_episodes`, {
    headers: { "Authorization": `Bearer ${token}` }
  });
  if (!res.ok) throw new Error("Failed to get single anime status from MAL");
  return res.json();
}
async function updateAnimeStatus(malId, token, { status, numWatchedEpisodes, score } = {}) {
  const body = new URLSearchParams();
  if (status) body.set("status", status);
  if (numWatchedEpisodes !== void 0) body.set("num_watched_episodes", String(numWatchedEpisodes));
  if (score !== void 0) body.set("score", String(score));
  const res = await fetch(`${MAL_BASE}/anime/${malId}/my_list_status`, {
    method: "PATCH",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: body.toString()
  });
  if (!res.ok) throw new Error("Failed to update anime status on MAL");
  return res.json();
}
const MALStorage = {
  save(data) {
    localStorage.setItem("mal-auth", JSON.stringify(data));
  },
  load() {
    try {
      return JSON.parse(localStorage.getItem("mal-auth") || "null");
    } catch {
      return null;
    }
  },
  clear() {
    localStorage.removeItem("mal-auth");
  },
  getToken() {
    return this.load()?.access_token || null;
  },
  getClientId() {
    return localStorage.getItem("mal-client-id") || "";
  },
  saveClientId(id) {
    localStorage.setItem("mal-client-id", id);
  }
};
const MAX_CONCURRENT_DOWNLOADS = 2;
const downloadQueue = [];
const activeIntervals = /* @__PURE__ */ new Map();
let runningDownloadCount = 0;
function notifyDownloadStateChanged() {
  const badge = document.getElementById("downloads-nav-badge");
  const active = window.activeDownloads || {};
  const count = Object.keys(active).length;
  if (badge) {
    badge.textContent = String(count);
    badge.style.display = count > 0 ? "inline-flex" : "none";
  }
  if (typeof window.renderActiveDownloadsPanel === "function") {
    window.renderActiveDownloadsPanel();
  }
}
function startDownload(url, animeTitle, epNumber, currentAnimeData2, megaChecked) {
  const preferredVariant = localStorage.getItem("preferred-variant") || "SUB";
  const key = `${animeTitle}-${epNumber}`;
  window.activeDownloads = window.activeDownloads || {};
  if (window.activeDownloads[key]) return;
  window.activeDownloads[key] = {
    status: "queued",
    progress: 0,
    animeTitle,
    epNumber,
    url,
    variant: preferredVariant,
    megaChecked: Boolean(megaChecked)
  };
  updateEpisodeButton(animeTitle, epNumber, "preparing", 0);
  notifyDownloadStateChanged();
  downloadQueue.push(key);
  processDownloadQueue();
}
function cancelDownload(key) {
  const active = window.activeDownloads || {};
  const item = active[key];
  if (!item) return;
  const qIdx = downloadQueue.indexOf(key);
  if (qIdx !== -1) {
    downloadQueue.splice(qIdx, 1);
  }
  const interval = activeIntervals.get(key);
  if (interval) {
    clearInterval(interval);
    activeIntervals.delete(key);
    runningDownloadCount = Math.max(0, runningDownloadCount - 1);
  }
  delete active[key];
  updateEpisodeButton(item.animeTitle, item.epNumber, "idle", 0);
  showToast(`Descarga cancelada: ${item.animeTitle} Ep. ${item.epNumber}`, "info");
  notifyDownloadStateChanged();
  processDownloadQueue();
}
window.cancelDownload = cancelDownload;
function processDownloadQueue() {
  const active = window.activeDownloads || {};
  while (runningDownloadCount < MAX_CONCURRENT_DOWNLOADS && downloadQueue.length > 0) {
    const key = downloadQueue.shift();
    const item = active[key];
    if (!item) continue;
    runningDownloadCount += 1;
    item.status = "preparing";
    item.progress = 0;
    notifyDownloadStateChanged();
    window.api.downloadEpisode({
      url: item.url,
      variant: item.variant,
      includeMega: item.megaChecked
    }).then((response) => {
      if (!window.activeDownloads?.[key]) {
        runningDownloadCount = Math.max(0, runningDownloadCount - 1);
        processDownloadQueue();
        return;
      }
      showToast(`Descarga iniciada: ${item.animeTitle} Ep. ${item.epNumber}`, "info");
      trackDownloadSilently(response.id, key, item.animeTitle, item.epNumber, item.url);
    }).catch((error) => {
      console.error("Download error:", error);
      runningDownloadCount = Math.max(0, runningDownloadCount - 1);
      if (window.activeDownloads?.[key]) {
        showToast(`Error al iniciar descarga: ${error.message}`, "error");
        delete window.activeDownloads[key];
        updateEpisodeButton(item.animeTitle, item.epNumber, "idle", 0);
        notifyDownloadStateChanged();
      }
      processDownloadQueue();
    });
  }
}
function updateEpisodeButton(animeTitle, epNumber, status, progress) {
  const key = `${animeTitle}-${epNumber}`;
  const epItem = document.querySelector(`[data-ep-key="${CSS.escape(key)}"]`);
  if (!epItem) return;
  const btnSlot = epItem.querySelector(".ep-dl-slot");
  if (!btnSlot) return;
  if (status === "preparing" || status === "downloading") {
    btnSlot.innerHTML = `
        <button class="btn-download downloading" disabled title="Descargando (${progress}%)">
            <svg class="spin" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 2a10 10 0 0 0-10 10a10 10 0 0 0 10 10a10 10 0 0 0 10-10A10 10 0 0 0 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8s8 3.59 8 8s-3.59 8-8 8zm.5-13H11v6l5.25 3.15l.75-1.23L12.5 12.5V7z"/></svg>
            <span style="font-size:10px;font-weight:bold;margin-left:2px;">${progress}%</span>
        </button>`;
  } else if (status === "downloaded") {
    btnSlot.innerHTML = `
        <button class="btn-download" style="color:#ff4444;border-color:rgba(255,68,68,0.3);" onclick="window.deleteLocalEpisode(${epNumber}, this)" title="Eliminar archivo descargado">
            <svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
        </button>`;
    epItem.classList.add("downloaded");
  } else {
    const epUrl = (btnSlot.dataset.epUrl || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const title = (btnSlot.dataset.animeTitle || animeTitle || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/"/g, "&quot;");
    btnSlot.innerHTML = `
        <button class="btn-download" onclick="window.startDownload('${epUrl}', '${title}', ${epNumber})" title="Descargar">
            <svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
        </button>`;
  }
}
function trackDownloadSilently(downloadId, key, animeTitle, epNumber, url) {
  if (!downloadId) {
    runningDownloadCount = Math.max(0, runningDownloadCount - 1);
    processDownloadQueue();
    return;
  }
  const interval = setInterval(async () => {
    if (!window.activeDownloads?.[key]) {
      clearInterval(interval);
      activeIntervals.delete(key);
      return;
    }
    try {
      const status = await window.api.getDownloadStatus(downloadId);
      window.activeDownloads = window.activeDownloads || {};
      if (status.status === "completed" || status.progress >= 100) {
        clearInterval(interval);
        activeIntervals.delete(key);
        runningDownloadCount = Math.max(0, runningDownloadCount - 1);
        delete window.activeDownloads[key];
        showToast(`¡Descarga terminada!: ${animeTitle} Ep. ${epNumber}`, "success");
        updateEpisodeButton(animeTitle, epNumber, "downloaded", 100);
        notifyDownloadStateChanged();
        if (typeof window.refreshDownloadsView === "function") {
          window.refreshDownloadsView();
        }
        processDownloadQueue();
      } else if (status.status === "failed") {
        clearInterval(interval);
        activeIntervals.delete(key);
        runningDownloadCount = Math.max(0, runningDownloadCount - 1);
        delete window.activeDownloads[key];
        showToast(`Error en descarga: ${animeTitle} Ep. ${epNumber}`, "error");
        updateEpisodeButton(animeTitle, epNumber, "idle", 0);
        notifyDownloadStateChanged();
        processDownloadQueue();
      } else {
        const prog = Math.round(status.progress || 0);
        window.activeDownloads[key] = {
          ...window.activeDownloads[key],
          status: status.status || "downloading",
          progress: prog,
          animeTitle,
          epNumber,
          url
        };
        updateEpisodeButton(animeTitle, epNumber, "downloading", prog);
        notifyDownloadStateChanged();
      }
    } catch (error) {
      console.error("Track error:", error);
    }
  }, 2e3);
  activeIntervals.set(key, interval);
}
function showToast(message, type = "info") {
  const existing = document.querySelector(`.toast-notification.toast-${type}`);
  if (existing) existing.remove();
  const icons = {
    success: "✅",
    error: "❌",
    info: "💬",
    warning: "⚠️"
  };
  const toast = document.createElement("div");
  toast.className = `toast-notification toast-${type}`;
  toast.innerHTML = `<span class="toast-icon">${icons[type] || "💬"}</span><span>${message}</span>`;
  document.body.appendChild(toast);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => toast.classList.add("show"));
  });
  const duration = type === "error" ? 5e3 : 3800;
  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 500);
  }, duration);
}
function applyTheme(themeId) {
  const valid = ["violet", "cyber", "crimson", "emerald", "amoled"];
  const selected = valid.includes(themeId) ? themeId : "violet";
  document.documentElement.setAttribute("data-theme", selected);
  localStorage.setItem("app-theme", selected);
  document.querySelectorAll("#theme-picker-grid .theme-swatch-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.themeId === selected);
  });
}
function initThemes() {
  const saved = localStorage.getItem("app-theme") || "violet";
  applyTheme(saved);
  document.querySelectorAll("#theme-picker-grid .theme-swatch-btn").forEach((btn) => {
    btn.onclick = () => {
      applyTheme(btn.dataset.themeId);
      showToast(`Tema aplicado: ${btn.textContent.trim()}`, "success");
    };
  });
}
const BACKUP_KEYS = [
  "anime-favorites",
  "anime-history",
  "watched-episodes",
  "episode-progress",
  "selected-provider",
  "include-mega",
  "preferred-variant",
  "preferred-stream-variant",
  "app-theme",
  "sidebar-collapsed",
  "fav-known-episodes",
  "anime-collections",
  "anime-notes",
  "recent-searches",
  "auto-next-episode",
  "local-anime-ratings",
  "active-watch-days",
  "active-watch-activity",
  "anime-genres-cache",
  "show-filler-guide",
  "show-episode-titles",
  "external-player-pref",
  "external-player-path",
  "anime-rewatch-counts",
  "historical-rewatch-episodes"
];
async function exportUserBackup() {
  try {
    const payload = {
      app: "Anime1v Desktop",
      version: 1,
      exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
      data: {}
    };
    for (const key of BACKUP_KEYS) {
      const val = localStorage.getItem(key);
      if (val !== null) payload.data[key] = val;
    }
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("mal-relation-")) {
        payload.data[k] = localStorage.getItem(k);
      }
    }
    const res = await window.api.exportBackup(JSON.stringify(payload, null, 2));
    if (!res?.canceled) {
      showToast("Respaldo exportado con éxito", "success");
    }
  } catch (e) {
    console.error("Backup export error:", e);
    showToast("Error al exportar respaldo: " + e.message, "error");
  }
}
async function importUserBackup() {
  try {
    const res = await window.api.importBackup();
    if (res?.canceled || !res?.content) return;
    const parsed = JSON.parse(res.content);
    if (!parsed || typeof parsed.data !== "object") {
      throw new Error("Archivo de respaldo no válido");
    }
    let restoredCount = 0;
    for (const [k, v] of Object.entries(parsed.data)) {
      if (typeof v === "string") {
        localStorage.setItem(k, v);
        restoredCount += 1;
      }
    }
    showToast(`Respaldo importado (${restoredCount} registros). Recargando...`, "success");
    setTimeout(() => window.location.reload(), 900);
  } catch (e) {
    console.error("Backup import error:", e);
    showToast("Error al importar respaldo: " + e.message, "error");
  }
}
const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
let scheduleCache = null;
let selectedScheduleDay = (/* @__PURE__ */ new Date()).getDay();
function formatCountdown(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const days = Math.floor(s / 86400);
  const hrs = Math.floor(s % 86400 / 3600);
  const mins = Math.floor(s % 3600 / 60);
  if (days > 0) return `En ${days}d ${hrs}h`;
  if (hrs > 0) return `En ${hrs}h ${mins}m`;
  if (mins > 0) return `En ${mins}m`;
  return "Muy pronto";
}
function renderScheduleCards(items) {
  const grid = document.getElementById("schedule-grid");
  if (!grid) return;
  const filtered = selectedScheduleDay === -1 ? [...items].sort((a, b) => a.timeUntilAiring - b.timeUntilAiring) : items.filter((item) => new Date(item.airingAt * 1e3).getDay() === selectedScheduleDay).sort((a, b) => {
    const da = new Date(a.airingAt * 1e3);
    const db = new Date(b.airingAt * 1e3);
    return da.getHours() * 60 + da.getMinutes() - (db.getHours() * 60 + db.getMinutes());
  });
  if (filtered.length === 0) {
    grid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No hay estrenos programados para este día.</p>';
    return;
  }
  grid.innerHTML = filtered.map((item) => {
    const dt = new Date(item.airingAt * 1e3);
    const timeStr = dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const dayLabel = DAY_NAMES[dt.getDay()];
    const safeTitle = (item.title || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const attrTitle = (item.title || "").replace(/"/g, "&quot;");
    return `
            <div class="schedule-card" onclick="window.searchAndPlayAnimeMAL('${safeTitle}', ${item.mal_id})">
                <div class="schedule-card-img">
                    <img src="${item.image}" alt="${attrTitle}" loading="lazy" onerror="this.src='https://placehold.co/300x420?text=Anime'">
                    ${item.score ? `<span class="schedule-score">★ ${item.score}</span>` : ""}
                </div>
                <div class="schedule-card-body">
                    <div class="schedule-time-row">
                        <span class="schedule-time-pill">🕒 ${selectedScheduleDay === -1 ? `${dayLabel} ` : ""}${timeStr}</span>
                        <span class="schedule-countdown">${formatCountdown(item.timeUntilAiring)}</span>
                    </div>
                    <h4 title="${attrTitle}">${item.title}</h4>
                    <div class="schedule-ep-meta">
                        <span class="schedule-ep-badge">Episodio ${item.nextEpisode}</span>
                        <span>${item.format || "TV"}</span>
                    </div>
                </div>
            </div>
        `;
  }).join("");
}
async function renderScheduleView(forceRefresh = false) {
  const tabsEl = document.getElementById("schedule-day-tabs");
  const grid = document.getElementById("schedule-grid");
  if (!tabsEl || !grid) return;
  const today = (/* @__PURE__ */ new Date()).getDay();
  const order = [1, 2, 3, 4, 5, 6, 0];
  const renderTabs = () => {
    tabsEl.innerHTML = [
      `<button class="ep-filter-btn ${selectedScheduleDay === -1 ? "active" : ""}" data-day="-1">Todos</button>`,
      ...order.map((d) => {
        const label = d === today ? `${DAY_NAMES[d]} (Hoy)` : DAY_NAMES[d];
        return `<button class="ep-filter-btn ${selectedScheduleDay === d ? "active" : ""}" data-day="${d}">${label}</button>`;
      })
    ].join("");
    tabsEl.querySelectorAll("[data-day]").forEach((btn) => {
      btn.onclick = () => {
        selectedScheduleDay = Number(btn.dataset.day);
        renderTabs();
        if (scheduleCache) renderScheduleCards(scheduleCache);
      };
    });
  };
  renderTabs();
  if (!scheduleCache || forceRefresh) {
    grid.innerHTML = Array.from({ length: 8 }, () => `
            <div class="schedule-card skeleton-card" style="height:126px;">
                <div class="skeleton" style="width:90px;height:100%;"></div>
                <div style="flex:1;padding:14px;display:flex;flex-direction:column;gap:10px;">
                    <div class="skeleton" style="height:14px;width:55%;border-radius:6px;"></div>
                    <div class="skeleton" style="height:18px;width:85%;border-radius:6px;"></div>
                    <div class="skeleton" style="height:14px;width:40%;border-radius:6px;"></div>
                </div>
            </div>
        `).join("");
    try {
      scheduleCache = await getWeeklyAiringSchedule();
    } catch (e) {
      grid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">No se pudo cargar el calendario: ${e.message}</p>`;
      return;
    }
  }
  renderScheduleCards(scheduleCache);
}
const relatedCache = /* @__PURE__ */ new Map();
async function renderRelatedAnimeSection(anime, containerEl) {
  if (!anime) return null;
  const savedMalId = anime.malId || localStorage.getItem(`mal-relation-${(anime.title || "").toLowerCase().trim()}`);
  const cacheKey = savedMalId ? `id:${savedMalId}` : `t:${(anime.title || "").toLowerCase().trim()}`;
  let bundle = relatedCache.get(cacheKey);
  if (!bundle) {
    try {
      bundle = await getAnimeRelationsAndRecommendations({ malId: savedMalId, title: anime.title });
      relatedCache.set(cacheKey, bundle);
    } catch (_) {
      bundle = { relations: [], recommendations: [], genres: [], streamingTitles: {} };
    }
  }
  if (bundle?.genres?.length > 0) {
    recordAnimeGenres(anime, bundle.genres);
  }
  if (!containerEl || !containerEl.isConnected) {
    return bundle;
  }
  const relations = bundle?.relations || [];
  const recommendations = bundle?.recommendations || [];
  const sagaTimeline = bundle?.sagaTimeline || [];
  if (relations.length === 0 && recommendations.length === 0 && sagaTimeline.length === 0) {
    containerEl.innerHTML = "";
    return bundle;
  }
  let html = "";
  if (sagaTimeline.length >= 2) {
    const localRatings = getAllLocalRatings();
    const historyNorms = new Set(history.map((h) => normalizeSlugToken(h.title)));
    html += `
            <div class="related-anime-section saga-timeline-section">
                <div class="saga-header-row">
                    <h3>🧭 Línea de Tiempo / Orden de Saga</h3>
                    <span class="saga-count-pill">${sagaTimeline.length} entregas en orden cronológico</span>
                </div>
                <div class="saga-timeline-strip">
                    ${sagaTimeline.map((item, idx) => {
      const safeTitle = (item.title || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
      const attrTitle = (item.title || "").replace(/"/g, "&quot;");
      const tKey = `t:${(item.title || "").toLowerCase().trim()}`;
      const localSt = localRatings[tKey]?.status;
      const isCompleted = localSt === "completed" || !item.isCurrent && historyNorms.has(normalizeSlugToken(item.title));
      return `
                            <div class="saga-step-card ${item.isCurrent ? "is-current" : ""} ${isCompleted ? "is-done" : ""}" onclick="${item.isCurrent ? "" : `window.searchAndPlayAnimeMAL('${safeTitle}', ${item.mal_id})`}" title="${attrTitle}">
                                <div class="saga-step-top">
                                    <span class="saga-step-num">#${idx + 1}</span>
                                    <span class="saga-step-year">${item.year || "TBA"}</span>
                                    ${item.isCurrent ? '<span class="saga-state-pill is-here">★ Estás aquí</span>' : isCompleted ? '<span class="saga-state-pill is-seen">✓ Visto</span>' : ""}
                                </div>
                                <div class="saga-step-body">
                                    <img src="${item.image}" alt="${attrTitle}" loading="lazy" onerror="this.src='https://placehold.co/100x140?text=Anime'">
                                    <div class="saga-step-info">
                                        <h4>${item.title}</h4>
                                        <span class="saga-step-meta">${item.format}${item.episodes && item.episodes !== "?" ? ` • ${item.episodes} eps` : ""}${item.score ? ` • ★ ${item.score}` : ""}</span>
                                    </div>
                                </div>
                            </div>
                        `;
    }).join("")}
                </div>
            </div>
        `;
  }
  if (relations.length > 0) {
    html += `
            <div class="related-anime-section">
                <h3>Temporadas y Relacionados</h3>
                <div class="related-anime-strip">
                    ${relations.map((rel) => {
      const safeTitle = (rel.title || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
      const attrTitle = (rel.title || "").replace(/"/g, "&quot;");
      return `
                            <div class="related-card" onclick="window.searchAndPlayAnimeMAL('${safeTitle}', ${rel.mal_id})">
                                <img src="${rel.image}" alt="${attrTitle}" loading="lazy" onerror="this.src='https://placehold.co/160x220?text=Anime'">
                                <div class="related-card-info">
                                    <span class="related-badge">${rel.relationLabel}</span>
                                    <h4 title="${attrTitle}">${rel.title}</h4>
                                    <span class="related-meta">${rel.format}${rel.episodes && rel.episodes !== "?" ? ` • ${rel.episodes} eps` : ""}${rel.score ? ` • ★ ${rel.score}` : ""}</span>
                                </div>
                            </div>
                        `;
    }).join("")}
                </div>
            </div>
        `;
  }
  if (recommendations.length > 0) {
    html += `
            <div class="related-anime-section">
                <h3>✨ Similares / Si te gustó este…</h3>
                <div class="related-anime-strip">
                    ${recommendations.map((rec) => {
      const safeTitle = (rec.title || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
      const attrTitle = (rec.title || "").replace(/"/g, "&quot;");
      return `
                            <div class="related-card similar-card" onclick="window.searchAndPlayAnimeMAL('${safeTitle}', ${rec.mal_id})">
                                <img src="${rec.image}" alt="${attrTitle}" loading="lazy" onerror="this.src='https://placehold.co/160x220?text=Anime'">
                                <div class="related-card-info">
                                    <span class="related-badge similar-badge">Recomendado</span>
                                    <h4 title="${attrTitle}">${rec.title}</h4>
                                    <span class="related-meta">${rec.format}${rec.episodes && rec.episodes !== "?" ? ` • ${rec.episodes} eps` : ""}${rec.score ? ` • ★ ${rec.score}` : ""}</span>
                                </div>
                            </div>
                        `;
    }).join("")}
                </div>
            </div>
        `;
  }
  containerEl.innerHTML = html;
  return bundle;
}
let surprisePoolCache = null;
async function triggerSurpriseMe() {
  const btn = document.getElementById("surprise-me-btn");
  if (btn) btn.disabled = true;
  try {
    let pool = [];
    const auth = MALStorage.load();
    if (auth?.access_token) {
      try {
        const ptw = await getUserAnimeList(auth.access_token, "plan_to_watch", 50);
        if (Array.isArray(ptw?.data) && ptw.data.length > 0) {
          pool = ptw.data.map((i) => ({
            title: i.node?.title,
            mal_id: i.node?.id,
            fromList: true
          })).filter((x) => x.title);
        }
      } catch (_) {
      }
    }
    if (pool.length === 0) {
      if (!surprisePoolCache) {
        const randomPage = Math.floor(Math.random() * 4) + 1;
        const [topRes, seasonRes] = await Promise.all([
          getTopAnime("score", randomPage),
          getSeasonalAnime(1).catch(() => ({ data: [] }))
        ]);
        surprisePoolCache = [...topRes?.data || [], ...seasonRes?.data || []].map((i) => ({ title: i.title, mal_id: i.mal_id, fromList: false })).filter((x) => x.title);
      }
      pool = surprisePoolCache;
    }
    if (pool.length === 0) {
      showToast("No se pudo obtener una recomendación ahora mismo.", "warning");
      return;
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    showToast(
      pick.fromList ? `🎲 De tu lista Por Ver: ${pick.title}` : `🎲 Recomendación aleatoria: ${pick.title}`,
      "info"
    );
    if (typeof window.searchAndPlayAnimeMAL === "function") {
      window.searchAndPlayAnimeMAL(pick.title, pick.mal_id);
    }
  } catch (e) {
    showToast("Error al buscar recomendación: " + e.message, "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}
const GENRE_LABELS_ES = {
  "Action": "Acción",
  "Adventure": "Aventura",
  "Comedy": "Comedia",
  "Drama": "Drama",
  "Ecchi": "Ecchi",
  "Fantasy": "Fantasía",
  "Horror": "Terror",
  "Mahou Shoujo": "Chica Mágica",
  "Mecha": "Mecha",
  "Music": "Música",
  "Mystery": "Misterio",
  "Psychological": "Psicológico",
  "Romance": "Romance",
  "Sci-Fi": "Ciencia Ficción",
  "Slice of Life": "Recuentos de la vida",
  "Sports": "Deportes",
  "Supernatural": "Sobrenatural",
  "Thriller": "Suspenso",
  "Acción": "Acción",
  "Aventura": "Aventura",
  "Comedia": "Comedia",
  "Fantasía": "Fantasía",
  "Misterio": "Misterio",
  "Sobrenatural": "Sobrenatural",
  "Ciencia Ficción": "Ciencia Ficción",
  "Deportes": "Deportes",
  "Terror": "Terror",
  "Psicológico": "Psicológico",
  "Escolar": "Escolar",
  "Shounen": "Shounen",
  "Seinen": "Seinen"
};
function getLocalDateKey(date = /* @__PURE__ */ new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function loadActivityMap() {
  let map = {};
  try {
    map = JSON.parse(localStorage.getItem("active-watch-activity") || "{}");
  } catch (_) {
  }
  if (!map || typeof map !== "object") map = {};
  let legacyDays = [];
  try {
    legacyDays = JSON.parse(localStorage.getItem("active-watch-days") || "[]");
  } catch (_) {
  }
  if (Array.isArray(legacyDays)) {
    legacyDays.forEach((d) => {
      if (typeof d === "string" && !map[d]) map[d] = 1;
    });
  }
  return map;
}
function recordActiveDay(increment = 1) {
  const todayKey = getLocalDateKey();
  let days = [];
  try {
    days = JSON.parse(localStorage.getItem("active-watch-days") || "[]");
  } catch (_) {
  }
  if (!days.includes(todayKey)) {
    days.push(todayKey);
    if (days.length > 365) days = days.slice(-365);
    localStorage.setItem("active-watch-days", JSON.stringify(days));
  }
  const act = loadActivityMap();
  act[todayKey] = (Number(act[todayKey]) || 0) + Math.max(1, Number(increment) || 1);
  localStorage.setItem("active-watch-activity", JSON.stringify(act));
}
function loadGenresCache() {
  try {
    return JSON.parse(localStorage.getItem("anime-genres-cache") || "{}");
  } catch (_) {
    return {};
  }
}
function recordAnimeGenres(anime, genres) {
  if (!anime || !Array.isArray(genres) || genres.length === 0) return;
  const clean = genres.map((g) => String(g || "").trim()).filter(Boolean);
  if (clean.length === 0) return;
  const cache = loadGenresCache();
  const key = anime.url || (anime.title || "").toLowerCase().trim();
  if (!key) return;
  cache[key] = clean;
  if (anime.title) {
    cache[`t:${anime.title.toLowerCase().trim()}`] = clean;
  }
  localStorage.setItem("anime-genres-cache", JSON.stringify(cache));
}
function computeActivityStreaks(actMap) {
  const activeSet = new Set(Object.keys(actMap).filter((k) => Number(actMap[k]) > 0));
  const today = /* @__PURE__ */ new Date();
  today.setHours(12, 0, 0, 0);
  let currentStreak = 0;
  const cursor = new Date(today);
  if (!activeSet.has(getLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeSet.has(getLocalDateKey(cursor))) {
    currentStreak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  const sorted = Array.from(activeSet).sort();
  let bestStreak = 0;
  let run = 0;
  let prevTime = null;
  for (const key of sorted) {
    const t = (/* @__PURE__ */ new Date(`${key}T12:00:00`)).getTime();
    if (prevTime !== null && Math.round((t - prevTime) / 864e5) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prevTime = t;
  }
  return { currentStreak, bestStreak, totalDays: activeSet.size };
}
function buildHeatmapHtml(actMap) {
  const weeks = 20;
  const today = /* @__PURE__ */ new Date();
  today.setHours(12, 0, 0, 0);
  const jsDay = today.getDay();
  const mondayOffset = (jsDay + 6) % 7;
  const endOfWeek = new Date(today);
  endOfWeek.setDate(today.getDate() + (6 - mondayOffset));
  const startDate = new Date(endOfWeek);
  startDate.setDate(endOfWeek.getDate() - (weeks * 7 - 1));
  const colsHtml = [];
  const monthLabels = [];
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const weekStart = new Date(startDate);
    weekStart.setDate(startDate.getDate() + w * 7);
    const m = weekStart.getMonth();
    const mLabel = m !== lastMonth ? weekStart.toLocaleDateString("es-ES", { month: "short" }).replace(".", "") : "";
    lastMonth = m;
    monthLabels.push(`<span>${mLabel}</span>`);
    const cells = [];
    for (let d = 0; d < 7; d++) {
      const cellDate = new Date(weekStart);
      cellDate.setDate(weekStart.getDate() + d);
      const key = getLocalDateKey(cellDate);
      const isFuture = cellDate > today;
      const count = isFuture ? 0 : Number(actMap[key]) || 0;
      const lvl = isFuture ? "future" : count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 5 ? 3 : 4;
      const niceDate = cellDate.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
      const tip = isFuture ? "" : `${niceDate}: ${count} ${count === 1 ? "episodio / actividad" : "episodios / actividades"}`;
      cells.push(`<div class="heatmap-cell lvl-${lvl}" title="${tip}"></div>`);
    }
    colsHtml.push(`<div class="heatmap-col">${cells.join("")}</div>`);
  }
  return `
        <div class="heatmap-wrap">
            <div class="heatmap-months">${monthLabels.join("")}</div>
            <div class="heatmap-body">
                <div class="heatmap-day-labels">
                    <span>Lun</span><span></span><span>Mié</span><span></span><span>Vie</span><span></span><span>Dom</span>
                </div>
                <div class="heatmap-grid">${colsHtml.join("")}</div>
            </div>
            <div class="heatmap-legend">
                <span>Menos</span>
                <i class="heatmap-cell lvl-0"></i>
                <i class="heatmap-cell lvl-1"></i>
                <i class="heatmap-cell lvl-2"></i>
                <i class="heatmap-cell lvl-3"></i>
                <i class="heatmap-cell lvl-4"></i>
                <span>Más</span>
            </div>
        </div>
    `;
}
function buildTopGenresHtml() {
  const cache = loadGenresCache();
  const counts = /* @__PURE__ */ new Map();
  const seenAnime = /* @__PURE__ */ new Set();
  const pool = [...history, ...favorites];
  for (const item of pool) {
    if (!item) continue;
    const key = item.url || (item.title || "").toLowerCase().trim();
    if (!key || seenAnime.has(key)) continue;
    seenAnime.add(key);
    const rawGenres = cache[key] || (item.title ? cache[`t:${item.title.toLowerCase().trim()}`] : null) || (Array.isArray(item.genres) ? item.genres : null);
    if (Array.isArray(rawGenres)) {
      rawGenres.forEach((g) => {
        const label = GENRE_LABELS_ES[g] || g;
        counts.set(label, (counts.get(label) || 0) + 1);
      });
    }
  }
  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 7);
  if (sorted.length === 0) {
    return '<p class="no-results" style="padding:1rem 0;">Abre algunos animes o marca favoritos para calcular tus géneros favoritos.</p>';
  }
  const maxVal = sorted[0][1] || 1;
  return sorted.map(([genre, count], idx) => {
    const pct = Math.max(12, Math.round(count / maxVal * 100));
    return `
            <div class="genre-bar-row">
                <div class="genre-bar-label">
                    <span class="genre-rank">#${idx + 1}</span>
                    <span>${genre}</span>
                </div>
                <div class="genre-bar-track">
                    <div class="genre-bar-fill" style="width:${pct}%"></div>
                </div>
                <span class="genre-bar-count">${count}</span>
            </div>
        `;
  }).join("");
}
let genreBackfillRunning = false;
async function backfillMissingGenresIfNeeded() {
  if (genreBackfillRunning) return;
  const cache = loadGenresCache();
  const pool = [...history, ...favorites];
  const missing = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of pool) {
    if (!item?.title) continue;
    const key = item.url || item.title.toLowerCase().trim();
    const tKey = `t:${item.title.toLowerCase().trim()}`;
    if (seen.has(key) || cache[key] || cache[tKey]) continue;
    seen.add(key);
    missing.push(item);
    if (missing.length >= 6) break;
  }
  if (missing.length === 0) return;
  genreBackfillRunning = true;
  try {
    let updated = false;
    for (const item of missing) {
      const genres = await getAnimeGenresByTitle(item.title);
      if (genres.length > 0) {
        recordAnimeGenres(item, genres);
        updated = true;
      }
    }
    if (updated) {
      const el = document.getElementById("stats-top-genres-list");
      if (el) el.innerHTML = buildTopGenresHtml();
    }
  } finally {
    genreBackfillRunning = false;
  }
}
async function renderStatsView() {
  const container = document.getElementById("stats-dashboard-content");
  if (!container) return;
  const watchedCount = watchedEpisodes.length + getHistoricalRewatchEpisodes();
  const inProgressEntries = Object.entries(episodeProgress || {});
  const partialSeconds = inProgressEntries.reduce((acc, [, p]) => acc + (Number(p?.currentTime) || 0), 0);
  const totalMinutes = Math.round(watchedCount * 24 + partialSeconds / 60);
  const totalHours = (totalMinutes / 60).toFixed(1);
  let localFiles = [];
  try {
    localFiles = await window.api.listAllDownloads();
  } catch (_) {
  }
  const totalBytes = localFiles.reduce((acc, f) => acc + (f.size || 0), 0);
  const totalSizeLabel = totalBytes >= 1024 ** 3 ? `${(totalBytes / 1024 ** 3).toFixed(2)} GB` : `${(totalBytes / 1024 ** 2).toFixed(1)} MB`;
  const actMap = loadActivityMap();
  const { currentStreak, bestStreak, totalDays } = computeActivityStreaks(actMap);
  const ratingsMap = getAllLocalRatings();
  const ratedList = Object.values(ratingsMap).filter((r) => Number(r?.rating) > 0);
  const avgLocalRating = ratedList.length > 0 ? (ratedList.reduce((acc, r) => acc + Number(r.rating), 0) / ratedList.length).toFixed(1) : null;
  const inProgressHtml = inProgressEntries.length > 0 ? inProgressEntries.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0)).slice(0, 8).map(([epUrl, prog]) => {
    const label = decodeURIComponent(epUrl.split("/").filter(Boolean).slice(-2).join(" — ")).replace(/-/g, " ");
    return `
                    <div class="stats-progress-row">
                        <div class="stats-progress-info">
                            <span class="stats-progress-title">${label}</span>
                            <span class="stats-progress-time">${formatPlaybackTime(prog.currentTime)} / ${formatPlaybackTime(prog.duration)} (${prog.percent}%)</span>
                        </div>
                        <div class="details-progress-bar" style="margin-top:6px;">
                            <div class="details-progress-fill" style="width:${prog.percent}%"></div>
                        </div>
                    </div>
                `;
  }).join("") : '<p class="no-results" style="padding:1rem 0;">No tienes episodios a medias ahora mismo.</p>';
  container.innerHTML = `
        <div class="stats-kpi-grid">
            <div class="stats-kpi-card">
                <span class="stats-kpi-label">Episodios Completados</span>
                <strong class="stats-kpi-val">${watchedCount}</strong>
                <span class="stats-kpi-sub">Marcados como vistos</span>
            </div>
            <div class="stats-kpi-card">
                <span class="stats-kpi-label">Tiempo Estimado Visto</span>
                <strong class="stats-kpi-val">${totalHours} h</strong>
                <span class="stats-kpi-sub">~${totalMinutes} minutos en total</span>
            </div>
            <div class="stats-kpi-card">
                <span class="stats-kpi-label">Racha de Actividad</span>
                <strong class="stats-kpi-val">🔥 ${currentStreak}d</strong>
                <span class="stats-kpi-sub">Récord: ${bestStreak}d • ${totalDays} día${totalDays === 1 ? "" : "s"} activo</span>
            </div>
            <div class="stats-kpi-card">
                <span class="stats-kpi-label">Biblioteca & Descargas</span>
                <strong class="stats-kpi-val">${favorites.length} / ${localFiles.length}</strong>
                <span class="stats-kpi-sub">Favoritos / Descargas (${totalSizeLabel})${avgLocalRating ? ` • ★ ${avgLocalRating}` : ""}</span>
            </div>
        </div>

        <div class="stats-two-col">
            <div class="stats-panel-card">
                <div class="stats-panel-head">
                    <h3>📅 Mapa de Actividad (20 semanas)</h3>
                    <span class="stats-streak-pill">🏆 Récord: ${bestStreak} día${bestStreak === 1 ? "" : "s"}</span>
                </div>
                ${buildHeatmapHtml(actMap)}
            </div>

            <div class="stats-panel-card">
                <div class="stats-panel-head">
                    <h3>🎭 Top Géneros Más Vistos</h3>
                </div>
                <div id="stats-top-genres-list" class="genre-bars-list">
                    ${buildTopGenresHtml()}
                </div>
            </div>
        </div>

        <div class="stats-panel-card" style="margin-top:1.25rem;">
            <div class="stats-panel-head">
                <h3>Episodios a Medias (${inProgressEntries.length})</h3>
                <button class="scard-outline-btn" onclick="window.switchView('history')">Ir al Historial</button>
            </div>
            <div class="stats-progress-list">${inProgressHtml}</div>
        </div>
    `;
  backfillMissingGenresIfNeeded();
}
const favoriteNewEpisodeAlerts = /* @__PURE__ */ new Map();
function loadKnownEpMap() {
  try {
    return JSON.parse(localStorage.getItem("fav-known-episodes") || "{}");
  } catch (_) {
    return {};
  }
}
function saveKnownEpMap(map) {
  localStorage.setItem("fav-known-episodes", JSON.stringify(map));
}
function recordKnownEpisodesForAnime(url, count) {
  if (!url || !Number.isFinite(count) || count <= 0) return;
  const map = loadKnownEpMap();
  map[url] = count;
  saveKnownEpMap(map);
  if (favoriteNewEpisodeAlerts.has(url)) {
    favoriteNewEpisodeAlerts.delete(url);
    updateFavoritesNewDot();
  }
}
function updateFavoritesNewDot() {
  const dot = document.getElementById("fav-new-dot");
  if (!dot) return;
  dot.style.display = favoriteNewEpisodeAlerts.size > 0 ? "inline-block" : "none";
}
async function checkFavoritesForNewEpisodes() {
  if (!Array.isArray(favorites) || favorites.length === 0) return;
  const knownMap = loadKnownEpMap();
  const toCheck = favorites.slice(0, 6);
  const updatedNames = [];
  for (const fav of toCheck) {
    if (!fav?.url) continue;
    try {
      const res = await window.api.getAnimeInfo(fav.url);
      const total = res?.data?.episodes?.length || 0;
      if (total === 0) continue;
      const prev = knownMap[fav.url];
      if (typeof prev === "number" && total > prev) {
        const diff = total - prev;
        favoriteNewEpisodeAlerts.set(fav.url, diff);
        updatedNames.push(`${fav.title} (+${diff})`);
      } else if (typeof prev !== "number") {
        knownMap[fav.url] = total;
      }
    } catch (_) {
    }
  }
  saveKnownEpMap(knownMap);
  updateFavoritesNewDot();
  if (updatedNames.length > 0) {
    showToast(`🔔 Episodios nuevos en Favoritos: ${updatedNames.slice(0, 2).join(", ")}`, "success");
  }
}
const RECENT_SEARCHES_KEY = "recent-searches";
function getRecentSearches() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
}
function addRecentSearch(query) {
  const clean = (query || "").trim();
  if (clean.length < 2) return;
  let list = getRecentSearches().filter((q) => q.toLowerCase() !== clean.toLowerCase());
  list.unshift(clean);
  if (list.length > 8) list = list.slice(0, 8);
  localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list));
}
function removeRecentSearch(query) {
  const list = getRecentSearches().filter((q) => q !== query);
  localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list));
}
function clearRecentSearches() {
  localStorage.setItem(RECENT_SEARCHES_KEY, "[]");
}
const COLLECTIONS_KEY = "anime-collections";
function getCollections() {
  try {
    const raw = localStorage.getItem(COLLECTIONS_KEY);
    if (!raw) {
      const defaults = [
        { id: "col-top", name: "Joyas 10/10", emoji: "🔥", items: [] },
        { id: "col-movies", name: "Películas", emoji: "🎬", items: [] }
      ];
      localStorage.setItem(COLLECTIONS_KEY, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}
function saveCollections(list) {
  localStorage.setItem(COLLECTIONS_KEY, JSON.stringify(list));
}
function createCollection(name, emoji = "📁") {
  const clean = (name || "").trim();
  if (!clean) return null;
  const list = getCollections();
  const col = {
    id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: clean,
    emoji: (emoji || "📁").trim(),
    items: []
  };
  list.push(col);
  saveCollections(list);
  return col;
}
function deleteCollection(id) {
  const list = getCollections().filter((c) => c.id !== id);
  saveCollections(list);
}
function toggleAnimeInCollection(collectionId, anime) {
  if (!anime || !anime.url) return false;
  const list = getCollections();
  const col = list.find((c) => c.id === collectionId);
  if (!col) return false;
  const idx = col.items.findIndex((i) => i.url === anime.url);
  let added = false;
  if (idx === -1) {
    col.items.unshift({
      title: anime.title,
      url: anime.url,
      image: anime.image,
      type: anime.type || "Anime",
      source: anime.source || ""
    });
    added = true;
  } else {
    col.items.splice(idx, 1);
    added = false;
  }
  saveCollections(list);
  return added;
}
function getAnimeCollectionIds(url) {
  if (!url) return [];
  return getCollections().filter((c) => c.items.some((i) => i.url === url)).map((c) => c.id);
}
const NOTES_KEY = "anime-notes";
function loadNotesMap() {
  try {
    return JSON.parse(localStorage.getItem(NOTES_KEY) || "{}");
  } catch (_) {
    return {};
  }
}
function noteKeyForAnime(anime) {
  if (!anime) return "";
  return anime.url || (anime.title || "").toLowerCase().trim();
}
function getAnimeNote(anime) {
  const key = noteKeyForAnime(anime);
  if (!key) return "";
  const map = loadNotesMap();
  return map[key]?.text || "";
}
function saveAnimeNote(anime, text) {
  const key = noteKeyForAnime(anime);
  if (!key) return;
  const map = loadNotesMap();
  const trimmed = (text || "").trim();
  if (!trimmed) {
    delete map[key];
  } else {
    map[key] = { text, updatedAt: Date.now() };
  }
  localStorage.setItem(NOTES_KEY, JSON.stringify(map));
}
function normalizeSlugToken(value) {
  return (value || "").toString().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function parseWatchedEpisodeUrl(epUrl) {
  try {
    const parts = new URL(epUrl).pathname.split("/").filter(Boolean);
    if (parts.length === 0) return null;
    const mediaIdx = parts.findIndex((p) => p === "media");
    if (mediaIdx !== -1 && parts[mediaIdx + 1] && parts[mediaIdx + 2]) {
      const epNum = parseInt(parts[mediaIdx + 2], 10);
      if (Number.isFinite(epNum)) return { slug: normalizeSlugToken(parts[mediaIdx + 1]), epNum };
    }
    const verIdx = parts.findIndex((p) => p === "ver");
    if (verIdx !== -1 && parts[verIdx + 1]) {
      const raw = parts[verIdx + 1];
      const epMatch = raw.match(/(?:-episodio-|-)(\d+)$/i);
      if (epMatch) {
        const epNum = parseInt(epMatch[1], 10);
        const slug = normalizeSlugToken(raw.slice(0, epMatch.index));
        if (slug && Number.isFinite(epNum)) return { slug, epNum };
      }
    }
    if (parts.length >= 2 && /^\d+$/.test(parts[parts.length - 1])) {
      const epNum = parseInt(parts[parts.length - 1], 10);
      const slug = normalizeSlugToken(parts[parts.length - 2]);
      if (slug && Number.isFinite(epNum)) return { slug, epNum };
    }
  } catch (_) {
  }
  return null;
}
function findWatchedDownloadedFiles(localFiles) {
  if (!Array.isArray(localFiles) || localFiles.length === 0) return [];
  const watchedPairs = watchedEpisodes.map(parseWatchedEpisodeUrl).filter((p) => p && p.slug && p.slug.length >= 2);
  if (watchedPairs.length === 0) return [];
  return localFiles.filter((file) => {
    if (!Number.isFinite(file.episode)) return false;
    const groupToken = normalizeSlugToken(file.group);
    const nameToken = normalizeSlugToken(file.name);
    return watchedPairs.some(({ slug, epNum }) => {
      if (epNum !== file.episode) return false;
      return groupToken && groupToken !== "general" && (groupToken.includes(slug) || slug.includes(groupToken)) || nameToken && nameToken.includes(slug);
    });
  });
}
function initSceneSearchModal() {
  const openBtn = document.getElementById("scene-search-btn");
  const modal = document.getElementById("scene-search-modal");
  const closeBtn = document.getElementById("close-scene-modal");
  const dropzone = document.getElementById("scene-dropzone");
  const fileInput = document.getElementById("scene-file-input");
  const previewWrap = document.getElementById("scene-preview-wrap");
  const previewImg = document.getElementById("scene-preview-img");
  const resultsEl = document.getElementById("scene-results-list");
  if (!openBtn || !modal) return;
  const openModal = () => {
    modal.style.display = "block";
    modal.classList.add("modal-open");
  };
  const closeModal2 = () => {
    modal.style.display = "none";
    modal.classList.remove("modal-open");
  };
  openBtn.onclick = () => openModal();
  if (closeBtn) closeBtn.onclick = () => closeModal2();
  window.addEventListener("click", (e) => {
    if (e.target === modal) closeModal2();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal.style.display === "block") closeModal2();
  });
  const handleImageFile = async (file) => {
    if (!file || !file.type?.startsWith("image/")) {
      showToast("Selecciona o pega una imagen válida (PNG, JPG, WebP).", "warning");
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    if (previewImg && previewWrap) {
      previewImg.src = objectUrl;
      previewWrap.style.display = "flex";
    }
    if (resultsEl) {
      resultsEl.innerHTML = `
                <div class="scene-loading-state">
                    <div class="spinner" style="width:32px;height:32px;border-width:3px;"></div>
                    <span>Analizando escena con Trace.moe…</span>
                </div>
            `;
    }
    try {
      const matches = await searchAnimeByScene(file);
      if (!matches || matches.length === 0) {
        if (resultsEl) {
          resultsEl.innerHTML = '<p class="no-results">No se encontraron coincidencias para esta captura.</p>';
        }
        return;
      }
      if (resultsEl) {
        resultsEl.innerHTML = matches.map((m) => {
          const safeTitle = (m.title || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
          const attrTitle = (m.title || "").replace(/"/g, "&quot;");
          const simClass = m.similarity >= 87 ? "sim-high" : m.similarity >= 75 ? "sim-mid" : "sim-low";
          return `
                        <div class="scene-result-card" onclick="window.pickSceneSearchResult('${safeTitle}', ${m.mal_id})">
                            <img src="${m.previewImage}" alt="${attrTitle}" onerror="this.src='https://placehold.co/160x90?text=Escena'">
                            <div class="scene-result-info">
                                <div class="scene-result-top">
                                    <h4 title="${attrTitle}">${m.title}</h4>
                                    <span class="scene-sim-badge ${simClass}">${m.similarity}%</span>
                                </div>
                                <div class="scene-result-meta">
                                    <span>Episodio ${m.episode}</span>
                                    <span>•</span>
                                    <span>Minuto ${formatPlaybackTime(m.from)}</span>
                                </div>
                            </div>
                            <button class="player-pill-btn active" style="flex-shrink:0;">▶ Ver</button>
                        </div>
                    `;
        }).join("");
      }
    } catch (err) {
      console.error("Trace.moe error:", err);
      if (resultsEl) {
        resultsEl.innerHTML = `<p class="no-results" style="color:#f87171;">Error al buscar escena: ${err.message}</p>`;
      }
    } finally {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 15e3);
    }
  };
  window.pickSceneSearchResult = (title, malId) => {
    closeModal2();
    if (typeof window.searchAndPlayAnimeMAL === "function") {
      window.searchAndPlayAnimeMAL(title, malId);
    }
  };
  if (dropzone && fileInput) {
    dropzone.onclick = () => fileInput.click();
    fileInput.onchange = () => {
      if (fileInput.files?.[0]) {
        handleImageFile(fileInput.files[0]);
        fileInput.value = "";
      }
    };
    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("drag-over");
    });
    dropzone.addEventListener("dragleave", () => {
      dropzone.classList.remove("drag-over");
    });
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("drag-over");
      const f = e.dataTransfer?.files?.[0];
      if (f) handleImageFile(f);
    });
  }
  document.addEventListener("paste", (e) => {
    if (modal.style.display !== "block") return;
    const items = e.clipboardData?.items || [];
    for (const item of items) {
      if (item.type && item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          handleImageFile(blob);
          return;
        }
      }
    }
  });
}
const LOCAL_RATINGS_KEY = "local-anime-ratings";
const LOCAL_STATUS_META = {
  watching: { label: "Viendo", icon: "▶", color: "#38bdf8" },
  completed: { label: "Terminado", icon: "✓", color: "#34d399" },
  on_hold: { label: "Pausado", icon: "⏸", color: "#fbbf24" },
  plan_to_watch: { label: "Por ver", icon: "📌", color: "#a78bfa" },
  dropped: { label: "Abandonado", icon: "✕", color: "#f87171" }
};
function getAllLocalRatings() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_RATINGS_KEY) || "{}");
  } catch (_) {
    return {};
  }
}
function localRatingKey(anime) {
  if (!anime) return "";
  return anime.url || `t:${(anime.title || "").toLowerCase().trim()}`;
}
function getLocalAnimeRating(anime) {
  if (!anime) return { rating: 0, status: "" };
  const map = getAllLocalRatings();
  const byUrl = anime.url ? map[anime.url] : null;
  const byTitle = anime.title ? map[`t:${anime.title.toLowerCase().trim()}`] : null;
  const entry = byUrl || byTitle || {};
  return {
    rating: Number(entry.rating) || 0,
    status: entry.status || ""
  };
}
function setLocalAnimeRating(anime, patch = {}) {
  const key = localRatingKey(anime);
  if (!key) return { rating: 0, status: "" };
  const map = getAllLocalRatings();
  const cur = getLocalAnimeRating(anime);
  const next = {
    rating: patch.rating !== void 0 ? Math.max(0, Math.min(10, parseInt(patch.rating, 10) || 0)) : cur.rating,
    status: patch.status !== void 0 ? String(patch.status || "") : cur.status,
    title: anime.title || "",
    updatedAt: Date.now()
  };
  if (next.rating === 0 && !next.status) {
    delete map[key];
    if (anime.title) delete map[`t:${anime.title.toLowerCase().trim()}`];
  } else {
    map[key] = next;
    if (anime.title) map[`t:${anime.title.toLowerCase().trim()}`] = next;
  }
  localStorage.setItem(LOCAL_RATINGS_KEY, JSON.stringify(map));
  return next;
}
const DISMISSED_CW_KEY = "dismissed-continue-watching";
function getDismissedContinueSet() {
  try {
    const arr = JSON.parse(localStorage.getItem(DISMISSED_CW_KEY) || "[]");
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (_) {
    return /* @__PURE__ */ new Set();
  }
}
function dismissContinueWatchingItem(animeUrl) {
  if (!animeUrl) return;
  const set = getDismissedContinueSet();
  set.add(animeUrl);
  localStorage.setItem(DISMISSED_CW_KEY, JSON.stringify(Array.from(set).slice(-50)));
  renderContinueWatchingStrip();
}
function unDismissContinueWatchingItem(animeUrl) {
  if (!animeUrl) return;
  const set = getDismissedContinueSet();
  if (set.delete(animeUrl)) {
    localStorage.setItem(DISMISSED_CW_KEY, JSON.stringify(Array.from(set)));
  }
}
function renderContinueWatchingStrip() {
  const section = document.getElementById("continue-watching-section");
  const strip = document.getElementById("continue-watching-strip");
  if (!section || !strip) return;
  const dismissed = getDismissedContinueSet();
  const progressEntries = Object.entries(episodeProgress || {}).filter(([, p]) => p && Number(p.percent) >= 1 && Number(p.percent) < 92).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
  const cards = [];
  const seenAnimeUrls = /* @__PURE__ */ new Set();
  for (const [epUrl, prog] of progressEntries) {
    const parsed = parseWatchedEpisodeUrl(epUrl);
    if (!parsed) continue;
    const matchedAnime = history.find((h) => {
      if (!h?.url) return false;
      const hSlug = normalizeSlugToken(h.url.split("/").filter(Boolean).pop());
      const tSlug = normalizeSlugToken(h.title);
      return hSlug === parsed.slug || hSlug.includes(parsed.slug) || parsed.slug.includes(hSlug) || tSlug === parsed.slug;
    });
    if (matchedAnime && !seenAnimeUrls.has(matchedAnime.url) && !dismissed.has(matchedAnime.url)) {
      seenAnimeUrls.add(matchedAnime.url);
      cards.push({
        anime: matchedAnime,
        epNum: parsed.epNum,
        epUrl,
        percent: prog.percent,
        timeLabel: `${formatPlaybackTime(prog.currentTime)} / ${formatPlaybackTime(prog.duration)}`
      });
    }
    if (cards.length >= 10) break;
  }
  for (const h of history) {
    if (cards.length >= 8) break;
    if (!h?.url || seenAnimeUrls.has(h.url) || dismissed.has(h.url)) continue;
    seenAnimeUrls.add(h.url);
    cards.push({
      anime: h,
      epNum: null,
      epUrl: null,
      percent: 0,
      timeLabel: "Continuar serie"
    });
  }
  if (cards.length === 0) {
    section.style.display = "none";
    strip.innerHTML = "";
    return;
  }
  section.style.display = "block";
  strip.innerHTML = cards.map((c) => {
    const safeUrl = (c.anime.url || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const safeTitle = (c.anime.title || "").replace(/"/g, "&quot;");
    const epBadge = c.epNum ? `Ep. ${c.epNum}` : "Reciente";
    return `
            <div class="cw-card" onclick="window.showAnimeInfo('${safeUrl}')">
                <button class="cw-dismiss-btn" onclick="event.stopPropagation(); window.dismissContinueWatching('${safeUrl}')" title="Quitar de Continuar Viendo">×</button>
                <div class="cw-thumb">
                    <img src="${c.anime.image}" alt="${safeTitle}" loading="lazy" onerror="this.src='https://placehold.co/320x180?text=Anime'">
                    <div class="cw-play-badge">▶</div>
                    <span class="cw-ep-pill">${epBadge}</span>
                    ${c.percent > 0 ? `<div class="cw-progress-bar"><div class="cw-progress-fill" style="width:${c.percent}%"></div></div>` : ""}
                </div>
                <div class="cw-info">
                    <h4 title="${safeTitle}">${c.anime.title}</h4>
                    <span class="cw-meta">${c.timeLabel}${c.percent > 0 ? ` • ${c.percent}%` : ""}</span>
                </div>
            </div>
        `;
  }).join("");
}
window.dismissContinueWatching = (url) => dismissContinueWatchingItem(url);
async function renderAnimeThemesSection(malId, animeTitle, containerEl) {
  if (!containerEl || !malId || !window.api?.getAnimeThemes) return;
  try {
    const res = await window.api.getAnimeThemes(malId);
    if (!containerEl.isConnected) return;
    const openings = res?.openings || [];
    const endings = res?.endings || [];
    if (openings.length === 0 && endings.length === 0) {
      containerEl.innerHTML = "";
      return;
    }
    const ytIconSvg = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z"/></svg>`;
    const buildItemHtml = (item, kind) => {
      const q = encodeURIComponent(`${animeTitle} ${kind} ${item.title} ${item.artist || ""}`.trim());
      const ytUrl = `https://www.youtube.com/results?search_query=${q}`;
      const safeYt = ytUrl.replace(/'/g, "\\'");
      const isOp = kind === "OP";
      const cleanTitle = (item.title || "").replace(/"/g, "&quot;");
      return `
                <div class="theme-song-row ${isOp ? "row-op" : "row-ed"}">
                    <div class="theme-kind-badge ${isOp ? "kind-op" : "kind-ed"}">
                        <span class="theme-kind-lbl">${kind}</span>
                        <span class="theme-kind-num">${item.index}</span>
                    </div>
                    <div class="theme-song-text">
                        <strong title="${cleanTitle}">${item.title}</strong>
                        <div class="theme-song-meta">
                            ${item.artist ? `<span class="theme-artist">${item.artist}</span>` : ""}
                            ${item.eps ? `<span class="theme-eps-pill">${item.eps}</span>` : ""}
                        </div>
                    </div>
                    <button type="button" class="theme-yt-btn" onclick="window.openExternalUrl('${safeYt}')" title="Buscar y escuchar en YouTube">
                        ${ytIconSvg}
                        <span>Escuchar</span>
                    </button>
                </div>
            `;
    };
    containerEl.innerHTML = `
            <div class="themes-section-card">
                <div class="themes-section-head">
                    <div class="themes-head-title">
                        <span class="themes-head-icon">
                            <svg viewBox="0 0 24 24" width="17" height="17"><path fill="currentColor" d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>
                        </span>
                        <h3>Openings y Endings</h3>
                    </div>
                    <div class="themes-head-pills">
                        ${openings.length > 0 ? `<span class="themes-count-pill pill-op">${openings.length} OP</span>` : ""}
                        ${endings.length > 0 ? `<span class="themes-count-pill pill-ed">${endings.length} ED</span>` : ""}
                    </div>
                </div>
                <div class="themes-columns ${openings.length === 0 || endings.length === 0 ? "single-col" : ""}">
                    ${openings.length > 0 ? `
                        <div class="themes-col">
                            <div class="themes-col-header"><span class="col-dot dot-op"></span>Openings</div>
                            <div class="themes-col-list">${openings.slice(0, 8).map((o) => buildItemHtml(o, "OP")).join("")}</div>
                        </div>
                    ` : ""}
                    ${endings.length > 0 ? `
                        <div class="themes-col">
                            <div class="themes-col-header"><span class="col-dot dot-ed"></span>Endings</div>
                            <div class="themes-col-list">${endings.slice(0, 8).map((e) => buildItemHtml(e, "ED")).join("")}</div>
                        </div>
                    ` : ""}
                </div>
            </div>
        `;
  } catch (_) {
    if (containerEl.isConnected) containerEl.innerHTML = "";
  }
}
window.openExternalUrl = (url) => {
  if (window.api?.openExternalUrl) {
    window.api.openExternalUrl(url);
  } else {
    window.open(url, "_blank");
  }
};
function getExternalPlayerConfig() {
  return {
    preferred: localStorage.getItem("external-player-pref") || "auto",
    customPath: localStorage.getItem("external-player-path") || ""
  };
}
async function openInExternalPlayer({ target, title = "", referer = "" } = {}) {
  if (!target) {
    showToast("No hay archivo o enlace directo para abrir externamente.", "warning");
    return;
  }
  const cfg = getExternalPlayerConfig();
  try {
    const res = await window.api.openExternalPlayer({
      target,
      preferred: cfg.preferred,
      customPath: cfg.customPath,
      title,
      referer
    });
    if (res?.ok) {
      showToast(`▶ Abriendo en ${res.player}...`, "success");
    } else {
      showToast(res?.error || "No se pudo abrir el reproductor externo.", "error");
    }
  } catch (e) {
    showToast("Error al abrir reproductor externo: " + e.message, "error");
  }
}
function isFillerGuideEnabled() {
  return localStorage.getItem("show-filler-guide") !== "false";
}
function isEpisodeTitlesEnabled() {
  return localStorage.getItem("show-episode-titles") !== "false";
}
const REWATCH_KEY = "anime-rewatch-counts";
const REWATCH_HIST_EPS_KEY = "historical-rewatch-episodes";
function loadRewatchMap() {
  try {
    return JSON.parse(localStorage.getItem(REWATCH_KEY) || "{}");
  } catch (_) {
    return {};
  }
}
function rewatchKey(anime) {
  if (!anime) return "";
  return anime.url || `t:${(anime.title || "").toLowerCase().trim()}`;
}
function getRewatchCount(anime) {
  if (!anime) return 0;
  const map = loadRewatchMap();
  const byUrl = anime.url ? map[anime.url] : null;
  const byTitle = anime.title ? map[`t:${anime.title.toLowerCase().trim()}`] : null;
  return Number((byUrl || byTitle)?.count) || 0;
}
function getHistoricalRewatchEpisodes() {
  return parseInt(localStorage.getItem(REWATCH_HIST_EPS_KEY) || "0", 10) || 0;
}
function recordAnimeRewatch(anime, completedEpCount = 0) {
  const key = rewatchKey(anime);
  if (!key) return 0;
  const map = loadRewatchMap();
  const nextCount = getRewatchCount(anime) + 1;
  const entry = { count: nextCount, lastRewatchAt: Date.now(), title: anime.title || "" };
  map[key] = entry;
  if (anime.title) map[`t:${anime.title.toLowerCase().trim()}`] = entry;
  localStorage.setItem(REWATCH_KEY, JSON.stringify(map));
  if (completedEpCount > 0) {
    const prevHist = getHistoricalRewatchEpisodes();
    localStorage.setItem(REWATCH_HIST_EPS_KEY, String(prevHist + completedEpCount));
  }
  return nextCount;
}
let studioModalState = { id: null, name: "", page: 1, hasNextPage: false, loading: false };
function initStudioCatalogModal() {
  const modal = document.getElementById("studio-catalog-modal");
  const closeBtn = document.getElementById("close-studio-modal");
  const loadMoreBtn = document.getElementById("studio-load-more-btn");
  if (!modal) return;
  const closeModal2 = () => {
    modal.style.display = "none";
    modal.classList.remove("modal-open");
  };
  if (closeBtn) closeBtn.onclick = closeModal2;
  window.addEventListener("click", (e) => {
    if (e.target === modal) closeModal2();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal.style.display === "block") closeModal2();
  });
  if (loadMoreBtn) {
    loadMoreBtn.onclick = () => {
      if (studioModalState.hasNextPage && !studioModalState.loading) {
        loadStudioPage(studioModalState.page + 1, true);
      }
    };
  }
  window.pickStudioAnimeResult = (title, malId) => {
    closeModal2();
    if (typeof window.searchAndPlayAnimeMAL === "function") {
      window.searchAndPlayAnimeMAL(title, malId);
    }
  };
}
async function loadStudioPage(page = 1, append = false) {
  const grid = document.getElementById("studio-catalog-grid");
  const loadMoreWrap = document.getElementById("studio-load-more-wrap");
  const subEl = document.getElementById("studio-modal-subtitle");
  if (!grid || !studioModalState.id) return;
  studioModalState.loading = true;
  if (!append) {
    grid.innerHTML = `<div class="scene-loading-state" style="grid-column:1/-1;"><div class="spinner" style="width:32px;height:32px;border-width:3px;"></div><span>Cargando animes de ${studioModalState.name}…</span></div>`;
  }
  if (loadMoreWrap) loadMoreWrap.style.display = "none";
  try {
    const res = await getStudioAnime(studioModalState.id, page);
    studioModalState.page = page;
    studioModalState.hasNextPage = res.hasNextPage;
    const items = res.data || [];
    if (!append) grid.innerHTML = "";
    if (items.length === 0 && !append) {
      grid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No se encontraron animes para este estudio.</p>';
      return;
    }
    const cardsHtml = items.map((item) => {
      const title = item.title || "Sin título";
      const safeTitle = title.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
      const attrTitle = title.replace(/"/g, "&quot;");
      const img = item.images?.jpg?.large_image_url || item.images?.jpg?.image_url || "https://placehold.co/300x420?text=Anime";
      const score = item.score && item.score !== "N/A" ? `★ ${item.score}` : "";
      return `
                <div class="studio-anime-card" onclick="window.pickStudioAnimeResult('${safeTitle}', ${item.mal_id})">
                    <div class="studio-anime-thumb">
                        <img src="${img}" alt="${attrTitle}" loading="lazy" onerror="this.src='https://placehold.co/300x420?text=Anime'">
                        ${score ? `<span class="studio-score-pill">${score}</span>` : ""}
                    </div>
                    <div class="studio-anime-info">
                        <h4 title="${attrTitle}">${title}</h4>
                        <span>${item.type || "TV"}${item.year ? ` • ${item.year}` : ""}${item.episodes && item.episodes !== "?" ? ` • ${item.episodes} eps` : ""}</span>
                    </div>
                </div>
            `;
    }).join("");
    grid.insertAdjacentHTML("beforeend", cardsHtml);
    if (subEl) subEl.textContent = `Mejores animes producidos por ${res.name || studioModalState.name}`;
    if (loadMoreWrap) loadMoreWrap.style.display = res.hasNextPage ? "flex" : "none";
  } catch (e) {
    if (!append) grid.innerHTML = `<p class="no-results" style="grid-column:1/-1;color:#f87171;">Error al cargar catálogo: ${e.message}</p>`;
  } finally {
    studioModalState.loading = false;
  }
}
function openStudioCatalogModal(studioId, studioName) {
  const modal = document.getElementById("studio-catalog-modal");
  const titleEl = document.getElementById("studio-modal-title");
  if (!modal || !studioId) return;
  studioModalState = { id: studioId, name: studioName || "Estudio", page: 1, hasNextPage: false, loading: false };
  if (titleEl) titleEl.textContent = `🎬 ${studioName || "Estudio de Animación"}`;
  modal.style.display = "block";
  modal.classList.add("modal-open");
  loadStudioPage(1, false);
}
window.openStudioCatalog = (id, name) => openStudioCatalogModal(id, name);
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function base64ToUtf8(b64) {
  const norm = b64.replace(/-/g, "+").replace(/_/g, "/");
  const pad = norm.length % 4 ? "=".repeat(4 - norm.length % 4) : "";
  const bin = atob(norm + pad);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
function encodeCollectionShareCode({ name, emoji = "⭐", items = [] }) {
  const compact = {
    v: 1,
    n: String(name || "Recomendados").slice(0, 60),
    e: String(emoji || "⭐").slice(0, 4),
    i: (Array.isArray(items) ? items : []).filter((x) => x && x.title && x.url).slice(0, 80).map((x) => [
      String(x.title || ""),
      String(x.url || ""),
      String(x.image || ""),
      String(x.type || "Anime"),
      String(x.source || "")
    ])
  };
  return "A1V-LIST:" + utf8ToBase64(JSON.stringify(compact));
}
function decodeCollectionShareCode(rawCode) {
  const trimmed = String(rawCode || "").trim();
  const match = trimmed.match(/A1V-LIST:([A-Za-z0-9\-_=]+)/);
  if (!match) {
    throw new Error('Código inválido. Debe empezar con "A1V-LIST:".');
  }
  const parsed = JSON.parse(base64ToUtf8(match[1]));
  if (!parsed || !Array.isArray(parsed.i) || parsed.i.length === 0) {
    throw new Error("El código no contiene animes válidos.");
  }
  const items = parsed.i.filter((row) => Array.isArray(row) && row[0] && row[1]).map((row) => ({
    title: String(row[0]),
    url: String(row[1]),
    image: String(row[2] || ""),
    type: String(row[3] || "Anime"),
    source: String(row[4] || "")
  }));
  if (items.length === 0) {
    throw new Error("No se encontraron animes en la lista compartida.");
  }
  return {
    name: String(parsed.n || "Lista Compartida").slice(0, 60),
    emoji: String(parsed.e || "🤝").slice(0, 4),
    items
  };
}
function importSharedCollectionCode(rawCode) {
  const decoded = decodeCollectionShareCode(rawCode);
  const list = getCollections();
  const col = {
    id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: decoded.name,
    emoji: decoded.emoji || "🤝",
    items: decoded.items
  };
  list.push(col);
  localStorage.setItem("anime-collections", JSON.stringify(list));
  return col;
}
function initOfflineModeDetector() {
  const banner = document.getElementById("offline-status-banner");
  const goDlBtn = document.getElementById("offline-go-downloads-btn");
  if (!banner) return;
  if (goDlBtn) {
    goDlBtn.onclick = () => {
      if (typeof window.switchView === "function") window.switchView("downloads");
    };
  }
  const updateState = (isOnline, announce = true) => {
    document.body.classList.toggle("is-offline", !isOnline);
    banner.style.display = isOnline ? "none" : "flex";
    if (!isOnline) {
      if (announce) showToast("📡 Sin conexión — Modo Offline activo", "warning");
    } else if (announce) {
      showToast("🟢 Conexión a internet restaurada", "success");
    }
  };
  window.addEventListener("offline", () => updateState(false, true));
  window.addEventListener("online", () => updateState(true, true));
  if (!navigator.onLine) {
    updateState(false, false);
    setTimeout(() => {
      if (!navigator.onLine && typeof window.switchView === "function") {
        window.switchView("downloads");
      }
    }, 500);
  }
}
const PROFILES_KEY = "a1v-profiles";
const ACTIVE_PROFILE_KEY = "a1v-active-profile";
const PROFILE_SCOPED_KEYS = [
  "anime-favorites",
  "anime-history",
  "watched-episodes",
  "episode-progress",
  "anime-collections",
  "anime-notes",
  "local-anime-ratings",
  "recent-searches",
  "app-theme",
  "active-watch-days",
  "active-watch-activity",
  "anime-genres-cache",
  "anime-rewatch-counts",
  "historical-rewatch-episodes",
  "fav-known-episodes",
  "dismissed-continue-watching",
  "preferred-variant",
  "preferred-stream-variant",
  "mal-auth"
];
function getProfiles() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PROFILES_KEY) || "[]");
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch (_) {
  }
  const initial = [{ id: "default", name: "Principal", avatar: "😎", createdAt: Date.now() }];
  localStorage.setItem(PROFILES_KEY, JSON.stringify(initial));
  localStorage.setItem(ACTIVE_PROFILE_KEY, "default");
  return initial;
}
function saveProfiles(list) {
  localStorage.setItem(PROFILES_KEY, JSON.stringify(list));
}
function getActiveProfile() {
  const list = getProfiles();
  const activeId = localStorage.getItem(ACTIVE_PROFILE_KEY) || list[0].id;
  return list.find((p) => p.id === activeId) || list[0];
}
function snapshotProfileData(profileId) {
  if (!profileId) return;
  const data = {};
  for (const k of PROFILE_SCOPED_KEYS) {
    const v = localStorage.getItem(k);
    if (v !== null) data[k] = v;
  }
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("mal-relation-")) {
      data[k] = localStorage.getItem(k);
    }
  }
  localStorage.setItem(`a1v-profile-data-${profileId}`, JSON.stringify(data));
}
function clearProfileScopedStorage() {
  for (const k of PROFILE_SCOPED_KEYS) {
    localStorage.removeItem(k);
  }
  const toRemove = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("mal-relation-")) toRemove.push(k);
  }
  toRemove.forEach((k) => localStorage.removeItem(k));
}
function restoreProfileData(profileId) {
  clearProfileScopedStorage();
  try {
    const raw = localStorage.getItem(`a1v-profile-data-${profileId}`);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data && typeof data === "object") {
      for (const [k, v] of Object.entries(data)) {
        if (typeof v === "string") localStorage.setItem(k, v);
      }
    }
  } catch (_) {
  }
}
function switchLocalProfile(targetId) {
  const list = getProfiles();
  const target = list.find((p) => p.id === targetId);
  if (!target) return;
  const current = getActiveProfile();
  if (current.id === target.id) return;
  snapshotProfileData(current.id);
  restoreProfileData(target.id);
  localStorage.setItem(ACTIVE_PROFILE_KEY, target.id);
  showToast(`Cambiando al perfil "${target.name}"...`, "info");
  setTimeout(() => window.location.reload(), 350);
}
function createLocalProfile(name, avatar = "🦊", switchNow = true) {
  const clean = String(name || "").trim().slice(0, 24);
  if (!clean) return null;
  const list = getProfiles();
  const created = {
    id: `prof-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: clean,
    avatar: String(avatar || "🦊").trim().slice(0, 4),
    createdAt: Date.now()
  };
  list.push(created);
  saveProfiles(list);
  if (switchNow) {
    switchLocalProfile(created.id);
  }
  return created;
}
function deleteLocalProfile(id) {
  const list = getProfiles();
  if (list.length <= 1) {
    showToast("Debes mantener al menos un perfil activo.", "warning");
    return false;
  }
  const current = getActiveProfile();
  const remaining = list.filter((p) => p.id !== id);
  saveProfiles(remaining);
  localStorage.removeItem(`a1v-profile-data-${id}`);
  if (current.id === id) {
    restoreProfileData(remaining[0].id);
    localStorage.setItem(ACTIVE_PROFILE_KEY, remaining[0].id);
    setTimeout(() => window.location.reload(), 300);
  }
  return true;
}
function initLocalProfilesModal() {
  const openBtn = document.getElementById("profile-switcher-btn");
  const modal = document.getElementById("profiles-modal");
  const closeBtn = document.getElementById("close-profiles-modal");
  const listEl = document.getElementById("profiles-list");
  const createBtn = document.getElementById("create-profile-btn");
  const nameInput = document.getElementById("new-profile-name");
  const avatarInput = document.getElementById("new-profile-avatar");
  const updateTriggerBadge = () => {
    const active = getActiveProfile();
    if (openBtn) {
      const avatarEl = openBtn.querySelector(".profile-pill-avatar");
      const nameEl = openBtn.querySelector(".profile-pill-name");
      if (avatarEl) avatarEl.textContent = active.avatar || "😎";
      if (nameEl) nameEl.textContent = active.name || "Principal";
    }
  };
  const renderProfilesList = () => {
    if (!listEl) return;
    const profiles = getProfiles();
    const active = getActiveProfile();
    listEl.innerHTML = profiles.map((p) => {
      const isActive = p.id === active.id;
      return `
                <div class="profile-row-card ${isActive ? "is-active" : ""}">
                    <div class="profile-row-left" onclick="window.switchLocalProfile('${p.id}')">
                        <span class="profile-row-avatar">${p.avatar || "😎"}</span>
                        <div class="profile-row-info">
                            <strong>${p.name}</strong>
                            <span>${isActive ? "Perfil activo ahora" : "Haz clic para cambiar"}</span>
                        </div>
                    </div>
                    <div class="profile-row-actions">
                        ${isActive ? '<span class="profile-active-pill">✓ Activo</span>' : `<button type="button" class="player-pill-btn active" onclick="window.switchLocalProfile('${p.id}')">Usar</button>`}
                        ${profiles.length > 1 ? `<button type="button" class="player-pill-btn dl-del-btn" onclick="window.deleteLocalProfileConfirm('${p.id}', this)" title="Eliminar perfil">🗑</button>` : ""}
                    </div>
                </div>
            `;
    }).join("");
  };
  const openModal = () => {
    if (!modal) return;
    renderProfilesList();
    modal.style.display = "block";
    modal.classList.add("modal-open");
  };
  const closeModal2 = () => {
    if (!modal) return;
    modal.style.display = "none";
    modal.classList.remove("modal-open");
  };
  if (openBtn) openBtn.onclick = openModal;
  if (closeBtn) closeBtn.onclick = closeModal2;
  window.addEventListener("click", (e) => {
    if (e.target === modal) closeModal2();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal && modal.style.display === "block") closeModal2();
  });
  if (createBtn) {
    createBtn.onclick = () => {
      const name = (nameInput?.value || "").trim();
      const avatar = (avatarInput?.value || "🦊").trim();
      if (!name) {
        showToast("Escribe un nombre para el nuevo perfil.", "warning");
        return;
      }
      createLocalProfile(name, avatar, true);
    };
  }
  window.switchLocalProfile = (id) => switchLocalProfile(id);
  window.deleteLocalProfileConfirm = (id, btn) => {
    if (!btn.classList.contains("confirming")) {
      btn.classList.add("confirming");
      btn.textContent = "¿Borrar?";
      setTimeout(() => {
        if (btn.isConnected) {
          btn.classList.remove("confirming");
          btn.textContent = "🗑";
        }
      }, 3500);
      return;
    }
    if (deleteLocalProfile(id)) {
      showToast("Perfil eliminado", "info");
      renderProfilesList();
      updateTriggerBadge();
    }
  };
  updateTriggerBadge();
}
function initRendererDiagnostics() {
  window.addEventListener("error", (event) => {
    window.api?.diagLog?.({
      level: "ERROR",
      scope: "renderer",
      message: `${event.message || "JS Error"} (${event.filename || ""}:${event.lineno || 0})`
    });
  });
  window.addEventListener("unhandledrejection", (event) => {
    const msg = event.reason?.stack || event.reason?.message || String(event.reason || "Unhandled rejection");
    window.api?.diagLog?.({
      level: "ERROR",
      scope: "renderer-promise",
      message: msg
    });
  });
}
function createAnimeCardHtml(anime, isHistoryContext = false) {
  const isWatched = history.some((h) => h.url === anime.url);
  const newEpsCount = favoriteNewEpisodeAlerts.get(anime.url) || 0;
  const localRate = getLocalAnimeRating(anime);
  const localStatusInfo = localRate.status ? LOCAL_STATUS_META[localRate.status] : null;
  const safeUrl = (anime.url || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const safeTitleAttr = (anime.title || "").replace(/"/g, "&quot;");
  const sourceLabel = anime.source && !["json", "html"].includes(String(anime.source).toLowerCase()) ? anime.source : "";
  const deleteBtn = isHistoryContext ? `
        <button class="delete-history-btn" onclick="event.stopPropagation(); window.deleteHistoryItem('${safeUrl}')" title="Borrar del historial">
            <svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
        </button>
    ` : "";
  const leftBadge = newEpsCount > 0 ? `<span class="card-badge card-badge-new">+${newEpsCount} nuevo${newEpsCount > 1 ? "s" : ""}</span>` : localRate.rating > 0 ? `<span class="card-badge card-badge-rating">★ ${localRate.rating}</span>` : isWatched ? '<span class="card-badge card-badge-watched">✓ Visto</span>' : "<span></span>";
  const rightBadge = localStatusInfo ? `<span class="card-badge card-badge-status" style="border-color:${localStatusInfo.color}66;color:${localStatusInfo.color};">${localStatusInfo.icon} ${localStatusInfo.label}</span>` : sourceLabel ? `<span class="card-badge card-badge-source">${sourceLabel}</span>` : "";
  return `
        <div class="anime-card cinema-card" onclick="window.showAnimeInfo('${safeUrl}')">
            ${deleteBtn}
            <div class="anime-card-media">
                <img src="${anime.image}" alt="${safeTitleAttr}" loading="lazy" onerror="this.src='https://placehold.co/400x600?text=Sin+Imagen'">
                <div class="card-top-badges">
                    ${leftBadge}
                    ${rightBadge}
                </div>
                <div class="card-play-overlay">
                    <div class="card-play-circle">
                        <svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>
                    </div>
                </div>
                <div class="card-bottom-info">
                    <h3 title="${safeTitleAttr}">${anime.title}</h3>
                    <div class="card-bottom-meta">
                        <span class="type-pill">${anime.type || "Anime"}</span>
                        ${anime.year ? `<span class="year-pill">• ${anime.year}</span>` : ""}
                    </div>
                </div>
            </div>
        </div>
    `;
}
function renderResults(results, targetGrid, currentPage2, resultsPerPage2, infoId) {
  targetGrid.innerHTML = "";
  if (results.length === 0) {
    targetGrid.innerHTML = '<p class="no-results">No se encontraron resultados.</p>';
    const info2 = document.getElementById(infoId);
    if (info2) info2.innerText = `Página 0 de 0`;
    return;
  }
  const totalPages = Math.ceil(results.length / resultsPerPage2);
  const start = (currentPage2 - 1) * resultsPerPage2;
  const end = start + resultsPerPage2;
  const paginatedResults = results.slice(start, end);
  targetGrid.innerHTML = paginatedResults.map((anime) => createAnimeCardHtml(anime)).join("");
  const info = document.getElementById(infoId);
  if (info) info.innerText = `Página ${currentPage2} de ${totalPages}`;
}
function renderSkeleton(container, count = 12) {
  container.innerHTML = Array.from({ length: count }, () => `
        <div class="anime-card skeleton-card">
            <div class="skeleton skeleton-img"></div>
            <div class="info">
                <div class="skeleton skeleton-title"></div>
                <div class="skeleton skeleton-meta"></div>
            </div>
        </div>
    `).join("");
}
function buildEpisodeDownloadSlot(ep, animeTitle, isDownloaded, downloadState) {
  `${animeTitle}-${ep.number}`;
  let inner = "";
  if (downloadState) {
    inner = `
        <button class="btn-download downloading" disabled title="Descargando (${downloadState.progress}%)">
            <svg class="spin" viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 2a10 10 0 0 0-10 10a10 10 0 0 0 10 10a10 10 0 0 0 10-10A10 10 0 0 0 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8s8 3.59 8 8s-3.59 8-8 8zm.5-13H11v6l5.25 3.15l.75-1.23L12.5 12.5V7z"/></svg>
            <span style="font-size:10px;font-weight:bold;margin-left:2px;">${downloadState.progress}%</span>
        </button>`;
  } else if (isDownloaded) {
    inner = `
        <button class="btn-download" style="color:#ff4444;border-color:rgba(255,68,68,0.3);" onclick="window.deleteLocalEpisode(${ep.number}, this)" title="Eliminar archivo descargado">
            <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
        </button>`;
  } else {
    const safeUrl = (ep.url || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const safeTitle = (animeTitle || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/"/g, "&quot;");
    inner = `
        <button class="btn-download" onclick="window.startDownload('${safeUrl}', '${safeTitle}', ${ep.number})" title="Descargar">
            <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
        </button>`;
  }
  const attrTitle = (animeTitle || "").replace(/"/g, "&quot;");
  return `<div class="ep-dl-slot" data-ep-url="${ep.url}" data-anime-title="${attrTitle}">${inner}</div>`;
}
const searchInput = document.getElementById("search-input");
const searchButton = document.getElementById("search-button");
const providerSelect = document.getElementById("provider-select");
const headerProviderSelect = document.getElementById("header-provider-select");
const homeView = document.getElementById("home-view");
const infoView = document.getElementById("info-view");
const animeDetails = document.getElementById("anime-details");
const playerModal = document.getElementById("player-modal");
const closeModal = document.querySelector(".close-modal");
const videoContainer = document.getElementById("video-container");
const megaSwitch = document.getElementById("mega-switch");
const navItems = document.querySelectorAll(".nav-item");
const historyGrid = document.getElementById("history-grid");
const historyView = document.getElementById("history-view");
const favoritesView = document.getElementById("favorites-view");
const favoritesGrid = document.getElementById("favorites-grid");
const downloadsView = document.getElementById("downloads-view");
const scheduleView = document.getElementById("schedule-view");
const statsView = document.getElementById("stats-view");
const settingsView = document.getElementById("settings-view");
const clearHistoryBtn = document.getElementById("clear-history");
const backButton = document.getElementById("back-button");
const preferredVariantSelect = document.getElementById("settings-preferred-variant");
const preferredStreamSelect = document.getElementById("settings-preferred-stream");
const autoNextSwitch = document.getElementById("auto-next-switch");
const malView = document.getElementById("mal-view");
const malSearchInput = document.getElementById("mal-search-input");
const malSearchBtn = document.getElementById("mal-search-btn");
const malUserBadge = document.getElementById("mal-user-badge");
document.getElementById("mal-tabs");
const malSubfilters = document.getElementById("mal-subfilters");
const malGrid = document.getElementById("mal-grid");
const malLoadMoreWrap = document.getElementById("mal-load-more-wrap");
const malLoadMoreBtn = document.getElementById("mal-load-more-btn");
const malSettingsContent = document.getElementById("mal-settings-content");
let currentAnimeData = null;
let currentAnimeDownloadedEps = [];
let currentAnimeEpisodeMeta = {};
let currentAnimeResolvedMalId = null;
let currentAnimeHasFillers = false;
let episodeFilterQuery = "";
let episodeFilterMode = "all";
let episodeSortAsc = true;
let allResults = [];
let currentPage = 1;
const resultsPerPage = 12;
const savedProvider = localStorage.getItem("selected-provider") || "auto";
const initialProvider = savedProvider === "animeflv" ? "auto" : savedProvider;
if (initialProvider !== savedProvider) localStorage.setItem("selected-provider", initialProvider);
providerSelect.value = initialProvider;
if (headerProviderSelect) headerProviderSelect.value = initialProvider;
const savedMega = localStorage.getItem("include-mega") === "true";
megaSwitch.checked = savedMega;
const savedVariant = localStorage.getItem("preferred-variant") || "SUB";
if (preferredVariantSelect) preferredVariantSelect.value = savedVariant;
const savedStream = localStorage.getItem("preferred-stream-variant") || "SUB";
if (preferredStreamSelect) preferredStreamSelect.value = savedStream;
const savedAutoNext = localStorage.getItem("auto-next-episode") !== "false";
if (autoNextSwitch) {
  autoNextSwitch.checked = savedAutoNext;
  autoNextSwitch.onchange = () => localStorage.setItem("auto-next-episode", autoNextSwitch.checked ? "true" : "false");
}
const fillerGuideSwitch = document.getElementById("filler-guide-switch");
if (fillerGuideSwitch) {
  fillerGuideSwitch.checked = isFillerGuideEnabled();
  fillerGuideSwitch.onchange = () => {
    localStorage.setItem("show-filler-guide", fillerGuideSwitch.checked ? "true" : "false");
    if (!fillerGuideSwitch.checked && episodeFilterMode === "canon") {
      episodeFilterMode = "all";
    }
    showToast(fillerGuideSwitch.checked ? "Detector de relleno activado" : "Detector de relleno desactivado", "info");
  };
}
const episodeTitlesSwitch = document.getElementById("episode-titles-switch");
if (episodeTitlesSwitch) {
  episodeTitlesSwitch.checked = isEpisodeTitlesEnabled();
  episodeTitlesSwitch.onchange = () => {
    localStorage.setItem("show-episode-titles", episodeTitlesSwitch.checked ? "true" : "false");
    showToast(episodeTitlesSwitch.checked ? "Títulos oficiales activados" : "Títulos oficiales desactivados", "info");
  };
}
const externalPlayerSelect = document.getElementById("external-player-select");
const externalPlayerCustomRow = document.getElementById("external-player-custom-row");
const externalPlayerPathInput = document.getElementById("external-player-path");
const chooseExternalPlayerBtn = document.getElementById("choose-external-player-btn");
function syncExternalPlayerSettingsUi() {
  if (!externalPlayerSelect) return;
  const pref = localStorage.getItem("external-player-pref") || "auto";
  const customPath = localStorage.getItem("external-player-path") || "";
  externalPlayerSelect.value = pref;
  if (externalPlayerPathInput) externalPlayerPathInput.value = customPath;
  if (externalPlayerCustomRow) {
    externalPlayerCustomRow.style.display = pref === "custom" ? "flex" : "none";
  }
}
async function refreshExternalPlayerDetection() {
  const statusEl = document.getElementById("external-player-status");
  syncExternalPlayerSettingsUi();
  if (!statusEl || !window.api?.detectExternalPlayers) return;
  try {
    const res = await window.api.detectExternalPlayers();
    const found = [];
    if (res?.mpv) found.push("MPV ✓");
    if (res?.vlc) found.push("VLC ✓");
    statusEl.textContent = found.length > 0 ? `Detectado: ${found.join(" • ")}` : "No se detectó VLC ni MPV (puedes elegir un .exe manual)";
  } catch (_) {
    statusEl.textContent = "Configura VLC o MPV para abrir episodios externos";
  }
}
if (externalPlayerSelect) {
  externalPlayerSelect.onchange = () => {
    localStorage.setItem("external-player-pref", externalPlayerSelect.value);
    syncExternalPlayerSettingsUi();
  };
}
if (chooseExternalPlayerBtn) {
  chooseExternalPlayerBtn.onclick = async () => {
    const res = await window.api.chooseExternalPlayer();
    if (!res?.canceled && res?.filePath) {
      localStorage.setItem("external-player-path", res.filePath);
      localStorage.setItem("external-player-pref", "custom");
      syncExternalPlayerSettingsUi();
      showToast("Reproductor externo guardado", "success");
    }
  };
}
syncExternalPlayerSettingsUi();
megaSwitch.onchange = () => localStorage.setItem("include-mega", megaSwitch.checked);
if (preferredVariantSelect) {
  preferredVariantSelect.onchange = () => localStorage.setItem("preferred-variant", preferredVariantSelect.value);
}
if (preferredStreamSelect) {
  preferredStreamSelect.onchange = () => localStorage.setItem("preferred-stream-variant", preferredStreamSelect.value);
}
function syncProviderSelection(newProvider, triggerSearchIfActive = false) {
  localStorage.setItem("selected-provider", newProvider);
  if (providerSelect) providerSelect.value = newProvider;
  if (headerProviderSelect) headerProviderSelect.value = newProvider;
  const srView = document.getElementById("search-results-view");
  if (triggerSearchIfActive && srView && srView.classList.contains("active") && searchInput.value.trim()) {
    performSearch(searchInput.value.trim());
  } else if (homeView.classList.contains("active")) {
    renderHomeDashboard();
  }
}
providerSelect.onchange = () => syncProviderSelection(providerSelect.value, false);
if (headerProviderSelect) {
  headerProviderSelect.onchange = () => {
    syncProviderSelection(headerProviderSelect.value, true);
    showToast(`Proveedor cambiado a ${headerProviderSelect.options[headerProviderSelect.selectedIndex].text}`, "info");
  };
}
async function loadDownloadsDir() {
  const input = document.getElementById("downloads-dir-input");
  if (!input) return;
  try {
    const dir = await window.api.getDownloadsDir();
    input.value = dir;
  } catch (e) {
    console.error("Error getting downloads dir:", e);
  }
}
const chooseDirBtn = document.getElementById("choose-dir-btn");
if (chooseDirBtn) {
  chooseDirBtn.onclick = async () => {
    try {
      const newDir = await window.api.chooseDownloadsDir();
      if (newDir) {
        const input = document.getElementById("downloads-dir-input");
        if (input) input.value = newDir;
        showToast(`Carpeta de descargas actualizada`, "success");
      }
    } catch (e) {
      showToast("Error al elegir carpeta", "error");
    }
  };
}
const searchCache = /* @__PURE__ */ new Map();
const animeInfoCache = /* @__PURE__ */ new Map();
const episodeLinksCache = /* @__PURE__ */ new Map();
const CACHE_TTL_SEARCH = 3 * 60 * 1e3;
const CACHE_TTL_INFO = 5 * 60 * 1e3;
const CACHE_TTL_EPISODE = 10 * 60 * 1e3;
let latestSearchSeq = 0;
let activeViewName = "home";
let previousViewName = "home";
function getCachedValue(map, key, ttl) {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > ttl) {
    map.delete(key);
    return null;
  }
  return hit.data;
}
function setCachedValue(map, key, data, maxSize = 60) {
  if (map.size >= maxSize) {
    const firstKey = map.keys().next().value;
    map.delete(firstKey);
  }
  map.set(key, { data, ts: Date.now() });
}
const appSidebar = document.getElementById("app-sidebar");
const sidebarToggleBtn = document.getElementById("sidebar-toggle-btn");
function setSidebarCollapsed(collapsed) {
  if (!appSidebar) return;
  appSidebar.classList.toggle("collapsed", collapsed);
  localStorage.setItem("sidebar-collapsed", collapsed ? "true" : "false");
  if (sidebarToggleBtn) {
    sidebarToggleBtn.title = collapsed ? "Expandir barra lateral (Ctrl+B)" : "Contraer barra lateral (Ctrl+B)";
  }
}
if (localStorage.getItem("sidebar-collapsed") === "true") {
  setSidebarCollapsed(true);
}
if (sidebarToggleBtn) {
  sidebarToggleBtn.onclick = (e) => {
    e.stopPropagation();
    setSidebarCollapsed(!appSidebar.classList.contains("collapsed"));
  };
}
const searchHistoryDropdown = document.getElementById("search-history-dropdown");
function hideSearchHistoryDropdown() {
  if (searchHistoryDropdown) searchHistoryDropdown.style.display = "none";
}
function renderSearchHistoryDropdown() {
  if (!searchHistoryDropdown) return;
  const items = getRecentSearches();
  if (items.length === 0) {
    searchHistoryDropdown.style.display = "none";
    return;
  }
  searchHistoryDropdown.innerHTML = `
        <div class="search-hist-head">
            <span>Búsquedas recientes</span>
            <button id="clear-recent-searches-btn" class="search-hist-clear">Limpiar</button>
        </div>
        <div class="search-hist-chips">
            ${items.map((q) => {
    const safeQ = q.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const attrQ = q.replace(/"/g, "&quot;");
    return `
                    <div class="search-hist-chip" onclick="window.runRecentSearch('${safeQ}')">
                        <span>🕒 ${attrQ}</span>
                        <button class="search-hist-del" onclick="event.stopPropagation(); window.deleteRecentSearchItem('${safeQ}')" title="Quitar">&times;</button>
                    </div>
                `;
  }).join("")}
        </div>
    `;
  const clearBtn = document.getElementById("clear-recent-searches-btn");
  if (clearBtn) {
    clearBtn.onclick = (e) => {
      e.stopPropagation();
      clearRecentSearches();
      hideSearchHistoryDropdown();
    };
  }
  searchHistoryDropdown.style.display = "block";
}
window.runRecentSearch = (q) => {
  searchInput.value = q;
  hideSearchHistoryDropdown();
  performSearch(q);
};
window.deleteRecentSearchItem = (q) => {
  removeRecentSearch(q);
  renderSearchHistoryDropdown();
};
searchInput.addEventListener("focus", () => {
  renderSearchHistoryDropdown();
});
document.addEventListener("click", (e) => {
  if (searchHistoryDropdown && !searchInput.contains(e.target) && !searchHistoryDropdown.contains(e.target)) {
    hideSearchHistoryDropdown();
  }
});
let searchDebounceTimer = null;
searchInput.addEventListener("input", () => {
  clearTimeout(searchDebounceTimer);
  const query = searchInput.value.trim();
  if (query.length < 2) {
    renderSearchHistoryDropdown();
    return;
  }
  hideSearchHistoryDropdown();
  searchDebounceTimer = setTimeout(() => performSearch(), 400);
});
async function performSearch(customQuery = null, filterLetter = null) {
  const query = customQuery !== null ? customQuery : searchInput.value.trim();
  if (!query && filterLetter === null) return;
  hideSearchHistoryDropdown();
  if (query && !filterLetter) addRecentSearch(query);
  const seq = ++latestSearchSeq;
  const providerKey = providerSelect.value;
  const cacheKey = `${providerKey}:${(filterLetter ? "" : query).toLowerCase()}`;
  const cachedResponse = getCachedValue(searchCache, cacheKey, CACHE_TTL_SEARCH);
  if (!cachedResponse) showLoading(true);
  try {
    const response = cachedResponse || await window.api.searchAnime(filterLetter ? "" : query, providerKey);
    if (seq !== latestSearchSeq) return;
    if (!cachedResponse) {
      setCachedValue(searchCache, cacheKey, response);
    }
    let results = response.data.results || [];
    if (filterLetter) {
      const letter = filterLetter.toLowerCase();
      results = results.filter((a) => {
        const title = a.title.toLowerCase().trim().replace(/^["'\[\(]+/, "");
        return filterLetter === "#" ? /^[0-9\W_]/.test(title) : title.startsWith(letter);
      });
    }
    allResults = results;
    currentPage = 1;
    if (response.fallbackFrom && response.providerId) {
      syncProviderSelection(response.providerId, false);
      showToast(`${response.fallbackFrom} no está disponible; cambiado automáticamente a ${response.source || response.providerId}.`, "info");
    }
    switchView("search-results");
    const searchGrid = document.getElementById("search-results-grid");
    const searchTitle = document.getElementById("search-results-title");
    const searchCount = document.getElementById("search-results-count");
    if (searchTitle) searchTitle.textContent = query || "Catálogo";
    if (searchCount) searchCount.textContent = `${allResults.length} resultado${allResults.length === 1 ? "" : "s"}${response.source ? ` • ${response.source}` : ""}`;
    document.querySelectorAll("#search-provider-pills .provider-chip").forEach((chip) => {
      chip.classList.toggle("active", chip.dataset.prov === response.providerId);
      chip.onclick = () => {
        syncProviderSelection(chip.dataset.prov, false);
        performSearch(query);
      };
    });
    renderResults(allResults, searchGrid, currentPage, resultsPerPage, "search-page-info");
    updateSearchPagination();
    scrollToTop();
  } catch (error) {
    if (seq !== latestSearchSeq) return;
    console.error("Search error:", error);
    showToast("Error al buscar: " + error.message, "error");
  } finally {
    if (seq === latestSearchSeq) showLoading(false);
  }
}
function updateSearchPagination() {
  const totalPages = Math.ceil(allResults.length / resultsPerPage);
  const searchPrev = document.getElementById("search-prev");
  const searchNext = document.getElementById("search-next");
  if (searchPrev) searchPrev.disabled = currentPage === 1;
  if (searchNext) searchNext.disabled = currentPage === totalPages;
  const paginationEl = document.querySelector("#search-results-view .pagination-controls");
  if (paginationEl) paginationEl.style.display = allResults.length > resultsPerPage ? "flex" : "none";
}
async function showAnimeInfo(url) {
  if (!url) return;
  let normalizedUrl = url.startsWith("//") ? "https:" + url : url;
  if (!normalizedUrl.startsWith("http")) {
    const domains = { animeav1: "https://animeav1.com", animeflv: "https://www3.animeflv.net", tioanime: "https://tioanime.com", jkanime: "https://jkanime.net", monoschinos: "https://monoschinos.st" };
    normalizedUrl = (domains[providerSelect.value] || "") + (url.startsWith("/") ? "" : "/") + url;
  }
  const cachedInfo = getCachedValue(animeInfoCache, normalizedUrl, CACHE_TTL_INFO);
  if (cachedInfo) {
    currentAnimeData = cachedInfo;
    window.currentAnimeData = currentAnimeData;
    displayAnimeDetails(currentAnimeData);
    return;
  }
  showLoading(true);
  try {
    const response = await window.api.getAnimeInfo(normalizedUrl);
    currentAnimeData = { ...response.data, source: response.source, url: normalizedUrl };
    window.currentAnimeData = currentAnimeData;
    setCachedValue(animeInfoCache, normalizedUrl, currentAnimeData);
    displayAnimeDetails(currentAnimeData);
  } catch (error) {
    showToast("Error al cargar el anime: " + error.message, "error");
  } finally {
    showLoading(false);
  }
}
let deleteTimers = {};
window.deleteLocalEpisode = async (epNum, btnElement) => {
  if (btnElement.classList.contains("confirming")) {
    clearTimeout(deleteTimers[epNum]);
    if (!currentAnimeData) return;
    const cleanUrl = currentAnimeData.url.replace(/\/$/, "");
    const slug = cleanUrl.split("/").pop();
    const success = await window.api.deleteDownloadedFile({ slug, title: currentAnimeData.title, epNum });
    if (success) {
      displayAnimeDetails(currentAnimeData);
    } else {
      showToast("Error al borrar. El archivo puede estar en uso.", "error");
    }
  } else {
    btnElement.classList.add("confirming");
    const originalHtml = btnElement.innerHTML;
    btnElement.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>`;
    btnElement.style.background = "rgba(255,68,68,0.2)";
    deleteTimers[epNum] = setTimeout(() => {
      btnElement.classList.remove("confirming");
      btnElement.innerHTML = originalHtml;
      btnElement.style.background = "";
    }, 3e3);
  }
};
function renderEpisodesGrid(anime, downloadedEps) {
  const listEl = document.getElementById("episodes-list-container");
  if (!listEl || !anime) return;
  const nextEpIdx = anime.episodes.findIndex((ep) => !watchedEpisodes.includes(ep.url));
  const nextEpUrl = nextEpIdx !== -1 ? anime.episodes[nextEpIdx].url : null;
  const activeDownloads = window.activeDownloads || {};
  let eps = [...anime.episodes];
  if (!episodeSortAsc) eps.reverse();
  if (episodeFilterMode === "unwatched") {
    eps = eps.filter((ep) => !watchedEpisodes.includes(ep.url));
  } else if (episodeFilterMode === "downloaded") {
    eps = eps.filter((ep) => downloadedEps.some((d) => parseInt(d) === parseInt(ep.number)));
  } else if (episodeFilterMode === "canon" && isFillerGuideEnabled()) {
    eps = eps.filter((ep) => {
      const meta = currentAnimeEpisodeMeta[parseInt(ep.number, 10)];
      return !(meta && (meta.isFiller || meta.isRecap));
    });
  }
  if (episodeFilterQuery.trim()) {
    const q = episodeFilterQuery.trim().toLowerCase();
    eps = eps.filter((ep) => {
      const metaTitle = currentAnimeEpisodeMeta[parseInt(ep.number, 10)]?.title || "";
      return String(ep.number).includes(q) || (ep.title || "").toLowerCase().includes(q) || metaTitle.toLowerCase().includes(q);
    });
  }
  if (eps.length === 0) {
    listEl.innerHTML = '<p class="no-results" style="grid-column:1/-1; padding:1.5rem 0;">No hay episodios que coincidan con el filtro.</p>';
    return;
  }
  const showFiller = isFillerGuideEnabled();
  const showTitles = isEpisodeTitlesEnabled();
  listEl.innerHTML = eps.map((ep) => {
    const isEpWatched = watchedEpisodes.includes(ep.url);
    const epProg = !isEpWatched ? getEpisodeProgress(ep.url) : null;
    const thisEpNum = parseInt(ep.number);
    const meta = currentAnimeEpisodeMeta[thisEpNum] || null;
    const downloadState = activeDownloads[`${anime.title}-${thisEpNum}`];
    const isDownloaded = !downloadState && downloadedEps.some((d) => parseInt(d) === thisEpNum);
    const isNext = ep.url === nextEpUrl;
    const key = `${anime.title}-${thisEpNum}`;
    const safeUrl = (ep.url || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    let statusHtml = `<span class="ep-sub-status">Sin ver</span>`;
    if (epProg) {
      statusHtml = `<span class="ep-sub-status is-resume">▶ ${formatPlaybackTime(epProg.currentTime)} / ${formatPlaybackTime(epProg.duration)}</span>`;
    } else if (isEpWatched) {
      statusHtml = `<span class="ep-sub-status is-watched">✓ Visto</span>`;
    } else if (isDownloaded) {
      statusHtml = `<span class="ep-sub-status is-local">● Descargado</span>`;
    } else if (isNext) {
      statusHtml = `<span class="ep-sub-status is-next">Siguiente</span>`;
    }
    let fillerBadgeHtml = "";
    let fillerClass = "";
    if (showFiller && meta) {
      if (meta.isFiller) {
        fillerBadgeHtml = `<span class="ep-filler-badge is-filler" title="Episodio de relleno (${meta.fillerType || "Filler"})">Relleno</span>`;
        fillerClass = "ep-is-filler";
      } else if (meta.isRecap) {
        fillerBadgeHtml = `<span class="ep-filler-badge is-recap" title="Episodio recopilatorio">Recap</span>`;
        fillerClass = "ep-is-filler";
      } else if (meta.isMixed) {
        fillerBadgeHtml = `<span class="ep-filler-badge is-mixed" title="Canon mixto con relleno">Mixto</span>`;
      }
    }
    const officialTitle = showTitles && meta?.title ? meta.title : "";
    const safeMetaTitleAttr = officialTitle.replace(/"/g, "&quot;");
    return `
        <div class="episode-item ep-card-v2 ${isEpWatched ? "watched" : ""} ${epProg ? "in-progress" : ""} ${isDownloaded ? "downloaded" : ""} ${isNext ? "next-ep" : ""} ${fillerClass}" data-ep-key="${key.replace(/"/g, "&quot;")}">
            <button class="ep-check-btn ${isEpWatched ? "checked" : ""}" onclick="window.toggleEpWatched('${safeUrl}')" title="${isEpWatched ? "Marcar como no visto" : "Marcar como visto"}">
                ${isEpWatched ? "✓" : "○"}
            </button>
            <button class="episode-play-btn" onclick="window.playEpisode('${safeUrl}', ${ep.number})" ${safeMetaTitleAttr ? `title="Episodio ${ep.number}: ${safeMetaTitleAttr}"` : ""}>
                <span class="ep-title-row">Episodio ${ep.number}${isDownloaded && epProg ? ' <span class="ep-local-dot" title="Descargado">●</span>' : ""}${fillerBadgeHtml}</span>
                ${officialTitle ? `<span class="ep-official-title">${officialTitle}</span>` : ""}
                ${statusHtml}
            </button>
            ${buildEpisodeDownloadSlot(ep, anime.title, isDownloaded, downloadState || null)}
            ${epProg ? `<div class="ep-mini-progress"><div class="ep-mini-progress-fill" style="width:${epProg.percent}%"></div></div>` : ""}
        </div>
        `;
  }).join("");
}
window.toggleEpWatched = (epUrl) => {
  toggleEpisodeWatched(epUrl, () => {
    if (currentAnimeData) renderEpisodesGrid(currentAnimeData, currentAnimeDownloadedEps);
  });
};
window.searchAnimeInProvider = (providerId, title) => {
  syncProviderSelection(providerId, false);
  searchInput.value = title;
  performSearch(title);
};
window.startBatchDownload = async () => {
  if (!currentAnimeData || !currentAnimeData.episodes?.length) return;
  const fromInput = document.getElementById("batch-from-ep");
  const toInput = document.getElementById("batch-to-ep");
  const fromNum = parseInt(fromInput?.value, 10) || 1;
  const toNum = parseInt(toInput?.value, 10) || fromNum;
  const low = Math.min(fromNum, toNum);
  const high = Math.max(fromNum, toNum);
  const targets = currentAnimeData.episodes.filter((ep) => {
    const n = parseInt(ep.number, 10);
    return n >= low && n <= high && !currentAnimeDownloadedEps.some((d) => parseInt(d) === n);
  });
  if (targets.length === 0) {
    showToast("No hay episodios nuevos para descargar en ese rango.", "warning");
    return;
  }
  if (targets.length > 25) {
    showToast(`Límite de 25 episodios por lote (seleccionaste ${targets.length}). Reduce el rango.`, "warning");
    return;
  }
  showToast(`Iniciando descarga de ${targets.length} episodios (${low}–${high})...`, "info");
  for (let i = 0; i < targets.length; i++) {
    const ep = targets[i];
    startDownload(ep.url, currentAnimeData.title, ep.number, currentAnimeData, megaSwitch.checked);
    if (i < targets.length - 1) {
      await new Promise((r) => setTimeout(r, 800));
    }
  }
};
window.applyMarkWatchedUpTo = () => {
  if (!currentAnimeData || !Array.isArray(currentAnimeData.episodes)) return;
  const input = document.getElementById("mark-upto-ep-input");
  const targetNum = parseInt(input?.value, 10);
  if (!Number.isFinite(targetNum) || targetNum < 1) {
    showToast("Ingresa un número de episodio válido.", "warning");
    return;
  }
  const toMark = currentAnimeData.episodes.filter((ep) => parseInt(ep.number, 10) <= targetNum).map((ep) => ep.url);
  if (toMark.length === 0) {
    showToast("No hay episodios en ese rango.", "warning");
    return;
  }
  markEpisodesWatchedBatch(toMark, () => {
    showToast(`Marcados ${toMark.length} episodios como vistos (hasta Ep. ${targetNum})`, "success");
    autoUpdateMALProgress(currentAnimeData, targetNum);
    displayAnimeDetails(currentAnimeData);
  });
};
window.clearWatchedForCurrentAnime = () => {
  if (!currentAnimeData || !Array.isArray(currentAnimeData.episodes)) return;
  const allUrls = currentAnimeData.episodes.map((ep) => ep.url);
  unmarkEpisodesWatchedBatch(allUrls, () => {
    showToast("Episodios desmarcados como no vistos", "info");
    displayAnimeDetails(currentAnimeData);
  });
};
async function displayAnimeDetails(anime) {
  const isSameAnime = currentAnimeData && currentAnimeData.url === anime.url;
  if (!isSameAnime) {
    episodeFilterQuery = "";
    episodeFilterMode = "all";
    episodeSortAsc = true;
  }
  currentAnimeData = anime;
  showLoading(true);
  switchView("info");
  let downloadedEps = [];
  try {
    const cleanUrl = anime.url.replace(/\/$/, "");
    const slug = cleanUrl.split("/").pop();
    downloadedEps = await window.api.listAnimeDownloadedFiles({ slug, title: anime.title });
  } catch (e) {
    console.error("Error checking downloads:", e);
  }
  currentAnimeDownloadedEps = downloadedEps;
  currentAnimeEpisodeMeta = {};
  currentAnimeHasFillers = false;
  currentAnimeResolvedMalId = anime.malId || localStorage.getItem(`mal-relation-${(anime.title || "").toLowerCase().trim()}`) || null;
  if (episodeFilterMode === "canon" && !isFillerGuideEnabled()) {
    episodeFilterMode = "all";
  }
  if (Array.isArray(anime.genres) && anime.genres.length > 0) {
    recordAnimeGenres(anime, anime.genres.map((g) => typeof g === "string" ? g : g.name));
  }
  const localRate = getLocalAnimeRating(anime);
  const rewatchCount = getRewatchCount(anime);
  const nextEpIdx = anime.episodes.findIndex((ep) => !watchedEpisodes.includes(ep.url));
  const totalEps = anime.episodes.length;
  const watchedCount = anime.episodes.filter((ep) => watchedEpisodes.includes(ep.url)).length;
  const safeTitleForJs = (anime.title || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const genresHtml = Array.isArray(anime.genres) && anime.genres.length > 0 ? `<div class="genre-chips">${anime.genres.map((g) => `<span class="genre-chip">${typeof g === "string" ? g : g.name}</span>`).join("")}</div>` : "";
  const otherProviders = [
    { id: "animeav1", name: "AnimeAV1" },
    { id: "tioanime", name: "TioAnime" },
    { id: "jkanime", name: "JKAnime" },
    { id: "monoschinos", name: "MonosChinos" },
    { id: "animeflv", name: "AnimeFLV" }
  ];
  const isFav = isFavorite(anime.url);
  const backdropUrl = anime.backdrop || anime.image || "";
  const primaryEp = nextEpIdx !== -1 ? anime.episodes[nextEpIdx] : anime.episodes[0];
  const primaryEpProg = primaryEp && !watchedEpisodes.includes(primaryEp.url) ? getEpisodeProgress(primaryEp.url) : null;
  const progressPct = totalEps > 0 ? Math.round(watchedCount / totalEps * 100) : 0;
  animeDetails.innerHTML = `
        <div class="details-hero-card">
            ${backdropUrl ? `<div class="details-hero-bg" style="background-image:url('${backdropUrl.replace(/'/g, "\\'")}')"></div>` : ""}
            <div class="details-hero-scrim"></div>
            <div class="details-hero-content">
                <div class="details-poster-col">
                    <div class="details-poster-wrap">
                        <img src="${anime.image}" alt="${anime.title.replace(/"/g, "&quot;")}" loading="lazy" onerror="this.src='https://placehold.co/400x600?text=Sin+Imagen'">
                        <button class="fav-btn ${isFav ? "active" : ""}" onclick="window.toggleFavorite()" title="${isFav ? "Quitar de favoritos" : "Agregar a favoritos"}">
                            <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
                        </button>
                    </div>
                </div>
                <div class="details-info-col">
                    <h2 class="details-title">${anime.title}</h2>
                    <div class="meta-tags">
                        <span class="tag">${anime.type || "Anime"}</span>
                        ${anime.status ? `<span class="tag tag-status">${anime.status}</span>` : ""}
                        ${anime.year ? `<span class="tag">${anime.year}</span>` : ""}
                        ${anime.score ? `<span class="tag tag-score">★ ${anime.score}</span>` : ""}
                        ${anime.source ? `<span class="tag tag-source">${anime.source}</span>` : ""}
                        <span class="tag">${totalEps} episodios</span>
                        ${rewatchCount > 0 ? `<span class="tag tag-rewatch" title="Veces reiniciado para volver a ver">🔁 Visto ${rewatchCount + 1} veces</span>` : ""}
                        <span id="details-studio-chips" class="details-studio-chips"></span>
                    </div>
                    ${genresHtml}
                    <p class="description details-synopsis">${anime.description || anime.synopsis || "Sin descripción disponible."}</p>

                    <div class="details-primary-actions">
                        ${primaryEp ? `
                        <button class="btn-primary details-play-cta" onclick="window.playEpisode('${primaryEp.url}', ${primaryEp.number})">
                            <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>
                            <span>${primaryEpProg ? `Reanudar Ep. ${primaryEp.number} (${formatPlaybackTime(primaryEpProg.currentTime)})` : watchedCount > 0 && nextEpIdx !== -1 ? `Continuar Ep. ${primaryEp.number}` : `Ver Episodio ${primaryEp.number}`}</span>
                        </button>` : ""}
                        <button class="btn-secondary details-fav-cta ${isFav ? "is-fav" : ""}" onclick="window.toggleFavorite()">
                            ${isFav ? "♥ En Favoritos" : "♡ Agregar a Favoritos"}
                        </button>
                        <button id="details-collections-toggle" class="btn-secondary details-mal-link-cta" title="Agregar a listas personalizadas">
                            📁 Listas
                        </button>
                        ${watchedCount > 0 ? `
                        <button id="details-rewatch-btn" class="btn-secondary details-mal-link-cta" title="Reiniciar episodios para volver a ver sin perder tus estadísticas">
                            🔁 Rewatch
                        </button>` : ""}
                        <button class="btn-secondary details-mal-link-cta" onclick="window.openAnimeOnMAL('${safeTitleForJs}', ${anime.malId || "null"})" title="Abrir ficha en MyAnimeList">
                            ★ Ver en MyAnimeList ↗
                        </button>
                    </div>

                    <div id="details-collections-picker" class="details-collections-picker" style="display:none;"></div>

                    ${totalEps > 0 ? `
                    <div class="details-progress-strip">
                        <div class="details-progress-meta">
                            <span>Tu progreso</span>
                            <span>${watchedCount} / ${totalEps} vistos (${progressPct}%)</span>
                        </div>
                        <div class="details-progress-bar">
                            <div class="details-progress-fill" style="width:${progressPct}%"></div>
                        </div>
                    </div>` : ""}

                    <div class="anime-extra-actions">
                        <div class="provider-switch-group">
                            <span class="extra-label">Cambiar de sitio:</span>
                            ${otherProviders.filter((p) => p.id !== "animeflv").map((p) => `<button class="mini-action-btn" onclick="window.searchAnimeInProvider('${p.id}', '${safeTitleForJs}')">${p.name}</button>`).join("")}
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <div class="details-mal-section">
            <div class="local-rating-bar">
                <div class="local-rating-left">
                    <span class="local-rating-label">⭐ Mi Estado y Nota (Local)</span>
                    <select id="local-status-select" class="disc-select local-status-select">
                        <option value="" ${!localRate.status ? "selected" : ""}>Sin estado</option>
                        <option value="watching" ${localRate.status === "watching" ? "selected" : ""}>▶ Viendo</option>
                        <option value="completed" ${localRate.status === "completed" ? "selected" : ""}>✓ Terminado</option>
                        <option value="on_hold" ${localRate.status === "on_hold" ? "selected" : ""}>⏸ Pausado</option>
                        <option value="plan_to_watch" ${localRate.status === "plan_to_watch" ? "selected" : ""}>📌 Por ver</option>
                        <option value="dropped" ${localRate.status === "dropped" ? "selected" : ""}>✕ Abandonado</option>
                    </select>
                </div>
                <div class="local-score-picker" id="local-score-picker">
                    ${Array.from({ length: 10 }, (_, idx) => {
    const n = idx + 1;
    return `<button class="local-score-btn ${localRate.rating === n ? "active" : ""}" data-score="${n}" title="Calificar ${n}/10">${n}</button>`;
  }).join("")}
                    ${localRate.rating > 0 ? `<button class="local-score-clear" id="local-score-clear" title="Quitar nota">&times;</button>` : ""}
                </div>
            </div>
            <div id="mal-sync-panel-container"></div>
            <div class="anime-notes-box">
                <div class="anime-notes-head">
                    <span>📝 Mis Notas Personales</span>
                    <span id="anime-note-status" class="anime-note-status"></span>
                </div>
                <textarea id="anime-note-textarea" class="anime-note-textarea" rows="2" placeholder="Escribe un recordatorio sobre este anime (ej. arco actual, película pendiente, opinión)..."></textarea>
            </div>
        </div>

        <div id="anime-themes-container" class="details-themes-section"></div>
        <div id="related-anime-container" class="details-related-section"></div>

        <div class="details-episodes-section">
            <div class="episodes-header-bar">
                <h3>Episodios <span style="font-size:0.9rem;font-weight:400;color:var(--text-muted);">(${totalEps}${downloadedEps.length ? ` • ${downloadedEps.length} desc.` : ""})</span></h3>
                <div class="episodes-toolbar">
                    <input type="text" id="ep-search-input" class="ep-search-input" placeholder="Buscar ep o título..." value="${episodeFilterQuery}">
                    <button class="ep-filter-btn ${episodeFilterMode === "all" ? "active" : ""}" data-filter="all">Todos</button>
                    <button class="ep-filter-btn ${episodeFilterMode === "unwatched" ? "active" : ""}" data-filter="unwatched">No vistos</button>
                    <button class="ep-filter-btn ${episodeFilterMode === "downloaded" ? "active" : ""}" data-filter="downloaded">Descargados</button>
                    <button id="ep-canon-filter-btn" class="ep-filter-btn ${episodeFilterMode === "canon" ? "active" : ""}" data-filter="canon" style="display:none;" title="Ocultar episodios de relleno y recap">⚡ Solo Canon</button>
                    <button id="ep-sort-btn" class="ep-filter-btn" title="Cambiar orden">${episodeSortAsc ? "↑ Asc" : "↓ Desc"}</button>
                    <button id="toggle-mark-upto-btn" class="ep-filter-btn" title="Marcar vistos hasta un episodio">✓ Hasta Ep.</button>
                    <button id="toggle-batch-dl-btn" class="ep-filter-btn" title="Descargar varios episodios">⬇ Lote</button>
                </div>
            </div>

            <div id="mark-upto-panel" class="batch-dl-panel" style="display:none;">
                <span>Marcar como vistos del Ep. 1 al</span>
                <input type="number" id="mark-upto-ep-input" min="1" max="${totalEps || 9999}" value="${Math.min(totalEps || 1, Math.max(1, watchedCount + 1))}">
                <button class="scard-outline-btn mal-card-btn-primary" style="padding:6px 14px;font-size:0.82rem;" onclick="window.applyMarkWatchedUpTo()">Aplicar</button>
                ${watchedCount > 0 ? `<button class="ep-filter-btn dl-del-btn" style="margin-left:auto;" onclick="window.clearWatchedForCurrentAnime()">Desmarcar todos</button>` : ""}
            </div>

            <div id="batch-dl-panel" class="batch-dl-panel" style="display:none;">
                <span>Descargar del Ep.</span>
                <input type="number" id="batch-from-ep" min="1" max="${totalEps || 9999}" value="${nextEpIdx !== -1 ? anime.episodes[nextEpIdx].number : 1}">
                <span>al</span>
                <input type="number" id="batch-to-ep" min="1" max="${totalEps || 9999}" value="${Math.min(totalEps, (nextEpIdx !== -1 ? anime.episodes[nextEpIdx].number : 1) + 4)}">
                <button class="scard-outline-btn mal-card-btn-primary" style="padding:6px 14px;font-size:0.82rem;" onclick="window.startBatchDownload()">Iniciar descarga</button>
            </div>

            <div id="episodes-list-container" class="episodes-list"></div>
        </div>
    `;
  renderEpisodesGrid(anime, downloadedEps);
  const epSearchEl = document.getElementById("ep-search-input");
  if (epSearchEl) {
    epSearchEl.oninput = () => {
      episodeFilterQuery = epSearchEl.value;
      renderEpisodesGrid(anime, currentAnimeDownloadedEps);
    };
  }
  animeDetails.querySelectorAll(".ep-filter-btn[data-filter]").forEach((btn) => {
    btn.onclick = () => {
      episodeFilterMode = btn.dataset.filter;
      animeDetails.querySelectorAll(".ep-filter-btn[data-filter]").forEach((b) => b.classList.toggle("active", b === btn));
      renderEpisodesGrid(anime, currentAnimeDownloadedEps);
    };
  });
  const sortBtn = document.getElementById("ep-sort-btn");
  if (sortBtn) {
    sortBtn.onclick = () => {
      episodeSortAsc = !episodeSortAsc;
      sortBtn.textContent = episodeSortAsc ? "↑ Asc" : "↓ Desc";
      renderEpisodesGrid(anime, currentAnimeDownloadedEps);
    };
  }
  const toggleMarkUpToBtn = document.getElementById("toggle-mark-upto-btn");
  const markUpToPanel = document.getElementById("mark-upto-panel");
  if (toggleMarkUpToBtn && markUpToPanel) {
    toggleMarkUpToBtn.onclick = () => {
      const visible = markUpToPanel.style.display !== "none";
      markUpToPanel.style.display = visible ? "none" : "flex";
      toggleMarkUpToBtn.classList.toggle("active", !visible);
      if (!visible) document.getElementById("mark-upto-ep-input")?.focus();
    };
  }
  const toggleBatchBtn = document.getElementById("toggle-batch-dl-btn");
  const batchPanel = document.getElementById("batch-dl-panel");
  if (toggleBatchBtn && batchPanel) {
    toggleBatchBtn.onclick = () => {
      const visible = batchPanel.style.display !== "none";
      batchPanel.style.display = visible ? "none" : "flex";
      toggleBatchBtn.classList.toggle("active", !visible);
    };
  }
  if (anime.url && Array.isArray(anime.episodes)) {
    recordKnownEpisodesForAnime(anime.url, anime.episodes.length);
  }
  const syncContainer = document.getElementById("mal-sync-panel-container");
  if (syncContainer) {
    renderMALSyncPanel(anime, syncContainer);
  }
  const localStatusSelect = document.getElementById("local-status-select");
  const localScorePicker = document.getElementById("local-score-picker");
  const refreshLocalRatingButtons = (ratingVal) => {
    if (!localScorePicker) return;
    localScorePicker.querySelectorAll(".local-score-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.score) === ratingVal);
    });
    let clearBtn = document.getElementById("local-score-clear");
    if (ratingVal > 0 && !clearBtn) {
      clearBtn = document.createElement("button");
      clearBtn.id = "local-score-clear";
      clearBtn.className = "local-score-clear";
      clearBtn.title = "Quitar nota";
      clearBtn.innerHTML = "&times;";
      clearBtn.onclick = () => {
        setLocalAnimeRating(anime, { rating: 0 });
        refreshLocalRatingButtons(0);
        showToast("Nota local borrada", "info");
      };
      localScorePicker.appendChild(clearBtn);
    } else if (ratingVal === 0 && clearBtn) {
      clearBtn.remove();
    }
  };
  if (localStatusSelect) {
    localStatusSelect.onchange = () => {
      const next = setLocalAnimeRating(anime, { status: localStatusSelect.value });
      const lbl = next.status ? LOCAL_STATUS_META[next.status]?.label : "Sin estado";
      showToast(`Estado local: ${lbl}`, "success");
    };
  }
  if (localScorePicker) {
    localScorePicker.querySelectorAll(".local-score-btn").forEach((btn) => {
      btn.onclick = () => {
        const score = Number(btn.dataset.score);
        const cur = getLocalAnimeRating(anime);
        const nextScore = cur.rating === score ? 0 : score;
        setLocalAnimeRating(anime, { rating: nextScore });
        refreshLocalRatingButtons(nextScore);
        showToast(nextScore > 0 ? `Calificación local: ★ ${nextScore}/10` : "Nota local borrada", "success");
      };
    });
    const existingClear = document.getElementById("local-score-clear");
    if (existingClear) {
      existingClear.onclick = () => {
        setLocalAnimeRating(anime, { rating: 0 });
        refreshLocalRatingButtons(0);
        showToast("Nota local borrada", "info");
      };
    }
  }
  const relatedContainer = document.getElementById("related-anime-container");
  const themesContainer = document.getElementById("anime-themes-container");
  const expectedAnimeUrl = anime.url;
  (async () => {
    const bundle = await renderRelatedAnimeSection(anime, relatedContainer);
    if (!currentAnimeData || currentAnimeData.url !== expectedAnimeUrl) return;
    const resolvedMalId = bundle?.malId || currentAnimeResolvedMalId;
    if (resolvedMalId) {
      currentAnimeResolvedMalId = resolvedMalId;
      currentAnimeData.resolvedMalId = resolvedMalId;
    }
    const studioChipsEl = document.getElementById("details-studio-chips");
    if (studioChipsEl && Array.isArray(bundle?.studios) && bundle.studios.length > 0) {
      studioChipsEl.innerHTML = bundle.studios.map((s) => {
        const safeName = (s.name || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
        const attrName = (s.name || "").replace(/"/g, "&quot;");
        return `<button type="button" class="tag tag-studio" onclick="window.openStudioCatalog(${s.id}, '${safeName}')" title="Ver los mejores animes de ${attrName}">🎬 ${s.name}</button>`;
      }).join("");
    }
    if (isEpisodeTitlesEnabled() && bundle?.streamingTitles) {
      let changed = false;
      for (const [epNumStr, titleStr] of Object.entries(bundle.streamingTitles)) {
        const num = parseInt(epNumStr, 10);
        if (Number.isFinite(num) && titleStr && !currentAnimeEpisodeMeta[num]?.title) {
          currentAnimeEpisodeMeta[num] = { ...currentAnimeEpisodeMeta[num] || {}, title: titleStr };
          changed = true;
        }
      }
      if (changed) renderEpisodesGrid(anime, currentAnimeDownloadedEps);
    }
    const tasks = [];
    if (resolvedMalId && themesContainer) {
      tasks.push(renderAnimeThemesSection(resolvedMalId, anime.title, themesContainer));
    }
    if (isEpisodeTitlesEnabled() && resolvedMalId) {
      tasks.push(
        getEpisodeTitlesFromAniZip(resolvedMalId).then((azMap) => {
          if (!currentAnimeData || currentAnimeData.url !== expectedAnimeUrl) return;
          let changed = false;
          for (const [epNumStr, info] of Object.entries(azMap || {})) {
            const num = parseInt(epNumStr, 10);
            if (Number.isFinite(num) && info?.title) {
              currentAnimeEpisodeMeta[num] = {
                ...currentAnimeEpisodeMeta[num] || {},
                title: info.title
              };
              changed = true;
            }
          }
          if (changed) renderEpisodesGrid(anime, currentAnimeDownloadedEps);
        }).catch(() => {
        })
      );
    }
    if (isFillerGuideEnabled() && window.api?.getFillerList) {
      const candidateTitles = [anime.title, bundle?.titleEnglish, bundle?.titleRomaji].filter(Boolean);
      tasks.push(
        window.api.getFillerList(candidateTitles).then((flRes) => {
          if (!currentAnimeData || currentAnimeData.url !== expectedAnimeUrl) return;
          if (!flRes?.found || !flRes.map) return;
          let changed = false;
          let visibleFillers = 0;
          for (const [epNumStr, info] of Object.entries(flRes.map)) {
            const num = parseInt(epNumStr, 10);
            if (!Number.isFinite(num)) continue;
            const prev = currentAnimeEpisodeMeta[num] || {};
            currentAnimeEpisodeMeta[num] = {
              ...prev,
              title: prev.title || info.title || "",
              isFiller: Boolean(info.isFiller),
              isMixed: Boolean(info.isMixed),
              isRecap: Boolean(info.isRecap),
              fillerType: info.type || ""
            };
            changed = true;
            if (info.isFiller || info.isRecap) visibleFillers++;
          }
          currentAnimeHasFillers = visibleFillers > 0;
          const canonBtn = document.getElementById("ep-canon-filter-btn");
          if (canonBtn && currentAnimeHasFillers && isFillerGuideEnabled()) {
            canonBtn.style.display = "inline-flex";
            canonBtn.textContent = `⚡ Solo Canon (-${visibleFillers})`;
          }
          if (changed) renderEpisodesGrid(anime, currentAnimeDownloadedEps);
        }).catch(() => {
        })
      );
    }
    await Promise.allSettled(tasks);
  })();
  const noteArea = document.getElementById("anime-note-textarea");
  const noteStatus = document.getElementById("anime-note-status");
  if (noteArea) {
    noteArea.value = getAnimeNote(anime);
    let noteSaveTimer = null;
    noteArea.oninput = () => {
      if (noteStatus) noteStatus.textContent = "Guardando...";
      clearTimeout(noteSaveTimer);
      noteSaveTimer = setTimeout(() => {
        saveAnimeNote(anime, noteArea.value);
        if (noteStatus) {
          noteStatus.textContent = "Guardado ✓";
          setTimeout(() => {
            if (noteStatus.isConnected) noteStatus.textContent = "";
          }, 2e3);
        }
      }, 350);
    };
  }
  const rewatchBtn = document.getElementById("details-rewatch-btn");
  if (rewatchBtn) {
    let rewatchTimer = null;
    rewatchBtn.onclick = () => {
      if (!rewatchBtn.classList.contains("confirming")) {
        rewatchBtn.classList.add("confirming");
        rewatchBtn.textContent = "¿Reiniciar episodios?";
        clearTimeout(rewatchTimer);
        rewatchTimer = setTimeout(() => {
          if (rewatchBtn.isConnected) {
            rewatchBtn.classList.remove("confirming");
            rewatchBtn.textContent = "🔁 Rewatch";
          }
        }, 4e3);
        return;
      }
      clearTimeout(rewatchTimer);
      const watchedUrls = (anime.episodes || []).filter((ep) => watchedEpisodes.includes(ep.url)).map((ep) => ep.url);
      const nextCount = recordAnimeRewatch(anime, watchedUrls.length);
      if (getLocalAnimeRating(anime).status === "completed") {
        setLocalAnimeRating(anime, { status: "watching" });
      }
      unmarkEpisodesWatchedBatch(watchedUrls, () => {
        displayAnimeDetails(anime);
      });
      showToast(`🔁 Rewatch #${nextCount} iniciado (tus horas y episodios totales se conservan)`, "success");
    };
  }
  const colToggleBtn = document.getElementById("details-collections-toggle");
  const colPickerEl = document.getElementById("details-collections-picker");
  const renderDetailsCollectionPicker = () => {
    if (!colPickerEl) return;
    const cols = getCollections();
    const activeIds = new Set(getAnimeCollectionIds(anime.url));
    if (cols.length === 0) {
      colPickerEl.innerHTML = '<span style="font-size:0.82rem;color:var(--text-muted);">No tienes colecciones aún. Crea una desde Favoritos.</span>';
      return;
    }
    colPickerEl.innerHTML = cols.map((c) => {
      const checked = activeIds.has(c.id);
      return `<button class="ep-filter-btn ${checked ? "active" : ""}" data-pick-col="${c.id}">${checked ? "✓ " : "+ "}${c.emoji} ${c.name}</button>`;
    }).join("");
    colPickerEl.querySelectorAll("[data-pick-col]").forEach((btn) => {
      btn.onclick = () => {
        const added = toggleAnimeInCollection(btn.dataset.pickCol, anime);
        renderDetailsCollectionPicker();
        showToast(added ? "Agregado a la colección" : "Quitado de la colección", "info");
      };
    });
  };
  if (colToggleBtn && colPickerEl) {
    colToggleBtn.onclick = () => {
      const open = colPickerEl.style.display !== "none";
      colPickerEl.style.display = open ? "none" : "flex";
      if (!open) renderDetailsCollectionPicker();
    };
  }
  showLoading(false);
}
const playerEpisodeTitle = document.getElementById("player-episode-title");
const playerVariantButtons = document.getElementById("player-variant-buttons");
const playerServerButtons = document.getElementById("player-server-buttons");
const playerPrevEpBtn = document.getElementById("player-prev-ep");
const playerNextEpBtn = document.getElementById("player-next-ep");
const playerReloadBtn = document.getElementById("player-reload-btn");
const playerExternalBtn = document.getElementById("player-external-btn");
const playerMarkWatchedBtn = document.getElementById("player-mark-watched-btn");
const playerRewind10Btn = document.getElementById("player-rewind-10-btn");
const playerForward10Btn = document.getElementById("player-forward-10-btn");
const playerSkipIntroBtn = document.getElementById("player-skip-intro-btn");
const playerSpeedSelect = document.getElementById("player-speed-select");
const playerAniSkipOverlay = document.getElementById("player-aniskip-overlay");
const playerAniSkipBtn = document.getElementById("player-aniskip-btn");
const playerAniSkipDismiss = document.getElementById("player-aniskip-dismiss");
const playerNextOverlay = document.getElementById("player-next-overlay");
const playerNextLabel = document.getElementById("player-next-label");
const playerNextCountdown = document.getElementById("player-next-countdown");
const playerNextBarFill = document.getElementById("player-next-bar-fill");
const playerNextNowBtn = document.getElementById("player-next-now-btn");
const playerNextCancelBtn = document.getElementById("player-next-cancel-btn");
let currentActiveServer = null;
let currentExternalTarget = null;
let currentPlayingEpUrl = null;
let currentPlayingEpNum = null;
let progressTrackerTimer = null;
let progressTrackerState = null;
let nextEpOverlayTimer = null;
let nextEpDismissedForUrl = null;
let currentAniSkipIntervals = [];
let aniSkipDismissedTypes = /* @__PURE__ */ new Set();
let activeAniSkipInterval = null;
function setExternalPlayerTarget(targetObj) {
  currentExternalTarget = targetObj || null;
  if (playerExternalBtn) {
    playerExternalBtn.style.display = currentExternalTarget ? "inline-flex" : "none";
  }
}
if (playerExternalBtn) {
  playerExternalBtn.onclick = () => {
    if (!currentExternalTarget) return;
    const vid = videoContainer.querySelector("video");
    if (vid && !vid.paused) vid.pause();
    openInExternalPlayer(currentExternalTarget);
  };
}
function hideAniSkipOverlay() {
  activeAniSkipInterval = null;
  if (playerAniSkipOverlay) playerAniSkipOverlay.style.display = "none";
}
async function seekPlayerAbsolute(targetSec, label = "") {
  const sec = Math.max(0, Number(targetSec) || 0);
  const video = videoContainer.querySelector("video");
  if (video && Number.isFinite(video.duration) && video.duration > 10) {
    const clamped = Math.min(video.duration - 2, sec);
    video.currentTime = clamped;
    if (label) showToast(`⏭ ${label} → ${formatPlaybackTime(clamped)}`, "info");
    return true;
  }
  try {
    const ok = await window.api.seekPlayerTo(sec);
    if (ok && label) showToast(`⏭ ${label} → ${formatPlaybackTime(sec)}`, "info");
    return ok;
  } catch (_) {
    return false;
  }
}
function updateAniSkipOverlay(currentTime, duration) {
  if (!playerAniSkipOverlay || !Array.isArray(currentAniSkipIntervals) || currentAniSkipIntervals.length === 0) {
    hideAniSkipOverlay();
    return;
  }
  const hit = currentAniSkipIntervals.find(
    (iv) => !aniSkipDismissedTypes.has(iv.skipType) && currentTime >= iv.startTime && currentTime < iv.endTime - 1
  );
  if (!hit) {
    hideAniSkipOverlay();
    return;
  }
  activeAniSkipInterval = hit;
  if (playerAniSkipBtn) {
    playerAniSkipBtn.textContent = `⏭ ${hit.label}`;
    playerAniSkipBtn.onclick = async () => {
      const target = Math.min(Math.max(0, (duration || hit.endTime) - 2), Math.ceil(hit.endTime));
      aniSkipDismissedTypes.add(hit.skipType);
      hideAniSkipOverlay();
      await seekPlayerAbsolute(target, hit.label);
    };
  }
  if (playerAniSkipDismiss) {
    playerAniSkipDismiss.onclick = () => {
      aniSkipDismissedTypes.add(hit.skipType);
      hideAniSkipOverlay();
    };
  }
  playerAniSkipOverlay.style.display = "flex";
}
async function loadAniSkipForEpisode(epNum) {
  currentAniSkipIntervals = [];
  aniSkipDismissedTypes = /* @__PURE__ */ new Set();
  hideAniSkipOverlay();
  const parsedEp = parseInt(epNum, 10);
  if (!Number.isFinite(parsedEp) || parsedEp <= 0) return;
  let malId = currentAnimeResolvedMalId || currentAnimeData?.resolvedMalId || currentAnimeData?.malId || (currentAnimeData?.title ? localStorage.getItem(`mal-relation-${currentAnimeData.title.toLowerCase().trim()}`) : null);
  if (!malId && currentAnimeData?.title) {
    try {
      const res = await searchAnimeJikan(currentAnimeData.title, 1);
      malId = res?.data?.[0]?.mal_id || null;
      if (malId) {
        currentAnimeResolvedMalId = malId;
        currentAnimeData.resolvedMalId = malId;
      }
    } catch (_) {
    }
  }
  if (!malId) return;
  const expectedEp = parsedEp;
  try {
    const intervals = await getAniSkipTimes(malId, expectedEp);
    if (parseInt(currentPlayingEpNum, 10) !== expectedEp) return;
    currentAniSkipIntervals = intervals;
  } catch (_) {
  }
}
function hideNextEpisodeOverlay() {
  if (nextEpOverlayTimer) {
    clearInterval(nextEpOverlayTimer);
    nextEpOverlayTimer = null;
  }
  if (playerNextOverlay) playerNextOverlay.style.display = "none";
}
function getNextEpisodeForUrl(epUrl) {
  if (!currentAnimeData || !Array.isArray(currentAnimeData.episodes) || !epUrl) return null;
  const idx = currentAnimeData.episodes.findIndex((ep) => ep.url === epUrl);
  if (idx === -1 || idx >= currentAnimeData.episodes.length - 1) return null;
  return currentAnimeData.episodes[idx + 1];
}
function maybeShowNextEpisodeOverlay(epUrl, currentTime, duration) {
  const autoEnabled = localStorage.getItem("auto-next-episode") !== "false";
  if (!autoEnabled || !playerNextOverlay || !epUrl) return;
  if (nextEpDismissedForUrl === epUrl || nextEpOverlayTimer) return;
  if (!Number.isFinite(duration) || duration <= 60) return;
  const remaining = duration - currentTime;
  if (remaining > 25 || remaining < 0) return;
  const nextEp = getNextEpisodeForUrl(epUrl);
  if (!nextEp) return;
  let secondsLeft = 8;
  if (playerNextLabel) playerNextLabel.textContent = `Episodio ${nextEp.number}`;
  if (playerNextCountdown) playerNextCountdown.textContent = String(secondsLeft);
  if (playerNextBarFill) playerNextBarFill.style.width = "100%";
  playerNextOverlay.style.display = "flex";
  if (playerNextNowBtn) {
    playerNextNowBtn.onclick = () => {
      hideNextEpisodeOverlay();
      playEpisode(nextEp.url, nextEp.number);
    };
  }
  if (playerNextCancelBtn) {
    playerNextCancelBtn.onclick = () => {
      nextEpDismissedForUrl = epUrl;
      hideNextEpisodeOverlay();
    };
  }
  nextEpOverlayTimer = setInterval(() => {
    secondsLeft -= 1;
    if (playerNextCountdown) playerNextCountdown.textContent = String(Math.max(0, secondsLeft));
    if (playerNextBarFill) playerNextBarFill.style.width = `${Math.max(0, secondsLeft / 8 * 100)}%`;
    if (secondsLeft <= 0) {
      hideNextEpisodeOverlay();
      playEpisode(nextEp.url, nextEp.number);
    }
  }, 1e3);
}
async function skipPlayerBy(seconds = 10) {
  const signLabel = seconds >= 0 ? `+${seconds}s` : `${seconds}s`;
  const video = videoContainer.querySelector("video");
  if (video && Number.isFinite(video.duration) && video.duration > 30) {
    const target = Math.max(0, Math.min(video.duration - 2, video.currentTime + seconds));
    video.currentTime = target;
    showToast(`${seconds >= 0 ? "⏩" : "⏪"} ${signLabel} → ${formatPlaybackTime(target)}`, "info");
    return;
  }
  try {
    const prog = await window.api.getPlayerProgress();
    if (prog && prog.duration > 30) {
      const target = Math.max(0, Math.min(prog.duration - 2, prog.currentTime + seconds));
      const ok = await window.api.seekPlayerTo(target);
      if (ok) {
        showToast(`${seconds >= 0 ? "⏩" : "⏪"} ${signLabel} → ${formatPlaybackTime(target)}`, "info");
        return;
      }
    }
    showToast("Inicia la reproducción primero para mover el tiempo.", "warning");
  } catch (_) {
  }
}
async function applyPlaybackSpeed(rate) {
  const numRate = Number(rate) || 1;
  const video = videoContainer.querySelector("video");
  if (video) {
    video.playbackRate = numRate;
    return;
  }
  try {
    await window.api.setPlayerPlaybackRate(numRate);
  } catch (_) {
  }
}
if (playerRewind10Btn) {
  playerRewind10Btn.onclick = () => skipPlayerBy(-10);
}
if (playerForward10Btn) {
  playerForward10Btn.onclick = () => skipPlayerBy(10);
}
if (playerSkipIntroBtn) {
  playerSkipIntroBtn.onclick = () => {
    if (activeAniSkipInterval) {
      const iv = activeAniSkipInterval;
      aniSkipDismissedTypes.add(iv.skipType);
      hideAniSkipOverlay();
      seekPlayerAbsolute(Math.ceil(iv.endTime), iv.label);
    } else {
      skipPlayerBy(85);
    }
  };
}
if (playerSpeedSelect) {
  playerSpeedSelect.onchange = () => {
    const rate = Number(playerSpeedSelect.value) || 1;
    applyPlaybackSpeed(rate);
    showToast(`Velocidad: ${rate}x`, "info");
  };
}
function isEpisodeComplete(currentTime, duration) {
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 30) return false;
  const ratio = currentTime / duration;
  const remaining = duration - currentTime;
  return ratio >= 0.8 || remaining <= 120;
}
function updatePlayerWatchedButton(epUrl) {
  if (!playerMarkWatchedBtn) return;
  if (!epUrl) {
    playerMarkWatchedBtn.style.display = "none";
    return;
  }
  const isWatched = watchedEpisodes.includes(epUrl);
  playerMarkWatchedBtn.style.display = "inline-flex";
  playerMarkWatchedBtn.classList.toggle("active", isWatched);
  playerMarkWatchedBtn.textContent = isWatched ? "✓ Visto" : "○ Visto";
  playerMarkWatchedBtn.title = isWatched ? "Marcar como no visto" : "Marcar como visto";
  playerMarkWatchedBtn.onclick = () => {
    toggleEpisodeWatched(epUrl, () => {
      updatePlayerWatchedButton(epUrl);
      if (watchedEpisodes.includes(epUrl) && currentAnimeData && currentPlayingEpNum !== null) {
        autoUpdateMALProgress(currentAnimeData, currentPlayingEpNum);
      }
      if (currentAnimeData && infoView.classList.contains("active")) {
        renderEpisodesGrid(currentAnimeData, currentAnimeDownloadedEps);
      }
    });
  };
}
function stopIframeProgressTracker() {
  if (progressTrackerTimer) {
    clearInterval(progressTrackerTimer);
    progressTrackerTimer = null;
  }
  progressTrackerState = null;
}
function startIframeProgressTracker(epUrl, epNum) {
  stopIframeProgressTracker();
  if (!epUrl) return;
  const saved = !watchedEpisodes.includes(epUrl) ? getEpisodeProgress(epUrl) : null;
  const shouldResume = Boolean(saved && saved.currentTime > 5 && saved.duration - saved.currentTime > 15);
  const state = {
    epUrl,
    epNum,
    resumeTarget: shouldResume ? saved.currentTime : 0,
    hasResumed: !shouldResume,
    markedWatched: watchedEpisodes.includes(epUrl),
    seekAttempts: 0,
    busy: false
  };
  progressTrackerState = state;
  progressTrackerTimer = setInterval(async () => {
    if (state.busy || progressTrackerState !== state) return;
    state.busy = true;
    try {
      const prog = await window.api.getPlayerProgress();
      if (!prog || !Number.isFinite(prog.duration) || prog.duration <= 30) return;
      if (!state.hasResumed && state.resumeTarget > 5) {
        state.seekAttempts += 1;
        const ok = await window.api.seekPlayerTo(state.resumeTarget);
        if (ok) {
          state.hasResumed = true;
          showToast(`Reanudando desde ${formatPlaybackTime(state.resumeTarget)}`, "info");
        } else if (state.seekAttempts >= 25) {
          state.hasResumed = true;
        }
        return;
      }
      if (prog.currentTime >= 5) {
        if (isEpisodeComplete(prog.currentTime, prog.duration)) {
          if (!state.markedWatched) {
            state.markedWatched = true;
            markEpisodeWatched(epUrl, () => {
              updatePlayerWatchedButton(epUrl);
              if (currentAnimeData) {
                autoUpdateMALProgress(currentAnimeData, epNum);
                if (infoView.classList.contains("active")) {
                  renderEpisodesGrid(currentAnimeData, currentAnimeDownloadedEps);
                }
              }
            });
          }
        } else if (!state.markedWatched) {
          saveEpisodeProgress(epUrl, prog.currentTime, prog.duration);
        }
        maybeShowNextEpisodeOverlay(epUrl, prog.currentTime, prog.duration);
        updateAniSkipOverlay(prog.currentTime, prog.duration);
      }
    } catch (_) {
    } finally {
      state.busy = false;
    }
  }, 1500);
}
function syncWindowsTaskbarControls(active = true, isPaused = false) {
  if (!window.api?.updateTaskbarState) return;
  if (!active) {
    window.api.updateTaskbarState({ active: false });
    return;
  }
  const hasPrev = Boolean(playerPrevEpBtn && playerPrevEpBtn.style.display !== "none");
  const hasNext = Boolean(playerNextEpBtn && playerNextEpBtn.style.display !== "none");
  window.api.updateTaskbarState({ active: true, hasPrev, hasNext, isPaused });
}
if (window.api?.onTaskbarAction) {
  window.api.onTaskbarAction(async (action) => {
    if (!playerModal || playerModal.style.display !== "block") return;
    if (action === "prev" && playerPrevEpBtn && playerPrevEpBtn.style.display !== "none") {
      playerPrevEpBtn.click();
    } else if (action === "next" && playerNextEpBtn && playerNextEpBtn.style.display !== "none") {
      playerNextEpBtn.click();
    } else if (action === "toggle") {
      const vid = videoContainer.querySelector("video");
      if (vid) {
        if (vid.paused) vid.play();
        else vid.pause();
        syncWindowsTaskbarControls(true, vid.paused);
      } else if (window.api?.togglePlayerPlayPause) {
        const res = await window.api.togglePlayerPlayPause();
        if (res?.ok) syncWindowsTaskbarControls(true, Boolean(res.isPaused));
      }
    }
  });
}
function updatePlayerEpisodeNav(epUrl, epNum = null) {
  currentPlayingEpUrl = epUrl;
  currentPlayingEpNum = epNum;
  updatePlayerWatchedButton(epUrl);
  if (!playerPrevEpBtn || !playerNextEpBtn) return;
  if (!currentAnimeData || !Array.isArray(currentAnimeData.episodes) || !epUrl) {
    playerPrevEpBtn.style.display = "none";
    playerNextEpBtn.style.display = "none";
    syncWindowsTaskbarControls(true, false);
    return;
  }
  const idx = currentAnimeData.episodes.findIndex((ep) => ep.url === epUrl);
  if (idx === -1) {
    playerPrevEpBtn.style.display = "none";
    playerNextEpBtn.style.display = "none";
    syncWindowsTaskbarControls(true, false);
    return;
  }
  const prevEp = idx > 0 ? currentAnimeData.episodes[idx - 1] : null;
  const nextEp = idx < currentAnimeData.episodes.length - 1 ? currentAnimeData.episodes[idx + 1] : null;
  if (prevEp) {
    playerPrevEpBtn.style.display = "inline-flex";
    playerPrevEpBtn.title = `Episodio ${prevEp.number}`;
    playerPrevEpBtn.onclick = () => playEpisode(prevEp.url, prevEp.number);
  } else {
    playerPrevEpBtn.style.display = "none";
  }
  if (nextEp) {
    playerNextEpBtn.style.display = "inline-flex";
    playerNextEpBtn.title = `Episodio ${nextEp.number}`;
    playerNextEpBtn.onclick = () => playEpisode(nextEp.url, nextEp.number);
  } else {
    playerNextEpBtn.style.display = "none";
  }
  syncWindowsTaskbarControls(true, false);
}
if (playerReloadBtn) {
  playerReloadBtn.onclick = () => {
    if (currentActiveServer) {
      renderPlayerServer(currentActiveServer);
      showToast("Recargando reproductor...", "info");
    }
  };
}
function rankServer(server) {
  const name = `${server.server || ""} ${server.url || ""}`.toLowerCase();
  if (name.includes("hls") || name.includes("zilla")) return 1;
  if (name.includes("jkplayer")) return 2;
  if (name.includes("yourupload")) return 3;
  if (name.includes("mp4upload")) return 4;
  if (name.includes("filemoon")) return 5;
  if (name.includes("streamwish")) return 6;
  if (name.includes("voe")) return 7;
  if (name.includes("ok.ru") || name === "ok") return 8;
  if (name.includes("dood")) return 9;
  if (name.includes("upnshare") || name.includes("uns.bio")) return 10;
  if (name.includes("mega")) return 20;
  return 15;
}
function renderPlayerServer(server) {
  if (!server) return;
  currentActiveServer = server;
  if (playerReloadBtn) playerReloadBtn.style.display = "inline-flex";
  const raw = server.code || server.url || "";
  const directUrl = server.url && /\.(m3u8|mp4|mkv|webm)(\?|$)/i.test(server.url) ? server.url : null;
  if (directUrl) {
    setExternalPlayerTarget({
      target: directUrl,
      title: playerEpisodeTitle?.textContent || "",
      referer: currentAnimeData?.url || ""
    });
  } else {
    setExternalPlayerTarget(null);
  }
  videoContainer.innerHTML = raw.includes("<iframe") ? raw : `<iframe src="${raw}" allowfullscreen allow="autoplay; fullscreen; encrypted-media; picture-in-picture" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
  if (currentPlayingEpUrl) {
    startIframeProgressTracker(currentPlayingEpUrl, currentPlayingEpNum);
  }
}
function setupPlayerToolbar({ title, serversByVariant, initialVariant, epUrl = null, epNum = null }) {
  if (playerEpisodeTitle) playerEpisodeTitle.textContent = title || "Reproductor";
  updatePlayerEpisodeNav(epUrl, epNum);
  if (!playerVariantButtons || !playerServerButtons) return;
  playerVariantButtons.innerHTML = "";
  playerServerButtons.innerHTML = "";
  if (!serversByVariant) {
    stopIframeProgressTracker();
    currentActiveServer = null;
    if (playerReloadBtn) playerReloadBtn.style.display = "none";
    return;
  }
  const availableVariants = Object.keys(serversByVariant).filter((v) => (serversByVariant[v] || []).length > 0);
  let activeVariant = availableVariants.includes(initialVariant) ? initialVariant : availableVariants[0];
  const renderServersForVariant = (variant) => {
    activeVariant = variant;
    playerVariantButtons.querySelectorAll(".player-pill-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.variant === variant);
    });
    const list = [...serversByVariant[variant] || []].sort((a, b) => rankServer(a) - rankServer(b));
    playerServerButtons.innerHTML = "";
    list.forEach((srv, idx) => {
      const btn = document.createElement("button");
      btn.className = `player-pill-btn${idx === 0 ? " active" : ""}`;
      btn.textContent = srv.server || `Servidor ${idx + 1}`;
      btn.onclick = () => {
        playerServerButtons.querySelectorAll(".player-pill-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        renderPlayerServer(srv);
      };
      playerServerButtons.appendChild(btn);
    });
    if (list.length > 0) {
      renderPlayerServer(list[0]);
    }
  };
  if (availableVariants.length > 1) {
    availableVariants.forEach((variant) => {
      const btn = document.createElement("button");
      btn.className = `player-pill-btn${variant === activeVariant ? " active" : ""}`;
      btn.dataset.variant = variant;
      btn.textContent = variant;
      btn.onclick = () => renderServersForVariant(variant);
      playerVariantButtons.appendChild(btn);
    });
  } else if (availableVariants.length === 1) {
    const badge = document.createElement("span");
    badge.className = "player-pill-btn active";
    badge.style.cursor = "default";
    badge.textContent = availableVariants[0];
    playerVariantButtons.appendChild(badge);
  }
  if (activeVariant) {
    renderServersForVariant(activeVariant);
  }
}
async function playEpisode(url, epNum) {
  hideNextEpisodeOverlay();
  hideAniSkipOverlay();
  setExternalPlayerTarget(null);
  nextEpDismissedForUrl = null;
  if (playerSpeedSelect) playerSpeedSelect.value = "1";
  recordActiveDay();
  if (currentAnimeData?.url) unDismissContinueWatchingItem(currentAnimeData.url);
  stopIframeProgressTracker();
  showLoading(true);
  try {
    const epTitle = currentAnimeData ? `${currentAnimeData.title} — Ep. ${epNum ?? "?"}` : `Episodio ${epNum ?? "?"}`;
    loadAniSkipForEpisode(epNum);
    if (currentAnimeData && epNum !== void 0) {
      const cleanUrl = currentAnimeData.url.replace(/\/$/, "");
      const slug = cleanUrl.split("/").pop();
      const localPath = await window.api.getDownloadedFilePath({ slug, title: currentAnimeData.title, epNum });
      if (localPath) {
        setupPlayerToolbar({ title: `${epTitle} (Local)`, serversByVariant: null, epUrl: url, epNum });
        setExternalPlayerTarget({ target: localPath, title: epTitle });
        const fileUrl = "file:///" + localPath.replace(/\\/g, "/");
        videoContainer.innerHTML = `<video id="native-player" controls autoplay style="width:100%;height:100%;outline:none;background:#000;">
                    <source src="${fileUrl}" type="video/mp4">
                    <source src="${fileUrl}" type="video/webm">
                    <source src="${fileUrl}" type="video/ogg">
                    Tu sistema no soporta la reproducción de este video.
                </video>`;
        const video = videoContainer.querySelector("video");
        const savedProg = !watchedEpisodes.includes(url) ? getEpisodeProgress(url) : null;
        const legacyResume = parseFloat(localStorage.getItem(`resume-${slug}-${epNum}`) || 0);
        const resumeAt = savedProg?.currentTime || legacyResume || 0;
        let localMarkedWatched = watchedEpisodes.includes(url);
        let lastSavedSec = 0;
        video.onplay = () => syncWindowsTaskbarControls(true, false);
        video.onpause = () => syncWindowsTaskbarControls(true, true);
        video.onloadedmetadata = () => {
          if (resumeAt > 5 && video.duration - resumeAt > 15) {
            video.currentTime = resumeAt;
            showToast(`Reanudando desde ${formatPlaybackTime(resumeAt)}`, "info");
          }
        };
        video.ontimeupdate = () => {
          if (!video.duration || video.duration <= 30) return;
          if (isEpisodeComplete(video.currentTime, video.duration)) {
            if (!localMarkedWatched) {
              localMarkedWatched = true;
              localStorage.removeItem(`resume-${slug}-${epNum}`);
              markEpisodeWatched(url, () => {
                updatePlayerWatchedButton(url);
                if (currentAnimeData) {
                  autoUpdateMALProgress(currentAnimeData, epNum);
                }
              });
            }
          } else if (video.currentTime > 5 && Math.abs(video.currentTime - lastSavedSec) >= 2) {
            lastSavedSec = video.currentTime;
            saveEpisodeProgress(url, video.currentTime, video.duration);
            localStorage.setItem(`resume-${slug}-${epNum}`, video.currentTime);
          }
          maybeShowNextEpisodeOverlay(url, video.currentTime, video.duration);
          updateAniSkipOverlay(video.currentTime, video.duration);
        };
        video.onended = () => {
          localStorage.removeItem(`resume-${slug}-${epNum}`);
          if (!localMarkedWatched) {
            localMarkedWatched = true;
            markEpisodeWatched(url, () => {
              updatePlayerWatchedButton(url);
              if (currentAnimeData) autoUpdateMALProgress(currentAnimeData, epNum);
            });
          }
          if (currentAnimeData && Array.isArray(currentAnimeData.episodes)) {
            const idx = currentAnimeData.episodes.findIndex((ep) => ep.url === url);
            const nextEp = idx !== -1 && idx < currentAnimeData.episodes.length - 1 ? currentAnimeData.episodes[idx + 1] : null;
            if (nextEp) {
              showToast(`Reproduciendo siguiente: Ep. ${nextEp.number}`, "info");
              playEpisode(nextEp.url, nextEp.number);
            }
          }
        };
        video._keyHandler = (e) => {
          if (!video.isConnected) return;
          switch (e.key) {
            case " ":
            case "k":
              e.preventDefault();
              video.paused ? video.play() : video.pause();
              break;
            case "ArrowRight":
            case "l":
              e.preventDefault();
              video.currentTime = Math.min(video.duration, video.currentTime + 10);
              break;
            case "ArrowLeft":
            case "j":
              e.preventDefault();
              video.currentTime = Math.max(0, video.currentTime - 10);
              break;
            case "ArrowUp":
              e.preventDefault();
              video.volume = Math.min(1, video.volume + 0.1);
              break;
            case "ArrowDown":
              e.preventDefault();
              video.volume = Math.max(0, video.volume - 0.1);
              break;
            case "f":
              e.preventDefault();
              if (document.fullscreenElement) document.exitFullscreen();
              else video.requestFullscreen();
              break;
            case "m":
              e.preventDefault();
              video.muted = !video.muted;
              break;
          }
        };
        document.addEventListener("keydown", video._keyHandler);
        openPlayerModal();
        if (currentAnimeData) addToHistory(currentAnimeData, renderHistory);
        showLoading(false);
        return;
      }
    }
    const epCacheKey = `${url}:${megaSwitch.checked}`;
    const cachedEp = getCachedValue(episodeLinksCache, epCacheKey, CACHE_TTL_EPISODE);
    const response = cachedEp || await window.api.getEpisodeLinks(url, megaSwitch.checked);
    if (!cachedEp) setCachedValue(episodeLinksCache, epCacheKey, response, 40);
    if (currentAnimeData && Array.isArray(currentAnimeData.episodes)) {
      const curIdx = currentAnimeData.episodes.findIndex((e) => e.url === url);
      const nextEp = curIdx !== -1 && curIdx < currentAnimeData.episodes.length - 1 ? currentAnimeData.episodes[curIdx + 1] : null;
      if (nextEp) {
        const nextKey = `${nextEp.url}:${megaSwitch.checked}`;
        if (!getCachedValue(episodeLinksCache, nextKey, CACHE_TTL_EPISODE)) {
          window.api.getEpisodeLinks(nextEp.url, megaSwitch.checked).then((res) => setCachedValue(episodeLinksCache, nextKey, res, 40)).catch(() => {
          });
        }
      }
    }
    const preferredStream = (localStorage.getItem("preferred-stream-variant") || "SUB").toUpperCase();
    const serversByVariant = { SUB: [], DUB: [] };
    if (response.data?.streamLinks) {
      const sl = response.data.streamLinks;
      serversByVariant.SUB = sl.SUB || sl.sub || [];
      serversByVariant.DUB = sl.DUB || sl.dub || [];
    }
    if (serversByVariant.SUB.length === 0 && serversByVariant.DUB.length === 0 && response.data?.servers) {
      if (Array.isArray(response.data.servers)) {
        serversByVariant.SUB = response.data.servers;
      } else {
        const s = response.data.servers;
        serversByVariant.SUB = s.sub || s.SUB || s.default || [];
        serversByVariant.DUB = s.dub || s.DUB || [];
      }
    }
    if (serversByVariant.SUB.length === 0 && serversByVariant.DUB.length === 0) {
      showToast("No se encontraron servidores de reproducción.", "error");
      showLoading(false);
      return;
    }
    setupPlayerToolbar({
      title: epTitle,
      serversByVariant,
      initialVariant: preferredStream,
      epUrl: url,
      epNum
    });
    openPlayerModal();
    if (currentAnimeData) addToHistory(currentAnimeData, renderHistory);
  } catch (error) {
    showToast("Error al reproducir: " + error.message, "error");
  } finally {
    showLoading(false);
  }
}
function openPlayerModal() {
  playerModal.style.display = "block";
  playerModal.classList.add("modal-open");
}
async function closePlayerModal() {
  const video = videoContainer.querySelector("video");
  if (video) {
    if (currentPlayingEpUrl && Number.isFinite(video.duration) && video.duration > 30 && video.currentTime > 5) {
      if (isEpisodeComplete(video.currentTime, video.duration)) {
        markEpisodeWatched(currentPlayingEpUrl);
      } else if (!watchedEpisodes.includes(currentPlayingEpUrl)) {
        saveEpisodeProgress(currentPlayingEpUrl, video.currentTime, video.duration);
      }
    }
    if (video._keyHandler) {
      document.removeEventListener("keydown", video._keyHandler);
    }
  } else if (progressTrackerState && progressTrackerState.hasResumed && currentPlayingEpUrl) {
    try {
      const prog = await window.api.getPlayerProgress();
      if (prog && prog.duration > 30 && prog.currentTime >= 5) {
        if (isEpisodeComplete(prog.currentTime, prog.duration)) {
          markEpisodeWatched(currentPlayingEpUrl, () => {
            if (currentAnimeData && currentPlayingEpNum !== null) {
              autoUpdateMALProgress(currentAnimeData, currentPlayingEpNum);
            }
          });
        } else if (!watchedEpisodes.includes(currentPlayingEpUrl)) {
          saveEpisodeProgress(currentPlayingEpUrl, prog.currentTime, prog.duration);
        }
      }
    } catch (_) {
    }
  }
  hideNextEpisodeOverlay();
  hideAniSkipOverlay();
  setExternalPlayerTarget(null);
  syncWindowsTaskbarControls(false);
  stopIframeProgressTracker();
  playerModal.style.display = "none";
  playerModal.classList.remove("modal-open");
  videoContainer.innerHTML = "";
  if (currentAnimeData && infoView && infoView.classList.contains("active")) {
    displayAnimeDetails(currentAnimeData);
  } else if (homeView && homeView.classList.contains("active")) {
    renderContinueWatchingStrip();
  }
}
function playLocalFileDirectly(fullPath, title) {
  hideNextEpisodeOverlay();
  hideAniSkipOverlay();
  setupPlayerToolbar({ title: `${title} (Local)`, serversByVariant: null, epUrl: null });
  setExternalPlayerTarget({ target: fullPath, title });
  const fileUrl = "file:///" + fullPath.replace(/\\/g, "/");
  videoContainer.innerHTML = `<video id="native-player" controls autoplay style="width:100%;height:100%;outline:none;background:#000;">
        <source src="${fileUrl}" type="video/mp4">
        <source src="${fileUrl}" type="video/webm">
        <source src="${fileUrl}" type="video/ogg">
        Tu sistema no soporta la reproducción de este video.
    </video>`;
  const vid = videoContainer.querySelector("video");
  if (vid) {
    vid.onplay = () => syncWindowsTaskbarControls(true, false);
    vid.onpause = () => syncWindowsTaskbarControls(true, true);
  }
  openPlayerModal();
}
window.playLocalFileDirectly = playLocalFileDirectly;
window.openDownloadInExternalPlayer = (fullPath, title) => {
  openInExternalPlayer({ target: fullPath, title });
};
const allViews = [homeView, infoView, historyView, favoritesView, downloadsView, scheduleView, statsView, settingsView, malView].filter(Boolean);
function switchView(viewName) {
  if (viewName === "info" && activeViewName !== "info") {
    previousViewName = activeViewName;
  }
  activeViewName = viewName;
  if (viewName === "search-results") {
    allViews.forEach((v) => v.classList.remove("active"));
    const srView2 = document.getElementById("search-results-view");
    if (srView2) srView2.classList.add("active");
    navItems.forEach((nav) => nav.classList.remove("active"));
    scrollToTop();
    return;
  }
  allViews.forEach((v) => v.classList.remove("active"));
  const srView = document.getElementById("search-results-view");
  if (srView) srView.classList.remove("active");
  const target = document.getElementById(viewName + "-view");
  if (target) target.classList.add("active");
  if (viewName === "home") renderHomeDashboard();
  else if (viewName === "history") renderHistory();
  else if (viewName === "favorites") renderFavorites();
  else if (viewName === "downloads") refreshDownloadsView();
  else if (viewName === "schedule") renderScheduleView(false);
  else if (viewName === "stats") renderStatsView();
  else if (viewName === "settings") {
    loadDownloadsDir();
    renderMALSettings();
    refreshExternalPlayerDetection();
    refreshSettingsSystemCards();
  } else if (viewName === "mal") loadMALDashboard(true);
  navItems.forEach((nav) => nav.classList.toggle("active", nav.dataset.view === viewName));
  scrollToTop();
}
function formatBytes(bytes) {
  if (!bytes) return "0 MB";
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
}
function renderActiveDownloadsPanel() {
  const section = document.getElementById("active-downloads-section");
  const listEl = document.getElementById("active-downloads-list");
  if (!section || !listEl) return;
  const entries = Object.entries(window.activeDownloads || {});
  if (entries.length === 0) {
    section.style.display = "none";
    listEl.innerHTML = "";
    return;
  }
  section.style.display = "block";
  listEl.innerHTML = entries.map(([key, item]) => {
    const safeKey = key.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const statusText = item.status === "queued" ? "En cola (esperando turno)..." : item.status === "preparing" ? "Resolviendo servidor..." : "Descargando...";
    return `
        <div class="download-item">
            <div class="download-info">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
                    <h4>${item.animeTitle || "Episodio"} — Ep. ${item.epNumber ?? "?"}</h4>
                    <button class="player-pill-btn dl-del-btn" onclick="window.cancelDownload('${safeKey}')" title="Cancelar descarga">✕ Cancelar</button>
                </div>
                <div style="display:flex;justify-content:space-between;font-size:0.82rem;color:var(--text-muted);margin-top:4px;">
                    <span>${statusText}</span>
                    <span>${item.progress || 0}%</span>
                </div>
                <div class="progress-container">
                    <div class="progress-bar" style="width:${item.progress || 0}%"></div>
                </div>
            </div>
        </div>
    `;
  }).join("");
}
window.renderActiveDownloadsPanel = renderActiveDownloadsPanel;
async function refreshDownloadsView() {
  renderActiveDownloadsPanel();
  const container = document.getElementById("local-downloads-list");
  if (!container) return;
  try {
    const files = await window.api.listAllDownloads();
    if (!files || files.length === 0) {
      container.innerHTML = `
                <div class="empty-downloads-box">
                    <p>No tienes episodios descargados todavía.</p>
                    <span style="font-size:0.85rem;color:var(--text-muted);">Entra a cualquier anime y pulsa el botón de descarga junto a un episodio (o usa "⬇ Lote").</span>
                </div>`;
      return;
    }
    const groups = {};
    for (const f of files) {
      const g = f.group || "General";
      if (!groups[g]) groups[g] = [];
      groups[g].push(f);
    }
    container.innerHTML = Object.entries(groups).map(([groupName, items]) => {
      items.sort((a, b) => (a.episode || 0) - (b.episode || 0));
      const totalSize = items.reduce((acc, i) => acc + (i.size || 0), 0);
      return `
                <div class="dl-group-card">
                    <div class="dl-group-header">
                        <h4>${groupName.replace(/-/g, " ")}</h4>
                        <span>${items.length} archivo${items.length > 1 ? "s" : ""} • ${formatBytes(totalSize)}</span>
                    </div>
                    <div class="dl-group-files">
                        ${items.map((file) => {
        const safePath = file.fullPath.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
        const safeName = file.name.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
        return `
                                <div class="dl-file-row">
                                    <div class="dl-file-info">
                                        <span class="dl-file-name">${file.episode ? `Ep. ${file.episode} — ` : ""}${file.name}</span>
                                        <span class="dl-file-meta">${formatBytes(file.size)}</span>
                                    </div>
                                    <div class="dl-file-actions">
                                        <button class="player-pill-btn active" onclick="window.playLocalFileDirectly('${safePath}', '${safeName}')">▶ Ver</button>
                                        <button class="player-pill-btn" onclick="window.openDownloadInExternalPlayer('${safePath}', '${safeName}')" title="Abrir en reproductor externo (VLC / MPV)">↗ Externo</button>
                                        <button class="player-pill-btn dl-del-btn" onclick="window.deleteDownloadByPath('${safePath}', this)" title="Eliminar">🗑</button>
                                    </div>
                                </div>
                            `;
      }).join("")}
                    </div>
                </div>
            `;
    }).join("");
  } catch (e) {
    container.innerHTML = `<p class="no-results">Error al leer descargas: ${e.message}</p>`;
  }
}
window.refreshDownloadsView = refreshDownloadsView;
window.deleteDownloadByPath = async (targetPath, btn) => {
  if (!btn.classList.contains("confirming")) {
    btn.classList.add("confirming");
    btn.textContent = "¿Borrar?";
    setTimeout(() => {
      if (btn.isConnected) {
        btn.classList.remove("confirming");
        btn.textContent = "🗑";
      }
    }, 3e3);
    return;
  }
  const ok = await window.api.deleteFileByPath(targetPath);
  if (ok) {
    showToast("Archivo eliminado", "success");
    refreshDownloadsView();
  } else {
    showToast("No se pudo eliminar el archivo", "error");
  }
};
const openDlFolderBtn = document.getElementById("open-downloads-folder-btn");
if (openDlFolderBtn) openDlFolderBtn.onclick = () => window.api.openDownloadsDir();
const refreshDlBtn = document.getElementById("refresh-downloads-btn");
if (refreshDlBtn) refreshDlBtn.onclick = () => refreshDownloadsView();
const cleanWatchedDlBtn = document.getElementById("clean-watched-downloads-btn");
if (cleanWatchedDlBtn) {
  let pendingWatchedFiles = null;
  let confirmResetTimer = null;
  const resetCleanBtn = () => {
    pendingWatchedFiles = null;
    cleanWatchedDlBtn.classList.remove("confirming");
    cleanWatchedDlBtn.textContent = "🧹 Borrar ya vistos";
  };
  cleanWatchedDlBtn.onclick = async () => {
    try {
      if (!pendingWatchedFiles) {
        const allFiles = await window.api.listAllDownloads();
        const watchedFiles = findWatchedDownloadedFiles(allFiles);
        if (watchedFiles.length === 0) {
          showToast("No hay descargas marcadas como vistas para borrar.", "info");
          return;
        }
        const bytes = watchedFiles.reduce((acc, f) => acc + (f.size || 0), 0);
        pendingWatchedFiles = watchedFiles;
        cleanWatchedDlBtn.classList.add("confirming");
        cleanWatchedDlBtn.textContent = `¿Borrar ${watchedFiles.length} visto${watchedFiles.length === 1 ? "" : "s"} (${formatBytes(bytes)})?`;
        clearTimeout(confirmResetTimer);
        confirmResetTimer = setTimeout(resetCleanBtn, 5e3);
        return;
      }
      clearTimeout(confirmResetTimer);
      let deleted = 0;
      let freedBytes = 0;
      for (const f of pendingWatchedFiles) {
        const ok = await window.api.deleteFileByPath(f.fullPath);
        if (ok) {
          deleted += 1;
          freedBytes += f.size || 0;
        }
      }
      resetCleanBtn();
      showToast(`🧹 Eliminados ${deleted} episodios ya vistos (${formatBytes(freedBytes)} liberados)`, "success");
      refreshDownloadsView();
    } catch (err) {
      resetCleanBtn();
      showToast("Error al limpiar descargas: " + err.message, "error");
    }
  };
}
function createDiscoverCardHtml(item) {
  const malId = item.mal_id;
  const title = item.title || "Sin título";
  const safeTitle = title.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const image = item.images?.jpg?.large_image_url || item.images?.jpg?.image_url || "https://placehold.co/400x600?text=Sin+Imagen";
  const score = item.score || "N/A";
  const type = item.type || "TV";
  return `
        <div class="anime-card cinema-card" onclick="window.searchAndPlayAnimeMAL('${safeTitle}', ${malId})">
            <div class="anime-card-media">
                <img src="${image}" alt="${title.replace(/"/g, "&quot;")}" loading="lazy" onerror="this.src='https://placehold.co/400x600?text=Sin+Imagen'">
                <div class="card-top-badges">
                    ${score !== "N/A" ? `<span class="card-badge card-badge-score">★ ${score}</span>` : "<span></span>"}
                    <span class="card-badge card-badge-source">${type}</span>
                </div>
                <div class="card-play-overlay">
                    <div class="card-play-circle">
                        <svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>
                    </div>
                </div>
                <div class="card-bottom-info">
                    <h3 title="${title.replace(/"/g, "&quot;")}">${title}</h3>
                    <div class="card-bottom-meta">
                        <span class="type-pill">${item.episodes && item.episodes !== "?" ? `${item.episodes} eps` : "En emisión"}</span>
                    </div>
                </div>
            </div>
        </div>
    `;
}
async function loadHomeDiscoverSections() {
  const seasonContainer = document.getElementById("home-season-grid");
  const topContainer = document.getElementById("home-top-grid");
  if (!seasonContainer || !topContainer) return;
  const getCached = async (key, fetcher) => {
    try {
      const raw = sessionStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch (_) {
    }
    const res = await fetcher();
    const items = (res?.data || []).slice(0, 6);
    try {
      sessionStorage.setItem(key, JSON.stringify(items));
    } catch (_) {
    }
    return items;
  };
  try {
    const [seasonItems, topItems] = await Promise.all([
      getCached("home-season-v1", () => getSeasonalAnime(1)),
      getCached("home-top-v1", () => getTopAnime("bypopularity", 1))
    ]);
    if (seasonContainer.isConnected) {
      seasonContainer.innerHTML = seasonItems.map(createDiscoverCardHtml).join("");
    }
    if (topContainer.isConnected) {
      topContainer.innerHTML = topItems.map(createDiscoverCardHtml).join("");
    }
  } catch (e) {
    console.warn("Home discover load failed:", e);
  }
}
function renderHomeDashboard() {
  const historyList = history.slice(0, 6);
  const favoritesList = favorites.slice(0, 6);
  const heroAnime = favoritesList[0] || historyList[0];
  let html = `
        <div id="continue-watching-section" class="dashboard-section cw-section" style="display:none;">
            <div class="section-header">
                <h2>▶ Continuar Viendo</h2>
                <span class="view-all" onclick="switchView('history')">Ver historial</span>
            </div>
            <div id="continue-watching-strip" class="cw-strip"></div>
        </div>
    `;
  html += heroAnime ? `
        <div class="home-hero cinema-hero">
            <div class="cinema-hero-bg" style="background-image:url('${(heroAnime.image || "").replace(/'/g, "\\'")}')"></div>
            <div class="cinema-hero-scrim"></div>
            <div class="hero-content">
                <span class="hero-badge">✦ DESTACADO DE TU BIBLIOTECA</span>
                <h1>${heroAnime.title}</h1>
                <p>Retoma exactamente donde lo dejaste o explora tus episodios descargados sin interrupciones.</p>
                <div class="hero-actions">
                    <button class="btn-primary" onclick="window.showAnimeInfo('${heroAnime.url}')">▶ Ver Ahora</button>
                    <button class="btn-secondary" onclick="window.switchView('mal')">Explorar Tendencias</button>
                </div>
            </div>
            <div class="hero-image"><img src="${heroAnime.image}" alt="Hero" loading="lazy"></div>
        </div>
    ` : `
        <div class="home-hero cinema-hero" style="min-height: 230px;">
            <div class="cinema-hero-scrim"></div>
            <div class="hero-content">
                <span class="hero-badge">✦ ANIME1V DESKTOP</span>
                <h1>Tu cine de anime personal</h1>
                <p>Busca cualquier serie en la barra superior, explora los estrenos de temporada o descarga episodios para ver sin conexión.</p>
                <div class="hero-actions">
                    <button class="btn-primary" onclick="document.getElementById('search-input').focus()">▶ Buscar Anime</button>
                    <button class="btn-secondary" onclick="window.switchView('mal')">Explorar MyAnimeList</button>
                </div>
            </div>
        </div>
    `;
  if (favoritesList.length > 0) html += `<div class="dashboard-section"><div class="section-header"><h2>Tus Favoritos</h2><span class="view-all" onclick="switchView('favorites')">Ver todo</span></div><div class="dashboard-grid">${favoritesList.map((a) => createAnimeCardHtml(a, false)).join("")}</div></div>`;
  html += `
        <div class="dashboard-section">
            <div class="section-header">
                <h2>🔥 En Emisión Ahora</h2>
                <span class="view-all" onclick="window.openMALTab('season')">Ver temporada</span>
            </div>
            <div id="home-season-grid" class="dashboard-grid">
                ${Array.from({ length: 6 }, () => '<div class="anime-card skeleton-card"><div class="skeleton skeleton-img"></div><div class="info"><div class="skeleton skeleton-title"></div><div class="skeleton skeleton-meta"></div></div></div>').join("")}
            </div>
        </div>
        <div class="dashboard-section">
            <div class="section-header">
                <h2>⭐ Más Populares</h2>
                <span class="view-all" onclick="window.openMALTab('top')">Ver top</span>
            </div>
            <div id="home-top-grid" class="dashboard-grid">
                ${Array.from({ length: 6 }, () => '<div class="anime-card skeleton-card"><div class="skeleton skeleton-img"></div><div class="info"><div class="skeleton skeleton-title"></div><div class="skeleton skeleton-meta"></div></div></div>').join("")}
            </div>
        </div>
    `;
  homeView.innerHTML = html;
  renderContinueWatchingStrip();
  loadHomeDiscoverSections();
}
window.openMALTab = (tab) => {
  currentMALTab = tab;
  switchView("mal");
};
function updateSidebarWidgets() {
  const favCountEl = document.getElementById("sidebar-fav-count");
  const histCountEl = document.getElementById("sidebar-hist-count");
  if (favCountEl) {
    favCountEl.textContent = String(favorites.length);
    favCountEl.style.display = favorites.length > 0 ? "inline-flex" : "none";
  }
  if (histCountEl) {
    histCountEl.textContent = String(history.length);
    histCountEl.style.display = history.length > 0 ? "inline-flex" : "none";
  }
  const resumeWidget = document.getElementById("sidebar-now-playing");
  if (!resumeWidget) return;
  const latest = history[0];
  if (!latest) {
    resumeWidget.style.display = "none";
    resumeWidget.innerHTML = "";
    return;
  }
  const safeUrl = (latest.url || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const safeTitle = (latest.title || "").replace(/"/g, "&quot;");
  resumeWidget.style.display = "block";
  resumeWidget.innerHTML = `
        <div class="sidebar-resume-card" onclick="window.showAnimeInfo('${safeUrl}')">
            <div class="sidebar-resume-bg" style="background-image:url('${(latest.image || "").replace(/'/g, "\\'")}')"></div>
            <div class="sidebar-resume-inner">
                <img src="${latest.image}" alt="${safeTitle}" onerror="this.src='https://placehold.co/80x110?text=A1V'">
                <div class="sidebar-resume-text">
                    <span class="sidebar-resume-kicker">ÚLTIMO VISTO</span>
                    <h4 title="${safeTitle}">${latest.title}</h4>
                    <span class="sidebar-resume-cta">▶ Continuar</span>
                </div>
            </div>
        </div>
    `;
}
const renderHistory = () => {
  historyGrid.innerHTML = history.length ? history.map((a) => createAnimeCardHtml(a, true)).join("") : '<p class="no-results">No hay historial.</p>';
  updateSidebarWidgets();
};
let selectedCollectionId = "all";
let selectedLocalStatusFilter = "all";
let selectedFavSort = "recent";
const renderFavorites = () => {
  const collectionsBar = document.getElementById("collections-bar");
  const collections = getCollections();
  if (selectedCollectionId !== "all" && !collections.some((c) => c.id === selectedCollectionId)) {
    selectedCollectionId = "all";
  }
  if (collectionsBar) {
    collectionsBar.innerHTML = [
      `<button class="collection-tab ${selectedCollectionId === "all" ? "active" : ""}" data-col-id="all">♥ Favoritos <span>(${favorites.length})</span></button>`,
      ...collections.map((c) => `
                <div class="collection-tab-wrap">
                    <button class="collection-tab ${selectedCollectionId === c.id ? "active" : ""}" data-col-id="${c.id}">${c.emoji} ${c.name} <span>(${c.items.length})</span></button>
                    <button class="collection-del-btn" data-del-col="${c.id}" title="Eliminar lista">&times;</button>
                </div>
            `)
    ].join("");
    collectionsBar.querySelectorAll("[data-col-id]").forEach((btn) => {
      btn.onclick = () => {
        selectedCollectionId = btn.dataset.colId;
        renderFavorites();
      };
    });
    collectionsBar.querySelectorAll("[data-del-col]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        deleteCollection(btn.dataset.delCol);
        if (selectedCollectionId === btn.dataset.delCol) selectedCollectionId = "all";
        showToast("Colección eliminada", "info");
        renderFavorites();
      };
    });
  }
  const sourceList = selectedCollectionId === "all" ? [...favorites] : [...collections.find((c) => c.id === selectedCollectionId)?.items || []];
  let filtered = sourceList;
  if (selectedLocalStatusFilter !== "all") {
    filtered = filtered.filter((a) => getLocalAnimeRating(a).status === selectedLocalStatusFilter);
  }
  if (selectedFavSort === "rating_desc") {
    filtered.sort((a, b) => (getLocalAnimeRating(b).rating || 0) - (getLocalAnimeRating(a).rating || 0));
  } else if (selectedFavSort === "rating_asc") {
    filtered.sort((a, b) => (getLocalAnimeRating(a).rating || 0) - (getLocalAnimeRating(b).rating || 0));
  } else if (selectedFavSort === "title_asc") {
    filtered.sort((a, b) => (a.title || "").localeCompare(b.title || "", "es"));
  }
  if (filtered.length > 0) {
    favoritesGrid.innerHTML = filtered.map((a) => createAnimeCardHtml(a, false)).join("");
  } else if (sourceList.length > 0 && selectedLocalStatusFilter !== "all") {
    favoritesGrid.innerHTML = '<p class="no-results">Ningún anime en esta lista coincide con el estado seleccionado.</p>';
  } else if (selectedCollectionId === "all") {
    favoritesGrid.innerHTML = '<p class="no-results">No tienes favoritos aún.</p>';
  } else {
    const col = collections.find((c) => c.id === selectedCollectionId);
    favoritesGrid.innerHTML = `<p class="no-results">La lista "${col?.name || ""}" está vacía. Abre cualquier anime y pulsa "📁 Listas" para agregarlo.</p>`;
  }
  updateSidebarWidgets();
};
const favStatusPills = document.getElementById("fav-status-pills");
if (favStatusPills) {
  favStatusPills.querySelectorAll("[data-local-status]").forEach((btn) => {
    btn.onclick = () => {
      selectedLocalStatusFilter = btn.dataset.localStatus;
      favStatusPills.querySelectorAll("[data-local-status]").forEach((b) => b.classList.toggle("active", b === btn));
      renderFavorites();
    };
  });
}
const favSortSelect = document.getElementById("fav-sort-select");
if (favSortSelect) {
  favSortSelect.onchange = () => {
    selectedFavSort = favSortSelect.value;
    renderFavorites();
  };
}
const toggleNewColBtn = document.getElementById("toggle-new-collection-btn");
const newColForm = document.getElementById("new-collection-form");
const saveNewColBtn = document.getElementById("save-new-collection-btn");
const shareColBtn = document.getElementById("share-current-collection-btn");
const toggleImportColBtn = document.getElementById("toggle-import-collection-btn");
const importColForm = document.getElementById("import-collection-form");
const importColInput = document.getElementById("import-col-code-input");
const confirmImportColBtn = document.getElementById("confirm-import-collection-btn");
if (toggleNewColBtn && newColForm) {
  toggleNewColBtn.onclick = () => {
    if (importColForm) importColForm.style.display = "none";
    const visible = newColForm.style.display !== "none";
    newColForm.style.display = visible ? "none" : "flex";
    if (!visible) document.getElementById("new-col-name")?.focus();
  };
}
if (toggleImportColBtn && importColForm) {
  toggleImportColBtn.onclick = () => {
    if (newColForm) newColForm.style.display = "none";
    const visible = importColForm.style.display !== "none";
    importColForm.style.display = visible ? "none" : "flex";
    if (!visible) importColInput?.focus();
  };
}
if (shareColBtn) {
  shareColBtn.onclick = async () => {
    let name = "Mis Favoritos";
    let emoji = "♥";
    let items = favorites;
    if (selectedCollectionId !== "all") {
      const col = getCollections().find((c) => c.id === selectedCollectionId);
      if (col) {
        name = col.name;
        emoji = col.emoji || "⭐";
        items = col.items || [];
      }
    }
    if (!items || items.length === 0) {
      showToast("Esta lista está vacía; agrega al menos un anime para compartir.", "warning");
      return;
    }
    try {
      const code = encodeCollectionShareCode({ name, emoji, items });
      await navigator.clipboard.writeText(code);
      showToast(`🤝 Código de "${name}" (${items.length} animes) copiado — ¡mándalo a tus amigos!`, "success");
    } catch (e) {
      showToast("No se pudo copiar el código: " + e.message, "error");
    }
  };
}
if (confirmImportColBtn) {
  confirmImportColBtn.onclick = () => {
    const raw = (importColInput?.value || "").trim();
    if (!raw) {
      showToast("Pega primero el código A1V-LIST:... que te compartió tu amigo.", "warning");
      return;
    }
    try {
      const created = importSharedCollectionCode(raw);
      selectedCollectionId = created.id;
      if (importColInput) importColInput.value = "";
      if (importColForm) importColForm.style.display = "none";
      showToast(`📥 Lista "${created.name}" importada (${created.items.length} animes)`, "success");
      renderFavorites();
    } catch (e) {
      showToast(e.message || "Código de lista inválido", "error");
    }
  };
}
if (saveNewColBtn) {
  saveNewColBtn.onclick = () => {
    const nameEl = document.getElementById("new-col-name");
    const emojiEl = document.getElementById("new-col-emoji");
    const name = (nameEl?.value || "").trim();
    if (!name) {
      showToast("Escribe un nombre para la colección", "warning");
      return;
    }
    const created = createCollection(name, emojiEl?.value || "⭐");
    if (created) {
      selectedCollectionId = created.id;
      if (nameEl) nameEl.value = "";
      if (newColForm) newColForm.style.display = "none";
      showToast(`Colección "${created.name}" creada`, "success");
      renderFavorites();
    }
  };
}
window.playEpisode = playEpisode;
window.showAnimeInfo = showAnimeInfo;
window.toggleFavorite = () => toggleFavorite(null, currentAnimeData, providerSelect.value, () => {
  displayAnimeDetails(currentAnimeData);
  updateSidebarWidgets();
});
window.switchView = switchView;
window.deleteHistoryItem = (url) => {
  deleteHistoryItem(url, () => {
    renderHistory();
    if (homeView && homeView.classList.contains("active")) {
      renderHomeDashboard();
    }
    updateSidebarWidgets();
    showToast("Eliminado del historial", "info");
  });
};
window.startDownload = (url, title, num) => {
  startDownload(url, title, num, currentAnimeData, megaSwitch.checked);
};
window.displayAnimeDetails = displayAnimeDetails;
window.renderHistory = renderHistory;
navItems.forEach((nav) => {
  nav.onclick = () => {
    const view = nav.dataset.view;
    if (view === "home") searchInput.value = "";
    switchView(view);
  };
});
if (backButton) {
  backButton.onclick = () => switchView(previousViewName && previousViewName !== "info" ? previousViewName : "home");
}
searchButton.onclick = () => {
  clearTimeout(searchDebounceTimer);
  performSearch();
};
searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    clearTimeout(searchDebounceTimer);
    performSearch();
  }
});
closeModal.onclick = () => closePlayerModal();
window.addEventListener("click", (event) => {
  if (event.target === playerModal) closePlayerModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && playerModal.style.display === "block") {
    closePlayerModal();
  }
});
let clearConfirmTimeout;
if (clearHistoryBtn) {
  clearHistoryBtn.onclick = () => {
    if (clearHistoryBtn.innerText === "¿Confirmar borrado?") {
      clearHistory(renderHistory);
      clearHistoryBtn.innerText = "Borrar todo el historial";
      clearTimeout(clearConfirmTimeout);
    } else {
      clearHistoryBtn.innerText = "¿Confirmar borrado?";
      clearConfirmTimeout = setTimeout(() => {
        clearHistoryBtn.innerText = "Borrar todo el historial";
      }, 3e3);
    }
  };
}
const btnSettingsHistory = document.getElementById("settings-clear-history");
if (btnSettingsHistory) {
  let to;
  btnSettingsHistory.onclick = () => {
    if (btnSettingsHistory.innerText === "¿Confirmar borrado?") {
      clearHistory(renderHistory);
      btnSettingsHistory.innerText = "Borrar Todo el Historial";
      clearTimeout(to);
    } else {
      btnSettingsHistory.innerText = "¿Confirmar borrado?";
      to = setTimeout(() => btnSettingsHistory.innerText = "Borrar Todo el Historial", 3e3);
    }
  };
}
const btnSettingsFav = document.getElementById("settings-clear-favorites");
if (btnSettingsFav) {
  let to;
  btnSettingsFav.onclick = () => {
    if (btnSettingsFav.innerText === "¿Confirmar borrado?") {
      localStorage.setItem("anime-favorites", "[]");
      favorites.length = 0;
      renderFavorites();
      btnSettingsFav.innerText = "Borrar Todos los Favoritos";
      clearTimeout(to);
    } else {
      btnSettingsFav.innerText = "¿Confirmar borrado?";
      to = setTimeout(() => btnSettingsFav.innerText = "Borrar Todos los Favoritos", 3e3);
    }
  };
}
const searchPrevBtn = document.getElementById("search-prev");
const searchNextBtn = document.getElementById("search-next");
if (searchPrevBtn) {
  searchPrevBtn.onclick = () => {
    if (currentPage > 1) {
      currentPage--;
      const grid = document.getElementById("search-results-grid");
      renderResults(allResults, grid, currentPage, resultsPerPage, "search-page-info");
      updateSearchPagination();
      scrollToTop();
    }
  };
}
if (searchNextBtn) {
  searchNextBtn.onclick = () => {
    if (currentPage < Math.ceil(allResults.length / resultsPerPage)) {
      currentPage++;
      const grid = document.getElementById("search-results-grid");
      renderResults(allResults, grid, currentPage, resultsPerPage, "search-page-info");
      updateSearchPagination();
      scrollToTop();
    }
  };
}
let currentMALTab = "top";
let malTopFilter = "bypopularity";
let malMyListFilter = "";
let malCurrentPage = 1;
function renderMALSettings() {
  const auth = MALStorage.load();
  const clientId = MALStorage.getClientId();
  if (auth && auth.access_token) {
    malSettingsContent.innerHTML = `
            <div class="mal-user-info-box">
                <div class="mal-user-details-left">
                    <img id="mal-settings-avatar" src="https://placehold.co/100?text=MAL" alt="Avatar">
                    <div class="mal-user-details">
                        <h4 id="mal-settings-username">Cargando usuario...</h4>
                        <p id="mal-settings-stats">Sincronización activa</p>
                    </div>
                </div>
                <button class="scard-outline-btn" style="border-color: rgba(255, 68, 68, 0.4); color: #ff6b6b;" onclick="window.disconnectMAL()">Desconectar</button>
            </div>
        `;
    getUserProfile(auth.access_token).then((profile) => {
      const avatar = profile.picture || "https://placehold.co/100?text=MAL";
      const username = profile.name || "Usuario de MAL";
      const epWatched = profile.anime_statistics?.num_episodes_watched || 0;
      const avatarEl = document.getElementById("mal-settings-avatar");
      const usernameEl = document.getElementById("mal-settings-username");
      const statsEl = document.getElementById("mal-settings-stats");
      if (avatarEl) avatarEl.src = avatar;
      if (usernameEl) usernameEl.innerText = username;
      if (statsEl) statsEl.innerText = `${epWatched} episodios registrados en tu lista`;
      updateMALUserBadge(profile);
    }).catch((err) => {
      console.error("Error fetching MAL profile:", err);
      handleMALTokenRefresh();
    });
  } else {
    malSettingsContent.innerHTML = `
            <div class="mal-login-box">
                <p class="mal-login-desc">
                    Para sincronizar tu progreso de anime con MyAnimeList en tiempo real, necesitas registrar una cuenta de desarrollador de MAL (es gratuita y toma 1 minuto):
                </p>
                <ol style="margin: 0 0 15px 20px; padding: 0; font-size: 0.85rem; color: #9ca3af; line-height: 1.6;">
                    <li>Ve a <a href="https://myanimelist.net/apiconfig" target="_blank" style="color: var(--primary); text-decoration: underline;">myanimelist.net/apiconfig</a> e inicia sesión.</li>
                    <li>Haz click en "Create New App", ponle cualquier nombre y selecciona <strong>"Web"</strong> o <strong>"Other"</strong>.</li>
                    <li>En <strong>Redirect URI</strong> pon exactamente: <code style="background: rgba(255,255,255,0.1); padding: 2px 6px; border-radius: 4px;">http://localhost</code> y guarda los cambios.</li>
                    <li>Copia tu <strong>Client ID</strong> de la app registrada y pégalo abajo:</li>
                </ol>
                
                <div class="mal-login-inputs">
                    <input type="text" id="mal-client-id-input" placeholder="Pega aquí tu Client ID de MyAnimeList" class="scard-ctrl" value="${clientId}">
                    <button class="scard-outline-btn" onclick="window.generateMALAuthLink()">1. Generar Enlace</button>
                </div>
                
                <div id="mal-auth-link-container" style="display: none; background: rgba(139, 92, 246, 0.1); border: 1px solid rgba(139, 92, 246, 0.2); padding: 12px; border-radius: 10px; font-size: 0.9rem; text-align: center; margin-top: 10px; margin-bottom: 10px;">
                    <a id="mal-auth-href" href="#" target="_blank" style="color: #c084fc; font-weight: bold; text-decoration: underline;">👉 Haz click aquí para autorizar tu cuenta 👈</a>
                    <p style="font-size: 0.8rem; margin: 8px 0 0 0; color: #9ca3af;">Una vez autorizado, la página del navegador dará error o se quedará en blanco. Copia toda la URL de la barra de direcciones.</p>
                </div>
                
                <div class="mal-login-inputs" style="margin-top: 15px;">
                    <input type="text" id="mal-redirect-url-input" placeholder="Pega la URL de error copiada (ej. http://localhost/?code=...)" class="scard-ctrl">
                    <button class="scard-outline-btn mal-card-btn-primary" onclick="window.connectMALAccount()">2. Conectar Cuenta</button>
                </div>
            </div>
        `;
    updateMALUserBadge(null);
  }
}
window.generateMALAuthLink = () => {
  const clientIdInput = document.getElementById("mal-client-id-input");
  const clientId = clientIdInput ? clientIdInput.value.trim() : "";
  if (!clientId) {
    showToast("Por favor, ingresa tu Client ID de MyAnimeList", "warning");
    return;
  }
  MALStorage.saveClientId(clientId);
  const codeVerifier = generateCodeVerifier();
  localStorage.setItem("mal-code-verifier", codeVerifier);
  const authUrl = `https://myanimelist.net/v1/oauth2/authorize?response_type=code&client_id=${clientId}&code_challenge=${codeVerifier}&code_challenge_method=plain&redirect_uri=http://localhost`;
  const container = document.getElementById("mal-auth-link-container");
  const href = document.getElementById("mal-auth-href");
  if (container && href) {
    href.href = authUrl;
    container.style.display = "block";
    showToast("Enlace de autorización generado. Haz click para continuar.", "success");
  }
};
window.connectMALAccount = async () => {
  const redirectUrlInput = document.getElementById("mal-redirect-url-input");
  const redirectVal = redirectUrlInput ? redirectUrlInput.value.trim() : "";
  if (!redirectVal) {
    showToast("Por favor, pega la URL de redirección o el código copiado", "warning");
    return;
  }
  let code = redirectVal;
  if (redirectVal.includes("code=")) {
    try {
      const urlObj = new URL(redirectVal);
      code = urlObj.searchParams.get("code");
    } catch (e) {
      const match = redirectVal.match(/[?&]code=([^&]+)/);
      if (match) code = match[1];
    }
  }
  if (!code) {
    showToast("No se pudo encontrar el código de autorización en el enlace pegado.", "error");
    return;
  }
  showLoading(true);
  try {
    const clientId = MALStorage.getClientId();
    const codeVerifier = localStorage.getItem("mal-code-verifier");
    if (!clientId || !codeVerifier) {
      throw new Error("Información de sesión inválida. Intenta generar el enlace de nuevo.");
    }
    const tokenData = await exchangeCodeForToken(clientId, code, codeVerifier);
    MALStorage.save(tokenData);
    showToast("¡Cuenta de MyAnimeList conectada con éxito!", "success");
    localStorage.removeItem("mal-code-verifier");
    renderMALSettings();
    if (malView && malView.classList.contains("active")) {
      loadMALDashboard();
    }
  } catch (e) {
    console.error(e);
    showToast("Error al conectar cuenta: " + e.message, "error");
  } finally {
    showLoading(false);
  }
};
async function handleMALTokenRefresh() {
  const auth = MALStorage.load();
  const clientId = MALStorage.getClientId();
  if (!auth || !auth.refresh_token || !clientId) return;
  try {
    const newTokenData = await refreshAccessToken(clientId, auth.refresh_token);
    MALStorage.save(newTokenData);
    renderMALSettings();
    if (malView && malView.classList.contains("active")) {
      loadMALDashboard();
    }
  } catch (e) {
    console.error("Error refreshing token:", e);
    MALStorage.clear();
    renderMALSettings();
    showToast("Sesión de MyAnimeList expirada. Por favor, vuelve a conectar tu cuenta.", "warning");
  }
}
window.disconnectMAL = () => {
  MALStorage.clear();
  renderMALSettings();
  showToast("Cuenta de MyAnimeList desconectada.", "info");
  if (malView && malView.classList.contains("active")) {
    loadMALDashboard();
  }
};
function renderMALSubfilters() {
  if (!malSubfilters) return;
  if (currentMALTab === "top") {
    malSubfilters.style.display = "flex";
    malSubfilters.innerHTML = [
      { id: "bypopularity", label: "🔥 Más Populares" },
      { id: "score", label: "⭐ Mejor Calificados" }
    ].map((f) => `<button class="ep-filter-btn ${malTopFilter === f.id ? "active" : ""}" data-top-filter="${f.id}">${f.label}</button>`).join("");
    malSubfilters.querySelectorAll("[data-top-filter]").forEach((btn) => {
      btn.onclick = () => {
        malTopFilter = btn.dataset.topFilter;
        loadMALDashboard(true);
      };
    });
  } else if (currentMALTab === "mylist") {
    malSubfilters.style.display = "flex";
    malSubfilters.innerHTML = [
      { id: "", label: "Todos" },
      { id: "watching", label: "Viendo" },
      { id: "completed", label: "Completado" },
      { id: "plan_to_watch", label: "Por Ver" },
      { id: "on_hold", label: "En Pausa" },
      { id: "dropped", label: "Abandonado" }
    ].map((f) => `<button class="ep-filter-btn ${malMyListFilter === f.id ? "active" : ""}" data-list-filter="${f.id}">${f.label}</button>`).join("");
    malSubfilters.querySelectorAll("[data-list-filter]").forEach((btn) => {
      btn.onclick = () => {
        malMyListFilter = btn.dataset.listFilter;
        loadMALDashboard(true);
      };
    });
  } else {
    malSubfilters.style.display = "none";
    malSubfilters.innerHTML = "";
  }
}
async function loadMALDashboard(reset = true) {
  const tabs = document.querySelectorAll(".mal-tab");
  tabs.forEach((t) => t.classList.toggle("active", t.dataset.tab === currentMALTab));
  renderMALSubfilters();
  const discoverFiltersEl = document.getElementById("mal-discover-filters");
  if (discoverFiltersEl) {
    discoverFiltersEl.style.display = currentMALTab === "discover" ? "flex" : "none";
  }
  if (reset) {
    malCurrentPage = 1;
    renderSkeleton(malGrid, 12);
  }
  if (malLoadMoreWrap) malLoadMoreWrap.style.display = "none";
  const auth = MALStorage.load();
  if (currentMALTab === "discover") {
    try {
      const genre = document.getElementById("disc-genre")?.value || "";
      const format = document.getElementById("disc-format")?.value || "";
      const status = document.getElementById("disc-status")?.value || "";
      const year = document.getElementById("disc-year")?.value || "";
      const sort = document.getElementById("disc-sort")?.value || "POPULARITY_DESC";
      const data = await discoverAnime({ genre, format, status, year, sort, page: malCurrentPage });
      const items = data.data || [];
      if (reset && items.length === 0) {
        malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No se encontraron animes con esos filtros.</p>';
        return;
      }
      const html = items.map((item) => createMALCardHtml(item, false)).join("");
      if (reset) malGrid.innerHTML = html;
      else malGrid.insertAdjacentHTML("beforeend", html);
      if (malLoadMoreWrap && items.length >= 20) malLoadMoreWrap.style.display = "flex";
    } catch (e) {
      console.error(e);
      if (reset) malGrid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">Error al explorar: ${e.message}</p>`;
    }
  } else if (currentMALTab === "mylist") {
    if (!auth || !auth.access_token) {
      malGrid.innerHTML = `
                <div style="grid-column: 1/-1; text-align: center; padding: 40px 20px; color: #9ca3af; background: rgba(255,255,255,0.01); border: 1px dashed rgba(255,255,255,0.1); border-radius: 16px; display: flex; flex-direction: column; align-items: center; gap: 15px;">
                    <svg viewBox="0 0 24 24" width="48" height="48" style="color: #2e51a2; opacity: .7;"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>
                    <h3 style="margin: 0; color: #fff;">Inicia Sesión en MyAnimeList</h3>
                    <p style="margin: 0; font-size: 0.9rem; max-width: 400px; line-height: 1.4;">Para ver tu lista de anime personalizada, conecta tu cuenta de MyAnimeList desde los Ajustes.</p>
                    <button class="scard-outline-btn mal-card-btn-primary" onclick="window.switchView('settings')" style="margin-top: 5px;">Ir a Ajustes</button>
                </div>
            `;
      return;
    }
    try {
      const data = await getUserAnimeList(auth.access_token, malMyListFilter);
      if (!data.data || data.data.length === 0) {
        malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No hay animes en esta categoría de tu lista.</p>';
        return;
      }
      malGrid.innerHTML = data.data.map((item) => createMALCardHtml(item, true)).join("");
    } catch (e) {
      console.error(e);
      malGrid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">Error al cargar tu lista: ${e.message}</p>`;
    }
  } else if (currentMALTab === "season") {
    try {
      const data = await getSeasonalAnime(malCurrentPage);
      const items = data.data || [];
      if (reset && items.length === 0) {
        malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No se encontraron animes de temporada.</p>';
        return;
      }
      const html = items.map((item) => createMALCardHtml(item, false)).join("");
      if (reset) malGrid.innerHTML = html;
      else malGrid.insertAdjacentHTML("beforeend", html);
      if (malLoadMoreWrap && items.length >= 20) malLoadMoreWrap.style.display = "flex";
    } catch (e) {
      console.error(e);
      if (reset) malGrid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">Error al cargar animes de temporada: ${e.message}</p>`;
    }
  } else if (currentMALTab === "top") {
    try {
      const data = await getTopAnime(malTopFilter, malCurrentPage);
      const items = data.data || [];
      if (reset && items.length === 0) {
        malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No se encontraron animes populares.</p>';
        return;
      }
      const html = items.map((item) => createMALCardHtml(item, false)).join("");
      if (reset) malGrid.innerHTML = html;
      else malGrid.insertAdjacentHTML("beforeend", html);
      if (malLoadMoreWrap && items.length >= 20) malLoadMoreWrap.style.display = "flex";
    } catch (e) {
      console.error(e);
      if (reset) malGrid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">Error al cargar tops: ${e.message}</p>`;
    }
  } else if (currentMALTab === "search") {
    const query = malSearchInput.value.trim();
    if (!query) {
      malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">Ingresa un término de búsqueda en la barra superior.</p>';
      return;
    }
    try {
      const data = await searchAnimeJikan(query, malCurrentPage);
      const items = data.data || [];
      if (reset && items.length === 0) {
        malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No se encontraron resultados en MyAnimeList.</p>';
        return;
      }
      const html = items.map((item) => createMALCardHtml(item, false)).join("");
      if (reset) malGrid.innerHTML = html;
      else malGrid.insertAdjacentHTML("beforeend", html);
      if (malLoadMoreWrap && items.length >= 18) malLoadMoreWrap.style.display = "flex";
    } catch (e) {
      console.error(e);
      if (reset) malGrid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">Error al buscar: ${e.message}</p>`;
    }
  }
}
if (malLoadMoreBtn) {
  malLoadMoreBtn.onclick = async () => {
    malLoadMoreBtn.disabled = true;
    malLoadMoreBtn.textContent = "Cargando...";
    malCurrentPage++;
    await loadMALDashboard(false);
    malLoadMoreBtn.disabled = false;
    malLoadMoreBtn.textContent = "Cargar más";
  };
}
function updateMALUserBadge(profile) {
  const sidebarMalCard = document.getElementById("sidebar-mal-card");
  if (profile) {
    const avatar = profile.picture || "https://placehold.co/100?text=MAL";
    const name = profile.name || "Usuario";
    if (malUserBadge) {
      malUserBadge.innerHTML = `
                <img src="${avatar}" alt="Avatar">
                <span>${name}</span>
            `;
      malUserBadge.style.display = "flex";
      malUserBadge.onclick = () => window.switchView("settings");
    }
    if (sidebarMalCard) {
      const epCount = profile.anime_statistics?.num_episodes_watched || 0;
      sidebarMalCard.classList.add("connected");
      sidebarMalCard.innerHTML = `
                <img class="sidebar-mal-avatar" src="${avatar}" alt="${name}">
                <div class="sidebar-mal-meta">
                    <span class="sidebar-mal-name">${name}</span>
                    <span class="sidebar-mal-status"><span class="mal-online-dot"></span>${epCount} eps en MAL</span>
                </div>
            `;
    }
  } else {
    if (malUserBadge) {
      malUserBadge.innerHTML = "";
      malUserBadge.style.display = "none";
      malUserBadge.onclick = null;
    }
    if (sidebarMalCard) {
      sidebarMalCard.classList.remove("connected");
      sidebarMalCard.innerHTML = `
                <div class="sidebar-mal-avatar-fallback">MAL</div>
                <div class="sidebar-mal-meta">
                    <span class="sidebar-mal-name">MyAnimeList</span>
                    <span class="sidebar-mal-status">Conectar cuenta</span>
                </div>
            `;
    }
  }
}
async function searchAndLinkMAL(animeTitle, containerEl) {
  const auth = MALStorage.load();
  if (!auth || !auth.access_token) return;
  try {
    containerEl.innerHTML = '<span style="font-size:0.85rem;color:var(--text-muted);">Buscando coincidencia en MyAnimeList...</span>';
    const res = await searchAnimeJikan(animeTitle);
    if (res.data && res.data.length > 0) {
      const topMatch = res.data[0];
      const malId = topMatch.mal_id;
      const malTitle = topMatch.title;
      containerEl.innerHTML = `
                <div style="font-size:0.85rem;color:var(--text-muted);display:flex;flex-direction:column;gap:8px;background:rgba(255,255,255,0.01);border:1px solid rgba(255,255,255,0.05);padding:12px;border-radius:10px;">
                    <span>¿Vincular este anime con MyAnimeList?</span>
                    <button class="scard-outline-btn" style="padding:6px 12px;font-size:0.8rem;border-color:rgba(139,92,246,0.3);width:100%;justify-content:center;" onclick="window.confirmMALLink('${animeTitle.replace(/'/g, "\\'")}', ${malId})">
                        🔗 Sí, vincular con: <strong>${malTitle}</strong>
                    </button>
                </div>
            `;
    } else {
      containerEl.innerHTML = '<span style="font-size:0.85rem;color:#ff6b6b;">No se encontró coincidencia en MyAnimeList.</span>';
    }
  } catch (e) {
    console.error(e);
    containerEl.innerHTML = '<span style="font-size:0.85rem;color:#ff6b6b;">Error al buscar coincidencia en MAL.</span>';
  }
}
window.confirmMALLink = (animeTitle, malId) => {
  localStorage.setItem(`mal-relation-${animeTitle.toLowerCase().trim()}`, malId);
  showToast("Anime vinculado con MyAnimeList", "success");
  if (window.currentAnimeData) {
    displayAnimeDetails(window.currentAnimeData);
  }
};
async function renderMALSyncPanel(anime, containerEl) {
  const auth = MALStorage.load();
  if (!auth || !auth.access_token) {
    containerEl.innerHTML = `
            <div style="font-size:0.85rem;color:var(--text-muted);text-align:center;padding:12px;background:rgba(255,255,255,0.01);border:1px dashed rgba(255,255,255,0.08);border-radius:10px;">
                Conecta tu cuenta de <a href="#" onclick="window.switchView('settings');event.preventDefault();" style="color:#c084fc;text-decoration:underline;">MyAnimeList</a> en Ajustes para sincronizar tu progreso automáticamente.
            </div>
        `;
    return;
  }
  const savedRelation = localStorage.getItem(`mal-relation-${anime.title.toLowerCase().trim()}`);
  const malId = savedRelation ? parseInt(savedRelation) : null;
  if (!malId) {
    searchAndLinkMAL(anime.title, containerEl);
    return;
  }
  try {
    containerEl.innerHTML = '<span style="font-size:0.85rem;color:var(--text-muted);">Obteniendo estado de MyAnimeList...</span>';
    const data = await getAnimeMyListStatus(malId, auth.access_token);
    const listStatus = data.my_list_status || null;
    if (listStatus) {
      const status = listStatus.status || "watching";
      const watched = listStatus.num_episodes_watched || 0;
      const score = listStatus.score || 0;
      const total = data.num_episodes || 0;
      containerEl.innerHTML = `
                <div class="mal-ep-sync-controller">
                    <div class="mal-ep-sync-header">
                        <h4>
                            <svg viewBox="0 0 24 24" width="16" height="16" style="color: #2e51a2; vertical-align:middle; margin-right:4px;"><path fill="currentColor" d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                            Progreso en MyAnimeList
                        </h4>
                        <span style="font-size:0.8rem;color:var(--text-muted);">ID: ${malId} | <a href="#" onclick="window.unlinkMALAnime('${anime.title.replace(/'/g, "\\'")}');event.preventDefault();" style="color:#ff6b6b;text-decoration:underline;">Desvincular</a></span>
                    </div>
                    <div class="mal-ep-sync-body">
                        <select id="mal-sync-status" style="flex:1; min-width:110px;">
                            <option value="watching" ${status === "watching" ? "selected" : ""}>Viendo</option>
                            <option value="completed" ${status === "completed" ? "selected" : ""}>Completado</option>
                            <option value="on_hold" ${status === "on_hold" ? "selected" : ""}>En Pausa</option>
                            <option value="dropped" ${status === "dropped" ? "selected" : ""}>Abandonado</option>
                            <option value="plan_to_watch" ${status === "plan_to_watch" ? "selected" : ""}>Por Ver</option>
                        </select>
                        <div style="display:flex;align-items:center;gap:6px;color:#fff;font-size:0.9rem;">
                            Ep. <input type="number" id="mal-sync-episodes" value="${watched}" min="0" max="${total || 9999}" style="width:65px;text-align:center;"> / ${total || "?"}
                        </div>
                        <select id="mal-sync-score" style="flex:1; min-width:110px;">
                            <option value="0" ${score === 0 ? "selected" : ""}>Sin Nota</option>
                            ${[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((s) => `<option value="${s}" ${score === s ? "selected" : ""}>(${s}) ${["Excepcional", "Excelente", "Muy Bueno", "Bueno", "Aceptable", "Pasable", "Malo", "Muy Malo", "Horrible", "Espantoso"][10 - s]}</option>`).join("")}
                        </select>
                        <button onclick="window.updateMALProgressDirect(${malId})">Actualizar</button>
                    </div>
                </div>
            `;
    } else {
      containerEl.innerHTML = `
                <div class="mal-ep-sync-controller" style="align-items:center;justify-content:space-between;flex-direction:row;flex-wrap:wrap;">
                    <div style="display:flex;align-items:center;gap:8px;">
                        <svg viewBox="0 0 24 24" width="18" height="18" style="color: #2e51a2;"><path fill="currentColor" d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                        <span style="font-size:0.9rem;color:#fff;font-weight:600;">¿Agregar a tu MyAnimeList?</span>
                    </div>
                    <button class="scard-outline-btn mal-card-btn-primary" style="padding:6px 12px;font-size:0.8rem;" onclick="window.addAnimeToMALList(${malId})">+ Agregar a Mi Lista</button>
                </div>
            `;
    }
  } catch (e) {
    console.error(e);
    containerEl.innerHTML = '<span style="font-size:0.85rem;color:#ff6b6b;">Error al conectar con MyAnimeList. Revisa tu sesión.</span>';
  }
}
window.unlinkMALAnime = (animeTitle) => {
  localStorage.removeItem(`mal-relation-${animeTitle.toLowerCase().trim()}`);
  showToast("Anime desvinculado de MyAnimeList", "info");
  if (window.currentAnimeData) {
    displayAnimeDetails(window.currentAnimeData);
  }
};
window.addAnimeToMALList = async (malId) => {
  const auth = MALStorage.load();
  if (!auth || !auth.access_token) return;
  showLoading(true);
  try {
    await updateAnimeStatus(malId, auth.access_token, { status: "watching", numWatchedEpisodes: 0 });
    showToast('Anime agregado a tu MyAnimeList como "Viendo"', "success");
    if (window.currentAnimeData) {
      displayAnimeDetails(window.currentAnimeData);
    }
  } catch (e) {
    showToast("Error al agregar a MAL: " + e.message, "error");
  } finally {
    showLoading(false);
  }
};
window.updateMALProgressDirect = async (malId) => {
  const auth = MALStorage.load();
  if (!auth || !auth.access_token) return;
  const status = document.getElementById("mal-sync-status").value;
  const episodes = parseInt(document.getElementById("mal-sync-episodes").value) || 0;
  const score = parseInt(document.getElementById("mal-sync-score").value) || 0;
  showLoading(true);
  try {
    await updateAnimeStatus(malId, auth.access_token, {
      status,
      numWatchedEpisodes: episodes,
      score
    });
    showToast("¡MyAnimeList actualizado con éxito!", "success");
    if (window.currentAnimeData) {
      displayAnimeDetails(window.currentAnimeData);
    }
  } catch (e) {
    showToast("Error al actualizar: " + e.message, "error");
  } finally {
    showLoading(false);
  }
};
async function autoUpdateMALProgress(anime, epNum) {
  const auth = MALStorage.load();
  if (!auth || !auth.access_token) return;
  const savedRelation = localStorage.getItem(`mal-relation-${anime.title.toLowerCase().trim()}`);
  if (!savedRelation) return;
  const malId = parseInt(savedRelation);
  try {
    const data = await getAnimeMyListStatus(malId, auth.access_token);
    const currentWatched = data.my_list_status?.num_episodes_watched || 0;
    if (epNum > currentWatched) {
      const updateParams = { numWatchedEpisodes: epNum };
      if (data.num_episodes > 0 && epNum === data.num_episodes) {
        updateParams.status = "completed";
      } else if (currentWatched === 0) {
        updateParams.status = "watching";
      }
      await updateAnimeStatus(malId, auth.access_token, updateParams);
      showToast(`MyAnimeList: Sincronizado Ep. ${epNum}`, "info");
    }
  } catch (e) {
    console.error("Failed to auto-update MAL progress:", e);
  }
}
window.incrementMALProgress = async (malId, currentWatched, totalEpisodes) => {
  const auth = MALStorage.load();
  if (!auth || !auth.access_token) {
    showToast("Inicia sesión en MyAnimeList en Ajustes para usar esta función", "warning");
    return;
  }
  const nextEp = currentWatched + 1;
  if (totalEpisodes > 0 && nextEp > totalEpisodes) {
    showToast("Ya has visto todos los episodios de este anime.", "info");
    return;
  }
  showLoading(true);
  try {
    const updateParams = {
      numWatchedEpisodes: nextEp
    };
    if (totalEpisodes > 0 && nextEp === totalEpisodes) {
      updateParams.status = "completed";
    } else if (currentWatched === 0) {
      updateParams.status = "watching";
    }
    await updateAnimeStatus(malId, auth.access_token, updateParams);
    showToast(`MyAnimeList: Progreso actualizado a ${nextEp} episodios.`, "success");
    loadMALDashboard();
  } catch (e) {
    console.error(e);
    showToast("Error al actualizar MyAnimeList: " + e.message, "error");
  } finally {
    showLoading(false);
  }
};
window.searchAndPlayAnimeMAL = (title, malId) => {
  localStorage.setItem(`mal-relation-${title.toLowerCase().trim()}`, malId);
  searchInput.value = title;
  performSearch(title);
};
window.showMALDetails = (malId) => {
  window.open(`https://myanimelist.net/anime/${malId}`, "_blank");
};
function createMALCardHtml(item, isMyList = false) {
  const malId = item.mal_id || item.node?.id;
  const title = item.title || item.node?.title;
  const image = item.images?.jpg?.large_image_url || item.node?.main_picture?.large || item.node?.main_picture?.medium || "https://placehold.co/400x600?text=Sin+Imagen";
  const score = item.score || item.node?.mean || "N/A";
  const episodes = item.episodes || item.node?.num_episodes || "?";
  const type = item.type || item.node?.type || "TV";
  let statusBanner = "";
  let progressHtml = "";
  let actionBtnHtml = "";
  if (isMyList && item.list_status) {
    const status = item.list_status.status || "";
    const watched = item.list_status.num_episodes_watched || 0;
    const total = item.list_status.num_episodes || episodes;
    const statusLabels = {
      watching: "Viendo",
      completed: "Completado",
      on_hold: "En Pausa",
      dropped: "Abandonado",
      plan_to_watch: "Por Ver"
    };
    const statusClass = status;
    const statusLabel = statusLabels[status] || status;
    statusBanner = `<div class="mal-status-banner ${statusClass}">${statusLabel}</div>`;
    const percent = total > 0 ? watched / total * 100 : 0;
    progressHtml = `
            <div class="mal-card-progress">
                <div class="mal-progress-text">
                    <span>Episodios: ${watched}/${total}</span>
                    <span>${Math.round(percent)}%</span>
                </div>
                <div class="mal-progress-bar-bg">
                    <div class="mal-progress-bar-fill" style="width: ${percent}%"></div>
                </div>
            </div>
        `;
    actionBtnHtml = `
            <div class="mal-card-actions">
                <button class="mal-card-btn" onclick="event.stopPropagation(); window.incrementMALProgress(${malId}, ${watched}, ${total})" title="Marcar episodio visto">+1 Ep</button>
                <button class="mal-card-btn mal-card-btn-primary" onclick="event.stopPropagation(); window.searchAndPlayAnimeMAL('${title.replace(/'/g, "\\'")}', ${malId})" title="Buscar y reproducir en la app">▶ Ver</button>
            </div>
        `;
  } else {
    actionBtnHtml = `
            <div class="mal-card-actions" style="margin-top: auto;">
                <button class="mal-card-btn mal-card-btn-primary" style="width: 100%" onclick="event.stopPropagation(); window.searchAndPlayAnimeMAL('${title.replace(/'/g, "\\'")}', ${malId})" title="Buscar y reproducir en la app">▶ Buscar en App</button>
            </div>
        `;
  }
  const safeCardTitle = (title || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `
        <div class="mal-card" onclick="window.searchAndPlayAnimeMAL('${safeCardTitle}', ${malId})">
            ${statusBanner}
            <div class="mal-score-badge">
                <svg viewBox="0 0 24 24" width="14" height="14" style="color: #fbbf24; vertical-align: middle; margin-right:2px;"><path fill="currentColor" d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                <span>${score}</span>
            </div>
            <div class="mal-card-img-wrap">
                <img src="${image}" alt="${title}" loading="lazy">
                <span class="mal-type-badge">${type}</span>
            </div>
            <div class="mal-card-info">
                <h4 class="mal-card-title" title="${title}">${title}</h4>
                <div class="mal-card-meta">
                    <span>${episodes} Episodios</span>
                </div>
                ${progressHtml}
                ${actionBtnHtml}
            </div>
        </div>
    `;
}
const malTabButtons = document.querySelectorAll(".mal-tab");
malTabButtons.forEach((btn) => {
  btn.onclick = () => {
    currentMALTab = btn.dataset.tab;
    loadMALDashboard();
  };
});
const malAutocompleteDropdown = document.getElementById("mal-autocomplete-dropdown");
let malAutocompleteTimer = null;
if (malSearchBtn && malSearchInput) {
  malSearchBtn.onclick = () => {
    if (malAutocompleteDropdown) malAutocompleteDropdown.style.display = "none";
    currentMALTab = "search";
    loadMALDashboard();
  };
  malSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (malAutocompleteDropdown) malAutocompleteDropdown.style.display = "none";
      currentMALTab = "search";
      loadMALDashboard();
    }
  });
}
if (malSearchInput && malAutocompleteDropdown) {
  malSearchInput.addEventListener("input", () => {
    clearTimeout(malAutocompleteTimer);
    const query = malSearchInput.value.trim();
    if (query.length < 3) {
      malAutocompleteDropdown.innerHTML = "";
      malAutocompleteDropdown.style.display = "none";
      return;
    }
    malAutocompleteTimer = setTimeout(async () => {
      try {
        const res = await searchAnimeJikan(query);
        const results = res.data || [];
        if (results.length === 0) {
          malAutocompleteDropdown.innerHTML = '<div class="mal-autocomplete-no-results">No se encontraron resultados</div>';
          malAutocompleteDropdown.style.display = "flex";
          return;
        }
        const subset = results.slice(0, 7);
        malAutocompleteDropdown.innerHTML = subset.map((item) => {
          const id = item.mal_id;
          const title = item.title;
          const thumb = item.images?.jpg?.small_image_url || item.images?.jpg?.image_url || "https://placehold.co/50x70?text=MAL";
          const type = item.type || "TV";
          const score = item.score || "N/A";
          const episodes = item.episodes || "?";
          return `
                        <div class="mal-autocomplete-item" onclick="window.selectMALAutocomplete('${title.replace(/'/g, "\\'")}', ${id})">
                            <img src="${thumb}" class="mal-autocomplete-thumb" alt="${title}" loading="lazy">
                            <div class="mal-autocomplete-info">
                                <h4 class="mal-autocomplete-title" title="${title}">${title}</h4>
                                <div class="mal-autocomplete-meta">
                                    <span>${type} • ${episodes} Ep.</span>
                                    <span class="mal-autocomplete-score">
                                        <svg viewBox="0 0 24 24" width="10" height="10" style="color: #fbbf24; fill: #fbbf24; vertical-align: middle; margin-right: 2px;"><path fill="currentColor" d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                                        ${score}
                                    </span>
                                </div>
                            </div>
                            <div class="mal-autocomplete-action" onclick="event.stopPropagation(); window.searchAndPlayAnimeMAL('${title.replace(/'/g, "\\'")}', ${id})" title="Buscar y reproducir directamente">
                                <svg viewBox="0 0 24 24" width="14" height="14" style="vertical-align: middle;"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>
                            </div>
                        </div>
                    `;
        }).join("");
        malAutocompleteDropdown.style.display = "flex";
      } catch (err) {
        console.error("Autocomplete fetch error:", err);
      }
    }, 350);
  });
  document.addEventListener("click", (e) => {
    if (!malSearchInput.contains(e.target) && !malAutocompleteDropdown.contains(e.target)) {
      malAutocompleteDropdown.style.display = "none";
    }
  });
  malSearchInput.addEventListener("focus", () => {
    if (malSearchInput.value.trim().length >= 3 && malAutocompleteDropdown.children.length > 0) {
      malAutocompleteDropdown.style.display = "flex";
    }
  });
}
window.selectMALAutocomplete = (title, malId) => {
  if (malSearchInput) {
    malSearchInput.value = title;
  }
  if (malAutocompleteDropdown) {
    malAutocompleteDropdown.style.display = "none";
  }
  currentMALTab = "search";
  loadMALDashboard();
};
document.addEventListener("keydown", (e) => {
  const tag = (document.activeElement?.tagName || "").toLowerCase();
  const isTyping = tag === "input" || tag === "textarea" || tag === "select";
  if (e.ctrlKey && e.key.toLowerCase() === "b") {
    e.preventDefault();
    if (appSidebar) setSidebarCollapsed(!appSidebar.classList.contains("collapsed"));
    return;
  }
  if (!isTyping && e.key.toLowerCase() === "s" && playerModal.style.display === "block") {
    e.preventDefault();
    if (activeAniSkipInterval) {
      const iv = activeAniSkipInterval;
      aniSkipDismissedTypes.add(iv.skipType);
      hideAniSkipOverlay();
      seekPlayerAbsolute(Math.ceil(iv.endTime), iv.label);
    } else {
      skipPlayerBy(85);
    }
    return;
  }
  if (e.ctrlKey && e.key.toLowerCase() === "k" || !isTyping && e.key === "/" && playerModal.style.display !== "block") {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});
window.openAnimeOnMAL = (title, explicitMalId = null) => {
  const savedId = explicitMalId || localStorage.getItem(`mal-relation-${(title || "").toLowerCase().trim()}`);
  if (savedId) {
    window.open(`https://myanimelist.net/anime/${savedId}`, "_blank");
  } else {
    window.open(`https://myanimelist.net/anime.php?q=${encodeURIComponent(title || "")}&cat=anime`, "_blank");
  }
};
["disc-genre", "disc-format", "disc-status", "disc-year", "disc-sort"].forEach((id) => {
  const el = document.getElementById(id);
  if (el) {
    el.onchange = () => {
      if (currentMALTab === "discover") loadMALDashboard(true);
    };
  }
});
const discResetBtn = document.getElementById("disc-reset-btn");
if (discResetBtn) {
  discResetBtn.onclick = () => {
    ["disc-genre", "disc-format", "disc-status", "disc-year"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    });
    const sortEl = document.getElementById("disc-sort");
    if (sortEl) sortEl.value = "POPULARITY_DESC";
    loadMALDashboard(true);
  };
}
const surpriseMeBtn = document.getElementById("surprise-me-btn");
if (surpriseMeBtn) surpriseMeBtn.onclick = () => triggerSurpriseMe();
const refreshScheduleBtn = document.getElementById("refresh-schedule-btn");
if (refreshScheduleBtn) refreshScheduleBtn.onclick = () => renderScheduleView(true);
const exportBackupBtn = document.getElementById("settings-export-backup");
if (exportBackupBtn) exportBackupBtn.onclick = () => exportUserBackup();
const importBackupBtn = document.getElementById("settings-import-backup");
if (importBackupBtn) importBackupBtn.onclick = () => importUserBackup();
let latestUpdateInfo = null;
async function refreshSettingsSystemCards() {
  try {
    const cfg = await window.api.getUpdaterConfig?.();
    const verEl = document.getElementById("updater-version-label");
    const repoInput = document.getElementById("updater-repo-input");
    if (verEl && cfg?.currentVersion) verEl.textContent = `Versión instalada: v${cfg.currentVersion}`;
    if (repoInput && cfg?.repo && !repoInput.value) repoInput.value = cfg.repo;
  } catch (_) {
  }
  try {
    const domCfg = await window.api.getProviderDomains?.();
    if (domCfg?.domains) {
      ["animeav1", "tioanime", "jkanime", "monoschinos", "animeflv"].forEach((id) => {
        const inp = document.getElementById(`dom-${id}`);
        if (inp) inp.value = domCfg.domains[id] || "";
      });
    }
    const remInp = document.getElementById("dom-remote-url");
    if (remInp && typeof domCfg?.remoteConfigUrl === "string") {
      remInp.value = domCfg.remoteConfigUrl;
    }
  } catch (_) {
  }
  try {
    const rep = await window.api.getDiagReport?.();
    const metaEl = document.getElementById("diag-summary-meta");
    const preEl = document.getElementById("diag-logs-preview");
    if (metaEl && rep) {
      const browserName = rep.browser?.name ? `${rep.browser.name} ✓` : "Chromium interno";
      metaEl.textContent = `v${rep.version} • Respaldo web: ${browserName} • ${rep.logs?.length || 0} eventos`;
    }
    if (preEl && rep && preEl.style.display !== "none") {
      preEl.textContent = rep.formattedReport;
    }
  } catch (_) {
  }
}
async function triggerUpdateDownload(info) {
  if (!info) return;
  if (!info.downloadUrl) {
    if (info.htmlUrl) window.api.openExternalUrl?.(info.htmlUrl);
    return;
  }
  const progWrap = document.getElementById("updater-progress-wrap");
  const progFill = document.getElementById("updater-progress-fill");
  const progPct = document.getElementById("updater-progress-pct");
  const progTxt = document.getElementById("updater-progress-text");
  const dlBtn = document.getElementById("updater-download-btn");
  const bannerBtn = document.getElementById("update-banner-install-btn");
  if (progWrap) progWrap.style.display = "block";
  if (dlBtn) {
    dlBtn.disabled = true;
    dlBtn.textContent = "Descargando...";
  }
  if (bannerBtn) {
    bannerBtn.disabled = true;
    bannerBtn.textContent = "Descargando...";
  }
  window.api.onUpdaterProgress?.(({ percent, downloadedMB, totalMB }) => {
    if (progFill) progFill.style.width = `${percent}%`;
    if (progPct) progPct.textContent = `${percent}%`;
    if (progTxt) progTxt.textContent = `Descargando (${downloadedMB} / ${totalMB} MB)...`;
    if (bannerBtn) bannerBtn.textContent = `⬇ ${percent}%`;
  });
  const res = await window.api.downloadAndInstallUpdate?.({
    downloadUrl: info.downloadUrl,
    fileName: info.fileName
  });
  if (!res?.ok) {
    showToast("Error al descargar actualización: " + (res?.error || "Desconocido"), "error");
    if (dlBtn) {
      dlBtn.disabled = false;
      dlBtn.textContent = "⬇ Descargar e Instalar Actualización";
    }
    if (bannerBtn) {
      bannerBtn.disabled = false;
      bannerBtn.textContent = "⬇ Actualizar ahora";
    }
  } else {
    showToast("Instalador listo — iniciando actualización...", "success");
  }
}
async function runUpdateCheck(silent = false) {
  const repoInput = document.getElementById("updater-repo-input");
  const statusEl = document.getElementById("updater-status-msg");
  const dlBtn = document.getElementById("updater-download-btn");
  const checkBtn = document.getElementById("updater-check-btn");
  const banner = document.getElementById("update-available-banner");
  const bannerTitle = document.getElementById("update-banner-title");
  const bannerSub = document.getElementById("update-banner-sub");
  const repoOverride = repoInput?.value?.trim() || void 0;
  if (!silent && checkBtn) checkBtn.disabled = true;
  if (!silent && statusEl) statusEl.textContent = "Buscando nueva versión en GitHub...";
  try {
    const res = await window.api.checkForUpdates?.(repoOverride);
    if (!res) return;
    if (res.unconfigured) {
      if (!silent && statusEl) statusEl.textContent = res.error;
      return;
    }
    if (!res.ok) {
      if (!silent && statusEl) statusEl.textContent = `Error: ${res.error}`;
      return;
    }
    if (res.hasUpdate) {
      latestUpdateInfo = res;
      if (statusEl) statusEl.textContent = `🚀 Disponible v${res.latestVersion} (tienes v${res.currentVersion}).`;
      if (dlBtn) {
        dlBtn.style.display = "inline-flex";
        dlBtn.textContent = res.downloadUrl ? `⬇ Descargar e instalar v${res.latestVersion}` : `↗ Abrir Release v${res.latestVersion} en GitHub`;
        dlBtn.onclick = () => triggerUpdateDownload(res);
      }
      if (banner) {
        if (bannerTitle) bannerTitle.textContent = `🚀 Nueva versión v${res.latestVersion} disponible`;
        if (bannerSub) bannerSub.textContent = res.releaseName || "Descarga e instala la actualización en 1 clic.";
        banner.style.display = "flex";
      }
      if (!silent) showToast(`🚀 Nueva versión v${res.latestVersion} disponible`, "success");
    } else {
      if (!silent && statusEl) statusEl.textContent = res.message || `✓ Estás al día (v${res.currentVersion}).`;
      if (dlBtn) dlBtn.style.display = "none";
      if (!silent) showToast(`Estás en la última versión (v${res.currentVersion})`, "info");
    }
  } finally {
    if (!silent && checkBtn) checkBtn.disabled = false;
  }
}
const updaterCheckBtn = document.getElementById("updater-check-btn");
if (updaterCheckBtn) updaterCheckBtn.onclick = () => runUpdateCheck(false);
const updateBannerInstallBtn = document.getElementById("update-banner-install-btn");
if (updateBannerInstallBtn) updateBannerInstallBtn.onclick = () => triggerUpdateDownload(latestUpdateInfo);
const updateBannerDismissBtn = document.getElementById("update-banner-dismiss-btn");
if (updateBannerDismissBtn) {
  updateBannerDismissBtn.onclick = () => {
    const b = document.getElementById("update-available-banner");
    if (b) b.style.display = "none";
  };
}
const domSaveBtn = document.getElementById("dom-save-btn");
if (domSaveBtn) {
  domSaveBtn.onclick = async () => {
    const domains = {};
    ["animeav1", "tioanime", "jkanime", "monoschinos", "animeflv"].forEach((id) => {
      const val = document.getElementById(`dom-${id}`)?.value?.trim();
      if (val) domains[id] = val;
    });
    const remoteConfigUrl = document.getElementById("dom-remote-url")?.value?.trim() || "";
    const res = await window.api.saveProviderDomains?.({ domains, remoteConfigUrl });
    if (res?.ok) {
      searchCache.clear();
      animeInfoCache.clear();
      showToast("💾 Dominios guardados y aplicados", "success");
      refreshSettingsSystemCards();
    }
  };
}
const domResetBtn = document.getElementById("dom-reset-btn");
if (domResetBtn) {
  domResetBtn.onclick = async () => {
    const res = await window.api.resetProviderDomains?.();
    if (res?.ok) {
      searchCache.clear();
      animeInfoCache.clear();
      showToast("↺ Dominios restablecidos por defecto", "info");
      refreshSettingsSystemCards();
    }
  };
}
const domSyncRemoteBtn = document.getElementById("dom-sync-remote-btn");
if (domSyncRemoteBtn) {
  domSyncRemoteBtn.onclick = async () => {
    const url = document.getElementById("dom-remote-url")?.value?.trim() || "";
    if (!url) {
      showToast("Escribe la URL del archivo JSON de dominios primero.", "warning");
      return;
    }
    domSyncRemoteBtn.disabled = true;
    try {
      const res = await window.api.syncRemoteDomains?.(url);
      if (res?.ok) {
        searchCache.clear();
        animeInfoCache.clear();
        showToast("🔄 Dominios sincronizados desde el enlace remoto", "success");
        refreshSettingsSystemCards();
      } else {
        showToast("Error al sincronizar: " + (res?.error || "Inválido"), "error");
      }
    } finally {
      domSyncRemoteBtn.disabled = false;
    }
  };
}
const diagCopyBtn = document.getElementById("diag-copy-btn");
if (diagCopyBtn) {
  diagCopyBtn.onclick = async () => {
    try {
      const rep = await window.api.getDiagReport?.();
      if (rep?.formattedReport) {
        await navigator.clipboard.writeText(rep.formattedReport);
        showToast("📋 Reporte de diagnóstico copiado al portapapeles", "success");
      }
    } catch (e) {
      showToast("Error al copiar reporte: " + e.message, "error");
    }
  };
}
const diagToggleLogsBtn = document.getElementById("diag-toggle-logs-btn");
if (diagToggleLogsBtn) {
  diagToggleLogsBtn.onclick = async () => {
    const pre = document.getElementById("diag-logs-preview");
    if (!pre) return;
    const visible = pre.style.display !== "none";
    if (visible) {
      pre.style.display = "none";
      diagToggleLogsBtn.textContent = "👁 Ver logs";
    } else {
      const rep = await window.api.getDiagReport?.();
      pre.textContent = rep?.formattedReport || "Sin eventos registrados.";
      pre.style.display = "block";
      diagToggleLogsBtn.textContent = "🙈 Ocultar logs";
    }
  };
}
const diagClearBtn = document.getElementById("diag-clear-btn");
if (diagClearBtn) {
  diagClearBtn.onclick = async () => {
    await window.api.clearDiagLogs?.();
    showToast("Logs limpiados", "info");
    refreshSettingsSystemCards();
  };
}
initRendererDiagnostics();
initThemes();
initSceneSearchModal();
initStudioCatalogModal();
initLocalProfilesModal();
initOfflineModeDetector();
renderMALSettings();
renderHomeDashboard();
renderHistory();
renderFavorites();
updateSidebarWidgets();
setTimeout(() => {
  if (navigator.onLine) {
    checkFavoritesForNewEpisodes();
    runUpdateCheck(true);
  }
}, 3500);
