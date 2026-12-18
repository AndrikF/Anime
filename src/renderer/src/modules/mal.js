// ─── MyAnimeList Integration Module ──────────────────────────────────────────
// Uses AniList GraphQL (fast, reliable, includes MAL IDs) with Jikan v4 fallback
// for search/browse, and MAL official API (OAuth PKCE) for account features.

const ANILIST_URL = 'https://graphql.anilist.co';
const JIKAN_BASE = 'https://api.jikan.moe/v4';
const MAL_BASE = 'https://api.myanimelist.net/v2';
const MAL_AUTH_BASE = 'https://myanimelist.net/v1/oauth2';

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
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
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({ query, variables })
        },
        10000
    );
    if (!res.ok) throw new Error(`AniList error ${res.status}`);
    const json = await res.json();
    if (json.errors?.length) {
        throw new Error(json.errors[0].message || 'AniList GraphQL error');
    }
    return json.data;
}

function mapAniListMediaToJikan(media) {
    const formatMap = {
        TV: 'TV',
        TV_SHORT: 'TV',
        MOVIE: 'Movie',
        SPECIAL: 'Special',
        OVA: 'OVA',
        ONA: 'ONA',
        MUSIC: 'Music'
    };
    return {
        mal_id: media.idMal || media.id,
        title: media.title?.romaji || media.title?.english || media.title?.native || 'Sin título',
        images: {
            jpg: {
                large_image_url: media.coverImage?.extraLarge || media.coverImage?.large || '',
                image_url: media.coverImage?.large || media.coverImage?.medium || '',
                small_image_url: media.coverImage?.medium || media.coverImage?.large || ''
            }
        },
        score: media.averageScore ? Number((media.averageScore / 10).toFixed(2)) : 'N/A',
        episodes: media.episodes || '?',
        type: formatMap[media.format] || media.format || 'TV',
        synopsis: media.description || ''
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

// ─── Catalog / Search API (AniList primary + Jikan fallback) ──────────────────

export async function searchAnimeJikan(query, page = 1) {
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
        console.warn('AniList search failed, falling back to Jikan:', aniErr.message);
        const url = `${JIKAN_BASE}/anime?q=${encodeURIComponent(query)}&limit=20&page=${page}&sfw=true`;
        const res = await fetchWithTimeout(url, {}, 7000);
        if (!res.ok) throw new Error(`Jikan error ${res.status}`);
        return res.json();
    }
}

export async function getTopAnime(filter = 'bypopularity', page = 1) {
    try {
        const sort = filter === 'bypopularity' ? 'POPULARITY_DESC' : 'SCORE_DESC';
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
        console.warn('AniList top failed, falling back to Jikan:', aniErr.message);
        const url = `${JIKAN_BASE}/top/anime?filter=${filter}&page=${page}&limit=24`;
        const res = await fetchWithTimeout(url, {}, 7000);
        if (!res.ok) throw new Error(`Jikan error ${res.status}`);
        return res.json();
    }
}

export async function getSeasonalAnime(page = 1) {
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
        console.warn('AniList season failed, falling back to Jikan:', aniErr.message);
        const url = `${JIKAN_BASE}/seasons/now?page=${page}&limit=24`;
        const res = await fetchWithTimeout(url, {}, 7000);
        if (!res.ok) throw new Error(`Jikan error ${res.status}`);
        return res.json();
    }
}

export async function getAnimeDetailsJikan(malId) {
    try {
        const gql = `
            query ($idMal: Int) {
                Media(idMal: $idMal, type: ANIME) {
                    ${ANILIST_MEDIA_FIELDS}
                    description(asHtml: false)
                }
            }
        `;
        const data = await queryAniList(gql, { idMal: Number(malId) });
        if (data?.Media) {
            return { data: mapAniListMediaToJikan(data.Media) };
        }
        throw new Error('Not found on AniList');
    } catch (aniErr) {
        console.warn('AniList details failed, falling back to Jikan:', aniErr.message);
        const url = `${JIKAN_BASE}/anime/${malId}/full`;
        const res = await fetchWithTimeout(url, {}, 7000);
        if (!res.ok) throw new Error(`Jikan error ${res.status}`);
        return res.json();
    }
}

