import { showLoading, scrollToTop } from './modules/utils.js';
import { favorites as animeFavorites, toggleFavorite, isFavorite } from './modules/favorites.js';
import { history as animeHistory, watchedEpisodes, addToHistory, deleteHistoryItem, clearHistory, markEpisodeWatched, toggleEpisodeWatched, markEpisodesWatchedBatch, unmarkEpisodesWatchedBatch, getEpisodeProgress, saveEpisodeProgress, formatPlaybackTime } from './modules/history.js';
import { renderResults, createAnimeCardHtml, renderSkeleton, buildEpisodeDownloadSlot } from './modules/ui.js';
import { startDownload, showToast } from './modules/downloads.js';
import * as MAL from './modules/mal.js';
import {
    initThemes,
    exportUserBackup,
    importUserBackup,
    renderScheduleView,
    renderRelatedAnimeSection,
    triggerSurpriseMe,
    recordActiveDay,
    renderStatsView,
    recordKnownEpisodesForAnime,
    checkFavoritesForNewEpisodes,
    getRecentSearches,
    addRecentSearch,
    removeRecentSearch,
    clearRecentSearches,
    getCollections,
    createCollection,
    deleteCollection,
    toggleAnimeInCollection,
    getAnimeCollectionIds,
    getAnimeNote,
    saveAnimeNote,
    findWatchedDownloadedFiles,
    initSceneSearchModal,
    getLocalAnimeRating,
    setLocalAnimeRating,
    LOCAL_STATUS_META,
    renderContinueWatchingStrip,
    unDismissContinueWatchingItem,
    renderAnimeThemesSection,
    openInExternalPlayer,
    isFillerGuideEnabled,
    isEpisodeTitlesEnabled,
    recordAnimeGenres,
    getRewatchCount,
    recordAnimeRewatch,
    initStudioCatalogModal,
    encodeCollectionShareCode,
    importSharedCollectionCode,
    initOfflineModeDetector,
    initLocalProfilesModal,
    initRendererDiagnostics
} from './modules/features.js';

const searchInput = document.getElementById('search-input');
const searchButton = document.getElementById('search-button');
const providerSelect = document.getElementById('provider-select');
const headerProviderSelect = document.getElementById('header-provider-select');
const homeView = document.getElementById('home-view');
const infoView = document.getElementById('info-view');
const animeDetails = document.getElementById('anime-details');
const playerModal = document.getElementById('player-modal');
const closeModal = document.querySelector('.close-modal');
const videoContainer = document.getElementById('video-container');
const megaSwitch = document.getElementById('mega-switch');
const navItems = document.querySelectorAll('.nav-item');
const historyGrid = document.getElementById('history-grid');
const historyView = document.getElementById('history-view');

const favoritesView = document.getElementById('favorites-view');
const favoritesGrid = document.getElementById('favorites-grid');
const downloadsView = document.getElementById('downloads-view');
const scheduleView = document.getElementById('schedule-view');
const statsView = document.getElementById('stats-view');
const settingsView = document.getElementById('settings-view');
const clearHistoryBtn = document.getElementById('clear-history');
const backButton = document.getElementById('back-button');
const preferredVariantSelect = document.getElementById('settings-preferred-variant');
const preferredStreamSelect = document.getElementById('settings-preferred-stream');
const autoNextSwitch = document.getElementById('auto-next-switch');

// MyAnimeList DOM Elements
const malView = document.getElementById('mal-view');
const malSearchInput = document.getElementById('mal-search-input');
const malSearchBtn = document.getElementById('mal-search-btn');
const malUserBadge = document.getElementById('mal-user-badge');
const malTabs = document.getElementById('mal-tabs');
const malSubfilters = document.getElementById('mal-subfilters');
const malGrid = document.getElementById('mal-grid');
const malLoadMoreWrap = document.getElementById('mal-load-more-wrap');
const malLoadMoreBtn = document.getElementById('mal-load-more-btn');
const malSettingsContent = document.getElementById('mal-settings-content');

let currentAnimeData = null;
let currentAnimeDownloadedEps = [];
let currentAnimeEpisodeMeta = {};
let currentAnimeResolvedMalId = null;
let currentAnimeHasFillers = false;
let episodeFilterQuery = '';
let episodeFilterMode = 'all'; // 'all' | 'unwatched' | 'downloaded' | 'canon'
let episodeSortAsc = true;
let allResults = [];
let currentPage = 1;
const resultsPerPage = 12;

// ─── Initialize saved settings ───────────────────────────────────────────────
const savedProvider = localStorage.getItem('selected-provider') || 'auto';
const initialProvider = savedProvider === 'animeflv' ? 'auto' : savedProvider;
if (initialProvider !== savedProvider) localStorage.setItem('selected-provider', initialProvider);
providerSelect.value = initialProvider;
if (headerProviderSelect) headerProviderSelect.value = initialProvider;
const savedMega = localStorage.getItem('include-mega') === 'true';
megaSwitch.checked = savedMega;
const savedVariant = localStorage.getItem('preferred-variant') || 'SUB';
if (preferredVariantSelect) preferredVariantSelect.value = savedVariant;
const savedStream = localStorage.getItem('preferred-stream-variant') || 'SUB';
if (preferredStreamSelect) preferredStreamSelect.value = savedStream;
const savedAutoNext = localStorage.getItem('auto-next-episode') !== 'false';
if (autoNextSwitch) {
    autoNextSwitch.checked = savedAutoNext;
    autoNextSwitch.onchange = () => localStorage.setItem('auto-next-episode', autoNextSwitch.checked ? 'true' : 'false');
}

const fillerGuideSwitch = document.getElementById('filler-guide-switch');
if (fillerGuideSwitch) {
    fillerGuideSwitch.checked = isFillerGuideEnabled();
    fillerGuideSwitch.onchange = () => {
        localStorage.setItem('show-filler-guide', fillerGuideSwitch.checked ? 'true' : 'false');
        if (!fillerGuideSwitch.checked && episodeFilterMode === 'canon') {
            episodeFilterMode = 'all';
        }
        showToast(fillerGuideSwitch.checked ? 'Detector de relleno activado' : 'Detector de relleno desactivado', 'info');
    };
}

const episodeTitlesSwitch = document.getElementById('episode-titles-switch');
if (episodeTitlesSwitch) {
    episodeTitlesSwitch.checked = isEpisodeTitlesEnabled();
    episodeTitlesSwitch.onchange = () => {
        localStorage.setItem('show-episode-titles', episodeTitlesSwitch.checked ? 'true' : 'false');
        showToast(episodeTitlesSwitch.checked ? 'Títulos oficiales activados' : 'Títulos oficiales desactivados', 'info');
    };
}

const externalPlayerSelect = document.getElementById('external-player-select');
const externalPlayerCustomRow = document.getElementById('external-player-custom-row');
const externalPlayerPathInput = document.getElementById('external-player-path');
const chooseExternalPlayerBtn = document.getElementById('choose-external-player-btn');

function syncExternalPlayerSettingsUi() {
    if (!externalPlayerSelect) return;
    const pref = localStorage.getItem('external-player-pref') || 'auto';
    const customPath = localStorage.getItem('external-player-path') || '';
    externalPlayerSelect.value = pref;
    if (externalPlayerPathInput) externalPlayerPathInput.value = customPath;
    if (externalPlayerCustomRow) {
        externalPlayerCustomRow.style.display = pref === 'custom' ? 'flex' : 'none';
    }
}

async function refreshExternalPlayerDetection() {
    const statusEl = document.getElementById('external-player-status');
    syncExternalPlayerSettingsUi();
    if (!statusEl || !window.api?.detectExternalPlayers) return;
    try {
        const res = await window.api.detectExternalPlayers();
        const found = [];
        if (res?.mpv) found.push('MPV ✓');
        if (res?.vlc) found.push('VLC ✓');
        statusEl.textContent = found.length > 0
            ? `Detectado: ${found.join(' • ')}`
            : 'No se detectó VLC ni MPV (puedes elegir un .exe manual)';
    } catch (_) {
        statusEl.textContent = 'Configura VLC o MPV para abrir episodios externos';
    }
}

if (externalPlayerSelect) {
    externalPlayerSelect.onchange = () => {
        localStorage.setItem('external-player-pref', externalPlayerSelect.value);
        syncExternalPlayerSettingsUi();
    };
}
if (chooseExternalPlayerBtn) {
    chooseExternalPlayerBtn.onclick = async () => {
        const res = await window.api.chooseExternalPlayer();
        if (!res?.canceled && res?.filePath) {
            localStorage.setItem('external-player-path', res.filePath);
            localStorage.setItem('external-player-pref', 'custom');
            syncExternalPlayerSettingsUi();
            showToast('Reproductor externo guardado', 'success');
        }
    };
}
syncExternalPlayerSettingsUi();

megaSwitch.onchange = () => localStorage.setItem('include-mega', megaSwitch.checked);
if (preferredVariantSelect) {
    preferredVariantSelect.onchange = () => localStorage.setItem('preferred-variant', preferredVariantSelect.value);
}
if (preferredStreamSelect) {
    preferredStreamSelect.onchange = () => localStorage.setItem('preferred-stream-variant', preferredStreamSelect.value);
}

function syncProviderSelection(newProvider, triggerSearchIfActive = false) {
    localStorage.setItem('selected-provider', newProvider);
    if (providerSelect) providerSelect.value = newProvider;
    if (headerProviderSelect) headerProviderSelect.value = newProvider;
    const srView = document.getElementById('search-results-view');
    if (triggerSearchIfActive && srView && srView.classList.contains('active') && searchInput.value.trim()) {
        performSearch(searchInput.value.trim());
    } else if (homeView.classList.contains('active')) {
        renderHomeDashboard();
    }
}

providerSelect.onchange = () => syncProviderSelection(providerSelect.value, false);
if (headerProviderSelect) {
    headerProviderSelect.onchange = () => {
        syncProviderSelection(headerProviderSelect.value, true);
        showToast(`Proveedor cambiado a ${headerProviderSelect.options[headerProviderSelect.selectedIndex].text}`, 'info');
    };
}

// ─── Load downloads dir dynamically into settings ────────────────────────────
async function loadDownloadsDir() {
    const input = document.getElementById('downloads-dir-input');
    if (!input) return;
    try {
        const dir = await window.api.getDownloadsDir();
        input.value = dir;
    } catch (e) {
        console.error('Error getting downloads dir:', e);
    }
}

// ─── Settings: choose downloads folder ───────────────────────────────────────
const chooseDirBtn = document.getElementById('choose-dir-btn');
if (chooseDirBtn) {
    chooseDirBtn.onclick = async () => {
        try {
            const newDir = await window.api.chooseDownloadsDir();
            if (newDir) {
                const input = document.getElementById('downloads-dir-input');
                if (input) input.value = newDir;
                showToast(`Carpeta de descargas actualizada`, 'success');
            }
        } catch (e) {
            showToast('Error al elegir carpeta', 'error');
        }
    };
}

// ─── In-memory caches & navigation state for instant UI ──────────────────────
const searchCache = new Map();       // key: provider:query -> { data, ts }
const animeInfoCache = new Map();    // key: url -> { data, ts }
const episodeLinksCache = new Map(); // key: url:mega -> { data, ts }
const CACHE_TTL_SEARCH = 3 * 60 * 1000;
const CACHE_TTL_INFO = 5 * 60 * 1000;
const CACHE_TTL_EPISODE = 10 * 60 * 1000;
let latestSearchSeq = 0;
let activeViewName = 'home';
let previousViewName = 'home';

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

// ─── Collapsible Sidebar ──────────────────────────────────────────────────────
const appSidebar = document.getElementById('app-sidebar');
const sidebarToggleBtn = document.getElementById('sidebar-toggle-btn');

function setSidebarCollapsed(collapsed) {
    if (!appSidebar) return;
    appSidebar.classList.toggle('collapsed', collapsed);
    localStorage.setItem('sidebar-collapsed', collapsed ? 'true' : 'false');
    if (sidebarToggleBtn) {
        sidebarToggleBtn.title = collapsed ? 'Expandir barra lateral (Ctrl+B)' : 'Contraer barra lateral (Ctrl+B)';
    }
}

if (localStorage.getItem('sidebar-collapsed') === 'true') {
    setSidebarCollapsed(true);
}
if (sidebarToggleBtn) {
    sidebarToggleBtn.onclick = (e) => {
        e.stopPropagation();
        setSidebarCollapsed(!appSidebar.classList.contains('collapsed'));
    };
}

// ─── Recent Search History Dropdown ──────────────────────────────────────────
const searchHistoryDropdown = document.getElementById('search-history-dropdown');

function hideSearchHistoryDropdown() {
    if (searchHistoryDropdown) searchHistoryDropdown.style.display = 'none';
}

function renderSearchHistoryDropdown() {
    if (!searchHistoryDropdown) return;
    const items = getRecentSearches();
    if (items.length === 0) {
        searchHistoryDropdown.style.display = 'none';
        return;
    }

    searchHistoryDropdown.innerHTML = `
        <div class="search-hist-head">
            <span>Búsquedas recientes</span>
            <button id="clear-recent-searches-btn" class="search-hist-clear">Limpiar</button>
        </div>
        <div class="search-hist-chips">
            ${items.map((q) => {
                const safeQ = q.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                const attrQ = q.replace(/"/g, '&quot;');
                return `
                    <div class="search-hist-chip" onclick="window.runRecentSearch('${safeQ}')">
                        <span>🕒 ${attrQ}</span>
                        <button class="search-hist-del" onclick="event.stopPropagation(); window.deleteRecentSearchItem('${safeQ}')" title="Quitar">&times;</button>
                    </div>
                `;
            }).join('')}
        </div>
    `;
    const clearBtn = document.getElementById('clear-recent-searches-btn');
    if (clearBtn) {
        clearBtn.onclick = (e) => {
            e.stopPropagation();
            clearRecentSearches();
            hideSearchHistoryDropdown();
        };
    }
    searchHistoryDropdown.style.display = 'block';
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

searchInput.addEventListener('focus', () => {
    renderSearchHistoryDropdown();
});

document.addEventListener('click', (e) => {
    if (searchHistoryDropdown && !searchInput.contains(e.target) && !searchHistoryDropdown.contains(e.target)) {
        hideSearchHistoryDropdown();
    }
});

// ─── Search input dropdown behavior (search only on Enter or button click) ───
let searchDebounceTimer = null;
searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounceTimer);
    const query = searchInput.value.trim();
    if (!query) {
        renderSearchHistoryDropdown();
    } else {
        hideSearchHistoryDropdown();
    }
});

