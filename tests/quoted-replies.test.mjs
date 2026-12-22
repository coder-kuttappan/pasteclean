// Runs the real index.html in Chrome, because browsers and fake DOMs parse
// Outlook's border styles differently. Needs Google Chrome installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const PAGE = new URL('../index.html', import.meta.url).href;
let browser, page;

before(async () => {
    browser = await chromium.launch({ channel: 'chrome' });
    page = await browser.newPage();
    await page.route(/goatcounter|gc\.zgo\.at/, r => r.abort());
    await page.goto(PAGE);
});
after(() => browser?.close());

// Fires a real paste event, then reads the output for each destination.
async function paste(html, source = 'outlook') {
    return page.evaluate(async ([html, source]) => {
        clearAll();
        setInputMode(source);
        const plain = new DOMParser().parseFromString(html, 'text/html').body.textContent;
        const data = new DataTransfer();
        data.setData('text/html', html);
        data.setData('text/plain', plain);
        const input = document.getElementById('input');
        input.value = plain;
        input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
        await new Promise(r => setTimeout(r, 50));
        const md = intermediateMarkdown;
        return {
            detected: detectSource(html, plain),
            md,
            gmail: formatGmail(md).html,
            outlook: formatOutlook(md).html,
            word: formatWord(md).html,
            whatsapp: formatWhatsApp(md).text,
        };
    }, [html, source]);
}

const p = t => `<p class="MsoNormal">${t}<o:p></o:p></p>`;
const wrap = b => `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>${b}</body></html>`;
const leftLine = b => `<div style="border:none;border-left:solid blue 1.5pt;padding:0cm 0cm 0cm 4.0pt">${b}</div>`;
const header = `<div><div style="border:none;border-top:solid #E1E1E1 1.0pt;padding:3.0pt 0cm 0cm 0cm">${p(
    '<b>From:</b> Asha Test<br><b>Sent:</b> Monday 10:00<br><b>To:</b> Ravi Test<br><b>Subject:</b> RE: Plan')}</div></div>`;

test('a left border becomes a quote', async () => {
    const r = await paste(wrap(p('My reply.') + leftLine(p('Older text.') + p('More older text.'))));
    assert.equal(r.detected, 'outlook');
    assert.equal(r.md, 'My reply.\n\n> Older text.\n> \n> More older text.'.replace('> \n', '>\n'));
    assert.match(r.gmail, /<blockquote style="border-left/);
    for (const out of [r.outlook, r.word]) assert.match(out, /<div style="border-left/);
});

test('nested quotes keep their depth', async () => {
    const r = await paste(wrap(p('Top.') + leftLine(p('One.') + leftLine(p('Two.')))));
    assert.match(r.md, /^> One\.$/m);
    assert.match(r.md, /^> > Two\.$/m);
});

test('reply header stays on separate lines, below a divider', async () => {
    const r = await paste(wrap(p('My reply.') + header + p('Older text.')));
    assert.match(r.md, /My reply\.\n\n---\n\n\*\*From:\*\*/);
    for (const out of [r.gmail, r.outlook, r.word]) {
        assert.match(out, /<hr>/);
        assert.match(out, /Asha Test<br>\s*<strong>Sent:<\/strong> Monday 10:00<br>/);
    }
});

test('header inside a quote', async () => {
    const r = await paste(wrap(p('My reply.') + leftLine(header + p('Older text.'))));
    assert.match(r.gmail, /<blockquote[\s\S]*Asha Test<br>\s*<strong>Sent/);
});

test('General mode keeps quotes too', async () => {
    const r = await paste(wrap(p('My reply.') + leftLine(p('Older text.'))), 'general');
    assert.match(r.md, /^> Older text\.$/m);
});

test('boxes, zero-width borders and data tables are not quotes', async () => {
    const r = await paste(wrap(
        `<div style="border:solid black 1pt">${p('Boxed.')}</div>` +
        `<div style="border-left:0px solid black">${p('Zero.')}</div>` +
        `<div style="border:none">${p('None.')}</div>`));
    assert.doesNotMatch(r.md, /^>/m);
    assert.doesNotMatch(r.md, /---/);
});

test('ordinary paragraphs gain no trailing spaces', async () => {
    const r = await paste(wrap(p('One.&nbsp;&nbsp;') + p('Two.')));
    assert.equal(r.md, 'One.\n\nTwo.');
});

test('text between two lists stays between them', async () => {
    const li = t => `<p class="MsoListParagraph">· ${t}</p>`;
    const r = await paste(wrap(li('A') + li('B') + p('Middle.') + li('C')));
    assert.equal(r.md.replace(/- +/g, '- '), '- A\n- B\n\nMiddle.\n\n- C');
});

test('WhatsApp keeps quotes, bold and italic', async () => {
    const r = await paste(wrap(
        p('My <b>bold</b> and <i>italic</i> reply.') + leftLine(p('One.') + leftLine(p('Two.')))));
    assert.equal(r.whatsapp, 'My *bold* and _italic_ reply.\n\n> One.\n\n> Two.');
    const heading = await page.evaluate(() => formatWhatsApp('# My **big** title').text);
    assert.equal(heading, '*My big title*');
});

test('Outlook 2003 divider inside an otherwise empty block survives', async () => {
    const r = await paste(wrap(p('My reply.') +
        '<div class="MsoNormal" align="center"><font size="3"><span style="font-size:12.0pt"><hr size="3" width="100%"></span></font></div>' +
        p('<b>From:</b> Asha Test')));
    assert.equal(r.md, 'My reply.\n\n---\n\n**From:** Asha Test');
});
