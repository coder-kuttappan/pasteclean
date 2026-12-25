// Draws every ML-TT character in the given PDFs, the way each PDF's own
// embedded font draws it, with the character the PDF's text map gives (the
// key in lib/malayalam-mltt.js) and its code under it. This is the picture the
// table was read from.
//
// Usage, from the repository folder:
//   node tools/malayalam/mltt-sheet.mjs OUT.png PDF [PDF...]
// One cell per character, from the first font and file that uses it.
import fs from 'node:fs';
import { createServer } from 'node:http';
import { chromium } from 'playwright-core';

const [out, ...pdfs] = process.argv.slice(2);
if (!out || !pdfs.length) { console.error('Usage: mltt-sheet.mjs OUT.png PDF...'); process.exit(1); }
const root = new URL('../../', import.meta.url);
const server = createServer(async (req, res) => {
    const p = req.url.split('?')[0].slice(1) || 'index.html';
    try {
        const body = await fs.promises.readFile(new URL(p, root));
        res.setHeader('content-type', /\.m?js$/.test(p) ? 'text/javascript' : p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream');
        res.end(body);
    } catch { res.statusCode = 404; res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
// Each character once: the font file that draws it and the glyph's code there
const cells = new Map();
for (const pdf of pdfs) {
    const found = await page.evaluate(async b64 => {
        const lib = await loadPdfjs();
        const doc = await lib.getDocument({ data: Uint8Array.from(atob(b64), c => c.charCodeAt(0)), isEvalSupported: false, disableFontFace: true, fontExtraProperties: true }).promise;
        const out = [];
        for (let n = 1; n <= doc.numPages; n++) {
            const p = await doc.getPage(n);
            for (const g of hindiPageGlyphs(lib, p, await p.getOperatorList())) {
                if (!g.font?.data || !ML_TT_FONT.test(g.font.name) || !g.uni || out.some(o => o.uni === g.uni)) continue;
                let s = '';
                for (const b of g.font.data) s += String.fromCharCode(b);
                out.push({ uni: g.uni, ch: g.ch, font: g.font.name, data: btoa(s) });
            }
        }
        return out;
    }, fs.readFileSync(pdf).toString('base64'));
    for (const f of found) if (!cells.has(f.uni)) cells.set(f.uni, f);
}
const list = [...cells.values()].sort((a, b) => a.uni.codePointAt(0) - b.uni.codePointAt(0));
const height = await page.evaluate(async list => {
    document.body.innerHTML = '';
    document.body.style.margin = 0;
    const cols = 10, cw = 160, ch = 170;
    const canvas = document.createElement('canvas');
    canvas.width = cols * cw;
    canvas.height = Math.ceil(list.length / cols) * ch;
    document.body.appendChild(canvas);
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    for (const [i, cell] of list.entries()) {
        const face = new FontFace(`f${i}`, Uint8Array.from(atob(cell.data), x => x.charCodeAt(0)));
        await face.load();
        document.fonts.add(face);
        const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
        c.strokeStyle = '#ccc';
        c.strokeRect(x, y, cw, ch);
        c.fillStyle = '#000';
        c.font = `96px f${i}`;
        c.fillText(cell.ch, x + 25, y + 110);
        c.font = '14px monospace';
        c.fillStyle = '#c00';
        c.fillText(`${JSON.stringify(cell.uni)} U+${cell.uni.codePointAt(0).toString(16).toUpperCase()}`, x + 3, y + 160);
    }
    return canvas.height;
}, list);
await page.setViewportSize({ width: 1600, height: Math.max(200, height) });
await page.screenshot({ path: out, fullPage: true });
await browser.close();
server.close();
console.log(`${list.length} characters drawn in ${out}`);
