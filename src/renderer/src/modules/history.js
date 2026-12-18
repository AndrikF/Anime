export let history = JSON.parse(localStorage.getItem('anime-history') || '[]');
export let watchedEpisodes = JSON.parse(localStorage.getItem('watched-episodes') || '[]');
export let episodeProgress = JSON.parse(localStorage.getItem('episode-progress') || '{}');

export function formatPlaybackTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function getEpisodeProgress(url) {
    if (!url) return null;
    const entry = episodeProgress[url];
    if (!entry || !Number.isFinite(entry.currentTime) || !Number.isFinite(entry.duration) || entry.duration <= 0) {
        return null;
    }
    return entry;
}

export function saveEpisodeProgress(url, currentTime, duration) {
    if (!url || !Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 30) return null;
    if (currentTime < 5) return null;

    const percent = Math.min(100, Math.max(0, Math.round((currentTime / duration) * 100)));
    const entry = {
        currentTime: Math.floor(currentTime),
        duration: Math.floor(duration),
        percent,
        updatedAt: Date.now()
    };
    episodeProgress[url] = entry;
    localStorage.setItem('episode-progress', JSON.stringify(episodeProgress));
    return entry;
}

export function clearEpisodeProgress(url) {
    if (!url || !episodeProgress[url]) return;
    delete episodeProgress[url];
    localStorage.setItem('episode-progress', JSON.stringify(episodeProgress));
}

export function addToHistory(anime, onUpdate) {
    if (!anime || !anime.url || !anime.title) return;
    history = history.filter(h => h.url !== anime.url);
    history.unshift({
        title: anime.title,
        url: anime.url,
        image: anime.image,
        type: anime.type || 'Anime',
        source: anime.source || 'JSON',
        timestamp: Date.now()
    });
    if (history.length > 50) history.pop();
    localStorage.setItem('anime-history', JSON.stringify(history));
    if (onUpdate) onUpdate();
}

export function deleteHistoryItem(url, onUpdate) {
    history = history.filter(h => h.url !== url);
    localStorage.setItem('anime-history', JSON.stringify(history));
    
    // Eliminar también los episodios vistos y progreso guardado de este anime
    try {
        const cleanUrl = url.replace(/\/$/, "");
        const slug = cleanUrl.split('/').pop();
        if (slug) {
            watchedEpisodes = watchedEpisodes.filter(epUrl => !epUrl.includes(slug));
            localStorage.setItem('watched-episodes', JSON.stringify(watchedEpisodes));
            for (const key of Object.keys(episodeProgress)) {
                if (key.includes(slug)) delete episodeProgress[key];
            }
            localStorage.setItem('episode-progress', JSON.stringify(episodeProgress));
        }
    } catch(e) {}

    if (onUpdate) onUpdate();
}

export function clearHistory(onUpdate) {
    history = [];
    watchedEpisodes = [];
    episodeProgress = {};
    localStorage.setItem('anime-history', JSON.stringify(history));
    localStorage.setItem('watched-episodes', JSON.stringify(watchedEpisodes));
    localStorage.setItem('episode-progress', JSON.stringify(episodeProgress));
    if (onUpdate) onUpdate();
}

export function markEpisodeWatched(url, onUpdate) {
    clearEpisodeProgress(url);
    if (!watchedEpisodes.includes(url)) {
        watchedEpisodes.push(url);
        localStorage.setItem('watched-episodes', JSON.stringify(watchedEpisodes));
        if (onUpdate) onUpdate();
    }
}

export function toggleEpisodeWatched(url, onUpdate) {
    const idx = watchedEpisodes.indexOf(url);
    if (idx === -1) {
        watchedEpisodes.push(url);
        clearEpisodeProgress(url);
    } else {
        watchedEpisodes.splice(idx, 1);
    }
    localStorage.setItem('watched-episodes', JSON.stringify(watchedEpisodes));
    if (onUpdate) onUpdate();
}

export function markEpisodesWatchedBatch(urls, onUpdate) {
    let changed = false;
    for (const url of urls) {
        clearEpisodeProgress(url);
        if (!watchedEpisodes.includes(url)) {
            watchedEpisodes.push(url);
            changed = true;
        }
    }
    if (changed) {
        localStorage.setItem('watched-episodes', JSON.stringify(watchedEpisodes));
    }
    if (onUpdate) onUpdate();
}

export function unmarkEpisodesWatchedBatch(urls, onUpdate) {
    const removeSet = new Set(urls);
    const before = watchedEpisodes.length;
    watchedEpisodes = watchedEpisodes.filter((u) => !removeSet.has(u));
    if (watchedEpisodes.length !== before) {
        localStorage.setItem('watched-episodes', JSON.stringify(watchedEpisodes));
    }
    if (onUpdate) onUpdate();
}
