// Broken Hindi text in dropped PDFs. Each PDF is made on the spot, like the
// court orders this was built for: one in the old Kruti Dev font (the PDF
// stores Latin keystrokes), one in Lohit with a broken text map (every
// letter claims to be र), and one in Aryan2, the old font of Government of
// India budget papers (pieces of letters stored as Latin-1 characters). The Lohit font is tests/fixtures/Lohit-Marathi.ttf
// (SIL Open Font License, see tests/fixtures/Lohit-OFL.txt).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';

const TYPES = { bcmap: 'application/octet-stream', html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', jpg: 'image/jpeg', woff2: 'font/woff2', svg: 'image/svg+xml' };
let server, base, browser, context, page, requests, lohit;
before(async () => {
    lohit = await readFile(new URL('fixtures/Lohit-Marathi.ttf', import.meta.url));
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

// Lohit glyph numbers and advances (font units, 1024 to the em), in the order
// HarfBuzz draws them: the short i comes before its consonant, the reph after
const WORDS = {
    'विधि': [[113, 266], [103, 543], [231, 266], [89, 648]],
    'न्यायालय': [[270, 394], [97, 596], [112, 266], [97, 596], [112, 266], [100, 807], [97, 596]],
    'में': [[96, 579], [236, 0]],
    'सुनवाई': [[106, 709], [115, 0], [90, 585], [103, 543], [112, 266], [58, 510]],
    'होगी': [[107, 527], [125, 266], [73, 517], [114, 266]],
    'कार्य': [[71, 749], [112, 266], [97, 596], [242, 0]],
    'अर्जी': [[55, 768], [78, 728], [306, 266]],
};

// A PDF with lines of text. A line is { y, words: [...] } in the Lohit font
// (named `lohitName`), { y, text } in Helvetica, { y, kruti } in a font
// named KrutiDev010, or { y, aryan } in one named Aryan2Normal (neither
// embedded, so only the name and the characters count)
// Several pages: pass an array of such line lists
function makePdf(lines, { lohitName = 'ABCDEF+Lohit-Marathi', embed = true } = {}) {
    const pageLines = Array.isArray(lines[0]) ? lines : [lines];
    const objs = [];
    const add = body => objs.push(body) + 2;
    const helv = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const kruti = add('<< /Type /Font /Subtype /TrueType /BaseFont /KrutiDev010 /FirstChar 32 /LastChar 255 /Widths [' + Array(224).fill(500).join(' ') + '] /Encoding /WinAnsiEncoding /FontDescriptor << /Type /FontDescriptor /FontName /KrutiDev010 /Flags 32 /FontBBox [0 -250 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -250 /CapHeight 700 /StemV 80 >> >>');
    const aryan = add('<< /Type /Font /Subtype /TrueType /BaseFont /CIEJDE+Aryan2Normal /FirstChar 32 /LastChar 255 /Widths [' + Array(224).fill(500).join(' ') + '] /Encoding /WinAnsiEncoding /FontDescriptor << /Type /FontDescriptor /FontName /CIEJDE+Aryan2Normal /Flags 32 /FontBBox [0 -250 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -250 /CapHeight 700 /StemV 80 >> >>');
    const packed = deflateSync(lohit);
    const file = add(`<< /Length ${packed.length} /Length1 ${lohit.length} /Filter /FlateDecode >>\nstream\n${packed.toString('latin1')}\nendstream`);
    const gids = [...new Set(Object.values(WORDS).flat().map(([g]) => g))];
    const widths = Object.fromEntries(Object.values(WORDS).flat().map(([g, adv]) => [g, Math.round(adv * 1000 / 1024)]));
    // The broken text map: every glyph says it is र
    const cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Broken def 1 begincodespacerange <0000> <FFFF> endcodespacerange ${gids.length} beginbfchar ${gids.map(g => `<${g.toString(16).padStart(4, '0')}> <0930>`).join(' ')} endbfchar endcmap CMapName currentdict /CMap defineresource pop end end`;
    const toUnicode = add(`<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`);
    const desc = add(`<< /Type /FontDescriptor /FontName /${lohitName} /Flags 4 /FontBBox [-500 -400 1500 1100] /ItalicAngle 0 /Ascent 1000 /Descent -400 /CapHeight 700 /StemV 80 ${embed ? `/FontFile2 ${file} 0 R` : ''} >>`);
    const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${lohitName} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /DW 0 /W [${gids.map(g => `${g} [${widths[g]}]`).join(' ')}] >>`);
    const type0 = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${lohitName} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${toUnicode} 0 R >>`);
    const esc = t => t.replace(/[\\()]/g, '\\$&');
    const opsOf = lines => lines.map(l => l.words
        ? `BT /F3 14 Tf 72 ${792 - l.y} Td [${l.words.map(w => '<' + WORDS[w].map(([g]) => g.toString(16).padStart(4, '0')).join('') + '>').join(' -320 ')}] TJ ET`
        : l.kruti ? `BT /F2 14 Tf 72 ${792 - l.y} Td (${esc(l.kruti)}) Tj ET`
            : l.aryan ? `BT /F4 14 Tf 72 ${792 - l.y} Td (${esc(l.aryan)}) Tj ET`
            : `BT /F1 12 Tf 72 ${792 - l.y} Td (${esc(l.text)}) Tj ET`).join('\n');
    const kids = pageLines.map(lines => {
        const ops = opsOf(lines);
        const content = add(`<< /Length ${Buffer.byteLength(ops, 'latin1')} >>\nstream\n${ops}\nendstream`);
        return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${helv} 0 R /F2 ${kruti} 0 R /F3 ${type0} 0 R /F4 ${aryan} 0 R >> >> /Contents ${content} 0 R >>`);
    });
    const all = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`, ...objs];
    let out = '%PDF-1.4\n';
    const offsets = all.map((body, i) => { const at = Buffer.byteLength(out, 'latin1'); out += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${all.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${all.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
}

const drop = async (pdf, name = 'order.pdf') => {
    await page.setInputFiles('#pdf-file', { name, mimeType: 'application/pdf', buffer: pdf });
    await page.waitForFunction(() => /^(Read |This PDF|I couldn|That isn)/.test(document.getElementById('pdf-status').textContent));
    return page.evaluate(() => ({
        input: document.getElementById('input').value,
        markdown: intermediateMarkdown,
        status: document.getElementById('pdf-status').textContent,
        button: document.getElementById('pdf-hindi').classList.contains('hidden') ? null : document.getElementById('pdf-hindi').textContent,
    }));
};
const hindiTables = () => requests.filter(u => /hindi-lohit-shapes|krutidev|hindi-mangal|hindi-aryan2/.test(u));

test('Lohit text with a broken text map is rebuilt from the letter shapes', async () => {
    const r = await drop(makePdf([
        { y: 80, text: 'Order sheet' },
        { y: 120, words: ['विधि', 'न्यायालय', 'में', 'सुनवाई', 'होगी'] },
        { y: 150, words: ['कार्य', 'अर्जी'] },
    ]));
    assert.match(r.input, /Order sheet/);
    assert.match(r.input, /विधि न्यायालय में सुनवाई होगी/);
    assert.match(r.input, /कार्य अर्जी/);
    assert.doesNotMatch(r.input, /ररर/);
    assert.match(r.status, /rebuilt it from the letter shapes/);
    assert.match(r.status, /check names, dates and numbers against the PDF/);
    assert.equal(r.button, "Show the PDF's own text");
    assert.equal(hindiTables().length, 5);
});

test("the PDF's own text is a click away, and back", async () => {
    await drop(makePdf([{ y: 120, words: ['विधि', 'न्यायालय'] }]));
    await page.click('#pdf-hindi');
    let r = await page.evaluate(() => ({ input: document.getElementById('input').value, button: document.getElementById('pdf-hindi').textContent, md: intermediateMarkdown }));
    assert.match(r.input, /^र+ र+$/m);
    assert.doesNotMatch(r.input, /विधि/);
    assert.match(r.md, /^र+ र+$/m);
    assert.equal(r.button, 'Show the rebuilt Hindi');
    await page.click('#pdf-hindi');
    r = await page.evaluate(() => ({ input: document.getElementById('input').value, button: document.getElementById('pdf-hindi').textContent, md: intermediateMarkdown }));
    assert.match(r.input, /विधि न्यायालय/);
    assert.match(r.md, /विधि न्यायालय/);
    assert.equal(r.button, "Show the PDF's own text");
});

test('editing the text takes the switch away', async () => {
    await drop(makePdf([{ y: 120, words: ['विधि', 'न्यायालय'] }]));
    await page.evaluate(() => { document.getElementById('input').value = 'something else'; });
    await page.dispatchEvent('#input', 'input');
    const hidden = await page.evaluate(() => document.getElementById('pdf-hindi').classList.contains('hidden'));
    assert.equal(hidden, true);
});

test('Kruti Dev keystrokes become Hindi; other text is untouched', async () => {
    const r = await drop(makePdf([
        { y: 80, text: 'IN THE HIGH COURT' },
        { y: 120, kruti: 'U;k;ky; esa lquokbZ gksxh' },
        { y: 150, kruti: 'vkosnd dh vksj ls vf/koDrk mifLFkr gSaA' },
    ]));
    assert.match(r.input, /IN THE HIGH COURT/);
    assert.match(r.input, /न्यायालय में सुनवाई होगी/);
    assert.match(r.input, /आवेदक की ओर से अधिवक्ता उपस्थित हैं।/);
    assert.doesNotMatch(r.input, /lquokbZ/);
    assert.match(r.status, /rebuilt it from the letter shapes/);
});

test('Aryan2 budget text becomes Hindi; other text is untouched', async () => {
    const r = await drop(makePdf([
        { y: 80, text: 'Macro-Economic Framework Statement' },
        { y: 120, aryan: 'ºÉ®BÉEÉ® uÉ®É |ÉºiÉÖiÉ ´ÉÉÉÌKÉBÉE ¤ÉVÉ]' },
        { y: 150, aryan: '+ÉlÉÇ´ªÉ´ÉºlÉÉ àÉå ´ÉßÉÊr cÖ<Ç*' },
        { y: 180, aryan: 'ÉÊ´ÉkÉÉÒªÉ ´ÉKÉÉç BÉEÉÒ iÉÖãÉxÉÉ àÉå BÉEàÉ, #ÉEàÉ¶É: 5.6 |ÉÉÊiÉ¶ÉiÉ' },
    ]));
    assert.match(r.input, /Macro-Economic Framework Statement/);
    assert.match(r.input, /सरकार द्वारा प्रस्तुत वार्षिक बजट/);
    assert.match(r.input, /अर्थव्यवस्था में वृद्धि हुई।/);
    assert.match(r.input, /वित्तीय वर्षों की तुलना में कम, क्रमशः 5\.6 प्रतिशत/);
    assert.doesNotMatch(r.input, /É/);
    assert.match(r.status, /rebuilt it from the letter shapes/);
});

test('the Aryan2 table reads letters made of several pieces', async () => {
    const words = {
        'BÉäE': 'के', 'BÉEÉä': 'को', '+ÉÉè®': 'और', 'ºÉä': 'से', 'ÉÊãÉA': 'लिए', '´ÉKÉÇ': 'वर्ष',
        'ÉÊ´ÉkÉÉÒªÉ': 'वित्तीय', 'ºÉÉÊ{ÉÈEMÉ': 'सर्फिंग', '<ÈvÉxÉ': 'ईंधन', 'xÉcÉÓ': 'नहीं', '´ÉMÉÉÔBÉE®hÉ': 'वर्गीकरण',
        '¤ÉéÉËBÉEMÉ': 'बैंकिंग', '+ÉlÉÉÇiÉÂ': 'अर्थात्', '¤ÉfÃÉäkÉ®ÉÒ': 'बढ़ोत्तरी', '{ÉÚÄVÉÉÒ': 'पूँजी', '>ó{É®': 'ऊपर',
        'jÉ@hÉ': 'ऋण', '°ô{É': 'रूप', 'âó{ÉA': 'रुपए', '+ÉÉÊvÉBÉE': 'अधिक', 'ÉÊ®BÉEÉìbÇ': 'रिकॉर्ड',
        '={É£ÉÉäBÉDiÉÉ': 'उपभोक्ता', '®ÉK]ÅÉÒªÉ': 'राष्ट्रीय', 'ÉÎºlÉÉÊiÉ': 'स्थिति', 'ÉÊSÉÉÎÿxÉiÉ': 'चिह्नित',
        'àÉÖpÉº{ÉEÉÒÉÊiÉ': 'मुद्रास्फीति', 'nÖ&JÉ': 'दुःख', 'ÉÊxÉàxÉÉÊãÉÉÊJÉiÉ:': 'निम्नलिखित:', '|É£ÉÉ´ÉÉÒÒ': 'प्रभावी',
    };
    const got = await page.evaluate(async words => {
        const { toUnicode } = await import('./lib/hindi-aryan2.js');
        return Object.fromEntries(Object.keys(words).map(w => [w, toUnicode(w)]));
    }, words);
    assert.deepEqual(got, Object.fromEntries(Object.entries(words).map(([k, v]) => [k, v.normalize('NFC')])));
});

test('Hindi in a font named Mangal whose embedded font is not Mangal is left exactly as it is, and the note says so', async () => {
    const r = await drop(makePdf([{ y: 120, words: ['विधि', 'न्यायालय'] }], { lohitName: 'ABCDEF+Mangal' }));
    assert.match(r.input, /^र+ र+$/m);
    assert.doesNotMatch(r.status, /rebuilt/);
    assert.match(r.status, /Hindi in the Mangal font is exactly as the PDF gave it/);
    assert.equal(r.button, null);
});

test('a PDF with no Hindi never fetches the Hindi tables, and has no switch', async () => {
    const r = await drop(makePdf([{ y: 80, text: 'Minutes of the meeting' }, { y: 100, text: 'We agreed to meet again next week.' }]));
    assert.match(r.input, /We agreed to meet again next week\./);
    assert.equal(r.status, 'Read order.pdf.');
    assert.equal(r.button, null);
    assert.deepEqual(hindiTables(), []);
});

test('the Hindi shape keys find every glyph of the test font in the table', async () => {
    const missing = await page.evaluate(async b64 => {
        const { default: shapes } = await import('./lib/hindi-lohit-shapes.js');
        const font = hindiFontShapes(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
        return [113, 103, 231, 89, 270, 97, 112, 100, 96, 236, 106, 115, 90, 58, 107, 125, 73, 114, 71, 242, 55, 78, 306]
            .filter(g => shapes[font.keyOfGlyph(g)] === undefined);
    }, lohit.toString('base64'));
    assert.deepEqual(missing, []);
});

test('picking pages keeps the Hindi note and whichever text the person chose', async () => {
    await drop(makePdf([
        [{ y: 80, text: 'Page one in English only' }],
        [{ y: 120, words: ['विधि', 'न्यायालय'] }],
    ]));
    await page.click('#pdf-hindi'); // the PDF's own text
    await page.fill('#pdf-pages', '2');
    let r = await page.evaluate(() => ({ input: document.getElementById('input').value, status: document.getElementById('pdf-status').textContent, button: document.getElementById('pdf-hindi').textContent }));
    assert.match(r.input, /^र+ र+$/m);
    assert.doesNotMatch(r.input, /Page one/);
    assert.match(r.status, /rebuilt it from the letter shapes/);
    assert.equal(r.button, 'Show the rebuilt Hindi');
    await page.fill('#pdf-pages', '1');
    r = await page.evaluate(() => ({ input: document.getElementById('input').value, status: document.getElementById('pdf-status').textContent, hidden: document.getElementById('pdf-hindi').classList.contains('hidden') }));
    assert.match(r.input, /Page one in English only/);
    assert.doesNotMatch(r.status, /Hindi/);
    assert.equal(r.hidden, true);
});

test('the Hindi switch and the removed-headers switch work side by side', async () => {
    const header = { y: 40, text: 'HIGH COURT ORDER SHEET' };
    await drop(makePdf([
        [header, { y: 120, words: ['विधि', 'न्यायालय'] }, { y: 760, text: '1' }],
        [header, { y: 120, words: ['कार्य', 'अर्जी'] }, { y: 760, text: '2' }],
    ]));
    const state = () => page.evaluate(() => ({
        input: document.getElementById('input').value,
        status: document.getElementById('pdf-status').textContent,
        hindi: document.getElementById('pdf-hindi').classList.contains('hidden') ? null : document.getElementById('pdf-hindi').textContent,
        repeats: document.getElementById('pdf-repeats').hidden ? null : document.getElementById('pdf-repeats').textContent,
    }));
    let r = await state();
    assert.match(r.status, /Removed headers and page numbers\./);
    assert.match(r.status, /rebuilt it from the letter shapes/);
    assert.equal(r.repeats, 'Show them');
    assert.equal(r.hindi, "Show the PDF's own text");
    assert.doesNotMatch(r.input, /HIGH COURT ORDER SHEET/);
    assert.match(r.input, /विधि न्यायालय/);
    await page.click('#pdf-repeats'); // headers back, Hindi still rebuilt
    r = await state();
    assert.match(r.input, /HIGH COURT ORDER SHEET/);
    assert.match(r.input, /विधि न्यायालय/);
    assert.equal(r.hindi, "Show the PDF's own text");
    await page.click('#pdf-hindi'); // the PDF's own Hindi, headers still shown
    r = await state();
    assert.match(r.input, /HIGH COURT ORDER SHEET/);
    assert.doesNotMatch(r.input, /विधि/);
    assert.equal(r.repeats, 'Remove them again');
    await page.click('#pdf-repeats'); // headers out again, still the PDF's own Hindi
    r = await state();
    assert.doesNotMatch(r.input, /HIGH COURT ORDER SHEET/);
    assert.doesNotMatch(r.input, /विधि/);
    assert.equal(r.hindi, 'Show the rebuilt Hindi');
});

test('a Lohit font that is not inside the PDF keeps its text as it was', async () => {
    const r = await drop(makePdf([{ y: 80, text: 'Order sheet' }, { y: 120, words: ['विधि', 'न्यायालय'] }], { embed: false }));
    assert.match(r.input, /ररर/);
    assert.doesNotMatch(r.status, /rebuilt/);
    assert.match(r.status, /exactly as the PDF gave it/);
});

test('if the Hindi repair cannot load, the app says so', async () => {
    await context.route(/hindi-lohit-shapes|krutidev/, r => r.abort());
    const r = await drop(makePdf([{ y: 120, words: ['विधि', 'न्यायालय'] }]));
    assert.match(r.status, /Hindi repair hasn't loaded/);
});

test('a box around rebuilt Hindi finds it, and can swap to the PDF\'s own text', async () => {
    await drop(makePdf([{ y: 120, words: ['विधि', 'न्यायालय'] }]));
    await page.waitForSelector('#pdf-view canvas');
    await page.click('#pdf-select');
    const r = await page.locator('#pdf-view .pdf-page').boundingBox();
    await page.mouse.move(r.x + 4, r.y + 4);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width - 8, r.y + r.width * 0.4, { steps: 4 });
    await page.mouse.up();
    const input = () => page.locator('#input').inputValue();
    assert.match(await page.locator('#pdf-status').textContent(), /^Showing only the selected area/);
    assert.match(await input(), /विधि न्यायालय/);
    await page.click('#pdf-hindi');
    assert.doesNotMatch(await input(), /विधि न्यायालय/);
    assert.ok((await input()).length > 0);
});
