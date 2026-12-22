import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const PAGE = new URL('../index.html', import.meta.url).href;
let browser, page;
before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
after(() => browser?.close());
beforeEach(async () => {
    await page?.close();
    page = await browser.newPage();
    await page.route(/goatcounter|gc\.zgo\.at/, r => r.abort());
    await page.goto(PAGE);
});

const paste = (plain, html = '') => page.evaluate(async ([plain, html]) => {
    const data = new DataTransfer();
    if (html) data.setData('text/html', html);
    data.setData('text/plain', plain);
    const input = document.getElementById('input');
    input.value = plain;
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste' }));
    await new Promise(r => setTimeout(r, 300));
    const banner = document.getElementById('suggestion-banner');
    return {
        mode: currentInputMode, out: currentOutputMode, md: intermediateMarkdown,
        line: document.getElementById('source-line').textContent,
        remark: document.getElementById('remark').textContent,
        banner: banner.classList.contains('hidden') ? null : document.getElementById('suggestion-text').textContent,
    };
}, [plain, html]);

const GMAIL = '<div class="m_-857gmail_quote">On Monday Asha wrote:<blockquote>Hello</blockquote></div>';
const GMAIL_PLAIN = '<span style="color: rgb(34, 34, 34); font-family: Arial, Helvetica, sans-serif; font-size: small; font-style: normal;">Hello there</span>';
const WORD = '<html xmlns:o="urn:schemas-microsoft-com:office:office"><meta name=ProgId content=Word.Document><p class=MsoNormal>Hi</p></html>';

test('Gmail thread switches the source by itself', async () => {
    const r = await paste('x', GMAIL);
    assert.equal(r.mode, 'gmail');
    assert.equal(r.line, 'Detected: Gmail');
    assert.match(r.remark, /\d bits?/);
});
test('Gmail message with no Gmail class names', async () => {
    assert.equal((await paste('Hello there', GMAIL_PLAIN)).mode, 'gmail');
});
test('follows each new paste, back to General when unknown', async () => {
    assert.equal((await paste('x', GMAIL)).mode, 'gmail');
    assert.equal((await paste('Hi', WORD)).mode, 'word');
    assert.equal((await paste('Just a sentence.')).mode, 'general');
});
test('choosing General by hand sticks', async () => {
    await paste('x', GMAIL);
    await page.click('#in-general');
    const r = await paste('x', GMAIL);
    assert.equal(r.mode, 'general');
    assert.equal(r.banner, 'This looks like Gmail text.');
});
test('never overrides a source the user picked', async () => {
    await page.click('#in-markdown');
    assert.equal((await paste('x', GMAIL)).mode, 'markdown');
});
test('never changes the destination the user picked', async () => {
    await page.click('#out-gmail');
    const r = await paste('x', GMAIL);
    assert.deepEqual([r.mode, r.out], ['general', 'gmail']);
});
test('a guess is only suggested', async () => {
    const r = await paste('# Title\n\n**bold** text');
    assert.deepEqual([r.mode, r.banner], ['general', 'This looks like Markdown text.']);
});

for (const [label, a, b] of [
    ['time first', '[10:32, 22/12/2026] Asha: ', '[10:33, 22/12/2026] Ravi: '],
    ['date first, seconds', '[22/12/26, 10:32:15 AM] Asha: ', '[22/12/26, 10:33:15 AM] Ravi: '],
    ['narrow space and hidden marks', '\u200E[22/12/26, 10:32:15\u202FAM] Asha: ', '\u200E[22/12/26, 10:33:15\u202FAM] Ravi: '],
    ['chat export', '22/12/26, 10:32 am - Asha: ', '22/12/26, 10:33 am - Ravi: '],
]) test(`WhatsApp prefix: ${label}`, async () => {
    const r = await paste(`${a}Lunch at 1:30?\nBring *Tara*\n${b}Yes`);
    assert.equal(r.mode, 'whatsapp');
    assert.equal(r.md, '**Asha:** Lunch at 1:30?  \nBring **Tara**\n\n**Ravi:** Yes');
});
test('WhatsApp: one person means no names', async () => {
    assert.equal((await paste('[10:32, 22/12/2026] Asha: One\n[10:33, 22/12/2026] Asha: Two')).md, 'One\n\nTwo');
});

