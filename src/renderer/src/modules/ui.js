import { isFavorite } from './favorites.js';
import { history } from './history.js';
import { favoriteNewEpisodeAlerts, getLocalAnimeRating, LOCAL_STATUS_META } from './features.js';

export function createAnimeCardHtml(anime, isHistoryContext = false) {
    const isWatched = history.some(h => h.url === anime.url);
    const newEpsCount = favoriteNewEpisodeAlerts.get(anime.url) || 0;
    const localRate = getLocalAnimeRating(anime);
    const localStatusInfo = localRate.status ? LOCAL_STATUS_META[localRate.status] : null;
    const safeUrl = (anime.url || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const safeTitleAttr = (anime.title || '').replace(/"/g, '&quot;');
    const sourceLabel = anime.source && !['json', 'html'].includes(String(anime.source).toLowerCase()) ? anime.source : '';
    const deleteBtn = isHistoryContext ? `
        <button class="delete-history-btn" onclick="event.stopPropagation(); window.deleteHistoryItem('${safeUrl}')" title="Borrar del historial">
            <svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
        </button>
    ` : '';

    const leftBadge = newEpsCount > 0
        ? `<span class="card-badge card-badge-new">+${newEpsCount} nuevo${newEpsCount > 1 ? 's' : ''}</span>`
        : (localRate.rating > 0
            ? `<span class="card-badge card-badge-rating">★ ${localRate.rating}</span>`
            : (isWatched ? '<span class="card-badge card-badge-watched">✓ Visto</span>' : '<span></span>'));

    const rightBadge = localStatusInfo
        ? `<span class="card-badge card-badge-status" style="border-color:${localStatusInfo.color}66;color:${localStatusInfo.color};">${localStatusInfo.icon} ${localStatusInfo.label}</span>`
        : (sourceLabel ? `<span class="card-badge card-badge-source">${sourceLabel}</span>` : '');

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
                        <span class="type-pill">${anime.type || 'Anime'}</span>
                        ${anime.year ? `<span class="year-pill">• ${anime.year}</span>` : ''}
                    </div>
                </div>
            </div>
        </div>
    `;
}

export function renderResults(results, targetGrid, currentPage, resultsPerPage, infoId) {
    targetGrid.innerHTML = '';
    
    if (results.length === 0) {
        targetGrid.innerHTML = '<p class="no-results">No se encontraron resultados.</p>';
        const info = document.getElementById(infoId);
        if (info) info.innerText = `Página 0 de 0`;
        return;
    }

    const totalPages = Math.ceil(results.length / resultsPerPage);
    const start = (currentPage - 1) * resultsPerPage;
    const end = start + resultsPerPage;
    const paginatedResults = results.slice(start, end);

    targetGrid.innerHTML = paginatedResults.map(anime => createAnimeCardHtml(anime)).join('');

    const info = document.getElementById(infoId);
    if (info) info.innerText = `Página ${currentPage} de ${totalPages}`;
}

/**
 * Renders skeleton loading placeholders in a grid container.
 * @param {HTMLElement} container - The target grid container
 * @param {number} count - Number of skeleton cards to show
 */
export function renderSkeleton(container, count = 12) {
    container.innerHTML = Array.from({ length: count }, () => `
        <div class="anime-card skeleton-card">
            <div class="skeleton skeleton-img"></div>
            <div class="info">
                <div class="skeleton skeleton-title"></div>
                <div class="skeleton skeleton-meta"></div>
            </div>
        </div>
    `).join('');
}

/**
 * Builds the HTML for an episode's download button slot.
 * Includes data attributes for targeted updates (no full re-render needed).
 * @param {Object} ep - Episode object {url, number}
 * @param {string} animeTitle - The anime title
 * @param {boolean} isDownloaded - Whether this ep is already downloaded
 * @param {Object|null} downloadState - Active download state {progress}
 */
export function buildEpisodeDownloadSlot(ep, animeTitle, isDownloaded, downloadState) {
    const key = `${animeTitle}-${ep.number}`;
    let inner = '';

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
        const safeUrl = (ep.url || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const safeTitle = (animeTitle || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
        inner = `
        <button class="btn-download" onclick="window.startDownload('${safeUrl}', '${safeTitle}', ${ep.number})" title="Descargar">
            <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
        </button>`;
    }

    const attrTitle = (animeTitle || '').replace(/"/g, '&quot;');
    return `<div class="ep-dl-slot" data-ep-url="${ep.url}" data-anime-title="${attrTitle}">${inner}</div>`;
}
