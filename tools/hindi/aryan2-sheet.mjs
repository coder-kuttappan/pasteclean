// Draws what the Aryan2 table is checked against: every Aryan2 character in
// the PDFs, drawn alone by the PDF's own embedded font, and the commonest words
// next to what lib/hindi-aryan2.js makes of them. For checking the table by eye.
//
// Usage: node tools/hindi/aryan2-sheet.mjs OUT_DIR PDF...
// Writes OUT_DIR/characters.png and OUT_DIR/words.png. The PDFs and pictures
// are not kept in the repository. Nothing is fetched from the network.
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright-core';

const [outDir, ...pdfs] = process.argv.slice(2);
if (!outDir || !pdfs.length) { console.error('Usage: node tools/hindi/aryan2-sheet.mjs OUT_DIR PDF...'); process.exit(1); }
const root = new URL('../../', import.meta.url);
const server = createServer(async (req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    try {
        const body = p.startsWith('/pdf/') ? await fs.promises.readFile(pdfs[+p.slice(5)])
            : p === '/' ? '<!doctype html><body></body>' : await fs.promises.readFile(new URL(p.slice(1), root));
        res.setHeader('content-type', p === '/' ? 'text/html' : /\.m?js$/.test(p) ? 'text/javascript' : 'application/octet-stream');
        res.end(body);
    } catch { res.statusCode = 404; res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.route(u => !u.href.startsWith(base), r => r.abort());
await page.goto(base);
// The app's own glyph reader, taken from index.html
const html = fs.readFileSync(new URL('index.html', root), 'utf8');
const glyphSrc = html.slice(html.indexOf('function hindiPageGlyphs'), html.indexOf('\n}\n', html.indexOf('function hindiPageGlyphs')) + 2);

const pictures = await page.evaluate(async ({ count, glyphSrc }) => {
    await import('/lib/pdfjs-6.5.438/pdf.worker.min.mjs');
    const lib = await import('/lib/pdfjs-6.5.438/pdf.min.mjs');
    const { toUnicode } = await import('/lib/hindi-aryan2.js');
    const hindiPageGlyphs = new Function(`${glyphSrc}; return hindiPageGlyphs;`)();
    const chars = new Map(); // character -> { n, face, ch }
    const words = new Map(); // word -> { n, face, text }
    let faces = 0;
    for (let f = 0; f < count; f++) {
        const data = new Uint8Array(await (await fetch('/pdf/' + f)).arrayBuffer());
        const doc = await lib.getDocument({ data, isEvalSupported: false, disableFontFace: true, fontExtraProperties: true, useWorkerFetch: false }).promise;
        const loaded = new Map();
        for (let n = 1; n <= Math.min(doc.numPages, 4); n++) {
            const p = await doc.getPage(n);
            const glyphs = hindiPageGlyphs(lib, p, await p.getOperatorList()).filter(g => g.font?.data && /aryan ?[23]/i.test(g.font.name) && g.sz > 0);
            for (const g of glyphs) {
                if (!loaded.has(g.font.id)) {
                    const face = new FontFace('a' + faces++, g.font.data);
                    await face.load(); document.fonts.add(face); loaded.set(g.font.id, face.family);
                }
                const c = chars.get(g.uni) ?? { n: 0, face: loaded.get(g.font.id), ch: g.ch };
                c.n++; chars.set(g.uni, c);
            }
            // Words: runs of glyphs on one line between spaces
            let word = null;
            const flush = () => { if (word?.uni) { const w = words.get(word.uni) ?? { n: 0, face: word.face, text: word.text }; w.n++; words.set(word.uni, w); } word = null; };
            for (const g of glyphs) {
                if (!g.uni.trim() || (word && (word.face !== loaded.get(g.font.id) || Math.abs(word.y - g.y) > 1 || g.x - word.end > 0.22 * g.sz))) flush();
                if (!g.uni.trim()) continue;
                word ??= { uni: '', text: '', face: loaded.get(g.font.id), y: g.y, end: g.x };
                word.uni += g.uni; word.text += g.ch; word.end = g.x + g.adv;
            }
            flush();
        }
    }
    const hex = s => [...s].map(c => c.codePointAt(0).toString(16).padStart(2, '0')).join(' ');
    // Every character, drawn alone, with its code
    const list = [...chars].filter(([u]) => u.trim()).sort((a, b) => b[1].n - a[1].n);
    const cols = 8, cw = 120, ch = 130;
    const sheet = document.createElement('canvas');
    sheet.width = cols * cw; sheet.height = Math.ceil(list.length / cols) * ch;
    let x = sheet.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, sheet.width, sheet.height);
    list.forEach(([u, c], i) => {
        const left = (i % cols) * cw, top = Math.floor(i / cols) * ch;
        x.strokeStyle = '#ddd'; x.strokeRect(left, top, cw, ch);
        x.fillStyle = '#c00'; x.font = '13px sans-serif'; x.fillText(`${hex(u)}  ×${c.n}`, left + 4, top + 16);
        x.beginPath(); x.moveTo(left, top + 95); x.lineTo(left + cw, top + 95); x.stroke();
        x.fillStyle = '#000'; x.font = `64px "${c.face}"`; x.fillText(c.ch, left + 30, top + 95);
    });
    const characters = sheet.toDataURL();
    // The commonest words: the PDF's drawing, then the rebuilt Unicode
    const top = [...words].sort((a, b) => b[1].n - a[1].n).slice(0, 80);
    const rows = document.createElement('canvas');
    rows.width = 900; rows.height = top.length * 56 + 10;
    x = rows.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, rows.width, rows.height);
    top.forEach(([u, w], i) => {
        x.fillStyle = '#000'; x.font = `36px "${w.face}"`; x.fillText(w.text, 10, i * 56 + 42);
        x.font = '34px sans-serif'; x.fillText(toUnicode(u), 330, i * 56 + 42);
        x.fillStyle = '#c00'; x.font = '12px sans-serif'; x.fillText(hex(u), 620, i * 56 + 38);
    });
    return { characters, words: rows.toDataURL(), count: list.length };
}, { count: pdfs.length, glyphSrc });
fs.mkdirSync(outDir, { recursive: true });
for (const k of ['characters', 'words']) fs.writeFileSync(path.join(outDir, k + '.png'), Buffer.from(pictures[k].split(',')[1], 'base64'));
console.log(`${pictures.count} characters; wrote characters.png and words.png in ${outDir}`);
await browser.close();
server.close();