// ─── Search ───────────────────────────────────────────────────────────────────
async function performSearch(customQuery = null, filterLetter = null) {
    const query = customQuery !== null ? customQuery : searchInput.value.trim();
    if (!query && filterLetter === null) return;

    hideSearchHistoryDropdown();
    if (query && !filterLetter) addRecentSearch(query);

    const seq = ++latestSearchSeq;
    const providerKey = providerSelect.value;
    const cacheKey = `${providerKey}:${(filterLetter ? '' : query).toLowerCase()}`;
    const cachedResponse = getCachedValue(searchCache, cacheKey, CACHE_TTL_SEARCH);

    if (!cachedResponse) showLoading(true);

    try {
        const response = cachedResponse || await window.api.searchAnime(filterLetter ? '' : query, providerKey);
        if (seq !== latestSearchSeq) return; // stale search, ignore

        if (!cachedResponse) {
            setCachedValue(searchCache, cacheKey, response);
        }

        let results = response.data.results || [];
        
        if (filterLetter) {
            const letter = filterLetter.toLowerCase();
            results = results.filter(a => {
                const title = a.title.toLowerCase().trim().replace(/^["'\[\(]+/, '');
                return filterLetter === '#' ? /^[0-9\W_]/.test(title) : title.startsWith(letter);
            });
        } else if (query && results.length > 1) {
            const scored = results.map((item) => ({
                item,
                score: scoreTitleMatch(query, item.title, item.type)
            }));
            scored.sort((a, b) => b.score - a.score);
            const topScore = scored[0]?.score || 0;
            const filtered = topScore >= 0.45
                ? scored.filter((s) => s.score >= 0.24)
                : scored;
            results = (filtered.length > 0 ? filtered : scored).map((s) => s.item);
        }

        allResults = results;
        currentPage = 1;

        if (response.fallbackFrom && response.providerId) {
            syncProviderSelection(response.providerId, false);
            showToast(`${response.fallbackFrom} no está disponible; cambiado automáticamente a ${response.source || response.providerId}.`, 'info');
        }
        
        // Show results inside dedicated results view
        switchView('search-results');
        const searchGrid = document.getElementById('search-results-grid');
        const searchTitle = document.getElementById('search-results-title');
        const searchCount = document.getElementById('search-results-count');
        if (searchTitle) searchTitle.textContent = query || 'Catálogo';
        if (searchCount) searchCount.textContent = `${allResults.length} resultado${allResults.length === 1 ? '' : 's'}${response.source ? ` • ${response.source}` : ''}`;

        document.querySelectorAll('#search-provider-pills .provider-chip').forEach(chip => {
            chip.classList.toggle('active', chip.dataset.prov === response.providerId);
            chip.onclick = () => {
                syncProviderSelection(chip.dataset.prov, false);
                performSearch(query);
            };
        });

        renderResults(allResults, searchGrid, currentPage, resultsPerPage, 'search-page-info');
        updateSearchPagination();
        scrollToTop();
    } catch (error) {
        if (seq !== latestSearchSeq) return;
        console.error('Search error:', error);
        showToast('Error al buscar: ' + error.message, 'error');
    } finally {
        if (seq === latestSearchSeq) showLoading(false);
    }
}


function updateSearchPagination() {
    const totalPages = Math.ceil(allResults.length / resultsPerPage);
    const searchPrev = document.getElementById('search-prev');
    const searchNext = document.getElementById('search-next');
    if (searchPrev) searchPrev.disabled = currentPage === 1;
    if (searchNext) searchNext.disabled = currentPage === totalPages;
    const paginationEl = document.querySelector('#search-results-view .pagination-controls');
    if (paginationEl) paginationEl.style.display = allResults.length > resultsPerPage ? 'flex' : 'none';
}

// ─── Anime Info ───────────────────────────────────────────────────────────────
async function showAnimeInfo(url) {
    if (!url) return;
    let normalizedUrl = url.startsWith('//') ? 'https:' + url : url;
    if (!normalizedUrl.startsWith('http')) {
        const domains = { animeav1: 'https://animeav1.com', animeflv: 'https://www3.animeflv.net', tioanime: 'https://tioanime.com', jkanime: 'https://jkanime.net', monoschinos: 'https://monoschinos.st' };
        normalizedUrl = (domains[providerSelect.value] || '') + (url.startsWith('/') ? '' : '/') + url;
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
        showToast('Error al cargar el anime: ' + error.message, 'error');
    } finally {
        showLoading(false);
    }
}

// ─── Delete local episode with confirmation ───────────────────────────────────
let deleteTimers = {};
window.deleteLocalEpisode = async (epNum, btnElement) => {
    if (btnElement.classList.contains('confirming')) {
        clearTimeout(deleteTimers[epNum]);
        if (!currentAnimeData) return;
        const cleanUrl = currentAnimeData.url.replace(/\/$/, "");
        const slug = cleanUrl.split('/').pop();
        const success = await window.api.deleteDownloadedFile({ slug, title: currentAnimeData.title, epNum });
        if (success) {
            displayAnimeDetails(currentAnimeData, { preserveScroll: true });
        } else {
            showToast('Error al borrar. El archivo puede estar en uso.', 'error');
        }
    } else {
        btnElement.classList.add('confirming');
        const originalHtml = btnElement.innerHTML;
        btnElement.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>`;
        btnElement.style.background = 'rgba(255,68,68,0.2)';
        
        deleteTimers[epNum] = setTimeout(() => {
            btnElement.classList.remove('confirming');
            btnElement.innerHTML = originalHtml;
            btnElement.style.background = '';
        }, 3000);
    }
};

// ─── Display Anime Details ────────────────────────────────────────────────────
function renderEpisodesGrid(anime, downloadedEps) {
    const listEl = document.getElementById('episodes-list-container');
    if (!listEl || !anime) return;

    const nextEpIdx = anime.episodes.findIndex(ep => !watchedEpisodes.includes(ep.url));
    const nextEpUrl = nextEpIdx !== -1 ? anime.episodes[nextEpIdx].url : null;
    const activeDownloads = window.activeDownloads || {};

    let eps = [...anime.episodes];
    if (!episodeSortAsc) eps.reverse();

    if (episodeFilterMode === 'unwatched') {
        eps = eps.filter(ep => !watchedEpisodes.includes(ep.url));
    } else if (episodeFilterMode === 'downloaded') {
        eps = eps.filter(ep => downloadedEps.some(d => parseInt(d) === parseInt(ep.number)));
    } else if (episodeFilterMode === 'canon' && isFillerGuideEnabled()) {
        eps = eps.filter(ep => {
            const meta = currentAnimeEpisodeMeta[parseInt(ep.number, 10)];
            return !(meta && (meta.isFiller || meta.isRecap));
        });
    }

    if (episodeFilterQuery.trim()) {
        const q = episodeFilterQuery.trim().toLowerCase();
        eps = eps.filter(ep => {
            const metaTitle = currentAnimeEpisodeMeta[parseInt(ep.number, 10)]?.title || '';
            return String(ep.number).includes(q)
                || (ep.title || '').toLowerCase().includes(q)
                || metaTitle.toLowerCase().includes(q);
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
        const isDownloaded = !downloadState && downloadedEps.some(d => parseInt(d) === thisEpNum);
        const isNext = ep.url === nextEpUrl;
        const key = `${anime.title}-${thisEpNum}`;
        const safeUrl = (ep.url || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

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

        let fillerBadgeHtml = '';
        let fillerClass = '';
        if (showFiller && meta) {
            if (meta.isFiller) {
                fillerBadgeHtml = `<span class="ep-filler-badge is-filler" title="Episodio de relleno (${meta.fillerType || 'Filler'})">Relleno</span>`;
                fillerClass = 'ep-is-filler';
            } else if (meta.isRecap) {
                fillerBadgeHtml = `<span class="ep-filler-badge is-recap" title="Episodio recopilatorio">Recap</span>`;
                fillerClass = 'ep-is-filler';
            } else if (meta.isMixed) {
                fillerBadgeHtml = `<span class="ep-filler-badge is-mixed" title="Canon mixto con relleno">Mixto</span>`;
            }
        }

        const officialTitle = showTitles && meta?.title ? meta.title : '';
        const safeMetaTitleAttr = officialTitle.replace(/"/g, '&quot;');

        return `
        <div class="episode-item ep-card-v2 ${isEpWatched ? 'watched' : ''} ${epProg ? 'in-progress' : ''} ${isDownloaded ? 'downloaded' : ''} ${isNext ? 'next-ep' : ''} ${fillerClass}" data-ep-key="${key.replace(/"/g, '&quot;')}">
            <button class="ep-check-btn ${isEpWatched ? 'checked' : ''}" onclick="window.toggleEpWatched('${safeUrl}')" title="${isEpWatched ? 'Marcar como no visto' : 'Marcar como visto'}">
                ${isEpWatched ? '✓' : '○'}
            </button>
            <button class="episode-play-btn" onclick="window.playEpisode('${safeUrl}', ${ep.number})" ${safeMetaTitleAttr ? `title="Episodio ${ep.number}: ${safeMetaTitleAttr}"` : ''}>
                <span class="ep-title-row">Episodio ${ep.number}${isDownloaded && epProg ? ' <span class="ep-local-dot" title="Descargado">●</span>' : ''}${fillerBadgeHtml}</span>
                ${officialTitle ? `<span class="ep-official-title">${officialTitle}</span>` : ''}
                ${statusHtml}
            </button>
            ${buildEpisodeDownloadSlot(ep, anime.title, isDownloaded, downloadState || null)}
            ${epProg ? `<div class="ep-mini-progress"><div class="ep-mini-progress-fill" style="width:${epProg.percent}%"></div></div>` : ''}
        </div>
        `;
    }).join('');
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
    const fromInput = document.getElementById('batch-from-ep');
    const toInput = document.getElementById('batch-to-ep');
    const fromNum = parseInt(fromInput?.value, 10) || 1;
    const toNum = parseInt(toInput?.value, 10) || fromNum;
    const low = Math.min(fromNum, toNum);
    const high = Math.max(fromNum, toNum);

    const targets = currentAnimeData.episodes.filter(ep => {
        const n = parseInt(ep.number, 10);
        return n >= low && n <= high && !currentAnimeDownloadedEps.some(d => parseInt(d) === n);
    });

    if (targets.length === 0) {
        showToast('No hay episodios nuevos para descargar en ese rango.', 'warning');
        return;
    }

    if (targets.length > 25) {
        showToast(`Límite de 25 episodios por lote (seleccionaste ${targets.length}). Reduce el rango.`, 'warning');
        return;
    }

    showToast(`Iniciando descarga de ${targets.length} episodios (${low}–${high})...`, 'info');
    for (let i = 0; i < targets.length; i++) {
        const ep = targets[i];
        startDownload(ep.url, currentAnimeData.title, ep.number, currentAnimeData, megaSwitch.checked);
        if (i < targets.length - 1) {
            await new Promise(r => setTimeout(r, 800));
        }
    }
};

window.applyMarkWatchedUpTo = () => {
    if (!currentAnimeData || !Array.isArray(currentAnimeData.episodes)) return;
    const input = document.getElementById('mark-upto-ep-input');
    const targetNum = parseInt(input?.value, 10);
    if (!Number.isFinite(targetNum) || targetNum < 1) {
        showToast('Ingresa un número de episodio válido.', 'warning');
        return;
    }

    const toMark = currentAnimeData.episodes
        .filter((ep) => parseInt(ep.number, 10) <= targetNum)
        .map((ep) => ep.url);

    if (toMark.length === 0) {
        showToast('No hay episodios en ese rango.', 'warning');
        return;
    }

    markEpisodesWatchedBatch(toMark, () => {
        showToast(`Marcados ${toMark.length} episodios como vistos (hasta Ep. ${targetNum})`, 'success');
        autoUpdateMALProgress(currentAnimeData, targetNum);
        displayAnimeDetails(currentAnimeData, { preserveScroll: true });
    });
};

window.clearWatchedForCurrentAnime = () => {
    if (!currentAnimeData || !Array.isArray(currentAnimeData.episodes)) return;
    const allUrls = currentAnimeData.episodes.map((ep) => ep.url);
    unmarkEpisodesWatchedBatch(allUrls, () => {
        showToast('Episodios desmarcados como no vistos', 'info');
        displayAnimeDetails(currentAnimeData, { preserveScroll: true });
    });
};

function refreshCurrentAnimeProgressInPlace() {
    const anime = currentAnimeData;
    if (!anime || !Array.isArray(anime.episodes) || !infoView?.classList.contains('active')) return;

    const mainWrapper = document.querySelector('.main-wrapper');
    const savedScrollTop = mainWrapper ? mainWrapper.scrollTop : 0;

    renderEpisodesGrid(anime, currentAnimeDownloadedEps);

    const totalEps = anime.episodes.length;
    const watchedCount = anime.episodes.filter(ep => watchedEpisodes.includes(ep.url)).length;
    const progressPct = totalEps > 0 ? Math.round((watchedCount / totalEps) * 100) : 0;
    const nextEpIdx = anime.episodes.findIndex(ep => !watchedEpisodes.includes(ep.url));
    const primaryEp = nextEpIdx !== -1 ? anime.episodes[nextEpIdx] : anime.episodes[0];
    const primaryEpProg = primaryEp && !watchedEpisodes.includes(primaryEp.url) ? getEpisodeProgress(primaryEp.url) : null;

    const progressMetaSpan = animeDetails.querySelector('.details-progress-meta span:last-child');
    if (progressMetaSpan) {
        progressMetaSpan.textContent = `${watchedCount} / ${totalEps} vistos (${progressPct}%)`;
    }
    const progressFill = animeDetails.querySelector('.details-progress-fill');
    if (progressFill) {
        progressFill.style.width = `${progressPct}%`;
    }

    const playCta = animeDetails.querySelector('.details-play-cta');
    if (playCta && primaryEp) {
        const labelSpan = playCta.querySelector('span');
        if (labelSpan) {
            labelSpan.textContent = primaryEpProg
                ? `Reanudar Ep. ${primaryEp.number} (${formatPlaybackTime(primaryEpProg.currentTime)})`
                : (watchedCount > 0 && nextEpIdx !== -1 ? `Continuar Ep. ${primaryEp.number}` : `Ver Episodio ${primaryEp.number}`);
        }
        playCta.onclick = () => playEpisode(primaryEp.url, primaryEp.number);
    }

    if (mainWrapper) {
        mainWrapper.scrollTop = savedScrollTop;
    }
}

async function displayAnimeDetails(anime, { preserveScroll = false } = {}) {
    const mainWrapper = document.querySelector('.main-wrapper');
    const savedScrollTop = preserveScroll && mainWrapper ? mainWrapper.scrollTop : 0;
    const isSameAnime = currentAnimeData && currentAnimeData.url === anime.url;
    if (!isSameAnime) {
        episodeFilterQuery = '';
        episodeFilterMode = 'all';
        episodeSortAsc = true;
    }

    currentAnimeData = anime;
    showLoading(true);
    if (!preserveScroll || !infoView.classList.contains('active')) {
        switchView('info');
    }
    
    // Detect downloaded episodes
    let downloadedEps = [];
    try {
        const cleanUrl = anime.url.replace(/\/$/, "");
        const slug = cleanUrl.split('/').pop();
        downloadedEps = await window.api.listAnimeDownloadedFiles({ slug, title: anime.title });
    } catch (e) {
        console.error('Error checking downloads:', e);
    }
    currentAnimeDownloadedEps = downloadedEps;
    currentAnimeEpisodeMeta = {};
    currentAnimeHasFillers = false;
    currentAnimeResolvedMalId = anime.malId || localStorage.getItem(`mal-relation-${(anime.title || '').toLowerCase().trim()}`) || null;
    if (episodeFilterMode === 'canon' && !isFillerGuideEnabled()) {
        episodeFilterMode = 'all';
    }
    if (Array.isArray(anime.genres) && anime.genres.length > 0) {
        recordAnimeGenres(anime, anime.genres.map(g => (typeof g === 'string' ? g : g.name)));
    }
    const localRate = getLocalAnimeRating(anime);
    const rewatchCount = getRewatchCount(anime);

    // Find next unwatched episode
    const nextEpIdx = anime.episodes.findIndex(ep => !watchedEpisodes.includes(ep.url));
    const totalEps = anime.episodes.length;
    const watchedCount = anime.episodes.filter(ep => watchedEpisodes.includes(ep.url)).length;
    const safeTitleForJs = (anime.title || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

    const genresHtml = Array.isArray(anime.genres) && anime.genres.length > 0
        ? `<div class="genre-chips">${anime.genres.map(g => `<span class="genre-chip">${typeof g === 'string' ? g : g.name}</span>`).join('')}</div>`
        : '';

    const otherProviders = [
        { id: 'animeav1', name: 'AnimeAV1' },
        { id: 'tioanime', name: 'TioAnime' },
        { id: 'jkanime', name: 'JKAnime' },
        { id: 'monoschinos', name: 'MonosChinos' },
        { id: 'animeflv', name: 'AnimeFLV' }
    ];

    const isFav = isFavorite(anime.url);
    const backdropUrl = anime.backdrop || anime.image || '';
    const primaryEp = nextEpIdx !== -1 ? anime.episodes[nextEpIdx] : anime.episodes[0];
    const primaryEpProg = primaryEp && !watchedEpisodes.includes(primaryEp.url) ? getEpisodeProgress(primaryEp.url) : null;
    const progressPct = totalEps > 0 ? Math.round((watchedCount / totalEps) * 100) : 0;

    animeDetails.innerHTML = `
        <div class="details-hero-card">
            ${backdropUrl ? `<div class="details-hero-bg" style="background-image:url('${backdropUrl.replace(/'/g, "\\'")}')"></div>` : ''}
            <div class="details-hero-scrim"></div>
            <div class="details-hero-content">
                <div class="details-poster-col">
                    <div class="details-poster-wrap">
                        <img src="${anime.image}" alt="${anime.title.replace(/"/g, '&quot;')}" loading="lazy" onerror="this.src='https://placehold.co/400x600?text=Sin+Imagen'">
                        <button class="fav-btn ${isFav ? 'active' : ''}" onclick="window.toggleFavorite()" title="${isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'}">
                            <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
                        </button>
                    </div>
                </div>
                <div class="details-info-col">
                    <h2 class="details-title">${anime.title}</h2>
                    <div class="meta-tags">
                        <span class="tag">${anime.type || 'Anime'}</span>
                        ${anime.status ? `<span class="tag tag-status">${anime.status}</span>` : ''}
                        ${anime.year ? `<span class="tag">${anime.year}</span>` : ''}
                        ${anime.score ? `<span class="tag tag-score">★ ${anime.score}</span>` : ''}
                        ${anime.source ? `<span class="tag tag-source">${anime.source}</span>` : ''}
                        <span class="tag">${totalEps} episodios</span>
                        ${rewatchCount > 0 ? `<span class="tag tag-rewatch" title="Veces reiniciado para volver a ver">🔁 Visto ${rewatchCount + 1} veces</span>` : ''}
                        <span id="details-studio-chips" class="details-studio-chips"></span>
                    </div>
                    ${genresHtml}
                    <p class="description details-synopsis">${anime.description || anime.synopsis || 'Sin descripción disponible.'}</p>

                    <div class="details-primary-actions">
                        ${primaryEp ? `
                        <button class="btn-primary details-play-cta" onclick="window.playEpisode('${primaryEp.url}', ${primaryEp.number})">
                            <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>
                            <span>${primaryEpProg ? `Reanudar Ep. ${primaryEp.number} (${formatPlaybackTime(primaryEpProg.currentTime)})` : (watchedCount > 0 && nextEpIdx !== -1 ? `Continuar Ep. ${primaryEp.number}` : `Ver Episodio ${primaryEp.number}`)}</span>
                        </button>` : ''}
                        <button class="btn-secondary details-fav-cta ${isFav ? 'is-fav' : ''}" onclick="window.toggleFavorite()">
                            ${isFav ? '♥ En Favoritos' : '♡ Agregar a Favoritos'}
                        </button>
                        <button id="details-collections-toggle" class="btn-secondary details-mal-link-cta" title="Agregar a listas personalizadas">
                            📁 Listas
                        </button>
                        ${watchedCount > 0 ? `
                        <button id="details-rewatch-btn" class="btn-secondary details-mal-link-cta" title="Reiniciar episodios para volver a ver sin perder tus estadísticas">
                            🔁 Rewatch
                        </button>` : ''}
                        <button class="btn-secondary details-mal-link-cta" onclick="window.openAnimeOnMAL('${safeTitleForJs}', ${anime.malId || 'null'})" title="Abrir ficha en MyAnimeList">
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
                    </div>` : ''}

                    <div class="anime-extra-actions">
                        <div class="provider-switch-group">
                            <span class="extra-label">Cambiar de sitio:</span>
                            ${otherProviders.filter(p => p.id !== 'animeflv').map(p => `<button class="mini-action-btn" onclick="window.searchAnimeInProvider('${p.id}', '${safeTitleForJs}')">${p.name}</button>`).join('')}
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
                        <option value="" ${!localRate.status ? 'selected' : ''}>Sin estado</option>
                        <option value="watching" ${localRate.status === 'watching' ? 'selected' : ''}>▶ Viendo</option>
                        <option value="completed" ${localRate.status === 'completed' ? 'selected' : ''}>✓ Terminado</option>
                        <option value="on_hold" ${localRate.status === 'on_hold' ? 'selected' : ''}>⏸ Pausado</option>
                        <option value="plan_to_watch" ${localRate.status === 'plan_to_watch' ? 'selected' : ''}>📌 Por ver</option>
                        <option value="dropped" ${localRate.status === 'dropped' ? 'selected' : ''}>✕ Abandonado</option>
                    </select>
                </div>
                <div class="local-score-picker" id="local-score-picker">
                    ${Array.from({ length: 10 }, (_, idx) => {
                        const n = idx + 1;
                        return `<button class="local-score-btn ${localRate.rating === n ? 'active' : ''}" data-score="${n}" title="Calificar ${n}/10">${n}</button>`;
                    }).join('')}
                    ${localRate.rating > 0 ? `<button class="local-score-clear" id="local-score-clear" title="Quitar nota">&times;</button>` : ''}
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
                <h3>Episodios <span style="font-size:0.9rem;font-weight:400;color:var(--text-muted);">(${totalEps}${downloadedEps.length ? ` • ${downloadedEps.length} desc.` : ''})</span></h3>
                <div class="episodes-toolbar">
                    <input type="text" id="ep-search-input" class="ep-search-input" placeholder="Buscar ep o título..." value="${episodeFilterQuery}">
                    <button class="ep-filter-btn ${episodeFilterMode === 'all' ? 'active' : ''}" data-filter="all">Todos</button>
                    <button class="ep-filter-btn ${episodeFilterMode === 'unwatched' ? 'active' : ''}" data-filter="unwatched">No vistos</button>
                    <button class="ep-filter-btn ${episodeFilterMode === 'downloaded' ? 'active' : ''}" data-filter="downloaded">Descargados</button>
                    <button id="ep-canon-filter-btn" class="ep-filter-btn ${episodeFilterMode === 'canon' ? 'active' : ''}" data-filter="canon" style="display:none;" title="Ocultar episodios de relleno y recap">⚡ Solo Canon</button>
                    <button id="ep-sort-btn" class="ep-filter-btn" title="Cambiar orden">${episodeSortAsc ? '↑ Asc' : '↓ Desc'}</button>
                    <button id="toggle-mark-upto-btn" class="ep-filter-btn" title="Marcar vistos hasta un episodio">✓ Hasta Ep.</button>
                    <button id="toggle-batch-dl-btn" class="ep-filter-btn" title="Descargar varios episodios">⬇ Lote</button>
                </div>
            </div>

            <div id="mark-upto-panel" class="batch-dl-panel" style="display:none;">
                <span>Marcar como vistos del Ep. 1 al</span>
                <input type="number" id="mark-upto-ep-input" min="1" max="${totalEps || 9999}" value="${Math.min(totalEps || 1, Math.max(1, watchedCount + 1))}">
                <button class="scard-outline-btn mal-card-btn-primary" style="padding:6px 14px;font-size:0.82rem;" onclick="window.applyMarkWatchedUpTo()">Aplicar</button>
                ${watchedCount > 0 ? `<button class="ep-filter-btn dl-del-btn" style="margin-left:auto;" onclick="window.clearWatchedForCurrentAnime()">Desmarcar todos</button>` : ''}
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

    // Wire episode toolbar controls
    const epSearchEl = document.getElementById('ep-search-input');
    if (epSearchEl) {
        epSearchEl.oninput = () => {
            episodeFilterQuery = epSearchEl.value;
            renderEpisodesGrid(anime, currentAnimeDownloadedEps);
        };
    }
    animeDetails.querySelectorAll('.ep-filter-btn[data-filter]').forEach(btn => {
        btn.onclick = () => {
            episodeFilterMode = btn.dataset.filter;
            animeDetails.querySelectorAll('.ep-filter-btn[data-filter]').forEach(b => b.classList.toggle('active', b === btn));
            renderEpisodesGrid(anime, currentAnimeDownloadedEps);
        };
    });
    const sortBtn = document.getElementById('ep-sort-btn');
    if (sortBtn) {
        sortBtn.onclick = () => {
            episodeSortAsc = !episodeSortAsc;
            sortBtn.textContent = episodeSortAsc ? '↑ Asc' : '↓ Desc';
            renderEpisodesGrid(anime, currentAnimeDownloadedEps);
        };
    }
    const toggleMarkUpToBtn = document.getElementById('toggle-mark-upto-btn');
    const markUpToPanel = document.getElementById('mark-upto-panel');
    if (toggleMarkUpToBtn && markUpToPanel) {
        toggleMarkUpToBtn.onclick = () => {
            const visible = markUpToPanel.style.display !== 'none';
            markUpToPanel.style.display = visible ? 'none' : 'flex';
            toggleMarkUpToBtn.classList.toggle('active', !visible);
            if (!visible) document.getElementById('mark-upto-ep-input')?.focus();
        };
    }

    const toggleBatchBtn = document.getElementById('toggle-batch-dl-btn');
    const batchPanel = document.getElementById('batch-dl-panel');
    if (toggleBatchBtn && batchPanel) {
        toggleBatchBtn.onclick = () => {
            const visible = batchPanel.style.display !== 'none';
            batchPanel.style.display = visible ? 'none' : 'flex';
            toggleBatchBtn.classList.toggle('active', !visible);
        };
    }

    // Record known episode count (clears new-episode alert badge for this anime)
    if (anime.url && Array.isArray(anime.episodes)) {
        recordKnownEpisodesForAnime(anime.url, anime.episodes.length);
    }

    // Render MyAnimeList Sync Panel
    const syncContainer = document.getElementById('mal-sync-panel-container');
    if (syncContainer) {
        renderMALSyncPanel(anime, syncContainer);
    }

    // Wire Local Rating & Status controls
    const localStatusSelect = document.getElementById('local-status-select');
    const localScorePicker = document.getElementById('local-score-picker');
    const refreshLocalRatingButtons = (ratingVal) => {
        if (!localScorePicker) return;
        localScorePicker.querySelectorAll('.local-score-btn').forEach((b) => {
            b.classList.toggle('active', Number(b.dataset.score) === ratingVal);
        });
        let clearBtn = document.getElementById('local-score-clear');
        if (ratingVal > 0 && !clearBtn) {
            clearBtn = document.createElement('button');
            clearBtn.id = 'local-score-clear';
            clearBtn.className = 'local-score-clear';
            clearBtn.title = 'Quitar nota';
            clearBtn.innerHTML = '&times;';
            clearBtn.onclick = () => {
                setLocalAnimeRating(anime, { rating: 0 });
                refreshLocalRatingButtons(0);
                showToast('Nota local borrada', 'info');
            };
            localScorePicker.appendChild(clearBtn);
        } else if (ratingVal === 0 && clearBtn) {
            clearBtn.remove();
        }
    };
    if (localStatusSelect) {
        localStatusSelect.onchange = () => {
            const next = setLocalAnimeRating(anime, { status: localStatusSelect.value });
            const lbl = next.status ? LOCAL_STATUS_META[next.status]?.label : 'Sin estado';
            showToast(`Estado local: ${lbl}`, 'success');
        };
    }
    if (localScorePicker) {
        localScorePicker.querySelectorAll('.local-score-btn').forEach((btn) => {
            btn.onclick = () => {
                const score = Number(btn.dataset.score);
                const cur = getLocalAnimeRating(anime);
                const nextScore = cur.rating === score ? 0 : score;
                setLocalAnimeRating(anime, { rating: nextScore });
                refreshLocalRatingButtons(nextScore);
                showToast(nextScore > 0 ? `Calificación local: ★ ${nextScore}/10` : 'Nota local borrada', 'success');
            };
        });
        const existingClear = document.getElementById('local-score-clear');
        if (existingClear) {
            existingClear.onclick = () => {
                setLocalAnimeRating(anime, { rating: 0 });
                refreshLocalRatingButtons(0);
                showToast('Nota local borrada', 'info');
            };
        }
    }

    // Render Related Seasons, Similar Anime, OP/ED Themes, Official Episode Titles & Filler Guide asynchronously
    const relatedContainer = document.getElementById('related-anime-container');
    const themesContainer = document.getElementById('anime-themes-container');
    const expectedAnimeUrl = anime.url;

    (async () => {
        const bundle = await renderRelatedAnimeSection(anime, relatedContainer);
        if (!currentAnimeData || currentAnimeData.url !== expectedAnimeUrl) return;

        const resolvedMalId = bundle?.malId || currentAnimeResolvedMalId;
        if (resolvedMalId) {
            currentAnimeResolvedMalId = resolvedMalId;
            currentAnimeData.resolvedMalId = resolvedMalId;
        }

        // Inject clickable Animation Studio chips into meta tags
        const studioChipsEl = document.getElementById('details-studio-chips');
        if (studioChipsEl && Array.isArray(bundle?.studios) && bundle.studios.length > 0) {
            studioChipsEl.innerHTML = bundle.studios.map((s) => {
                const safeName = (s.name || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                const attrName = (s.name || '').replace(/"/g, '&quot;');
                return `<button type="button" class="tag tag-studio" onclick="window.openStudioCatalog(${s.id}, '${safeName}')" title="Ver los mejores animes de ${attrName}">🎬 ${s.name}</button>`;
            }).join('');
        }

        // Apply instant streaming episode titles from AniList
        if (isEpisodeTitlesEnabled() && bundle?.streamingTitles) {
            let changed = false;
            for (const [epNumStr, titleStr] of Object.entries(bundle.streamingTitles)) {
                const num = parseInt(epNumStr, 10);
                if (Number.isFinite(num) && titleStr && !currentAnimeEpisodeMeta[num]?.title) {
                    currentAnimeEpisodeMeta[num] = { ...(currentAnimeEpisodeMeta[num] || {}), title: titleStr };
                    changed = true;
                }
            }
            if (changed) renderEpisodesGrid(anime, currentAnimeDownloadedEps);
        }

        const tasks = [];

        // 1. Openings & Endings (OP / ED)
        if (resolvedMalId && themesContainer) {
            tasks.push(renderAnimeThemesSection(resolvedMalId, anime.title, themesContainer));
        }

        // 2. Official Episode Titles (AniZip — Spanish/English)
        if (isEpisodeTitlesEnabled() && resolvedMalId) {
            tasks.push(
                MAL.getEpisodeTitlesFromAniZip(resolvedMalId).then((azMap) => {
                    if (!currentAnimeData || currentAnimeData.url !== expectedAnimeUrl) return;
                    let changed = false;
                    for (const [epNumStr, info] of Object.entries(azMap || {})) {
                        const num = parseInt(epNumStr, 10);
                        if (Number.isFinite(num) && info?.title) {
                            currentAnimeEpisodeMeta[num] = {
                                ...(currentAnimeEpisodeMeta[num] || {}),
                                title: info.title
                            };
                            changed = true;
                        }
                    }
                    if (changed) renderEpisodesGrid(anime, currentAnimeDownloadedEps);
                }).catch(() => {})
            );
        }

        // 3. Filler / Canon Detection (AnimeFillerList — optional via Settings)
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
                            title: prev.title || info.title || '',
                            isFiller: Boolean(info.isFiller),
                            isMixed: Boolean(info.isMixed),
                            isRecap: Boolean(info.isRecap),
                            fillerType: info.type || ''
                        };
                        changed = true;
                        if (info.isFiller || info.isRecap) visibleFillers++;
                    }

                    currentAnimeHasFillers = visibleFillers > 0;
                    const canonBtn = document.getElementById('ep-canon-filter-btn');
                    if (canonBtn && currentAnimeHasFillers && isFillerGuideEnabled()) {
                        canonBtn.style.display = 'inline-flex';
                        canonBtn.textContent = `⚡ Solo Canon (-${visibleFillers})`;
                    }
                    if (changed) renderEpisodesGrid(anime, currentAnimeDownloadedEps);
                }).catch(() => {})
            );
        }

        await Promise.allSettled(tasks);
    })();

    // Wire Personal Notes auto-save
    const noteArea = document.getElementById('anime-note-textarea');
    const noteStatus = document.getElementById('anime-note-status');
    if (noteArea) {
        noteArea.value = getAnimeNote(anime);
        let noteSaveTimer = null;
        noteArea.oninput = () => {
            if (noteStatus) noteStatus.textContent = 'Guardando...';
            clearTimeout(noteSaveTimer);
            noteSaveTimer = setTimeout(() => {
                saveAnimeNote(anime, noteArea.value);
                if (noteStatus) {
                    noteStatus.textContent = 'Guardado ✓';
                    setTimeout(() => { if (noteStatus.isConnected) noteStatus.textContent = ''; }, 2000);
                }
            }, 350);
        };
    }

    // Wire Rewatch Mode button (2-click confirm, preserves lifetime stats)
    const rewatchBtn = document.getElementById('details-rewatch-btn');
    if (rewatchBtn) {
        let rewatchTimer = null;
        rewatchBtn.onclick = () => {
            if (!rewatchBtn.classList.contains('confirming')) {
                rewatchBtn.classList.add('confirming');
                rewatchBtn.textContent = '¿Reiniciar episodios?';
                clearTimeout(rewatchTimer);
                rewatchTimer = setTimeout(() => {
                    if (rewatchBtn.isConnected) {
                        rewatchBtn.classList.remove('confirming');
                        rewatchBtn.textContent = '🔁 Rewatch';
                    }
                }, 4000);
                return;
            }
            clearTimeout(rewatchTimer);
            const watchedUrls = (anime.episodes || [])
                .filter((ep) => watchedEpisodes.includes(ep.url))
                .map((ep) => ep.url);
            const nextCount = recordAnimeRewatch(anime, watchedUrls.length);
            if (getLocalAnimeRating(anime).status === 'completed') {
                setLocalAnimeRating(anime, { status: 'watching' });
            }
            unmarkEpisodesWatchedBatch(watchedUrls, () => {
                displayAnimeDetails(anime);
            });
            showToast(`🔁 Rewatch #${nextCount} iniciado (tus horas y episodios totales se conservan)`, 'success');
        };
    }

    // Wire Collections Picker inside Details
    const colToggleBtn = document.getElementById('details-collections-toggle');
    const colPickerEl = document.getElementById('details-collections-picker');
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
            return `<button class="ep-filter-btn ${checked ? 'active' : ''}" data-pick-col="${c.id}">${checked ? '✓ ' : '+ '}${c.emoji} ${c.name}</button>`;
        }).join('');
        colPickerEl.querySelectorAll('[data-pick-col]').forEach((btn) => {
            btn.onclick = () => {
                const added = toggleAnimeInCollection(btn.dataset.pickCol, anime);
                renderDetailsCollectionPicker();
                showToast(added ? 'Agregado a la colección' : 'Quitado de la colección', 'info');
            };
        });
    };
    if (colToggleBtn && colPickerEl) {
        colToggleBtn.onclick = () => {
            const open = colPickerEl.style.display !== 'none';
            colPickerEl.style.display = open ? 'none' : 'flex';
            if (!open) renderDetailsCollectionPicker();
        };
    }

    showLoading(false);
    if (preserveScroll && mainWrapper) {
        requestAnimationFrame(() => {
            mainWrapper.scrollTop = savedScrollTop;
        });
    }
}

