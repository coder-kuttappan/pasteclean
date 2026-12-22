// Stress runner: feeds samples through PasteClean's real page and records
// every destination's output plus loss/order/structure metrics.
// Usage: node stress.mjs REPO_DIR SAMPLES.json OUT.json [--copied] [--limit N]
// Samples: [{id, client, html, expect?}] — untrusted. They're only rendered in
// a sandboxed iframe (no scripts) with every non-local request aborted.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const [repo, samplesPath, outPath, ...flags] = process.argv.slice(2);
const require = createRequire(path.join(repo, 'package.json'));
const { chromium } = require('playwright-core');
const copied = flags.includes('--copied');
const li = flags.indexOf('--limit');
const limit = li >= 0 ? +flags[li + 1] : Infinity;
const samples = JSON.parse(await readFile(samplesPath, 'utf8')).slice(0, limit);
const DESTS = ['markdown', 'outlook', 'gmail', 'word', 'whatsapp'];

let current = '';
const TYPES = { js: 'text/javascript', jpg: 'image/jpeg', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png' };
const server = createServer(async (req, res) => {
    const name = decodeURIComponent(req.url.split('?')[0].slice(1)) || 'index.html';
    if (name === 'harness') {
        res.setHeader('content-type', 'text/html; charset=utf-8');
        return res.end('<!doctype html><meta charset="utf-8"><body><iframe id="f" sandbox="allow-same-origin" style="width:1000px;height:800px"></iframe>');
    }
    if (name === 'sample') {
        // For copied mode: a normal page whose JS is disabled at the context level
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.setHeader('content-security-policy', "script-src 'none'; img-src 'none'; connect-src 'none'; font-src 'none'; style-src 'unsafe-inline'; frame-src 'none'");
        return res.end('<!doctype html><meta charset="utf-8"><body>' + current);
    }
    res.setHeader('content-type', TYPES[name.split('.').pop()] || 'text/html; charset=utf-8');
    try { res.end(await readFile(path.join(repo, name))); }
    catch { res.statusCode = 404; res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const local = u => u.startsWith(base) || u.startsWith('data:') || u.startsWith('about:');

const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext();
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
await ctx.route('**/*', r => local(r.request().url()) ? r.continue() : r.abort());
const harness = await ctx.newPage();
await harness.goto(base + 'harness');
const app = await ctx.newPage();
app.setDefaultTimeout(15000);
await app.goto(base);
let srcCtx, srcPage;
if (copied) {
    srcCtx = await browser.newContext({ javaScriptEnabled: false });
    await srcCtx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    await srcCtx.route('**/*', r => local(r.request().url()) ? r.continue() : r.abort());
    srcPage = await srcCtx.newPage();
}

// Render the sample with no scripts and get the text a person would see
async function render(html) {
    return harness.evaluate(async (html) => {
        const f = document.getElementById('f');
        await new Promise(r => { f.onload = r; f.srcdoc = '<!doctype html><meta charset="utf-8"><body>' + html; });
        const b = f.contentDocument.body;
        const struct = {
            li: b.querySelectorAll('li').length,
            msoList: b.querySelectorAll('p[class*=MsoList], p[style*="mso-list"]').length,
            maxDepth: Math.max(0, ...[...b.querySelectorAll('li')].map(li => { let d = 0, e = li; while ((e = e.parentElement)) if (/^(UL|OL)$/.test(e.tagName)) d++; return d; })),
            blockquote: b.querySelectorAll('blockquote').length,
            borderQuote: [...b.querySelectorAll('div,p,td')].filter(e => /border-left\s*:\s*solid|border-left:\s*\d|border:none;border-left/i.test(e.getAttribute('style') || '')).length,
            cells: [...b.querySelectorAll('table')].filter(t => t.querySelectorAll('tr').length >= 2 && [...t.rows].some(r => r.cells.length >= 2) && !t.querySelector('table')).reduce((n, t) => n + t.querySelectorAll('td,th').length, 0),
            links: b.querySelectorAll('a[href^="http"]').length,
            imgs: b.querySelectorAll('img').length,
            colored: [...b.querySelectorAll('[color],[style*="color"]')].filter(e => /color\s*:\s*(?!#000|black|windowtext|#1f1f1f|#222|inherit)|^(?!#000)/i.test(e.getAttribute('style') || e.getAttribute('color') || '') && e.textContent.trim()).length,
        };
        const plain = b.innerText;
        const sigs = [...b.querySelectorAll('[class*="gmail_signature"], [data-smartmail="gmail_signature"]')];
        sigs.forEach(e => e.style.setProperty('display', 'none', 'important'));
        const plainNoSig = sigs.length ? b.innerText : plain;
        return { plain, plainNoSig, struct };
    }, html);
}

async function runOne(html, plain) {
    return app.evaluate(async ({ html, plain, DESTS }) => {
        clearAll();
        sourceIsAutomatic = true; destinationPicked = false;
        const input = document.getElementById('input');
        input.value = plain;
        const dt = new DataTransfer();
        dt.setData('text/html', html); dt.setData('text/plain', plain);
        input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        await new Promise(r => setTimeout(r, 40));
        const mode = currentInputMode, md = intermediateMarkdown, fallback = usedPlainFallback;
        const out = {};
        const box = document.createElement('div');
        box.style.cssText = 'position:absolute;left:-9999px;width:900px';
        document.body.appendChild(box);
        for (const d of DESTS) {
            setOutputMode(d, { automatic: true });
            renderOutput();
            if (formattedHTML) {
                box.innerHTML = sanitizeHtml(formattedHTML);
                out[d] = { text: box.innerText, html: formattedHTML, li: box.querySelectorAll('li').length,
                    maxDepth: Math.max(0, ...[...box.querySelectorAll('li')].map(li => { let n = 0, e = li; while ((e = e.parentElement) && e !== box) if (/^(UL|OL)$/.test(e.tagName)) n++; return n; })),
                    quote: box.querySelectorAll('blockquote, div[style*="border-left"]').length, cells: box.querySelectorAll('td,th').length,
                    links: box.querySelectorAll('a[href]').length, imgs: box.querySelectorAll('img').length };
            } else {
                const t = formattedOutput;
                out[d] = { text: t, li: (t.match(/^\s*([-*+]|\d+[.)])\s/gm) || []).length,
                    maxDepth: Math.max(0, ...(t.match(/^\s*([-*+]|\d+[.)])\s/gm) || []).map(l => 1 + Math.floor(l.match(/^\s*/)[0].length / (d === 'whatsapp' ? 2 : 2)))),
                    quote: (t.match(/^>/gm) || []).length, cells: d === 'markdown' ? (t.match(/^\|.*\|$/gm) || []).filter(l => !/^\|[\s:|-]+\|$/.test(l)).reduce((n, l) => n + l.split('|').length - 2, 0) : 0,
                    links: (t.match(/https?:\/\//g) || []).length, imgs: (t.match(/!\[|\[Image/g) || []).length };
            }
        }
        box.remove();
        return { mode, md, fallback, out };
    }, { html, plain, DESTS });
}

// Real clipboard route: render with JS off, select all, copy, read it back
async function copyOne(html) {
    current = html;
    await srcPage.goto(base + 'sample');
    await srcPage.keyboard.press('Control+a');
    await srcPage.keyboard.press('Control+c');
    return app.evaluate(async () => {
        const items = await navigator.clipboard.read();
        let html = '', plain = '';
        for (const it of items) {
            if (it.types.includes('text/html')) html = await (await it.getType('text/html')).text();
            if (it.types.includes('text/plain')) plain = await (await it.getType('text/plain')).text();
        }
        return { html, plain };
    });
}

// ---- metrics (Node side) ----
const words = t => (t.normalize('NFC').match(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}'’\u200C\u200D]*/gu) || []).map(w => w.toLowerCase());
function lcsLen(a, b) {
    if (a.length * b.length > 4e7) return null;
    let prev = new Uint32Array(b.length + 1), cur = new Uint32Array(b.length + 1);
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
        [prev, cur] = [cur, prev];
    }
    return prev[b.length];
}
function lostRuns(a, outSet) { // longest run of consecutive source words missing from output
    let best = 0, run = 0, at = -1, bestAt = -1;
    for (let i = 0; i < a.length; i++) { if (!outSet.has(a[i])) { if (!run) at = i; run++; if (run > best) { best = run; bestAt = at; } } else run = 0; }
    return { best, snippet: bestAt >= 0 ? a.slice(bestAt, bestAt + Math.min(best, 12)).join(' ') : '' };
}
function merged(plain, outText) {
    // Source line breaks between two real lines that end up on one output line
    const lines = plain.split('\n').map(l => l.trim()).filter(Boolean);
    const outLines = outText.split('\n').map(l => ' ' + words(l).join(' ') + ' ');
    let n = 0; const ex = [];
    for (let i = 0; i + 1 < lines.length; i++) {
        const a = words(lines[i]), b = words(lines[i + 1]);
        if (a.length < 2 || b.length < 2) continue;
        const key = ' ' + a.slice(-2).join(' ') + ' ' + b.slice(0, 2).join(' ') + ' ';
        if (outLines.some(l => l.includes(key))) { n++; if (ex.length < 2) ex.push(lines[i].slice(-40) + ' ⏎ ' + lines[i + 1].slice(0, 40)); }
    }
    return { n, ex };
}

const results = [];
let i = 0;
for (const s of samples) {
    i++;
    try {
        const r = await render(s.html);
        let html = s.html, plain = s.plain ?? r.plain;
        if (copied) ({ html, plain } = await copyOne(s.html));
        const run = await runOne(html, plain);
        const sigDropped = run.mode === 'gmail' && r.plainNoSig !== r.plain;
        const src = words(sigDropped ? r.plainNoSig : r.plain);
        const rec = { id: s.id, client: s.client, origin: s.origin || 'real', sigDropped, mode: run.mode, fallback: run.fallback, srcWords: src.length, struct: r.struct, dest: {} };
        for (const d of DESTS) {
            const o = run.out[d];
            const ow = words(o.text);
            const oset = new Set(ow);
            const lost = src.filter(w => !oset.has(w)).length;
            const l = src.length && ow.length ? lcsLen(src, ow) : 0;
            const oc = new Map(); ow.forEach(w => oc.set(w, (oc.get(w) || 0) + 1));
            let matched = 0; for (const w of src) { const c = oc.get(w); if (c) { matched++; oc.set(w, c - 1); } }
            rec.dest[d] = { lost, lostPct: src.length ? lost / src.length : 0, run: lostRuns(src, oset), order: l == null ? null : matched - l,
                lcs: l, outWords: ow.length, bs: (o.text.match(/\\/g) || []).length - (r.plain.match(/\\/g) || []).length, li: o.li, maxDepth: o.maxDepth, quote: o.quote, cells: o.cells, links: o.links, imgs: o.imgs, merged: merged(sigDropped ? r.plainNoSig : r.plain, o.text) };
        }
        if (s.expect) rec.expect = checkExpect(s.expect, run, r);
        rec.md = run.md.slice(0, 20000);
        results.push(rec);
    } catch (e) {
        results.push({ id: s.id, client: s.client, origin: s.origin || 'real', error: String(e).slice(0, 300) });
    }
    if (i % 100 === 0) console.error(i, '/', samples.length);
}

function checkExpect(exp, run, r) {
    const fails = [];
    for (const d of DESTS) {
        const t = run.out[d].text.replace(/\s+/g, ' ');
        let pos = 0;
        for (const p of exp.inOrder || []) {
            const k = t.indexOf(p, pos);
            if (k < 0) { fails.push(`${d}: missing or out of order "${p}"`); }
            else pos = k + p.length;
        }
        if (exp.depth && run.out[d].maxDepth < exp.depth && d !== 'whatsapp') fails.push(`${d}: list depth ${run.out[d].maxDepth} < ${exp.depth}`);
        if (exp.quote && !run.out[d].quote) fails.push(`${d}: quote lost`);
        if (exp.cells && run.out[d].cells < exp.cells && d !== 'whatsapp') fails.push(`${d}: table cells ${run.out[d].cells} < ${exp.cells}`);
        for (const ln of exp.separateLines || []) {
            const lines = run.out[d].text.split('\n');
            if (lines.some(l => l.includes(ln[0]) && l.includes(ln[1]))) fails.push(`${d}: "${ln[0]}" and "${ln[1]}" merged`);
        }
    }
    if (exp.mode && run.mode !== exp.mode) fails.push(`detected ${run.mode}, expected ${exp.mode}`);
    return fails;
}

await writeFile(outPath, JSON.stringify(results));
console.error('done', results.length, 'errors', results.filter(r => r.error).length);
await browser.close();
server.close();
