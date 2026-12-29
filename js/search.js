/**
 * Search interactions for Home suggestions, Results view, and Dossier Index.
 */
const SEARCH_SUGGESTION_LIMIT = 6;

const escapeSearchHtml = (value) => String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const getSearchRoute = (query) => {
    const trimmed = String(query || '').trim();
    return trimmed ? `#results/${encodeURIComponent(trimmed)}` : '#results';
};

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

// Renders domain quick-links when Archive Search opens without an active query.
const renderArchiveStarter = (container, allDossiers) => {
    const counts = new Map();
    (allDossiers || []).forEach((item) => {
        const cat = item.category || 'Uncategorized';
        counts.set(cat, (counts.get(cat) || 0) + 1);
    });

    const domains = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!domains.length) {
        container.innerHTML = `
            <div class="results-empty-state">
                <p>Enter a program, agency, or jurisdiction above to search the archive.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="results-starter">
            <h2 class="section-title">Browse by Subject Domain</h2>
            <div class="results-domain-grid">
                ${domains.map(([domain, count]) => `
                    <a href="#dossiers?category=${encodeURIComponent(domain)}" class="results-domain-link">
                        <span class="results-domain-name">${escapeSearchHtml(domain)}</span>
                        <span class="results-domain-count">${count} ${count === 1 ? 'dossier' : 'dossiers'}</span>
                    </a>
                `).join('')}
            </div>
        </div>
    `;
};