// ─── Play Episode ─────────────────────────────────────────────────────────────
const playerEpisodeTitle = document.getElementById('player-episode-title');
const playerVariantButtons = document.getElementById('player-variant-buttons');
const playerServerButtons = document.getElementById('player-server-buttons');
const playerPrevEpBtn = document.getElementById('player-prev-ep');
const playerNextEpBtn = document.getElementById('player-next-ep');
const playerReloadBtn = document.getElementById('player-reload-btn');
const playerExternalBtn = document.getElementById('player-external-btn');
const playerMarkWatchedBtn = document.getElementById('player-mark-watched-btn');
const playerRewind10Btn = document.getElementById('player-rewind-10-btn');
const playerForward10Btn = document.getElementById('player-forward-10-btn');
const playerSkipIntroBtn = document.getElementById('player-skip-intro-btn');
const playerSpeedSelect = document.getElementById('player-speed-select');
const playerAniSkipOverlay = document.getElementById('player-aniskip-overlay');
const playerAniSkipBtn = document.getElementById('player-aniskip-btn');
const playerAniSkipDismiss = document.getElementById('player-aniskip-dismiss');
const playerNextOverlay = document.getElementById('player-next-overlay');
const playerNextLabel = document.getElementById('player-next-label');
const playerNextCountdown = document.getElementById('player-next-countdown');
const playerNextBarFill = document.getElementById('player-next-bar-fill');
const playerNextNowBtn = document.getElementById('player-next-now-btn');
const playerNextCancelBtn = document.getElementById('player-next-cancel-btn');

let currentActiveServer = null;
let currentExternalTarget = null;
let currentPlayingEpUrl = null;
let currentPlayingEpNum = null;
let progressTrackerTimer = null;
let progressTrackerState = null;
let nextEpOverlayTimer = null;
let nextEpDismissedForUrl = null;
let currentAniSkipIntervals = [];
let aniSkipDismissedTypes = new Set();
let activeAniSkipInterval = null;

function setExternalPlayerTarget(targetObj) {
    currentExternalTarget = targetObj || null;
    if (playerExternalBtn) {
        playerExternalBtn.style.display = currentExternalTarget ? 'inline-flex' : 'none';
    }
}

