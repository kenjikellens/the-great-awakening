/**
 * Hash-based SPA Router (OOP).
 * Loads static view fragments and standalone dossier HTML files dynamically.
 */
(function () {
    // Coordinates fragment resolution, active navigation state, and document metadata.
    class AppRouter {
        constructor() {
            this.shell = document.getElementById('content-shell');
            this.routeLinks = document.querySelectorAll('[data-route]');
            this.globalFooter = document.querySelector('.site-footer');
            this.siteHeader = document.querySelector('.site-header');
            this.baseTitle = 'The Great Awakening';
            this.activeDossierStyleTag = null;

            this.staticRoutes = {
                home: {
                    fragment: 'pages/fragments/home.html',
                    title: `${this.baseTitle} | Home`,
                    init: async () => {
                        await DossierManager.renderHomeList();
                        if (typeof window.initDossierSearch === 'function') {
                            window.initDossierSearch();
                        }
                        const scrollCue = document.getElementById('hero-scroll-cue');
                        const targetSection = document.getElementById('dashboard-layer');
                        if (scrollCue && targetSection && scrollCue.dataset.bound !== 'true') {
                            scrollCue.dataset.bound = 'true';
                            scrollCue.addEventListener('click', () => {
                                targetSection.scrollIntoView({ behavior: 'smooth' });
                            });
                        }
                        if (window.ThemeManager && typeof window.ThemeManager.refreshHeroTheme === 'function') {
                            window.ThemeManager.refreshHeroTheme();
                        }
                    }
                },
                results: {
                    fragment: 'pages/fragments/results.html',
                    title: `${this.baseTitle} | Results`,
                    init: async (query = '') => {
                        document.title = query
                            ? `${this.baseTitle} | Search: ${query}`
                            : `${this.baseTitle} | Search`;
                        if (typeof window.initResultsSearch === 'function') {
                            await window.initResultsSearch(query);
                        }
                    }
                },
                dossiers: {
                    fragment: 'pages/fragments/dossiers.html',
                    title: `${this.baseTitle} | Dossiers`,
                    init: async (param = '', queryParams = {}) => {
                        await DossierManager.renderDossiersIndex(queryParams);
                        if (typeof window.initLegendSearch === 'function') {
                            window.initLegendSearch();
                        }
                    }
                },
                about: {
                    fragment: 'pages/fragments/about.html',
                    title: `${this.baseTitle} | Editorial Standards`
                },
                contact: {
                    fragment: 'pages/fragments/contact.html',
                    title: `${this.baseTitle} | Contact & Submissions`,
                    init: () => this.initContactForm()
                },
                sitemap: {
                    fragment: 'pages/fragments/sitemap.html',
                    title: `${this.baseTitle} | Sitemap`,
                    init: async () => {
                        await DossierManager.renderSitemap();
                    }
                }
            };
        }

        // Binds clean submit/copy fallback behavior on the Contact fragment.
        initContactForm() {
            const form = document.getElementById('contact-submission-form');
            const statusEl = document.getElementById('contact-form-status');
            if (!form || form.dataset.bound === 'true') return;
            form.dataset.bound = 'true';

            form.addEventListener('submit', (event) => {
                event.preventDefault();
                const name = document.getElementById('name')?.value.trim() || '';
                const email = document.getElementById('email')?.value.trim() || '';
                const type = document.getElementById('inquiry-type')?.value || 'Submission';
                const sourceUrl = document.getElementById('source-url')?.value.trim() || '';
                const message = document.getElementById('message')?.value.trim() || '';

                const subject = encodeURIComponent(`[TGA ${type}] Submission from ${name || 'Reader'}`);
                const body = encodeURIComponent(
                    `Name/Alias: ${name}\nReply Email: ${email}\nCategory: ${type}\nPrimary Source URL: ${sourceUrl || 'None provided'}\n\nDetails:\n${message}`
                );

                window.location.href = `mailto:kenji.kellens@hotmail.com?subject=${subject}&body=${body}`;
                if (statusEl) {
                    statusEl.textContent = 'Your email client has been opened with the pre-filled submission.';
                    statusEl.hidden = false;
                }
            });
        }

        // Extracts hash path and optional query parameters (e.g., #dossiers?category=...).
        parseHash() {
            const raw = window.location.hash.replace(/^#/, '').trim();
            const [pathPart, queryPart] = raw.split('?');
            const [segment, slug] = (pathPart || '').split('/');
            const queryParams = {};
            if (queryPart) {
                new URLSearchParams(queryPart).forEach((val, key) => {
                    queryParams[key] = val;
                });
            }
            return { raw, segment, slug: slug ? decodeURIComponent(slug) : '', queryParams };
        }

        // Updates active navigation link styling and closes any open dropdown on click navigation.
        setActiveNav(viewName) {
            this.routeLinks.forEach((link) => {
                link.classList.toggle('active', link.dataset.route === viewName);
            });
            if (document.activeElement && document.activeElement.closest('.mega-menu, .has-mega-menu')) {
                document.activeElement.blur();
            }
        }

        // Ensures the global footer stays directly beneath #content-shell.
        placeFooter() {
            if (this.globalFooter && this.globalFooter.parentNode !== document.body) {
                document.body.insertBefore(this.globalFooter, this.shell.nextSibling);
            }
        }

        // Removes any injected dossier-specific style tag.
        clearDossierStyle() {
            if (this.activeDossierStyleTag) {
                this.activeDossierStyleTag.remove();
                this.activeDossierStyleTag = null;
            }
        }

        // Fetches an HTML fragment or dossier document without stale browser caching.
        async fetchText(path) {
            const response = await fetch(path, { cache: 'no-cache' });
            if (!response.ok) {
                throw new Error(`Failed to load "${path}" (${response.status})`);
            }
            return response.text();
        }

        // Renders a standard SPA fragment view.
        async renderStaticRoute(viewName, param = '', queryParams = {}) {
            const route = this.staticRoutes[viewName] || this.staticRoutes.home;
            this.clearDossierStyle();
            document.body.classList.toggle('is-home', viewName === 'home');
            if (this.siteHeader) {
                this.siteHeader.classList.toggle('header-hero-mode', viewName === 'home');
            }

            this.shell.innerHTML = await this.fetchText(route.fragment);
            document.title = route.title;
            this.setActiveNav(viewName);
            this.placeFooter();

            if (typeof route.init === 'function') {
                await route.init(param, queryParams);
            }
            window.scrollTo(0, 0);
        }

        // Loads an individual dossier HTML page and renders breadcrumb + related links.
        async renderDossierRoute(slug) {
            this.clearDossierStyle();
            document.body.classList.remove('is-home');
            if (this.siteHeader) {
                this.siteHeader.classList.remove('header-hero-mode');
            }

            this.shell.innerHTML = await this.fetchText('pages/fragments/dossier-view.html');
            this.setActiveNav('dossiers');
            this.placeFooter();

            const host = document.getElementById('dossier-fragment-host');
            if (!host) throw new Error('Dossier host container missing.');

            host.innerHTML = '<p class="u-text-muted">Loading dossier...</p>';
            const dossierHtml = await this.fetchText(`pages/dossiers/${slug}.html`);
            const parsed = new DOMParser().parseFromString(dossierHtml, 'text/html');
            const main = parsed.querySelector('main');
            const title = parsed.querySelector('title');
            const inlineStyle = parsed.querySelector('head style');

            if (!main) {
                throw new Error(`No <main> content found in dossier "${slug}".`);
            }

            if (inlineStyle && inlineStyle.textContent.trim()) {
                this.activeDossierStyleTag = document.createElement('style');
                this.activeDossierStyleTag.setAttribute('data-dossier-style', slug);
                this.activeDossierStyleTag.textContent = inlineStyle.textContent;
                document.head.appendChild(this.activeDossierStyleTag);
            }

            host.innerHTML = main.innerHTML;
            document.title = title ? title.textContent : `${this.baseTitle} | Dossier`;
            await DossierManager.renderDossierExtras(slug);
            window.scrollTo(0, 0);
        }

        // Renders a 404 fallback view inside the shell.
        renderNotFound() {
            this.clearDossierStyle();
            this.shell.innerHTML = `
                <main class="dashboard-section u-mt-3">
                    <section class="content-card">
                        <h1 class="u-mb-1">View Not Found</h1>
                        <p>The requested section does not exist. Return to <a href="#home">Home</a>.</p>
                    </section>
                </main>
            `;
            document.title = `${this.baseTitle} | Not Found`;
            this.setActiveNav('');
        }

        // Renders an error fallback view inside the shell.
        renderError(message) {
            this.shell.innerHTML = `
                <main class="dashboard-section u-mt-3">
                    <section class="content-card">
                        <h1 class="u-mb-1">Load Error</h1>
                        <p>${message}</p>
                        <p class="u-mt-1">Try returning to <a href="#home">Home</a>.</p>
                    </section>
                </main>
            `;
        }

        // Resolves the current hash URL into the matching route handler.
        async resolve() {
            const { raw, segment, slug, queryParams } = this.parseHash();
            try {
                if (!raw) {
                    window.location.hash = '#home';
                    return;
                }
                if (segment === 'dossier') {
                    if (!slug) {
                        this.renderNotFound();
                        return;
                    }
                    await this.renderDossierRoute(slug);
                    return;
                }
                if (Object.prototype.hasOwnProperty.call(this.staticRoutes, segment)) {
                    await this.renderStaticRoute(segment, slug, queryParams);
                    return;
                }
                this.renderNotFound();
            } catch (error) {
                this.renderError(error.message);
            }
        }
    }

    const router = new AppRouter();
    window.addEventListener('hashchange', () => router.resolve());
    window.addEventListener('DOMContentLoaded', () => router.resolve());
})();
