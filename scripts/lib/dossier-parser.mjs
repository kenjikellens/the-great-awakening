import fs from 'node:fs';
import path from 'node:path';

// Represents a single indexed dossier metadata record extracted from HTML.
export class DossierRecord {
    constructor({
        id,
        title,
        summary,
        category = 'Archive Record',
        place = ['Global'],
        keywords = [],
        dateCreated,
        lastModified,
        critical_angle = ''
    }) {
        this.id = id;
        this.title = title;
        this.summary = summary;
        this.category = category;
        this.place = place;
        this.keywords = keywords;
        this.dateCreated = dateCreated;
        this.lastModified = lastModified;
        if (critical_angle) {
            this.critical_angle = critical_angle;
        }
    }
}

// Parses standalone dossier HTML files into structured DossierRecord objects.
export class DossierParser {
    decodeEntities(text) {
        return String(text || '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#0?39;/g, "'")
            .replace(/&nbsp;/g, ' ')
            .replace(/&mdash;/g, '—')
            .replace(/&ndash;/g, '–')
            .replace(/\s+/g, ' ')
            .trim();
    }

    stripTags(html) {
        return this.decodeEntities(String(html || '').replace(/<[^>]+>/g, ' '));
    }

    extractMeta(html, name) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const tagRe = new RegExp(`<meta\\b[^>]*name=["']${escaped}["'][^>]*>`, 'i');
        const match = html.match(tagRe);
        if (!match) return '';
        const contentMatch = match[0].match(/content=(?:"([^"]*)"|'([^']*)')/i);
        return contentMatch ? this.decodeEntities(contentMatch[1] ?? contentMatch[2]) : '';
    }

    extractTagText(html, tagName) {
        const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
        const match = html.match(re);
        return match ? this.stripTags(match[1]) : '';
    }

    extractHeaderSummary(html) {
        const headerMatch = html.match(/<header\b[^>]*class=["'][^"']*dossier-header[^"']*["'][^>]*>([\s\S]*?)<\/header>/i);
        if (headerMatch) {
            const pText = this.extractTagText(headerMatch[1], 'p');
            if (pText) return pText;
        }
        const firstP = this.extractTagText(html, 'p');
        return firstP.length > 260 ? `${firstP.slice(0, 257).trim()}...` : firstP;
    }

    extractInfoboxValue(html, labels) {
        const rowRe = /<tr\b[^>]*>\s*<th\b[^>]*>([\s\S]*?)<\/th>\s*<td\b[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi;
        let match;
        while ((match = rowRe.exec(html)) !== null) {
            const th = this.stripTags(match[1]).toLowerCase();
            if (labels.some(label => th.includes(label))) {
                return this.stripTags(match[2]);
            }
        }
        return '';
    }

    extractCrossLinks(html) {
        const links = new Set();
        const re = /href=["']#dossier\/([a-z0-9-]+)["']/gi;
        let match;
        while ((match = re.exec(html)) !== null) {
            links.add(match[1]);
        }
        return [...links];
    }

    deriveKeywords(title, html) {
        const words = new Set();
        const titleParts = title.split(/[\s:()\-–—,/]+/).filter(w => w.length > 3);
        for (const part of titleParts) words.add(part);
        const boldRe = /<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi;
        let match;
        while ((match = boldRe.exec(html)) !== null && words.size < 10) {
            const val = this.stripTags(match[1]).replace(/[:.,]+$/, '');
            if (val.length > 2 && val.length < 40) words.add(val);
        }
        return [...words].slice(0, 10);
    }

    parseFile(filePath, existingRecord = null) {
        const html = fs.readFileSync(filePath, 'utf8');
        const slug = path.basename(filePath, '.html');
        const stat = fs.statSync(filePath);
        const mtimeIso = stat.mtime.toISOString().slice(0, 10);

        const metaTitle = this.extractMeta(html, 'dossier:title');
        const h1Title = this.extractTagText(html, 'h1');
        const rawDocTitle = this.extractTagText(html, 'title').replace(/\s*\|\s*Research Dossier\s*$/i, '').trim();
        const title = metaTitle || h1Title || rawDocTitle || existingRecord?.title || slug;

        const metaSummary = this.extractMeta(html, 'dossier:summary');
        const summary = metaSummary || existingRecord?.summary || this.extractHeaderSummary(html) || title;

        const metaCategory = this.extractMeta(html, 'dossier:category');
        const infoboxCategory = this.extractInfoboxValue(html, ['category', 'domain', 'sector']);
        const category = metaCategory || existingRecord?.category || infoboxCategory || 'Archive Record';

        const metaPlace = this.extractMeta(html, 'dossier:place');
        const placeList = metaPlace
            ? metaPlace.split(',').map(s => s.trim()).filter(Boolean)
            : (Array.isArray(existingRecord?.place) && existingRecord.place.length ? existingRecord.place : ['Global']);

        const metaKeywords = this.extractMeta(html, 'dossier:keywords');
        const keywords = metaKeywords
            ? metaKeywords.split(',').map(s => s.trim()).filter(Boolean)
            : (Array.isArray(existingRecord?.keywords) && existingRecord.keywords.length
                ? existingRecord.keywords
                : this.deriveKeywords(title, html));

        const dateCreated = this.extractMeta(html, 'dossier:dateCreated') || existingRecord?.dateCreated || mtimeIso;
        const lastModified = this.extractMeta(html, 'dossier:lastModified') || existingRecord?.lastModified || mtimeIso;
        const critical_angle = this.extractMeta(html, 'dossier:critical-angle') || existingRecord?.critical_angle || '';

        return new DossierRecord({
            id: slug,
            title,
            summary,
            category,
            place: placeList,
            keywords,
            dateCreated,
            lastModified,
            critical_angle
        });
    }

    scanDirectory(dossiersDir, existingMap = new Map()) {
        if (!fs.existsSync(dossiersDir)) return [];
        const files = fs.readdirSync(dossiersDir)
            .filter(name => name.endsWith('.html'))
            .sort((a, b) => a.localeCompare(b));

        const records = files.map(file => {
            const slug = path.basename(file, '.html');
            return this.parseFile(path.join(dossiersDir, file), existingMap.get(slug) || null);
        });

        records.sort((a, b) => b.lastModified.localeCompare(a.lastModified) || a.title.localeCompare(b.title));
        return records;
    }
}