if (playerExternalBtn) {
    playerExternalBtn.onclick = () => {
        if (!currentExternalTarget) return;
        const vid = videoContainer.querySelector('video');
        if (vid && !vid.paused) vid.pause();
        openInExternalPlayer(currentExternalTarget);
    };
}

let lastFsOverlaySignature = '';

function syncIframeFullscreenOverlay(resetDismissed = false) {
    if (!window.api?.syncFullscreenOverlay) return;
    if (videoContainer.querySelector('video')) return;

    const skipActive = Boolean(activeAniSkipInterval && playerAniSkipOverlay && playerAniSkipOverlay.style.display !== 'none');
    const nextActive = Boolean(playerNextOverlay && playerNextOverlay.style.display !== 'none');
    const payload = {
        resetDismissed: Boolean(resetDismissed),
        skipActive,
        skipLabel: activeAniSkipInterval?.label || '',
        skipEndTime: activeAniSkipInterval?.endTime || 0,
        skipType: activeAniSkipInterval?.skipType || '',
        nextActive,
        nextLabel: playerNextLabel?.textContent || ''
    };
    const sig = JSON.stringify(payload);
    if (!resetDismissed && sig === lastFsOverlaySignature) return;
    lastFsOverlaySignature = sig;
    window.api.syncFullscreenOverlay(payload).catch(() => {});
}

function hideAniSkipOverlay() {
    activeAniSkipInterval = null;
    if (playerAniSkipOverlay) playerAniSkipOverlay.style.display = 'none';
    syncIframeFullscreenOverlay(false);
}

async function seekPlayerAbsolute(targetSec, label = '') {
    const sec = Math.max(0, Number(targetSec) || 0);
    const video = videoContainer.querySelector('video');
    if (video && Number.isFinite(video.duration) && video.duration > 10) {
        const clamped = Math.min(video.duration - 2, sec);
        video.currentTime = clamped;
        if (label) showToast(`⏭ ${label} → ${formatPlaybackTime(clamped)}`, 'info');
        return true;
    }
    try {
        const ok = await window.api.seekPlayerTo(sec);
        if (ok && label) showToast(`⏭ ${label} → ${formatPlaybackTime(sec)}`, 'info');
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
    const hit = currentAniSkipIntervals.find((iv) =>
        !aniSkipDismissedTypes.has(iv.skipType)
        && currentTime >= iv.startTime
        && currentTime < (iv.endTime - 1)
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
    playerAniSkipOverlay.style.display = 'flex';
    syncIframeFullscreenOverlay(false);
}

async function loadAniSkipForEpisode(epNum) {
    currentAniSkipIntervals = [];
    aniSkipDismissedTypes = new Set();
    lastFsOverlaySignature = '';
    hideAniSkipOverlay();
    syncIframeFullscreenOverlay(true);

    const parsedEp = parseInt(epNum, 10);
    if (!Number.isFinite(parsedEp) || parsedEp <= 0) return;

    let malId = currentAnimeResolvedMalId
        || currentAnimeData?.resolvedMalId
        || currentAnimeData?.malId
        || (currentAnimeData?.title ? localStorage.getItem(`mal-relation-${currentAnimeData.title.toLowerCase().trim()}`) : null);

    if (!malId && currentAnimeData?.title) {
        try {
            const res = await MAL.searchAnimeJikan(currentAnimeData.title, 1);
            malId = res?.data?.[0]?.mal_id || null;
            if (malId) {
                currentAnimeResolvedMalId = malId;
                currentAnimeData.resolvedMalId = malId;
            }
        } catch (_) {}
    }

    if (!malId) return;
    const expectedEp = parsedEp;
    try {
        const intervals = await MAL.getAniSkipTimes(malId, expectedEp);
        if (parseInt(currentPlayingEpNum, 10) !== expectedEp) return;
        currentAniSkipIntervals = intervals;
    } catch (_) {}
}

function hideNextEpisodeOverlay() {
    if (nextEpOverlayTimer) {
        clearInterval(nextEpOverlayTimer);
        nextEpOverlayTimer = null;
    }
    if (playerNextOverlay) playerNextOverlay.style.display = 'none';
    syncIframeFullscreenOverlay(false);
}

function getNextEpisodeForUrl(epUrl) {
    if (!currentAnimeData || !Array.isArray(currentAnimeData.episodes) || !epUrl) return null;
    const idx = currentAnimeData.episodes.findIndex((ep) => ep.url === epUrl);
    if (idx === -1 || idx >= currentAnimeData.episodes.length - 1) return null;
    return currentAnimeData.episodes[idx + 1];
}

function maybeShowNextEpisodeOverlay(epUrl, currentTime, duration) {
    const autoEnabled = localStorage.getItem('auto-next-episode') !== 'false';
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
    if (playerNextBarFill) playerNextBarFill.style.width = '100%';
    playerNextOverlay.style.display = 'flex';
    syncIframeFullscreenOverlay(false);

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
        if (playerNextBarFill) playerNextBarFill.style.width = `${Math.max(0, (secondsLeft / 8) * 100)}%`;
        if (secondsLeft <= 0) {
            hideNextEpisodeOverlay();
            playEpisode(nextEp.url, nextEp.number);
        }
    }, 1000);
}

async function skipPlayerBy(seconds = 10) {
    const signLabel = seconds >= 0 ? `+${seconds}s` : `${seconds}s`;
    const video = videoContainer.querySelector('video');
    if (video && Number.isFinite(video.duration) && video.duration > 30) {
        const target = Math.max(0, Math.min(video.duration - 2, video.currentTime + seconds));
        video.currentTime = target;
        showToast(`${seconds >= 0 ? '⏩' : '⏪'} ${signLabel} → ${formatPlaybackTime(target)}`, 'info');
        return;
    }
    try {
        const prog = await window.api.getPlayerProgress();
        if (prog && prog.duration > 30) {
            const target = Math.max(0, Math.min(prog.duration - 2, prog.currentTime + seconds));
            const ok = await window.api.seekPlayerTo(target);
            if (ok) {
                showToast(`${seconds >= 0 ? '⏩' : '⏪'} ${signLabel} → ${formatPlaybackTime(target)}`, 'info');
                return;
            }
        }
        showToast('Inicia la reproducción primero para mover el tiempo.', 'warning');
    } catch (_) {}
}

async function applyPlaybackSpeed(rate) {
    const numRate = Number(rate) || 1;
    const video = videoContainer.querySelector('video');
    if (video) {
        video.playbackRate = numRate;
        return;
    }
    try {
        await window.api.setPlayerPlaybackRate(numRate);
    } catch (_) {}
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
        showToast(`Velocidad: ${rate}x`, 'info');
    };
}

function isEpisodeComplete(currentTime, duration) {
    if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 30) return false;
    const ratio = currentTime / duration;
    const remaining = duration - currentTime;
    return ratio >= 0.80 || remaining <= 120;
}

