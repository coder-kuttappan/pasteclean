// Usage: node run-pdf.mjs REPO OUT.jsonl FILE... (or --list LISTFILE)
// Opens each PDF in the real page with network blocked and records what the
// dropped-PDF route produces (markdown, plain, timing, errors).
import { createServer } from 'node:http';
import { readFile, appendFile, writeFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { chromium } from 'playwright-core';

const [repo, out, ...rest] = process.argv.slice(2);
let files = rest;
if (rest[0] === '--list') files = (await readFile(rest[1], 'utf8')).split('\n').filter(Boolean);
const TYPES = { ".bcmap": "application/octet-stream", '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0]).slice(1) || 'index.html';
    try { const body = await readFile(resolve(repo, path)); res.setHeader('content-type', TYPES[extname(path)] || 'application/octet-stream'); res.end(body); }
    catch { res.statusCode = 404; res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome' });
let page;
const fresh = async () => {
    await page?.context().close();
    const ctx = await browser.newContext();
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    page = await ctx.newPage();
    await page.goto(base);
};
await fresh();
await writeFile(out, '');
let n = 0;
for (const f of files) {
    n++;
    const data = (await readFile(f)).toString('base64');
    const t0 = Date.now();
    let rec;
    try {
        rec = await Promise.race([
            page.evaluate(async b64 => {
                const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
                const t = performance.now();
                const pages = await readPdfPages(bytes, null, 60000);
                const t1 = performance.now();
                const r = pdfToText(pages);
                return { ...r, readMs: Math.round(t1 - t), layoutMs: Math.round(performance.now() - t1), items: pages.reduce((s, p) => s + p.items.length, 0) };
            }, data),
            new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 90000)),
        ]);
    } catch (e) {
        rec = { error: String(e.message || e).slice(0, 300) };
        await fresh();
    }
    rec.file = f; rec.ms = Date.now() - t0;
    await appendFile(out, JSON.stringify(rec) + '\n');
    if (n % 50 === 0) console.error(n, '/', files.length);
}
await browser.close(); server.close();
