// The Chrome extension, loaded into a real Chromium, pasting into local pages
// whose editors behave like Gmail's and Outlook on the web's. It reads and
// writes the real clipboard, so like copy-paste.test.mjs it runs only on GitHub
// (or with CLIPBOARD_TESTS=1).
//
// Extensions load only in Chromium or Chrome for Testing, not in Google Chrome.
// GitHub installs Playwright's Chromium; elsewhere, point PASTECLEAN_EXTENSION_CHROME
// at a Chrome for Testing or Chromium binary.
//
// What this can't do: press the browser's own shortcut or click its right-click
// menu, which headless Chromium has no way to receive. The tests call the same
// function those two call, with the same tab.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cp, readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { HOSTILE, COPIED } from './extension-cases.mjs';

const skip = !(process.env.CI || process.env.CLIPBOARD_TESTS) && 'would overwrite your clipboard';
const UNDO = process.platform === 'darwin' ? 'Meta+Z' : 'Control+Z';

// Gmail's compose box is a plain editable div that lets the browser handle a
// paste; a reply carries the earlier message in a gmail_quote block below.
const GMAIL = `<!doctype html><meta charset=utf-8><title>Compose</title>
<div class="Am aiL Al editable LW-avf" id="editor" contenteditable="true" role="textbox" aria-label="Message Body" tabindex="1"><div>Hi Asha,</div><div><br></div><div>Thanks for the update on the hall booking.</div><br><div class="gmail_quote"><div dir="ltr" class="gmail_attr">On Mon, 21 Dec 2026 at 10:02, Asha Test &lt;asha@example.com&gt; wrote:<br></div><blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204);padding-left:1ex"><div>The hall is booked for 14 March.</div></blockquote></div></div>
<input id="subject" placeholder="Subject"><button id="send">Send</button>`;

// Outlook on the web's editor (Rooster) handles every paste itself: it stops
// the browser, inserts the HTML through its own code, and keeps its own undo
// history, which Ctrl+Z goes back through.
const OUTLOOK = `<!doctype html><meta charset=utf-8><title>Outlook</title>
<div id="editor" contenteditable="true" role="textbox" aria-label="Message body" class="elementToProof"><div class="elementToProof" style="font-family:Aptos,sans-serif;font-size:12pt">Hello Ravi,</div><div class="elementToProof" style="font-family:Aptos,sans-serif;font-size:12pt">Here are the numbers you asked for.</div><div id="appendonsend"></div><hr><div id="divRplyFwdMsg"><b>From:</b> Ravi Test<br><b>Sent:</b> Monday, 21 December 2026 09:00</div><div>Can you send the numbers?</div></div>
<script>
const editor = document.getElementById('editor');
const undoStack = [];
editor.addEventListener('paste', e => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    undoStack.push(editor.innerHTML);
    const range = getSelection().getRangeAt(0);
    range.deleteContents();
    const t = document.createElement('template');
    if (html) t.innerHTML = html; else t.content.append(text);
    // Rooster tidies a paste a little; this stands in for that
    t.content.querySelectorAll('[style]').forEach(el => el.style.removeProperty('line-height'));
    const last = t.content.lastChild;
    range.insertNode(t.content);
    if (last) { range.setStartAfter(last); range.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(range); }
    window.pastes = (window.pastes || 0) + 1;
});
editor.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && undoStack.length) { e.preventDefault(); editor.innerHTML = undoStack.pop(); }
});
</script>`;

// A page to copy from: whatever the test sets goes on the clipboard on Ctrl+C,
// just as an email client puts it there, scripts and all
const SOURCE = `<!doctype html><meta charset=utf-8><textarea id="box"></textarea><div id="html" contenteditable></div>
<script>
document.addEventListener('copy', e => { e.preventDefault(); e.clipboardData.setData('text/html', window.H || ''); e.clipboardData.setData('text/plain', window.T || ''); });
document.getElementById('html').addEventListener('paste', e => { e.preventDefault(); window.pasted = { html: e.clipboardData.getData('text/html'), plain: e.clipboardData.getData('text/plain') }; });
</script>`;