function updatePlayerWatchedButton(epUrl) {
    if (!playerMarkWatchedBtn) return;
    if (!epUrl) {
        playerMarkWatchedBtn.style.display = 'none';
        return;
    }
    const isWatched = watchedEpisodes.includes(epUrl);
    playerMarkWatchedBtn.style.display = 'inline-flex';
    playerMarkWatchedBtn.classList.toggle('active', isWatched);
    playerMarkWatchedBtn.textContent = isWatched ? '✓ Visto' : '○ Visto';
    playerMarkWatchedBtn.title = isWatched ? 'Marcar como no visto' : 'Marcar como visto';
    playerMarkWatchedBtn.onclick = () => {
        toggleEpisodeWatched(epUrl, () => {
            updatePlayerWatchedButton(epUrl);
            if (watchedEpisodes.includes(epUrl) && currentAnimeData && currentPlayingEpNum !== null) {
                autoUpdateMALProgress(currentAnimeData, currentPlayingEpNum);
            }
            if (currentAnimeData && infoView.classList.contains('active')) {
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
    const shouldResume = Boolean(saved && saved.currentTime > 5 && (saved.duration - saved.currentTime) > 15);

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

            // Sync actions & dismissals triggered inside fullscreen iframe overlay
            if (Array.isArray(prog.dismissedSkips)) {
                prog.dismissedSkips.forEach((t) => aniSkipDismissedTypes.add(t));
            }
            if (prog.requestedAction === 'next') {
                const nextEp = getNextEpisodeForUrl(epUrl);
                if (nextEp) {
                    hideNextEpisodeOverlay();
                    playEpisode(nextEp.url, nextEp.number);
                    return;
                }
            } else if (prog.requestedAction === 'cancel-next') {
                nextEpDismissedForUrl = epUrl;
                hideNextEpisodeOverlay();
            }

            if (!state.hasResumed && state.resumeTarget > 5) {
                state.seekAttempts += 1;
                const ok = await window.api.seekPlayerTo(state.resumeTarget);
                if (ok) {
                    state.hasResumed = true;
                    showToast(`Reanudando desde ${formatPlaybackTime(state.resumeTarget)}`, 'info');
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
                                if (infoView.classList.contains('active')) {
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
            // Ignore transient frame errors while iframe loads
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
    const hasPrev = Boolean(playerPrevEpBtn && playerPrevEpBtn.style.display !== 'none');
    const hasNext = Boolean(playerNextEpBtn && playerNextEpBtn.style.display !== 'none');
    window.api.updateTaskbarState({ active: true, hasPrev, hasNext, isPaused });
}

if (window.api?.onTaskbarAction) {
    window.api.onTaskbarAction(async (action) => {
        if (!playerModal || playerModal.style.display !== 'block') return;
        if (action === 'prev' && playerPrevEpBtn && playerPrevEpBtn.style.display !== 'none') {
            playerPrevEpBtn.click();
        } else if (action === 'next' && playerNextEpBtn && playerNextEpBtn.style.display !== 'none') {
            playerNextEpBtn.click();
        } else if (action === 'toggle') {
            const vid = videoContainer.querySelector('video');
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
        playerPrevEpBtn.style.display = 'none';
        playerNextEpBtn.style.display = 'none';
        syncWindowsTaskbarControls(true, false);
        return;
    }

    const idx = currentAnimeData.episodes.findIndex(ep => ep.url === epUrl);
    if (idx === -1) {
        playerPrevEpBtn.style.display = 'none';
        playerNextEpBtn.style.display = 'none';
        syncWindowsTaskbarControls(true, false);
        return;
    }

    const prevEp = idx > 0 ? currentAnimeData.episodes[idx - 1] : null;
    const nextEp = idx < currentAnimeData.episodes.length - 1 ? currentAnimeData.episodes[idx + 1] : null;

    if (prevEp) {
        playerPrevEpBtn.style.display = 'inline-flex';
        playerPrevEpBtn.title = `Episodio ${prevEp.number}`;
        playerPrevEpBtn.onclick = () => playEpisode(prevEp.url, prevEp.number);
    } else {
        playerPrevEpBtn.style.display = 'none';
    }

    if (nextEp) {
        playerNextEpBtn.style.display = 'inline-flex';
        playerNextEpBtn.title = `Episodio ${nextEp.number}`;
        playerNextEpBtn.onclick = () => playEpisode(nextEp.url, nextEp.number);
    } else {
        playerNextEpBtn.style.display = 'none';
    }
    syncWindowsTaskbarControls(true, false);
}

if (playerReloadBtn) {
    playerReloadBtn.onclick = () => {
        if (currentActiveServer) {
            renderPlayerServer(currentActiveServer);
            showToast('Recargando reproductor...', 'info');
        }
    };
}

function rankServer(server) {
    const name = `${server.server || ''} ${server.url || ''}`.toLowerCase();
    if (name.includes('hls') || name.includes('zilla')) return 1;
    if (name.includes('jkplayer')) return 2;
    if (name.includes('yourupload')) return 3;
    if (name.includes('mp4upload')) return 4;
    if (name.includes('filemoon')) return 5;
    if (name.includes('streamwish')) return 6;
    if (name.includes('voe')) return 7;
    if (name.includes('ok.ru') || name === 'ok') return 8;
    if (name.includes('dood')) return 9;
    if (name.includes('upnshare') || name.includes('uns.bio')) return 10;
    if (name.includes('mega')) return 20;
    return 15;
}

function renderPlayerServer(server) {
    if (!server) return;
    currentActiveServer = server;
    if (playerReloadBtn) playerReloadBtn.style.display = 'inline-flex';
    const raw = server.code || server.url || '';
    const directUrl = server.url && /\.(m3u8|mp4|mkv|webm)(\?|$)/i.test(server.url) ? server.url : null;
    if (directUrl) {
        setExternalPlayerTarget({
            target: directUrl,
            title: playerEpisodeTitle?.textContent || '',
            referer: currentAnimeData?.url || ''
        });
    } else {
        setExternalPlayerTarget(null);
    }
    videoContainer.innerHTML = raw.includes('<iframe')
        ? raw
        : `<iframe src="${raw}" allowfullscreen allow="autoplay; fullscreen; encrypted-media; picture-in-picture" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
    if (currentPlayingEpUrl) {
        startIframeProgressTracker(currentPlayingEpUrl, currentPlayingEpNum);
    }
}

function setupPlayerToolbar({ title, serversByVariant, initialVariant, epUrl = null, epNum = null }) {
    if (playerEpisodeTitle) playerEpisodeTitle.textContent = title || 'Reproductor';
    updatePlayerEpisodeNav(epUrl, epNum);
    if (!playerVariantButtons || !playerServerButtons) return;

    playerVariantButtons.innerHTML = '';
    playerServerButtons.innerHTML = '';

    if (!serversByVariant) {
        stopIframeProgressTracker();
        currentActiveServer = null;
        if (playerReloadBtn) playerReloadBtn.style.display = 'none';
        return; // local playback
    }

    const availableVariants = Object.keys(serversByVariant).filter(v => (serversByVariant[v] || []).length > 0);
    let activeVariant = availableVariants.includes(initialVariant) ? initialVariant : availableVariants[0];

    const renderServersForVariant = (variant) => {
        activeVariant = variant;
        playerVariantButtons.querySelectorAll('.player-pill-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.variant === variant);
        });

        const list = [...(serversByVariant[variant] || [])].sort((a, b) => rankServer(a) - rankServer(b));
        playerServerButtons.innerHTML = '';

        list.forEach((srv, idx) => {
            const btn = document.createElement('button');
            btn.className = `player-pill-btn${idx === 0 ? ' active' : ''}`;
            btn.textContent = srv.server || `Servidor ${idx + 1}`;
            btn.onclick = () => {
                playerServerButtons.querySelectorAll('.player-pill-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                renderPlayerServer(srv);
            };
            playerServerButtons.appendChild(btn);
        });

        if (list.length > 0) {
            renderPlayerServer(list[0]);
        }
    };

    if (availableVariants.length > 1) {
        availableVariants.forEach(variant => {
            const btn = document.createElement('button');
            btn.className = `player-pill-btn${variant === activeVariant ? ' active' : ''}`;
            btn.dataset.variant = variant;
            btn.textContent = variant;
            btn.onclick = () => renderServersForVariant(variant);
            playerVariantButtons.appendChild(btn);
        });
    } else if (availableVariants.length === 1) {
        const badge = document.createElement('span');
        badge.className = 'player-pill-btn active';
        badge.style.cursor = 'default';
        badge.textContent = availableVariants[0];
        playerVariantButtons.appendChild(badge);
    }

    if (activeVariant) {
        renderServersForVariant(activeVariant);
    }
}

async function playEpisode(url, epNum) {
    // Reset playback speed indicator to 1x, AniSkip, and next-ep overlay on new episode
    hideNextEpisodeOverlay();
    hideAniSkipOverlay();
    setExternalPlayerTarget(null);
    nextEpDismissedForUrl = null;
    if (playerSpeedSelect) playerSpeedSelect.value = '1';
    recordActiveDay();
    if (currentAnimeData?.url) unDismissContinueWatchingItem(currentAnimeData.url);
    stopIframeProgressTracker();
    showLoading(true);
    try {
        const epTitle = currentAnimeData
            ? `${currentAnimeData.title} — Ep. ${epNum ?? '?'}`
            : `Episodio ${epNum ?? '?'}`;

        // Start fetching AniSkip OP/ED timestamps in parallel
        loadAniSkipForEpisode(epNum);

        if (currentAnimeData && epNum !== undefined) {
            const cleanUrl = currentAnimeData.url.replace(/\/$/, "");
            const slug = cleanUrl.split('/').pop();
            const localPath = await window.api.getDownloadedFilePath({ slug, title: currentAnimeData.title, epNum });
            
            if (localPath) {
                setupPlayerToolbar({ title: `${epTitle} (Local)`, serversByVariant: null, epUrl: url, epNum });
                setExternalPlayerTarget({ target: localPath, title: epTitle });
                const fileUrl = 'file:///' + localPath.replace(/\\/g, '/');
                videoContainer.innerHTML = `<video id="native-player" controls autoplay style="width:100%;height:100%;outline:none;background:#000;">
                    <source src="${fileUrl}" type="video/mp4">
                    <source src="${fileUrl}" type="video/webm">
                    <source src="${fileUrl}" type="video/ogg">
                    Tu sistema no soporta la reproducción de este video.
                </video>`;
                
                const video = videoContainer.querySelector('video');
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
                        showToast(`Reanudando desde ${formatPlaybackTime(resumeAt)}`, 'info');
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
                        const idx = currentAnimeData.episodes.findIndex(ep => ep.url === url);
                        const nextEp = idx !== -1 && idx < currentAnimeData.episodes.length - 1
                            ? currentAnimeData.episodes[idx + 1]
                            : null;
                        if (nextEp) {
                            showToast(`Reproduciendo siguiente: Ep. ${nextEp.number}`, 'info');
                            playEpisode(nextEp.url, nextEp.number);
                        }
                    }
                };

                // ─── Keyboard shortcuts for local player ─────────────────
                video._keyHandler = (e) => {
                    if (!video.isConnected) return;
                    switch (e.key) {
                        case ' ':
                        case 'k':
                            e.preventDefault();
                            video.paused ? video.play() : video.pause();
                            break;
                        case 'ArrowRight':
                        case 'l':
                            e.preventDefault();
                            video.currentTime = Math.min(video.duration, video.currentTime + 10);
                            break;
                        case 'ArrowLeft':
                        case 'j':
                            e.preventDefault();
                            video.currentTime = Math.max(0, video.currentTime - 10);
                            break;
                        case 'ArrowUp':
                            e.preventDefault();
                            video.volume = Math.min(1, video.volume + 0.1);
                            break;
                        case 'ArrowDown':
                            e.preventDefault();
                            video.volume = Math.max(0, video.volume - 0.1);
                            break;
                        case 'f':
                            e.preventDefault();
                            if (document.fullscreenElement) {
                                document.exitFullscreen();
                            } else {
                                const stage = playerModal.querySelector('.modal-content') || video;
                                stage.requestFullscreen();
                            }
                            break;
                        case 'm':
                            e.preventDefault();
                            video.muted = !video.muted;
                            break;
                    }
                };
                document.addEventListener('keydown', video._keyHandler);
                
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

        // Silently prefetch next episode links in background for instant Next button
        if (currentAnimeData && Array.isArray(currentAnimeData.episodes)) {
            const curIdx = currentAnimeData.episodes.findIndex(e => e.url === url);
            const nextEp = curIdx !== -1 && curIdx < currentAnimeData.episodes.length - 1
                ? currentAnimeData.episodes[curIdx + 1]
                : null;
            if (nextEp) {
                const nextKey = `${nextEp.url}:${megaSwitch.checked}`;
                if (!getCachedValue(episodeLinksCache, nextKey, CACHE_TTL_EPISODE)) {
                    window.api.getEpisodeLinks(nextEp.url, megaSwitch.checked)
                        .then(res => setCachedValue(episodeLinksCache, nextKey, res, 40))
                        .catch(() => {});
                }
            }
        }
        
        const preferredStream = (localStorage.getItem('preferred-stream-variant') || 'SUB').toUpperCase();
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
            showToast('No se encontraron servidores de reproducción.', 'error');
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
        showToast('Error al reproducir: ' + error.message, 'error');
    } finally {
        showLoading(false);
    }
}

function openPlayerModal() {
    playerModal.style.display = 'block';
    playerModal.classList.add('modal-open');
}

async function closePlayerModal() {
    // Capture one last playback position snapshot before tearing down iframe/video
    const video = videoContainer.querySelector('video');
    if (video) {
        if (currentPlayingEpUrl && Number.isFinite(video.duration) && video.duration > 30 && video.currentTime > 5) {
            if (isEpisodeComplete(video.currentTime, video.duration)) {
                markEpisodeWatched(currentPlayingEpUrl);
            } else if (!watchedEpisodes.includes(currentPlayingEpUrl)) {
                saveEpisodeProgress(currentPlayingEpUrl, video.currentTime, video.duration);
            }
        }
        if (video._keyHandler) {
            document.removeEventListener('keydown', video._keyHandler);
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
        } catch (_) {}
    }

    hideNextEpisodeOverlay();
    hideAniSkipOverlay();
    setExternalPlayerTarget(null);
    syncWindowsTaskbarControls(false);
    stopIframeProgressTracker();
    playerModal.style.display = 'none';
    playerModal.classList.remove('modal-open');
    videoContainer.innerHTML = '';

    // Refresh episode progress bars & Hero resume CTA in-place WITHOUT scrolling back to top
    if (currentAnimeData && infoView && infoView.classList.contains('active')) {
        refreshCurrentAnimeProgressInPlace();
    } else if (homeView && homeView.classList.contains('active')) {
        renderContinueWatchingStrip();
    }
}

function playLocalFileDirectly(fullPath, title) {
    hideNextEpisodeOverlay();
    hideAniSkipOverlay();
    setupPlayerToolbar({ title: `${title} (Local)`, serversByVariant: null, epUrl: null });
    setExternalPlayerTarget({ target: fullPath, title });
    const fileUrl = 'file:///' + fullPath.replace(/\\/g, '/');
    videoContainer.innerHTML = `<video id="native-player" controls autoplay style="width:100%;height:100%;outline:none;background:#000;">
        <source src="${fileUrl}" type="video/mp4">
        <source src="${fileUrl}" type="video/webm">
        <source src="${fileUrl}" type="video/ogg">
        Tu sistema no soporta la reproducción de este video.
    </video>`;
    const vid = videoContainer.querySelector('video');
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

// ─── View Switching ───────────────────────────────────────────────────────────
const allViews = [homeView, infoView, historyView, favoritesView, downloadsView, scheduleView, statsView, settingsView, malView].filter(Boolean);

function switchView(viewName) {
    if (viewName === 'info' && activeViewName !== 'info') {
        previousViewName = activeViewName;
    }
    activeViewName = viewName;

    // Handle special pseudo-views
    if (viewName === 'search-results') {
        allViews.forEach(v => v.classList.remove('active'));
        const srView = document.getElementById('search-results-view');
        if (srView) srView.classList.add('active');
        navItems.forEach(nav => nav.classList.remove('active'));
        scrollToTop();
        return;
    }

    allViews.forEach(v => v.classList.remove('active'));
    const srView = document.getElementById('search-results-view');
    if (srView) srView.classList.remove('active');

    const target = document.getElementById(viewName + '-view');
    if (target) target.classList.add('active');
    
    if (viewName === 'home') renderHomeDashboard();
    else if (viewName === 'history') renderHistory();
    else if (viewName === 'favorites') renderFavorites();
    else if (viewName === 'downloads') refreshDownloadsView();
    else if (viewName === 'schedule') renderScheduleView(false);
    else if (viewName === 'stats') renderStatsView();
    else if (viewName === 'settings') { loadDownloadsDir(); renderMALSettings(); refreshExternalPlayerDetection(); refreshSettingsSystemCards(); }
    else if (viewName === 'mal') loadMALDashboard(true);

    navItems.forEach(nav => nav.classList.toggle('active', nav.dataset.view === viewName));
    scrollToTop();
}

// ─── Downloads Manager View ───────────────────────────────────────────────────
function formatBytes(bytes) {
    if (!bytes) return '0 MB';
    const mb = bytes / (1024 * 1024);
    return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
}

function renderActiveDownloadsPanel() {
    const section = document.getElementById('active-downloads-section');
    const listEl = document.getElementById('active-downloads-list');
    if (!section || !listEl) return;

    const entries = Object.entries(window.activeDownloads || {});
    if (entries.length === 0) {
        section.style.display = 'none';
        listEl.innerHTML = '';
        return;
    }

    section.style.display = 'block';
    listEl.innerHTML = entries.map(([key, item]) => {
        const safeKey = key.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const statusText = item.status === 'queued'
            ? 'En cola (esperando turno)...'
            : (item.status === 'preparing' ? 'Resolviendo servidor...' : 'Descargando...');
        return `
        <div class="download-item">
            <div class="download-info">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
                    <h4>${item.animeTitle || 'Episodio'} — Ep. ${item.epNumber ?? '?'}</h4>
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
    }).join('');
}
window.renderActiveDownloadsPanel = renderActiveDownloadsPanel;

async function refreshDownloadsView() {
    renderActiveDownloadsPanel();
    const container = document.getElementById('local-downloads-list');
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
            const g = f.group || 'General';
            if (!groups[g]) groups[g] = [];
            groups[g].push(f);
        }

        container.innerHTML = Object.entries(groups).map(([groupName, items]) => {
            items.sort((a, b) => (a.episode || 0) - (b.episode || 0));
            const totalSize = items.reduce((acc, i) => acc + (i.size || 0), 0);
            return `
                <div class="dl-group-card">
                    <div class="dl-group-header">
                        <h4>${groupName.replace(/-/g, ' ')}</h4>
                        <span>${items.length} archivo${items.length > 1 ? 's' : ''} • ${formatBytes(totalSize)}</span>
                    </div>
                    <div class="dl-group-files">
                        ${items.map(file => {
                            const safePath = file.fullPath.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                            const safeName = file.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                            return `
                                <div class="dl-file-row">
                                    <div class="dl-file-info">
                                        <span class="dl-file-name">${file.episode ? `Ep. ${file.episode} — ` : ''}${file.name}</span>
                                        <span class="dl-file-meta">${formatBytes(file.size)}</span>
                                    </div>
                                    <div class="dl-file-actions">
                                        <button class="player-pill-btn active" onclick="window.playLocalFileDirectly('${safePath}', '${safeName}')">▶ Ver</button>
                                        <button class="player-pill-btn" onclick="window.openDownloadInExternalPlayer('${safePath}', '${safeName}')" title="Abrir en reproductor externo (VLC / MPV)">↗ Externo</button>
                                        <button class="player-pill-btn dl-del-btn" onclick="window.deleteDownloadByPath('${safePath}', this)" title="Eliminar">🗑</button>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        }).join('');
    } catch (e) {
        container.innerHTML = `<p class="no-results">Error al leer descargas: ${e.message}</p>`;
    }
}
window.refreshDownloadsView = refreshDownloadsView;

window.deleteDownloadByPath = async (targetPath, btn) => {
    if (!btn.classList.contains('confirming')) {
        btn.classList.add('confirming');
        btn.textContent = '¿Borrar?';
        setTimeout(() => {
            if (btn.isConnected) {
                btn.classList.remove('confirming');
                btn.textContent = '🗑';
            }
        }, 3000);
        return;
    }
    const ok = await window.api.deleteFileByPath(targetPath);
    if (ok) {
        showToast('Archivo eliminado', 'success');
        refreshDownloadsView();
    } else {
        showToast('No se pudo eliminar el archivo', 'error');
    }
};

const openDlFolderBtn = document.getElementById('open-downloads-folder-btn');
if (openDlFolderBtn) openDlFolderBtn.onclick = () => window.api.openDownloadsDir();
const refreshDlBtn = document.getElementById('refresh-downloads-btn');
if (refreshDlBtn) refreshDlBtn.onclick = () => refreshDownloadsView();

const cleanWatchedDlBtn = document.getElementById('clean-watched-downloads-btn');
if (cleanWatchedDlBtn) {
    let pendingWatchedFiles = null;
    let confirmResetTimer = null;

    const resetCleanBtn = () => {
        pendingWatchedFiles = null;
        cleanWatchedDlBtn.classList.remove('confirming');
        cleanWatchedDlBtn.textContent = '🧹 Borrar ya vistos';
    };

    cleanWatchedDlBtn.onclick = async () => {
        try {
            if (!pendingWatchedFiles) {
                const allFiles = await window.api.listAllDownloads();
                const watchedFiles = findWatchedDownloadedFiles(allFiles);
                if (watchedFiles.length === 0) {
                    showToast('No hay descargas marcadas como vistas para borrar.', 'info');
                    return;
                }
                const bytes = watchedFiles.reduce((acc, f) => acc + (f.size || 0), 0);
                pendingWatchedFiles = watchedFiles;
                cleanWatchedDlBtn.classList.add('confirming');
                cleanWatchedDlBtn.textContent = `¿Borrar ${watchedFiles.length} visto${watchedFiles.length === 1 ? '' : 's'} (${formatBytes(bytes)})?`;
                clearTimeout(confirmResetTimer);
                confirmResetTimer = setTimeout(resetCleanBtn, 5000);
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
            showToast(`🧹 Eliminados ${deleted} episodios ya vistos (${formatBytes(freedBytes)} liberados)`, 'success');
            refreshDownloadsView();
        } catch (err) {
            resetCleanBtn();
            showToast('Error al limpiar descargas: ' + err.message, 'error');
        }
    };
}

// ─── Home Dashboard ───────────────────────────────────────────────────────────
function createDiscoverCardHtml(item) {
    const malId = item.mal_id;
    const title = item.title || 'Sin título';
    const safeTitle = title.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const image = item.images?.jpg?.large_image_url || item.images?.jpg?.image_url || 'https://placehold.co/400x600?text=Sin+Imagen';
    const score = item.score || 'N/A';
    const type = item.type || 'TV';

    return `
        <div class="anime-card cinema-card" onclick="window.searchAndPlayAnimeMAL('${safeTitle}', ${malId})">
            <div class="anime-card-media">
                <img src="${image}" alt="${title.replace(/"/g, '&quot;')}" loading="lazy" onerror="this.src='https://placehold.co/400x600?text=Sin+Imagen'">
                <div class="card-top-badges">
                    ${score !== 'N/A' ? `<span class="card-badge card-badge-score">★ ${score}</span>` : '<span></span>'}
                    <span class="card-badge card-badge-source">${type}</span>
                </div>
                <div class="card-play-overlay">
                    <div class="card-play-circle">
                        <svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>
                    </div>
                </div>
                <div class="card-bottom-info">
                    <h3 title="${title.replace(/"/g, '&quot;')}">${title}</h3>
                    <div class="card-bottom-meta">
                        <span class="type-pill">${item.episodes && item.episodes !== '?' ? `${item.episodes} eps` : 'En emisión'}</span>
                    </div>
                </div>
            </div>
        </div>
    `;
}

async function loadHomeDiscoverSections() {
    const seasonContainer = document.getElementById('home-season-grid');
    const topContainer = document.getElementById('home-top-grid');
    if (!seasonContainer || !topContainer) return;

    const getCached = async (key, fetcher) => {
        try {
            const raw = sessionStorage.getItem(key);
            if (raw) return JSON.parse(raw);
        } catch (_) {}
        const res = await fetcher();
        const items = (res?.data || []).slice(0, 6);
        try { sessionStorage.setItem(key, JSON.stringify(items)); } catch (_) {}
        return items;
    };

    try {
        const [seasonItems, topItems] = await Promise.all([
            getCached('home-season-v1', () => MAL.getSeasonalAnime(1)),
            getCached('home-top-v1', () => MAL.getTopAnime('bypopularity', 1))
        ]);
        if (seasonContainer.isConnected) {
            seasonContainer.innerHTML = seasonItems.map(createDiscoverCardHtml).join('');
        }
        if (topContainer.isConnected) {
            topContainer.innerHTML = topItems.map(createDiscoverCardHtml).join('');
        }
    } catch (e) {
        console.warn('Home discover load failed:', e);
    }
}

function renderHomeDashboard() {
    const historyList = animeHistory.slice(0, 6);
    const favoritesList = animeFavorites.slice(0, 6);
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
            <div class="cinema-hero-bg" style="background-image:url('${(heroAnime.image || '').replace(/'/g, "\\'")}')"></div>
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

    if (favoritesList.length > 0) html += `<div class="dashboard-section"><div class="section-header"><h2>Tus Favoritos</h2><span class="view-all" onclick="switchView('favorites')">Ver todo</span></div><div class="dashboard-grid">${favoritesList.map(a => createAnimeCardHtml(a, false)).join('')}</div></div>`;

    html += `
        <div class="dashboard-section">
            <div class="section-header">
                <h2>🔥 En Emisión Ahora</h2>
                <span class="view-all" onclick="window.openMALTab('season')">Ver temporada</span>
            </div>
            <div id="home-season-grid" class="dashboard-grid">
                ${Array.from({ length: 6 }, () => '<div class="anime-card skeleton-card"><div class="skeleton skeleton-img"></div><div class="info"><div class="skeleton skeleton-title"></div><div class="skeleton skeleton-meta"></div></div></div>').join('')}
            </div>
        </div>
        <div class="dashboard-section">
            <div class="section-header">
                <h2>⭐ Más Populares</h2>
                <span class="view-all" onclick="window.openMALTab('top')">Ver top</span>
            </div>
            <div id="home-top-grid" class="dashboard-grid">
                ${Array.from({ length: 6 }, () => '<div class="anime-card skeleton-card"><div class="skeleton skeleton-img"></div><div class="info"><div class="skeleton skeleton-title"></div><div class="skeleton skeleton-meta"></div></div></div>').join('')}
            </div>
        </div>
    `;
    
    homeView.innerHTML = html;
    renderContinueWatchingStrip();
    loadHomeDiscoverSections();
}

window.openMALTab = (tab) => {
    currentMALTab = tab;
    switchView('mal');
};

// ─── Sidebar Live Widgets ─────────────────────────────────────────────────────
function updateSidebarWidgets() {
    const favCountEl = document.getElementById('sidebar-fav-count');
    const histCountEl = document.getElementById('sidebar-hist-count');
    if (favCountEl) {
        favCountEl.textContent = String(animeFavorites.length);
        favCountEl.style.display = animeFavorites.length > 0 ? 'inline-flex' : 'none';
    }
    if (histCountEl) {
        histCountEl.textContent = String(animeHistory.length);
        histCountEl.style.display = animeHistory.length > 0 ? 'inline-flex' : 'none';
    }

    const resumeWidget = document.getElementById('sidebar-now-playing');
    if (!resumeWidget) return;

    const latest = animeHistory[0];
    if (!latest) {
        resumeWidget.style.display = 'none';
        resumeWidget.innerHTML = '';
        return;
    }

    const safeUrl = (latest.url || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const safeTitle = (latest.title || '').replace(/"/g, '&quot;');
    resumeWidget.style.display = 'block';
    resumeWidget.innerHTML = `
        <div class="sidebar-resume-card" onclick="window.showAnimeInfo('${safeUrl}')">
            <div class="sidebar-resume-bg" style="background-image:url('${(latest.image || '').replace(/'/g, "\\'")}')"></div>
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

// ─── Renders ──────────────────────────────────────────────────────────────────
const renderHistory = () => {
    historyGrid.innerHTML = animeHistory.length
        ? animeHistory.map(a => createAnimeCardHtml(a, true)).join('')
        : '<p class="no-results">No hay historial.</p>';
    updateSidebarWidgets();
};
let selectedCollectionId = 'all';
let selectedLocalStatusFilter = 'all';
let selectedFavSort = 'recent';

const renderFavorites = () => {
    const collectionsBar = document.getElementById('collections-bar');
    const collections = getCollections();

    if (selectedCollectionId !== 'all' && !collections.some((c) => c.id === selectedCollectionId)) {
        selectedCollectionId = 'all';
    }

    if (collectionsBar) {
        collectionsBar.innerHTML = [
            `<button class="collection-tab ${selectedCollectionId === 'all' ? 'active' : ''}" data-col-id="all">♥ Favoritos <span>(${animeFavorites.length})</span></button>`,
            ...collections.map((c) => `
                <div class="collection-tab-wrap">
                    <button class="collection-tab ${selectedCollectionId === c.id ? 'active' : ''}" data-col-id="${c.id}">${c.emoji} ${c.name} <span>(${c.items.length})</span></button>
                    <button class="collection-del-btn" data-del-col="${c.id}" title="Eliminar lista">&times;</button>
                </div>
            `)
        ].join('');

        collectionsBar.querySelectorAll('[data-col-id]').forEach((btn) => {
            btn.onclick = () => {
                selectedCollectionId = btn.dataset.colId;
                renderFavorites();
            };
        });
        collectionsBar.querySelectorAll('[data-del-col]').forEach((btn) => {
            btn.onclick = (e) => {
                e.stopPropagation();
                deleteCollection(btn.dataset.delCol);
                if (selectedCollectionId === btn.dataset.delCol) selectedCollectionId = 'all';
                showToast('Colección eliminada', 'info');
                renderFavorites();
            };
        });
    }

    const sourceList = selectedCollectionId === 'all'
        ? [...animeFavorites]
        : [...(collections.find((c) => c.id === selectedCollectionId)?.items || [])];

    let filtered = sourceList;
    if (selectedLocalStatusFilter !== 'all') {
        filtered = filtered.filter((a) => getLocalAnimeRating(a).status === selectedLocalStatusFilter);
    }

    if (selectedFavSort === 'rating_desc') {
        filtered.sort((a, b) => (getLocalAnimeRating(b).rating || 0) - (getLocalAnimeRating(a).rating || 0));
    } else if (selectedFavSort === 'rating_asc') {
        filtered.sort((a, b) => (getLocalAnimeRating(a).rating || 0) - (getLocalAnimeRating(b).rating || 0));
    } else if (selectedFavSort === 'title_asc') {
        filtered.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'es'));
    }

    if (filtered.length > 0) {
        favoritesGrid.innerHTML = filtered.map(a => createAnimeCardHtml(a, false)).join('');
    } else if (sourceList.length > 0 && selectedLocalStatusFilter !== 'all') {
        favoritesGrid.innerHTML = '<p class="no-results">Ningún anime en esta lista coincide con el estado seleccionado.</p>';
    } else if (selectedCollectionId === 'all') {
        favoritesGrid.innerHTML = '<p class="no-results">No tienes favoritos aún.</p>';
    } else {
        const col = collections.find((c) => c.id === selectedCollectionId);
        favoritesGrid.innerHTML = `<p class="no-results">La lista "${col?.name || ''}" está vacía. Abre cualquier anime y pulsa "📁 Listas" para agregarlo.</p>`;
    }
    updateSidebarWidgets();
};

const favStatusPills = document.getElementById('fav-status-pills');
if (favStatusPills) {
    favStatusPills.querySelectorAll('[data-local-status]').forEach((btn) => {
        btn.onclick = () => {
            selectedLocalStatusFilter = btn.dataset.localStatus;
            favStatusPills.querySelectorAll('[data-local-status]').forEach((b) => b.classList.toggle('active', b === btn));
            renderFavorites();
        };
    });
}
const favSortSelect = document.getElementById('fav-sort-select');
if (favSortSelect) {
    favSortSelect.onchange = () => {
        selectedFavSort = favSortSelect.value;
        renderFavorites();
    };
}

const toggleNewColBtn = document.getElementById('toggle-new-collection-btn');
const newColForm = document.getElementById('new-collection-form');
const saveNewColBtn = document.getElementById('save-new-collection-btn');
const shareColBtn = document.getElementById('share-current-collection-btn');
const toggleImportColBtn = document.getElementById('toggle-import-collection-btn');
const importColForm = document.getElementById('import-collection-form');
const importColInput = document.getElementById('import-col-code-input');
const confirmImportColBtn = document.getElementById('confirm-import-collection-btn');

if (toggleNewColBtn && newColForm) {
    toggleNewColBtn.onclick = () => {
        if (importColForm) importColForm.style.display = 'none';
        const visible = newColForm.style.display !== 'none';
        newColForm.style.display = visible ? 'none' : 'flex';
        if (!visible) document.getElementById('new-col-name')?.focus();
    };
}
if (toggleImportColBtn && importColForm) {
    toggleImportColBtn.onclick = () => {
        if (newColForm) newColForm.style.display = 'none';
        const visible = importColForm.style.display !== 'none';
        importColForm.style.display = visible ? 'none' : 'flex';
        if (!visible) importColInput?.focus();
    };
}
if (shareColBtn) {
    shareColBtn.onclick = async () => {
        let name = 'Mis Favoritos';
        let emoji = '♥';
        let items = animeFavorites;
        if (selectedCollectionId !== 'all') {
            const col = getCollections().find((c) => c.id === selectedCollectionId);
            if (col) {
                name = col.name;
                emoji = col.emoji || '⭐';
                items = col.items || [];
            }
        }
        if (!items || items.length === 0) {
            showToast('Esta lista está vacía; agrega al menos un anime para compartir.', 'warning');
            return;
        }
        try {
            const code = encodeCollectionShareCode({ name, emoji, items });
            await navigator.clipboard.writeText(code);
            showToast(`🤝 Código de "${name}" (${items.length} animes) copiado — ¡mándalo a tus amigos!`, 'success');
        } catch (e) {
            showToast('No se pudo copiar el código: ' + e.message, 'error');
        }
    };
}
if (confirmImportColBtn) {
    confirmImportColBtn.onclick = () => {
        const raw = (importColInput?.value || '').trim();
        if (!raw) {
            showToast('Pega primero el código A1V-LIST:... que te compartió tu amigo.', 'warning');
            return;
        }
        try {
            const created = importSharedCollectionCode(raw);
            selectedCollectionId = created.id;
            if (importColInput) importColInput.value = '';
            if (importColForm) importColForm.style.display = 'none';
            showToast(`📥 Lista "${created.name}" importada (${created.items.length} animes)`, 'success');
            renderFavorites();
        } catch (e) {
            showToast(e.message || 'Código de lista inválido', 'error');
        }
    };
}
if (saveNewColBtn) {
    saveNewColBtn.onclick = () => {
        const nameEl = document.getElementById('new-col-name');
        const emojiEl = document.getElementById('new-col-emoji');
        const name = (nameEl?.value || '').trim();
        if (!name) {
            showToast('Escribe un nombre para la colección', 'warning');
            return;
        }
        const created = createCollection(name, emojiEl?.value || '⭐');
        if (created) {
            selectedCollectionId = created.id;
            if (nameEl) nameEl.value = '';
            if (newColForm) newColForm.style.display = 'none';
            showToast(`Colección "${created.name}" creada`, 'success');
            renderFavorites();
        }
    };
}

// ─── Global window functions (for inline onclick handlers) ────────────────────
window.playEpisode = playEpisode;
window.showAnimeInfo = showAnimeInfo;
window.toggleFavorite = () => toggleFavorite(null, currentAnimeData, providerSelect.value, () => {
    displayAnimeDetails(currentAnimeData, { preserveScroll: true });
    updateSidebarWidgets();
});
window.switchView = switchView;
window.deleteHistoryItem = (url) => {
    deleteHistoryItem(url, () => {
        renderHistory();
        if (homeView && homeView.classList.contains('active')) {
            renderHomeDashboard();
        }
        updateSidebarWidgets();
        showToast('Eliminado del historial', 'info');
    });
};
window.startDownload = (url, title, num) => {
    startDownload(url, title, num, currentAnimeData, megaSwitch.checked);
};
window.displayAnimeDetails = displayAnimeDetails;
window.renderHistory = renderHistory;

// ─── Navigation ───────────────────────────────────────────────────────────────
navItems.forEach(nav => {
    nav.onclick = () => {
        const view = nav.dataset.view;
        if (view === 'home') searchInput.value = '';
        switchView(view);
    };
});

if (backButton) {
    backButton.onclick = () => switchView(previousViewName && previousViewName !== 'info' ? previousViewName : 'home');
}

// ─── Search events ────────────────────────────────────────────────────────────
searchButton.onclick = () => {
    clearTimeout(searchDebounceTimer);
    performSearch();
};
searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        clearTimeout(searchDebounceTimer);
        performSearch();
    }
});



// ─── Modal events ─────────────────────────────────────────────────────────────
closeModal.onclick = () => closePlayerModal();

// Fix: use addEventListener instead of window.onclick to avoid overwriting other handlers
window.addEventListener('click', (event) => {
    if (event.target === playerModal) closePlayerModal();
});

// ESC to close modal
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && playerModal.style.display === 'block') {
        closePlayerModal();
    }
});

// ─── Settings: clear history ──────────────────────────────────────────────────
let clearConfirmTimeout;
if (clearHistoryBtn) {
    clearHistoryBtn.onclick = () => {
        if (clearHistoryBtn.innerText === '¿Confirmar borrado?') {
            clearHistory(renderHistory);
            clearHistoryBtn.innerText = 'Borrar todo el historial';
            clearTimeout(clearConfirmTimeout);
        } else {
            clearHistoryBtn.innerText = '¿Confirmar borrado?';
            clearConfirmTimeout = setTimeout(() => { clearHistoryBtn.innerText = 'Borrar todo el historial'; }, 3000);
        }
    };
}

const btnSettingsHistory = document.getElementById('settings-clear-history');
if (btnSettingsHistory) {
    let to;
    btnSettingsHistory.onclick = () => {
        if (btnSettingsHistory.innerText === '¿Confirmar borrado?') {
            clearHistory(renderHistory);
            btnSettingsHistory.innerText = 'Borrar Todo el Historial';
            clearTimeout(to);
        } else {
            btnSettingsHistory.innerText = '¿Confirmar borrado?';
            to = setTimeout(() => btnSettingsHistory.innerText = 'Borrar Todo el Historial', 3000);
        }
    };
}

const btnSettingsFav = document.getElementById('settings-clear-favorites');
if (btnSettingsFav) {
    let to;
    btnSettingsFav.onclick = () => {
        if (btnSettingsFav.innerText === '¿Confirmar borrado?') {
            localStorage.setItem('anime-favorites', '[]');
            animeFavorites.length = 0;
            renderFavorites();
            btnSettingsFav.innerText = 'Borrar Todos los Favoritos';
            clearTimeout(to);
        } else {
            btnSettingsFav.innerText = '¿Confirmar borrado?';
            to = setTimeout(() => btnSettingsFav.innerText = 'Borrar Todos los Favoritos', 3000);
        }
    };
}


// Connect search results pagination
const searchPrevBtn = document.getElementById('search-prev');
const searchNextBtn = document.getElementById('search-next');
if (searchPrevBtn) {
    searchPrevBtn.onclick = () => {
        if (currentPage > 1) {
            currentPage--;
            const grid = document.getElementById('search-results-grid');
            renderResults(allResults, grid, currentPage, resultsPerPage, 'search-page-info');
            updateSearchPagination();
            scrollToTop();
        }
    };
}
if (searchNextBtn) {
    searchNextBtn.onclick = () => {
        if (currentPage < Math.ceil(allResults.length / resultsPerPage)) {
            currentPage++;
            const grid = document.getElementById('search-results-grid');
            renderResults(allResults, grid, currentPage, resultsPerPage, 'search-page-info');
            updateSearchPagination();
            scrollToTop();
        }
    };
}

// ==========================================================================
// ─── MyAnimeList Integration Logic ───
// ==========================================================================

let currentMALTab = 'top';
let malTopFilter = 'bypopularity';
let malMyListFilter = '';
let malCurrentPage = 1;

function renderMALSettings() {
    const auth = MAL.MALStorage.load();
    const clientId = MAL.MALStorage.getClientId();
    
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
        
        MAL.getUserProfile(auth.access_token).then(profile => {
            const avatar = profile.picture || 'https://placehold.co/100?text=MAL';
            const username = profile.name || 'Usuario de MAL';
            const epWatched = profile.anime_statistics?.num_episodes_watched || 0;
            
            const avatarEl = document.getElementById('mal-settings-avatar');
            const usernameEl = document.getElementById('mal-settings-username');
            const statsEl = document.getElementById('mal-settings-stats');
            
            if (avatarEl) avatarEl.src = avatar;
            if (usernameEl) usernameEl.innerText = username;
            if (statsEl) statsEl.innerText = `${epWatched} episodios registrados en tu lista`;
            
            updateMALUserBadge(profile);
        }).catch(err => {
            console.error('Error fetching MAL profile:', err);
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
    const clientIdInput = document.getElementById('mal-client-id-input');
    const clientId = clientIdInput ? clientIdInput.value.trim() : '';
    if (!clientId) {
        showToast('Por favor, ingresa tu Client ID de MyAnimeList', 'warning');
        return;
    }
    
    MAL.MALStorage.saveClientId(clientId);
    
    const codeVerifier = MAL.generateCodeVerifier();
    localStorage.setItem('mal-code-verifier', codeVerifier);
    
    const authUrl = `https://myanimelist.net/v1/oauth2/authorize?response_type=code&client_id=${clientId}&code_challenge=${codeVerifier}&code_challenge_method=plain&redirect_uri=http://localhost`;
    
    const container = document.getElementById('mal-auth-link-container');
    const href = document.getElementById('mal-auth-href');
    if (container && href) {
        href.href = authUrl;
        container.style.display = 'block';
        showToast('Enlace de autorización generado. Haz click para continuar.', 'success');
    }
};

window.connectMALAccount = async () => {
    const redirectUrlInput = document.getElementById('mal-redirect-url-input');
    const redirectVal = redirectUrlInput ? redirectUrlInput.value.trim() : '';
    if (!redirectVal) {
        showToast('Por favor, pega la URL de redirección o el código copiado', 'warning');
        return;
    }
    
    let code = redirectVal;
    if (redirectVal.includes('code=')) {
        try {
            const urlObj = new URL(redirectVal);
            code = urlObj.searchParams.get('code');
        } catch (e) {
            const match = redirectVal.match(/[?&]code=([^&]+)/);
            if (match) code = match[1];
        }
    }
    
    if (!code) {
        showToast('No se pudo encontrar el código de autorización en el enlace pegado.', 'error');
        return;
    }
    
    showLoading(true);
    try {
        const clientId = MAL.MALStorage.getClientId();
        const codeVerifier = localStorage.getItem('mal-code-verifier');
        
        if (!clientId || !codeVerifier) {
            throw new Error('Información de sesión inválida. Intenta generar el enlace de nuevo.');
        }
        
        const tokenData = await MAL.exchangeCodeForToken(clientId, code, codeVerifier);
        MAL.MALStorage.save(tokenData);
        
        showToast('¡Cuenta de MyAnimeList conectada con éxito!', 'success');
        localStorage.removeItem('mal-code-verifier');
        
        renderMALSettings();
        if (malView && malView.classList.contains('active')) {
            loadMALDashboard();
        }
    } catch (e) {
        console.error(e);
        showToast('Error al conectar cuenta: ' + e.message, 'error');
    } finally {
        showLoading(false);
    }
};

async function handleMALTokenRefresh() {
    const auth = MAL.MALStorage.load();
    const clientId = MAL.MALStorage.getClientId();
    if (!auth || !auth.refresh_token || !clientId) return;
    
    try {
        const newTokenData = await MAL.refreshAccessToken(clientId, auth.refresh_token);
        MAL.MALStorage.save(newTokenData);
        renderMALSettings();
        if (malView && malView.classList.contains('active')) {
            loadMALDashboard();
        }
    } catch (e) {
        console.error('Error refreshing token:', e);
        MAL.MALStorage.clear();
        renderMALSettings();
        showToast('Sesión de MyAnimeList expirada. Por favor, vuelve a conectar tu cuenta.', 'warning');
    }
}

window.disconnectMAL = () => {
    MAL.MALStorage.clear();
    renderMALSettings();
    showToast('Cuenta de MyAnimeList desconectada.', 'info');
    if (malView && malView.classList.contains('active')) {
        loadMALDashboard();
    }
};

function renderMALSubfilters() {
    if (!malSubfilters) return;

    if (currentMALTab === 'top') {
        malSubfilters.style.display = 'flex';
        malSubfilters.innerHTML = [
            { id: 'bypopularity', label: '🔥 Más Populares' },
            { id: 'score', label: '⭐ Mejor Calificados' }
        ].map(f => `<button class="ep-filter-btn ${malTopFilter === f.id ? 'active' : ''}" data-top-filter="${f.id}">${f.label}</button>`).join('');
        malSubfilters.querySelectorAll('[data-top-filter]').forEach(btn => {
            btn.onclick = () => {
                malTopFilter = btn.dataset.topFilter;
                loadMALDashboard(true);
            };
        });
    } else if (currentMALTab === 'mylist') {
        malSubfilters.style.display = 'flex';
        malSubfilters.innerHTML = [
            { id: '', label: 'Todos' },
            { id: 'watching', label: 'Viendo' },
            { id: 'completed', label: 'Completado' },
            { id: 'plan_to_watch', label: 'Por Ver' },
            { id: 'on_hold', label: 'En Pausa' },
            { id: 'dropped', label: 'Abandonado' }
        ].map(f => `<button class="ep-filter-btn ${malMyListFilter === f.id ? 'active' : ''}" data-list-filter="${f.id}">${f.label}</button>`).join('');
        malSubfilters.querySelectorAll('[data-list-filter]').forEach(btn => {
            btn.onclick = () => {
                malMyListFilter = btn.dataset.listFilter;
                loadMALDashboard(true);
            };
        });
    } else {
        malSubfilters.style.display = 'none';
        malSubfilters.innerHTML = '';
    }
}

async function loadMALDashboard(reset = true) {
    const tabs = document.querySelectorAll('.mal-tab');
    tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === currentMALTab));
    renderMALSubfilters();

    const discoverFiltersEl = document.getElementById('mal-discover-filters');
    if (discoverFiltersEl) {
        discoverFiltersEl.style.display = currentMALTab === 'discover' ? 'flex' : 'none';
    }

    if (reset) {
        malCurrentPage = 1;
        renderSkeleton(malGrid, 12);
    }
    if (malLoadMoreWrap) malLoadMoreWrap.style.display = 'none';

    const auth = MAL.MALStorage.load();

    if (currentMALTab === 'discover') {
        try {
            const genre = document.getElementById('disc-genre')?.value || '';
            const format = document.getElementById('disc-format')?.value || '';
            const status = document.getElementById('disc-status')?.value || '';
            const year = document.getElementById('disc-year')?.value || '';
            const sort = document.getElementById('disc-sort')?.value || 'POPULARITY_DESC';

            const data = await MAL.discoverAnime({ genre, format, status, year, sort, page: malCurrentPage });
            const items = data.data || [];
            if (reset && items.length === 0) {
                malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No se encontraron animes con esos filtros.</p>';
                return;
            }
            const html = items.map(item => createMALCardHtml(item, false)).join('');
            if (reset) malGrid.innerHTML = html;
            else malGrid.insertAdjacentHTML('beforeend', html);
            if (malLoadMoreWrap && items.length >= 20) malLoadMoreWrap.style.display = 'flex';
        } catch (e) {
            console.error(e);
            if (reset) malGrid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">Error al explorar: ${e.message}</p>`;
        }
    } else if (currentMALTab === 'mylist') {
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
            const data = await MAL.getUserAnimeList(auth.access_token, malMyListFilter);
            if (!data.data || data.data.length === 0) {
                malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No hay animes en esta categoría de tu lista.</p>';
                return;
            }
            malGrid.innerHTML = data.data.map(item => createMALCardHtml(item, true)).join('');
        } catch (e) {
            console.error(e);
            malGrid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">Error al cargar tu lista: ${e.message}</p>`;
        }
    } else if (currentMALTab === 'season') {
        try {
            const data = await MAL.getSeasonalAnime(malCurrentPage);
            const items = data.data || [];
            if (reset && items.length === 0) {
                malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No se encontraron animes de temporada.</p>';
                return;
            }
            const html = items.map(item => createMALCardHtml(item, false)).join('');
            if (reset) malGrid.innerHTML = html;
            else malGrid.insertAdjacentHTML('beforeend', html);
            if (malLoadMoreWrap && items.length >= 20) malLoadMoreWrap.style.display = 'flex';
        } catch (e) {
            console.error(e);
            if (reset) malGrid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">Error al cargar animes de temporada: ${e.message}</p>`;
        }
    } else if (currentMALTab === 'top') {
        try {
            const data = await MAL.getTopAnime(malTopFilter, malCurrentPage);
            const items = data.data || [];
            if (reset && items.length === 0) {
                malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No se encontraron animes populares.</p>';
                return;
            }
            const html = items.map(item => createMALCardHtml(item, false)).join('');
            if (reset) malGrid.innerHTML = html;
            else malGrid.insertAdjacentHTML('beforeend', html);
            if (malLoadMoreWrap && items.length >= 20) malLoadMoreWrap.style.display = 'flex';
        } catch (e) {
            console.error(e);
            if (reset) malGrid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">Error al cargar tops: ${e.message}</p>`;
        }
    } else if (currentMALTab === 'search') {
        const query = malSearchInput.value.trim();
        if (!query) {
            malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">Ingresa un término de búsqueda en la barra superior.</p>';
            return;
        }
        try {
            const data = await MAL.searchAnimeJikan(query, malCurrentPage);
            const items = data.data || [];
            if (reset && items.length === 0) {
                malGrid.innerHTML = '<p class="no-results" style="grid-column:1/-1;">No se encontraron resultados en MyAnimeList.</p>';
                return;
            }
            const html = items.map(item => createMALCardHtml(item, false)).join('');
            if (reset) malGrid.innerHTML = html;
            else malGrid.insertAdjacentHTML('beforeend', html);
            if (malLoadMoreWrap && items.length >= 18) malLoadMoreWrap.style.display = 'flex';
        } catch (e) {
            console.error(e);
            if (reset) malGrid.innerHTML = `<p class="no-results" style="grid-column:1/-1;">Error al buscar: ${e.message}</p>`;
        }
    }
}

if (malLoadMoreBtn) {
    malLoadMoreBtn.onclick = async () => {
        malLoadMoreBtn.disabled = true;
        malLoadMoreBtn.textContent = 'Cargando...';
        malCurrentPage++;
        await loadMALDashboard(false);
        malLoadMoreBtn.disabled = false;
        malLoadMoreBtn.textContent = 'Cargar más';
    };
}

function updateMALUserBadge(profile) {
    const sidebarMalCard = document.getElementById('sidebar-mal-card');
    if (profile) {
        const avatar = profile.picture || 'https://placehold.co/100?text=MAL';
        const name = profile.name || 'Usuario';
        if (malUserBadge) {
            malUserBadge.innerHTML = `
                <img src="${avatar}" alt="Avatar">
                <span>${name}</span>
            `;
            malUserBadge.style.display = 'flex';
            malUserBadge.onclick = () => window.switchView('settings');
        }
        if (sidebarMalCard) {
            const epCount = profile.anime_statistics?.num_episodes_watched || 0;
            sidebarMalCard.classList.add('connected');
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
            malUserBadge.innerHTML = '';
            malUserBadge.style.display = 'none';
            malUserBadge.onclick = null;
        }
        if (sidebarMalCard) {
            sidebarMalCard.classList.remove('connected');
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
    const auth = MAL.MALStorage.load();
    if (!auth || !auth.access_token) return;
    
    try {
        containerEl.innerHTML = '<span style="font-size:0.85rem;color:var(--text-muted);">Buscando coincidencia en MyAnimeList...</span>';
        const res = await MAL.searchAnimeJikan(animeTitle);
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
    showToast('Anime vinculado con MyAnimeList', 'success');
    if (window.currentAnimeData) {
        displayAnimeDetails(window.currentAnimeData);
    }
};

async function renderMALSyncPanel(anime, containerEl) {
    const auth = MAL.MALStorage.load();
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
        const data = await MAL.getAnimeMyListStatus(malId, auth.access_token);
        const listStatus = data.my_list_status || null;
        
        if (listStatus) {
            const status = listStatus.status || 'watching';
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
                            <option value="watching" ${status === 'watching' ? 'selected' : ''}>Viendo</option>
                            <option value="completed" ${status === 'completed' ? 'selected' : ''}>Completado</option>
                            <option value="on_hold" ${status === 'on_hold' ? 'selected' : ''}>En Pausa</option>
                            <option value="dropped" ${status === 'dropped' ? 'selected' : ''}>Abandonado</option>
                            <option value="plan_to_watch" ${status === 'plan_to_watch' ? 'selected' : ''}>Por Ver</option>
                        </select>
                        <div style="display:flex;align-items:center;gap:6px;color:#fff;font-size:0.9rem;">
                            Ep. <input type="number" id="mal-sync-episodes" value="${watched}" min="0" max="${total || 9999}" style="width:65px;text-align:center;"> / ${total || '?'}
                        </div>
                        <select id="mal-sync-score" style="flex:1; min-width:110px;">
                            <option value="0" ${score === 0 ? 'selected' : ''}>Sin Nota</option>
                            ${[10,9,8,7,6,5,4,3,2,1].map(s => `<option value="${s}" ${score === s ? 'selected' : ''}>(${s}) ${['Excepcional','Excelente','Muy Bueno','Bueno','Aceptable','Pasable','Malo','Muy Malo','Horrible','Espantoso'][10-s]}</option>`).join('')}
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
    showToast('Anime desvinculado de MyAnimeList', 'info');
    if (window.currentAnimeData) {
        displayAnimeDetails(window.currentAnimeData);
    }
};

window.addAnimeToMALList = async (malId) => {
    const auth = MAL.MALStorage.load();
    if (!auth || !auth.access_token) return;
    
    showLoading(true);
    try {
        await MAL.updateAnimeStatus(malId, auth.access_token, { status: 'watching', numWatchedEpisodes: 0 });
        showToast('Anime agregado a tu MyAnimeList como "Viendo"', 'success');
        if (window.currentAnimeData) {
            displayAnimeDetails(window.currentAnimeData);
        }
    } catch (e) {
        showToast('Error al agregar a MAL: ' + e.message, 'error');
    } finally {
        showLoading(false);
    }
};

window.updateMALProgressDirect = async (malId) => {
    const auth = MAL.MALStorage.load();
    if (!auth || !auth.access_token) return;
    
    const status = document.getElementById('mal-sync-status').value;
    const episodes = parseInt(document.getElementById('mal-sync-episodes').value) || 0;
    const score = parseInt(document.getElementById('mal-sync-score').value) || 0;
    
    showLoading(true);
    try {
        await MAL.updateAnimeStatus(malId, auth.access_token, {
            status,
            numWatchedEpisodes: episodes,
            score
        });
        showToast('¡MyAnimeList actualizado con éxito!', 'success');
        if (window.currentAnimeData) {
            displayAnimeDetails(window.currentAnimeData);
        }
    } catch (e) {
        showToast('Error al actualizar: ' + e.message, 'error');
    } finally {
        showLoading(false);
    }
};

async function autoUpdateMALProgress(anime, epNum) {
    const auth = MAL.MALStorage.load();
    if (!auth || !auth.access_token) return;
    
    const savedRelation = localStorage.getItem(`mal-relation-${anime.title.toLowerCase().trim()}`);
    if (!savedRelation) return;
    
    const malId = parseInt(savedRelation);
    try {
        const data = await MAL.getAnimeMyListStatus(malId, auth.access_token);
        const currentWatched = data.my_list_status?.num_episodes_watched || 0;
        
        if (epNum > currentWatched) {
            const updateParams = { numWatchedEpisodes: epNum };
            if (data.num_episodes > 0 && epNum === data.num_episodes) {
                updateParams.status = 'completed';
            } else if (currentWatched === 0) {
                updateParams.status = 'watching';
            }
            await MAL.updateAnimeStatus(malId, auth.access_token, updateParams);
            showToast(`MyAnimeList: Sincronizado Ep. ${epNum}`, 'info');
        }
    } catch (e) {
        console.error('Failed to auto-update MAL progress:', e);
    }
}

window.incrementMALProgress = async (malId, currentWatched, totalEpisodes) => {
    const auth = MAL.MALStorage.load();
    if (!auth || !auth.access_token) {
        showToast('Inicia sesión en MyAnimeList en Ajustes para usar esta función', 'warning');
        return;
    }
    
    const nextEp = currentWatched + 1;
    if (totalEpisodes > 0 && nextEp > totalEpisodes) {
        showToast('Ya has visto todos los episodios de este anime.', 'info');
        return;
    }
    
    showLoading(true);
    try {
        const updateParams = {
            numWatchedEpisodes: nextEp
        };
        
        if (totalEpisodes > 0 && nextEp === totalEpisodes) {
            updateParams.status = 'completed';
        } else if (currentWatched === 0) {
            updateParams.status = 'watching';
        }
        
        await MAL.updateAnimeStatus(malId, auth.access_token, updateParams);
        showToast(`MyAnimeList: Progreso actualizado a ${nextEp} episodios.`, 'success');
        loadMALDashboard();
    } catch (e) {
        console.error(e);
        showToast('Error al actualizar MyAnimeList: ' + e.message, 'error');
    } finally {
        showLoading(false);
    }
};

function normalizeTitleForMatch(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\b2nd\s+season\b/g, 'season 2')
        .replace(/\b3rd\s+season\b/g, 'season 3')
        .replace(/\b4th\s+season\b/g, 'season 4')
        .replace(/\b5th\s+season\b/g, 'season 5')
        .replace(/\bs(\d+)\b/g, 'season $1')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function extractSeasonTag(normTitle) {
    const m = normTitle.match(/\bseason\s+(\d+)\b/) || normTitle.match(/\bpart\s+(\d+)\b/);
    if (m) return `s${m[1]}`;
    const roman = normTitle.match(/\b(ii|iii|iv|v)$/);
    if (roman) {
        const map = { ii: 's2', iii: 's3', iv: 's4', v: 's5' };
        return map[roman[1]] || null;
    }
    const trailingNum = normTitle.match(/\s([2-9])$/);
    if (trailingNum) return `s${trailingNum[1]}`;
    return null;
}

function isMovieOrOvaTag(normTitle, typeStr = '') {
    const cleanType = String(typeStr || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const combined = `${normTitle} ${cleanType}`;
    if (/\b(pelicula|movie|gekijouban)\b/.test(combined)) return 'movie';
    if (/\b(ova|oad)\b/.test(combined)) return 'ova';
    if (/\b(especial|special)\b/.test(combined)) return 'special';
    return 'tv';
}

const TITLE_STOPWORDS = new Set(['no', 'wa', 'wo', 'ga', 'ni', 'de', 'to', 'ka', 'mo', 'the', 'of', 'in', 'to', 'and', 'la', 'el', 'los', 'las', 'del']);

function scoreTitleMatch(targetTitle, candidateTitle, candidateType = '') {
    const tNorm = normalizeTitleForMatch(targetTitle);
    const cNorm = normalizeTitleForMatch(candidateTitle);
    if (!tNorm || !cNorm) return 0;
    if (tNorm === cNorm) return 1.0;

    const tokenize = (s) => {
        const raw = s.split(' ').filter((w) => w.length >= 2);
        const filtered = raw.filter((w) => !TITLE_STOPWORDS.has(w));
        return filtered.length > 0 ? filtered : raw;
    };

    const tWords = tokenize(tNorm);
    const cWords = tokenize(cNorm);
    if (tWords.length === 0 || cWords.length === 0) return 0;

    const tSet = new Set(tWords);
    const cSet = new Set(cWords);
    let overlap = 0;
    for (const w of tSet) {
        if (cSet.has(w)) overlap++;
    }

    // Dice/F1 similarity over meaningful unique tokens
    let score = (2 * overlap) / (tSet.size + cSet.size);

    // Prefix / containment boost only when lengths are very close
    if (cNorm.startsWith(tNorm) || tNorm.startsWith(cNorm)) {
        const lenRatio = Math.min(tNorm.length, cNorm.length) / Math.max(tNorm.length, cNorm.length);
        score = Math.max(score, 0.50 + lenRatio * 0.42);
    }

    // Penalize season mismatches (e.g. clicking Season 1 shouldn't open Season 2)
    const tSeason = extractSeasonTag(tNorm);
    const cSeason = extractSeasonTag(cNorm);
    if (tSeason !== cSeason) {
        score -= 0.35;
    }

    // Penalize Movie/OVA when searching for a base TV series (and vice versa)
    const tKind = isMovieOrOvaTag(tNorm);
    const cKind = isMovieOrOvaTag(cNorm, candidateType);
    if (tKind !== cKind) {
        score -= 0.30;
    }

    return Math.max(0, Math.min(1, score));
}

window.searchAndPlayAnimeMAL = async (title, malId) => {
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) return;
    if (malId) {
        localStorage.setItem(`mal-relation-${cleanTitle.toLowerCase()}`, String(malId));
    }

    const providerKey = providerSelect.value;
    const queriesToTry = [cleanTitle];
    const beforeColon = cleanTitle.split(/[:–—]/)[0].trim();
    if (beforeColon.length >= 4 && beforeColon !== cleanTitle) {
        queriesToTry.push(beforeColon);
    }

    showLoading(true);
    try {
        let best = null;
        let lastResults = [];
        let lastResponse = null;

        for (const q of queriesToTry) {
            const cacheKey = `${providerKey}:${q.toLowerCase()}`;
            let response = getCachedValue(searchCache, cacheKey, CACHE_TTL_SEARCH);
            if (!response) {
                response = await window.api.searchAnime(q, providerKey);
                if (response) setCachedValue(searchCache, cacheKey, response);
            }
            const results = response?.data?.results || [];
            if (results.length > 0) {
                lastResults = results;
                lastResponse = response;
                for (const item of results) {
                    const sc = scoreTitleMatch(cleanTitle, item.title, item.type);
                    if (!best || sc > best.score) {
                        best = { item, score: sc, response };
                    }
                }
                if (best && best.score >= 0.80) break;
            }
        }

        // Direct open when there is a confident match!
        if (best && best.score >= 0.80 && best.item?.url) {
            if (malId && best.item.title) {
                localStorage.setItem(`mal-relation-${best.item.title.toLowerCase().trim()}`, String(malId));
            }
            if (best.response?.fallbackFrom && best.response?.providerId) {
                syncProviderSelection(best.response.providerId, false);
            }
            await showAnimeInfo(best.item.url);
            return;
        }

        // Otherwise fall back to search results view (sorted by relevance)
        showLoading(false);
        searchInput.value = cleanTitle;
        if (lastResults.length > 0 && lastResponse) {
            const scored = lastResults
                .map((item) => ({ item, score: scoreTitleMatch(cleanTitle, item.title, item.type) }))
                .sort((a, b) => b.score - a.score);
            const filtered = (scored[0]?.score || 0) >= 0.4
                ? scored.filter((s) => s.score >= 0.22)
                : scored;
            allResults = (filtered.length > 0 ? filtered : scored).map((s) => s.item);
            currentPage = 1;
            switchView('search-results');
            const searchGrid = document.getElementById('search-results-grid');
            const searchTitle = document.getElementById('search-results-title');
            const searchCount = document.getElementById('search-results-count');
            if (searchTitle) searchTitle.textContent = cleanTitle;
            if (searchCount) searchCount.textContent = `${allResults.length} resultado${allResults.length === 1 ? '' : 's'}${lastResponse.source ? ` • ${lastResponse.source}` : ''}`;
            document.querySelectorAll('#search-provider-pills .provider-chip').forEach(chip => {
                chip.classList.toggle('active', chip.dataset.prov === lastResponse.providerId);
                chip.onclick = () => {
                    syncProviderSelection(chip.dataset.prov, false);
                    performSearch(cleanTitle);
                };
            });
            renderResults(allResults, searchGrid, currentPage, resultsPerPage, 'search-page-info');
            updateSearchPagination();
            scrollToTop();
            showToast('Elige la versión exacta del anime en los resultados.', 'info');
        } else {
            performSearch(cleanTitle);
        }
    } catch (error) {
        showLoading(false);
        searchInput.value = cleanTitle;
        performSearch(cleanTitle);
    }
};

window.showMALDetails = (malId) => {
    window.open(`https://myanimelist.net/anime/${malId}`, '_blank');
};

function createMALCardHtml(item, isMyList = false) {
    const malId = item.mal_id || item.node?.id;
    const title = item.title || item.node?.title;
    const image = item.images?.jpg?.large_image_url || item.node?.main_picture?.large || item.node?.main_picture?.medium || 'https://placehold.co/400x600?text=Sin+Imagen';
    const score = item.score || item.node?.mean || 'N/A';
    const episodes = item.episodes || item.node?.num_episodes || '?';
    const type = item.type || item.node?.type || 'TV';
    
    let statusBanner = '';
    let progressHtml = '';
    let actionBtnHtml = '';
    
    if (isMyList && item.list_status) {
        const status = item.list_status.status || '';
        const watched = item.list_status.num_episodes_watched || 0;
        const total = item.list_status.num_episodes || episodes;
        const statusLabels = {
            watching: 'Viendo',
            completed: 'Completado',
            on_hold: 'En Pausa',
            dropped: 'Abandonado',
            plan_to_watch: 'Por Ver'
        };
        const statusClass = status;
        const statusLabel = statusLabels[status] || status;
        statusBanner = `<div class="mal-status-banner ${statusClass}">${statusLabel}</div>`;
        
        const percent = total > 0 ? (watched / total) * 100 : 0;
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
    
    const safeCardTitle = (title || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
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

// Wire events for MAL Tabs
const malTabButtons = document.querySelectorAll('.mal-tab');
malTabButtons.forEach(btn => {
    btn.onclick = () => {
        currentMALTab = btn.dataset.tab;
        loadMALDashboard();
    };
});

// Wire events for MAL Search Bar & Autocomplete Suggestions
const malAutocompleteDropdown = document.getElementById('mal-autocomplete-dropdown');
let malAutocompleteTimer = null;

if (malSearchBtn && malSearchInput) {
    malSearchBtn.onclick = () => {
        if (malAutocompleteDropdown) malAutocompleteDropdown.style.display = 'none';
        currentMALTab = 'search';
        loadMALDashboard();
    };
    
    malSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            if (malAutocompleteDropdown) malAutocompleteDropdown.style.display = 'none';
            currentMALTab = 'search';
            loadMALDashboard();
        }
    });
}

if (malSearchInput && malAutocompleteDropdown) {
    malSearchInput.addEventListener('input', () => {
        clearTimeout(malAutocompleteTimer);
        const query = malSearchInput.value.trim();
        
        if (query.length < 3) {
            malAutocompleteDropdown.innerHTML = '';
            malAutocompleteDropdown.style.display = 'none';
            return;
        }
        
        malAutocompleteTimer = setTimeout(async () => {
            try {
                const res = await MAL.searchAnimeJikan(query);
                const results = res.data || [];
                
                if (results.length === 0) {
                    malAutocompleteDropdown.innerHTML = '<div class="mal-autocomplete-no-results">No se encontraron resultados</div>';
                    malAutocompleteDropdown.style.display = 'flex';
                    return;
                }
                
                // Show up to 7 recommendations
                const subset = results.slice(0, 7);
                
                malAutocompleteDropdown.innerHTML = subset.map(item => {
                    const id = item.mal_id;
                    const title = item.title;
                    const thumb = item.images?.jpg?.small_image_url || item.images?.jpg?.image_url || 'https://placehold.co/50x70?text=MAL';
                    const type = item.type || 'TV';
                    const score = item.score || 'N/A';
                    const episodes = item.episodes || '?';
                    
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
                }).join('');
                
                malAutocompleteDropdown.style.display = 'flex';
            } catch (err) {
                console.error("Autocomplete fetch error:", err);
            }
        }, 350); // 350ms debounce
    });

    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
        if (!malSearchInput.contains(e.target) && !malAutocompleteDropdown.contains(e.target)) {
            malAutocompleteDropdown.style.display = 'none';
        }
    });

    // Re-show dropdown on focus if it has items
    malSearchInput.addEventListener('focus', () => {
        if (malSearchInput.value.trim().length >= 3 && malAutocompleteDropdown.children.length > 0) {
            malAutocompleteDropdown.style.display = 'flex';
        }
    });
}

// Global functions for autocomplete triggers
window.selectMALAutocomplete = (title, malId) => {
    if (malSearchInput) {
        malSearchInput.value = title;
    }
    if (malAutocompleteDropdown) {
        malAutocompleteDropdown.style.display = 'none';
    }
    currentMALTab = 'search';
    loadMALDashboard();
};

// Global keyboard shortcuts (Ctrl+K or / focuses search, Ctrl+B toggles sidebar, S skips intro)
document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';
    if (e.ctrlKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        if (appSidebar) setSidebarCollapsed(!appSidebar.classList.contains('collapsed'));
        return;
    }
    if (!isTyping && e.key.toLowerCase() === 's' && playerModal.style.display === 'block') {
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
    if ((e.ctrlKey && e.key.toLowerCase() === 'k') || (!isTyping && e.key === '/' && playerModal.style.display !== 'block')) {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
    }
});

window.openAnimeOnMAL = (title, explicitMalId = null) => {
    const savedId = explicitMalId || localStorage.getItem(`mal-relation-${(title || '').toLowerCase().trim()}`);
    if (savedId) {
        window.open(`https://myanimelist.net/anime/${savedId}`, '_blank');
    } else {
        window.open(`https://myanimelist.net/anime.php?q=${encodeURIComponent(title || '')}&cat=anime`, '_blank');
    }
};

// Wire Discover filter controls
['disc-genre', 'disc-format', 'disc-status', 'disc-year', 'disc-sort'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
        el.onchange = () => {
            if (currentMALTab === 'discover') loadMALDashboard(true);
        };
    }
});
const discResetBtn = document.getElementById('disc-reset-btn');
if (discResetBtn) {
    discResetBtn.onclick = () => {
        ['disc-genre', 'disc-format', 'disc-status', 'disc-year'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        const sortEl = document.getElementById('disc-sort');
        if (sortEl) sortEl.value = 'POPULARITY_DESC';
        loadMALDashboard(true);
    };
}

// Wire new feature buttons
const surpriseMeBtn = document.getElementById('surprise-me-btn');
if (surpriseMeBtn) surpriseMeBtn.onclick = () => triggerSurpriseMe();

const refreshScheduleBtn = document.getElementById('refresh-schedule-btn');
if (refreshScheduleBtn) refreshScheduleBtn.onclick = () => renderScheduleView(true);

const exportBackupBtn = document.getElementById('settings-export-backup');
if (exportBackupBtn) exportBackupBtn.onclick = () => exportUserBackup();

const importBackupBtn = document.getElementById('settings-import-backup');
if (importBackupBtn) importBackupBtn.onclick = () => importUserBackup();

// ─── Settings: GitHub Releases Updater, Provider Domains & Diagnostics ───────
let latestUpdateInfo = null;

async function refreshSettingsSystemCards() {
    // 1. Updater config
    try {
        const cfg = await window.api.getUpdaterConfig?.();
        const verEl = document.getElementById('updater-version-label');
        const repoInput = document.getElementById('updater-repo-input');
        if (verEl && cfg?.currentVersion) verEl.textContent = `Versión instalada: v${cfg.currentVersion}`;
        if (repoInput && cfg?.repo && !repoInput.value) repoInput.value = cfg.repo;
    } catch (_) {}

    // 2. Provider domains
    try {
        const domCfg = await window.api.getProviderDomains?.();
        if (domCfg?.domains) {
            ['animeav1', 'tioanime', 'jkanime', 'monoschinos', 'animeflv'].forEach((id) => {
                const inp = document.getElementById(`dom-${id}`);
                if (inp) inp.value = domCfg.domains[id] || '';
            });
        }
        const remInp = document.getElementById('dom-remote-url');
        if (remInp && typeof domCfg?.remoteConfigUrl === 'string') {
            remInp.value = domCfg.remoteConfigUrl;
        }
    } catch (_) {}

    // 3. Diagnostics summary
    try {
        const rep = await window.api.getDiagReport?.();
        const metaEl = document.getElementById('diag-summary-meta');
        const preEl = document.getElementById('diag-logs-preview');
        if (metaEl && rep) {
            const browserName = rep.browser?.name ? `${rep.browser.name} ✓` : 'Chromium interno';
            metaEl.textContent = `v${rep.version} • Respaldo web: ${browserName} • ${rep.logs?.length || 0} eventos`;
        }
        if (preEl && rep && preEl.style.display !== 'none') {
            preEl.textContent = rep.formattedReport;
        }
    } catch (_) {}
}

async function triggerUpdateDownload(info) {
    if (!info) return;
    if (!info.downloadUrl) {
        if (info.htmlUrl) window.api.openExternalUrl?.(info.htmlUrl);
        return;
    }
    const progWrap = document.getElementById('updater-progress-wrap');
    const progFill = document.getElementById('updater-progress-fill');
    const progPct = document.getElementById('updater-progress-pct');
    const progTxt = document.getElementById('updater-progress-text');
    const dlBtn = document.getElementById('updater-download-btn');
    const bannerBtn = document.getElementById('update-banner-install-btn');

    if (progWrap) progWrap.style.display = 'block';
    if (dlBtn) { dlBtn.disabled = true; dlBtn.textContent = 'Descargando...'; }
    if (bannerBtn) { bannerBtn.disabled = true; bannerBtn.textContent = 'Descargando...'; }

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
        showToast('Error al descargar actualización: ' + (res?.error || 'Desconocido'), 'error');
        if (dlBtn) { dlBtn.disabled = false; dlBtn.textContent = '⬇ Descargar e Instalar Actualización'; }
        if (bannerBtn) { bannerBtn.disabled = false; bannerBtn.textContent = '⬇ Actualizar ahora'; }
    } else {
        showToast('Instalador listo — iniciando actualización...', 'success');
    }
}

async function runUpdateCheck(silent = false) {
    const repoInput = document.getElementById('updater-repo-input');
    const statusEl = document.getElementById('updater-status-msg');
    const dlBtn = document.getElementById('updater-download-btn');
    const checkBtn = document.getElementById('updater-check-btn');
    const banner = document.getElementById('update-available-banner');
    const bannerTitle = document.getElementById('update-banner-title');
    const bannerSub = document.getElementById('update-banner-sub');

    const repoOverride = repoInput?.value?.trim() || undefined;
    if (!silent && checkBtn) checkBtn.disabled = true;
    if (!silent && statusEl) statusEl.textContent = 'Buscando nueva versión en GitHub...';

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
                dlBtn.style.display = 'inline-flex';
                dlBtn.textContent = res.downloadUrl
                    ? `⬇ Descargar e instalar v${res.latestVersion}`
                    : `↗ Abrir Release v${res.latestVersion} en GitHub`;
                dlBtn.onclick = () => triggerUpdateDownload(res);
            }
            if (banner) {
                if (bannerTitle) bannerTitle.textContent = `🚀 Nueva versión v${res.latestVersion} disponible`;
                if (bannerSub) bannerSub.textContent = res.releaseName || 'Descarga e instala la actualización en 1 clic.';
                banner.style.display = 'flex';
            }
            if (!silent) showToast(`🚀 Nueva versión v${res.latestVersion} disponible`, 'success');
        } else {
            if (!silent && statusEl) statusEl.textContent = res.message || `✓ Estás al día (v${res.currentVersion}).`;
            if (dlBtn) dlBtn.style.display = 'none';
            if (!silent) showToast(`Estás en la última versión (v${res.currentVersion})`, 'info');
        }
    } finally {
        if (!silent && checkBtn) checkBtn.disabled = false;
    }
}

