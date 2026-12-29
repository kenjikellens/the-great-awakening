import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DossierParser } from './lib/dossier-parser.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dossiersDir = path.join(rootDir, 'pages', 'dossiers');
const dataPath = path.join(rootDir, 'data', 'dossiers-data.json');
const checkOnly = process.argv.includes('--check');

const parser = new DossierParser();
let existing = [];
if (fs.existsSync(dataPath)) {
    existing = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
}
const existingMap = new Map(existing.map(item => [item.id, item]));
const records = parser.scanDirectory(dossiersDir, existingMap);
const validIds = new Set(records.map(r => r.id));

// Verify every internal #dossier/<slug> cross-link resolves to an HTML dossier file.
const brokenLinks = [];
for (const file of fs.readdirSync(dossiersDir).filter(f => f.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(dossiersDir, file), 'utf8');
    const links = parser.extractCrossLinks(html);
    for (const target of links) {
        if (!validIds.has(target)) {
            brokenLinks.push(`${file} -> #dossier/${target}`);
        }
    }
}

if (brokenLinks.length > 0) {
    console.error('Broken internal cross-links detected:');
    brokenLinks.forEach(item => console.error(`  - ${item}`));
    process.exitCode = 1;
}

if (checkOnly) {
    console.log(`Checked ${records.length} dossiers (${brokenLinks.length} broken cross-links).`);
} else {
    fs.writeFileSync(dataPath, JSON.stringify(records, null, 2) + '\n', 'utf8');
    console.log(`Synchronized ${records.length} dossiers to data/dossiers-data.json.`);
}
