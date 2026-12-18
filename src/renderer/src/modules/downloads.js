const MAX_CONCURRENT_DOWNLOADS = 2;
const downloadQueue = [];
const activeIntervals = new Map();
let runningDownloadCount = 0;

export function notifyDownloadStateChanged() {
    const badge = document.getElementById('downloads-nav-badge');
    const active = window.activeDownloads || {};
    const count = Object.keys(active).length;
    if (badge) {
        badge.textContent = String(count);
        badge.style.display = count > 0 ? 'inline-flex' : 'none';
    }
    if (typeof window.renderActiveDownloadsPanel === 'function') {
        window.renderActiveDownloadsPanel();
    }
}

export function startDownload(url, animeTitle, epNumber, currentAnimeData, megaChecked) {
    const preferredVariant = localStorage.getItem('preferred-variant') || 'SUB';
    const key = `${animeTitle}-${epNumber}`;

    window.activeDownloads = window.activeDownloads || {};
    if (window.activeDownloads[key]) return; // already queued or running

    window.activeDownloads[key] = {
        status: 'queued',
        progress: 0,
        animeTitle,
        epNumber,
        url,
        variant: preferredVariant,
        megaChecked: Boolean(megaChecked)
    };

    updateEpisodeButton(animeTitle, epNumber, 'preparing', 0);
    notifyDownloadStateChanged();

    downloadQueue.push(key);
    processDownloadQueue();
}

export function cancelDownload(key) {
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
    updateEpisodeButton(item.animeTitle, item.epNumber, 'idle', 0);
    showToast(`Descarga cancelada: ${item.animeTitle} Ep. ${item.epNumber}`, 'info');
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
        item.status = 'preparing';
        item.progress = 0;
        notifyDownloadStateChanged();

        window.api.downloadEpisode({
            url: item.url,
            variant: item.variant,
            includeMega: item.megaChecked
        }).then(response => {
            if (!window.activeDownloads?.[key]) {
                // Cancelled while starting
                runningDownloadCount = Math.max(0, runningDownloadCount - 1);
                processDownloadQueue();
                return;
            }
            showToast(`Descarga iniciada: ${item.animeTitle} Ep. ${item.epNumber}`, 'info');
            trackDownloadSilently(response.id, key, item.animeTitle, item.epNumber, item.url);
        }).catch(error => {
            console.error('Download error:', error);
            runningDownloadCount = Math.max(0, runningDownloadCount - 1);
            if (window.activeDownloads?.[key]) {
                showToast(`Error al iniciar descarga: ${error.message}`, 'error');
                delete window.activeDownloads[key];
                updateEpisodeButton(item.animeTitle, item.epNumber, 'idle', 0);
                notifyDownloadStateChanged();
            }
            processDownloadQueue();
        });
    }
}

/**
 * Updates only the download button of a specific episode without re-rendering the full list.
 */
function updateEpisodeButton(animeTitle, epNumber, status, progress) {
    const key = `${animeTitle}-${epNumber}`;
    const epItem = document.querySelector(`[data-ep-key="${CSS.escape(key)}"]`);
    if (!epItem) return;

    const btnSlot = epItem.querySelector('.ep-dl-slot');
    if (!btnSlot) return;

    if (status === 'preparing' || status === 'downloading') {
        btnSlot.innerHTML = `
        <button class="btn-download downloading" disabled title="Descargando (${progress}%)">
            <svg class="spin" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 2a10 10 0 0 0-10 10a10 10 0 0 0 10 10a10 10 0 0 0 10-10A10 10 0 0 0 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8s8 3.59 8 8s-3.59 8-8 8zm.5-13H11v6l5.25 3.15l.75-1.23L12.5 12.5V7z"/></svg>
            <span style="font-size:10px;font-weight:bold;margin-left:2px;">${progress}%</span>
        </button>`;
    } else if (status === 'downloaded') {
        btnSlot.innerHTML = `
        <button class="btn-download" style="color:#ff4444;border-color:rgba(255,68,68,0.3);" onclick="window.deleteLocalEpisode(${epNumber}, this)" title="Eliminar archivo descargado">
            <svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
        </button>`;
        epItem.classList.add('downloaded');
    } else {
        const epUrl = (btnSlot.dataset.epUrl || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const title = (btnSlot.dataset.animeTitle || animeTitle || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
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

            if (status.status === 'completed' || status.progress >= 100) {
                clearInterval(interval);
                activeIntervals.delete(key);
                runningDownloadCount = Math.max(0, runningDownloadCount - 1);
                delete window.activeDownloads[key];
                showToast(`¡Descarga terminada!: ${animeTitle} Ep. ${epNumber}`, 'success');
                updateEpisodeButton(animeTitle, epNumber, 'downloaded', 100);
                notifyDownloadStateChanged();
                if (typeof window.refreshDownloadsView === 'function') {
                    window.refreshDownloadsView();
                }
                processDownloadQueue();
            } else if (status.status === 'failed') {
                clearInterval(interval);
                activeIntervals.delete(key);
                runningDownloadCount = Math.max(0, runningDownloadCount - 1);
                delete window.activeDownloads[key];
                showToast(`Error en descarga: ${animeTitle} Ep. ${epNumber}`, 'error');
                updateEpisodeButton(animeTitle, epNumber, 'idle', 0);
                notifyDownloadStateChanged();
                processDownloadQueue();
            } else {
                const prog = Math.round(status.progress || 0);
                window.activeDownloads[key] = {
                    ...window.activeDownloads[key],
                    status: status.status || 'downloading',
                    progress: prog,
                    animeTitle,
                    epNumber,
                    url
                };
                updateEpisodeButton(animeTitle, epNumber, 'downloading', prog);
                notifyDownloadStateChanged();
            }
        } catch (error) {
            console.error('Track error:', error);
        }
    }, 2000);

    activeIntervals.set(key, interval);
}

/**
 * Shows a toast notification with type: 'success' | 'error' | 'info' | 'warning'
 */
export function showToast(message, type = 'info') {
    const existing = document.querySelector(`.toast-notification.toast-${type}`);
    if (existing) existing.remove();

    const icons = {
        success: '✅',
        error: '❌',
        info: '💬',
        warning: '⚠️'
    };

    const toast = document.createElement('div');
    toast.className = `toast-notification toast-${type}`;
    toast.innerHTML = `<span class="toast-icon">${icons[type] || '💬'}</span><span>${message}</span>`;
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
        requestAnimationFrame(() => toast.classList.add('show'));
    });

    const duration = type === 'error' ? 5000 : 3800;
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 500);
    }, duration);
}
