export function showLoading(show) {
    const loadingOverlay = document.getElementById('loading-overlay');
    if (show) loadingOverlay.classList.add('active');
    else loadingOverlay.classList.remove('active');
}

export function scrollToTop() {
    const mainWrapper = document.querySelector('.main-wrapper');
    if (mainWrapper) {
        mainWrapper.scrollTo({ top: 0, behavior: 'smooth' });
    }
}
