/**
 * Offline Archive Assistant Widget (OOP).
 * Scores queries dynamically against all procedurally discovered dossiers.
 */
class AiChatWidget {
    constructor() {
        this.widget = document.getElementById('ai-chat-widget');
        this.toggleBtn = document.getElementById('chat-toggle');
        this.chatWindow = document.getElementById('chat-window');
        this.closeBtn = document.getElementById('chat-close');
        this.messagesContainer = document.getElementById('chat-messages');
        this.inputField = document.getElementById('chat-input');
        this.sendBtn = document.getElementById('chat-send');

        this.isOpen = false;
        this.isTyping = false;

        this.stopWords = new Set([
            'a', 'about', 'above', 'after', 'again', 'all', 'am', 'an', 'and', 'any', 'are', 'as', 'at',
            'be', 'because', 'been', 'before', 'being', 'between', 'both', 'but', 'by', 'can', 'could',
            'did', 'do', 'does', 'doing', 'during', 'each', 'few', 'for', 'from', 'had', 'has', 'have',
            'having', 'he', 'her', 'here', 'hers', 'him', 'his', 'how', 'i', 'if', 'in', 'into', 'is',
            'it', 'its', 'me', 'more', 'most', 'my', 'no', 'nor', 'not', 'of', 'off', 'on', 'once',
            'only', 'or', 'other', 'our', 'ours', 'out', 'over', 'own', 'same', 'she', 'should', 'so',
            'some', 'such', 'than', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they',
            'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were',
            'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'with', 'would', 'you',
            'your', 'please', 'show', 'tell', 'explain', 'search', 'find', 'dossier', 'dossiers',
            'information', 'info', 'file', 'files', 'record', 'records', 'archive', 'document', 'regarding'
        ]);

        // Optional concept aliases; new dossiers are still scored dynamically via metadata.
        this.thematicMatrix = [
            {
                ids: ['jekyll-island', 'federal-reserve', 'bis', 'imf-world-bank', 'project-agora', 'project-mariana', 'cbdc'],
                keywords: ['monetary', 'banking', 'inflation', 'money', 'central bank', 'currency', 'fiat', 'tokenization']
            },
            {
                ids: ['wef', 'the-great-reset', 'davos-manifesto', 'bilderberg', 'trilateral-commission', 'un-pact-for-the-future', 'wef-global-risks-2026', 'peter-thiel-dialog-leak'],
                keywords: ['schwab', 'davos', 'bilderberg', 'trilateral', 'globalist', 'elite', 'great reset', 'dialog', 'thiel']
            },
            {
                ids: ['mk-ultra', 'mk-delta', 'operation-mockingbird', 'operation-gladio', 'operation-sea-spray', 'cointelpro'],
                keywords: ['mind control', 'propaganda', 'media control', 'cia', 'fbi', 'clandestine', 'psyop', 'cointelpro', 'church committee']
            },
            {
                ids: ['operation-northwoods', 'gulf-of-tonkin', 'uss-liberty', 'anduril-industries'],
                keywords: ['false flag', 'military', 'pentagon', 'autonomous weapons', 'anduril', 'border surveillance']
            },
            {
                ids: ['social-credit', 'digital-id', 'id2020', 'neuralink', 'eu-ai-act', 'us-ai-executive-order', 'fisa-702-reauthorization', 'worldcoin-world-id', 'palantir', 'flock-safety', 'ring-surveillance', 'nsa-prism', 'clearview-ai', 'eu-chat-control'],
                keywords: ['social credit', 'digital id', 'biometric', 'facial recognition', 'clearview', 'prism', 'snowden', 'chat control', 'csar', 'encryption', 'surveillance', 'palantir', 'fisa']
            },
            {
                ids: ['boeing-faa-capture', 'trafigura-scandal-2025', 'blackrock-vanguard', 'esg-scores'],
                keywords: ['boeing', 'faa', 'regulatory capture', 'whistleblower', 'monopoly', 'bribery', 'esg']
            }
        ];

        this.init();
    }

