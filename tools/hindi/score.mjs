// Scores the Hindi repair on real PDFs, in Chrome, against a reference text
// (OCR or typed) for the first pages of each file. Character error rate on
// Hindi letters only: spaces, Latin, digits and punctuation are dropped.
//
// Usage: node tools/hindi/score.mjs LIST.tsv
// LIST.tsv: id <tab> path to the PDF <tab> folder with ref_p1.txt, ref_p2.txt...
// The PDFs and references are not kept in the repository.
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright-core';

const devOnly = s => s.normalize('NFC').normalize('NFD').replace(/[\u200B-\u200D]/g, '')
    .replace(/[\u0964-\u0970]/g, '').replace(/[^\u0900-\u097F]/g, '');
function distance(a, b) {
    if (!a.length || !b.length) return a.length || b.length;
    let prev = new Uint32Array(b.length + 1).map((_, j) => j), cur = new Uint32Array(b.length + 1);
    for (let i = 1; i <= a.length; i++) {
        cur[0] = i;
        for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), prev[j] + 1, cur[j - 1] + 1);
        [prev, cur] = [cur, prev];
    }
    return prev[b.length];
}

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

const rows = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map(l => l.split('\t'));
const out = process.argv[3];
console.log(['id', 'hindi_letters', 'before', 'after', 'ms', 'what'].join('\t'));
for (const [id, pdf, refDir] of rows) {
    const refs = fs.readdirSync(refDir).filter(f => /^(ref|ocr)_p\d+\.txt$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)));
    const ref = devOnly(refs.map(f => fs.readFileSync(path.join(refDir, f), 'utf8')).join('\n'));
    const r = await page.evaluate(async ([b64, n]) => {
        const t0 = performance.now();
        const pages = (await readPdfPages(Uint8Array.from(atob(b64), c => c.charCodeAt(0)))).slice(0, n);
        const ms = performance.now() - t0;
        const after = pdfToText(pages).plain;
        const before = pdfToText(pages.map(p => ({ ...p, items: p.original || p.items }))).plain;
        return { before, after, ms, found: pages.map(p => p.hindi).filter(Boolean) };
    }, [fs.readFileSync(pdf).toString('base64'), refs.length]);
    const cer = t => Math.min(1, distance(devOnly(t), ref) / ref.length).toFixed(3);
    const what = r.found.reduce((s, f) => ({ old: s.old + f.old, lohit: s.lohit + f.lohit, other: [...new Set([...s.other, ...f.other])], skipped: [...new Set([...s.skipped, ...f.skipped])] }), { old: 0, lohit: 0, other: [], skipped: [] });
    console.log([id, ref.length, cer(r.before), cer(r.after), Math.round(r.ms), JSON.stringify(what)].join('\t'));
    if (out) { fs.mkdirSync(path.join(out, id), { recursive: true }); fs.writeFileSync(path.join(out, id, 'before.txt'), r.before); fs.writeFileSync(path.join(out, id, 'after.txt'), r.after); }
}
await browser.close();
server.close();