export async function getWeeklyAiringSchedule() {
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
    const combined = [...(p1?.Page?.media || []), ...(p2?.Page?.media || [])];
    return combined
        .filter((m) => m.nextAiringEpisode && Number.isFinite(m.nextAiringEpisode.airingAt))
        .map((m) => ({
            id: m.id,
            mal_id: m.idMal || m.id,
            title: m.title?.romaji || m.title?.english || 'Sin título',
            image: m.coverImage?.large || m.coverImage?.medium || '',
            score: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
            format: m.format || 'TV',
            totalEpisodes: m.episodes || null,
            nextEpisode: m.nextAiringEpisode.episode,
            airingAt: m.nextAiringEpisode.airingAt,
            timeUntilAiring: m.nextAiringEpisode.timeUntilAiring
        }));
}

const RELATION_LABELS = {
    PREQUEL: 'Precuela',
    SEQUEL: 'Secuela',
    SIDE_STORY: 'Historia paralela',
    PARENT: 'Serie principal',
    SPIN_OFF: 'Spin-off',
    ALTERNATIVE: 'Versión alternativa',
    SUMMARY: 'Resumen / Película'
};

export async function discoverAnime({ genre = '', format = '', status = '', year = '', sort = 'POPULARITY_DESC', page = 1 } = {}) {
    const vars = { page, perPage: 24, sort: [sort || 'POPULARITY_DESC'] };
    const argDefs = ['$page: Int', '$perPage: Int', '$sort: [MediaSort]'];
    const mediaArgs = ['type: ANIME', 'isAdult: false', 'sort: $sort'];

    if (genre) {
        argDefs.push('$genre: String');
        mediaArgs.push('genre: $genre');
        vars.genre = genre;
    }
    if (format) {
        argDefs.push('$format: MediaFormat');
        mediaArgs.push('format: $format');
        vars.format = format;
    }
    if (status) {
        argDefs.push('$status: MediaStatus');
        mediaArgs.push('status: $status');
        vars.status = status;
    }
    if (year === 'classic') {
        argDefs.push('$endDateLesser: FuzzyDateInt');
        mediaArgs.push('endDate_lesser: $endDateLesser');
        vars.endDateLesser = 20100101;
    } else if (year && Number.isFinite(Number(year))) {
        argDefs.push('$seasonYear: Int');
        mediaArgs.push('seasonYear: $seasonYear');
        vars.seasonYear = Number(year);
    }

    const gql = `
        query (${argDefs.join(', ')}) {
            Page(page: $page, perPage: $perPage) {
                media(${mediaArgs.join(', ')}) {
                    ${ANILIST_MEDIA_FIELDS}
                }
            }
        }
    `;
    const data = await queryAniList(gql, vars);
    const list = (data?.Page?.media || []).map(mapAniListMediaToJikan);
    return { data: list };
}

