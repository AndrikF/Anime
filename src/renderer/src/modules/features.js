import * as MAL from './mal.js';
import { favorites } from './favorites.js';
import { history, watchedEpisodes, episodeProgress, formatPlaybackTime } from './history.js';
import { showToast } from './downloads.js';

// ─── 1. Color Themes ─────────────────────────────────────────────────────────
export function applyTheme(themeId) {
    const valid = ['violet', 'cyber', 'crimson', 'emerald', 'amoled'];
    const selected = valid.includes(themeId) ? themeId : 'violet';
    document.documentElement.setAttribute('data-theme', selected);
    localStorage.setItem('app-theme', selected);

    document.querySelectorAll('#theme-picker-grid .theme-swatch-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.themeId === selected);
    });
}

export function initThemes() {
    const saved = localStorage.getItem('app-theme') || 'violet';
    applyTheme(saved);

    document.querySelectorAll('#theme-picker-grid .theme-swatch-btn').forEach((btn) => {
        btn.onclick = () => {
            applyTheme(btn.dataset.themeId);
            showToast(`Tema aplicado: ${btn.textContent.trim()}`, 'success');
        };
    });
}

// ─── 2. Export / Import Backup (JSON) ────────────────────────────────────────
const BACKUP_KEYS = [
    'anime-favorites',
    'anime-history',
    'watched-episodes',
    'episode-progress',
    'selected-provider',
    'include-mega',
    'preferred-variant',
    'preferred-stream-variant',
    'app-theme',
    'sidebar-collapsed',
    'fav-known-episodes',
    'anime-collections',
    'anime-notes',
    'recent-searches',
    'auto-next-episode',
    'local-anime-ratings',
    'active-watch-days',
    'active-watch-activity',
    'anime-genres-cache',
    'show-filler-guide',
    'show-episode-titles',
    'external-player-pref',
    'external-player-path',
    'anime-rewatch-counts',
    'historical-rewatch-episodes'
];

export async function exportUserBackup() {
    try {
        const payload = {
            app: 'Anime1v Desktop',
            version: 1,
            exportedAt: new Date().toISOString(),
            data: {}
        };
        for (const key of BACKUP_KEYS) {
            const val = localStorage.getItem(key);
            if (val !== null) payload.data[key] = val;
        }
        // Include MAL anime relations
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith('mal-relation-')) {
                payload.data[k] = localStorage.getItem(k);
            }
        }

        const res = await window.api.exportBackup(JSON.stringify(payload, null, 2));
        if (!res?.canceled) {
            showToast('Respaldo exportado con éxito', 'success');
        }
    } catch (e) {
        console.error('Backup export error:', e);
        showToast('Error al exportar respaldo: ' + e.message, 'error');
    }
}

export async function importUserBackup() {
    try {
        const res = await window.api.importBackup();
        if (res?.canceled || !res?.content) return;

        const parsed = JSON.parse(res.content);
        if (!parsed || typeof parsed.data !== 'object') {
            throw new Error('Archivo de respaldo no válido');
        }

        let restoredCount = 0;
        for (const [k, v] of Object.entries(parsed.data)) {
            if (typeof v === 'string') {
                localStorage.setItem(k, v);
                restoredCount += 1;
            }
        }
        showToast(`Respaldo importado (${restoredCount} registros). Recargando...`, 'success');
        setTimeout(() => window.location.reload(), 900);
    } catch (e) {
        console.error('Backup import error:', e);
        showToast('Error al importar respaldo: ' + e.message, 'error');
    }
}

// ─── 3. Weekly Airing Schedule ───────────────────────────────────────────────
const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
let scheduleCache = null;
let selectedScheduleDay = new Date().getDay();

function formatCountdown(seconds) {
    const s = Math.max(0, Math.floor(seconds || 0));
    const days = Math.floor(s / 86400);
    const hrs = Math.floor((s % 86400) / 3600);
    const mins = Math.floor((s % 3600) / 60);
    if (days > 0) return `En ${days}d ${hrs}h`;
    if (hrs > 0) return `En ${hrs}h ${mins}m`;
    if (mins > 0) return `En ${mins}m`;
    return 'Muy pronto';
}

