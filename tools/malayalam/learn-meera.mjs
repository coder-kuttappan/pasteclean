// Finds the Meera glyph shapes in PDFs that the Meera font files don't have
// (a later build that isn't in SMC's repository) and names each one after
// the font glyph it looks like, when the match is close and clear. Shapes it
// can't name go on a picture sheet, to be read by eye into meera-seed.json.
//
// Usage, from the repository folder:
//   node tools/malayalam/learn-meera.mjs OUTDIR FONT.ttf [FONT.ttf...] -- PDF [PDF...]
// Writes tools/malayalam/meera-learned.json, and OUTDIR/unread.svg and
// OUTDIR/unread.json (numbered shapes left to read by eye, with the nearest
// font glyph beside each). The PDFs are read in Chrome, as the app reads them.
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright-core';
import { meeraLabels, hindiFontShapes } from './meera-labels.mjs';

const args = process.argv.slice(2);
const cut = args.indexOf('--');
const [outDir, ...fonts] = args.slice(0, cut), pdfs = args.slice(cut + 1);
if (cut < 2 || !pdfs.length) { console.error('Usage: learn-meera.mjs OUTDIR FONT.ttf... -- PDF...'); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });

// A glyph's contours as polygons (TrueType points, curves cut into short lines)
function polygons(contours) {
    return contours.map(c => {
        const pts = [];
        const n = c.length;
        if (!n) return pts;
        // Start at an on-curve point (or between two off-curve ones)
        let s = c.findIndex(p => p[2]);
        const at = i => c[((i % n) + n) % n];
        const start = s >= 0 ? at(s) : [(at(0)[0] + at(1)[0]) / 2, (at(0)[1] + at(1)[1]) / 2, 1];
        if (s < 0) s = 0;
        pts.push(start);
        let prev = start;
        for (let k = 1; k <= n; k++) {
            const p = at(s + k);
            if (p[2]) { pts.push(p); prev = p; continue; }
            const q = at(s + k + 1);
            const end = q[2] ? q : [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 1];
            for (const t of [0.25, 0.5, 0.75, 1]) {
                pts.push([(1 - t) ** 2 * prev[0] + 2 * (1 - t) * t * p[0] + t * t * end[0], (1 - t) ** 2 * prev[1] + 2 * (1 - t) * t * p[1] + t * t * end[1]]);
            }
            prev = end;
            if (q[2]) k++;
        }
        return pts;
    }).filter(p => p.length > 2);
}
// Filled cells of a grid over the glyph (font units, even-odd fill)
function raster(polys, unit = 20, w = 240, h = 160, ox = 20, oy = 50) {
    const grid = new Uint8Array(w * h);
    for (let r = 0; r < h; r++) {
        const y = (h - 1 - r - oy + 0.5) * unit, xs = [];
        for (const p of polys) for (let i = 0; i < p.length; i++) {
            const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
            if ((ay <= y) !== (by <= y)) xs.push(ax + (y - ay) / (by - ay) * (bx - ax));
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) {
            const c0 = Math.max(0, Math.ceil(xs[i] / unit - 0.5) + ox), c1 = Math.min(w - 1, Math.floor(xs[i + 1] / unit - 0.5) + ox);
            for (let c = c0; c <= c1; c++) grid[r * w + c] = 1;
        }
    }
    return grid;
}
const overlap = (a, b) => { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { i += a[k] & b[k]; u += a[k] | b[k]; } return u ? i / u : 1; };
const svgPath = polys => polys.map(p => 'M' + p.map(([x, y]) => `${x.toFixed(0)} ${(-y).toFixed(0)}`).join('L') + 'Z').join('');

// The font glyphs, named
const refs = [], known = new Set();
for (const [build, f] of fonts.entries()) {
    const bytes = new Uint8Array(fs.readFileSync(f));
    const shapes = hindiFontShapes(bytes), { label, glyphName } = meeraLabels(bytes);
    for (let g = 1; g < shapes.numGlyphs; g++) {
        const key = shapes.keyOfGlyph(g), l = label.get(g);
        if (!key || !l) continue;
        known.add(key);
        // Meera's empty "half" glyphs look like the whole letter: never match those
        if (l.tag === 'half' || refs.some(r => r.key === key)) continue;
        const polys = polygons(shapes.points(g));
        refs.push({ key, build, text: l.text, name: glyphName(g), polys, grid: raster(polys) });
    }
}

