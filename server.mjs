import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DossierParser } from './scripts/lib/dossier-parser.mjs';

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon'
};

// Serves the static archive and provides live procedural dossier discovery at /api/dossiers.
export class ArchiveServer {
    constructor(rootDir, port = Number(process.env.PORT || 8080)) {
        this.rootDir = rootDir;
        this.port = port;
        this.parser = new DossierParser();
        this.dossiersDir = path.join(rootDir, 'pages', 'dossiers');
        this.dataPath = path.join(rootDir, 'data', 'dossiers-data.json');
    }

    scanDossiersFolder() {
        let existingMap = new Map();
        if (fs.existsSync(this.dataPath)) {
            try {
                const parsed = JSON.parse(fs.readFileSync(this.dataPath, 'utf8'));
                existingMap = new Map(parsed.map(item => [item.id, item]));
            } catch {
                existingMap = new Map();
            }
        }
        return this.parser.scanDirectory(this.dossiersDir, existingMap);
    }

    sendJson(res, status, payload) {
        res.writeHead(status, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-cache'
        });
        res.end(JSON.stringify(payload));
    }

    handleRequest(req, res) {
        const reqUrl = new URL(req.url || '/', `http://localhost:${this.port}`);
        const pathname = decodeURIComponent(reqUrl.pathname);

        if (pathname === '/api/dossiers') {
            const records = this.scanDossiersFolder();
            this.sendJson(res, 200, records);
            return;
        }

        const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const resolved = path.resolve(this.rootDir, relPath);
        if (!resolved.startsWith(this.rootDir)) {
            res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Forbidden');
            return;
        }

        fs.stat(resolved, (err, stat) => {
            if (err) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Not Found');
                return;
            }

            if (stat.isDirectory()) {
                // Expose clean HTML directory links so client-side auto-discovery also works.
                const entries = fs.readdirSync(resolved).sort((a, b) => a.localeCompare(b));
                const list = entries.map(name => `<li><a href="${encodeURIComponent(name)}">${name}</a></li>`).join('');
                res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
                res.end(`<!DOCTYPE html><html><body><ul>${list}</ul></body></html>`);
                return;
            }

            const ext = path.extname(resolved).toLowerCase();
            res.writeHead(200, {
                'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
                'Cache-Control': 'no-cache'
            });
            fs.createReadStream(resolved).pipe(res);
        });
    }

    start() {
        const server = http.createServer((req, res) => this.handleRequest(req, res));
        server.listen(this.port, () => {
            console.log(`The Great Awakening archive server running at http://localhost:${this.port}`);
        });
        return server;
    }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
    new ArchiveServer(rootDir).start();
}
