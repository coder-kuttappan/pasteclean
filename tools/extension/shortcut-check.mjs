// The one thing tests/extension.test.mjs can't do: press the real keyboard
// shortcut, with the real extension, on pages at the real Gmail and Outlook
// addresses. The addresses are pointed at a local server with a made-up
// certificate, so nothing reaches Google or Microsoft, and the pages are the
// same pretend editors the tests use.
//
// Needs Linux with Xvfb and xdotool, a Chrome for Testing or Chromium binary,
// and openssl. It overwrites the clipboard of the virtual screen only.
//   CHROME=/path/to/chrome-for-testing xvfb-run -a node tools/extension/shortcut-check.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GMAIL, OUTLOOK, COPIED } from '../../tests/extension-cases.mjs';

const ext = fileURLToPath(new URL('../../extension/', import.meta.url));
const certs = mkdtempSync(join(tmpdir(), 'pasteclean-cert-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=mail.google.com',
    '-addext', 'subjectAltName=DNS:mail.google.com,DNS:outlook.office.com',
    '-keyout', join(certs, 'key.pem'), '-out', join(certs, 'cert.pem')], { stdio: 'ignore' });

// The pretend editors, plus a box to copy from
const COPY_BOX = `<textarea id="copybox" style="position:fixed;bottom:0;right:0"></textarea>
<script>document.addEventListener('copy', e => { if (!window.H) return; e.preventDefault(); e.clipboardData.setData('text/html', window.H); e.clipboardData.setData('text/plain', window.T); });</script>`;
const server = createServer({ key: readFileSync(join(certs, 'key.pem')), cert: readFileSync(join(certs, 'cert.pem')) }, (req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end((req.headers.host.startsWith('mail.') ? GMAIL : OUTLOOK) + COPY_BOX);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const hosts = ['mail.google.com', 'outlook.office.com'];

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const context = await chromium.launchPersistentContext('', {
    executablePath: process.env.CHROME,
    headless: false,
    ignoreHTTPSErrors: true,
    args: [
        `--disable-extensions-except=${ext}`, `--load-extension=${ext}`,
        `--host-resolver-rules=${hosts.map(h => `MAP ${h} 127.0.0.1:${port}`).join(', ')}`,
        // Keep any proxy for everything else, but reach the local server directly
        ...(proxy ? [`--proxy-server=${proxy}`, `--proxy-bypass-list=${hosts.join(';')}`] : []),
    ],
});
const leaks = [];
await context.route(u => !/^https:\/\/(mail\.google|outlook\.office)\.com\//.test(u.href), r => { leaks.push(r.request().url()); return r.abort(); });

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failed++; };
const press = keys => execFileSync('xdotool', ['key', '--clearmodifiers', keys]);
const wait = ms => new Promise(r => setTimeout(r, ms));

for (const [host, app, end] of [['mail.google.com', 'Gmail', 'hall booking.'], ['outlook.office.com', 'Outlook', 'asked for.']]) {
    const page = await context.newPage();
    await page.goto(`https://${host}/`);
    const c = COPIED[0];
    await page.evaluate(([h, t]) => { window.H = h; window.T = t; }, [c.html, c.plain]);
    await page.click('#copybox');
    await page.keyboard.press('Control+C');
    const before = await page.locator('#editor').innerHTML();
    await page.evaluate(end => {
        const editor = document.getElementById('editor');
        editor.focus();
        const w = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) { const i = w.currentNode.data.indexOf(end); if (i >= 0) { getSelection().collapse(w.currentNode, i + end.length); return; } }
    }, end);
    await page.bringToFront();
    await wait(300);
    press('alt+shift+v');
    await wait(1500);
    const text = await page.locator('#editor').innerText();
    check(c.words.every(w => text.includes(w)), `${app}: Alt+Shift+V pasted the cleaned text`);
    check(!/Mso|mso-/.test(await page.locator('#editor').innerHTML()), `${app}: no Office junk`);
    check(await page.evaluate(() => !!document.getElementById('pasteclean-note')), `${app}: says what happened`);
    press('ctrl+z');
    await wait(300);
    check(await page.locator('#editor').innerHTML() === before, `${app}: Ctrl+Z brings back what was there`);
    await page.close();
}

// On any other site the shortcut does nothing to the page
const other = await context.newPage();
await other.setContent('<div id="editor" contenteditable="true">Other site</div>');
await other.click('#editor');
await other.bringToFront();
press('alt+shift+v');
await wait(1000);
check(await other.locator('#editor').innerText() === 'Other site', 'a page that is not Gmail or Outlook is left alone');

check(leaks.length === 0, `nothing tried to leave the browser${leaks.length ? `: ${leaks.join(', ')}` : ''}`);
await context.close();
server.close();
rmSync(certs, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
