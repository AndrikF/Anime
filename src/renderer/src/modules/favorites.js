export let favorites = JSON.parse(localStorage.getItem('anime-favorites') || '[]');

export function toggleFavorite(anime, currentAnimeData, providerValue, onUpdate) {
    const data = anime || currentAnimeData;
    if (!data) return;
    
    const index = favorites.findIndex(f => f.url === data.url);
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
    localStorage.setItem('anime-favorites', JSON.stringify(favorites));
    if (onUpdate) onUpdate();
}

export function isFavorite(url) {
    return favorites.some(f => f.url === url);
}