const updaterCheckBtn = document.getElementById('updater-check-btn');
if (updaterCheckBtn) updaterCheckBtn.onclick = () => runUpdateCheck(false);

const updateBannerInstallBtn = document.getElementById('update-banner-install-btn');
if (updateBannerInstallBtn) updateBannerInstallBtn.onclick = () => triggerUpdateDownload(latestUpdateInfo);

const updateBannerDismissBtn = document.getElementById('update-banner-dismiss-btn');
if (updateBannerDismissBtn) {
    updateBannerDismissBtn.onclick = () => {
        const b = document.getElementById('update-available-banner');
        if (b) b.style.display = 'none';
    };
}

// Provider Domains controls
const domSaveBtn = document.getElementById('dom-save-btn');
if (domSaveBtn) {
    domSaveBtn.onclick = async () => {
        const domains = {};
        ['animeav1', 'tioanime', 'jkanime', 'monoschinos', 'animeflv'].forEach((id) => {
            const val = document.getElementById(`dom-${id}`)?.value?.trim();
            if (val) domains[id] = val;
        });
        const remoteConfigUrl = document.getElementById('dom-remote-url')?.value?.trim() || '';
        const res = await window.api.saveProviderDomains?.({ domains, remoteConfigUrl });
        if (res?.ok) {
            searchCache.clear();
            animeInfoCache.clear();
            showToast('💾 Dominios guardados y aplicados', 'success');
            refreshSettingsSystemCards();
        }
    };
}