// The Meera fonts embedded in the PDFs, read in Chrome as the app reads them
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
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
const embedded = [];
for (const pdf of pdfs) {
    const found = await page.evaluate(async b64 => {
        const lib = await loadPdfjs();
        const doc = await lib.getDocument({ data: Uint8Array.from(atob(b64), c => c.charCodeAt(0)), isEvalSupported: false, disableFontFace: true, fontExtraProperties: true }).promise;
        const out = {};
        for (let n = 1; n <= doc.numPages; n++) {
            const p = await doc.getPage(n);
            for (const g of hindiPageGlyphs(lib, p, await p.getOperatorList())) {
                if (g.font?.data && /meera/i.test(g.font.name) && !out[g.font.id]) {
                    let s = '';
                    for (const b of g.font.data) s += String.fromCharCode(b);
                    out[g.font.id] = btoa(s);
                }
            }
        }
        return Object.values(out);
    }, fs.readFileSync(pdf).toString('base64'));
    for (const b64 of found) embedded.push({ pdf: path.basename(pdf), bytes: new Uint8Array(Buffer.from(b64, 'base64')) });
}
await browser.close();
server.close();

const learned = {}, unread = [];
for (const e of embedded) {
    const shapes = hindiFontShapes(e.bytes);
    for (let g = 1; g < shapes.numGlyphs; g++) {
        const key = shapes.keyOfGlyph(g);
        if (!key || known.has(key) || learned[key] || unread.some(u => u.key === key)) continue;
        const polys = polygons(shapes.points(g));
        if (!polys.length) continue;
        const grid = raster(polys);
        // Best first; on a tie, the font given first
        const ranked = refs.map(r => [overlap(grid, r.grid), r]).sort((a, b) => b[0] - a[0] || a[1].build - b[1].build);
        const [best, ref] = ranked[0];
        // Close, and every near match in the same font names the same letters
        if (best >= 0.85 && ranked.filter(([s, r]) => s > best - 0.03 && r.build === ref.build).every(([, r]) => r.text === ref.text)) learned[key] = ref.text;
        else unread.push({ key, pdf: e.pdf, near: ref.text, nearName: ref.name, score: +best.toFixed(3), polys, refPolys: ref.polys });
    }
}
fs.writeFileSync(new URL('meera-learned.json', import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(learned).sort()), null, 1) + '\n');
fs.writeFileSync(path.join(outDir, 'unread.json'), JSON.stringify(unread.map(({ polys, refPolys, ...u }, i) => ({ n: i, ...u })), null, 1));
// The sheet: each unread shape (left) beside the nearest font glyph (right)
const cell = 360, cols = 4;
const cells = unread.map((u, i) => {
    const x = (i % cols) * cell * 2, y = Math.floor(i / cols) * cell;
    return `<g transform="translate(${x},${y})"><rect width="${cell * 2}" height="${cell}" fill="none" stroke="#ccc"/>`
        + `<text x="8" y="40" font-size="32">${i}</text>`
        + `<path transform="translate(60,250) scale(0.12)" d="${svgPath(u.polys)}" fill-rule="evenodd"/>`
        + `<path transform="translate(380,250) scale(0.12)" d="${svgPath(u.refPolys)}" fill-rule="evenodd" fill="#888"/>`
        + `<text x="380" y="340" font-size="24" fill="#888">${u.nearName}</text></g>`;
});
fs.writeFileSync(path.join(outDir, 'unread.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="${cols * cell * 2}" height="${Math.ceil(unread.length / cols) * cell}"><rect width="100%" height="100%" fill="#fff"/>${cells.join('')}</svg>\n`);
console.log(`${embedded.length} embedded Meera fonts; ${Object.keys(learned).length} shapes named; ${unread.length} left to read (${outDir}/unread.svg)`);