const wa = t => page.evaluate(t => { const md = normalizeWhatsApp(t); return { md, html: sanitizeHtml(formatWord(md).html), back: formatWhatsApp(md).text }; }, t);
test('WhatsApp formatting', async () => {
    const r = await wa('*Bold* _it_ ~no~ and *_both_*\nList:\n* one\n* two\n> quoted\nend `x_y_z`');
    assert.equal(r.md, '**Bold** *it* ~~no~~ and ***both***  \nList:\n\n- one\n- two\n\n> quoted\n\nend `x_y_z`');
});
test('WhatsApp literal symbols survive', async () => {
    const text = '5*3*2 snake_case_name <Media omitted> #1 a < b [ok] https://x.com/_a_/b_c?d=*e*';
    const r = await wa(text);
    const shown = await page.evaluate(h => new DOMParser().parseFromString(h, 'text/html').body.textContent.trim(), r.html);
    assert.equal(shown, text);
});
test('WhatsApp cannot inject HTML', async () => {
    const r = await wa('<img src=x onerror=alert(1)> hi');
    assert.doesNotMatch(r.html, /<img/);
});

// Gmail's own page furniture: header tables and rem font sizes, inlined by Chrome
const GMAIL_VIEW = `<div style="color: rgb(31, 31, 31); font-family: &quot;Google Sans&quot;, Roboto, sans-serif; font-size: 0.875rem;">
<div>Dear Ravi,</div><div>Please share the invoice number.</div>
<table cellpadding="0" style="font-size: 0.875rem;"><tbody>
<tr><td><h3><span email="asha@example.com" data-hovercard-id="asha@example.com">Asha Test</span></h3></td><td>Thu 10 Dec, 15:55</td><td></td><td></td></tr>
<tr><td colspan="3"><table><tbody><tr><td>to ravi, meera</td></tr></tbody></table></td><td></td></tr></tbody></table>
<div>Hello,</div><ol><li>Invoice: 1234</li><li>Paid by card</li></ol><div>Regards,<br>Asha</div></div>`;
const GMAIL_VIEW_TEXT = "Dear Ravi, Please share the invoice number. Asha Test Thu 10 Dec, 15:55 to ravi, meera Hello, Invoice: 1234 Paid by card Regards, Asha";

test('Gmail conversation view is Gmail, not Excel, and keeps every word', async () => {
    const r = await paste(GMAIL_VIEW_TEXT, GMAIL_VIEW);
    assert.equal(r.mode, 'gmail');
    for (const word of GMAIL_VIEW_TEXT.match(/\w+/g)) assert.ok(r.md.includes(word), `lost "${word}"`);
    assert.doesNotMatch(r.md, /^\|/m);
});
test('text inside a zero-size wrapper is kept, hidden text is not', async () => {
    const r = await paste('Visible words here', '<p>Visible</p><div style="font-size:0"><span style="font-size:14px">words here</span></div><div style="font-size:0px">SECRET</div>');
    assert.match(r.md, /words here/);
    assert.doesNotMatch(r.md, /SECRET/);
});
test('falls back to the plain text rather than showing nothing', async () => {
    const r = await paste('This text must not vanish', '<div style="display:none"><p>This text</p><p>must not vanish</p><br><b>x</b></div>');
    assert.match(r.md, /must not vanish/);
});

test('Gmail signature is kept, or removed on request', async () => {
    const html = GMAIL + '<div class="m_-1gmail_signature">Asha, Manager</div>';
    assert.match((await paste('x', html)).md, /Manager/);
    await page.click('#remove-signature');
    assert.doesNotMatch(await page.evaluate(() => intermediateMarkdown), /Manager/);
});
test('WhatsApp names and times are optional', async () => {
    await paste('[10:32, 22/12/2026] Asha: One\n[10:33, 22/12/2026] Ravi: Two');
    const md = () => page.evaluate(() => intermediateMarkdown);
    assert.equal(await page.isChecked('#keep-names'), true);
    await page.click('#keep-times');
    assert.equal(await md(), '**Asha** (10:32, 22/12/2026): One\n\n**Ravi** (10:33, 22/12/2026): Two');
    await page.click('#keep-names');
    assert.equal(await md(), '10:32, 22/12/2026: One\n\n10:33, 22/12/2026: Two');
    await page.click('#keep-times');
    assert.equal(await md(), 'One\n\nTwo');
});
test('edits to the preview are what gets copied', async () => {
    await page.click('#out-word');
    await paste('Hello');
    await page.click('#output-html p');
    await page.keyboard.press('End');
    await page.keyboard.type(' there');
    assert.match(await page.evaluate(() => formattedHTML), /Hello there/);
});

test('starts on Word, steps aside for Word text, then comes back', async () => {
    assert.equal(await page.evaluate(() => currentOutputMode), 'word');
    const fromWord = await paste('Hi', WORD);
    assert.deepEqual([fromWord.mode, fromWord.out], ['word', 'outlook']);
    const fromGmail = await paste('x', GMAIL);
    assert.deepEqual([fromGmail.mode, fromGmail.out], ['gmail', 'word']);
});
test('remembers the last destination on the next visit', async () => {
    await page.click('#out-whatsapp');
    await page.reload();
    assert.equal(await page.evaluate(() => currentOutputMode), 'whatsapp');
});
