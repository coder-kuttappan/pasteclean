// Every made-up case in cases.mjs, through every destination. The paste is
// simulated, so this runs anywhere; copy-paste.test.mjs covers the real clipboard.
// A case marked todo is a known failure from the stress test: it runs and
// reports, but doesn't fail the build until its fix removes the mark.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { CASES } from './cases.mjs';

const PAGE = new URL('../index.html', import.meta.url).href;
const DESTINATIONS = ['markdown', 'outlook', 'gmail', 'word', 'whatsapp'];
let browser, page;
before(async () => {
    browser = await chromium.launch({ channel: 'chrome' });
    page = await browser.newPage();
    await page.route(/^https?:/, r => r.abort()); // the page and its cases load nothing from the network
    await page.goto(PAGE);
});
after(() => browser?.close());

// Paste the case, then read what each destination would put on the clipboard.
// Rich output is shown in a blank frame, so the page's own styles don't change its text.
const convert = c => page.evaluate(async ({ html, plain }) => {
    clearAll();
    sourceIsAutomatic = true;
    destinationPicked = false;
    // With no plain text given, use what the HTML shows, as a browser would
    plain ??= new DOMParser().parseFromString(html, 'text/html').body.textContent;
    const input = document.getElementById('input');
    input.value = plain;
    const data = new DataTransfer();
    if (html) data.setData('text/html', html);
    data.setData('text/plain', plain);
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
    await new Promise(r => setTimeout(r, 50));
    const frame = document.createElement('iframe');
    frame.sandbox = 'allow-same-origin';
    document.body.append(frame);
    const view = frame.contentDocument.body;
    const depth = (root, li) => { let n = 0; for (let e = li.parentElement; e && e !== root; e = e.parentElement) if (/^(UL|OL)$/.test(e.tagName)) n++; return n; };
    const out = { mode: currentInputMode };
    for (const d of ['markdown', 'outlook', 'gmail', 'word', 'whatsapp']) {
        setOutputMode(d, { automatic: true });
        renderOutput();
        if (formattedHTML) {
            view.innerHTML = sanitizeHtml(formattedHTML);
            out[d] = {
                text: view.innerText,
                depth: Math.max(0, ...[...view.querySelectorAll('li')].map(li => depth(view, li))),
                cells: view.querySelectorAll('td, th').length,
                quote: view.querySelectorAll('blockquote, [style*="border-left"]').length > 0,
                rows: [...view.querySelectorAll('tr')].map(tr => [...tr.cells].map(c => c.innerText.trim())),
                links: [...view.querySelectorAll('a[href]')].map(a => a.getAttribute('href')),
            };
        } else {
            const t = formattedOutput;
            const bullets = t.match(/^ *(?:[-*+]|\d+[.)]) /gm) || [];
            const rows = t.split('\n').filter(l => /^\|.*\|$/.test(l) && !/^\|[\s:|-]+\|$/.test(l)).map(l => l.slice(1, -1).split('|').map(s => s.trim()));
            out[d] = {
                text: t,
                depth: Math.max(0, ...bullets.map(b => 1 + Math.floor(b.match(/^ */)[0].length / 2))),
                cells: rows.flat().length,
                quote: /^>/m.test(t),
                rows,
                // An email address written out counts as its mailto: link
                links: [...(t.match(/(?:https?:\/\/|mailto:)[^\s)\]>]+/g) || []),
                    ...(t.match(/(?<![\w.:/+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || []).map(e => 'mailto:' + e)],
            };
        }
    }
    frame.remove();
    return out;
}, { html: c.html || '', plain: c.plain ?? null });

for (const c of CASES) {
    test(c.name, { todo: c.todo }, async () => {
        const out = await convert(c);
        const e = c.expect;
        const problems = [];
        if (e.mode && out.mode !== e.mode) problems.push(`detected as ${out.mode}, not ${e.mode}`);
        for (const d of DESTINATIONS) {
            if (e.skip?.includes(d)) continue;
            const o = out[d];
            const flat = o.text.replace(/\s+/g, ' ');
            let at = 0;
            for (const p of e.inOrder || []) {
                const k = flat.indexOf(p, at);
                if (k < 0) problems.push(`${d}: "${p}" missing or out of order`);
                else at = k + p.length;
            }
            for (const s of e.absent || []) if (o.text.includes(s)) problems.push(`${d}: shows "${s}"`);
            for (const url of e.links || []) if (!o.links.includes(url)) problems.push(`${d}: link to ${url} lost`);
            const lines = o.text.split('\n');
            for (const [a, b] of e.separateLines || []) {
                if (lines.some(l => l.includes(a) && l.includes(b))) problems.push(`${d}: "${a}" and "${b}" on one line`);
            }
            for (const [a, b] of e.sameLine || []) {
                if (!lines.some(l => l.includes(a) && l.includes(b))) problems.push(`${d}: "${a}" and "${b}" not on one line`);
            }
            if (d === 'whatsapp') continue; // WhatsApp has no tables or nesting
            if (e.depth && o.depth < e.depth) problems.push(`${d}: list depth ${o.depth}, expected ${e.depth}`);
            if (e.cells && o.cells < e.cells) problems.push(`${d}: ${o.cells} table cells, expected ${e.cells}`);
            if (e.quote && !o.quote) problems.push(`${d}: quote lost`);
            if (e.column) {
                const [value, col] = e.column;
                const row = o.rows.find(r => r.includes(value));
                if (!row || row.indexOf(value) !== col) problems.push(`${d}: "${value}" not in column ${col + 1}`);
            }
        }
        assert.deepEqual(problems, []);
    });
}