const domResetBtn = document.getElementById('dom-reset-btn');
if (domResetBtn) {
    domResetBtn.onclick = async () => {
        const res = await window.api.resetProviderDomains?.();
        if (res?.ok) {
            searchCache.clear();
            animeInfoCache.clear();
            showToast('↺ Dominios restablecidos por defecto', 'info');
            refreshSettingsSystemCards();
        }
    };
}

const domSyncRemoteBtn = document.getElementById('dom-sync-remote-btn');
if (domSyncRemoteBtn) {
    domSyncRemoteBtn.onclick = async () => {
        const url = document.getElementById('dom-remote-url')?.value?.trim() || '';
        if (!url) {
            showToast('Escribe la URL del archivo JSON de dominios primero.', 'warning');
            return;
        }
        domSyncRemoteBtn.disabled = true;
        try {
            const res = await window.api.syncRemoteDomains?.(url);
            if (res?.ok) {
                searchCache.clear();
                animeInfoCache.clear();
                showToast('🔄 Dominios sincronizados desde el enlace remoto', 'success');
                refreshSettingsSystemCards();
            } else {
                showToast('Error al sincronizar: ' + (res?.error || 'Inválido'), 'error');
            }
        } finally {
            domSyncRemoteBtn.disabled = false;
        }
    };
}

