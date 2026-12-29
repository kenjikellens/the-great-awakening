/**
 * Search interactions for Home suggestions and the Results view.
 */
const SEARCH_SUGGESTION_LIMIT = 6;

const escapeSearchHtml = (value) => String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const getSearchRoute = (query) => `#results/${encodeURIComponent(String(query || '').trim())}`;

// Renders autocomplete suggestion buttons below an active search input.
const renderSuggestionItems = (container, items, query) => {
    if (!container) return;

    if (!query.trim()) {
        container.innerHTML = '';
        container.hidden = true;
        return;
    }

    if (!items.length) {
        container.innerHTML = `<div class="search-suggestions-empty" role="status">No matching dossiers found.</div>`;
        container.hidden = false;
        return;
    }

    container.innerHTML = items.map((item) => `
        <button
            type="button"
            class="search-suggestion"
            data-dossier-id="${escapeSearchHtml(item.id)}"
            aria-label="Open ${escapeSearchHtml(item.title)}"
        >
            <span class="search-suggestion-title">${escapeSearchHtml(item.title)}</span>
            <span class="search-suggestion-cat">${escapeSearchHtml(item.category)}</span>
        </button>
    `).join('');
    container.hidden = false;
};

// Renders matching dossier result cards on the dedicated Results view.
const renderResultsList = (container, items, query) => {
    if (!container) return;
    const normalizedQuery = String(query || '').trim();

    if (!normalizedQuery) {
        container.innerHTML = `
            <div class="results-empty content-card">
                <h2 class="u-mb-1">Search the archive</h2>
                <p class="u-text-muted">Enter a title, topic, country, or keyword above and press Enter.</p>
            </div>
        `;
        return;
    }

    if (!items.length) {
        container.innerHTML = `
            <div class="results-empty content-card">
                <h2 class="u-mb-1">No matching records</h2>
                <p class="u-text-muted">Try a broader keyword, category, or browse the <a href="#dossiers">Dossier Index</a>.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = items.map((item) => `
        <article class="search-result-card">
            <div class="search-result-card__body">
                <span class="archive-card-category">${escapeSearchHtml(item.category || 'Archive Record')}</span>
                <h2 class="search-result-title">${escapeSearchHtml(item.title)}</h2>
                <p class="search-result-summary">${escapeSearchHtml(item.summary)}</p>
            </div>
            <div class="search-result-card__actions">
                <a href="#dossier/${escapeSearchHtml(item.id)}" class="btn-action card-link">Read Dossier</a>
            </div>
        </article>
    `).join('');
};

const navigateToResults = (query) => {
    const trimmed = String(query || '').trim();
    if (!trimmed) return;
    window.location.hash = getSearchRoute(trimmed);
};

// Initializes live search suggestions, keyboard navigation, and `/` focus shortcut on Home.
const initDossierSearch = () => {
    const searchInput = document.getElementById('dossier-search');
    const searchForm = document.getElementById('hero-search-form');
    const suggestionContainer = document.getElementById('home-search-suggestions');
    if (!searchInput || searchInput.dataset.searchInitialized === 'true') return;
    searchInput.dataset.searchInitialized = 'true';

    let activeIndex = -1;

    const closeSuggestions = () => {
        if (suggestionContainer) suggestionContainer.hidden = true;
        searchInput.setAttribute('aria-expanded', 'false');
        activeIndex = -1;
    };

    const syncHighlight = () => {
        if (!suggestionContainer) return;
        const buttons = [...suggestionContainer.querySelectorAll('.search-suggestion')];
        buttons.forEach((btn, idx) => btn.classList.toggle('is-active', idx === activeIndex));
    };

    const updateSuggestions = async () => {
        const query = searchInput.value;
        const matches = await DossierManager.searchDossiers(query, { limit: SEARCH_SUGGESTION_LIMIT });
        activeIndex = -1;
        renderSuggestionItems(suggestionContainer, matches, query);
        searchInput.setAttribute('aria-expanded', matches.length > 0 ? 'true' : 'false');
    };

    if (searchForm) {
        searchForm.addEventListener('submit', (event) => {
            event.preventDefault();
            closeSuggestions();
            navigateToResults(searchInput.value);
        });
    }

    searchInput.addEventListener('input', updateSuggestions);
    searchInput.addEventListener('keydown', (event) => {
        const buttons = suggestionContainer ? [...suggestionContainer.querySelectorAll('.search-suggestion')] : [];
        if (event.key === 'ArrowDown' && buttons.length > 0) {
            event.preventDefault();
            activeIndex = (activeIndex + 1) % buttons.length;
            syncHighlight();
        } else if (event.key === 'ArrowUp' && buttons.length > 0) {
            event.preventDefault();
            activeIndex = (activeIndex - 1 + buttons.length) % buttons.length;
            syncHighlight();
        } else if (event.key === 'Enter') {
            event.preventDefault();
            if (activeIndex >= 0 && buttons[activeIndex]) {
                const targetId = buttons[activeIndex].dataset.dossierId;
                closeSuggestions();
                window.location.hash = `#dossier/${targetId}`;
                return;
            }
            closeSuggestions();
            navigateToResults(searchInput.value);
        } else if (event.key === 'Escape') {
            closeSuggestions();
        }
    });

    if (suggestionContainer) {
        suggestionContainer.addEventListener('click', (event) => {
            const button = event.target.closest('[data-dossier-id]');
            if (!button) return;
            closeSuggestions();
            window.location.hash = `#dossier/${button.dataset.dossierId}`;
        });
    }

    document.addEventListener('click', (event) => {
        if (!searchInput.contains(event.target) && suggestionContainer && !suggestionContainer.contains(event.target)) {
            closeSuggestions();
        }
    });

    if (!window._tgaSlashShortcutBound) {
        window._tgaSlashShortcutBound = true;
        document.addEventListener('keydown', (event) => {
            if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
            const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
            const homeInput = document.getElementById('dossier-search');
            if (homeInput) {
                event.preventDefault();
                homeInput.focus();
            }
        });
    }
};

