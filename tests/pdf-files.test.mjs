// Dropping a PDF file into PDF mode. Each PDF here is made on the spot, with
// text placed where a real one would put it, so the tests need no downloads.
// The page is served over http, as on the live site, because a browser won't
// load PDF.js (a module with a worker) from a file:// address.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', jpg: 'image/jpeg', woff2: 'font/woff2', svg: 'image/svg+xml' };
let server, base, browser, context, page, requests;
before(async () => {
    server = createServer(async (req, res) => {
        const path = req.url.split('?')[0].slice(1) || 'index.html';
        try {
            const body = await readFile(new URL('../' + path, import.meta.url));
            res.setHeader('content-type', TYPES[path.split('.').pop()] || 'application/octet-stream');
            res.end(body);
        } catch { res.statusCode = 404; res.end(); }
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}/`;
    browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => { await browser?.close(); server?.close(); });
beforeEach(async () => {
    await context?.close();
    context = await browser.newContext();
    requests = [];
    context.on('request', r => requests.push(r.url()));
    await context.route(u => !u.href.startsWith(base), r => r.abort());
    page = await context.newPage();
    await page.goto(base);
});

// A minimal PDF: pages of Helvetica text, placed from the top-left corner
// in points on a 612 x 792 page. A page with `drawing` gets a filled box and no text.
function makePdf(pages) {
    const esc = t => t.replace(/[\\()]/g, '\\$&');
    const objs = [];
    const add = body => objs.push(body) + 2; // object numbers start at 3
    const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    // A Chinese font the PDF doesn't carry, read through one of Adobe's character maps
    const cid = add('<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> /DW 1000 >>');
    const han = add(`<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light-UniGB-UCS2-H /Encoding /UniGB-UCS2-H /DescendantFonts [${cid} 0 R] >>`);
    const kids = pages.map(p => {
        const ops = p.drawing ? '0 0 1 rg 100 100 400 600 re f' : (p.texts || []).map(({ x, y, size = 11, text, angle, chinese }) => chinese
            ? `BT /F2 ${size} Tf ${x} ${792 - y} Td <${[...text].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}> Tj ET`
            : angle
            ? `BT /F1 ${size} Tf ${Math.cos(angle)} ${Math.sin(angle)} ${-Math.sin(angle)} ${Math.cos(angle)} ${x} ${792 - y} Tm (${esc(text)}) Tj ET`
            : `BT /F1 ${size} Tf ${x} ${792 - y} Td (${esc(text)}) Tj ET`).join('\n');
        const content = add(`<< /Length ${Buffer.byteLength(ops, 'latin1')} >>\nstream\n${ops}\nendstream`);
        return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R /F2 ${han} 0 R >> >> /Contents ${content} 0 R >>`);
    });
    const all = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`, ...objs];
    let out = '%PDF-1.4\n';
    const offsets = all.map((body, i) => { const at = Buffer.byteLength(out, 'latin1'); out += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${all.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${all.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
}

// Lines of text down the page, starting at `y`, 14 points apart
const column = (x, y, lines, size = 11) => lines.map((text, i) => ({ x, y: y + i * 14, size, text }));

const drop = async (pdf, name = 'report.pdf') => {
    await page.setInputFiles('#pdf-file', { name, mimeType: 'application/pdf', buffer: pdf });
    await page.waitForFunction(() => /^(Read |This PDF|There's no text|I couldn|That isn|The PDF reader)/.test(document.getElementById('pdf-status').textContent));
    return page.evaluate(() => ({
        input: document.getElementById('input').value,
        markdown: intermediateMarkdown,
        mode: currentInputMode,
        status: document.getElementById('pdf-status').textContent,
    }));
};

test('PDF mode offers to take the file, without the word upload', async () => {
    await page.evaluate(() => setInputMode('pdf'));
    const hint = await page.locator('#pdf-drop').innerText();
    assert.match(hint, /^Open a PDF\s+It stays on your computer\.$/);
    assert.match(await page.locator('#input').getAttribute('placeholder'), /open the PDF file/);
    const words = await page.evaluate(() => document.body.innerText + [...document.querySelectorAll('[placeholder]')].map(e => e.placeholder).join(' '));
    assert.doesNotMatch(words, /upload/i);
});

test('Open a PDF shows only when PDF is the source, not on the start screen', async () => {
    const open = page.getByRole('button', { name: 'Open a PDF' });
    for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        await page.reload();
        assert.equal(await open.isVisible(), false, `hidden on the start screen at ${size.width}px`);
        await page.evaluate(() => setInputMode('pdf'));
        const chooser = page.waitForEvent('filechooser');
        await open.click();
        assert.equal((await chooser).isMultiple(), false);
    }
});

test('pasting text that looks like it came from a PDF offers Open a PDF, until dismissed', async () => {
    const open = page.getByRole('button', { name: 'Open a PDF' });
    await page.evaluate(async () => {
        const input = document.getElementById('input');
        input.value = ['The committee met on several occasions during', 'the year to consider the accounts of the', 'society and the report of the auditors on',
            'those accounts, which were then placed before', 'the members at the annual general meeting.'].join('\n');
        const data = new DataTransfer();
        data.setData('text/plain', input.value);
        input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
        await new Promise(r => setTimeout(r, 50));
    });
    assert.match(await page.locator('#suggestion-text').innerText(), /PDF/);
    assert.ok(await open.isVisible());
    await page.getByRole('button', { name: 'Dismiss' }).click();
    assert.equal(await open.isVisible(), false);
});

test('text pasted from a PDF gets a suggestion to open the file itself', async () => {
    await page.evaluate(() => setInputMode('pdf'));
    await page.evaluate(async () => {
        const input = document.getElementById('input');
        input.value = 'Some words copied out of a PDF viewer\nwith the lines broken where the page ended.';
        const data = new DataTransfer();
        data.setData('text/plain', input.value);
        input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
        await new Promise(r => setTimeout(r, 50));
    });
    assert.match(await page.locator('#remark').innerText(), /open the PDF file/i);
    assert.ok(await page.getByRole('button', { name: 'Open a PDF' }).isVisible());
});

test('PDF.js is only fetched once someone drops a PDF', async () => {
    assert.equal(requests.filter(u => u.includes('pdfjs')).length, 0);
    await drop(makePdf([{ texts: column(72, 100, ['Hello from a PDF.']) }]));
    assert.ok(requests.some(u => u.includes('pdfjs')));
});

test('reading a PDF contacts no other site, and the security policy is unchanged', async () => {
    await drop(makePdf([{ texts: column(72, 100, ['SECRETWORD in a file.']) }]));
    assert.deepEqual(requests.filter(u => !u.startsWith(base)), []);
    const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    assert.equal(policy, "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://coderkuttappan.goatcounter.com; connect-src https://coderkuttappan.goatcounter.com; base-uri 'none'; form-action 'none'");
});

test('a dropped PDF fills the box, picks PDF and shows clean output', async () => {
    const r = await drop(makePdf([{ texts: column(72, 100, ['The quick brown fox jumps over the lazy dog and keeps', 'running until the end of the line.']) }]), 'fox.pdf');
    assert.equal(r.mode, 'pdf');
    assert.equal(r.status, 'Read fox.pdf.');
    assert.equal(r.input, 'The quick brown fox jumps over the lazy dog and keeps running until the end of the line.');
    assert.match(await page.locator('#output-text, #output-html').evaluateAll(els => els.map(e => e.value ?? e.innerText).join(' ')), /lazy dog and keeps running/);
});

test('two columns are read one after the other, not line by line', async () => {
    const left = ['Left column starts here and', 'carries on down the page', 'to the end of the left.'];
    const right = ['Right column starts here and', 'carries on down the page', 'to the end of the right.'];
    const r = await drop(makePdf([{ texts: [...column(72, 100, left), ...column(320, 100, right)] }]));
    assert.equal(r.markdown, 'Left column starts here and carries on down the page to the end of the left.\n\nRight column starts here and carries on down the page to the end of the right.');
});

test('a title spanning both columns comes first', async () => {
    const r = await drop(makePdf([{ texts: [{ x: 72, y: 60, size: 20, text: 'Annual Report' },
        ...column(72, 110, ['First column text that runs', 'on for a few lines here.']),
        ...column(320, 110, ['Second column text that runs', 'on for a few lines too.'])] }]));
    assert.equal(r.markdown, '# Annual Report\n\nFirst column text that runs on for a few lines here.\n\nSecond column text that runs on for a few lines too.');
});

test('headers, footers and page numbers that repeat are removed', async () => {
    const pages = [1, 2, 3].map(n => ({ texts: [
        { x: 72, y: 40, size: 9, text: 'Acme Ltd Quarterly Update' },
        ...column(72, 120, [`Body text on page ${n} that says something useful.`]),
        { x: 300, y: 760, size: 9, text: `Page ${n} of 3` },
    ] }));
    const r = await drop(makePdf(pages));
    assert.doesNotMatch(r.markdown, /Acme Ltd|Page \d of 3/);
    assert.match(r.markdown, /page 1 that says.*\n\n.*page 2 that says.*\n\n.*page 3 that says/);
});

test('a sentence cut by a page break carries on', async () => {
    const r = await drop(makePdf([
        { texts: column(72, 700, ['This sentence starts at the bottom of one page and']) },
        { texts: column(72, 80, ['finishes at the top of the next one.']) },
    ]));
    assert.equal(r.markdown, 'This sentence starts at the bottom of one page and finishes at the top of the next one.');
});

test('larger text becomes headings, by size', async () => {
    const r = await drop(makePdf([{ texts: [{ x: 72, y: 60, size: 22, text: 'Main Title' },
        ...column(72, 100, ['Some opening words for the report.']),
        { x: 72, y: 140, size: 15, text: 'A Section' },
        ...column(72, 170, ['More words under the section.'])] }]));
    assert.equal(r.markdown, '# Main Title\n\nSome opening words for the report.\n\n## A Section\n\nMore words under the section.');
});

test('bullets and numbers become lists, nested by how far in they sit', async () => {
    const r = await drop(makePdf([{ texts: [
        ...column(72, 100, ['Things to bring:']),
        { x: 72, y: 114, text: '\x95' }, { x: 84, y: 114, text: 'Water bottle' },
        { x: 72, y: 128, text: '\x95' }, { x: 84, y: 128, text: 'Snacks' },
        { x: 96, y: 142, text: '\x95' }, { x: 108, y: 142, text: 'Bananas' },
        { x: 72, y: 170, text: '1.' }, { x: 86, y: 170, text: 'Arrive early' },
        { x: 72, y: 184, text: '2.' }, { x: 86, y: 184, text: 'Sign in' },
    ] }]));
    assert.equal(r.markdown, 'Things to bring:\n\n- Water bottle\n- Snacks\n    - Bananas\n\n1. Arrive early\n2. Sign in');
});

test('numbers written as 1) and (1) keep their brackets', async () => {
    const r = await drop(makePdf([{ texts: [
        ...column(72, 100, ['Steps:']),
        { x: 72, y: 114, text: '1)' }, { x: 86, y: 114, text: 'First item' },
        { x: 72, y: 128, text: '2)' }, { x: 86, y: 128, text: 'Second item' },
        { x: 72, y: 156, text: '(1)' }, { x: 90, y: 156, text: 'Point one' },
        { x: 72, y: 170, text: '(2)' }, { x: 90, y: 170, text: 'Point two' },
    ] }]));
    assert.equal(r.markdown, 'Steps:\n\n1) First item\n2) Second item\n\n(1) Point one\n\n(2) Point two');
    assert.equal(r.input, 'Steps:\n\n1) First item\n2) Second item\n(1) Point one\n(2) Point two');
});

test('a simple table keeps its rows and columns', async () => {
    const rows = [['Item', 'Qty', 'Price'], ['Pens', '12', '60'], ['Paper', '5', '250'], ['Ink', '2', '900']];
    const r = await drop(makePdf([{ texts: [
        ...column(72, 80, ['Order summary for this month.']),
        ...rows.flatMap((cells, i) => cells.map((text, c) => ({ x: 72 + c * 120, y: 120 + i * 16, text }))),
    ] }]));
    assert.equal(r.markdown, 'Order summary for this month.\n\n| Item | Qty | Price |\n| --- | --- | --- |\n| Pens | 12 | 60 |\n| Paper | 5 | 250 |\n| Ink | 2 | 900 |');
    assert.equal(r.status, 'Read report.pdf. Check tables against the PDF.');
});

test('numbers and words near the edge of a one-page file are kept', async () => {
    const r = await drop(makePdf([{ texts: [
        { x: 72, y: 50, text: 'Civil' },
        ...column(72, 120, ['The order below was placed this week.']),
        ...[['Apples', '12'], ['Pears', '40'], ['Total', '52']].flatMap(([a, b], i) => [{ x: 72, y: 720 + i * 14, text: a }, { x: 300, y: 720 + i * 14, text: b }]),
        { x: 72, y: 775, text: '2024' },
    ] }]));
    for (const word of ['Civil', 'Apples', '12', '40', '52', '2024']) assert.match(r.input, new RegExp(`\\b${word}\\b`), word);
});

test('a footer whose number changes but not with the page is kept', async () => {
    const pages = [500, 900].map(n => ({ texts: [...column(72, 120, ['An invoice line for this page.']), { x: 72, y: 760, text: `Total due: ${n}` }] }));
    const r = await drop(makePdf(pages));
    assert.match(r.input, /Total due: 500/);
    assert.match(r.input, /Total due: 900/);
});

test('a lone amount at the foot of a one-page file is kept', async () => {
    const r = await drop(makePdf([{ texts: [...column(72, 120, ['Your bill for this month.']), { x: 72, y: 740, text: 'Amount payable' }, { x: 72, y: 760, text: '750' }] }]));
    assert.match(r.input, /Amount payable/);
    assert.match(r.input, /\b750\b/);
});

test('removed headers and page numbers are named, and can be shown in place and removed again', async () => {
    const pages = [1, 2, 3].map(n => ({ texts: [
        { x: 72, y: 40, size: 9, text: 'Acme Ltd Quarterly Update' },
        ...column(72, 120, [`Body text on page ${n} that says something useful.`]),
        { x: 300, y: 760, size: 9, text: `Page ${n} of 3` },
    ] }));
    const r = await drop(makePdf(pages), 'acme.pdf');
    const removed = 'Body text on page 1 that says something useful.\n\nBody text on page 2 that says something useful.\n\nBody text on page 3 that says something useful.';
    assert.equal(r.input, removed);
    assert.equal(r.status, 'Read acme.pdf. Removed headers and page numbers.');
    await page.getByRole('button', { name: 'Show them' }).click();
    const whole = [1, 2, 3].map(n => `Acme Ltd Quarterly Update\n\nBody text on page ${n} that says something useful.\n\nPage ${n} of 3`).join('\n\n');
    assert.equal(await page.locator('#input').inputValue(), whole);
    assert.match(await page.evaluate(() => intermediateMarkdown), /^Acme Ltd Quarterly Update\n\nBody text on page 1/);
    assert.equal(await page.locator('#pdf-status').innerText(), 'Read acme.pdf. Headers and page numbers are shown.');
    await page.getByRole('button', { name: 'Remove them again' }).click();
    assert.equal(await page.locator('#input').inputValue(), removed);
    assert.ok(await page.getByRole('button', { name: 'Show them' }).isVisible());
});

test('a lone page number at the foot of each page is still removed', async () => {
    const pages = [1, 2, 3].map(n => ({ texts: [...column(72, 120, [`Body text on page ${n}.`]), { x: 300, y: 760, size: 9, text: String(n + 6) }] }));
    const r = await drop(makePdf(pages));
    assert.doesNotMatch(r.input, /^\s*[789]\s*$/m);
});

test('a word broken at the end of a line joins up, a real hyphen stays', async () => {
    const r = await drop(makePdf([{ texts: column(72, 100, ['The results were extra-', 'ordinary for the English-', 'to-German translation task.']) }]));
    assert.equal(r.markdown, 'The results were extraordinary for the English-to-German translation task.');
});

test('a sideways watermark is left out', async () => {
    const r = await drop(makePdf([{ texts: [...column(72, 100, ['The real text of the page.']), { x: 200, y: 600, size: 60, text: 'DRAFT', angle: Math.PI / 4 }] }]));
    assert.equal(r.markdown, 'The real text of the page.');
});

test('numbers made of pairs of digits are left alone, letters doubled for bold are fixed', async () => {
    const r = await drop(makePdf([{ texts: [
        { x: 72, y: 100, size: 14, text: 'BBoolldd  hheeaaddiinngg' },
        ...column(72, 140, ['Amounts paid this year:']),
        ...['110000', '220000', '112233'].map((text, i) => ({ x: 72 + i * 120, y: 160, text })),
    ] }]));
    assert.match(r.input, /^Bold heading/);
    for (const n of ['110000', '220000', '112233']) assert.match(r.input, new RegExp(n));
});

test('text a PDF draws twice to look bold comes out once', async () => {
    const r = await drop(makePdf([{ texts: [{ x: 72, y: 100, text: 'Bold words' }, { x: 72.3, y: 100, text: 'Bold words' }, { x: 140, y: 100, text: 'and plain ones.' }] }]));
    assert.equal(r.markdown, 'Bold words and plain ones.');
});

test('stars and underscores in a PDF stay as written', async () => {
    const r = await drop(makePdf([{ texts: column(72, 100, ['Use file_name_here and 5 * 3 * 2 as shown.']) }]));
    assert.equal(r.markdown, 'Use file\\_name\\_here and 5 \\* 3 \\* 2 as shown.');
    await page.evaluate(() => setOutputMode('whatsapp'));
    assert.match(await page.locator('#output-text').inputValue(), /file_name_here and 5 \* 3 \* 2/);
});

test('PDF.js runs on the page, under its security policy, not in a worker', async () => {
    await page.evaluate(() => {
        window.workersStarted = 0;
        const Real = window.Worker;
        window.Worker = class extends Real { constructor(...a) { window.workersStarted++; super(...a); } };
    });
    const r = await drop(makePdf([{ texts: column(72, 100, ['Read on the page itself.']) }]));
    assert.equal(r.input, 'Read on the page itself.');
    assert.equal(await page.evaluate(() => window.workersStarted), 0);
});

test('text in an older Chinese font is skipped with a warning, and nothing is fetched for it', async () => {
    const r = await drop(makePdf([{ texts: [...column(72, 80, ['English text on the same page.']), { x: 72, y: 120, size: 12, text: '中文报告', chinese: true }] }]));
    assert.equal(r.input, 'English text on the same page.');
    assert.equal(r.status, "Read report.pdf. Some text is in an older Chinese, Japanese or Korean font that I can't read here, so it's missing.");
    assert.equal(requests.filter(u => u.includes('cmaps') || u.endsWith('.bcmap')).length, 0);
    assert.deepEqual(requests.filter(u => !u.startsWith(base)), []);
});

test('a PDF with only older-font Chinese text is not called a scan', async () => {
    const r = await drop(makePdf([{ texts: [{ x: 72, y: 120, size: 12, text: '中文报告', chinese: true }] }]));
    assert.equal(r.input, '');
    assert.match(r.status, /^This PDF's text is in an older Chinese, Japanese or Korean font that I can't read here\./);
});

test('offline before the first PDF, it says the PDF reader has not loaded', async () => {
    await context.route(u => u.href.includes('pdfjs'), r => r.abort());
    const r = await drop(makePdf([{ texts: column(72, 100, ['Never read.']) }]));
    assert.match(r.status, /^The PDF reader hasn't loaded yet/);
    assert.equal(r.input, '');
});

// Holds a read open until the test lets it finish
const holdRead = () => page.evaluate(() => {
    const real = readPdfPages;
    window.releaseRead = null;
    const gate = new Promise(r => { window.releaseRead = r; });
    window.readPdfPages = async (...a) => { const pages = await real(...a); await gate; return pages; };
});

test('text typed or pasted while a PDF is read is not overwritten', async () => {
    await holdRead();
    await page.setInputFiles('#pdf-file', { name: 'slow.pdf', mimeType: 'application/pdf', buffer: makePdf([{ texts: column(72, 100, ['Text from the slow file.']) }]) });
    await page.waitForFunction(() => /Reading/.test(document.getElementById('pdf-status').textContent));
    await page.locator('#input').fill('Something I typed meanwhile.');
    await page.evaluate(() => window.releaseRead());
    await page.waitForTimeout(200);
    assert.equal(await page.locator('#input').inputValue(), 'Something I typed meanwhile.');
    assert.equal(await page.evaluate(() => droppedPdf), null);
    assert.doesNotMatch(await page.locator('#pdf-status').innerText().catch(() => ''), /Read slow\.pdf/);
});

test('a PDF being read can be cancelled', async () => {
    await holdRead();
    await page.setInputFiles('#pdf-file', { name: 'slow.pdf', mimeType: 'application/pdf', buffer: makePdf([{ texts: column(72, 100, ['Text from the slow file.']) }]) });
    const cancel = page.getByRole('button', { name: 'Cancel' });
    await cancel.waitFor();
    await cancel.click();
    await page.evaluate(() => window.releaseRead());
    await page.waitForTimeout(200);
    assert.equal(await page.locator('#input').inputValue(), '');
    assert.equal(await page.locator('#pdf-status').innerText(), 'Stopped reading slow.pdf.');
    assert.equal(await cancel.isVisible(), false);
});

test('a long PDF shows its page count and lets you pick pages', async () => {
    const pages = [1, 2, 3, 4].map(n => ({ texts: column(72, 120, [`Words on page ${n}.`]) }));
    const r = await drop(makePdf(pages), 'long.pdf');
    assert.equal(r.input, 'Words on page 1.\n\nWords on page 2.\n\nWords on page 3.\n\nWords on page 4.');
    assert.match(await page.locator('#pdf-pages-wrap').innerText(), /of 4/);
    await page.locator('#pdf-pages').fill('2-3');
    await page.waitForFunction(() => document.getElementById('input').value === 'Words on page 2.\n\nWords on page 3.');
    assert.match(await page.evaluate(() => intermediateMarkdown), /^Words on page 2\.\n\nWords on page 3\.$/);
    await page.locator('#pdf-pages').fill('1, 4');
    await page.waitForFunction(() => document.getElementById('input').value === 'Words on page 1.\n\nWords on page 4.');
    await page.locator('#pdf-pages').fill('9');
    await page.waitForFunction(() => /Pick pages between 1 and 4/.test(document.getElementById('pdf-status').textContent));
    assert.equal(await page.locator('#input').inputValue(), 'Words on page 1.\n\nWords on page 4.');
    await page.locator('#pdf-pages').fill('');
    await page.waitForFunction(() => document.getElementById('input').value.endsWith('page 4.') && document.getElementById('input').value.startsWith('Words on page 1.\n\nWords on page 2.'));
});

test('a one-page PDF has no page picker', async () => {
    await drop(makePdf([{ texts: column(72, 100, ['Only one page here.']) }]));
    assert.equal(await page.locator('#pdf-pages-wrap').isVisible(), false);
});

test('a scan says so plainly and leaves the box empty', async () => {
    const r = await drop(makePdf([{ drawing: true }, { drawing: true }]), 'scan.pdf');
    assert.equal(r.input, '');
    assert.match(r.status, /^There's no text I can read in this PDF\. It's most likely a scan/);
    assert.ok(await page.locator('#pdf-status').isVisible());
});

test('scanned pages inside a PDF with text are named', async () => {
    const r = await drop(makePdf([{ texts: column(72, 100, ['Typed first page.']) }, { drawing: true }]), 'mixed.pdf');
    assert.equal(r.input, 'Typed first page.');
    assert.equal(r.status, 'Read mixed.pdf. Page 2 is probably scanned, with no text I can read, so it\'s missing here.');
});

test('a file that is not a PDF is turned away kindly', async () => {
    await page.setInputFiles('#pdf-file', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    assert.match(await page.locator('#pdf-status').innerText(), /isn't a PDF/);
    assert.equal(await page.locator('#input').inputValue(), '');
});

test('a broken PDF says what to do instead', async () => {
    const r = await drop(Buffer.from('%PDF-1.4 this is not really a PDF'), 'broken.pdf');
    assert.match(r.status, /couldn't read this PDF/);
});

test('editing the text, pasting or clearing forgets the file', async () => {
    await drop(makePdf([{ texts: column(72, 100, ['Some words from the file.']) }]), 'a.pdf');
    await page.evaluate(() => clearAll());
    assert.equal(await page.locator('#pdf-status').isVisible(), false);
    assert.equal(await page.evaluate(() => droppedPdf), null);
    // Pasting afterwards goes the usual way
    const md = await page.evaluate(async () => {
        const input = document.getElementById('input');
        input.value = 'pasted line one\npasted line two';
        const data = new DataTransfer();
        data.setData('text/plain', input.value);
        input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
        await new Promise(r => setTimeout(r, 50));
        return intermediateMarkdown;
    });
    assert.match(md, /pasted line one/);
});

test('dropping a file onto the page opens it instead of leaving the site', async () => {
    const b64 = makePdf([{ texts: column(72, 100, ['Dropped right on the box.']) }]).toString('base64');
    await page.evaluate(b64 => {
        const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
        const data = new DataTransfer();
        data.items.add(new File([bytes], 'dropped.pdf', { type: 'application/pdf' }));
        const target = document.getElementById('input');
        target.dispatchEvent(new DragEvent('dragover', { dataTransfer: data, bubbles: true, cancelable: true }));
        const event = new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true });
        target.dispatchEvent(event);
        window.dropWasHandled = event.defaultPrevented;
    }, b64);
    await page.waitForFunction(() => document.getElementById('pdf-status').textContent.startsWith('Read '));
    assert.equal(await page.evaluate(() => window.dropWasHandled), true);
    assert.equal(await page.locator('#input').inputValue(), 'Dropped right on the box.');
    assert.equal(page.url(), base);
});

test('a two-row table of amounts is read row by row', async () => {
    const row = (y, a, b) => [{ x: 72, y, text: a }, { x: 252, y, text: b }];
    const r = await drop(makePdf([{ texts: [...row(300, 'Rent', '110,000'), ...row(316, 'Fees', 'Rs 2,200')] }]));
    assert.equal(r.input, 'Rent\t110,000\nFees\tRs 2,200');
});

test('two short lines in two columns of words are not turned into a table', async () => {
    const row = (y, a, b) => [{ x: 72, y, text: a }, { x: 320, y, text: b }];
    const r = await drop(makePdf([{ texts: [...row(300, 'Our office', 'Your details'), ...row(316, 'Main Road', 'Name and date')] }]));
    assert.doesNotMatch(r.markdown, /\|/);
});

// The pages of the PDF, shown in the left box
const ink = () => page.evaluate(() => [...document.querySelectorAll('#pdf-view canvas')].map(c =>
    c.getContext('2d').getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 0 && v < 100).length));
const drawn = () => page.waitForSelector('#pdf-view canvas');
const onePage = text => makePdf([{ texts: column(72, 100, [text]) }]);
const pasteOn = (selector, text) => page.evaluate(([selector, text]) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.querySelector(selector).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, [selector, text]);

test('the left box shows the PDF page itself, with nothing blocked or fetched elsewhere', async () => {
    await page.evaluate(() => { window.blocked = []; document.addEventListener('securitypolicyviolation', e => blocked.push(e.violatedDirective)); });
    await drop(onePage('Words drawn on the page.'));
    await drawn();
    assert.ok((await ink())[0] > 50);
    assert.equal(await page.locator('#input').isVisible(), false);
    assert.equal(await page.getByRole('button', { name: 'Whole document' }).getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.evaluate(() => blocked), []);
    assert.deepEqual(requests.filter(u => !u.startsWith(base) && !u.startsWith('data:')), []);
});

test('pasting over the pages replaces the file, and Clear removes them', async () => {
    await drop(onePage('From the file.'));
    await drawn();
    await pasteOn('#pdf-view', 'something new');
    await page.waitForFunction(() => intermediateMarkdown.includes('something new'));
    assert.equal(await page.locator('#input').inputValue(), 'something new');
    assert.equal(await page.locator('#pdf-switch').isVisible(), false);
    assert.equal(await page.locator('#pdf-view canvas').count(), 0);
    await drop(onePage('Again.'));
    await drawn();
    await page.evaluate(() => clearAll());
    assert.equal(await page.locator('#pdf-switch').isVisible(), false);
    assert.equal(await page.locator('#pdf-view').isVisible(), false);
    assert.equal(await page.locator('#input').isVisible(), true);
});

test('a second file replaces the pages of the first', async () => {
    await drop(makePdf([{ texts: column(72, 100, ['One.']) }, { texts: column(72, 100, ['Two.']) }]), 'a.pdf');
    await drop(onePage('Only this.'), 'b.pdf');
    await drawn();
    assert.equal(await page.locator('#pdf-view .pdf-page').count(), 1);
});

test('a long PDF draws only the pages near the screen, and follows the page picker', async () => {
    await drop(makePdf(Array.from({ length: 30 }, (_, i) => ({ texts: column(72, 300, [`Words on sheet ${'abcdefghij'[i % 10]}${i}.`]) }))));
    await drawn();
    assert.equal(await page.locator('#pdf-view .pdf-page').count(), 30);
    await page.waitForTimeout(500);
    assert.ok(await page.locator('#pdf-view canvas').count() < 6);
    await page.locator('#pdf-pages').fill('7-8');
    assert.deepEqual(await page.locator('#pdf-view .pdf-page').evaluateAll(all => all.map(e => e.ariaLabel)), ['Page 7', 'Page 8']);
    await drawn();
});

test('on a phone the pages get a usable height', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await drop(onePage('Small screen.'));
    await drawn();
    assert.ok((await page.locator('#pdf-view').boundingBox()).height >= 300);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('a scan opened after another file does not keep that file\'s text', async () => {
    await drop(onePage('Words from the first file.'));
    const r = await drop(makePdf([{ drawing: true }]), 'scan.pdf');
    assert.match(r.status, /most likely a scan/);
    assert.equal(r.input, '');
    await drawn();
    assert.equal(await page.locator('#pdf-status').isVisible(), true);
    assert.equal(await page.locator('#btn-copy').isDisabled(), true);
    assert.doesNotMatch(await page.locator('body').innerText(), /first file/);
});

test('a broken file opened after a good one still says why', async () => {
    await drop(onePage('Still here.'));
    const r = await drop(Buffer.from('%PDF-1.4 not really'), 'bad.pdf');
    assert.match(r.status, /couldn't read this PDF/);
    assert.equal(await page.locator('#pdf-status').isVisible(), true);
});

// Selecting areas. Drags from one point of a page to another, in PDF points
const drag = async ([x0, y0], [x1, y1], n = 0) => {
    const el = page.locator('#pdf-view .pdf-page').nth(n);
    await el.evaluate((e, y) => { const v = document.getElementById('pdf-view'); v.scrollTop = e.offsetTop - v.offsetTop + y * e.clientHeight / 792 - 40; }, y0);
    const r = await el.evaluate(e => { const b = e.getBoundingClientRect(); return { x: b.left + e.clientLeft, y: b.top + e.clientTop, k: e.clientWidth / 612 }; });
    await page.mouse.move(r.x + x0 * r.k, r.y + y0 * r.k);
    await page.mouse.down();
    await page.mouse.move(r.x + x1 * r.k, r.y + y1 * r.k, { steps: 4 });
    await page.mouse.up();
};
const boxed = () => makePdf([
    { texts: [...column(72, 100, ['Top paragraph here.']), ...column(72, 200, ['Lower paragraph here.'])] },
    { texts: column(72, 100, ['Second page words.']) },
]);
const state = () => page.evaluate(() => ({ input: document.getElementById('input').value, md: intermediateMarkdown,
    status: document.getElementById('pdf-status').textContent }));
const select = async () => { await drawn(); await page.getByRole('button', { name: 'Select area' }).click(); };

test('a box keeps only what is inside it, and more boxes add to it in page order', async () => {
    await drop(boxed());
    await select();
    await drag([50, 180], [400, 215]);
    assert.equal((await state()).input, 'Lower paragraph here.');
    assert.match((await state()).status, /^Showing only the selected area of /);
    await drag([50, 80], [400, 120]);
    assert.equal((await state()).input, 'Top paragraph here.\n\nLower paragraph here.');
    assert.equal(await page.locator('.pdf-area').count(), 2);
    assert.equal(await page.locator('#pdf-pages').isVisible(), false);
});

test('a box can be removed, and Use whole document brings everything back', async () => {
    await drop(boxed());
    await select();
    await drag([50, 80], [400, 120]);
    await drag([50, 180], [400, 215]);
    await page.getByRole('button', { name: 'Remove this area on page 1' }).first().click();
    assert.equal((await state()).input, 'Lower paragraph here.');
    await page.getByRole('button', { name: 'Whole document' }).click();
    assert.match((await state()).input, /Top paragraph[\s\S]*Lower paragraph[\s\S]*Second page/);
    assert.equal(await page.locator('.pdf-area').count(), 0);
});

test('without Select area a drag does nothing, and an empty box is left out', async () => {
    await drop(boxed());
    await drawn();
    await drag([50, 180], [400, 215]);
    assert.equal(await page.locator('.pdf-area').count(), 0);
    await select();
    await drag([50, 400], [400, 500]);
    assert.equal(await page.locator('.pdf-area').count(), 0);
    assert.match((await state()).status, /no text I can read inside that box/);
    assert.match((await state()).input, /Top paragraph/);
});

test('a box around a table gives just that table', async () => {
    const rows = [['Item', 'Qty'], ['Pens', '4'], ['Paper', '2']];
    await drop(makePdf([{ texts: [...column(72, 100, ['Words above the table.']),
        ...rows.flatMap((r, i) => r.map((text, k) => ({ x: 72 + k * 200, y: 200 + i * 18, text })))] }]));
    await select();
    await drag([50, 180], [400, 250]);
    const { md } = await state();
    assert.match(md, /\| Pens \| 4 \|/);
    assert.doesNotMatch(md, /above/);
});

test('Whole document and Select area switch back and forth without losing boxes', async () => {
    await drop(boxed());
    await select();
    await drag([50, 80], [400, 120]);
    await page.getByRole('button', { name: 'Whole document' }).click();
    assert.match((await state()).input, /Second page/);
    assert.equal(await page.locator('.pdf-area').count(), 0);
    await page.getByRole('button', { name: 'Select area' }).click();
    assert.equal((await state()).input, 'Top paragraph here.');
    assert.equal(await page.locator('.pdf-area').count(), 1);
    await drop(onePage('Fresh file.'));
    await drawn();
    assert.equal(await page.locator('.pdf-area').count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Whole document' }).getAttribute('aria-pressed'), 'true');
});

test('a bigger box replaces the box inside it', async () => {
    await drop(boxed());
    await select();
    await drag([60, 85], [300, 115]);
    await drag([40, 60], [500, 230]);
    assert.equal(await page.locator('.pdf-area').count(), 1);
    assert.equal((await state()).input.match(/Top paragraph/g).length, 1);
});

// Expanding one side to fill the window
for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    test(`Expand shows the page and the cleaned text large, at ${size.width}px`, async () => {
        await page.setViewportSize(size);
        await drop(boxed());
        await drawn();
        const small = (await page.locator('#pdf-view').boundingBox());
        await page.locator('#expand-from').click();
        const big = await page.locator('#pdf-view').boundingBox();
        assert.ok(big.height > small.height * 1.3 && big.height > size.height * 0.5, JSON.stringify([small, big]));
        await drawn();
        // Boxes work at the large size
        await page.getByRole('button', { name: 'Select area' }).click();
        await drag([50, 180], [400, 215]);
        assert.equal((await state()).input, 'Lower paragraph here.');
        await page.getByRole('button', { name: 'Cleaned', exact: true }).click();
        assert.ok((await page.locator('.side.to .field').boundingBox()).height > size.height * 0.4);
        assert.ok(await page.locator('#expand-copy').isVisible());
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#expand-bar').isVisible(), false);
        assert.equal(await page.locator('.pdf-area').count(), 1);
    });
}

test('Clear closes an expanded view, and there is no Expand on an empty screen', async () => {
    assert.equal(await page.locator('.expand-btn:visible').count(), 0);
    await drop(onePage('Something.'));
    await page.locator('#expand-to').click();
    await page.evaluate(() => clearAll());
    assert.equal(await page.locator('#expand-bar').isVisible(), false);
});

test('closing an expanded view stays on the same page', async () => {
    await drop(makePdf(Array.from({ length: 8 }, (_, i) => ({ texts: column(72, 300, [`Sheet ${'abcdefgh'[i]} words.`]) }))));
    await drawn();
    const onScreen = () => page.evaluate(() => {
        const v = document.getElementById('pdf-view');
        const top = v.getBoundingClientRect().top + 30;
        return [...v.children].find(e => e.getBoundingClientRect().bottom > top).ariaLabel;
    });
    const goTo = n => page.evaluate(n => { const v = document.getElementById('pdf-view'); v.scrollTop = v.children[n].offsetTop - v.offsetTop; }, n);
    await page.locator('#expand-from').click();
    await goTo(4);
    assert.equal(await onScreen(), 'Page 5');
    await page.keyboard.press('Escape');
    assert.equal(await onScreen(), 'Page 5');
});

test('a box holding only a sideways watermark is not kept', async () => {
    await drop(makePdf([{ texts: [...column(72, 100, ['Real words.']), { x: 500, y: 600, text: 'DRAFT', angle: Math.PI / 2 }] }]));
    await select();
    await drag([470, 530], [540, 620]);
    assert.equal(await page.locator('.pdf-area').count(), 0);
    assert.equal(await page.evaluate(() => viewer.areas.length), 0);
    assert.equal((await state()).input, 'Real words.');
});

test('the page picker is away while selecting areas', async () => {
    await drop(boxed());
    await select();
    assert.equal(await page.locator('#pdf-pages').isVisible(), false);
    await page.getByRole('button', { name: 'Whole document' }).click();
    assert.equal(await page.locator('#pdf-pages').isVisible(), true);
});

test('the corner button sits on the box and shrinks it again', async () => {
    await drop(onePage('Corner.'));
    for (const side of ['from', 'to']) {
        const button = page.locator(`#expand-${side}`);
        const box = await page.locator(`.side.${side} .field`).boundingBox();
        const at = await button.boundingBox();
        assert.ok(at.y - box.y < 16 && box.x + box.width - (at.x + at.width) < 30, side);
        await button.click();
        assert.equal(await button.getAttribute('aria-label'), 'Make smaller');
        await button.click();
        assert.equal(await page.locator('#expand-bar').isVisible(), false);
    }
});
