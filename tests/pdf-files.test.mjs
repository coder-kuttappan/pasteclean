// Dropping a PDF file into PDF mode. Each PDF here is made on the spot, with
// text placed where a real one would put it, so the tests need no downloads.
// The page is served over http, as on the live site, because a browser won't
// load PDF.js (a module with a worker) from a file:// address.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const TYPES = { bcmap: 'application/octet-stream', html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', jpg: 'image/jpeg', woff2: 'font/woff2', svg: 'image/svg+xml' };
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
    await page.waitForFunction(() => /^(Read |This PDF|I couldn|That isn)/.test(document.getElementById('pdf-status').textContent));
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
    assert.match(hint, /Drop it on the box/);
    assert.match(await page.locator('#input').getAttribute('placeholder'), /drop the PDF file/);
    const words = await page.evaluate(() => document.body.innerText + [...document.querySelectorAll('[placeholder]')].map(e => e.placeholder).join(' '));
    assert.doesNotMatch(words, /upload/i);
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

test('a simple table keeps its rows and columns', async () => {
    const rows = [['Item', 'Qty', 'Price'], ['Pens', '12', '60'], ['Paper', '5', '250'], ['Ink', '2', '900']];
    const r = await drop(makePdf([{ texts: [
        ...column(72, 80, ['Order summary for this month.']),
        ...rows.flatMap((cells, i) => cells.map((text, c) => ({ x: 72 + c * 120, y: 120 + i * 16, text }))),
    ] }]));
    assert.equal(r.markdown, 'Order summary for this month.\n\n| Item | Qty | Price |\n| --- | --- | --- |\n| Pens | 12 | 60 |\n| Paper | 5 | 250 |\n| Ink | 2 | 900 |');
});

test('a word broken at the end of a line joins up, a real hyphen stays', async () => {
    const r = await drop(makePdf([{ texts: column(72, 100, ['The results were extra-', 'ordinary for the English-', 'to-German translation task.']) }]));
    assert.equal(r.markdown, 'The results were extraordinary for the English-to-German translation task.');
});

test('a sideways watermark is left out', async () => {
    const r = await drop(makePdf([{ texts: [...column(72, 100, ['The real text of the page.']), { x: 200, y: 600, size: 60, text: 'DRAFT', angle: Math.PI / 4 }] }]));
    assert.equal(r.markdown, 'The real text of the page.');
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

test('Chinese in an older font is read, with its character map from this site', async () => {
    const r = await drop(makePdf([{ texts: [{ x: 72, y: 100, size: 12, text: '中文报告', chinese: true }] }]));
    assert.equal(r.markdown, '中文报告');
    assert.ok(requests.some(u => u.startsWith(base) && u.includes('cmaps/')));
    assert.deepEqual(requests.filter(u => !u.startsWith(base)), []);
});

test('a scan says so plainly and leaves the box empty', async () => {
    const r = await drop(makePdf([{ drawing: true }, { drawing: true }]), 'scan.pdf');
    assert.equal(r.input, '');
    assert.match(r.status, /^This PDF is a scan: its pages are pictures of text, with no text inside/);
    assert.ok(await page.locator('#pdf-status').isVisible());
});

test('scanned pages inside a PDF with text are named', async () => {
    const r = await drop(makePdf([{ texts: column(72, 100, ['Typed first page.']) }, { drawing: true }]), 'mixed.pdf');
    assert.equal(r.input, 'Typed first page.');
    assert.equal(r.status, 'Read mixed.pdf. Page 2 is scanned, with no text inside, so it\'s missing here.');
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

test('a file that keeps the reader busy is given up on, with a way forward', async () => {
    // A font whose width table claims an absurd range of characters
    const pdf = makePdf([{ texts: column(72, 100, ['x']) }]).toString('latin1')
        .replace('/Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding', '/Subtype /Type0 /BaseFont /Arial /Encoding /Identity-H /DescendantFonts [<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Arial /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 500 /W [9007199254740992 9007199254740992 500] /CIDToGIDMap /Identity >>]');
    await page.evaluate(() => { pdfTimeLimit = 3000; });
    const r = await drop(Buffer.from(pdf.replace(/xref[\s\S]*$/, 'trailer\n<< /Root 1 0 R >>\n%%EOF\n'), 'latin1'), 'slow.pdf');
    assert.match(r.status, /taking too long to read/);
    assert.equal(r.input, '');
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