// Renders matching dossier result cards on the Archive Search view.
const renderResultsList = (container, items, query, allDossiers = []) => {
    if (!container) return;
    const normalizedQuery = String(query || '').trim();

    if (!normalizedQuery) {
        renderArchiveStarter(container, allDossiers);
        return;
    }

    if (!items.length) {
        container.innerHTML = `
            <div class="results-empty-state">
                <p>No dossiers matched <strong>${escapeSearchHtml(normalizedQuery)}</strong>. Try a shorter term, or look through the <a href="#dossiers">Dossier Index</a>.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = items.map((item) => {
        const places = Array.isArray(item.place) && item.place.length ? item.place.join(', ') : '';
        const metaParts = [places, item.lastModified].filter(Boolean);
        return `
            <article class="search-result-card">
                <div class="search-result-card__meta">
                    <span class="archive-card-category">${escapeSearchHtml(item.category || 'Archive Record')}</span>
                    ${metaParts.length ? `<span class="search-result-submeta">${escapeSearchHtml(metaParts.join(' · '))}</span>` : ''}
                </div>
                <h2 class="search-result-title">
                    <a href="#dossier/${escapeSearchHtml(item.id)}" class="info-card-title-link">${escapeSearchHtml(item.title)}</a>
                </h2>
                <p class="search-result-summary">${escapeSearchHtml(item.summary)}</p>
                <a href="#dossier/${escapeSearchHtml(item.id)}" class="card-link card-link--static">Read dossier <span aria-hidden="true">&rarr;</span></a>
            </article>
        `;
    }).join('');
};

const navigateToResults = (query) => {
    window.location.hash = getSearchRoute(query);
};

// Binds shared keyboard navigation and suggestion click handlers for an autocomplete box.
const bindSuggestionControls = (inputEl, suggestionContainer, onSubmitQuery) => {
    let activeIndex = -1;

    const closeSuggestions = () => {
        if (suggestionContainer) suggestionContainer.hidden = true;
        inputEl.setAttribute('aria-expanded', 'false');
        activeIndex = -1;
    };

    const syncHighlight = () => {
        if (!suggestionContainer) return;
        const buttons = [...suggestionContainer.querySelectorAll('.search-suggestion')];
        buttons.forEach((btn, idx) => btn.classList.toggle('is-active', idx === activeIndex));
    };

    inputEl.addEventListener('keydown', (event) => {
        const isVisible = suggestionContainer && !suggestionContainer.hidden;
        const buttons = isVisible ? [...suggestionContainer.querySelectorAll('.search-suggestion')] : [];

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
            onSubmitQuery(inputEl.value);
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
        if (!inputEl.contains(event.target) && suggestionContainer && !suggestionContainer.contains(event.target)) {
            closeSuggestions();
        }
    });

    return {
        closeSuggestions,
        resetActive: () => { activeIndex = -1; }
    };
};

// Initializes live search suggestions, keyboard navigation, and `/` focus shortcut on Home.
const initDossierSearch = () => {
    const searchInput = document.getElementById('dossier-search');
    const searchForm = document.getElementById('hero-search-form');
    const suggestionContainer = document.getElementById('home-search-suggestions');
    if (!searchInput || searchInput.dataset.searchInitialized === 'true') return;
    searchInput.dataset.searchInitialized = 'true';

    const controls = bindSuggestionControls(searchInput, suggestionContainer, navigateToResults);

    const updateSuggestions = async () => {
        const query = searchInput.value;
        const matches = await DossierManager.searchDossiers(query, { limit: SEARCH_SUGGESTION_LIMIT });
        controls.resetActive();
        renderSuggestionItems(suggestionContainer, matches, query);
        searchInput.setAttribute('aria-expanded', matches.length > 0 ? 'true' : 'false');
    };

    if (searchForm) {
        searchForm.addEventListener('submit', (event) => {
            event.preventDefault();
            controls.closeSuggestions();
            navigateToResults(searchInput.value);
        });
    }

    searchInput.addEventListener('input', updateSuggestions);

    if (!window._tgaSlashShortcutBound) {
        window._tgaSlashShortcutBound = true;
        document.addEventListener('keydown', (event) => {
            if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
            const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
            const targetInput = document.getElementById('dossier-search') || document.getElementById('results-search');
            if (targetInput) {
                event.preventDefault();
                targetInput.focus();
            }
        });
    }
};

// Initializes the Archive Search view without auto-opening suggestions on route load.
const initResultsSearch = async (query = '') => {
    const searchInput = document.getElementById('results-search');
    const searchForm = document.getElementById('results-search-form');
    const clearBtn = document.getElementById('results-clear-btn');
    const resultsContainer = document.getElementById('results-list');
    const resultsCount = document.getElementById('results-count');
    const suggestionContainer = document.getElementById('results-search-suggestions');

    if (!searchInput || !resultsContainer || searchInput.dataset.searchInitialized === 'true') return;
    searchInput.dataset.searchInitialized = 'true';

    const allDossiers = await DossierManager.loadData();
    const controls = bindSuggestionControls(searchInput, suggestionContainer, navigateToResults);

    const renderCurrentResults = async (showSuggestions = false) => {
        const currentQuery = searchInput.value;
        const trimmed = currentQuery.trim();
        const matches = trimmed ? await DossierManager.searchDossiers(trimmed) : [];

        renderResultsList(resultsContainer, matches, trimmed, allDossiers);

        if (clearBtn) {
            clearBtn.hidden = !trimmed;
        }

        if (resultsCount) {
            resultsCount.textContent = trimmed
                ? `${matches.length} ${matches.length === 1 ? 'dossier' : 'dossiers'} matching "${trimmed}"`
                : `${allDossiers.length} indexed dossiers`;
        }

        if (suggestionContainer) {
            if (showSuggestions && trimmed) {
                const suggestionMatches = matches.slice(0, SEARCH_SUGGESTION_LIMIT);
                controls.resetActive();
                renderSuggestionItems(suggestionContainer, suggestionMatches, trimmed);
                searchInput.setAttribute('aria-expanded', suggestionMatches.length > 0 ? 'true' : 'false');
            } else {
                controls.closeSuggestions();
            }
        }
    };

    if (searchForm) {
        searchForm.addEventListener('submit', (event) => {
            event.preventDefault();
            controls.closeSuggestions();
            navigateToResults(searchInput.value);
        });
    }

    if (clearBtn) {
        clearBtn.addEventListener('click', async () => {
            searchInput.value = '';
            await renderCurrentResults(false);
            searchInput.focus();
        });
    }

    searchInput.value = query;
    searchInput.addEventListener('input', () => renderCurrentResults(true));
    await renderCurrentResults(false);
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