export async function getAnimeRelationsAndRecommendations({ malId = null, title = '' } = {}) {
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
    const gql = useMalId
        ? `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${fields} } }`
        : `query ($search: String) { Media(search: $search, type: ANIME) { ${fields} } }`;

    const data = await queryAniList(gql, useMalId ? { idMal: Number(malId) } : { search: title });
    const media = data?.Media || null;
    const edges = media?.relations?.edges || [];
    const allowed = new Set(Object.keys(RELATION_LABELS));

    const relations = edges
        .filter((e) => e?.node?.type === 'ANIME' && allowed.has(e.relationType))
        .map((e) => ({
            relationType: e.relationType,
            relationLabel: RELATION_LABELS[e.relationType] || e.relationType,
            mal_id: e.node.idMal || e.node.id,
            title: e.node.title?.romaji || e.node.title?.english || 'Sin título',
            image: e.node.coverImage?.large || e.node.coverImage?.medium || '',
            format: e.node.format || 'TV',
            episodes: e.node.episodes || '?',
            score: e.node.averageScore ? Number((e.node.averageScore / 10).toFixed(1)) : null
        }))
        .slice(0, 12);

    // Build chronological Saga Timeline (up to 2 hops across core watch-order relations)
    const sagaAllowed = new Set(['PREQUEL', 'SEQUEL', 'PARENT', 'SIDE_STORY']);
    const sagaMap = new Map();
    const pushSagaNode = (node) => {
        if (!node || !node.id || (node.type && node.type !== 'ANIME')) return;
        if (node.format === 'MUSIC') return;
        if (sagaMap.has(node.id)) return;
        const y = Number(node.startDate?.year) || 0;
        const m = Number(node.startDate?.month) || 0;
        const d = Number(node.startDate?.day) || 0;
        sagaMap.set(node.id, {
            anilistId: node.id,
            mal_id: node.idMal || node.id,
            title: node.title?.romaji || node.title?.english || 'Sin título',
            image: node.coverImage?.large || node.coverImage?.medium || '',
            format: node.format || 'TV',
            episodes: node.episodes || '?',
            score: node.averageScore ? Number((node.averageScore / 10).toFixed(1)) : null,
            year: y || null,
            month: m || null,
            sortKey: (y || 9999) * 10000 + (m || 12) * 100 + (d || 28),
            isCurrent: media ? node.id === media.id : false
        });
    };

    if (media) {
        pushSagaNode({ ...media, type: 'ANIME' });
        for (const e1 of edges) {
            if (!e1?.node || e1.node.type !== 'ANIME' || !sagaAllowed.has(e1.relationType)) continue;
            pushSagaNode(e1.node);
            // Traverse 2nd hop for main chain (PREQUEL/SEQUEL/PARENT)
            if (e1.relationType === 'PREQUEL' || e1.relationType === 'SEQUEL' || e1.relationType === 'PARENT') {
                const subEdges = e1.node.relations?.edges || [];
                for (const e2 of subEdges) {
                    if (!e2?.node || e2.node.type !== 'ANIME') continue;
                    if (e2.relationType === 'PREQUEL' || e2.relationType === 'SEQUEL') {
                        pushSagaNode(e2.node);
                    }
                }
            }
        }
    }

    const formatOrder = { TV: 0, MOVIE: 1, ONA: 2, OVA: 3, SPECIAL: 4, TV_SHORT: 5 };
    const sagaTimeline = Array.from(sagaMap.values())
        .sort((a, b) => (a.sortKey - b.sortKey) || ((formatOrder[a.format] ?? 9) - (formatOrder[b.format] ?? 9)))
        .slice(0, 14);

    // Studios (main animation studios)
    const rawStudios = media?.studios?.nodes || [];
    const studios = rawStudios
        .filter((s) => s && s.id && s.name)
        .sort((a, b) => (b.isAnimationStudio ? 1 : 0) - (a.isAnimationStudio ? 1 : 0))
        .map((s) => ({ id: s.id, name: s.name }))
        .slice(0, 3);

    const recNodes = media?.recommendations?.nodes || [];
    const recommendations = recNodes
        .map((n) => n?.mediaRecommendation)
        .filter((m) => m && m.type === 'ANIME' && !m.isAdult)
        .map((m) => ({
            mal_id: m.idMal || m.id,
            title: m.title?.romaji || m.title?.english || 'Sin título',
            image: m.coverImage?.large || m.coverImage?.medium || '',
            format: m.format || 'TV',
            episodes: m.episodes || '?',
            score: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null
        }))
        .slice(0, 10);

    // Parse streamingEpisodes titles as instant fallback
    const streamingTitles = {};
    (media?.streamingEpisodes || []).forEach((se) => {
        const raw = se?.title || '';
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
        titleRomaji: media?.title?.romaji || '',
        titleEnglish: media?.title?.english || '',
        genres: Array.isArray(media?.genres) ? media.genres : [],
        studios,
        sagaTimeline: sagaTimeline.length >= 2 ? sagaTimeline : [],
        streamingTitles,
        relations,
        recommendations
    };
}

export async function getStudioAnime(studioId, page = 1) {
    const id = parseInt(studioId, 10);
    if (!Number.isFinite(id) || id <= 0) return { name: '', data: [], hasNextPage: false };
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
    const nodes = (studio?.media?.nodes || []).filter((m) => m && m.type === 'ANIME' && !m.isAdult);
    return {
        id: studio?.id || id,
        name: studio?.name || 'Estudio',
        hasNextPage: Boolean(studio?.media?.pageInfo?.hasNextPage),
        data: nodes.map(mapAniListMediaToJikan)
    };
}

export async function getRelatedAnime(opts = {}) {
    const res = await getAnimeRelationsAndRecommendations(opts);
    return res.relations;
}

const aniSkipCache = new Map();
export async function getAniSkipTimes(malId, episodeNumber) {
    const id = parseInt(malId, 10);
    const ep = parseInt(episodeNumber, 10);
    if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(ep) || ep <= 0) return [];

    const key = `${id}-${ep}`;
    if (aniSkipCache.has(key)) return aniSkipCache.get(key);

    try {
        const url = `https://api.aniskip.com/v2/skip-times/${id}/${ep}?types[]=op&types[]=ed&types[]=mixed-op&types[]=mixed-ed&episodeLength=0`;
        const res = await fetchWithTimeout(url, {}, 5000);
        if (!res.ok) {
            aniSkipCache.set(key, []);
            return [];
        }
        const json = await res.json();
        const items = (json?.found && Array.isArray(json.results) ? json.results : [])
            .map((r) => {
                const start = Number(r?.interval?.startTime);
                const end = Number(r?.interval?.endTime);
                if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start + 5) return null;
                const isOp = r.skipType === 'op' || r.skipType === 'mixed-op';
                return {
                    skipType: r.skipType,
                    label: isOp ? 'Saltar Opening' : 'Saltar Ending',
                    startTime: start,
                    endTime: end
                };
            })
            .filter(Boolean)
            .sort((a, b) => a.startTime - b.startTime);

        aniSkipCache.set(key, items);
        return items;
    } catch (_) {
        return [];
    }
}