    // Registers click and keyboard handlers on the widget controls.
    init() {
        if (!this.widget) return;

        this.toggleBtn.addEventListener('click', () => this.toggleChat());
        this.closeBtn.addEventListener('click', () => this.toggleChat(false));
        this.sendBtn.addEventListener('click', () => this.handleSend());

        this.inputField.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                this.handleSend();
            } else if (e.key === 'Escape') {
                this.toggleChat(false);
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isOpen) {
                this.toggleChat(false);
            }
        });

        this.messagesContainer.addEventListener('click', (e) => {
            const btn = e.target.closest('.did-you-mean-btn');
            if (btn) {
                const queryText = btn.getAttribute('data-query');
                if (queryText) {
                    this.inputField.value = queryText;
                    this.handleSend();
                }
            }
        });
    }

    // Returns the active dossier slug when viewing a dossier route.
    getActiveDossierId() {
        const parts = (window.location.hash || '').replace(/^#/, '').split('/');
        return parts[0] === 'dossier' && parts[1] ? parts[1] : null;
    }

    // Detects short referential queries targeting the currently open dossier.
    isContextualQuery(query) {
        const genericTerms = [
            'this', 'it', 'here', 'current', 'active', 'dossier', 'page',
            'summarize', 'summary', 'keywords', 'actors', 'timeline', 'sources', 'brief'
        ];
        return query.length < 35 && genericTerms.some((term) => query.includes(term));
    }

    // Extracts non-stopword content tokens from a query string.
    removeStopWords(text) {
        return text
            .toLowerCase()
            .replace(/[.,/#!$%^&*;:{}=\-_`~()?]/g, ' ')
            .split(/\s+/)
            .filter((word) => word && !this.stopWords.has(word));
    }

    // Opens or closes the assistant panel.
    toggleChat(forceState = null) {
        this.isOpen = forceState !== null ? forceState : !this.isOpen;
        this.chatWindow.classList.toggle('is-open', this.isOpen);
        this.toggleBtn.setAttribute('aria-expanded', this.isOpen ? 'true' : 'false');

        if (this.isOpen) {
            this.inputField.focus();
            this.scrollToBottom();
        }
    }

    // Submits the user's message and triggers local retrieval.
    handleSend() {
        const text = this.inputField.value.trim();
        if (!text || this.isTyping) return;
        this.inputField.value = '';
        this.addMessage(text, true);
        this.respond(text);
    }

    // Appends a formatted user or assistant message bubble.
    addMessage(text, isUser = false) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${isUser ? 'user-message' : 'ai-message'}`;
        if (isUser) {
            messageDiv.textContent = text;
        } else {
            messageDiv.innerHTML = this.parseMarkdown(text);
        }
        this.messagesContainer.appendChild(messageDiv);
        this.scrollToBottom();
    }

    // Safely renders lightweight markdown and trusted internal links/buttons.
    parseMarkdown(text) {
        if (!text) return '';
        let html = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');

        html = html
            .replace(/&lt;a\s+href=&quot;([^&]+)&quot;\s+class=&quot;([^&]+)&quot;&gt;([\s\S]+?)&lt;\/a&gt;/gi, '<a href="$1" class="$2">$3</a>')
            .replace(/&lt;button\s+class=&quot;([^&]+)&quot;\s+data-query=&quot;([^&]+)&quot;&gt;([\s\S]+?)&lt;\/button&gt;/gi, '<button type="button" class="$1" data-query="$2">$3</button>')
            .replace(/&lt;br\s*\/?&gt;/gi, '<br>');

        html = html.replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/\*([\s\S]+?)\*/g, '<em>$1</em>');
        html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" class="chat-link-inline">$1</a>');
        return html;
    }

    // Retrieves live dossiers from DossierManager and renders the response.
    async respond(userQuery) {
        this.isTyping = true;
        const typingId = `typing-${Date.now()}`;
        const typingDiv = document.createElement('div');
        typingDiv.id = typingId;
        typingDiv.className = 'message ai-message';
        typingDiv.textContent = 'Searching archive...';
        this.messagesContainer.appendChild(typingDiv);
        this.scrollToBottom();

        try {
            const dossiers = await DossierManager.loadData();
            setTimeout(() => {
                const indicator = document.getElementById(typingId);
                if (indicator) indicator.remove();
                this.addMessage(this.generateLocalResponse(userQuery, dossiers), false);
                this.isTyping = false;
            }, 180);
        } catch (error) {
            console.error('Archive assistant lookup failed:', error);
            const indicator = document.getElementById(typingId);
            if (indicator) indicator.remove();
            this.addMessage('Unable to query the dossier repository right now.', false);
            this.isTyping = false;
        }
    }

    // Computes Levenshtein edit distance for fuzzy spelling tolerance.
    levenshteinDistance(a, b) {
        const matrix = Array.from({ length: b.length + 1 }, (_, i) => [i]);
        for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
        for (let i = 1; i <= b.length; i++) {
            for (let j = 1; j <= a.length; j++) {
                matrix[i][j] = b.charAt(i - 1) === a.charAt(j - 1)
                    ? matrix[i - 1][j - 1]
                    : Math.min(matrix[i - 1][j - 1] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j] + 1);
            }
        }
        return matrix[b.length][a.length];
    }

    cleanString(str) {
        return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    // Ranks all indexed dossiers dynamically by metadata, keywords, place, and fuzzy distance.
    generateLocalResponse(userQuery, dossiers = []) {
        const query = userQuery.toLowerCase().trim();
        const cleanQuery = this.cleanString(query);

        const greetings = ['hello', 'hi', 'hey', 'greetings', 'good morning', 'good afternoon'];
        if (greetings.some((g) => query === g || query.startsWith(`${g} `))) {
            return `Welcome to the Archive Assistant. Currently indexing **${dossiers.length} dossiers**.<br><br>`
                + `Ask about any topic, institution, or country, or type **"list"** to inspect all categories.`;
        }

        const listTriggers = ['list', 'dossiers', 'dossier', 'all dossiers', 'index', 'show all', 'categories'];
        if (listTriggers.some((t) => query === t || query.startsWith(`${t} `) || (query.length < 15 && query.includes(t)))) {
            const categories = {};
            dossiers.forEach((d) => {
                if (!categories[d.category]) categories[d.category] = [];
                categories[d.category].push(d);
            });

            let listHtml = `Indexed categories (${dossiers.length} records):<br>`;
            Object.entries(categories).sort((a, b) => a[0].localeCompare(b[0])).forEach(([cat, items]) => {
                listHtml += `<br><strong>${cat}</strong> (${items.length}):<br>`;
                items.slice(0, 3).forEach((item) => {
                    listHtml += `• <a href="#dossier/${item.id}" class="chat-link-inline">${item.title}</a><br>`;
                });
                if (items.length > 3) {
                    listHtml += `• <em>...and ${items.length - 3} more</em><br>`;
                }
            });
            listHtml += `<br>Open the full <a href="#dossiers" class="chat-link-inline">Dossier Index</a> to filter all records.`;
            return listHtml;
        }

        const activeDossierId = this.getActiveDossierId();
        if (activeDossierId && this.isContextualQuery(query)) {
            const activeDossier = dossiers.find((d) => d.id === activeDossierId);
            if (activeDossier) {
                if (query.includes('keyword')) {
                    return `<strong>Keywords for <a href="#dossier/${activeDossier.id}" class="chat-link-inline">${activeDossier.title}</a></strong>:<br><br>`
                        + activeDossier.keywords.map((kw) => `• ${kw}`).join('<br>');
                }
                return `<strong>Active Dossier: <a href="#dossier/${activeDossier.id}" class="chat-link-inline">${activeDossier.title}</a></strong><br><br>`
                    + `<strong>Category:</strong> ${activeDossier.category}<br>`
                    + `<strong>Summary:</strong> ${activeDossier.summary}<br><br>`
                    + `<strong>Keywords:</strong> ${activeDossier.keywords.slice(0, 5).join(', ')}.`;
            }
        }

        const scored = dossiers.map((dossier) => {
            let score = 0;
            const titleLower = dossier.title.toLowerCase();
            const summaryLower = dossier.summary.toLowerCase();
            const cleanTitle = this.cleanString(dossier.title);
            const cleanId = this.cleanString(dossier.id);

            if (cleanQuery === cleanTitle || cleanQuery === cleanId) score += 35;

            this.thematicMatrix.forEach((entry) => {
                const matched = entry.keywords.some((kw) => query.includes(kw));
                if (matched && entry.ids.includes(dossier.id)) score += 15;
            });

            (dossier.keywords || []).forEach((kw) => {
                const kwLower = kw.toLowerCase();
                if (query.includes(kwLower) || cleanQuery.includes(this.cleanString(kw))) {
                    score += kwLower.includes(' ') ? 12 : 6;
                }
            });

            if (query.includes(dossier.category.toLowerCase())) score += 6;
            if ((dossier.place || []).some((p) => query.includes(p.toLowerCase()))) score += 5;

            const contentWords = this.removeStopWords(query);
            const titleWords = titleLower.split(/\s+/);
            const kwWords = (dossier.keywords || []).flatMap((kw) => kw.toLowerCase().split(/\s+/));

            contentWords.forEach((qWord) => {
                if (qWord.length <= 2) return;
                if (titleLower.includes(qWord)) score += 6;
                if (summaryLower.includes(qWord)) score += 2;
                (dossier.keywords || []).forEach((kw) => {
                    if (kw.toLowerCase().includes(qWord)) score += 4;
                });
                titleWords.forEach((tWord) => {
                    if (tWord.length > 3) {
                        const dist = this.levenshteinDistance(qWord, tWord);
                        if (dist === 1 || (qWord.length >= 6 && dist <= 2)) score += 4;
                    }
                });
                kwWords.forEach((kWord) => {
                    if (kWord.length > 3) {
                        const dist = this.levenshteinDistance(qWord, kWord);
                        if (dist === 1 || (qWord.length >= 6 && dist <= 2)) score += 3;
                    }
                });
            });

            return { dossier, score };
        });

        const matches = scored.filter((item) => item.score > 0).sort((a, b) => b.score - a.score);
        const bestMatch = matches[0];

        if (bestMatch && bestMatch.score >= 5) {
            const related = dossiers
                .filter((d) => d.id !== bestMatch.dossier.id && d.category === bestMatch.dossier.category)
                .slice(0, 2);
            const relatedText = related.length > 0
                ? `<br><br><strong>Related Dossiers:</strong><br>${related.map((r) => `• <a href="#dossier/${r.id}" class="chat-link-inline">${r.title}</a>`).join('<br>')}`
                : '';

            return `<strong><a href="#dossier/${bestMatch.dossier.id}" class="chat-link-inline">${bestMatch.dossier.title}</a></strong><br><br>`
                + `<strong>Category:</strong> ${bestMatch.dossier.category}<br>`
                + `<strong>Summary:</strong> ${bestMatch.dossier.summary}`
                + relatedText;
        }

        if (matches.length > 0) {
            const suggestions = matches.slice(0, 3).map((m) => m.dossier);
            let html = `No exact match found for <em>"${userQuery}"</em>.<br><br><strong>Suggested dossiers:</strong><br>`;
            suggestions.forEach((item) => {
                html += `• <button class="did-you-mean-btn" data-query="${item.title}">${item.title}</button><br>`;
            });
            html += `<br>Or type **"list"** to browse all categories.`;
            return html;
        }

        return `No matching records were found for <em>"${userQuery}"</em>. Try a specific entity or topic, or type **"list"** to view all categories.`;
    }

    scrollToBottom() {
        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.aiChat = new AiChatWidget();
});
