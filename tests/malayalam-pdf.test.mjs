// Broken Malayalam text in dropped PDFs. Each PDF is made on the spot, like
// the Kerala PSC notices and bulletins this was built for: one in Meera with
// LibreOffice's broken text map (each glyph says it is the first syllable it
// was drawn in, so ക is always കേ), and one in the old ML-TT font ML-Revathi
// (the PDF stores Latin keystrokes). The Meera glyphs are
// tests/fixtures/Meera-test.ttf, cut from the free Meera font (see
// tests/fixtures/Meera-LICENSE.txt and make-meera-test-font.py).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';

const TYPES = { bcmap: 'application/octet-stream', html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', jpg: 'image/jpeg', woff2: 'font/woff2', svg: 'image/svg+xml' };
let server, base, browser, context, page, requests, meera;
before(async () => {
    meera = await readFile(new URL('fixtures/Meera-test.ttf', import.meta.url));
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

// Meera glyph numbers and advances (font units, 2048 to the em), in the order
// HarfBuzz draws them: the e and ee signs come before their letter
const WORDS = {
    'കേരള': [[264, 871], [217, 1607], [244, 1205], [247, 1196]],
    'സർക്കാർ': [[252, 2168], [295, 1175], [333, 2018], [256, 848], [295, 1175]],
    'പ്രകാരം': [[731, 1699], [217, 1607], [256, 848], [244, 1205], [201, 685]],
    'അപേക്ഷകൾ': [[203, 2294], [264, 871], [238, 1440], [369, 2470], [217, 1607], [297, 1689]],
    'ഓൺലൈനായി': [[215, 2011], [293, 2355], [265, 2386], [246, 1438], [236, 1562], [256, 848], [243, 1722], [257, 323]],
    'ഉദ്യോഗാർത്ഥികൾ': [[207, 1211], [264, 871], [234, 1036], [324, 517], [256, 848], [219, 1532], [256, 848], [295, 1175], [571, 2586], [257, 323], [217, 1607], [297, 1689]],
    'തെരഞ്ഞെടുക്കപ്പെടുന്നതിന്': [[263, 1184], [232, 1609], [244, 1205], [263, 1184], [496, 3410], [499, 987], [333, 2018], [263, 1184], [724, 1441], [499, 987], [689, 2132], [232, 1609], [257, 323], [236, 1562], [269, 48]],
    'കമ്പനി': [[217, 1607], [825, 1968], [236, 1562], [257, 323]],
    'പരീക്ഷ': [[238, 1440], [244, 1205], [258, 324], [369, 2470]],
    'വിദ്യാഭ്യാസം': [[249, 1478], [257, 323], [234, 1036], [324, 517], [256, 848], [241, 1082], [324, 517], [256, 848], [252, 2168], [201, 685]],
};
// LibreOffice's text map: each glyph gets the syllable it was first drawn in
const BROKEN = { 264: 'കേ', 217: 'കേ', 244: 'ര', 247: 'ള', 252: 'സ', 295: 'ർ', 333: 'ക്കാ', 256: 'ക്കാ', 731: 'പ്ര', 201: 'രം', 203: 'അ', 238: 'പേ', 369: 'ക്ഷ', 297: 'ൾ', 215: 'ഓ', 293: 'ൺ', 265: 'ലൈ', 246: 'ലൈ', 236: 'നാ', 243: 'യി', 257: 'യി', 207: 'ഉ', 234: 'ദ്യോ', 324: 'ദ്യോ', 219: 'ഗാ', 571: 'ത്ഥി', 263: 'തെ', 232: 'തെ', 496: 'ഞ്ഞെ', 499: 'ടു', 724: 'പ്പെ', 689: 'ന്ന', 269: 'ന്', 825: 'മ്പ', 258: 'രീ', 249: 'വി', 241: 'ഭ്യാ' };
// A correct text map: each glyph's own letters
const RIGHT = { 217: 'ക', 825: 'മ്പ', 236: 'ന', 257: 'ി', 238: 'പ', 244: 'ര', 258: 'ീ', 369: 'ക്ഷ', 249: 'വ', 234: 'ദ', 324: '്യ', 256: 'ാ', 241: 'ഭ', 252: 'സ', 201: 'ം' };
// The ML-TT font's characters for its codes, as the bulletins' text maps give them
const MLTT_CODES = { 0x8C: '∂', 0xB0: '°', 0xA5: '¥', 0xAB: '≤', 0xD8: 'Ø' };

// A PDF with lines of text. A line is { y, words: [...] } in Meera (named
// `meeraName`), { y, text } in Helvetica, or { y, mltt } in ML-Revathi-Normal
// (not embedded, so only its name and the keystrokes count; bytes over 0x7F
// are the codes in MLTT_CODES). Several pages: pass an array of such line lists
function makePdf(lines, { meeraName = 'BAAAAA+Meera-Regular', embed = true, map = BROKEN } = {}) {
    const pageLines = Array.isArray(lines[0]) ? lines : [lines];
    const objs = [];
    const add = body => objs.push(body) + 2;
    const helv = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const hex4 = n => n.toString(16).padStart(4, '0').toUpperCase();
    const utf16 = s => [...s].map(c => hex4(c.codePointAt(0))).join('');
    const mlttCmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /MLTT def 1 begincodespacerange <00> <FF> endcodespacerange ${95 + Object.keys(MLTT_CODES).length} beginbfchar `
        + Array.from({ length: 95 }, (_, i) => `<${(i + 32).toString(16).toUpperCase()}> <${hex4(i + 32)}>`).join(' ') + ' '
        + Object.entries(MLTT_CODES).map(([c, u]) => `<${(+c).toString(16).toUpperCase()}> <${utf16(u)}>`).join(' ')
        + ' endbfchar endcmap CMapName currentdict /CMap defineresource pop end end';
    const mlttMap = add(`<< /Length ${mlttCmap.length} >>\nstream\n${mlttCmap}\nendstream`);
    const mltt = add(`<< /Type /Font /Subtype /TrueType /BaseFont /EALOHB+ML-Revathi-Normal /FirstChar 32 /LastChar 255 /Widths [${Array(224).fill(500).join(' ')}] /Encoding /WinAnsiEncoding /ToUnicode ${mlttMap} 0 R /FontDescriptor << /Type /FontDescriptor /FontName /EALOHB+ML-Revathi-Normal /Flags 32 /FontBBox [0 -250 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -250 /CapHeight 700 /StemV 80 >> >>`);
    const packed = deflateSync(meera);
    const file = add(`<< /Length ${packed.length} /Length1 ${meera.length} /Filter /FlateDecode >>\nstream\n${packed.toString('latin1')}\nendstream`);
    const gids = [...new Set(Object.values(WORDS).flat().map(([g]) => g))];
    const widths = Object.fromEntries(Object.values(WORDS).flat().map(([g, adv]) => [g, Math.round(adv * 1000 / 2048)]));
    const known = gids.filter(g => map[g]);
    const cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Meera def 1 begincodespacerange <0000> <FFFF> endcodespacerange ${known.length} beginbfchar ${known.map(g => `<${hex4(g)}> <${utf16(map[g])}>`).join(' ')} endbfchar endcmap CMapName currentdict /CMap defineresource pop end end`;
    const toUnicode = add(`<< /Length ${Buffer.byteLength(cmap, 'latin1')} >>\nstream\n${cmap}\nendstream`);
    const desc = add(`<< /Type /FontDescriptor /FontName /${meeraName} /Flags 4 /FontBBox [-500 -800 3000 2000] /ItalicAngle 0 /Ascent 1000 /Descent -400 /CapHeight 700 /StemV 80 ${embed ? `/FontFile2 ${file} 0 R` : ''} >>`);
    const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${meeraName} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /DW 0 /W [${gids.map(g => `${g} [${widths[g]}]`).join(' ')}] >>`);
    const type0 = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${meeraName} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${toUnicode} 0 R >>`);
    const esc = t => t.replace(/[\\()]/g, '\\$&');
    const opsOf = lines => lines.map(l => l.words
        ? `BT /F3 14 Tf 72 ${792 - l.y} Td [${l.words.map(w => '<' + WORDS[w].map(([g]) => hex4(g)).join('') + '>').join(' -320 ')}] TJ ET`
        : l.mltt ? `BT /F2 14 Tf 72 ${792 - l.y} Td (${esc(l.mltt)}) Tj ET`
            : `BT /F1 12 Tf 72 ${792 - l.y} Td (${esc(l.text)}) Tj ET`).join('\n');
    const kids = pageLines.map(lines => {
        const ops = opsOf(lines);
        const content = add(`<< /Length ${Buffer.byteLength(ops, 'latin1')} >>\nstream\n${ops}\nendstream`);
        return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${helv} 0 R /F2 ${mltt} 0 R /F3 ${type0} 0 R >> >> /Contents ${content} 0 R >>`);
    });
    const all = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`, ...objs];
    let out = '%PDF-1.4\n';
    const offsets = all.map((body, i) => { const at = Buffer.byteLength(out, 'latin1'); out += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${all.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${all.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
}
// ML-TT keystrokes, with the characters over 0x7F written as their codes
const keys = s => [...s].map(c => { const code = Object.entries(MLTT_CODES).find(([, u]) => u === c)?.[0]; return code ? String.fromCharCode(+code) : c; }).join('');

const drop = async (pdf, name = 'notice.pdf') => {
    await page.setInputFiles('#pdf-file', { name, mimeType: 'application/pdf', buffer: pdf });
    await page.waitForFunction(() => /^(Read |This PDF|I couldn|That isn)/.test(document.getElementById('pdf-status').textContent));
    return page.evaluate(() => ({
        input: document.getElementById('input').value,
        markdown: intermediateMarkdown,
        status: document.getElementById('pdf-status').textContent,
        button: document.getElementById('pdf-hindi').classList.contains('hidden') ? null : document.getElementById('pdf-hindi').textContent,
    }));
};
const malayalamTables = () => requests.filter(u => /malayalam-/.test(u));

test('Meera text with a broken text map is rebuilt from the letter shapes', async () => {
    const r = await drop(makePdf([
        { y: 80, text: 'CATEGORY NO: 114/2025' },
        { y: 120, words: ['കേരള', 'സർക്കാർ', 'പ്രകാരം', 'അപേക്ഷകൾ'] },
        { y: 150, words: ['ഓൺലൈനായി', 'ഉദ്യോഗാർത്ഥികൾ', 'തെരഞ്ഞെടുക്കപ്പെടുന്നതിന്'] },
    ]));
    assert.match(r.input, /CATEGORY NO: 114\/2025/);
    assert.match(r.input, /കേരള സർക്കാർ പ്രകാരം അപേക്ഷകൾ/);
    assert.match(r.input, /ഓൺലൈനായി ഉദ്യോഗാർത്ഥികൾ തെരഞ്ഞെടുക്കപ്പെടുന്നതിന്/);
    assert.doesNotMatch(r.input, /കേകേ/);
    assert.match(r.status, /Malayalam text was stored in a broken way, so I rebuilt it from the letter shapes/);
    assert.match(r.status, /check names, dates and numbers against the PDF/);
    assert.doesNotMatch(r.status, /Hindi/);
    assert.equal(r.button, "Show the PDF's own text");
    assert.equal(malayalamTables().length, 2);
});

test("the PDF's own Malayalam text is a click away, and back", async () => {
    await drop(makePdf([{ y: 120, words: ['കേരള', 'സർക്കാർ'] }]));
    await page.click('#pdf-hindi');
    let r = await page.evaluate(() => ({ input: document.getElementById('input').value, button: document.getElementById('pdf-hindi').textContent }));
    assert.doesNotMatch(r.input, /കേരള സർക്കാർ/);
    assert.equal(r.button, 'Show the rebuilt Malayalam');
    await page.click('#pdf-hindi');
    r = await page.evaluate(() => ({ input: document.getElementById('input').value, button: document.getElementById('pdf-hindi').textContent }));
    assert.match(r.input, /കേരള സർക്കാർ/);
    assert.equal(r.button, "Show the PDF's own text");
});

test('Meera text that already reads right is left exactly as it is', async () => {
    const r = await drop(makePdf([{ y: 120, words: ['കമ്പനി', 'പരീക്ഷ', 'വിദ്യാഭ്യാസം'] }], { map: RIGHT }));
    assert.match(r.input, /കമ്പനി പരീക്ഷ വിദ്യാഭ്യാസം/);
    assert.equal(r.status, 'Read notice.pdf.');
    assert.equal(r.button, null);
});

test("Meera whose shapes can't be read (the font isn't in the PDF) is left as it is, and the note says so", async () => {
    const r = await drop(makePdf([{ y: 120, words: ['കേരള', 'സർക്കാർ'] }], { embed: false }));
    assert.match(r.input, /കേ/);
    assert.doesNotMatch(r.status, /rebuilt/);
    assert.match(r.status, /Malayalam in the Meera-Regular font is exactly as the PDF gave it/);
    assert.equal(r.button, null);
});

test('ML-TT keystrokes become Malayalam; other text is untouched', async () => {
    const r = await drop(makePdf([
        { y: 80, text: 'KERALA PUBLIC SERVICE COMMISSION' },
        { y: 120, mltt: keys('Xn-cp-h\\¥]p-cw-') },
        { y: 150, mltt: keys('sI]n-Fkv-kn- A¥n-a DØ-c-kq-Nn-I {]-kn-≤o-I-cn-°p-∂p') },
        { y: 180, mltt: keys('Hm-tcm tI-c-fw') },
    ]));
    assert.match(r.input, /KERALA PUBLIC SERVICE COMMISSION/);
    assert.match(r.input, /തിരുവനന്തപുരം/);
    assert.match(r.input, /കെപിഎസ്സി അന്തിമ ഉത്തരസൂചിക പ്രസിദ്ധീകരിക്കുന്നു/);
    assert.match(r.input, /ഓരോ കേരളം/);
    assert.doesNotMatch(r.input, /Xn-cp/);
    assert.match(r.status, /rebuilt it from the old font's codes/);
    assert.equal(r.button, "Show the PDF's own text");
});

test('an English PDF with hyphens never fetches the Malayalam tables, and has no switch', async () => {
    const r = await drop(makePdf([
        { y: 80, text: 'Higher Secondary School Teacher/Non-Vocational, well-known re-entry' },
        { y: 100, text: 'We agreed to meet again next week.' },
    ]));
    assert.match(r.input, /Non-Vocational, well-known re-entry/);
    assert.equal(r.status, 'Read notice.pdf.');
    assert.equal(r.button, null);
    assert.deepEqual(malayalamTables(), []);
});

test('the Malayalam shape keys find every glyph of the test font in the table', async () => {
    const missing = await page.evaluate(async ([b64, gids]) => {
        const { default: shapes } = await import('./lib/malayalam-meera-shapes.js');
        const font = hindiFontShapes(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
        return gids.filter(g => shapes[font.keyOfGlyph(g)] === undefined);
    }, [meera.toString('base64'), [...new Set(Object.values(WORDS).flat().map(([g]) => g))]]);
    assert.deepEqual(missing, []);
});

test('picking pages keeps the Malayalam note on the pages that have it', async () => {
    await drop(makePdf([
        [{ y: 80, text: 'Page one in English only' }],
        [{ y: 120, words: ['കേരള', 'സർക്കാർ'] }],
    ]));
    await page.fill('#pdf-pages', '2');
    let r = await page.evaluate(() => ({ input: document.getElementById('input').value, status: document.getElementById('pdf-status').textContent }));
    assert.match(r.input, /കേരള സർക്കാർ/);
    assert.match(r.status, /rebuilt it from the letter shapes/);
    await page.fill('#pdf-pages', '1');
    r = await page.evaluate(() => ({ input: document.getElementById('input').value, status: document.getElementById('pdf-status').textContent, hidden: document.getElementById('pdf-hindi').classList.contains('hidden') }));
    assert.match(r.input, /Page one in English only/);
    assert.doesNotMatch(r.status, /Malayalam/);
    assert.equal(r.hidden, true);
});

test('the Malayalam tables are fetched from this site only, and no text leaves the page', async () => {
    await drop(makePdf([{ y: 120, words: ['കേരള', 'സർക്കാർ'] }]));
    assert.deepEqual(requests.filter(u => !u.startsWith(base)), []);
    assert.ok(malayalamTables().every(u => u.startsWith(base + 'lib/')));
});