let server, base, context, worker, extDir, source;
const outside = [];
before(async () => {
    if (skip) return;
    server = createServer((req, res) => {
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end({ '/gmail': GMAIL, '/outlook': OUTLOOK, '/source': SOURCE }[req.url] || 'Not found');
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;

    // A copy of the extension that may also run on these local pages. The real
    // one asks for no sites at all: it gets the tab only when someone presses
    // the shortcut or picks the menu item.
    extDir = await mkdtemp(join(tmpdir(), 'pasteclean-ext-'));
    await cp(new URL('../extension/', import.meta.url), extDir, { recursive: true });
    const manifest = JSON.parse(await readFile(join(extDir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.host_permissions, undefined, 'the extension must not ask for any sites');
    manifest.host_permissions = ['http://127.0.0.1/*'];
    await writeFile(join(extDir, 'manifest.json'), JSON.stringify(manifest));

    context = await chromium.launchPersistentContext('', {
        // Playwright's own Chromium, in the headless mode that runs extensions
        ...(process.env.PASTECLEAN_EXTENSION_CHROME ? { executablePath: process.env.PASTECLEAN_EXTENSION_CHROME } : { channel: 'chromium' }),
        headless: true,
        args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
    });
    // Every request that tries to leave the browser is stopped and noted
    await context.route(u => !u.href.startsWith(base), r => { outside.push({ url: r.request().url(), type: r.request().resourceType() }); return r.abort(); });
    [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent('serviceworker');
    source = await context.newPage();
    await source.goto(`${base}/source`);
});
after(async () => { await context?.close(); server?.close(); if (extDir) await rm(extDir, { recursive: true, force: true }); });

// Put something on the clipboard the way copying from an app does
async function copy(html, plain) {
    await source.bringToFront();
    await source.evaluate(([h, t]) => { window.H = h; window.T = t; }, [html, plain]);
    await source.click('#box');
    await source.keyboard.press('Control+C');
}

// What's on the clipboard now, read the way a paste reads it
async function clipboard() {
    await source.bringToFront();
    await source.evaluate(() => { window.pasted = null; });
    await source.click('#html');
    await source.keyboard.press('Control+V');
    return source.evaluate(() => window.pasted);
}

// Press the shortcut, in effect: run the extension on the page's tab
async function pasteClean(page, destination) {
    await page.bringToFront();
    return worker.evaluate(async ([url, destination]) => {
        const [tab] = (await chrome.tabs.query({})).filter(t => t.url === url);
        return __pasteCleanPasteInto(tab, 0, destination);
    }, [page.url(), destination]);
}

const note = page => page.evaluate(() => document.getElementById('pasteclean-note') !== null);
const visible = el => el.evaluate(e => e.innerText.replace(/\s+/g, ' '));

let gmail, outlook;
beforeEach(async () => {
    if (skip) return;
    for (const p of [gmail, outlook]) await p?.close();
    gmail = await context.newPage();
    await gmail.goto(`${base}/gmail`);
    outlook = await context.newPage();
    await outlook.goto(`${base}/outlook`);
});

// Put the cursor at the end of the given text in the editor
const cursorAfter = (page, text) => page.evaluate(text => {
    const editor = document.getElementById('editor');
    editor.focus();
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const i = walker.currentNode.data.indexOf(text);
        if (i >= 0) { getSelection().collapse(walker.currentNode, i + text.length); return; }
    }
    throw new Error(`no "${text}" in the editor`);
}, text);

const select = (page, text) => page.evaluate(text => {
    const editor = document.getElementById('editor');
    editor.focus();
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const i = walker.currentNode.data.indexOf(text);
        if (i >= 0) {
            const r = document.createRange();
            r.setStart(walker.currentNode, i); r.setEnd(walker.currentNode, i + text.length);
            getSelection().removeAllRanges(); getSelection().addRange(r); return;
        }
    }
    throw new Error(`no "${text}" in the editor`);
}, text);

for (const [app, destination] of [['Gmail', 'gmail'], ['Outlook', 'outlook']]) {
    const pageFor = () => (app === 'Gmail' ? gmail : outlook);

    for (const c of COPIED) {
        test(`${app}: ${c.name}, cleaned, pasted and undone`, { skip }, async () => {
            const page = pageFor();
            const editor = page.locator('#editor');
            const before = await editor.innerHTML();
            await copy(c.html, c.plain);
            await cursorAfter(page, app === 'Gmail' ? 'hall booking.' : 'asked for.');
            const result = await pasteClean(page, destination);
            assert.equal(result.ok, true, JSON.stringify(result));
            assert.equal(result.how, app === 'Gmail' ? 'insert-html' : 'paste-event');
            const text = await visible(editor);
            let at = 0;
            for (const w of c.words) {
                const k = text.indexOf(w, at);
                assert.ok(k >= 0, `"${w}" missing or out of order in: ${text}`);
                at = k + w.length;
            }
            // The words around the cursor and the quoted reply are untouched
            if (app === 'Gmail') {
                assert.ok(text.indexOf('Thanks for the update on the hall booking.') < text.indexOf(c.words[0]));
                assert.ok(text.indexOf(c.words.at(-1)) < text.indexOf('The hall is booked for 14 March.'));
                assert.equal(await page.locator('blockquote.gmail_quote').innerText(), 'The hall is booked for 14 March.');
            } else {
                assert.ok(text.indexOf(c.words.at(-1)) < text.indexOf('Can you send the numbers?'));
            }
            const html = await editor.innerHTML();
            assert.doesNotMatch(html, /mso-|MsoNormal|<o:p|class="?Mso|xmlns/, 'Office junk left in');
            if (c.list) assert.equal(await editor.locator('li').count(), c.list);
            if (c.cells) assert.equal(await editor.locator('td, th').count(), c.cells);
            if (c.link) assert.equal(await editor.locator(`a[href="${c.link}"]`).count(), 1);
            assert.ok(await note(page), 'says what happened');
            // Undo brings back exactly what was there
            await page.keyboard.press(UNDO);
            assert.equal(await editor.innerHTML(), before);
            // And the clipboard still holds what was copied
            assert.deepEqual(await clipboard(), { html: c.html, plain: c.plain });
        });
    }

    test(`${app}: text selected before pasting is replaced, and undo brings it back`, { skip }, async () => {
        const page = pageFor();
        const editor = page.locator('#editor');
        const before = await editor.innerHTML();
        const [old] = app === 'Gmail' ? ['the hall booking'] : ['the numbers'];
        await copy('<p class=MsoNormal>the <b>revised</b> plan<o:p></o:p></p>', 'the revised plan');
        await select(page, old);
        const result = await pasteClean(page, destination);
        assert.equal(result.ok, true, JSON.stringify(result));
        const text = await visible(editor);
        assert.ok(!text.includes(old + (app === 'Gmail' ? '.' : ' you')), `selection not replaced: ${text}`);
        assert.match(text, /the revised plan/);
        await page.keyboard.press(UNDO);
        assert.equal(await editor.innerHTML(), before);
    });

    test(`${app}: cursor in the middle of a sentence`, { skip }, async () => {
        const page = pageFor();
        const editor = page.locator('#editor');
        const [after, rest] = app === 'Gmail' ? ['Thanks for the', ' update on the hall booking.'] : ['Here are the', ' numbers you asked for.'];
        await copy('<span style="font-family:Calibri">final</span>', 'final');
        await cursorAfter(page, after);
        const result = await pasteClean(page, destination);
        assert.equal(result.ok, true, JSON.stringify(result));
        const text = await visible(editor);
        assert.ok(text.includes('final'), text);
        assert.ok(text.indexOf(after) < text.indexOf('final') && text.indexOf('final') < text.indexOf(rest.trim()), text);
    });

    for (const h of HOSTILE) {
        test(`${app}: hostile paste is made safe: ${h.name}`, { skip }, async () => {
            const page = pageFor();
            const editor = page.locator('#editor');
            await page.evaluate(() => { window.ran = false; window.steal = window.x = () => { window.ran = true; }; });
            await copy(h.html, h.plain ?? h.keep.join('\n\n'));
            await cursorAfter(page, app === 'Gmail' ? 'hall booking.' : 'asked for.');
            const result = await pasteClean(page, destination);
            assert.equal(result.ok, true, JSON.stringify(result));
            const bad = await editor.evaluate(e => [
                ...[...e.querySelectorAll('script, iframe, frame, object, embed, form, input, button, textarea, select, style, link, meta, base, svg')].map(x => x.tagName),
                ...[...e.querySelectorAll('*')].flatMap(x => [...x.attributes].filter(a => /^on/i.test(a.name)
                    || (/^(href|src)$/i.test(a.name) && /^\s*(javascript|data|vbscript):/i.test(a.value))
                    || (a.name === 'style' && /url\(|expression\(/i.test(a.value))).map(a => `${x.tagName} ${a.name}`)),
                ...[...e.querySelectorAll('img')].filter(i => i.hasAttribute('width') && +i.getAttribute('width') <= 2).map(i => i.src),
            ]);
            assert.deepEqual(bad, []);
            const text = await visible(editor);
            for (const w of h.keep) assert.ok(text.includes(w), `lost "${w}"`);
            await page.waitForTimeout(100);
            assert.equal(await page.evaluate(() => window.ran), false, 'a script ran');
        });
    }

    test(`${app}: nothing to paste: nothing changes and it says so`, { skip }, async () => {
        const page = pageFor();
        const editor = page.locator('#editor');
        const before = await editor.innerHTML();
        await copy('', '');
        await cursorAfter(page, app === 'Gmail' ? 'hall booking.' : 'asked for.');
        const result = await pasteClean(page, destination);
        assert.deepEqual(result, { ok: false, reason: 'empty' });
        assert.equal(await editor.innerHTML(), before);
        assert.ok(await note(page));
    });

    test(`${app}: no box chosen: nothing changes and it says so`, { skip }, async () => {
        const page = pageFor();
        const editor = page.locator('#editor');
        const before = await editor.innerHTML();
        await copy('<p>Hello</p>', 'Hello');
        await page.bringToFront();
        await page.evaluate(() => document.activeElement.blur());
        const result = await pasteClean(page, destination);
        assert.deepEqual(result, { ok: false, reason: 'no-editor' });
        assert.equal(await editor.innerHTML(), before);
    });
}

test('Gmail: a plain box such as the subject gets plain text', { skip }, async () => {
    await copy('<p class=MsoNormal><b>Hall</b> booking, 14 March<o:p></o:p></p>', 'Hall booking, 14 March');
    await gmail.bringToFront();
    await gmail.click('#subject');
    const result = await pasteClean(gmail, 'gmail');
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(await gmail.inputValue('#subject'), 'Hall booking, 14 March');
    await gmail.keyboard.press(UNDO);
    assert.equal(await gmail.inputValue('#subject'), '');
});

test('nothing runs on a site that is not Gmail or Outlook', { skip }, async () => {
    await copy('<p>Hello</p>', 'Hello');
    const result = await pasteClean(source, undefined);
    assert.deepEqual(result, { ok: false, reason: 'not-a-mail-site' });
    assert.equal(await source.evaluate(() => window.__pasteCleanInsert), undefined);
});

test('a paste that would lose numbers is refused, and the clipboard is untouched', { skip }, async () => {
    // The copied HTML has one row fewer than the plain text: cleaning works
    // from the HTML, so the second row's numbers would vanish
    const html = '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><body><table><tr><td>Region</td><td>Q1</td></tr></table></body></html>';
    const plain = 'Region\tQ1\nSouth\t1200';
    await copy(html, plain);
    const editor = outlook.locator('#editor');
    const before = await editor.innerHTML();
    await cursorAfter(outlook, 'asked for.');
    const result = await pasteClean(outlook, 'outlook');
    assert.deepEqual(result, { ok: false, reason: 'would-lose-text' });
    assert.equal(await editor.innerHTML(), before);
    assert.equal(await outlook.evaluate(() => window.pastes || 0), 0);
    assert.deepEqual(await clipboard(), { html, plain });
});

// Run last. The extension itself never sends anything. The only requests are
// for pictures that were in what was copied, which the email editor shows,
// just as it would after an ordinary paste.
test('nothing leaves the browser apart from pictures that were in the paste', { skip }, () => {
    // Tracking pixels (track.example, t.example) must never be fetched
    const pictures = HOSTILE.flatMap(h => [...h.html.matchAll(/<img[^>]*src="(https:[^"]+)"/gi)].map(m => m[1]))
        .filter(u => !/^https:\/\/(track|t)\.example\//.test(u));
    const unexpected = outside.filter(r => !(r.type === 'image' && pictures.includes(r.url)));
    assert.deepEqual(unexpected, []);
});
