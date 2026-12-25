// Scores the Malayalam repair on real PDFs, in Chrome, against a reference
// text (OCR or typed) for some of each file's pages. Character error rate on
// Malayalam letters only: spaces, Latin, digits and punctuation are dropped,
// and chillus are written one way (ൽ and ല്‍ count as the same).
//
// Usage: node tools/malayalam/score.mjs LIST.tsv [outdir]
// LIST.tsv: id <tab> path to the PDF <tab> folder with ref_pN.txt or ocr_pN.txt
// files, N being the page number. The PDFs and references are not kept in the
// repository.
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright-core';

const CHILLU = { 'ൺ': 'ണ്', 'ൻ': 'ന്', 'ർ': 'ര്', 'ൽ': 'ല്', 'ൾ': 'ള്', 'ൿ': 'ക്' };
export const malOnly = s => s.normalize('NFC').replace(/[\u0D7A-\u0D7F]/g, c => CHILLU[c] || c)
    .replace(/[^\u0D00-\u0D7F]/g, '').replace(/[\u0D66-\u0D6F]/g, '');
// Malayalam words of two letters or more, written as malOnly writes them
export const malayalamWords = t => (t.normalize('NFC').match(/[\u0D00-\u0D65\u0D70-\u0D7F\u200C\u200D]+/g) || [])
    .map(malOnly).filter(w => w.length >= 2);
export function distance(a, b) {
    if (!a.length || !b.length) return a.length || b.length;
    let prev = new Uint32Array(b.length + 1).map((_, j) => j), cur = new Uint32Array(b.length + 1);
    for (let i = 1; i <= a.length; i++) {
        cur[0] = i;
        for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), prev[j] + 1, cur[j - 1] + 1);
        [prev, cur] = [cur, prev];
    }
    return prev[b.length];
}

if (import.meta.url === `file://${process.argv[1]}`) {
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
    // Malayalam words of the reference found in the text, order ignored (the
    // reference may read a page's columns in another order)
    const words = t => (malayalamWords(t));
    const found = (t, ref) => {
        const have = new Map();
        for (const w of words(t)) have.set(w, (have.get(w) || 0) + 1);
        let n = 0;
        for (const w of ref) if (have.get(w)) { n++; have.set(w, have.get(w) - 1); }
        return ref.length ? (n / ref.length).toFixed(3) : '-';
    };
    console.log(['id', 'letters', 'before', 'after', 'words', 'words_before', 'words_after', 'ms', 'what'].join('\t'));
    for (const [id, pdf, refDir] of rows) {
        const refs = fs.readdirSync(refDir).filter(f => /^(ref|ocr)_p\d+\.txt$/.test(f))
            .map(f => [+f.match(/\d+/)[0], f]).sort((a, b) => a[0] - b[0]);
        const r = await page.evaluate(async ([b64, numbers]) => {
            const t0 = performance.now();
            const all = await readPdfPages(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
            const ms = performance.now() - t0;
            const pages = numbers.map(n => all[n - 1]);
            return {
                ms,
                after: pages.map(p => pdfToText([p]).plain),
                before: pages.map(p => pdfToText([{ ...p, items: p.original || p.items }]).plain),
                found: pages.map(p => p.malayalam).filter(Boolean),
            };
        }, [fs.readFileSync(pdf).toString('base64'), refs.map(r => r[0])]);
        const ref = malOnly(refs.map(([, f]) => fs.readFileSync(path.join(refDir, f), 'utf8')).join('\n'));
        const cer = t => Math.min(1, distance(malOnly(t.join('\n')), ref) / Math.max(1, ref.length)).toFixed(3);
        const what = {};
        for (const f of r.found) for (const [k, v] of Object.entries(f)) what[k] = Array.isArray(v) ? [...new Set([...(what[k] || []), ...v])] : (what[k] || 0) + v;
        const refWords = words(refs.map(([, f]) => fs.readFileSync(path.join(refDir, f), 'utf8')).join('\n'));
        console.log([id, ref.length, cer(r.before), cer(r.after), refWords.length, found(r.before.join('\n'), refWords), found(r.after.join('\n'), refWords), Math.round(r.ms), JSON.stringify(what)].join('\t'));
        if (out) {
            fs.mkdirSync(path.join(out, id), { recursive: true });
            refs.forEach(([n], i) => {
                fs.writeFileSync(path.join(out, id, `before_p${n}.txt`), r.before[i]);
                fs.writeFileSync(path.join(out, id, `after_p${n}.txt`), r.after[i]);
            });
        }
    }
    await browser.close();
    server.close();
}