function renderScheduleCards(items) {
    const grid = document.getElementById('schedule-grid');
    if (!grid) return;

    const filtered = selectedScheduleDay === -1
        ? [...items].sort((a, b) => a.timeUntilAiring - b.timeUntilAiring)
        : items
            .filter((item) => new Date(item.airingAt * 1000).getDay() === selectedScheduleDay)
            .sort((a, b) => {
                const da = new Date(a.airingAt * 1000);
                const db = new Date(b.airingAt * 1000);
                return (da.getHours() * 60 + da.getMinutes()) - (db.getHours() * 60 + db.getMinutes());
            });

    if (filtered.length === 0) {
        grid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No hay estrenos programados para este día.</p>';
        return;
    }

    grid.innerHTML = filtered.map((item) => {
        const dt = new Date(item.airingAt * 1000);
        const timeStr = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const dayLabel = DAY_NAMES[dt.getDay()];
        const safeTitle = (item.title || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const attrTitle = (item.title || '').replace(/"/g, '&quot;');

        return `
            <div class="schedule-card" onclick="window.searchAndPlayAnimeMAL('${safeTitle}', ${item.mal_id})">
                <div class="schedule-card-img">
                    <img src="${item.image}" alt="${attrTitle}" loading="lazy" onerror="this.src='https://placehold.co/300x420?text=Anime'">
                    ${item.score ? `<span class="schedule-score">★ ${item.score}</span>` : ''}
                </div>
                <div class="schedule-card-body">
                    <div class="schedule-time-row">
                        <span class="schedule-time-pill">🕒 ${selectedScheduleDay === -1 ? `${dayLabel} ` : ''}${timeStr}</span>
                        <span class="schedule-countdown">${formatCountdown(item.timeUntilAiring)}</span>
                    </div>
                    <h4 title="${attrTitle}">${item.title}</h4>
                    <div class="schedule-ep-meta">
                        <span class="schedule-ep-badge">Episodio ${item.nextEpisode}</span>
                        <span>${item.format || 'TV'}</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

export async function renderScheduleView(forceRefresh = false) {
    const tabsEl = document.getElementById('schedule-day-tabs');
    const grid = document.getElementById('schedule-grid');
    if (!tabsEl || !grid) return;

    const today = new Date().getDay();
    const order = [1, 2, 3, 4, 5, 6, 0]; // Lun -> Dom

    const renderTabs = () => {
        tabsEl.innerHTML = [
            `<button class="ep-filter-btn ${selectedScheduleDay === -1 ? 'active' : ''}" data-day="-1">Todos</button>`,
            ...order.map((d) => {
                const label = d === today ? `${DAY_NAMES[d]} (Hoy)` : DAY_NAMES[d];
                return `<button class="ep-filter-btn ${selectedScheduleDay === d ? 'active' : ''}" data-day="${d}">${label}</button>`;
            })
        ].join('');

        tabsEl.querySelectorAll('[data-day]').forEach((btn) => {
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
        `).join('');

        try {
            scheduleCache = await MAL.getWeeklyAiringSchedule();
        } catch (e) {
            grid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">No se pudo cargar el calendario: ${e.message}</p>`;
            return;
        }
    }

    renderScheduleCards(scheduleCache);
}

// ─── 4. Related Seasons & Similar Recommendations inside Anime Details ────────
const relatedCache = new Map();

export async function renderRelatedAnimeSection(anime, containerEl) {
    if (!anime) return null;

    const savedMalId = anime.malId || localStorage.getItem(`mal-relation-${(anime.title || '').toLowerCase().trim()}`);
    const cacheKey = savedMalId ? `id:${savedMalId}` : `t:${(anime.title || '').toLowerCase().trim()}`;

    let bundle = relatedCache.get(cacheKey);
    if (!bundle) {
        try {
            bundle = await MAL.getAnimeRelationsAndRecommendations({ malId: savedMalId, title: anime.title });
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
        containerEl.innerHTML = '';
        return bundle;
    }

    let html = '';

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
                        const safeTitle = (item.title || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                        const attrTitle = (item.title || '').replace(/"/g, '&quot;');
                        const tKey = `t:${(item.title || '').toLowerCase().trim()}`;
                        const localSt = localRatings[tKey]?.status;
                        const isCompleted = localSt === 'completed' || (!item.isCurrent && historyNorms.has(normalizeSlugToken(item.title)));
                        return `
                            <div class="saga-step-card ${item.isCurrent ? 'is-current' : ''} ${isCompleted ? 'is-done' : ''}" onclick="${item.isCurrent ? '' : `window.searchAndPlayAnimeMAL('${safeTitle}', ${item.mal_id})`}" title="${attrTitle}">
                                <div class="saga-step-top">
                                    <span class="saga-step-num">#${idx + 1}</span>
                                    <span class="saga-step-year">${item.year || 'TBA'}</span>
                                    ${item.isCurrent ? '<span class="saga-state-pill is-here">★ Estás aquí</span>' : (isCompleted ? '<span class="saga-state-pill is-seen">✓ Visto</span>' : '')}
                                </div>
                                <div class="saga-step-body">
                                    <img src="${item.image}" alt="${attrTitle}" loading="lazy" onerror="this.src='https://placehold.co/100x140?text=Anime'">
                                    <div class="saga-step-info">
                                        <h4>${item.title}</h4>
                                        <span class="saga-step-meta">${item.format}${item.episodes && item.episodes !== '?' ? ` • ${item.episodes} eps` : ''}${item.score ? ` • ★ ${item.score}` : ''}</span>
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('')}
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
                        const safeTitle = (rel.title || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                        const attrTitle = (rel.title || '').replace(/"/g, '&quot;');
                        return `
                            <div class="related-card" onclick="window.searchAndPlayAnimeMAL('${safeTitle}', ${rel.mal_id})">
                                <img src="${rel.image}" alt="${attrTitle}" loading="lazy" onerror="this.src='https://placehold.co/160x220?text=Anime'">
                                <div class="related-card-info">
                                    <span class="related-badge">${rel.relationLabel}</span>
                                    <h4 title="${attrTitle}">${rel.title}</h4>
                                    <span class="related-meta">${rel.format}${rel.episodes && rel.episodes !== '?' ? ` • ${rel.episodes} eps` : ''}${rel.score ? ` • ★ ${rel.score}` : ''}</span>
                                </div>
                            </div>
                        `;
                    }).join('')}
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
                        const safeTitle = (rec.title || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                        const attrTitle = (rec.title || '').replace(/"/g, '&quot;');
                        return `
                            <div class="related-card similar-card" onclick="window.searchAndPlayAnimeMAL('${safeTitle}', ${rec.mal_id})">
                                <img src="${rec.image}" alt="${attrTitle}" loading="lazy" onerror="this.src='https://placehold.co/160x220?text=Anime'">
                                <div class="related-card-info">
                                    <span class="related-badge similar-badge">Recomendado</span>
                                    <h4 title="${attrTitle}">${rec.title}</h4>
                                    <span class="related-meta">${rec.format}${rec.episodes && rec.episodes !== '?' ? ` • ${rec.episodes} eps` : ''}${rec.score ? ` • ★ ${rec.score}` : ''}</span>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }

    containerEl.innerHTML = html;
    return bundle;
}

// ─── 5. Surprise Me (Random Anime) ───────────────────────────────────────────
let surprisePoolCache = null;

export async function triggerSurpriseMe() {
    const btn = document.getElementById('surprise-me-btn');
    if (btn) btn.disabled = true;

    try {
        let pool = [];
        const auth = MAL.MALStorage.load();
        if (auth?.access_token) {
            try {
                const ptw = await MAL.getUserAnimeList(auth.access_token, 'plan_to_watch', 50);
                if (Array.isArray(ptw?.data) && ptw.data.length > 0) {
                    pool = ptw.data.map((i) => ({
                        title: i.node?.title,
                        mal_id: i.node?.id,
                        fromList: true
                    })).filter((x) => x.title);
                }
            } catch (_) {}
        }

        if (pool.length === 0) {
            if (!surprisePoolCache) {
                const randomPage = Math.floor(Math.random() * 4) + 1;
                const [topRes, seasonRes] = await Promise.all([
                    MAL.getTopAnime('score', randomPage),
                    MAL.getSeasonalAnime(1).catch(() => ({ data: [] }))
                ]);
                surprisePoolCache = [...(topRes?.data || []), ...(seasonRes?.data || [])]
                    .map((i) => ({ title: i.title, mal_id: i.mal_id, fromList: false }))
                    .filter((x) => x.title);
            }
            pool = surprisePoolCache;
        }

        if (pool.length === 0) {
            showToast('No se pudo obtener una recomendación ahora mismo.', 'warning');
            return;
        }

        const pick = pool[Math.floor(Math.random() * pool.length)];
        showToast(
            pick.fromList
                ? `🎲 De tu lista Por Ver: ${pick.title}`
                : `🎲 Recomendación aleatoria: ${pick.title}`,
            'info'
        );
        if (typeof window.searchAndPlayAnimeMAL === 'function') {
            window.searchAndPlayAnimeMAL(pick.title, pick.mal_id);
        }
    } catch (e) {
        showToast('Error al buscar recomendación: ' + e.message, 'error');
    } finally {
        if (btn) btn.disabled = false;
    }
}

// ─── 6. Personal Stats Dashboard (GitHub Activity Heatmap + Top Genres) ──────
const GENRE_LABELS_ES = {
    'Action': 'Acción',
    'Adventure': 'Aventura',
    'Comedy': 'Comedia',
    'Drama': 'Drama',
    'Ecchi': 'Ecchi',
    'Fantasy': 'Fantasía',
    'Horror': 'Terror',
    'Mahou Shoujo': 'Chica Mágica',
    'Mecha': 'Mecha',
    'Music': 'Música',
    'Mystery': 'Misterio',
    'Psychological': 'Psicológico',
    'Romance': 'Romance',
    'Sci-Fi': 'Ciencia Ficción',
    'Slice of Life': 'Recuentos de la vida',
    'Sports': 'Deportes',
    'Supernatural': 'Sobrenatural',
    'Thriller': 'Suspenso',
    'Acción': 'Acción',
    'Aventura': 'Aventura',
    'Comedia': 'Comedia',
    'Fantasía': 'Fantasía',
    'Misterio': 'Misterio',
    'Sobrenatural': 'Sobrenatural',
    'Ciencia Ficción': 'Ciencia Ficción',
    'Deportes': 'Deportes',
    'Terror': 'Terror',
    'Psicológico': 'Psicológico',
    'Escolar': 'Escolar',
    'Shounen': 'Shounen',
    'Seinen': 'Seinen'
};

function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function loadActivityMap() {
    let map = {};
    try { map = JSON.parse(localStorage.getItem('active-watch-activity') || '{}'); } catch (_) {}
    if (!map || typeof map !== 'object') map = {};
    // Migrate legacy active-watch-days
    let legacyDays = [];
    try { legacyDays = JSON.parse(localStorage.getItem('active-watch-days') || '[]'); } catch (_) {}
    if (Array.isArray(legacyDays)) {
        legacyDays.forEach((d) => {
            if (typeof d === 'string' && !map[d]) map[d] = 1;
        });
    }
    return map;
}

export function recordActiveDay(increment = 1) {
    const todayKey = getLocalDateKey();
    let days = [];
    try { days = JSON.parse(localStorage.getItem('active-watch-days') || '[]'); } catch (_) {}
    if (!days.includes(todayKey)) {
        days.push(todayKey);
        if (days.length > 365) days = days.slice(-365);
        localStorage.setItem('active-watch-days', JSON.stringify(days));
    }

    const act = loadActivityMap();
    act[todayKey] = (Number(act[todayKey]) || 0) + Math.max(1, Number(increment) || 1);
    localStorage.setItem('active-watch-activity', JSON.stringify(act));
}

function loadGenresCache() {
    try { return JSON.parse(localStorage.getItem('anime-genres-cache') || '{}'); } catch (_) { return {}; }
}

export function recordAnimeGenres(anime, genres) {
    if (!anime || !Array.isArray(genres) || genres.length === 0) return;
    const clean = genres.map((g) => String(g || '').trim()).filter(Boolean);
    if (clean.length === 0) return;
    const cache = loadGenresCache();
    const key = anime.url || (anime.title || '').toLowerCase().trim();
    if (!key) return;
    cache[key] = clean;
    if (anime.title) {
        cache[`t:${anime.title.toLowerCase().trim()}`] = clean;
    }
    localStorage.setItem('anime-genres-cache', JSON.stringify(cache));
}

function computeActivityStreaks(actMap) {
    const activeSet = new Set(Object.keys(actMap).filter((k) => Number(actMap[k]) > 0));
    const today = new Date();
    today.setHours(12, 0, 0, 0);

    // Current streak (includes today or yesterday)
    let currentStreak = 0;
    const cursor = new Date(today);
    if (!activeSet.has(getLocalDateKey(cursor))) {
        cursor.setDate(cursor.getDate() - 1);
    }
    while (activeSet.has(getLocalDateKey(cursor))) {
        currentStreak++;
        cursor.setDate(cursor.getDate() - 1);
    }

    // Best streak across sorted keys
    const sorted = Array.from(activeSet).sort();
    let bestStreak = 0;
    let run = 0;
    let prevTime = null;
    for (const key of sorted) {
        const t = new Date(`${key}T12:00:00`).getTime();
        if (prevTime !== null && Math.round((t - prevTime) / 86400000) === 1) {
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
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    // Align end to Saturday (6) or Sunday; let's use Monday=0..Sunday=6
    const jsDay = today.getDay(); // 0=Sun..6=Sat
    const mondayOffset = (jsDay + 6) % 7; // 0=Mon..6=Sun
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
        const mLabel = m !== lastMonth
            ? weekStart.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')
            : '';
        lastMonth = m;
        monthLabels.push(`<span>${mLabel}</span>`);

        const cells = [];
        for (let d = 0; d < 7; d++) {
            const cellDate = new Date(weekStart);
            cellDate.setDate(weekStart.getDate() + d);
            const key = getLocalDateKey(cellDate);
            const isFuture = cellDate > today;
            const count = isFuture ? 0 : (Number(actMap[key]) || 0);
            const lvl = isFuture ? 'future' : (count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 5 ? 3 : 4);
            const niceDate = cellDate.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
            const tip = isFuture ? '' : `${niceDate}: ${count} ${count === 1 ? 'episodio / actividad' : 'episodios / actividades'}`;
            cells.push(`<div class="heatmap-cell lvl-${lvl}" title="${tip}"></div>`);
        }
        colsHtml.push(`<div class="heatmap-col">${cells.join('')}</div>`);
    }

    return `
        <div class="heatmap-wrap">
            <div class="heatmap-months">${monthLabels.join('')}</div>
            <div class="heatmap-body">
                <div class="heatmap-day-labels">
                    <span>Lun</span><span></span><span>Mié</span><span></span><span>Vie</span><span></span><span>Dom</span>
                </div>
                <div class="heatmap-grid">${colsHtml.join('')}</div>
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
    const counts = new Map();
    const seenAnime = new Set();
    const pool = [...history, ...favorites];

    for (const item of pool) {
        if (!item) continue;
        const key = item.url || (item.title || '').toLowerCase().trim();
        if (!key || seenAnime.has(key)) continue;
        seenAnime.add(key);

        const rawGenres =
            cache[key] ||
            (item.title ? cache[`t:${item.title.toLowerCase().trim()}`] : null) ||
            (Array.isArray(item.genres) ? item.genres : null);

        if (Array.isArray(rawGenres)) {
            rawGenres.forEach((g) => {
                const label = GENRE_LABELS_ES[g] || g;
                counts.set(label, (counts.get(label) || 0) + 1);
            });
        }
    }

    const sorted = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 7);

    if (sorted.length === 0) {
        return '<p class="no-results" style="padding:1rem 0;">Abre algunos animes o marca favoritos para calcular tus géneros favoritos.</p>';
    }

    const maxVal = sorted[0][1] || 1;
    return sorted.map(([genre, count], idx) => {
        const pct = Math.max(12, Math.round((count / maxVal) * 100));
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
    }).join('');
}

let genreBackfillRunning = false;
async function backfillMissingGenresIfNeeded() {
    if (genreBackfillRunning) return;
    const cache = loadGenresCache();
    const pool = [...history, ...favorites];
    const missing = [];
    const seen = new Set();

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
            const genres = await MAL.getAnimeGenresByTitle(item.title);
            if (genres.length > 0) {
                recordAnimeGenres(item, genres);
                updated = true;
            }
        }
        if (updated) {
            const el = document.getElementById('stats-top-genres-list');
            if (el) el.innerHTML = buildTopGenresHtml();
        }
    } finally {
        genreBackfillRunning = false;
    }
}

export async function renderStatsView() {
    const container = document.getElementById('stats-dashboard-content');
    if (!container) return;

    const watchedCount = watchedEpisodes.length + getHistoricalRewatchEpisodes();
    const inProgressEntries = Object.entries(episodeProgress || {});
    const partialSeconds = inProgressEntries.reduce((acc, [, p]) => acc + (Number(p?.currentTime) || 0), 0);
    const totalMinutes = Math.round(watchedCount * 24 + partialSeconds / 60);
    const totalHours = (totalMinutes / 60).toFixed(1);

    let localFiles = [];
    try { localFiles = await window.api.listAllDownloads(); } catch (_) {}
    const totalBytes = localFiles.reduce((acc, f) => acc + (f.size || 0), 0);
    const totalSizeLabel = totalBytes >= 1024 ** 3
        ? `${(totalBytes / (1024 ** 3)).toFixed(2)} GB`
        : `${(totalBytes / (1024 ** 2)).toFixed(1)} MB`;

    const actMap = loadActivityMap();
    const { currentStreak, bestStreak, totalDays } = computeActivityStreaks(actMap);
    const ratingsMap = getAllLocalRatings();
    const ratedList = Object.values(ratingsMap).filter((r) => Number(r?.rating) > 0);
    const avgLocalRating = ratedList.length > 0
        ? (ratedList.reduce((acc, r) => acc + Number(r.rating), 0) / ratedList.length).toFixed(1)
        : null;

    const inProgressHtml = inProgressEntries.length > 0
        ? inProgressEntries
            .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
            .slice(0, 8)
            .map(([epUrl, prog]) => {
                const label = decodeURIComponent(epUrl.split('/').filter(Boolean).slice(-2).join(' — ')).replace(/-/g, ' ');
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
            }).join('')
        : '<p class="no-results" style="padding:1rem 0;">No tienes episodios a medias ahora mismo.</p>';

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
                <span class="stats-kpi-sub">Récord: ${bestStreak}d • ${totalDays} día${totalDays === 1 ? '' : 's'} activo</span>
            </div>
            <div class="stats-kpi-card">
                <span class="stats-kpi-label">Biblioteca & Descargas</span>
                <strong class="stats-kpi-val">${favorites.length} / ${localFiles.length}</strong>
                <span class="stats-kpi-sub">Favoritos / Descargas (${totalSizeLabel})${avgLocalRating ? ` • ★ ${avgLocalRating}` : ''}</span>
            </div>
        </div>

        <div class="stats-two-col">
            <div class="stats-panel-card">
                <div class="stats-panel-head">
                    <h3>📅 Mapa de Actividad (20 semanas)</h3>
                    <span class="stats-streak-pill">🏆 Récord: ${bestStreak} día${bestStreak === 1 ? '' : 's'}</span>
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

// ─── 7. Favorite New Episode Alerts ──────────────────────────────────────────
export const favoriteNewEpisodeAlerts = new Map();

function loadKnownEpMap() {
    try { return JSON.parse(localStorage.getItem('fav-known-episodes') || '{}'); } catch (_) { return {}; }
}

function saveKnownEpMap(map) {
    localStorage.setItem('fav-known-episodes', JSON.stringify(map));
}

export function recordKnownEpisodesForAnime(url, count) {
    if (!url || !Number.isFinite(count) || count <= 0) return;
    const map = loadKnownEpMap();
    map[url] = count;
    saveKnownEpMap(map);
    if (favoriteNewEpisodeAlerts.has(url)) {
        favoriteNewEpisodeAlerts.delete(url);
        updateFavoritesNewDot();
    }
}

export function updateFavoritesNewDot() {
    const dot = document.getElementById('fav-new-dot');
    if (!dot) return;
    dot.style.display = favoriteNewEpisodeAlerts.size > 0 ? 'inline-block' : 'none';
}

export async function checkFavoritesForNewEpisodes() {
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
            if (typeof prev === 'number' && total > prev) {
                const diff = total - prev;
                favoriteNewEpisodeAlerts.set(fav.url, diff);
                updatedNames.push(`${fav.title} (+${diff})`);
            } else if (typeof prev !== 'number') {
                knownMap[fav.url] = total;
            }
        } catch (_) {
            // Skip silently if a favorite's site is momentarily unavailable
        }
    }

    saveKnownEpMap(knownMap);
    updateFavoritesNewDot();

    if (updatedNames.length > 0) {
        showToast(`🔔 Episodios nuevos en Favoritos: ${updatedNames.slice(0, 2).join(', ')}`, 'success');
    }
}

// ─── 8. Recent Search History ────────────────────────────────────────────────
const RECENT_SEARCHES_KEY = 'recent-searches';

export function getRecentSearches() {
    try {
        const list = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
        return Array.isArray(list) ? list : [];
    } catch (_) {
        return [];
    }
}

export function addRecentSearch(query) {
    const clean = (query || '').trim();
    if (clean.length < 2) return;
    let list = getRecentSearches().filter((q) => q.toLowerCase() !== clean.toLowerCase());
    list.unshift(clean);
    if (list.length > 8) list = list.slice(0, 8);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list));
}

export function removeRecentSearch(query) {
    const list = getRecentSearches().filter((q) => q !== query);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list));
}

export function clearRecentSearches() {
    localStorage.setItem(RECENT_SEARCHES_KEY, '[]');
}

// ─── 9. Custom Collections / Lists ───────────────────────────────────────────
const COLLECTIONS_KEY = 'anime-collections';

export function getCollections() {
    try {
        const raw = localStorage.getItem(COLLECTIONS_KEY);
        if (!raw) {
            const defaults = [
                { id: 'col-top', name: 'Joyas 10/10', emoji: '🔥', items: [] },
                { id: 'col-movies', name: 'Películas', emoji: '🎬', items: [] }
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

export function createCollection(name, emoji = '📁') {
    const clean = (name || '').trim();
    if (!clean) return null;
    const list = getCollections();
    const col = {
        id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: clean,
        emoji: (emoji || '📁').trim(),
        items: []
    };
    list.push(col);
    saveCollections(list);
    return col;
}

export function deleteCollection(id) {
    const list = getCollections().filter((c) => c.id !== id);
    saveCollections(list);
}

export function toggleAnimeInCollection(collectionId, anime) {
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
            type: anime.type || 'Anime',
            source: anime.source || ''
        });
        added = true;
    } else {
        col.items.splice(idx, 1);
        added = false;
    }
    saveCollections(list);
    return added;
}

export function getAnimeCollectionIds(url) {
    if (!url) return [];
    return getCollections()
        .filter((c) => c.items.some((i) => i.url === url))
        .map((c) => c.id);
}

// ─── 10. Personal Notes per Anime ────────────────────────────────────────────
const NOTES_KEY = 'anime-notes';

function loadNotesMap() {
    try { return JSON.parse(localStorage.getItem(NOTES_KEY) || '{}'); } catch (_) { return {}; }
}

function noteKeyForAnime(anime) {
    if (!anime) return '';
    return anime.url || (anime.title || '').toLowerCase().trim();
}

export function getAnimeNote(anime) {
    const key = noteKeyForAnime(anime);
    if (!key) return '';
    const map = loadNotesMap();
    return map[key]?.text || '';
}

export function saveAnimeNote(anime, text) {
    const key = noteKeyForAnime(anime);
    if (!key) return;
    const map = loadNotesMap();
    const trimmed = (text || '').trim();
    if (!trimmed) {
        delete map[key];
    } else {
        map[key] = { text: text, updatedAt: Date.now() };
    }
    localStorage.setItem(NOTES_KEY, JSON.stringify(map));
}

// ─── 11. Match Watched Downloaded Files (for Safe Cleanup) ───────────────────
function normalizeSlugToken(value) {
    return (value || '')
        .toString()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

function parseWatchedEpisodeUrl(epUrl) {
    try {
        const parts = new URL(epUrl).pathname.split('/').filter(Boolean);
        if (parts.length === 0) return null;

        const mediaIdx = parts.findIndex((p) => p === 'media');
        if (mediaIdx !== -1 && parts[mediaIdx + 1] && parts[mediaIdx + 2]) {
            const epNum = parseInt(parts[mediaIdx + 2], 10);
            if (Number.isFinite(epNum)) return { slug: normalizeSlugToken(parts[mediaIdx + 1]), epNum };
        }

        const verIdx = parts.findIndex((p) => p === 'ver');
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
    } catch (_) {}
    return null;
}

export function findWatchedDownloadedFiles(localFiles) {
    if (!Array.isArray(localFiles) || localFiles.length === 0) return [];
    const watchedPairs = watchedEpisodes
        .map(parseWatchedEpisodeUrl)
        .filter((p) => p && p.slug && p.slug.length >= 2);

    if (watchedPairs.length === 0) return [];

    return localFiles.filter((file) => {
        if (!Number.isFinite(file.episode)) return false;
        const groupToken = normalizeSlugToken(file.group);
        const nameToken = normalizeSlugToken(file.name);

        return watchedPairs.some(({ slug, epNum }) => {
            if (epNum !== file.episode) return false;
            return (
                (groupToken && groupToken !== 'general' && (groupToken.includes(slug) || slug.includes(groupToken))) ||
                (nameToken && nameToken.includes(slug))
            );
        });
    });
}

// ─── 12. Scene Search Modal (Trace.moe) ──────────────────────────────────────
export function initSceneSearchModal() {
    const openBtn = document.getElementById('scene-search-btn');
    const modal = document.getElementById('scene-search-modal');
    const closeBtn = document.getElementById('close-scene-modal');
    const dropzone = document.getElementById('scene-dropzone');
    const fileInput = document.getElementById('scene-file-input');
    const previewWrap = document.getElementById('scene-preview-wrap');
    const previewImg = document.getElementById('scene-preview-img');
    const resultsEl = document.getElementById('scene-results-list');

    if (!openBtn || !modal) return;

    const openModal = () => {
        modal.style.display = 'block';
        modal.classList.add('modal-open');
    };

    const closeModal = () => {
        modal.style.display = 'none';
        modal.classList.remove('modal-open');
    };

    openBtn.onclick = () => openModal();
    if (closeBtn) closeBtn.onclick = () => closeModal();
    window.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.style.display === 'block') closeModal();
    });

    const handleImageFile = async (file) => {
        if (!file || !file.type?.startsWith('image/')) {
            showToast('Selecciona o pega una imagen válida (PNG, JPG, WebP).', 'warning');
            return;
        }

        const objectUrl = URL.createObjectURL(file);
        if (previewImg && previewWrap) {
            previewImg.src = objectUrl;
            previewWrap.style.display = 'flex';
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
            const matches = await MAL.searchAnimeByScene(file);
            if (!matches || matches.length === 0) {
                if (resultsEl) {
                    resultsEl.innerHTML = '<p class="no-results">No se encontraron coincidencias para esta captura.</p>';
                }
                return;
            }

            if (resultsEl) {
                resultsEl.innerHTML = matches.map((m) => {
                    const safeTitle = (m.title || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                    const attrTitle = (m.title || '').replace(/"/g, '&quot;');
                    const simClass = m.similarity >= 87 ? 'sim-high' : (m.similarity >= 75 ? 'sim-mid' : 'sim-low');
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
                }).join('');
            }
        } catch (err) {
            console.error('Trace.moe error:', err);
            if (resultsEl) {
                resultsEl.innerHTML = `<p class="no-results" style="color:#f87171;">Error al buscar escena: ${err.message}</p>`;
            }
        } finally {
            setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
        }
    };

    window.pickSceneSearchResult = (title, malId) => {
        closeModal();
        if (typeof window.searchAndPlayAnimeMAL === 'function') {
            window.searchAndPlayAnimeMAL(title, malId);
        }
    };

    if (dropzone && fileInput) {
        dropzone.onclick = () => fileInput.click();
        fileInput.onchange = () => {
            if (fileInput.files?.[0]) {
                handleImageFile(fileInput.files[0]);
                fileInput.value = '';
            }
        };

        dropzone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropzone.classList.add('drag-over');
        });
        dropzone.addEventListener('dragleave', () => {
            dropzone.classList.remove('drag-over');
        });
        dropzone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropzone.classList.remove('drag-over');
            const f = e.dataTransfer?.files?.[0];
            if (f) handleImageFile(f);
        });
    }

    // Paste image directly from clipboard (Ctrl+V) while modal is open
    document.addEventListener('paste', (e) => {
        if (modal.style.display !== 'block') return;
        const items = e.clipboardData?.items || [];
        for (const item of items) {
            if (item.type && item.type.startsWith('image/')) {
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

// ─── 13. Local Rating & Watch Status (No MAL Account Needed) ─────────────────
const LOCAL_RATINGS_KEY = 'local-anime-ratings';

export const LOCAL_STATUS_META = {
    watching: { label: 'Viendo', icon: '▶', color: '#38bdf8' },
    completed: { label: 'Terminado', icon: '✓', color: '#34d399' },
    on_hold: { label: 'Pausado', icon: '⏸', color: '#fbbf24' },
    plan_to_watch: { label: 'Por ver', icon: '📌', color: '#a78bfa' },
    dropped: { label: 'Abandonado', icon: '✕', color: '#f87171' }
};

export function getAllLocalRatings() {
    try { return JSON.parse(localStorage.getItem(LOCAL_RATINGS_KEY) || '{}'); } catch (_) { return {}; }
}

function localRatingKey(anime) {
    if (!anime) return '';
    return anime.url || `t:${(anime.title || '').toLowerCase().trim()}`;
}

export function getLocalAnimeRating(anime) {
    if (!anime) return { rating: 0, status: '' };
    const map = getAllLocalRatings();
    const byUrl = anime.url ? map[anime.url] : null;
    const byTitle = anime.title ? map[`t:${anime.title.toLowerCase().trim()}`] : null;
    const entry = byUrl || byTitle || {};
    return {
        rating: Number(entry.rating) || 0,
        status: entry.status || ''
    };
}

export function setLocalAnimeRating(anime, patch = {}) {
    const key = localRatingKey(anime);
    if (!key) return { rating: 0, status: '' };
    const map = getAllLocalRatings();
    const cur = getLocalAnimeRating(anime);
    const next = {
        rating: patch.rating !== undefined ? Math.max(0, Math.min(10, parseInt(patch.rating, 10) || 0)) : cur.rating,
        status: patch.status !== undefined ? String(patch.status || '') : cur.status,
        title: anime.title || '',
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

// ─── 14. Continue Watching Strip (Home Top Banner) ───────────────────────────
const DISMISSED_CW_KEY = 'dismissed-continue-watching';

function getDismissedContinueSet() {
    try {
        const arr = JSON.parse(localStorage.getItem(DISMISSED_CW_KEY) || '[]');
        return new Set(Array.isArray(arr) ? arr : []);
    } catch (_) {
        return new Set();
    }
}

export function dismissContinueWatchingItem(animeUrl) {
    if (!animeUrl) return;
    const set = getDismissedContinueSet();
    set.add(animeUrl);
    localStorage.setItem(DISMISSED_CW_KEY, JSON.stringify(Array.from(set).slice(-50)));
    renderContinueWatchingStrip();
}

export function unDismissContinueWatchingItem(animeUrl) {
    if (!animeUrl) return;
    const set = getDismissedContinueSet();
    if (set.delete(animeUrl)) {
        localStorage.setItem(DISMISSED_CW_KEY, JSON.stringify(Array.from(set)));
    }
}

export function renderContinueWatchingStrip() {
    const section = document.getElementById('continue-watching-section');
    const strip = document.getElementById('continue-watching-strip');
    if (!section || !strip) return;

    const dismissed = getDismissedContinueSet();
    const progressEntries = Object.entries(episodeProgress || {})
        .filter(([, p]) => p && Number(p.percent) >= 1 && Number(p.percent) < 92)
        .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));

    const cards = [];
    const seenAnimeUrls = new Set();

    // Match partial progress to history items
    for (const [epUrl, prog] of progressEntries) {
        const parsed = parseWatchedEpisodeUrl(epUrl);
        if (!parsed) continue;
        const matchedAnime = history.find((h) => {
            if (!h?.url) return false;
            const hSlug = normalizeSlugToken(h.url.split('/').filter(Boolean).pop());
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

    // Fill remaining slots with recent history animes
    for (const h of history) {
        if (cards.length >= 8) break;
        if (!h?.url || seenAnimeUrls.has(h.url) || dismissed.has(h.url)) continue;
        seenAnimeUrls.add(h.url);
        cards.push({
            anime: h,
            epNum: null,
            epUrl: null,
            percent: 0,
            timeLabel: 'Continuar serie'
        });
    }

    if (cards.length === 0) {
        section.style.display = 'none';
        strip.innerHTML = '';
        return;
    }

    section.style.display = 'block';
    strip.innerHTML = cards.map((c) => {
        const safeUrl = (c.anime.url || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const safeTitle = (c.anime.title || '').replace(/"/g, '&quot;');
        const epBadge = c.epNum ? `Ep. ${c.epNum}` : 'Reciente';
        return `
            <div class="cw-card" onclick="window.showAnimeInfo('${safeUrl}')">
                <button class="cw-dismiss-btn" onclick="event.stopPropagation(); window.dismissContinueWatching('${safeUrl}')" title="Quitar de Continuar Viendo">×</button>
                <div class="cw-thumb">
                    <img src="${c.anime.image}" alt="${safeTitle}" loading="lazy" onerror="this.src='https://placehold.co/320x180?text=Anime'">
                    <div class="cw-play-badge">▶</div>
                    <span class="cw-ep-pill">${epBadge}</span>
                    ${c.percent > 0 ? `<div class="cw-progress-bar"><div class="cw-progress-fill" style="width:${c.percent}%"></div></div>` : ''}
                </div>
                <div class="cw-info">
                    <h4 title="${safeTitle}">${c.anime.title}</h4>
                    <span class="cw-meta">${c.timeLabel}${c.percent > 0 ? ` • ${c.percent}%` : ''}</span>
                </div>
            </div>
        `;
    }).join('');
}

window.dismissContinueWatching = (url) => dismissContinueWatchingItem(url);

// ─── 15. Openings & Endings (OP / ED) Renderer ──────────────────────────────
export async function renderAnimeThemesSection(malId, animeTitle, containerEl) {
    if (!containerEl || !malId || !window.api?.getAnimeThemes) return;
    try {
        const res = await window.api.getAnimeThemes(malId);
        if (!containerEl.isConnected) return;
        const openings = res?.openings || [];
        const endings = res?.endings || [];
        if (openings.length === 0 && endings.length === 0) {
            containerEl.innerHTML = '';
            return;
        }

        const ytIconSvg = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z"/></svg>`;

        const buildItemHtml = (item, kind) => {
            const q = encodeURIComponent(`${animeTitle} ${kind} ${item.title} ${item.artist || ''}`.trim());
            const ytUrl = `https://www.youtube.com/results?search_query=${q}`;
            const safeYt = ytUrl.replace(/'/g, "\\'");
            const isOp = kind === 'OP';
            const cleanTitle = (item.title || '').replace(/"/g, '&quot;');
            return `
                <div class="theme-song-row ${isOp ? 'row-op' : 'row-ed'}">
                    <div class="theme-kind-badge ${isOp ? 'kind-op' : 'kind-ed'}">
                        <span class="theme-kind-lbl">${kind}</span>
                        <span class="theme-kind-num">${item.index}</span>
                    </div>
                    <div class="theme-song-text">
                        <strong title="${cleanTitle}">${item.title}</strong>
                        <div class="theme-song-meta">
                            ${item.artist ? `<span class="theme-artist">${item.artist}</span>` : ''}
                            ${item.eps ? `<span class="theme-eps-pill">${item.eps}</span>` : ''}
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
                        ${openings.length > 0 ? `<span class="themes-count-pill pill-op">${openings.length} OP</span>` : ''}
                        ${endings.length > 0 ? `<span class="themes-count-pill pill-ed">${endings.length} ED</span>` : ''}
                    </div>
                </div>
                <div class="themes-columns ${openings.length === 0 || endings.length === 0 ? 'single-col' : ''}">
                    ${openings.length > 0 ? `
                        <div class="themes-col">
                            <div class="themes-col-header"><span class="col-dot dot-op"></span>Openings</div>
                            <div class="themes-col-list">${openings.slice(0, 8).map((o) => buildItemHtml(o, 'OP')).join('')}</div>
                        </div>
                    ` : ''}
                    ${endings.length > 0 ? `
                        <div class="themes-col">
                            <div class="themes-col-header"><span class="col-dot dot-ed"></span>Endings</div>
                            <div class="themes-col-list">${endings.slice(0, 8).map((e) => buildItemHtml(e, 'ED')).join('')}</div>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    } catch (_) {
        if (containerEl.isConnected) containerEl.innerHTML = '';
    }
}

window.openExternalUrl = (url) => {
    if (window.api?.openExternalUrl) {
        window.api.openExternalUrl(url);
    } else {
        window.open(url, '_blank');
    }
};

// ─── 16. External Player Helper (VLC / MPV) ─────────────────────────────────
export function getExternalPlayerConfig() {
    return {
        preferred: localStorage.getItem('external-player-pref') || 'auto',
        customPath: localStorage.getItem('external-player-path') || ''
    };
}

export async function openInExternalPlayer({ target, title = '', referer = '' } = {}) {
    if (!target) {
        showToast('No hay archivo o enlace directo para abrir externamente.', 'warning');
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
            showToast(`▶ Abriendo en ${res.player}...`, 'success');
        } else {
            showToast(res?.error || 'No se pudo abrir el reproductor externo.', 'error');
        }
    } catch (e) {
        showToast('Error al abrir reproductor externo: ' + e.message, 'error');
    }
}

// ─── 17. Episode Metadata Preferences ───────────────────────────────────────
export function isFillerGuideEnabled() {
    return localStorage.getItem('show-filler-guide') !== 'false';
}

export function isEpisodeTitlesEnabled() {
    return localStorage.getItem('show-episode-titles') !== 'false';
}

// ─── 18. Rewatch Mode (Preserve Lifetime Stats) ─────────────────────────────
const REWATCH_KEY = 'anime-rewatch-counts';
const REWATCH_HIST_EPS_KEY = 'historical-rewatch-episodes';

function loadRewatchMap() {
    try { return JSON.parse(localStorage.getItem(REWATCH_KEY) || '{}'); } catch (_) { return {}; }
}

function rewatchKey(anime) {
    if (!anime) return '';
    return anime.url || `t:${(anime.title || '').toLowerCase().trim()}`;
}

export function getRewatchCount(anime) {
    if (!anime) return 0;
    const map = loadRewatchMap();
    const byUrl = anime.url ? map[anime.url] : null;
    const byTitle = anime.title ? map[`t:${anime.title.toLowerCase().trim()}`] : null;
    return Number((byUrl || byTitle)?.count) || 0;
}

export function getHistoricalRewatchEpisodes() {
    return parseInt(localStorage.getItem(REWATCH_HIST_EPS_KEY) || '0', 10) || 0;
}

export function recordAnimeRewatch(anime, completedEpCount = 0) {
    const key = rewatchKey(anime);
    if (!key) return 0;
    const map = loadRewatchMap();
    const nextCount = getRewatchCount(anime) + 1;
    const entry = { count: nextCount, lastRewatchAt: Date.now(), title: anime.title || '' };
    map[key] = entry;
    if (anime.title) map[`t:${anime.title.toLowerCase().trim()}`] = entry;
    localStorage.setItem(REWATCH_KEY, JSON.stringify(map));

    if (completedEpCount > 0) {
        const prevHist = getHistoricalRewatchEpisodes();
        localStorage.setItem(REWATCH_HIST_EPS_KEY, String(prevHist + completedEpCount));
    }
    return nextCount;
}

// ─── 19. Clickable Animation Studio Catalog Modal ───────────────────────────
let studioModalState = { id: null, name: '', page: 1, hasNextPage: false, loading: false };

export function initStudioCatalogModal() {
    const modal = document.getElementById('studio-catalog-modal');
    const closeBtn = document.getElementById('close-studio-modal');
    const loadMoreBtn = document.getElementById('studio-load-more-btn');
    if (!modal) return;

    const closeModal = () => {
        modal.style.display = 'none';
        modal.classList.remove('modal-open');
    };

    if (closeBtn) closeBtn.onclick = closeModal;
    window.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.style.display === 'block') closeModal();
    });

    if (loadMoreBtn) {
        loadMoreBtn.onclick = () => {
            if (studioModalState.hasNextPage && !studioModalState.loading) {
                loadStudioPage(studioModalState.page + 1, true);
            }
        };
    }

    window.pickStudioAnimeResult = (title, malId) => {
        closeModal();
        if (typeof window.searchAndPlayAnimeMAL === 'function') {
            window.searchAndPlayAnimeMAL(title, malId);
        }
    };
}

async function loadStudioPage(page = 1, append = false) {
    const grid = document.getElementById('studio-catalog-grid');
    const loadMoreWrap = document.getElementById('studio-load-more-wrap');
    const subEl = document.getElementById('studio-modal-subtitle');
    if (!grid || !studioModalState.id) return;

    studioModalState.loading = true;
    if (!append) {
        grid.innerHTML = `<div class="scene-loading-state" style="grid-column:1/-1;"><div class="spinner" style="width:32px;height:32px;border-width:3px;"></div><span>Cargando animes de ${studioModalState.name}…</span></div>`;
    }
    if (loadMoreWrap) loadMoreWrap.style.display = 'none';

    try {
        const res = await MAL.getStudioAnime(studioModalState.id, page);
        studioModalState.page = page;
        studioModalState.hasNextPage = res.hasNextPage;
        const items = res.data || [];

        if (!append) grid.innerHTML = '';
        if (items.length === 0 && !append) {
            grid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No se encontraron animes para este estudio.</p>';
            return;
        }

        const cardsHtml = items.map((item) => {
            const title = item.title || 'Sin título';
            const safeTitle = title.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
            const attrTitle = title.replace(/"/g, '&quot;');
            const img = item.images?.jpg?.large_image_url || item.images?.jpg?.image_url || 'https://placehold.co/300x420?text=Anime';
            const score = item.score && item.score !== 'N/A' ? `★ ${item.score}` : '';
            return `
                <div class="studio-anime-card" onclick="window.pickStudioAnimeResult('${safeTitle}', ${item.mal_id})">
                    <div class="studio-anime-thumb">
                        <img src="${img}" alt="${attrTitle}" loading="lazy" onerror="this.src='https://placehold.co/300x420?text=Anime'">
                        ${score ? `<span class="studio-score-pill">${score}</span>` : ''}
                    </div>
                    <div class="studio-anime-info">
                        <h4 title="${attrTitle}">${title}</h4>
                        <span>${item.type || 'TV'}${item.year ? ` • ${item.year}` : ''}${item.episodes && item.episodes !== '?' ? ` • ${item.episodes} eps` : ''}</span>
                    </div>
                </div>
            `;
        }).join('');

        grid.insertAdjacentHTML('beforeend', cardsHtml);
        if (subEl) subEl.textContent = `Mejores animes producidos por ${res.name || studioModalState.name}`;
        if (loadMoreWrap) loadMoreWrap.style.display = res.hasNextPage ? 'flex' : 'none';
    } catch (e) {
        if (!append) grid.innerHTML = `<p class="no-results" style="grid-column:1/-1;color:#f87171;">Error al cargar catálogo: ${e.message}</p>`;
    } finally {
        studioModalState.loading = false;
    }
}

export function openStudioCatalogModal(studioId, studioName) {
    const modal = document.getElementById('studio-catalog-modal');
    const titleEl = document.getElementById('studio-modal-title');
    if (!modal || !studioId) return;
    studioModalState = { id: studioId, name: studioName || 'Estudio', page: 1, hasNextPage: false, loading: false };
    if (titleEl) titleEl.textContent = `🎬 ${studioName || 'Estudio de Animación'}`;
    modal.style.display = 'block';
    modal.classList.add('modal-open');
    loadStudioPage(1, false);
}

window.openStudioCatalog = (id, name) => openStudioCatalogModal(id, name);


// ─── 20. Shareable Collections / Recommendations by Code ─────────────────────
function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64ToUtf8(b64) {
    const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
    const pad = norm.length % 4 ? '='.repeat(4 - (norm.length % 4)) : '';
    const bin = atob(norm + pad);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}

export function encodeCollectionShareCode({ name, emoji = '⭐', items = [] }) {
    const compact = {
        v: 1,
        n: String(name || 'Recomendados').slice(0, 60),
        e: String(emoji || '⭐').slice(0, 4),
        i: (Array.isArray(items) ? items : [])
            .filter((x) => x && x.title && x.url)
            .slice(0, 80)
            .map((x) => [
                String(x.title || ''),
                String(x.url || ''),
                String(x.image || ''),
                String(x.type || 'Anime'),
                String(x.source || '')
            ])
    };
    return 'A1V-LIST:' + utf8ToBase64(JSON.stringify(compact));
}

export function decodeCollectionShareCode(rawCode) {
    const trimmed = String(rawCode || '').trim();
    const match = trimmed.match(/A1V-LIST:([A-Za-z0-9\-_=]+)/);
    if (!match) {
        throw new Error('Código inválido. Debe empezar con "A1V-LIST:".');
    }
    const parsed = JSON.parse(base64ToUtf8(match[1]));
    if (!parsed || !Array.isArray(parsed.i) || parsed.i.length === 0) {
        throw new Error('El código no contiene animes válidos.');
    }
    const items = parsed.i
        .filter((row) => Array.isArray(row) && row[0] && row[1])
        .map((row) => ({
            title: String(row[0]),
            url: String(row[1]),
            image: String(row[2] || ''),
            type: String(row[3] || 'Anime'),
            source: String(row[4] || '')
        }));
    if (items.length === 0) {
        throw new Error('No se encontraron animes en la lista compartida.');
    }
    return {
        name: String(parsed.n || 'Lista Compartida').slice(0, 60),
        emoji: String(parsed.e || '🤝').slice(0, 4),
        items
    };
}

export function importSharedCollectionCode(rawCode) {
    const decoded = decodeCollectionShareCode(rawCode);
    const list = getCollections();
    const col = {
        id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: decoded.name,
        emoji: decoded.emoji || '🤝',
        items: decoded.items
    };
    list.push(col);
    localStorage.setItem('anime-collections', JSON.stringify(list));
    return col;
}

// ─── 21. Automatic Offline Mode Detector ─────────────────────────────────────
export function initOfflineModeDetector() {
    const banner = document.getElementById('offline-status-banner');
    const goDlBtn = document.getElementById('offline-go-downloads-btn');
    if (!banner) return;

    if (goDlBtn) {
        goDlBtn.onclick = () => {
            if (typeof window.switchView === 'function') window.switchView('downloads');
        };
    }

    const updateState = (isOnline, announce = true) => {
        document.body.classList.toggle('is-offline', !isOnline);
        banner.style.display = isOnline ? 'none' : 'flex';
        if (!isOnline) {
            if (announce) showToast('📡 Sin conexión — Modo Offline activo', 'warning');
        } else if (announce) {
            showToast('🟢 Conexión a internet restaurada', 'success');
        }
    };

    window.addEventListener('offline', () => updateState(false, true));
    window.addEventListener('online', () => updateState(true, true));

    if (!navigator.onLine) {
        updateState(false, false);
        setTimeout(() => {
            if (!navigator.onLine && typeof window.switchView === 'function') {
                window.switchView('downloads');
            }
        }, 500);
    }
}

// ─── 22. Local Profiles on the Same PC ───────────────────────────────────────
const PROFILES_KEY = 'a1v-profiles';
const ACTIVE_PROFILE_KEY = 'a1v-active-profile';

const PROFILE_SCOPED_KEYS = [
    'anime-favorites',
    'anime-history',
    'watched-episodes',
    'episode-progress',
    'anime-collections',
    'anime-notes',
    'local-anime-ratings',
    'recent-searches',
    'app-theme',
    'active-watch-days',
    'active-watch-activity',
    'anime-genres-cache',
    'anime-rewatch-counts',
    'historical-rewatch-episodes',
    'fav-known-episodes',
    'dismissed-continue-watching',
    'preferred-variant',
    'preferred-stream-variant',
    'mal-auth'
];

export function getProfiles() {
    try {
        const parsed = JSON.parse(localStorage.getItem(PROFILES_KEY) || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (_) {}
    const initial = [{ id: 'default', name: 'Principal', avatar: '😎', createdAt: Date.now() }];
    localStorage.setItem(PROFILES_KEY, JSON.stringify(initial));
    localStorage.setItem(ACTIVE_PROFILE_KEY, 'default');
    return initial;
}

function saveProfiles(list) {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(list));
}

export function getActiveProfile() {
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
        if (k && k.startsWith('mal-relation-')) {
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
        if (k && k.startsWith('mal-relation-')) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
}

function restoreProfileData(profileId) {
    clearProfileScopedStorage();
    try {
        const raw = localStorage.getItem(`a1v-profile-data-${profileId}`);
        if (!raw) return;
        const data = JSON.parse(raw);
        if (data && typeof data === 'object') {
            for (const [k, v] of Object.entries(data)) {
                if (typeof v === 'string') localStorage.setItem(k, v);
            }
        }
    } catch (_) {}
}

export function switchLocalProfile(targetId) {
    const list = getProfiles();
    const target = list.find((p) => p.id === targetId);
    if (!target) return;
    const current = getActiveProfile();
    if (current.id === target.id) return;

    snapshotProfileData(current.id);
    restoreProfileData(target.id);
    localStorage.setItem(ACTIVE_PROFILE_KEY, target.id);
    showToast(`Cambiando al perfil "${target.name}"...`, 'info');
    setTimeout(() => window.location.reload(), 350);
}

export function createLocalProfile(name, avatar = '🦊', switchNow = true) {
    const clean = String(name || '').trim().slice(0, 24);
    if (!clean) return null;
    const list = getProfiles();
    const created = {
        id: `prof-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: clean,
        avatar: String(avatar || '🦊').trim().slice(0, 4),
        createdAt: Date.now()
    };
    list.push(created);
    saveProfiles(list);
    if (switchNow) {
        switchLocalProfile(created.id);
    }
    return created;
}

export function deleteLocalProfile(id) {
    const list = getProfiles();
    if (list.length <= 1) {
        showToast('Debes mantener al menos un perfil activo.', 'warning');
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

export function initLocalProfilesModal() {
    const openBtn = document.getElementById('profile-switcher-btn');
    const modal = document.getElementById('profiles-modal');
    const closeBtn = document.getElementById('close-profiles-modal');
    const listEl = document.getElementById('profiles-list');
    const createBtn = document.getElementById('create-profile-btn');
    const nameInput = document.getElementById('new-profile-name');
    const avatarInput = document.getElementById('new-profile-avatar');

    const updateTriggerBadge = () => {
        const active = getActiveProfile();
        if (openBtn) {
            const avatarEl = openBtn.querySelector('.profile-pill-avatar');
            const nameEl = openBtn.querySelector('.profile-pill-name');
            if (avatarEl) avatarEl.textContent = active.avatar || '😎';
            if (nameEl) nameEl.textContent = active.name || 'Principal';
        }
    };

    const renderProfilesList = () => {
        if (!listEl) return;
        const profiles = getProfiles();
        const active = getActiveProfile();

        listEl.innerHTML = profiles.map((p) => {
            const isActive = p.id === active.id;
            return `
                <div class="profile-row-card ${isActive ? 'is-active' : ''}">
                    <div class="profile-row-left" onclick="window.switchLocalProfile('${p.id}')">
                        <span class="profile-row-avatar">${p.avatar || '😎'}</span>
                        <div class="profile-row-info">
                            <strong>${p.name}</strong>
                            <span>${isActive ? 'Perfil activo ahora' : 'Haz clic para cambiar'}</span>
                        </div>
                    </div>
                    <div class="profile-row-actions">
                        ${isActive
                            ? '<span class="profile-active-pill">✓ Activo</span>'
                            : `<button type="button" class="player-pill-btn active" onclick="window.switchLocalProfile('${p.id}')">Usar</button>`
                        }
                        ${profiles.length > 1
                            ? `<button type="button" class="player-pill-btn dl-del-btn" onclick="window.deleteLocalProfileConfirm('${p.id}', this)" title="Eliminar perfil">🗑</button>`
                            : ''
                        }
                    </div>
                </div>
            `;
        }).join('');
    };

    const openModal = () => {
        if (!modal) return;
        renderProfilesList();
        modal.style.display = 'block';
        modal.classList.add('modal-open');
    };

    const closeModal = () => {
        if (!modal) return;
        modal.style.display = 'none';
        modal.classList.remove('modal-open');
    };

    if (openBtn) openBtn.onclick = openModal;
    if (closeBtn) closeBtn.onclick = closeModal;
    window.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal && modal.style.display === 'block') closeModal();
    });

    if (createBtn) {
        createBtn.onclick = () => {
            const name = (nameInput?.value || '').trim();
            const avatar = (avatarInput?.value || '🦊').trim();
            if (!name) {
                showToast('Escribe un nombre para el nuevo perfil.', 'warning');
                return;
            }
            createLocalProfile(name, avatar, true);
        };
    }

    window.switchLocalProfile = (id) => switchLocalProfile(id);
    window.deleteLocalProfileConfirm = (id, btn) => {
        if (!btn.classList.contains('confirming')) {
            btn.classList.add('confirming');
            btn.textContent = '¿Borrar?';
            setTimeout(() => {
                if (btn.isConnected) {
                    btn.classList.remove('confirming');
                    btn.textContent = '🗑';
                }
            }, 3500);
            return;
        }
        if (deleteLocalProfile(id)) {
            showToast('Perfil eliminado', 'info');
            renderProfilesList();
            updateTriggerBadge();
        }
    };

    updateTriggerBadge();
}

// ─── 23. Global Renderer Error Diagnostics Hook ──────────────────────────────
export function initRendererDiagnostics() {
    window.addEventListener('error', (event) => {
        window.api?.diagLog?.({
            level: 'ERROR',
            scope: 'renderer',
            message: `${event.message || 'JS Error'} (${event.filename || ''}:${event.lineno || 0})`
        });
    });
    window.addEventListener('unhandledrejection', (event) => {
        const msg = event.reason?.stack || event.reason?.message || String(event.reason || 'Unhandled rejection');
        window.api?.diagLog?.({
            level: 'ERROR',
            scope: 'renderer-promise',
            message: msg
        });
    });
}