const aniZipEpisodesCache = new Map();
export async function getEpisodeTitlesFromAniZip(malId) {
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
            const title = titleObj.es || titleObj.en || titleObj['x-jat'] || titleObj.ja || '';
            if (title) {
                map[num] = {
                    title: String(title).trim(),
                    airDate: ep?.airDate || ep?.airdate || '',
                    rating: ep?.rating || ''
                };
            }
        }
        aniZipEpisodesCache.set(id, map);
        return map;
    } catch (_) {
        return {};
    }
}

export async function getAnimeGenresByTitle(title) {
    if (!title || title.length < 2) return [];
    try {
        const gql = `query ($search: String) { Media(search: $search, type: ANIME) { genres } }`;
        const data = await queryAniList(gql, { search: title });
        return Array.isArray(data?.Media?.genres) ? data.Media.genres : [];
    } catch (_) {
        return [];
    }
}

export async function searchAnimeByScene(imageBlobOrFile) {
    const formData = new FormData();
    formData.append('image', imageBlobOrFile);

    const res = await fetchWithTimeout(
        'https://api.trace.moe/search?anilistInfo&cutBorders',
        {
            method: 'POST',
            body: formData
        },
        20000
    );
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Trace.moe error ${res.status}${text ? `: ${text.slice(0, 120)}` : ''}`);
    }
    const json = await res.json();
    if (json.error) {
        throw new Error(json.error);
    }

    const seen = new Set();
    return (json.result || [])
        .filter((r) => r && r.anilist && !r.anilist.isAdult)
        .filter((r) => {
            const key = `${r.anilist.id}-${r.episode}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        })
        .slice(0, 6)
        .map((r) => ({
            anilistId: r.anilist.id,
            mal_id: r.anilist.idMal || r.anilist.id,
            title: r.anilist.title?.romaji || r.anilist.title?.english || r.anilist.title?.native || r.filename || 'Desconocido',
            titleNative: r.anilist.title?.native || '',
            episode: r.episode ?? '?',
            from: Number(r.from) || 0,
            similarity: Math.round((Number(r.similarity) || 0) * 1000) / 10,
            previewImage: r.image || ''
        }));
}

