// The manual check, automated: select and copy a rendered message, paste it into
// Paste Clean, press Copy, paste into a rich text editor. Uses the system
// clipboard, so it only runs on GitHub (or with CLIPBOARD_TESTS=1).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const skip = !(process.env.CI || process.env.CLIPBOARD_TESTS) && 'would overwrite your clipboard';
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const mso = b => `<div xmlns:o="urn:schemas-microsoft-com:office:office">${b}</div>`;

const MESSAGES = {
    gmail: `<div style="font:0.875rem Arial"><div>Dear Ravi,</div>
        <table><tbody><tr><td><span data-hovercard-id="asha@example.com">Asha Test</span></td><td>Thu 10 Dec</td></tr><tr><td>to ravi</td><td></td></tr></tbody></table>
        <div>Please <b>confirm</b> the date.</div>
        <div class="m_-12gmail_quote">On Monday Ravi wrote:<blockquote class="m_-12gmail_quote" style="border-left:1px solid #ccc">Older message</blockquote></div></div>`,
    outlook: mso(`<p class="MsoNormal">Dear Ravi,</p><p class="MsoNormal">Please <b>confirm</b> the date.</p>
        <div style="border:none;border-left:solid blue 1.5pt;padding:0cm 0cm 0cm 4pt"><p class="MsoNormal">Older message</p></div>`),
    // Outlook on the web and new Outlook: plain lists, no Office markup
    owa: `<div class="elementToProof" style="font-family:Aptos,Calibri,sans-serif;font-size:12pt">Dear Ravi,</div>
        <div class="elementToProof">Please <b>confirm</b> the date.</div>
        <ul><li><div class="elementToProof">Venue</div></li><li><div class="elementToProof">Catering</div></li></ul>`,
    word: `<div xmlns:o="urn:schemas-microsoft-com:office:office"><h1 class="MsoHeading1">Dear Ravi,</h1>
        <p class="MsoNormal">Please <b>confirm</b> the date.</p><p class="MsoNormal">Venue and catering are booked.</p></div>`,
};
// What each message must still say after the round trip, the source it should be
// detected as, and whether it carries a quote
const CHECKS = {
    gmail: { mode: 'gmail', text: ['Dear Ravi,', 'confirm', 'Older message'], quote: true },
    outlook: { mode: 'outlook', text: ['Dear Ravi,', 'confirm', 'Older message'], quote: true },
    owa: { mode: 'general', text: ['Dear Ravi,', 'confirm', 'Venue', 'Catering'], list: true },
    word: { mode: 'word', text: ['Dear Ravi,', 'confirm', 'Venue and catering'] },
};

const TYPES = { js: 'text/javascript', jpg: 'image/jpeg', woff2: 'font/woff2' };
let server, base, browser;
before(async () => {
    if (skip) return;
    server = createServer(async (req, res) => {
        const name = req.url.split('?')[0].slice(1) || 'index.html';
        res.setHeader('content-type', TYPES[name.split('.').pop()] || 'text/html; charset=utf-8');
        if (name === 'editor') return res.end('<div id="e" contenteditable style="min-height:200px"></div>');
        if (MESSAGES[name]) return res.end(`<!doctype html><body>${MESSAGES[name]}`);
        try { res.end(await readFile(new URL('../' + name, import.meta.url))); }
        catch { res.statusCode = 404; res.end(); }
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}/`;
    browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => { await browser?.close(); server?.close(); });

const PAIRS = [['gmail', 'word'], ['gmail', 'outlook'], ['gmail', 'whatsapp'], ['outlook', 'gmail'], ['outlook', 'word'], ['outlook', 'whatsapp'],
    ['owa', 'gmail'], ['owa', 'word'], ['owa', 'whatsapp'], ['word', 'outlook'], ['word', 'gmail'], ['word', 'whatsapp']];
for (const [source, destination] of PAIRS) {
    test(`copy from ${source}, paste into ${destination}`, { skip }, async () => {
        const context = await browser.newContext();
        await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
        const page = await context.newPage();
        page.setDefaultTimeout(8000);
        await page.route(/goatcounter|gc\.zgo\.at/, r => r.abort());

        await page.goto(base + source);
        await page.keyboard.press(`${mod}+a`);
        await page.keyboard.press(`${mod}+c`);

        await page.goto(base);
        await page.click(`#out-${destination}`);
        await page.click('#input');
        await page.keyboard.press(`${mod}+v`);
        const check = CHECKS[source];
        await page.waitForFunction(m => currentInputMode === m && intermediateMarkdown, check.mode, { timeout: 5000 });
        await page.getByRole('button', { name: /^Copy/ }).click();
        await page.waitForTimeout(200);

        await page.goto(base + 'editor');
        await page.click('#e');
        await page.keyboard.press(`${mod}+v`);
        const { text, html } = await page.$eval('#e', e => ({ text: e.innerText, html: e.innerHTML }));

        let at = 0;
        for (const t of check.text) {
            const k = text.indexOf(t, at);
            assert.ok(k >= 0, `lost or moved "${t}" in: ${text}`);
            at = k + t.length;
        }
        if (destination === 'whatsapp') {
            assert.match(text, /\*confirm\*/);
            if (check.quote) assert.match(text, /> Older message/);
            if (check.list) assert.match(text, /^- Venue$/m);
        } else {
            if (check.quote) assert.match(html, /border-left/);
            if (check.list) assert.match(html, /<li/);
            assert.match(html, /<strong|<b[ >]|font-weight: ?(bold|700)/);
        }
        await context.close();
    });
}
