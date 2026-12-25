// The extension cleans with a generated copy of the site's code. These checks
// fail if that copy is out of date, or if the extension would paste anything
// different from what the site copies, for every test case and destination.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { build } from '../tools/extension/build.mjs';
import { CASES } from './cases.mjs';
import { HOSTILE } from './extension-cases.mjs';

const root = new URL('../', import.meta.url);
const DESTINATIONS = ['markdown', 'outlook', 'gmail', 'word', 'whatsapp'];
let browser, site, ext;
before(async () => {
    browser = await chromium.launch({ channel: 'chrome' });
    site = await browser.newPage();
    await site.route(/^https?:/, r => r.abort());
    await site.goto(new URL('index.html', root).href);
    // The extension's cleaning page, with the same scripts in the same order
    ext = await browser.newPage();
    await ext.route(/^https?:/, r => r.abort());
    await ext.goto(new URL('extension/offscreen.html', root).href);
    await ext.waitForFunction(() => globalThis.PasteCleanPipeline);
});
after(() => browser?.close());

test('the extension copy matches index.html', async () => {
    for (const [path, body] of Object.entries(await build())) {
        assert.equal(await readFile(new URL(path, root), 'utf8'), body, `${path} is out of date: run node tools/extension/build.mjs`);
    }
});

// What the site would put on the clipboard for each destination after a paste
const siteOutput = (html, plain) => site.evaluate(async ({ html, plain }) => {
    clearAll();
    sourceIsAutomatic = true;
    destinationPicked = false;
    const input = document.getElementById('input');
    input.value = plain;
    const data = new DataTransfer();
    if (html) data.setData('text/html', html);
    data.setData('text/plain', plain);
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
    await new Promise(r => setTimeout(r, 50));
    const out = { source: currentInputMode };
    for (const d of ['markdown', 'outlook', 'gmail', 'word', 'whatsapp']) {
        setOutputMode(d, { automatic: true });
        renderOutput();
        out[d] = { text: formattedOutput, html: formattedHTML };
    }
    return out;
}, { html, plain });

const extOutput = (html, plain) => ext.evaluate(({ html, plain }) => {
    const out = { source: PasteCleanPipeline.pickSource(html, plain) };
    for (const d of ['markdown', 'outlook', 'gmail', 'word', 'whatsapp']) {
        const r = PasteCleanPipeline.clean(html, plain, d);
        out[d] = { text: r.text, html: r.html };
    }
    return out;
}, { html, plain });

for (const c of CASES) {
    test(`same result as the site: ${c.name}`, async () => {
        const html = c.html || '';
        const plain = c.plain ?? await site.evaluate(h => new DOMParser().parseFromString(h, 'text/html').body.textContent, html);
        const [a, b] = [await siteOutput(html, plain), await extOutput(html, plain)];
        assert.equal(b.source, a.source, 'source');
        for (const d of DESTINATIONS) assert.deepEqual(b[d], a[d], d);
    });
}

// Nothing that runs code, loads from elsewhere or sends anything survives
for (const h of HOSTILE) {
    test(`safe to insert: ${h.name}`, async () => {
        // The same path a real paste takes: clean, make safe, check nothing was lost
        const result = await ext.evaluate(({ html, plain }) => ['gmail', 'outlook'].map(d => {
            const r = PasteCleanOffscreen.cleanClipboard(d, { html, plain: plain ?? PasteCleanPipeline.textOf(html) });
            if (!r.ok) return { text: '', bad: [`not pasted: ${r.reason}`] };
            const doc = new DOMParser().parseFromString(r.html, 'text/html');
            return {
                text: doc.body.textContent.replace(/\s+/g, ' '),
                bad: [...doc.querySelectorAll('script, iframe, frame, object, embed, form, input, button, textarea, select, style, link, meta, base, svg, math, video, audio')].map(e => e.tagName)
                    .concat([...doc.querySelectorAll('*')].flatMap(e => [...e.attributes].filter(a => /^on/i.test(a.name)
                        || (/^(href|src|action|formaction|xlink:href|background|poster)$/i.test(a.name) && /^\s*(javascript|data|vbscript):/i.test(a.value))
                        || (a.name === 'style' && /url\(|expression\(/i.test(a.value))).map(a => `${e.tagName} ${a.name}=${a.value}`)))
                    .concat([...doc.querySelectorAll('img')].filter(i => /track|pixel|1x1/.test(i.src) || (i.hasAttribute('width') && +i.getAttribute('width') <= 2)).map(i => `IMG ${i.src}`)),
            };
        }), { html: h.html, plain: h.plain });
        for (const r of result) {
            assert.deepEqual(r.bad, []);
            for (const w of h.keep) assert.ok(r.text.includes(w), `lost "${w}" in: ${r.text}`);
        }
    });
}