// Diagnostics controls
const diagCopyBtn = document.getElementById('diag-copy-btn');
if (diagCopyBtn) {
    diagCopyBtn.onclick = async () => {
        try {
            const rep = await window.api.getDiagReport?.();
            if (rep?.formattedReport) {
                await navigator.clipboard.writeText(rep.formattedReport);
                showToast('📋 Reporte de diagnóstico copiado al portapapeles', 'success');
            }
        } catch (e) {
            showToast('Error al copiar reporte: ' + e.message, 'error');
        }
    };
}

const diagToggleLogsBtn = document.getElementById('diag-toggle-logs-btn');
if (diagToggleLogsBtn) {
    diagToggleLogsBtn.onclick = async () => {
        const pre = document.getElementById('diag-logs-preview');
        if (!pre) return;
        const visible = pre.style.display !== 'none';
        if (visible) {
            pre.style.display = 'none';
            diagToggleLogsBtn.textContent = '👁 Ver logs';
        } else {
            const rep = await window.api.getDiagReport?.();
            pre.textContent = rep?.formattedReport || 'Sin eventos registrados.';
            pre.style.display = 'block';
            diagToggleLogsBtn.textContent = '🙈 Ocultar logs';
        }
    };
}

const diagClearBtn = document.getElementById('diag-clear-btn');
if (diagClearBtn) {
    diagClearBtn.onclick = async () => {
        await window.api.clearDiagLogs?.();
        showToast('Logs limpiados', 'info');
        refreshSettingsSystemCards();
    };
}

// Initializations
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

// Check favorites for new episodes & GitHub Releases silently after initial render
setTimeout(() => {
    if (navigator.onLine) {
        checkFavoritesForNewEpisodes();
        runUpdateCheck(true);
    }
}, 3500);