// ─── PKCE OAuth Utilities ─────────────────────────────────────────────────────

export function generateCodeVerifier() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
    const array = new Uint8Array(64);
    crypto.getRandomValues(array);
    return Array.from(array, byte => chars[byte % chars.length]).join('');
}

export async function generateCodeChallenge(verifier) {
    const encoder = new TextEncoder();
    const data = encoder.encode(verifier);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

// ─── MAL Official API (OAuth required) ───────────────────────────────────────

export async function exchangeCodeForToken(clientId, code, codeVerifier) {
    const body = new URLSearchParams({
        client_id: clientId,
        code,
        code_verifier: codeVerifier,
        grant_type: 'authorization_code',
        redirect_uri: 'http://localhost'
    });
    const res = await fetch(`${MAL_AUTH_BASE}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
    });
    if (!res.ok) {
        const err = await res.text();
        throw new Error(`Token exchange failed: ${err}`);
    }
    return res.json();
}

export async function refreshAccessToken(clientId, refreshToken) {
    const body = new URLSearchParams({
        client_id: clientId,
        grant_type: 'refresh_token',
        refresh_token: refreshToken
    });
    const res = await fetch(`${MAL_AUTH_BASE}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
    });
    if (!res.ok) throw new Error('Token refresh failed');
    return res.json();
}

export async function getUserProfile(token) {
    const res = await fetch(`${MAL_BASE}/users/@me?fields=picture,anime_statistics`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to get MAL profile');
    return res.json();
}

export async function getUserAnimeList(token, status = '', limit = 100) {
    const params = new URLSearchParams({
        limit,
        fields: 'list_status,num_episodes,main_picture,mean',
        sort: 'list_updated_at'
    });
    if (status) params.set('status', status);
    const res = await fetch(`${MAL_BASE}/users/@me/animelist?${params}`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to get anime list');
    return res.json();
}

export async function getAnimeMyListStatus(malId, token) {
    const res = await fetch(`${MAL_BASE}/anime/${malId}?fields=my_list_status,num_episodes`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to get single anime status from MAL');
    return res.json();
}

export async function updateAnimeStatus(malId, token, { status, numWatchedEpisodes, score } = {}) {
    const body = new URLSearchParams();
    if (status) body.set('status', status);
    if (numWatchedEpisodes !== undefined) body.set('num_watched_episodes', String(numWatchedEpisodes));
    if (score !== undefined) body.set('score', String(score));
    const res = await fetch(`${MAL_BASE}/anime/${malId}/my_list_status`, {
        method: 'PATCH',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: body.toString()
    });
    if (!res.ok) throw new Error('Failed to update anime status on MAL');
    return res.json();
}

// ─── localStorage helpers ─────────────────────────────────────────────────────

export const MALStorage = {
    save(data) { localStorage.setItem('mal-auth', JSON.stringify(data)); },
    load() { try { return JSON.parse(localStorage.getItem('mal-auth') || 'null'); } catch { return null; } },
    clear() { localStorage.removeItem('mal-auth'); },
    getToken() { return this.load()?.access_token || null; },
    getClientId() { return localStorage.getItem('mal-client-id') || ''; },
    saveClientId(id) { localStorage.setItem('mal-client-id', id); }
};
