// Hindi in Mangal as Microsoft Word saves it: Word's text map gets a few
// letters wrong (ल as ऱ, ू as a space, the short i and the reph handed to
// their neighbours), so PasteClean names each glyph from the font's own
// tables embedded in the PDF, or from the learned table of Mangal glyph
// numbers. The fonts here are stand-ins made of plain boxes
// (tests/fixtures/make-mangal-test-fonts.py), not Mangal.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', jpg: 'image/jpeg', woff2: 'font/woff2', svg: 'image/svg+xml' };
let server, base, browser, context, page, requests, fonts;
before(async () => {
    fonts = {
        own: await readFile(new URL('fixtures/mangal-test-own.ttf', import.meta.url)),
        bare: await readFile(new URL('fixtures/mangal-test-bare.ttf', import.meta.url)),
    };
    // The same stand-ins named as Sakal, the Marathi font of Maharashtra
    // government resolutions (Word embeds it the way it embeds Mangal)
    fonts.sakal = renamed(fonts.own, 'Mangal Test', 'Sakal  Test');
    fonts.sakalBare = renamed(fonts.bare, 'Mangal Test', 'Sakal  Test');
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

// Each word's glyphs in the order Word draws them: the short i before its
// consonant, the reph after it. Glyph numbers for each stand-in font
// A copy of a font with its family name changed (to a name of the same length)
function renamed(bytes, from, to) {
    const out = Buffer.from(bytes);
    for (const [f, t] of [[Buffer.from(from, 'latin1'), Buffer.from(to, 'latin1')], [Buffer.from(from, 'utf16le').swap16(), Buffer.from(to, 'utf16le').swap16()]])
        for (let i = out.indexOf(f); i !== -1; i = out.indexOf(f, i + 1)) t.copy(out, i);
    return out;
}

const LETTERS = {
    own: { ' ': 3, 'क': 10, 'ज': 11, 'त': 12, 'प': 13, 'म': 14, 'य': 15, 'ल': 17, 'व': 18, 'ा': 20, 'ि': 21, 'ी': 22, 'ू': 23, 'ं': 25, 'स्': 26, 'त्र': 27, 'reph': 28 },
    // The glyph numbers Mangal uses (hindi-mangal-glyphs.js in lib/indic-pdf-repair)
    bare: { ' ': 3, 'क': 128, 'ज': 135, 'त': 143, 'प': 148, 'म': 152, 'य': 153, 'ल': 155, 'व': 157, 'ा': 545, 'ि': 467, 'ी': 551, 'ू': 471, 'ं': 562, 'स्': 232, 'त्र': 287, 'reph': 91 },
};
LETTERS.sakal = LETTERS.own;
LETTERS.sakalBare = LETTERS.bare;
const WORDS = {
    'मंत्रालय': ['म', 'ं', 'त्र', 'ा', 'ल', 'य'],
    'वास्तविक': ['व', 'ा', 'स्', 'त', 'ि', 'व', 'क'],
    'पूंजी': ['प', 'ू', 'ं', 'ज', 'ी'],
    'कार्य': ['क', 'ा', 'य', 'reph'],
};
const ZERO = new Set(['ं', 'ू', 'reph']);
// Word's text map, as broken as Word writes it: each glyph gets one text for
// the whole file
const WORD_TEXT = { 'ल': 'ऱ', 'ू': ' ', 'व': 'ि', 'ि': 'व', 'य': 'र्', 'reph': 'य' };

// A PDF with lines of words in a stand-in font, embedded the way Word embeds
// Mangal (Identity-H, glyph numbers as codes), and a line in Helvetica
function makePdf(lines, { font = 'own', name = 'ABCDEF+MangalTest', embed = true, broken = true } = {}) {
    const ids = LETTERS[font];
    const objs = [];
    const add = body => objs.push(body) + 2;
    const helv = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const bytes = fonts[font];
    const packed = deflateSync(bytes);
    const file = embed && add(`<< /Length ${packed.length} /Length1 ${bytes.length} /Filter /FlateDecode >>\nstream\n${packed.toString('latin1')}\nendstream`);
    const hex = n => n.toString(16).padStart(4, '0').toUpperCase();
    const utf16 = t => [...t].map(ch => hex(ch.codePointAt(0))).join('');
    const map = Object.entries(ids).map(([l, g]) => `<${hex(g)}> <${utf16(broken && WORD_TEXT[l] || (l === 'reph' ? 'र्' : l))}>`);
    const cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Word def 1 begincodespacerange <0000> <FFFF> endcodespacerange ${map.length} beginbfchar ${map.join(' ')} endbfchar endcmap CMapName currentdict /CMap defineresource pop end end`;
    const toUnicode = add(`<< /Length ${Buffer.byteLength(cmap, 'latin1')} >>\nstream\n${cmap}\nendstream`);
    const desc = add(`<< /Type /FontDescriptor /FontName /${name} /Flags 4 /FontBBox [-300 -300 1000 1000] /ItalicAngle 0 /Ascent 900 /Descent -300 /CapHeight 600 /StemV 80 ${embed ? `/FontFile2 ${file} 0 R` : ''} >>`);
    const widths = Object.entries(ids).map(([l, g]) => `${g} [${l === ' ' ? 250 : ZERO.has(l) ? 0 : 500}]`).join(' ');
    const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /DW 0 /W [${widths}] >>`);
    const type0 = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${toUnicode} 0 R >>`);
    const esc = t => t.replace(/[\\()]/g, '\\$&');
    const ops = lines.map(l => l.words
        ? `BT /F2 14 Tf 72 ${792 - l.y} Td <${l.words.map(w => WORDS[w].map(x => hex(ids[x])).join('')).join(hex(ids[' ']))}> Tj ET`
        : `BT /F1 12 Tf 72 ${792 - l.y} Td (${esc(l.text)}) Tj ET`).join('\n');
    const content = add(`<< /Length ${Buffer.byteLength(ops, 'latin1')} >>\nstream\n${ops}\nendstream`);
    const pg = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${helv} 0 R /F2 ${type0} 0 R >> >> /Contents ${content} 0 R >>`);
    const all = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pg} 0 R] /Count 1 >>`, ...objs];
    let out = '%PDF-1.4\n';
    const offsets = all.map((body, i) => { const at = Buffer.byteLength(out, 'latin1'); out += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${all.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${all.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
}

// Word writes digits in a second, plain copy of Mangal: a simple TrueType font
// under the same name, whose codes are characters, not glyph numbers. A line
// is a list of pieces: words in the Identity font, or digits in the plain one.
// PDF.js puts both into one piece of text when the names match.
// `codes`: the plain font's code for each digit (by default the digit itself).
// `letters`: Hindi in the plain font instead, as codes and the text the PDF gives each
function makeMixedPdf(lines, { codes = null, letters = null, plainName = null } = {}) {
    const ids = LETTERS.own;
    const objs = [];
    const add = body => objs.push(body) + 2;
    const packed = deflateSync(fonts.own);
    const file = add(`<< /Length ${packed.length} /Length1 ${fonts.own.length} /Filter /FlateDecode >>\nstream\n${packed.toString('latin1')}\nendstream`);
    const hex = n => n.toString(16).padStart(4, '0').toUpperCase();
    const utf16 = t => [...t].map(ch => hex(ch.codePointAt(0))).join('');
    const map = Object.entries(ids).map(([l, g]) => `<${hex(g)}> <${utf16(WORD_TEXT[l] || (l === 'reph' ? 'र्' : l))}>`);
    const cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Word def 1 begincodespacerange <0000> <FFFF> endcodespacerange ${map.length} beginbfchar ${map.join(' ')} endbfchar endcmap CMapName currentdict /CMap defineresource pop end end`;
    const toUnicode = add(`<< /Length ${Buffer.byteLength(cmap, 'latin1')} >>\nstream\n${cmap}\nendstream`);
    const name = 'ABCDEF+MangalTest';
    const desc = add(`<< /Type /FontDescriptor /FontName /${name} /Flags 4 /FontBBox [-300 -300 1000 1000] /ItalicAngle 0 /Ascent 900 /Descent -300 /CapHeight 600 /StemV 80 /FontFile2 ${file} 0 R >>`);
    const widths = Object.entries(ids).map(([l, g]) => `${g} [${l === ' ' ? 250 : ZERO.has(l) ? 0 : 500}]`).join(' ');
    const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /DW 0 /W [${widths}] >>`);
    const type0 = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${toUnicode} 0 R >>`);
    const names = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    const enc = codes ? `<< /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences [${Object.entries(codes).map(([d, c]) => `${c} /${names[d]}`).join(' ')}] >>` : '/WinAnsiEncoding';
    const cmap2 = letters && `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Plain def 1 begincodespacerange <00> <FF> endcodespacerange ${Object.keys(letters).length} beginbfchar ${Object.entries(letters).map(([c, t]) => `<${(+c).toString(16).padStart(2, '0')}> <${utf16(t)}>`).join(' ')} endbfchar endcmap CMapName currentdict /CMap defineresource pop end end`;
    const toUnicode2 = letters && add(`<< /Length ${Buffer.byteLength(cmap2, 'latin1')} >>\nstream\n${cmap2}\nendstream`);
    const plain = add(`<< /Type /Font /Subtype /TrueType /BaseFont /${plainName || name} /FirstChar 0 /LastChar 127 /Widths [${Array(128).fill(500).join(' ')}] /Encoding ${enc} /FontDescriptor ${desc} 0 R ${letters ? `/ToUnicode ${toUnicode2} 0 R` : ''} >>`);
    // `at`: place a piece at this x, as Word does piece by piece
    const piece = (p, i) => (p.at === undefined ? '' : `ET BT 1 0 0 1 ${p.at} ${700 - 30 * i} Tm `) + (p.codes ? `/F3 14 Tf <${p.codes.map(c => c.toString(16).padStart(2, '0')).join('')}> Tj`
        : p.digits === undefined
        ? `/F2 14 Tf <${p.words.map(w => WORDS[w].map(x => hex(ids[x])).join('')).join(hex(ids[' ']))}${p.space ? hex(ids[' ']) : ''}> Tj`
        : `/F3 14 Tf <${[...p.digits].map(d => (codes ? codes[d] : d.charCodeAt(0)).toString(16).padStart(2, '0')).join('')}> Tj`);
    const ops = lines.map((l, i) => `BT 72 ${700 - 30 * i} Td ${l.map(p => piece(p, i)).join(' ')} ET`).join('\n');
    const content = add(`<< /Length ${Buffer.byteLength(ops, 'latin1')} >>\nstream\n${ops}\nendstream`);
    const pg = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F2 ${type0} 0 R /F3 ${plain} 0 R >> >> /Contents ${content} 0 R >>`);
    const all = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pg} 0 R] /Count 1 >>`, ...objs];
    let out = '%PDF-1.4\n';
    const offsets = all.map((body, i) => { const at = Buffer.byteLength(out, 'latin1'); out += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${all.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${all.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
}

const drop = async (pdf, name = 'budget.pdf') => {
    await page.setInputFiles('#pdf-file', { name, mimeType: 'application/pdf', buffer: pdf });
    await page.waitForFunction(() => /^(Read |This PDF|I couldn|That isn)/.test(document.getElementById('pdf-status').textContent));
    return page.evaluate(() => ({
        input: document.getElementById('input').value,
        status: document.getElementById('pdf-status').textContent,
        button: document.getElementById('pdf-hindi').classList.contains('hidden') ? null : document.getElementById('pdf-hindi').textContent,
    }));
};
const LINES = [
    { y: 80, text: 'Demand No. 61' },
    { y: 120, words: ['मंत्रालय', 'वास्तविक'] },
    { y: 150, words: ['पूंजी', 'कार्य'] },
];

test("Mangal from Word is rebuilt from the font's own tables in the PDF", async () => {
    const r = await drop(makePdf(LINES));
    assert.match(r.input, /Demand No\. 61/);
    assert.match(r.input, /मंत्रालय वास्तविक/);
    assert.match(r.input, /पूंजी कार्य/);
    assert.doesNotMatch(r.input, /ऱ/);
    assert.match(r.status, /rebuilt it from the font's letter tables/);
    assert.match(r.status, /check names, dates and numbers against the PDF/);
    assert.equal(r.button, "Show the PDF's own text");
});

test("Sakal from Word is rebuilt from the font's own tables in the PDF", async () => {
    const r = await drop(makePdf(LINES, { font: 'sakal', name: 'ABCDEF+SakalTest' }));
    assert.match(r.input, /मंत्रालय वास्तविक/);
    assert.match(r.input, /पूंजी कार्य/);
    assert.doesNotMatch(r.input, /ऱ/);
    assert.match(r.status, /rebuilt it from the font's letter tables/);
    assert.equal(r.button, "Show the PDF's own text");
});

test("Sakal is never read with Mangal's learned glyph numbers", async () => {
    // Sakal's glyph numbers are not Mangal's: a Sakal font with no tables of
    // its own keeps the PDF's text, even when its numbers happen to fit the table
    const r = await drop(makePdf(LINES, { font: 'sakalBare', name: 'ABCDEF+SakalTest' }));
    assert.match(r.input, /ऱ/);
    assert.doesNotMatch(r.input, /मंत्रालय/);
    assert.doesNotMatch(r.status, /rebuilt/);
});

test("Word's own text is a click away", async () => {
    await drop(makePdf(LINES));
    await page.click('#pdf-hindi');
    const input = await page.evaluate(() => document.getElementById('input').value);
    assert.match(input, /ऱ/);
    assert.doesNotMatch(input, /मंत्रालय/);
});

test('Mangal with no tables of its own is rebuilt from the learned glyph numbers', async () => {
    const r = await drop(makePdf(LINES, { font: 'bare' }));
    assert.match(r.input, /मंत्रालय वास्तविक/);
    assert.match(r.input, /पूंजी कार्य/);
    assert.equal(r.button, "Show the PDF's own text");
});

test("Mangal whose text map is right is left as it is, with no note", async () => {
    const r = await drop(makePdf([{ y: 120, words: ['मंत्रालय', 'पूंजी'] }], { broken: false }));
    assert.match(r.input, /मंत्रालय पूंजी/);
    assert.doesNotMatch(r.status, /Hindi/);
    assert.equal(r.button, null);
});

test('Mangal without its font in the PDF is left as the PDF gives it, and the note says so', async () => {
    const r = await drop(makePdf(LINES, { embed: false }));
    assert.match(r.input, /ऱ/);
    assert.doesNotMatch(r.status, /rebuilt/);
    assert.match(r.status, /Hindi in the MangalTest font is exactly as the PDF gave it/);
    assert.equal(r.button, null);
});

test("digits in Word's plain Mangal stay when PDF.js puts them in a rebuilt piece of text", async () => {
    // As in a report heading "मार्च 2024 को": "202" is in the plain font, then "4" in the Identity one
    const r = await drop(makeMixedPdf([[{ words: ['मंत्रालय'], space: true }, { digits: '2019' }, { words: ['कार्य'] }]]));
    assert.match(r.input, /मंत्रालय 2019कार्य/);
    assert.equal(r.button, "Show the PDF's own text");
});

test("digits in Word's plain Mangal are never read as glyph numbers", async () => {
    // Codes that happen to be glyph numbers of the Identity font (क and त here)
    const r = await drop(makeMixedPdf([[{ words: ['मंत्रालय', 'वास्तविक'], space: true }, { digits: '19' }, { words: ['पूंजी'] }]], { codes: { 1: 10, 9: 12 } }));
    assert.match(r.input, /मंत्रालय वास्तविक 19पूंजी/);
    assert.doesNotMatch(r.input, /कत/);
});

test("a plain Mangal piece that stretches across rebuilt words is put back in order", async () => {
    // As in "(अमोल)": the brackets and spaces are in the plain copy, under
    // another subset name, and PDF.js joins them around the word
    const r = await drop(makeMixedPdf([[{ codes: [40] }, { words: ['मंत्रालय'], at: 79 }, { codes: [41], at: 114 }, { codes: [32], at: 121 }]], { plainName: 'BCDEF+MangalTest' }));
    assert.match(r.input, /\( ?मंत्रालय ?\)/);
});

test("Hindi in Word's plain Mangal is left as the PDF gives it, and the note says so", async () => {
    // Codes 10, 12 and 13 are also glyph numbers of the Identity font: they must not be read as them
    const r = await drop(makeMixedPdf([[{ codes: [10, 12, 13] }]], { letters: { 10: 'न', 12: 'म', 13: 'क' } }));
    assert.match(r.input, /नमक/);
    assert.match(r.status, /Hindi in the MangalTest font is exactly as the PDF gave it/);
    assert.equal(r.button, null);
});

test('reading the embedded fonts sends nothing anywhere', async () => {
    await drop(makePdf(LINES));
    assert.deepEqual(requests.filter(u => !u.startsWith(base)), []);
    assert.equal(requests.filter(u => /hindi-mangal/.test(u)).length, 2);
});
