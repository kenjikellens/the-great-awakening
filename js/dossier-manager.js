/**
 * Procedural Dossier Management System (OOP).
 * Discovers dossiers from API, directory autoindex, or static JSON fallback.
 */
(function () {
    // Represents a normalized dossier metadata entry.
    class DossierRecord {
        constructor(raw = {}) {
            this.id = String(raw.id || '').trim();
            this.title = String(raw.title || this.id).trim();
            this.summary = String(raw.summary || '').trim();
            this.category = String(raw.category || 'Archive Record').trim();
            this.place = Array.isArray(raw.place) && raw.place.length ? raw.place : ['Global'];
            this.keywords = Array.isArray(raw.keywords) ? raw.keywords : [];
            this.dateCreated = String(raw.dateCreated || '').trim();
            this.lastModified = String(raw.lastModified || this.dateCreated || '').trim();
            this.critical_angle = String(raw.critical_angle || '').trim();
        }

        // Checks whether this dossier matches the selected place filter.
        matchesPlace(placeName) {
            if (!placeName || placeName === 'ALL') return true;
            return this.place.includes(placeName) || this.place.includes('Global');
        }

        // Returns the uppercase initial character for A-Z indexing.
        getFirstLetter() {
            return this.title.charAt(0).toUpperCase();
        }
    }

    // Parses standalone dossier HTML files in the browser via DOMParser.
    class DossierParser {
        // Extracts a DossierRecord from raw HTML markup and slug.
        parseHtml(html, slug, fallbackDate = '') {
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const getMeta = (name) => {
                const el = doc.querySelector(`meta[name="${name}"]`);
                return el ? (el.getAttribute('content') || '').trim() : '';
            };

            const h1 = doc.querySelector('h1');
            const titleTag = doc.querySelector('title');
            const title = getMeta('dossier:title')
                || (h1 ? h1.textContent.trim() : '')
                || (titleTag ? titleTag.textContent.replace(/\s*\|\s*Research Dossier\s*$/i, '').trim() : '')
                || slug;

            const headerP = doc.querySelector('.dossier-header p');
            const firstP = doc.querySelector('main p');
            const fallbackSummary = headerP ? headerP.textContent.trim() : (firstP ? firstP.textContent.trim() : title);
            const summary = getMeta('dossier:summary') || fallbackSummary;

            let category = getMeta('dossier:category');
            if (!category) {
                const rows = doc.querySelectorAll('.infobox-table tr');
                rows.forEach((row) => {
                    const th = row.querySelector('th');
                    const td = row.querySelector('td');
                    if (th && td && /category|domain|sector/i.test(th.textContent)) {
                        category = td.textContent.trim();
                    }
                });
            }

            const placeMeta = getMeta('dossier:place');
            const place = placeMeta
                ? placeMeta.split(',').map((s) => s.trim()).filter(Boolean)
                : ['Global'];

            const keywordsMeta = getMeta('dossier:keywords');
            const keywords = keywordsMeta
                ? keywordsMeta.split(',').map((s) => s.trim()).filter(Boolean)
                : title.split(/[\s:()\-–—,/]+/).filter((w) => w.length > 3);

            const today = new Date().toISOString().slice(0, 10);
            const dateCreated = getMeta('dossier:dateCreated') || fallbackDate || today;
            const lastModified = getMeta('dossier:lastModified') || fallbackDate || dateCreated;
            const critical_angle = getMeta('dossier:critical-angle') || '';

            return new DossierRecord({
                id: slug,
                title,
                summary,
                category: category || 'Archive Record',
                place,
                keywords,
                dateCreated,
                lastModified,
                critical_angle
            });
        }
    }

    // Discovers dossiers via live server API endpoint (/api/dossiers).
    class ApiDiscoveryStrategy {
        constructor(basePrefix) {
            this.endpoint = `${basePrefix}api/dossiers`;
        }

        // Attempts to fetch live folder-scanned records from Node server.
        async load() {
            const response = await fetch(this.endpoint, { cache: 'no-cache' });
            if (!response.ok) throw new Error(`API unavailable (${response.status})`);
            const contentType = response.headers.get('content-type') || '';
            if (!contentType.includes('application/json')) throw new Error('Non-JSON API response');
            const items = await response.json();
            return Array.isArray(items) ? items.map((item) => new DossierRecord(item)) : [];
        }
    }

    // Combines dossiers-data.json with runtime directory-listing auto-discovery.
    class DirectoryListingStrategy {
        constructor(basePrefix, parser) {
            this.jsonPath = `${basePrefix}data/dossiers-data.json`;
            this.folderPath = `${basePrefix}pages/dossiers/`;
            this.parser = parser;
        }

        // Extracts .html dossier slugs from an autoindex HTML listing.
        parseDirectoryHtml(html) {
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const slugs = new Set();
            doc.querySelectorAll('a[href]').forEach((a) => {
                const href = a.getAttribute('href') || '';
                const clean = href.split('?')[0].split('#')[0];
                const match = clean.match(/(?:^|\/)([a-z0-9-]+)\.html$/i);
                if (match) slugs.add(match[1]);
            });
            return [...slugs];
        }

        // Loads JSON baseline and merges any newly dropped dossier HTML files.
        async load() {
            let baseRecords = [];
            try {
                const jsonRes = await fetch(this.jsonPath, { cache: 'no-cache' });
                if (jsonRes.ok) {
                    const data = await jsonRes.json();
                    if (Array.isArray(data)) baseRecords = data.map((item) => new DossierRecord(item));
                }
            } catch {
                baseRecords = [];
            }

            const existingIds = new Set(baseRecords.map((r) => r.id));

            try {
                const dirRes = await fetch(this.folderPath, { cache: 'no-cache' });
                const ct = dirRes.headers.get('content-type') || '';
                if (dirRes.ok && ct.includes('text/html')) {
                    const dirHtml = await dirRes.text();
                    const discoveredSlugs = this.parseDirectoryHtml(dirHtml)
                        .filter((slug) => !existingIds.has(slug));

                    const extraRecords = await Promise.all(discoveredSlugs.map(async (slug) => {
                        try {
                            const fileRes = await fetch(`${this.folderPath}${slug}.html`, { cache: 'no-cache' });
                            if (!fileRes.ok) return null;
                            const lastModHeader = fileRes.headers.get('last-modified');
                            const fallbackDate = lastModHeader
                                ? new Date(lastModHeader).toISOString().slice(0, 10)
                                : '';
                            return this.parser.parseHtml(await fileRes.text(), slug, fallbackDate);
                        } catch {
                            return null;
                        }
                    }));

                    baseRecords.push(...extraRecords.filter(Boolean));
                }
            } catch {
                // Directory listing disabled on static host; JSON baseline still serves all synced dossiers.
            }

            return baseRecords;
        }
    }

    // Manages cached dossier records and discovery fallback strategies.
    class DossierRepository {
        constructor() {
            this.cache = null;
            this.parser = new DossierParser();
        }

        // Resolves relative path prefix when running inside /pages/.
        getBasePrefix() {
            const path = window.location.pathname;
            if (path.includes('/pages/') || path.endsWith('dossiers.html')) {
                return '../';
            }
            return '';
        }

        // Loads and caches all discovered dossier records, sorted newest first.
        async loadAll() {
            if (this.cache) return this.cache;
            const prefix = this.getBasePrefix();
            const strategies = [
                new ApiDiscoveryStrategy(prefix),
                new DirectoryListingStrategy(prefix, this.parser)
            ];

            for (const strategy of strategies) {
                try {
                    const records = await strategy.load();
                    if (records.length > 0) {
                        this.cache = records.sort((a, b) => (
                            b.lastModified.localeCompare(a.lastModified)
                            || a.title.localeCompare(b.title)
                        ));
                        return this.cache;
                    }
                } catch {
                    // Fall through to next discovery strategy.
                }
            }

            this.cache = [];
            return this.cache;
        }

        // Returns a single dossier record by slug ID.
        getById(id) {
            return (this.cache || []).find((item) => item.id === id) || null;
        }

        // Returns related dossiers sharing the same category.
        getRelated(id, limit = 3) {
            const current = this.getById(id);
            if (!current || !this.cache) return [];
            return this.cache
                .filter((item) => item.id !== id && item.category === current.category)
                .slice(0, limit);
        }

        // Clears the in-memory repository cache.
        invalidateCache() {
            this.cache = null;
        }
    }

    // Ranks and filters dossier records against normalized search queries.
    class SearchEngine {
        constructor(repository) {
            this.repository = repository;
        }

        // Normalizes text by stripping diacritics and collapsing whitespace.
        normalize(value) {
            return String(value || '')
                .normalize('NFKD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLowerCase()
                .trim()
                .replace(/\s+/g, ' ');
        }

        // Computes a relevance score for a dossier against a normalized query.
        score(item, query) {
            const title = this.normalize(item.title);
            const summary = this.normalize(item.summary);
            const category = this.normalize(item.category);
            const places = (item.place || []).map((p) => this.normalize(p));
            const keywords = (item.keywords || []).map((k) => this.normalize(k)).filter(Boolean);

            let score = 0;
            if (title === query) score += 100;
            else if (title.startsWith(query)) score += 80;
            else if (title.includes(query)) score += 60;

            if (category.includes(query)) score += 30;
            if (summary.includes(query)) score += 25;
            if (places.some((p) => p.includes(query))) score += 20;

            keywords.forEach((keyword) => {
                if (keyword === query) score += 50;
                else if (keyword.startsWith(query)) score += 40;
                else if (keyword.includes(query)) score += 20;
            });

            return score;
        }

        // Searches all repository dossiers and returns ranked matches.
        async search(query, options = {}) {
            const data = await this.repository.loadAll();
            const normalizedQuery = this.normalize(query);
            const includeEmpty = options.includeEmpty === true;
            const limit = typeof options.limit === 'number' ? options.limit : null;

            if (!normalizedQuery) {
                const emptyResult = includeEmpty ? [...data] : [];
                return limit ? emptyResult.slice(0, limit) : emptyResult;
            }

            const ranked = data
                .map((item, index) => ({ item, score: this.score(item, normalizedQuery), index }))
                .filter((entry) => entry.score > 0)
                .sort((a, b) => (
                    b.score - a.score
                    || a.item.title.localeCompare(b.item.title)
                    || a.index - b.index
                ))
                .map((entry) => entry.item);

            return limit ? ranked.slice(0, limit) : ranked;
        }
    }

    // Escapes plain text before inserting into HTML template strings.
    function escapeHtml(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Renders archive views, filters, mega menu, sitemap, and dossier navigation helpers.
    class ArchiveRenderer {
        constructor(repository, searchEngine) {
            this.repository = repository;
            this.searchEngine = searchEngine;
            this.dropdownPage = 0;
        }

        // Shifts the dossiers dropdown page and re-renders.
        moveDropdown(direction) {
            this.dropdownPage += direction;
            this.renderMegaMenu();
        }

        // Updates the global footer version tag with live dossier count and latest date.
        async updateFooterStats() {
            const tag = document.getElementById('footer-version-tag');
            if (!tag) return;
            const data = await this.repository.loadAll();
            const latest = data.reduce((max, item) => (
                item.lastModified > max ? item.lastModified : max
            ), '');
            const dateLabel = latest || new Date().toISOString().slice(0, 10);
            tag.textContent = `${data.length} Indexed Dossiers • Updated ${dateLabel}`;
        }

        // Renders featured/recent dossier cards and summary stats on the Home view.
        async renderHomeList() {
            const data = await this.repository.loadAll();
            const container = document.getElementById('home-dossier-list');
            const countEl = document.getElementById('home-archive-count');

            if (countEl) {
                const categories = new Set(data.map((d) => d.category));
                countEl.textContent = `${data.length} dossiers across ${categories.size} topics`;
            }

            if (!container) return;
            container.className = 'card-grid';

            const previewItems = data.slice(0, 12);
            container.innerHTML = previewItems.map((item) => `
                <article class="info-card" data-id="${escapeHtml(item.id)}">
                    <span class="archive-card-category">${escapeHtml(item.category)}</span>
                    <h3><a href="#dossier/${escapeHtml(item.id)}" class="info-card-title-link">${escapeHtml(item.title)}</a></h3>
                    <p>${escapeHtml(item.summary)}</p>
                    <a href="#dossier/${escapeHtml(item.id)}" class="card-link">Read dossier <span aria-hidden="true">&rarr;</span></a>
                </article>
            `).join('');
        }

        // Toggles the empty-state message inside the dossier index container.
        toggleNoResults(show, containerId) {
            const container = document.getElementById(containerId);
            if (!container) return;

            let noResultsEl = document.getElementById(`${containerId}-no-results`);
            if (show) {
                if (!noResultsEl) {
                    noResultsEl = document.createElement('div');
                    noResultsEl.id = `${containerId}-no-results`;
                    noResultsEl.className = 'no-results-msg u-mt-2 u-mb-2';
                    noResultsEl.innerHTML = `
                        <div class="content-card u-text-center">
                            <p class="u-text-muted">No records match the active filters.</p>
                        </div>
                    `;
                    container.appendChild(noResultsEl);
                }
                const table = container.querySelector('table');
                if (table) table.classList.add('hidden');
            } else {
                if (noResultsEl) noResultsEl.remove();
                const table = container.querySelector('table');
                if (table) table.classList.remove('hidden');
            }
        }

        // Populates the A-Z letter bar based on available starting initials.
        populateAlphabetBar(availableLetters) {
            const bar = document.getElementById('alphabet-bar');
            if (!bar) return;

            const allLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
            bar.innerHTML = `<button type="button" class="alphabet-btn active" data-letter="ALL">ALL</button>`
                + allLetters.map((letter) => {
                    const hasData = availableLetters.includes(letter);
                    return `<button type="button" class="alphabet-btn${hasData ? '' : ' disabled'}" data-letter="${letter}" ${hasData ? '' : 'disabled'}>${letter}</button>`;
                }).join('');
        }

        // Populates the category select dropdown.
        populateCategoryFilter(data) {
            const select = document.getElementById('category-filter');
            if (!select) return;
            const categories = [...new Set(data.map((item) => item.category))].sort();
            select.innerHTML = `<option value="ALL">All Topics</option>`
                + categories.map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join('');
        }

        // Populates the place select dropdown.
        populatePlaceFilter(data) {
            const select = document.getElementById('place-filter');
            if (!select) return;
            const places = [...new Set(data.flatMap((item) => item.place || []))].sort();
            select.innerHTML = `<option value="ALL">All Regions</option>`
                + places.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('');
        }

        // Renders the full filterable Dossiers index table.
        async renderDossiersIndex(initialParams = {}) {
            const data = await this.repository.loadAll();
            const container = document.getElementById('dossier-legend-container');
            if (!container) return;

            const categorySelect = document.getElementById('category-filter');
            const activeCategory = initialParams.category || (categorySelect ? categorySelect.value : 'ALL');

            const placeSelect = document.getElementById('place-filter');
            const activePlace = placeSelect ? placeSelect.value : 'ALL';

            const activeLetterBtn = document.querySelector('.alphabet-btn.active');
            const activeLetter = activeLetterBtn ? activeLetterBtn.dataset.letter : 'ALL';

            const searchInput = document.getElementById('legend-search');
            const searchQuery = searchInput ? searchInput.value : '';

            const sortSelect = document.getElementById('sort-filter');
            const activeSort = sortSelect ? sortSelect.value : 'title';

            const sortedData = [...data].sort((a, b) => {
                if (activeSort === 'recent') {
                    const cmp = b.lastModified.localeCompare(a.lastModified);
                    if (cmp !== 0) return cmp;
                } else if (activeSort === 'place') {
                    const cmp = a.place.join(', ').localeCompare(b.place.join(', '));
                    if (cmp !== 0) return cmp;
                }
                return a.title.localeCompare(b.title);
            });

            const availableLetters = [...new Set(sortedData.map((item) => item.getFirstLetter()))].sort();

            this.populateAlphabetBar(availableLetters);
            this.populateCategoryFilter(sortedData);
            this.populatePlaceFilter(sortedData);

            container.innerHTML = `
                <table class="legend-table">
                    <thead>
                        <tr>
                            <th>Title</th>
                            <th>Topic</th>
                            <th>Summary</th>
                            <th>Updated</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${sortedData.map((item) => `
                            <tr class="legend-item" data-id="${escapeHtml(item.id)}" data-category="${escapeHtml(item.category)}" data-place="${escapeHtml(item.place.join(','))}">
                                <td><a href="#dossier/${escapeHtml(item.id)}" class="legend-link">${escapeHtml(item.title)}</a></td>
                                <td><span class="legend-category">${escapeHtml(item.category)}</span></td>
                                <td class="legend-desc">${escapeHtml(item.summary)}</td>
                                <td class="legend-date">${escapeHtml(item.lastModified || '—')}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;

            if (categorySelect && [...categorySelect.options].some((o) => o.value === activeCategory)) {
                categorySelect.value = activeCategory;
            }
            if (placeSelect) placeSelect.value = activePlace;
            if (searchInput) searchInput.value = searchQuery;
            if (sortSelect) sortSelect.value = activeSort;

            const bar = document.getElementById('alphabet-bar');
            if (bar) {
                bar.querySelectorAll('.alphabet-btn').forEach((btn) => {
                    btn.classList.toggle('active', btn.dataset.letter === activeLetter);
                });
            }

            this.attachFilterListeners();
            this.applyFilters();
        }

        // Resets all active index filters to default values.
        resetFilters() {
            const bar = document.getElementById('alphabet-bar');
            const categorySelect = document.getElementById('category-filter');
            const placeSelect = document.getElementById('place-filter');
            const searchInput = document.getElementById('legend-search');

            if (bar) {
                bar.querySelectorAll('.alphabet-btn').forEach((btn) => {
                    btn.classList.toggle('active', btn.dataset.letter === 'ALL');
                });
            }
            if (categorySelect) categorySelect.value = 'ALL';
            if (placeSelect) placeSelect.value = 'ALL';
            if (searchInput) searchInput.value = '';
            if (window.location.hash.startsWith('#dossiers?')) {
                history.replaceState(null, '', '#dossiers');
            }

            this.applyFilters();
        }

        // Binds filter UI events safely once per DOM element.
        attachFilterListeners() {
            const bar = document.getElementById('alphabet-bar');
            const categorySelect = document.getElementById('category-filter');
            const placeSelect = document.getElementById('place-filter');
            const sortSelect = document.getElementById('sort-filter');
            const searchInput = document.getElementById('legend-search');
            const resetBtn = document.getElementById('legend-reset');

            if (bar && !bar.dataset.listenerAttached) {
                bar.dataset.listenerAttached = 'true';
                bar.addEventListener('click', (e) => {
                    const btn = e.target.closest('.alphabet-btn');
                    if (!btn || btn.disabled) return;
                    bar.querySelectorAll('.alphabet-btn').forEach((b) => b.classList.remove('active'));
                    btn.classList.add('active');
                    this.applyFilters();
                });
            }

            if (categorySelect && !categorySelect.dataset.listenerAttached) {
                categorySelect.dataset.listenerAttached = 'true';
                categorySelect.addEventListener('change', () => {
                    const nextHash = categorySelect.value && categorySelect.value !== 'ALL'
                        ? `#dossiers?category=${encodeURIComponent(categorySelect.value)}`
                        : '#dossiers';
                    if (window.location.hash !== nextHash) {
                        history.replaceState(null, '', nextHash);
                    }
                    this.applyFilters();
                });
            }

            if (placeSelect && !placeSelect.dataset.listenerAttached) {
                placeSelect.dataset.listenerAttached = 'true';
                placeSelect.addEventListener('change', () => this.applyFilters());
            }

            if (sortSelect && !sortSelect.dataset.listenerAttached) {
                sortSelect.dataset.listenerAttached = 'true';
                sortSelect.addEventListener('change', () => this.renderDossiersIndex());
            }

            if (searchInput && !searchInput.dataset.listenerAttached) {
                searchInput.dataset.listenerAttached = 'true';
                searchInput.addEventListener('input', () => this.applyFilters());
            }

            if (resetBtn && !resetBtn.dataset.listenerAttached) {
                resetBtn.dataset.listenerAttached = 'true';
                resetBtn.addEventListener('click', () => this.resetFilters());
            }
        }

        // Filters visible table rows and updates the live counter and reset state.
        applyFilters() {
            const activeLetterBtn = document.querySelector('.alphabet-btn.active');
            const activeLetter = activeLetterBtn ? activeLetterBtn.dataset.letter : 'ALL';
            const categorySelect = document.getElementById('category-filter');
            const activeCategory = categorySelect ? categorySelect.value : 'ALL';
            const placeSelect = document.getElementById('place-filter');
            const activePlace = placeSelect ? placeSelect.value : 'ALL';
            const searchInput = document.getElementById('legend-search');
            const searchQuery = this.searchEngine.normalize(searchInput ? searchInput.value : '');

            const items = document.querySelectorAll('.legend-item');
            let visibleCount = 0;

            items.forEach((item) => {
                const id = item.dataset.id;
                const category = item.dataset.category || '';
                const places = item.dataset.place ? item.dataset.place.split(',') : [];
                const titleElement = item.querySelector('.legend-link');
                const title = titleElement ? titleElement.textContent.trim() : '';
                const firstLetter = title.charAt(0).toUpperCase();

                let show = true;
                if (activeLetter !== 'ALL' && firstLetter !== activeLetter) show = false;
                if (activeCategory !== 'ALL' && category !== activeCategory) show = false;
                if (activePlace !== 'ALL' && !places.includes(activePlace) && !places.includes('Global')) show = false;

                if (show && searchQuery) {
                    const dossier = this.repository.getById(id);
                    show = dossier
                        ? this.searchEngine.score(dossier, searchQuery) > 0
                        : this.searchEngine.normalize(title).includes(searchQuery);
                }

                item.classList.toggle('hidden', !show);
                if (show) visibleCount += 1;
            });

            const countEl = document.getElementById('legend-count');
            if (countEl) {
                countEl.textContent = `Showing ${visibleCount} of ${items.length} dossiers`;
            }

            const hasActiveFilter = activeLetter !== 'ALL'
                || activeCategory !== 'ALL'
                || activePlace !== 'ALL'
                || Boolean(searchQuery);
            const resetBtn = document.getElementById('legend-reset');
            if (resetBtn) {
                resetBtn.hidden = !hasActiveFilter;
            }

            this.toggleNoResults(visibleCount === 0, 'dossier-legend-container');
        }

        // Renders a full-width four-column dropdown of dossier titles under Dossiers.
        async renderMegaMenu() {
            const data = await this.repository.loadAll();
            const container = document.getElementById('mega-menu-dynamic-content');
            if (!container) return;

            const sortedData = [...data].sort((a, b) => a.title.localeCompare(b.title));
            const pageSize = 24;
            const totalPages = Math.max(1, Math.ceil(sortedData.length / pageSize));

            if (this.dropdownPage >= totalPages) this.dropdownPage = totalPages - 1;
            if (this.dropdownPage < 0) this.dropdownPage = 0;

            const startIdx = this.dropdownPage * pageSize;
            const pageItems = sortedData.slice(startIdx, startIdx + pageSize);

            container.innerHTML = `
                <div class="mega-menu-body">
                    <button type="button" class="mega-menu-nav prev" aria-label="Previous dossiers" ${this.dropdownPage === 0 ? 'disabled' : ''}>
                        <span class="icon-left" aria-hidden="true"></span>
                    </button>
                    <div class="mega-menu-dossier-grid">
                        ${pageItems.map((item) => `
                            <a href="#dossier/${escapeHtml(item.id)}" class="mega-menu-dossier-link" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</a>
                        `).join('')}
                    </div>
                    <button type="button" class="mega-menu-nav next" aria-label="Next dossiers" ${this.dropdownPage >= totalPages - 1 ? 'disabled' : ''}>
                        <span class="icon-right" aria-hidden="true"></span>
                    </button>
                </div>
                <div class="mega-menu-footer">
                    <a href="#dossiers" class="btn-action">View all articles</a>
                </div>
            `;

            this.bindMegaMenuBehavior();
        }

        // Binds pagination and clean Escape/click dismissal for the dossier dropdown.
        bindMegaMenuBehavior() {
            const megaMenu = document.querySelector('.mega-menu');
            const content = document.getElementById('mega-menu-dynamic-content');
            const trigger = document.querySelector('.has-mega-menu');
            if (!megaMenu || !content) return;

            const prevBtn = content.querySelector('.mega-menu-nav.prev');
            const nextBtn = content.querySelector('.mega-menu-nav.next');
            if (prevBtn) {
                prevBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.moveDropdown(-1);
                });
            }
            if (nextBtn) {
                nextBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.moveDropdown(1);
                });
            }

            if (megaMenu.dataset.bound === 'true') return;
            megaMenu.dataset.bound = 'true';

            const closeMenu = () => {
                megaMenu.classList.add('is-dismissed');
                if (document.activeElement && (megaMenu.contains(document.activeElement) || (trigger && trigger.contains(document.activeElement)))) {
                    document.activeElement.blur();
                }
            };

            megaMenu.addEventListener('click', (e) => {
                if (e.target.closest('a')) closeMenu();
            });

            if (trigger) {
                trigger.addEventListener('mouseenter', () => megaMenu.classList.remove('is-dismissed'));
                trigger.addEventListener('mouseleave', () => megaMenu.classList.remove('is-dismissed'));
            }

            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') closeMenu();
            });
        }

        // Renders breadcrumb navigation, dossier provenance bar, and related dossiers.
        async renderDossierExtras(slug) {
            await this.repository.loadAll();
            const current = this.repository.getById(slug);
            const breadcrumb = document.getElementById('dossier-breadcrumb');
            const metaBar = document.getElementById('dossier-meta-bar');
            const relatedEl = document.getElementById('dossier-related');

            if (breadcrumb && current) {
                breadcrumb.innerHTML = `
                    <a href="#home">Home</a>
                    <span aria-hidden="true">/</span>
                    <a href="#dossiers">Dossiers</a>
                    <span aria-hidden="true">/</span>
                    <a href="#dossiers?category=${encodeURIComponent(current.category)}">${escapeHtml(current.category)}</a>
                    <span aria-hidden="true">/</span>
                    <span class="breadcrumb-current">${escapeHtml(current.title)}</span>
                `;
            }

            if (metaBar && current) {
                const places = (current.place || []).slice(0, 4).join(', ');
                metaBar.innerHTML = `
                    <span>Updated ${escapeHtml(current.lastModified || '—')}</span>
                    <span aria-hidden="true">•</span>
                    <span>${escapeHtml(places || 'Global')}</span>
                `;
            }

            this.renderDossierToc();

            if (relatedEl) {
                const related = this.repository.getRelated(slug, 3);
                if (related.length > 0) {
                    relatedEl.hidden = false;
                    relatedEl.innerHTML = `
                        <h2 class="section-title">Related Dossiers</h2>
                        <div class="card-grid u-mt-2">
                            ${related.map((item) => `
                                <article class="info-card">
                                    <span class="archive-card-category">${escapeHtml(item.category)}</span>
                                    <h3><a href="#dossier/${escapeHtml(item.id)}" class="info-card-title-link">${escapeHtml(item.title)}</a></h3>
                                    <p>${escapeHtml(item.summary)}</p>
                                    <a href="#dossier/${escapeHtml(item.id)}" class="card-link">Read dossier <span aria-hidden="true">&rarr;</span></a>
                                </article>
                            `).join('')}
                        </div>
                    `;
                } else {
                    relatedEl.hidden = true;
                    relatedEl.innerHTML = '';
                }
            }
        }

        // Builds an in-page section index inside the dossier sidebar without altering route hashes.
        renderDossierToc() {
            const host = document.getElementById('dossier-fragment-host');
            if (!host) return;
            const sidebar = host.querySelector('.infobox-metadata');
            const headings = [...host.querySelectorAll('section h2.section-title, section h3')];
            if (!sidebar || headings.length < 2) return;

            const existing = sidebar.querySelector('.dossier-toc');
            if (existing) existing.remove();

            const items = headings.slice(0, 12).map((heading, idx) => {
                if (!heading.id) heading.id = `dossier-sec-${idx + 1}`;
                const isSub = heading.tagName.toLowerCase() === 'h3';
                return `
                    <li class="dossier-toc-item${isSub ? ' is-sub' : ''}">
                        <a href="#${escapeHtml(heading.id)}" data-scroll-target="${escapeHtml(heading.id)}">${escapeHtml(heading.textContent.trim())}</a>
                    </li>
                `;
            }).join('');

            const nav = document.createElement('nav');
            nav.className = 'dossier-toc';
            nav.setAttribute('aria-label', 'In this dossier');
            nav.innerHTML = `
                <h4 class="dossier-toc-title">Contents</h4>
                <ul class="dossier-toc-list">${items}</ul>
            `;
            nav.addEventListener('click', (e) => {
                const link = e.target.closest('[data-scroll-target]');
                if (!link) return;
                e.preventDefault();
                const target = document.getElementById(link.dataset.scrollTarget);
                if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
            sidebar.appendChild(nav);
        }

        // Renders the full vertical site index grouped by category.
        async renderSitemap() {
            const data = await this.repository.loadAll();
            const container = document.getElementById('sitemap-container');
            if (!container) return;

            const groups = data.reduce((acc, item) => {
                if (!acc[item.category]) acc[item.category] = [];
                acc[item.category].push(item);
                return acc;
            }, {});

            const sortedCategories = Object.keys(groups).sort();

            const staticSections = `
                <section class="sitemap-section">
                    <h2 class="sitemap-category-title">Core Sections</h2>
                    <ul class="sitemap-list">
                        <li><a href="#home">Home</a></li>
                        <li><a href="#dossiers">Dossier Index</a></li>
                        <li><a href="#about">Editorial Standards</a></li>
                        <li><a href="#contact">Contact &amp; Submissions</a></li>
                        <li><a href="#sitemap">Sitemap</a></li>
                    </ul>
                </section>
            `;

            const dossierSections = sortedCategories.map((cat) => {
                const items = groups[cat].sort((a, b) => a.title.localeCompare(b.title));
                return `
                    <section class="sitemap-section">
                        <h2 class="sitemap-category-title">${escapeHtml(cat)}</h2>
                        <ul class="sitemap-list sitemap-dossier-list">
                            ${items.map((item) => `
                                <li><a href="#dossier/${escapeHtml(item.id)}">${escapeHtml(item.title)}</a></li>
                            `).join('')}
                        </ul>
                    </section>
                `;
            }).join('');

            container.innerHTML = staticSections + dossierSections;
        }
    }

    const repository = new DossierRepository();
    const searchEngine = new SearchEngine(repository);
    const renderer = new ArchiveRenderer(repository, searchEngine);

    // Public facade preserving compatibility across router, search, and chat modules.
    window.DossierManager = {
        loadData: () => repository.loadAll(),
        normalizeSearchText: (value) => searchEngine.normalize(value),
        searchDossiers: (query, options) => searchEngine.search(query, options),
        renderHomeList: () => renderer.renderHomeList(),
        renderDossiersIndex: (params) => renderer.renderDossiersIndex(params),
        renderMegaMenu: () => renderer.renderMegaMenu(),
        executeSearch: (_query, mode = 'legend') => {
            if (mode === 'legend') renderer.applyFilters();
        },
        renderSitemap: () => renderer.renderSitemap(),
        renderDossierExtras: (slug) => renderer.renderDossierExtras(slug),
        resetDossierFilters: () => renderer.resetFilters(),
        updateFooterStats: () => renderer.updateFooterStats()
    };

    window.TGA = {
        DossierRecord,
        DossierParser,
        DossierRepository,
        SearchEngine,
        ArchiveRenderer,
        repository,
        searchEngine,
        renderer
    };

    document.addEventListener('DOMContentLoaded', () => {
        window.DossierManager.renderMegaMenu();
        window.DossierManager.updateFooterStats();
    });
})();