// Initializes the dedicated Results view search bar and live list rendering.
const initResultsSearch = async (query = '') => {
    const searchInput = document.getElementById('results-search');
    const resultsContainer = document.getElementById('results-list');
    const resultsCount = document.getElementById('results-count');
    const resultsQuery = document.getElementById('results-query');
    const suggestionContainer = document.getElementById('results-search-suggestions');

    if (!searchInput || !resultsContainer || searchInput.dataset.searchInitialized === 'true') return;
    searchInput.dataset.searchInitialized = 'true';

    const renderCurrentResults = async () => {
        const currentQuery = searchInput.value;
        const matches = await DossierManager.searchDossiers(currentQuery);
        renderResultsList(resultsContainer, matches, currentQuery);

        if (resultsCount) {
            resultsCount.textContent = currentQuery.trim()
                ? `${matches.length} result${matches.length === 1 ? '' : 's'}`
                : '0 results';
        }
        if (resultsQuery) {
            resultsQuery.textContent = currentQuery.trim() || 'Search';
        }
        if (suggestionContainer) {
            const suggestionMatches = await DossierManager.searchDossiers(currentQuery, { limit: SEARCH_SUGGESTION_LIMIT });
            renderSuggestionItems(suggestionContainer, suggestionMatches, currentQuery);
        }
    };

    searchInput.value = query;
    searchInput.addEventListener('input', renderCurrentResults);
    searchInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            if (suggestionContainer) suggestionContainer.hidden = true;
            navigateToResults(searchInput.value);
        } else if (event.key === 'Escape' && suggestionContainer) {
            suggestionContainer.hidden = true;
        }
    });

    if (suggestionContainer) {
        suggestionContainer.addEventListener('click', (event) => {
            const button = event.target.closest('[data-dossier-id]');
            if (!button) return;
            suggestionContainer.hidden = true;
            window.location.hash = `#dossier/${button.dataset.dossierId}`;
        });
    }

    await renderCurrentResults();
};

// Connects the legend search input to DossierManager filtering.
const initLegendSearch = () => {
    const legendSearchInput = document.getElementById('legend-search');
    if (!legendSearchInput || legendSearchInput.dataset.searchInitialized === 'true') return;
    legendSearchInput.dataset.searchInitialized = 'true';

    legendSearchInput.addEventListener('input', (event) => {
        DossierManager.executeSearch(event.target.value, 'legend');
    });
};

window.initDossierSearch = initDossierSearch;
window.initResultsSearch = initResultsSearch;
window.initLegendSearch = initLegendSearch;

document.addEventListener('DOMContentLoaded', () => {
    initDossierSearch();
    initLegendSearch();
});
